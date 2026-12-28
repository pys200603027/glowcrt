namespace RetroCrt {
  export function importDescription(detail: string | Message): string {
    if (isMessage(detail)) return localize(detail);
    return typeof detail === "string" ? legacyImportDescription(detail) : "";
  }

  export async function inspectImport(name: string, assets: Map<string, Blob>): Promise<ImportPack> {
    const paths = [...assets.keys()].filter((path) => /\.glslp$/i.test(path)).sort();
    if (!paths.length || paths.length > importLimits.presets) throw new AppError("importEmpty");
    const provider = new ImportedShaderProvider(async (path) => {
      const blob = assets.get(path);
      if (!blob) throw new AppError("missingDependency", path);
      return blob;
    });
    const loader = new ShaderPresetLoader(provider);
    const presets: RetroCrt.ImportPreset[] = [];
    for (const path of paths) {
      try {
        const { passes, textures } = await loader.load(path);
        for (const texture of textures) texture.image.close();
        presets.push({
          path,
          state: "Ready",
          detail: msg("importPending"),
          passes: passes.length,
          textures: textures.length,
        });
      } catch (error) {
        const detail = limitDiagnostic(diagnosticOf(error));
        presets.push({
          path,
          state:
            detail.code === "missingDependency" || detail.code === "missingShader"
              ? "Missing Dependency"
              : "Unsupported",
          detail,
        });
      }
    }
    return {
      id: crypto.randomUUID(),
      name: name.slice(0, 120) || "Shader",
      enabled: true,
      bytes: [...assets.values()].reduce((total, blob) => total + blob.size, 0),
      presets,
      notices: [...assets.keys()].filter(importNotice),
    };
  }

  export function startImportManager(onPacks: (packs: ImportPack[]) => void) {
    const {
      importLimits,
      importAsset,
      importNotice,
      importPath,
      readShaderZip,
      listImportPacks,
      addImportPack,
      editImportPack,
      editImportPreset,
      extensionApi,
    } = RetroCrt;
    const preferences = new Preferences(extensionApi.storage.local);
    const form = document.querySelector<HTMLFormElement>("#import-form")!;
    const status = document.querySelector<HTMLElement>("#result")!;
    const library = document.querySelector<HTMLElement>("#packs")!;
    const zip = document.querySelector<HTMLInputElement>("#zip")!;
    const folder = document.querySelector<HTMLInputElement>("#folder")!;
    let busy = false;
    let refreshPending = false;
    const { copy } = RetroCrt;
    let currentPacks: ImportPack[] = [];
    let currentNotice = () => "";
    function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = "") {
      const node = document.createElement(tag);
      node.textContent = text;
      return node;
    }

    const tabs = browserAPI<"settings">().tabs;
    interface Impact {
      current: boolean;
      dirty: boolean;
      pending: boolean;
    }

    const dialog = element("dialog");
    dialog.className = "import-confirm";
    dialog.setAttribute("aria-labelledby", "import-confirm-title");
    const dialogTitle = element("h2");
    dialogTitle.id = "import-confirm-title";
    const explanation = element("p");
    const actions = element("form");
    actions.method = "dialog";
    actions.className = "actions";
    const cancel = element("button");
    cancel.value = "cancel";
    cancel.autofocus = true;
    const proceed = element("button");
    proceed.value = "confirm";
    actions.append(cancel, proceed);
    dialog.append(dialogTitle, explanation, actions);
    document.body.append(dialog);

    async function inspectImpact(ids: string[]) {
      const openTabs = ids.length ? await tabs.query({}) : [];
      const impacts = await Promise.all(
        openTabs.flatMap((tab) =>
          tab.id === undefined
            ? []
            : [
                tabs
                  .sendMessage(tab.id, { type: "retrocrt-import-impact", ids }, { frameId: 0 })
                  .then((value) => value as Impact | undefined)
                  .catch(() => undefined),
              ],
        ),
      );
      if (impacts.some((impact) => impact?.dirty)) throw new AppError("importBusy");
      return {
        current: impacts.filter((impact) => impact?.current).length,
        pending: impacts.filter((impact) => impact?.pending).length,
      };
    }

    async function confirmImpact(
      name: string,
      ids: string[],
      { action: operation, scope }: { action: "delete" | "disable"; scope: "pack" | "preset" },
    ): Promise<boolean> {
      const { current, pending } = await inspectImpact(ids);
      const items = await preferences.readAll();
      const depends = Object.entries(items).flatMap(([key, value]) => {
        const data = key.startsWith(customPrefix) ? readCustomPreset(value) : undefined;
        return data && ids.includes(data.base) ? [key.slice(customPrefix.length)] : [];
      });
      const affectedProfiles = Object.entries(items).filter(([id, item]) =>
        ids.includes(readProfile(id, item)?.base ?? ""),
      ).length;
      const selected = readPlaybackPreferences(items[playbackPreferencesKey]).defaultPresetId;
      const isDefault =
        selected &&
        (ids.includes(selected) ||
          depends.includes(selected) ||
          ids.includes(readProfile(selected, items[selected])?.base ?? ""));
      const remove = operation === "delete";
      const action = copy(remove ? RetroCrt.uiLabels.remove : RetroCrt.uiLabels.disable);
      dialogTitle.textContent = `${action} · ${name}`;
      const lines = [
        remove && scope === "preset" ? copy(RetroCrt.uiLabels.keepSharedFiles) : "",
        current ? RetroCrt.translate("affectedTabs", current) : "",
        pending ? RetroCrt.translate("pendingTabs", pending) : "",
        isDefault ? copy(RetroCrt.uiLabels.defaultUnavailable) : "",
        affectedProfiles ? RetroCrt.translate("affectedProfiles", affectedProfiles) : "",
        depends.length ? RetroCrt.translate("affectedPresets", depends.length) : "",
      ].filter(Boolean);
      explanation.textContent = lines.join("\n") || copy(RetroCrt.uiLabels.effectiveNow);
      cancel.textContent = copy(RetroCrt.uiLabels.cancel);
      proceed.textContent = action;
      dialog.returnValue = "";
      const confirmed = new Promise<boolean>((resolve) =>
        dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), { once: true }),
      );
      dialog.showModal();
      cancel.focus();
      if (!(await confirmed)) return false;
      await inspectImpact(ids);
      return true;
    }

    async function changeLibrary(action: () => Promise<void>) {
      await action();
      await preferences.notifyImports();
    }

    function notice(message: string | (() => string), error = false) {
      currentNotice = typeof message === "function" ? message : () => copy(message);
      status.textContent = currentNotice();
      status.dataset.state = error ? "error" : "ok";
      if (error) status.title = status.textContent;
      else status.removeAttribute("title");
    }

    async function operate(action: () => Promise<void>) {
      if (busy) return;
      busy = true;
      form.inert = library.inert = true;
      try {
        await action();
      } catch (error) {
        const reason = limitDiagnostic(diagnosticOf(error));
        notice(() => localize(reason), true);
      } finally {
        busy = false;
        form.inert = library.inert = false;
        if (refreshPending) {
          refreshPending = false;
          void refresh();
        }
      }
    }

    async function render() {
      currentPacks = await listImportPacks();
      draw();
      onPacks(currentPacks);
    }

    function draw() {
      const packs = currentPacks;
      status.textContent = currentNotice();
      if (status.dataset.state === "error") status.title = status.textContent;
      const open = new Set([...library.querySelectorAll("details[open]")].map((node) => node.id));
      library.replaceChildren();
      if (!packs.length) {
        const empty = element("p", copy(RetroCrt.uiLabels.noPacks));
        empty.dataset.libraryEmpty = "";
        library.append(empty);
      }
      for (const pack of packs.sort((left, right) => left.name.localeCompare(right.name, "zh-CN"))) {
        const card = element("article");
        card.className = "card";
        card.dataset.librarySearch = [
          pack.name,
          copy(RetroCrt.uiLabels.importFilter),
          RetroCrt.uiLabels.importFilter,
          "Imported",
          ...pack.presets.filter((preset) => preset.management !== "deleted").map((preset) => preset.path),
        ]
          .join("\n")
          .toLowerCase();
        const presets = pack.presets.filter((preset) => preset.management !== "deleted");
        const ids = presets.map((preset) => importPresetId(pack.id, preset.path));
        const heading = element("header");
        const title = element("h3", pack.name);
        const ready = pack.enabled
          ? presets.filter((item) => importPresetEnabled(item) && item.state === "Ready").length
          : 0;
        const packStatus = copy(pack.enabled ? RetroCrt.uiLabels.enabled : RetroCrt.uiLabels.disabled);
        const summary = element("p", RetroCrt.translate("packCount", presets.length, ready, packStatus));
        const controls = element("div");
        controls.className = "actions";
        const toggle = element(
          "button",
          copy(pack.enabled ? RetroCrt.uiLabels.disable : RetroCrt.uiLabels.enable),
        );
        const remove = element("button", copy(RetroCrt.uiLabels.remove));
        const details = element("details");
        details.id = pack.id;
        details.open = open.has(pack.id);
        toggle.addEventListener("click", () => {
          void operate(async () => {
            if (pack.enabled && !(await confirmImpact(pack.name, ids, { action: "disable", scope: "pack" })))
              return;
            await changeLibrary(() => editImportPack(pack.id, !pack.enabled));
            await render();
            notice(() =>
              RetroCrt.translate(
                "packToggle",
                pack.name,
                RetroCrt.copy(pack.enabled ? RetroCrt.uiLabels.disabled : RetroCrt.uiLabels.enabled),
              ),
            );
          });
        });
        remove.addEventListener("click", () => {
          void operate(async () => {
            if (!(await confirmImpact(pack.name, ids, { action: "delete", scope: "pack" }))) return;
            await changeLibrary(() => editImportPack(pack.id, null));
            await render();
            notice(() => RetroCrt.translate("packRemoved", pack.name));
          });
        });
        details.append(element("summary", copy(RetroCrt.uiLabels.diagnostics)));
        if (!presets.length) details.append(element("p", copy(RetroCrt.uiLabels.packEmpty)));
        for (const preset of presets) {
          const row = element("section");
          const label = element(
            "strong",
            english()
              ? preset.state
              : chineseUI(
                  (
                    {
                      Ready: RetroCrt.uiLabels.ready,
                      Unsupported: RetroCrt.uiLabels.unsupported,
                      "Missing Dependency": RetroCrt.uiLabels.missingDependency,
                      "Compile Failed": RetroCrt.uiLabels.compileFailed,
                      "Runtime Failed": RetroCrt.uiLabels.runtimeFailed,
                    } as const
                  )[preset.state],
                ),
          );
          label.className = preset.state === "Ready" ? "ready" : "failed";
          row.className = "import-preset-row";
          row.dataset.importPreset = preset.path;
          const name = importPresetName(preset.path);
          const identity = element("div");
          identity.append(element("strong", name), element("code", preset.path));
          const control = element("div");
          control.className = "actions";
          const independent = preset.management !== "disabled";
          const enable = element("input");
          enable.type = "checkbox";
          enable.className = "switch";
          enable.setAttribute("role", "switch");
          enable.setAttribute("aria-label", `${copy(RetroCrt.uiLabels.enableIndividually)} · ${name}`);
          enable.checked = independent;
          const hide = element("button");
          hide.type = "button";
          hide.className = "import-preset-delete";
          hide.title = `${copy(RetroCrt.uiLabels.removeFilter)} · ${name}`;
          hide.setAttribute("aria-label", hide.title);
          hide.innerHTML =
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7"/></svg>';
          const id = importPresetId(pack.id, preset.path);
          const changePreset = (state: "enabled" | "disabled" | "deleted") =>
            void operate(async () => {
              if (
                state !== "enabled" &&
                !(await confirmImpact(name, [id], {
                  action: state === "deleted" ? "delete" : "disable",
                  scope: "preset",
                }))
              )
                return;
              await changeLibrary(() => editImportPreset(pack.id, preset.path, state));
              if (state === "deleted") {
                try {
                  await preferences.setFavorite(id, false);
                } finally {
                  await render();
                }
              } else await render();
              notice(RetroCrt.uiLabels.filterUpdated);
            });
          enable.addEventListener("change", () => {
            const requested = enable.checked;
            enable.checked = independent;
            changePreset(requested ? "enabled" : "disabled");
          });
          hide.addEventListener("click", () => changePreset("deleted"));
          control.append(enable, hide);
          if (!pack.enabled) label.textContent = copy(RetroCrt.uiLabels.packDisabled);
          else if (!independent) label.textContent = copy(RetroCrt.uiLabels.filterDisabled);
          row.append(
            identity,
            control,
            label,
            element(
              "p",
              preset.passes === undefined
                ? importDescription(preset.detail)
                : `${preset.passes} Pass · ${preset.textures} PNG · ${importDescription(preset.detail)}`,
            ),
          );
          details.append(row);
        }
        if (pack.notices.length)
          details.append(
            element("p", RetroCrt.translate("includedNotices", pack.notices.join(english() ? ", " : "、"))),
          );
        controls.append(toggle, remove);
        heading.append(title, controls);
        card.append(heading, summary, details);
        library.append(card);
      }
    }

    function readFolder(files: File[]): Map<string, Blob> {
      if (files.length > importLimits.files) throw new AppError("folderCount");
      const assets = new Map<string, Blob>();
      const seen = new Set<string>();
      let bytes = 0;
      for (const file of files) {
        const fullPath = importPath(file.webkitRelativePath);
        const path = importPath(fullPath.slice(fullPath.indexOf("/") + 1));
        bytes += file.size;
        if (file.size > importLimits.file || bytes > importLimits.expanded) throw new AppError("folderSize");
        if (seen.has(path)) throw new AppError("duplicatePath", path);
        seen.add(path);
        if (importAsset(path) || importNotice(path)) assets.set(path, file);
      }
      return assets;
    }

    async function importSelection(files: File[], directory: boolean) {
      notice(RetroCrt.uiLabels.validatingFiles);
      const assets = directory ? readFolder(files) : await readShaderZip(files[0]);
      const name = directory
        ? files[0].webkitRelativePath.split("/")[0]
        : files[0].name.replace(/\.zip$/i, "");
      const pack = await inspectImport(name, assets);
      const { presets } = pack;
      await changeLibrary(() => addImportPack(pack, assets));
      await render();
      document.getElementById(pack.id)!.setAttribute("open", "");
      const ready = presets.filter((item) => item.state === "Ready").length;
      notice(() => RetroCrt.translate("packAdded", pack.name, ready, presets.length));
    }

    for (const input of [zip, folder]) {
      input.addEventListener("change", () => {
        const files = [...(input.files ?? [])];
        input.value = "";
        if (files.length) void operate(() => importSelection(files, input === folder));
      });
    }
    const refresh = () => {
      if (busy) {
        refreshPending = true;
        return;
      }
      void operate(render);
    };
    document.querySelector("#refresh")!.addEventListener("click", refresh);
    window.addEventListener("focus", () => {
      if (!document.querySelector('[data-library-view="imported"]')?.hasAttribute("hidden")) void refresh();
    });
    void refresh();
    return { refresh, draw };
  }
}
