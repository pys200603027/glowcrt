namespace RetroCrt {
  const schema = 1;
  const requestValue = <T>(request: IDBRequest<T>) =>
    new Promise<T>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

  async function transact<T>(
    mode: IDBTransactionMode,
    run: (packs: IDBObjectStore, files: IDBObjectStore) => Promise<T>,
  ): Promise<T> {
    const open = indexedDB.open("retrocrt-shader-library", schema);
    open.onupgradeneeded = (event) => {
      if (event.oldVersion < 1) {
        open.result.createObjectStore("packs", { keyPath: "id" });
        open.result.createObjectStore("files");
      }
    };
    const db = await requestValue(open);
    try {
      const tx = db.transaction(["packs", "files"], mode);
      const finished = new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new AppError("storeAbort"));
      });
      try {
        const [value] = await Promise.all([run(tx.objectStore("packs"), tx.objectStore("files")), finished]);
        return value;
      } catch (error) {
        try {
          tx.abort();
        } catch {}
        throw error;
      }
    } finally {
      db.close();
    }
  }

  export function listImportPacks(): Promise<ImportPack[]> {
    return transact("readonly", (packs) => requestValue(packs.getAll()));
  }

  export async function packFingerprint(assets: ReadonlyMap<string, Blob>): Promise<string> {
    const hex = (buffer: ArrayBuffer) =>
      Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const entries: [string, string][] = [];
    for (const path of [...assets.keys()].sort()) {
      const digest = await crypto.subtle.digest("SHA-256", await assets.get(path)!.arrayBuffer());
      entries.push([path, hex(digest)]);
    }
    return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(entries))));
  }

  export async function readPackFiles(id: string): Promise<Map<string, Blob>> {
    return transact("readonly", async (_, files) => {
      const range = IDBKeyRange.bound([id], [id, []], false, true);
      const [keys, blobs] = await Promise.all([
        requestValue(files.getAllKeys(range)),
        requestValue(files.getAll(range)),
      ]);
      return new Map(keys.map((key, index) => [(key as [string, string])[1], blobs[index] as Blob]));
    });
  }

  export async function addImportPack(pack: ImportPack, assets: ReadonlyMap<string, Blob>): Promise<void> {
    const fingerprint = await packFingerprint(assets);
    const earlier = await listImportPacks();
    for (const item of earlier) {
      if (item.bytes !== pack.bytes || item.fingerprint) continue;
      if ((await packFingerprint(await readPackFiles(item.id))) === fingerprint)
        throw new AppError("duplicatePack");
    }
    return transact("readwrite", async (packs, files) => {
      const existing: ImportPack[] = await requestValue(packs.getAll());
      if (existing.some((item) => item.fingerprint === fingerprint)) throw new AppError("duplicatePack");
      if (
        existing.length >= importLimits.packs ||
        existing.reduce((n, item) => n + item.bytes, pack.bytes) > importLimits.library
      ) {
        throw new AppError("storeFull");
      }
      packs.add({ ...pack, fingerprint });
      for (const [path, blob] of assets) files.add(blob, [pack.id, path]);
    });
  }

  export function readImportAsset(id: string, path: string, owner: string): Promise<Blob> {
    return transact("readonly", async (packs, files) => {
      const pack: ImportPack | undefined = await requestValue(packs.get(id));
      if (!pack?.enabled) throw new AppError("packUnavailable");
      const preset = pack.presets.find((item) => item.path === owner);
      if (!preset || !importPresetEnabled(preset)) throw new AppError("presetUnavailable");
      const blob = await requestValue(files.get([id, path]));
      if (!(blob instanceof Blob) || blob.size > importLimits.file)
        throw new AppError("missingDependency", path);
      return blob;
    });
  }

  export function editImportPack(id: string, enabled: boolean | null): Promise<void> {
    return transact("readwrite", async (packs, files) => {
      const pack: ImportPack | undefined = await requestValue(packs.get(id));
      if (!pack) return;
      if (enabled === null) {
        packs.delete(id);
        files.delete(IDBKeyRange.bound([id], [id, []], false, true));
      } else {
        packs.put({ ...pack, enabled });
      }
    });
  }

  export function editImportPreset(
    id: string,
    path: string,
    state: "enabled" | "disabled" | "deleted",
  ): Promise<void> {
    return transact("readwrite", async (packs) => {
      const pack: ImportPack | undefined = await requestValue(packs.get(id));
      const preset = pack?.presets.find((item) => item.path === path);
      if (!pack || !preset || preset.management === "deleted") throw new AppError("presetUnavailable");
      if (state === "enabled") delete preset.management;
      else preset.management = state;
      packs.put(pack);
    });
  }

  export function recordImportResult(
    request: Extract<ImportRequest, { type: "retrocrt-import-result" }>,
  ): Promise<void> {
    return transact("readwrite", async (packs) => {
      const pack: ImportPack | undefined = await requestValue(packs.get(request.id));
      const preset = pack?.presets.find((item) => item.path === request.path);
      if (!pack?.enabled || !preset || !importPresetEnabled(preset)) return;
      preset.state = request.state;
      preset.detail = limitDiagnostic(request.detail);
      packs.put(pack);
    });
  }

  // One IDB commit for all additions and management flags. Never replace
  // an existing file. Rollback only removes packages inserted by this call.
  export function writeRestorePacks(
    expected: ImportPack[],
    changes: ImportPack[],
    assets: Map<string, Map<string, Blob>>,
    undo = false,
  ): Promise<void> {
    return transact("readwrite", async (packs, files) => {
      const now: ImportPack[] = await requestValue(packs.getAll());
      if (!undo && JSON.stringify(now) !== JSON.stringify(expected)) throw new AppError("libraryChanged");
      for (const change of changes) {
        const old = expected.find((p) => p.id === change.id);
        if (undo) {
          if (old) packs.put(old);
          else {
            packs.delete(change.id);
            files.delete(IDBKeyRange.bound([change.id], [change.id, []], false, true));
          }
        } else if (old) packs.put(change);
        else {
          packs.add(change);
          for (const [path, file] of assets.get(change.id)!) files.add(file, [change.id, path]);
        }
      }
    });
  }
}
