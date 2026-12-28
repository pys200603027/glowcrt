namespace RetroCrt {
  type Entries = Record<string, unknown>;
  type Files = Map<string, Blob>;
  interface PackRecord {
    id: string;
    name: string;
    enabled: boolean;
    fingerprint: string;
    states: [string, "enabled" | "disabled" | "deleted"][];
    paths?: string[];
  }
  const knownKeys = [
    themeKey,
    languageKey,
    menuKey,
    menuColorKey,
    developerKey,
    playbackPreferencesKey,
    playbackMemoryKey,
    "retrocrtTelevision",
  ];
  const displayPrefix = "retrocrtDisplay:";
  const isSetting = (key: string) =>
    knownKeys.includes(key) ||
    [customPrefix, profilePrefix, favoritePrefix, displayPrefix].some((p) => key.startsWith(p));
  const local = extensionApi.storage.local;
  const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
  function check(valid: unknown): asserts valid {
    if (!valid) throw new AppError("backupInvalid");
  }
  function record(value: unknown): value is Entries {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }
  async function getSettings() {
    return Object.fromEntries(Object.entries(await local.get(null)).filter(([key]) => isSetting(key)));
  }
  function same(a: unknown, b: unknown): boolean {
    if (a === b) return true;
    if (Array.isArray(a))
      return Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
    if (!record(a) || !record(b)) return false;
    return (
      Object.keys(a).length === Object.keys(b).length &&
      Object.entries(a).every(([k, v]) => Object.hasOwn(b, k) && same(v, b[k]))
    );
  }
  const mib = 1024 ** 2;

  // Store-only ZIP32. File names in the archive are numeric slots. Real
  // paths stay in the checked manifest, including original Unicode names.
  async function archive(entries: Files) {
    const chunks: BlobPart[] = [],
      index: BlobPart[] = [];
    let offset = 0,
      length = 0;
    for (const [path, file] of entries) {
      const name = new TextEncoder().encode(path);
      const crc = crc32(new Uint8Array(await file.arrayBuffer()));
      function header(central: boolean) {
        const size = central ? 46 : 30;
        const view = new DataView(new ArrayBuffer(size + name.length));
        const u16 = (p: number, v: number) => view.setUint16(p, v, true);
        const u32 = (p: number, v: number) => view.setUint32(p, v, true);
        const n = central ? 2 : 0;
        u32(0, central ? 0x02014b50 : 0x04034b50);
        u16(4, 20);
        u16(4 + n, 20);
        u16(12 + n, 33);
        u32(14 + n, crc);
        u32(18 + n, file.size);
        u32(22 + n, file.size);
        u16(26 + n, name.length);
        if (central) u32(42, offset);
        new Uint8Array(view.buffer).set(name, size);
        return view.buffer;
      }
      const head = header(false),
        entry = header(true);
      chunks.push(head, file);
      index.push(entry);
      offset += head.byteLength + file.size;
      length += entry.byteLength;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    for (const pos of [8, 10]) end.setUint16(pos, entries.size, true);
    end.setUint32(12, length, true);
    end.setUint32(16, offset, true);
    return new Blob([...chunks, ...index, end.buffer], { type: "application/zip" });
  }

  async function downloadBackup(full: boolean) {
    const settings = await getSettings(),
      packs: PackRecord[] = [],
      files: Files = new Map();
    const current = await listImportPacks();
    for (const pack of current) {
      const assets = full || !pack.fingerprint ? await readPackFiles(pack.id) : undefined;
      const fingerprint = assets ? await packFingerprint(assets) : pack.fingerprint!;
      check(!pack.fingerprint || pack.fingerprint === fingerprint);
      const paths = full ? [...assets!.keys()] : undefined;
      paths?.forEach((path, i) => files.set(`imported/${packs.length}/${i}`, assets!.get(path)!));
      packs.push({
        id: pack.id,
        name: pack.name,
        enabled: pack.enabled,
        fingerprint,
        paths,
        states: pack.presets.map((p) => [p.path, p.management ?? "enabled"]),
      });
    }
    const now = new Date().toISOString();
    const doc = new Blob(
      [JSON.stringify({ format: "RetroCRT", version: 1, created: now, full, settings, packs })],
      { type: "application/json" },
    );
    check(
      doc.size <= 24 * mib && same(settings, await getSettings()) && same(current, await listImportPacks()),
    );
    files.set("manifest.json", doc);
    const url = URL.createObjectURL(full ? await archive(files) : doc);
    const link = document.createElement("a");
    link.href = url;
    link.download =
      "GlowCRT-" + (full ? "Backup-" : "Settings-") + now.slice(0, 10) + (full ? ".zip" : ".json");
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  function validTV(input: unknown) {
    check(record(input));
    const clean = readTV(input);
    check(
      Object.entries(input).every(
        ([key, v]) => Object.hasOwn(clean, key) && clean[key as keyof TelevisionSettings] === v,
      ),
    );
    return clean;
  }
  // Retired built-ins are missing dependencies. Never remap their settings by display name.
  const retired = (id: string) =>
    /^(?:libretro\/(?:crt\/crt-(?:easymode|aperture|geom|royale)|handheld\/lcd-grid-v2|ntsc\/ntsc-svideo|sharpen\/adaptive-sharpen)\.glslp|recommended:(?:anime-tv|pixel-game-tv|pixel-game-pvm))$/.test(
      id,
    );
  const supportedBase = (id: string) =>
    Object.hasOwn(backupRanges, id) ||
    id === original ||
    recommendedPresets.some((p) => p.path === id) ||
    /^imported:[0-9a-f-]{36}:.+\.glslp$/i.test(id);
  const validId = (id: unknown) =>
    typeof id === "string" &&
    id.length <= 600 &&
    (supportedBase(id) || /^(custom|profile):[0-9a-f-]{36}$/.test(id));

  async function prepareRestore(file: File) {
    const full = /\.zip$/i.test(file.name);
    check(full || (/\.json$/i.test(file.name) && file.size <= 24 * mib));
    const files = full ? await readShaderZip(file, true) : new Map([["manifest.json", file]]);
    const manifest = files.get("manifest.json");
    check(manifest && manifest.size <= 24 * mib);
    const doc: unknown = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(await manifest.arrayBuffer()),
    );
    check(
      record(doc) &&
        doc.format === "RetroCRT" &&
        doc.version === 1 &&
        doc.full === full &&
        record(doc.settings) &&
        Array.isArray(doc.packs) &&
        doc.packs.length <= importLimits.packs,
    );
    const before = await getSettings(),
      existing = await listImportPacks();
    const assets = new Map<string, Files>(),
      added: ImportPack[] = [],
      updated: ImportPack[] = [];
    const aliases = new Map<string, string>(),
      seen = new Set<string>(),
      missing = new Set<string>();
    const inactive = new Set<string>();
    let conflicts = 0,
      total = existing.reduce((sum, p) => sum + p.bytes, 0);
    const fingerprints = new Map<string, ImportPack>();
    for (const p of existing)
      fingerprints.set(p.fingerprint ?? (await packFingerprint(await readPackFiles(p.id))), p);
    for (const [i, entry] of doc.packs.entries()) {
      check(
        record(entry) &&
          typeof entry.id === "string" &&
          uuid.test(entry.id) &&
          !aliases.has(entry.id) &&
          typeof entry.name === "string" &&
          entry.name.length <= 120 &&
          typeof entry.enabled === "boolean" &&
          typeof entry.fingerprint === "string" &&
          /^[0-9a-f]{64}$/.test(entry.fingerprint) &&
          !seen.has(entry.fingerprint) &&
          Array.isArray(entry.states) &&
          entry.states.length <= importLimits.presets,
      );
      seen.add(entry.fingerprint);
      const existingPack = fingerprints.get(entry.fingerprint);
      check(!existing.some((p) => p.id === entry.id && p.id !== existingPack?.id));
      const id = existingPack?.id ?? entry.id;
      aliases.set(entry.id, id);
      let pack = existingPack;
      if (full) {
        check(
          Array.isArray(entry.paths) && entry.paths.length > 0 && entry.paths.length <= importLimits.files,
        );
        const group: Files = new Map();
        let bytes = 0;
        for (const [j, path] of entry.paths.entries()) {
          const key = `imported/${i}/${j}`,
            blob = files.get(key);
          check(
            typeof path === "string" &&
              importPath(path) === path &&
              (importAsset(path) || importNotice(path)) &&
              !group.has(path) &&
              blob &&
              blob.size <= importLimits.file,
          );
          bytes += blob.size;
          group.set(path, blob);
          files.delete(key);
        }
        check(bytes <= importLimits.expanded && (await packFingerprint(group)) === entry.fingerprint);
        if (!pack) {
          total += bytes;
          check(total <= importLimits.library && added.length + existing.length < importLimits.packs);
          pack = { ...(await inspectImport(entry.name, group)), id, fingerprint: entry.fingerprint };
          assets.set(id, group);
        }
      }
      const states = new Map<string, ImportPreset["management"]>();
      for (const pair of entry.states) {
        check(
          Array.isArray(pair) &&
            pair.length === 2 &&
            typeof pair[0] === "string" &&
            importPath(pair[0]) === pair[0] &&
            !states.has(pair[0]) &&
            ["enabled", "disabled", "deleted"].includes(pair[1]),
        );
        states.set(pair[0], pair[1] === "enabled" ? undefined : pair[1]);
      }
      if (!pack) {
        missing.add(entry.name);
        continue;
      }
      check(states.size === pack.presets.length && pack.presets.every((p) => states.has(p.path)));
      const incoming: ImportPack = {
        ...pack,
        enabled: entry.enabled,
        presets: pack.presets.map((p) => {
          const copy = { ...p };
          // Never revive a locally removed filter by restoring a matching pack.
          const status = p.management === "deleted" ? "deleted" : states.get(p.path);
          if (status) copy.management = status;
          else delete copy.management;
          return copy;
        }),
      };
      if (!existingPack) added.push(incoming);
      else if (!same(incoming, existingPack)) {
        updated.push(incoming);
        conflicts++;
      }
      for (const p of incoming.presets) if (!p.passes && p.management !== "deleted") inactive.add(p.path);
    }
    check(files.size === 1);
    const packs = [...existing, ...added];
    const unavailable = new Set<string>();
    for (const p of packs)
      for (const item of p.presets) {
        if (item.management === "deleted") unavailable.add(importPresetId(p.id, item.path));
      }
    const mapId = (id: string) =>
      id.replace(/^imported:([0-9a-f-]{36}):/, (_, key) => "imported:" + (aliases.get(key) ?? key) + ":");
    const ranges = new Map<string, ReadonlyMap<string, ShaderParameter>>();
    async function validateValues(base: string, values: Record<string, number>) {
      if (retired(base)) {
        missing.add(base);
        return false;
      }
      check(supportedBase(base));
      if (base.startsWith("imported:")) {
        const id = base.slice(9, 45),
          path = base.slice(46);
        check(importPath(path) === path && uuid.test(id));
        const entry = packs.find((p) => p.id === id)?.presets.find((p) => p.path === path);
        if (!entry) {
          missing.add(path);
          return false;
        }
        if (entry.passes && !ranges.has(base)) {
          const group = assets.get(id) ?? (await readPackFiles(id));
          const loader = new ShaderPresetLoader(
            new ImportedShaderProvider(async (name) => {
              const blob = group.get(name);
              check(blob);
              return blob;
            }),
          );
          const loaded = await loader.load(path);
          for (const texture of loaded.textures) texture.image.close();
          ranges.set(base, loaded.parameterInfo);
        }
        if (!entry.passes) {
          inactive.add(path);
          return false;
        }
        for (const [key, value] of Object.entries(values)) {
          const info = ranges.get(base)!.get(key);
          check(info && !info.conflict && parameterInRange(info, value));
        }
      } else {
        const path = recommendedPresets.find((p) => p.path === base)?.base ?? base;
        for (const [key, value] of Object.entries(values)) {
          const pair = backupRanges[path]?.[key];
          check(Array.isArray(pair) && Number.isFinite(value) && value >= pair[0] && value <= pair[1]);
        }
      }
      return true;
    }
    const incoming: Entries = Object.create(null);
    const choices: Record<string, unknown[]> = {
      [themeKey]: ["auto", "light", "dark"],
      [languageKey]: ["bilingual", "zh-CN", "zh-TW", "en"],
      [menuKey]: ["tv", "standard"],
      [menuColorKey]: ["blue", "green"],
      [developerKey]: [true, false],
    };
    const values = Object.entries(doc.settings);
    for (const [key, value] of values) {
      check(isSetting(key));
      if (Object.hasOwn(choices, key)) {
        check(choices[key].includes(value));
        incoming[key] = value;
      } else if (key === "retrocrtTelevision") incoming[key] = validTV(value);
      else if (key.startsWith(displayPrefix)) {
        const match =
          /^retrocrtDisplay:(window|full):(scanlines|libretro\/crt\/crt-(?:royale|aperture)\.glslp)$/.exec(
            key,
          );
        if (match && retired(match[2])) {
          missing.add(match[2]);
          continue;
        }
        check(match && record(value));
        await validateValues(match[2], value as Record<string, number>);
        incoming[key] = value;
      } else if (key.startsWith(customPrefix) || key.startsWith(profilePrefix)) {
        const profile = key.startsWith(profilePrefix);
        const parsed = readCustomPreset(value);
        check(
          parsed &&
            record(value) &&
            (profile
              ? uuid.test(key.slice(profilePrefix.length)) &&
                value.id === key &&
                typeof value.favorite === "boolean"
              : key.startsWith(customPrefix + "custom:") && uuid.test(key.slice(customPrefix.length + 7))),
        );
        parsed.base = mapId(parsed.base);
        if (!(await validateValues(parsed.base, parsed.values))) continue;
        incoming[key] = profile
          ? { ...parsed, id: key, favorite: value.favorite, tv: validTV(value.tv) }
          : parsed;
      }
    }
    function reference(id: unknown) {
      if (id === null) return null;
      if (typeof id === "string" && retired(id)) {
        missing.add(id);
        return null;
      }
      check(typeof id === "string" && validId(id));
      const ref = mapId(id);
      if (ref.startsWith("imported:")) {
        if (!packs.some((p) => p.presets.some((item) => importPresetId(p.id, item.path) === ref))) {
          missing.add(ref.slice(46));
          return null;
        }
      } else if (!supportedBase(ref)) {
        const key = ref.startsWith(profilePrefix) ? ref : customPrefix + ref;
        if (!Object.hasOwn(incoming, key) && !Object.hasOwn(before, key)) {
          missing.add(ref);
          return null;
        }
      }
      return ref;
    }
    for (const [key, value] of values) {
      if (key.startsWith(favoritePrefix)) {
        check(value === true);
        const ref = reference(key.slice(favoritePrefix.length));
        if (ref && !unavailable.has(ref)) incoming[favoritePrefix + ref] = true;
      } else if (key === playbackPreferencesKey) {
        check(record(value) && value.strategy === readPlaybackPreferences(value).strategy);
        const id = reference(value.defaultPresetId);
        if (!value.defaultPresetId || id) incoming[key] = { strategy: value.strategy, defaultPresetId: id };
      } else if (key === playbackMemoryKey) {
        check(record(value) && typeof value.enabled === "boolean");
        const ref = reference(value.selectedPresetId),
          profile = reference(value.profileId ?? null);
        if ((!value.selectedPresetId || ref) && (!value.profileId || profile))
          incoming[key] = {
            enabled: value.enabled,
            selectedPresetId: ref,
            ...(profile ? { profileId: profile } : {}),
          };
      }
    }
    const merge: Entries = {};
    for (const [key, value] of Object.entries(incoming)) {
      if (!Object.hasOwn(before, key)) merge[key] = value;
      else if (!same(before[key], value)) conflicts++;
    }
    const keys = Object.keys(incoming);
    const count = (prefix: string) => keys.filter((k) => k.startsWith(prefix)).length;
    return {
      conflicts,
      missing: [...missing],
      inactive: [...inactive],
      favorites: count(favoritePrefix),
      profiles: count(profilePrefix),
      presets: count(customPrefix),
      packs: doc.packs.length,
      full,
      async apply(replace: boolean) {
        const changes = replace ? [...added, ...updated] : added;
        const settings = replace ? incoming : merge;
        await guardRestore();
        if (!same(before, await getSettings()) || !same(existing, await listImportPacks()))
          throw new AppError("backupChanged");
        if (!changes.length && !Object.keys(settings).length) return false;
        if (changes.length) await writeRestorePacks(existing, changes, assets);
        try {
          if (changes.length) {
            await guardRestore();
            if (!same(before, await getSettings())) throw new AppError("backupChanged");
          }
          await local.set({ ...settings, [importRevision]: crypto.randomUUID() });
        } catch (error) {
          if (changes.length) await writeRestorePacks(existing, changes, assets, true);
          throw error;
        }
        return true;
      },
    };
  }

  async function guardRestore() {
    const tabs = browserAPI<"settings">().tabs;
    const results = await Promise.all(
      (await tabs.query({})).map((tab) =>
        tab.id === undefined
          ? undefined
          : tabs
              .sendMessage(tab.id, { type: "retrocrt-backup-impact" }, { frameId: 0 })
              .catch((e: unknown) => {
                if (!messageOf(e).includes("Receiving end does not exist")) throw e;
                return undefined;
              }),
      ),
    );
    if (results.some((r) => r?.busy)) throw new AppError("backupBusy");
  }

  export function attachBackup(
    feedback: (target: HTMLElement, key: string | (() => string), failed?: boolean) => void,
  ) {
    const el = (id: string) => document.getElementById("backup-" + id)!;
    const status = el("result"),
      dialog = el("preview") as HTMLDialogElement;
    const picker = el("file") as HTMLInputElement;
    const replace = dialog.querySelector<HTMLInputElement>('[value="replace"]')!;
    const notice = (key: string) => feedback(status, key);
    let active = false;
    async function run(job: () => Promise<void>) {
      if (active) return;
      active = true;
      document.querySelector<HTMLElement>(".backup .actions")!.inert = true;
      notice(RetroCrt.uiLabels.checkingBackup);
      try {
        await job();
      } catch (e) {
        const reason = limitDiagnostic(diagnosticOf(e));
        feedback(
          status,
          () => copy(RetroCrt.uiLabels.actionIncomplete) + " " + localize(reason).slice(0, 150),
          true,
        );
      } finally {
        active = false;
        document.querySelector<HTMLElement>(".backup .actions")!.inert = false;
      }
    }
    for (const full of [false, true]) {
      el(full ? "zip" : "json").onclick = () =>
        void run(async () => {
          await downloadBackup(full);
          notice(RetroCrt.uiLabels.downloadRequested);
        });
    }
    el("open").onclick = () => picker.click();
    picker.onchange = () => {
      const file = picker.files?.[0];
      picker.value = "";
      if (!file) return;
      void run(async () => {
        const plan = await prepareRestore(file);
        el("summary").textContent = plan.full
          ? copy(RetroCrt.uiLabels.fullBackup)
          : copy(RetroCrt.uiLabels.settingsOnly);
        const counts = el("counts");
        counts.replaceChildren();
        for (const [label, n] of [
          [RetroCrt.uiLabels.favorites, plan.favorites],
          [RetroCrt.uiLabels.customPresets, plan.presets],
          [RetroCrt.uiLabels.profiles, plan.profiles],
          [RetroCrt.uiLabels.packs, plan.packs],
          [RetroCrt.uiLabels.conflicts, plan.conflicts],
        ] as const) {
          const key = document.createElement("dt"),
            val = document.createElement("dd");
          key.textContent = copy(label);
          val.textContent = String(n);
          counts.append(key, val);
        }
        const warning = (items: string[], label: string) =>
          items.length ? copy(label) + " (" + items.length + ") " + items.slice(0, 3).join(" · ") : "";
        el("warning").textContent = [
          warning(plan.missing, RetroCrt.uiLabels.skippedDependencies),
          warning(plan.inactive, RetroCrt.uiLabels.incompatible),
        ]
          .filter(Boolean)
          .join("\n");
        dialog.querySelector<HTMLInputElement>('[value="merge"]')!.checked = true;
        replace.disabled = !plan.conflicts;
        el("cancel").onclick = () => dialog.close("cancel");
        el("apply").onclick = () => {
          if (replace.checked && !confirm(copy(RetroCrt.uiLabels.confirmOverwrite))) return;
          dialog.close("apply");
        };
        dialog.returnValue = "";
        const decision = new Promise<boolean>((ok) =>
          dialog.addEventListener("close", () => ok(dialog.returnValue === "apply"), { once: true }),
        );
        dialog.showModal();
        el("cancel").focus();
        if (!(await decision)) {
          notice(RetroCrt.uiLabels.restoreCanceled);
          return;
        }
        const written = await navigator.locks.request("retrocrt-local-restore", () =>
          plan.apply(replace.checked),
        );
        notice(written ? RetroCrt.uiLabels.restoreComplete : RetroCrt.uiLabels.nothingToRestore);
      });
    };
  }
}
