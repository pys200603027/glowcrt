namespace RetroCrt {
  export function confirmResourceRemoval(name: string, remove: boolean): boolean {
    const action = remove
      ? RetroCrt.copy(RetroCrt.uiLabels.remove)
      : RetroCrt.copy(RetroCrt.uiLabels.disable);
    return window.confirm(RetroCrt.translate("removeResource", action, name));
  }
}

(() => {
  const { copy, extensionApi, favoritePrefix, customPrefix, importRevision, playbackPreferencesKey } =
    RetroCrt;
  const preferences = new RetroCrt.Preferences(extensionApi.storage.local);

  // Library and settings data
  let activeLibrary = "builtin";
  let shortcuts: { name?: string; shortcut?: string }[] | null = null;
  let packs: RetroCrt.ImportPack[] = [];
  let items: Record<string, unknown> = {};
  let prefs = RetroCrt.readPlaybackPreferences(null);

  // Outstanding reads and writes
  let playbackLoaded = false;
  let savingPlayback = false;
  let savingAppearance: HTMLSelectElement | null = null;
  let savingColor = false;
  let libraryBusy = false;
  let readSequence = 0;
  let updatesQueued = false;

  const byId = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
  const controls = {
    theme: byId<HTMLSelectElement>("theme"),
    language: byId<HTMLSelectElement>("language"),
    strategy: byId<HTMLFieldSetElement>("playback-strategy"),
    defaultFilter: byId<HTMLSelectElement>("playback-default"),
    defaultRow: byId("playback-default-row"),
  };
  const playerOptions = byId("playback-result");
  const appearanceResult = byId("appearance-result");
  const libraryResult = byId("library-result");
  const librarySearch = byId<HTMLInputElement>("library-search");
  const clearSearch = byId<HTMLButtonElement>("clear-library-search");
  const libraryResults = RetroCrt.requiredElement<HTMLElement>(document, ".library-results");
  const browser = RetroCrt.browserAPI<"settings">();
  const libraryViews: Readonly<Record<string, string>> = {
    "shader-management": "builtin",
    imported: "imported",
    custom: "custom",
    favorites: "favorites",
  };
  const views = [...document.querySelectorAll<HTMLElement>("[data-view]")];
  const navigation = [...document.querySelectorAll<HTMLAnchorElement>(".sidebar nav a")];
  const libraryTabs = [...document.querySelectorAll<HTMLAnchorElement>("[data-library]")];
  const collections = [...document.querySelectorAll<HTMLElement>("[data-library-view]")];
  const translate = RetroCrt.bindStaticCopy(document.body);
  const manifest = browser.runtime.getManifest();
  for (const node of document.querySelectorAll("[data-version]")) node.textContent = `v${manifest.version}`;
  const feedback = new Map<HTMLElement, string | (() => string)>();

  function showFeedback(target: HTMLElement, key: string | (() => string), failed = false): void {
    feedback.set(target, key);
    target.textContent = typeof key === "function" ? key() : copy(key);
    target.dataset.state = failed ? "error" : "ok";
  }

  function applySearch(): void {
    const query = librarySearch.value.trim().toLowerCase();
    clearSearch.hidden = !librarySearch.value;
    const collection = collections.find((node) => node.dataset.libraryView === activeLibrary);
    const cards = [...(collection?.querySelectorAll<HTMLElement>("[data-library-search]") ?? [])];
    let matches = 0;
    for (const card of cards) {
      card.hidden = !card.dataset.librarySearch!.includes(query);
      if (!card.hidden) matches++;
    }
    if (collection) {
      const empty = collection.querySelector<HTMLElement>("[data-library-empty]");
      if (empty) empty.hidden = !!query;
    }
    byId("library-search-empty").hidden = !query || matches > 0;
  }

  function renderShortcuts(): void {
    for (const [name, id] of [
      ["toggle-filter", "shortcut-toggle"],
      ["compare-original", "shortcut-compare"],
    ]) {
      byId(id).textContent = shortcuts
        ? shortcuts.find((entry) => entry.name === name)?.shortcut || copy(RetroCrt.uiLabels.unset)
        : copy(RetroCrt.uiLabels.shortcutsUnavailable);
    }
  }

  async function refreshShortcuts(): Promise<void> {
    try {
      shortcuts = await browser.commands.getAll();
    } catch {
      shortcuts = null;
    }
    renderShortcuts();
  }

  function navigate(): void {
    const hash = location.hash.slice(1) || "general";
    const view = Object.hasOwn(libraryViews, hash)
      ? "shader-management"
      : hash === "licenses"
        ? "about"
        : hash;
    const section = views.some((node) => node.dataset.view === view) ? view : "general";
    const library = Object.hasOwn(libraryViews, hash) ? libraryViews[hash] : "builtin";
    const viewChanged = document.body.dataset.settingsView !== section;
    document.body.dataset.settingsView = section;
    if (activeLibrary !== library || viewChanged) libraryResults.scrollTop = 0;
    activeLibrary = library;
    for (const node of views) node.hidden = node.dataset.view !== section;
    for (const link of navigation)
      link.setAttribute("aria-current", link.hash === `#${section}` ? "page" : "false");
    for (const link of libraryTabs)
      link.setAttribute("aria-current", link.dataset.library === library ? "page" : "false");
    for (const node of collections) node.hidden = node.dataset.libraryView !== library;
    if (viewChanged) window.scrollTo(0, 0);
    if (hash === "licenses") byId("licenses").scrollIntoView();
    applySearch();
  }

  function renderPlayback(): void {
    if (!savingPlayback) {
      const selected = controls.strategy.querySelector<HTMLInputElement>(`[value="${prefs.strategy}"]`);
      if (selected) selected.checked = true;
    }
    controls.defaultFilter.replaceChildren(new Option(copy(RetroCrt.uiLabels.choosePreset), ""));
    for (const preset of RetroCrt.effects) {
      if (preset.path === RetroCrt.original) continue;
      const label = [RetroCrt.presetTitle(preset), RetroCrt.presetSubtitle(preset)]
        .filter(Boolean)
        .join(" · ");
      controls.defaultFilter.append(new Option(label, preset.path));
    }
    const group = document.createElement("optgroup");
    group.label = copy(RetroCrt.uiLabels.profiles);
    for (const [id, value] of Object.entries(items)) {
      const profile = RetroCrt.readProfile(id, value);
      if (profile && Object.hasOwn(RetroCrt.effectNames, profile.base))
        group.append(new Option(profile.name, id));
    }
    if (group.children.length) controls.defaultFilter.append(group);
    if (
      prefs.defaultPresetId &&
      !Array.from(controls.defaultFilter.options).some((o) => o.value === prefs.defaultPresetId)
    ) {
      const missing = new Option(copy(RetroCrt.uiLabels.previousUnavailable), prefs.defaultPresetId);
      missing.disabled = true;
      controls.defaultFilter.append(missing);
    }
    controls.defaultFilter.value = prefs.defaultPresetId ?? "";
    const strategyLabel = controls.strategy.querySelector("input:checked + span strong")?.textContent ?? "";
    const defaultLabel =
      prefs.strategy === "default" && prefs.defaultPresetId
        ? controls.defaultFilter.selectedOptions[0]?.textContent
        : "";
    byId("summary-playback").textContent = [strategyLabel, defaultLabel].filter(Boolean).join(" · ");
    controls.defaultRow.hidden = prefs.strategy !== "default";
    controls.strategy.disabled = controls.defaultFilter.disabled = !playbackLoaded || savingPlayback;
  }

  async function savePlayback(): Promise<void> {
    if (savingPlayback) return;
    const checked = controls.strategy.querySelector<HTMLInputElement>("input:checked");
    const previous = prefs;
    const next = RetroCrt.readPlaybackPreferences({
      strategy: checked?.value,
      defaultPresetId: controls.defaultFilter.value || null,
    });
    savingPlayback = true;
    prefs = next;
    renderPlayback();
    try {
      await preferences.savePlayback(next);
      showFeedback(playerOptions, RetroCrt.uiLabels.savedNextVideo);
    } catch {
      prefs = previous;
      showFeedback(playerOptions, RetroCrt.uiLabels.saveFailed, true);
    } finally {
      savingPlayback = false;
      renderPlayback();
    }
  }

  function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = ""): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }

  function button(name: string, action: () => void): HTMLButtonElement {
    const node = element("button", copy(name));
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }

  function baseName(entry: RetroCrt.PresetEntry): string {
    const base = RetroCrt.parameterShader(entry.path);
    return (
      RetroCrt.effectNames[base] ??
      (base.startsWith("imported:")
        ? base
            .split("/")
            .at(-1)
            ?.replace(/^imported:[^:]+:/, "")
            .replace(/\.glslp$/i, "")
        : base) ??
      base
    );
  }

  function describeEntry(details: HTMLElement, entry: RetroCrt.PresetEntry): void {
    const base = RetroCrt.parameterShader(entry.path);

    const summary = element("summary", copy(RetroCrt.uiLabels.resourceDetails));
    const rows = element("dl");
    const add = (label: string, value: string | HTMLElement) => {
      if (!value) return;
      const item = element("dd");
      item.append(value);
      rows.append(element("dt", copy(label)), item);
    };
    const originalName = entry.source === "Custom" ? RetroCrt.presetOriginalName(entry) : entry.name;
    if (originalName !== RetroCrt.presetTitle(entry)) add(RetroCrt.uiLabels.originalName, originalName);
    add(RetroCrt.uiLabels.baseShader, baseName(entry));
    add(RetroCrt.uiLabels.source, RetroCrt.presetSource(entry, true));
    if (RetroCrt.builtInPresets.some((p) => p.path === base)) {
      add(RetroCrt.uiLabels.author, "GlowCRT");
      add(RetroCrt.uiLabels.resources, "1 Pass · " + base);
    }
    const recommended = RetroCrt.recommendedPresets.find(
      (item) => item.path === RetroCrt.baseEffect(entry.path),
    );
    if (recommended)
      add(
        RetroCrt.uiLabels.tuning,
        Object.entries(recommended.values)
          .map(([key, value]) => `${key}=${value}`)
          .join(" · "),
      );
    const custom = RetroCrt.customPresets.get(entry.path);
    if (custom && Object.keys(custom.values).length)
      add(
        RetroCrt.uiLabels.customParameters,
        Object.entries(custom.values)
          .map(([key, value]) => `${key}=${value}`)
          .join(" · "),
      );
    const parameterInfo = RetroCrt.builtInParameters[base];
    if (parameterInfo?.length) {
      const parameters = element("details");
      parameters.className = "detail-parameters";
      parameters.append(element("summary", copy(RetroCrt.uiLabels.originalParameters)));
      const list = element("ul");
      for (const [id, original] of parameterInfo) {
        const display = RetroCrt.parameterDisplay(entry.path, id, original);
        const item = element(
          "li",
          [display.title, display.title !== original ? original : "", id].filter(Boolean).join(" · "),
        );
        if (display.guide) item.append(element("p", display.guide));
        if (display.description) item.append(element("p", display.description));
        const choices = RetroCrt.parameterChoices(RetroCrt.parameterPresentation(entry.path, id));
        if (choices.length) item.append(element("p", choices.map(RetroCrt.parameterChoiceLabel).join(" · ")));
        list.append(item);
      }
      parameters.append(list);
      details.append(summary, rows, parameters);
    } else {
      if (entry.source === "Imported" || base.startsWith("imported:"))
        add(RetroCrt.uiLabels.originalParameters, copy(RetroCrt.uiLabels.enableForParameters));
      details.append(summary, rows);
    }
  }

  function favoriteButton(entry: RetroCrt.PresetEntry): HTMLButtonElement {
    const key = favoritePrefix + entry.path;
    const saved = items[key] === true;
    const label = saved ? RetroCrt.uiLabels.unfavorite : RetroCrt.uiLabels.favorite;
    const node = button(
      label,
      () =>
        void changeLibrary(async () => {
          await preferences.setFavorite(entry.path, !saved);
        }),
    );
    RetroCrt.paintFavorite(node, saved);
    return node;
  }

  function filterCard(entry: RetroCrt.PresetEntry): HTMLElement {
    const card = element("article");
    card.className = "card";
    card.dataset.preset = entry.path;
    card.dataset.librarySearch = [...RetroCrt.presetSearchTerms(entry), entry.path].join("\n").toLowerCase();
    const header = element("header");
    const title = element("div");
    title.append(element("h3", RetroCrt.presetTitle(entry)));
    const subtitle = RetroCrt.presetSubtitle(entry);
    if (subtitle) title.append(element("small", subtitle));
    header.append(title);
    if (entry.path !== RetroCrt.original) header.append(favoriteButton(entry));
    card.append(header);
    const description = RetroCrt.presetDescription(entry);
    if (description) card.append(element("p", description));
    const details = element("details");
    describeEntry(details, entry);
    card.append(details);
    return card;
  }

  function customCard(id: string, config: RetroCrt.CustomPreset): HTMLElement {
    const available = RetroCrt.effects.find((entry) => entry.path === id);
    const entry = available ?? { path: id, name: config.name, group: "", source: "Custom" };
    const card = filterCard(entry);
    const actions = element("div");
    actions.className = "actions";
    actions.append(
      button(RetroCrt.uiLabels.rename, () => {
        const name = window.prompt(copy(RetroCrt.uiLabels.renamePreset), config.name)?.trim();
        if (!name || name === config.name) return;
        if (name.length > 60) {
          showFeedback(libraryResult, RetroCrt.uiLabels.nameTooLong, true);
          return;
        }
        void changeLibrary(async () => {
          const recent = await preferences.readCustom(id);
          if (!recent) throw new Error("Preset removed");
          await preferences.saveCustom(id, { ...recent, name });
        });
      }),
      button(RetroCrt.uiLabels.remove, () => {
        if (RetroCrt.confirmResourceRemoval(config.name, true))
          void changeLibrary(() => preferences.deleteCustom(id));
      }),
    );
    if (!available) card.append(element("p", copy(RetroCrt.uiLabels.missingBaseKept)));
    card.append(actions);
    return card;
  }

  function renderLibrary(): void {
    const focused = document.activeElement;
    const focusCard = focused instanceof HTMLElement ? focused.closest<HTMLElement>("[data-preset]") : null;
    const focusId = focusCard?.dataset.preset;
    const focusIndex = focusCard
      ? [...focusCard.querySelectorAll("button, summary")].indexOf(focused as HTMLElement)
      : -1;
    const fill = (selector: string, cards: HTMLElement[], empty: string) => {
      const parent = byId(selector);
      const hadFocus = focusCard?.parentElement === parent;
      const open = new Set(
        [...parent.querySelectorAll<HTMLElement>("[data-preset]:has(> details[open])")].map(
          (node) => node.dataset.preset,
        ),
      );
      const placeholder = element("p", copy(empty));
      placeholder.dataset.libraryEmpty = "";
      parent.replaceChildren(...(cards.length ? cards : [placeholder]));
      for (const card of cards) {
        if (open.has(card.dataset.preset)) card.querySelector("details")!.open = true;
        if (hadFocus && focusIndex >= 0 && card.dataset.preset === focusId && !parent.hidden) {
          card.querySelectorAll<HTMLElement>("button, summary")[focusIndex]?.focus({ preventScroll: true });
        }
      }
    };
    const builtIns = RetroCrt.effects.filter(
      (entry) => entry.source !== "Custom" && entry.source !== "Imported",
    );
    fill("builtin-list", builtIns.map(filterCard), RetroCrt.uiLabels.noBuiltins);
    fill(
      "custom-list",
      [...RetroCrt.customPresets].map(([id, config]) => customCard(id, config)),
      RetroCrt.uiLabels.noSavedPresets,
    );
    const current = new Map(RetroCrt.effects.map((entry) => [entry.path, entry]));
    const removed = new Set(
      packs.flatMap((pack) =>
        pack.presets
          .filter((preset) => preset.management === "deleted")
          .map((preset) => RetroCrt.importPresetId(pack.id, preset.path)),
      ),
    );
    const saved = Object.keys(items)
      .filter((key) => key.startsWith(favoritePrefix) && items[key] === true)
      .map((key) => key.slice(favoritePrefix.length))
      .filter((id) => id !== RetroCrt.original && !removed.has(id));
    const cards = saved.map((id) => {
      const existing = current.get(id);
      if (existing) return filterCard(existing);
      const pending = RetroCrt.customPresets.get(id);
      const pack = id.startsWith("imported:")
        ? packs.find((item) => id.startsWith(`imported:${item.id}:`))
        : null;
      const name =
        pending?.name ??
        (pack
          ? id
              .split("/")
              .at(-1)
              ?.split(":")
              .at(-1)
              ?.replace(/\.glslp$/i, "")
          : null) ??
        copy(RetroCrt.uiLabels.unavailableFavorite);
      const entry: RetroCrt.PresetEntry = {
        path: id,
        name,
        group: pack?.name ?? "",
        source: pending ? "Custom" : "Imported",
      };
      const card = filterCard(entry);
      card.querySelector("details")?.remove();
      card.append(element("p", copy(RetroCrt.uiLabels.unavailableBase)));
      return card;
    });
    fill("favorites-list", cards, RetroCrt.uiLabels.noFavorites);
    applySearch();
  }

  function applyRegistry(): void {
    RetroCrt.customPresets.clear();
    for (const [key, data] of Object.entries(items)) {
      if (!key.startsWith(customPrefix)) continue;
      const saved = RetroCrt.readCustomPreset(data);
      if (saved) RetroCrt.customPresets.set(key.slice(customPrefix.length), saved);
    }
    RetroCrt.updateImportedEffects(packs);
    if (!savingPlayback) prefs = RetroCrt.readPlaybackPreferences(items[playbackPreferencesKey]);
    renderPlayback();
    renderLibrary();
  }

  async function readStorage(): Promise<void> {
    const sequence = ++readSequence;
    try {
      const read = await preferences.readAll();
      if (sequence !== readSequence) return;
      items = read;
      playbackLoaded = true;
      applyRegistry();
    } catch {
      showFeedback(playerOptions, RetroCrt.uiLabels.settingsReadFailed, true);
      showFeedback(libraryResult, RetroCrt.uiLabels.settingsReadFailed, true);
    }
  }

  async function changeLibrary(action: () => Promise<void>): Promise<void> {
    if (libraryBusy) return;
    libraryBusy = true;
    try {
      await action();
      await readStorage();
      showFeedback(libraryResult, RetroCrt.uiLabels.saved);
    } catch {
      showFeedback(libraryResult, RetroCrt.uiLabels.saveFailed, true);
    } finally {
      libraryBusy = false;
    }
  }

  RetroCrt.attachBackup(showFeedback);
  const manager = RetroCrt.startImportManager((updatedPacks) => {
    packs = updatedPacks;
    applyRegistry();
  });
  extensionApi.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (Object.hasOwn(changes, importRevision)) void manager.refresh();
    if (
      !updatesQueued &&
      Object.keys(changes).some(
        (key) =>
          key.startsWith(RetroCrt.profilePrefix) ||
          key.startsWith(customPrefix) ||
          key.startsWith(favoritePrefix) ||
          key === playbackPreferencesKey,
      )
    ) {
      updatesQueued = true;
      queueMicrotask(() => {
        updatesQueued = false;
        void readStorage();
      });
    }
  });

  controls.strategy.addEventListener("change", () => void savePlayback());
  controls.defaultFilter.addEventListener("change", () => void savePlayback());
  const themeChoices = [...document.querySelectorAll<HTMLButtonElement>("[data-theme-choice]")];
  function renderThemeChoices(): void {
    for (const button of themeChoices) {
      button.disabled = controls.theme.disabled;
      button.setAttribute("aria-pressed", String(button.dataset.themeChoice === RetroCrt.theme));
    }
  }
  for (const button of themeChoices)
    button.addEventListener("click", () => {
      controls.theme.value = button.dataset.themeChoice!;
      controls.theme.dispatchEvent(new Event("change"));
    });
  for (const select of [controls.theme, controls.language])
    select.addEventListener("change", async () => {
      if (savingAppearance) return;
      savingAppearance = select;
      controls.theme.disabled = controls.language.disabled = true;
      renderThemeChoices();
      try {
        if (select === controls.theme)
          await RetroCrt.saveAppearance(RetroCrt.themeKey, select.value as RetroCrt.Theme);
        else await RetroCrt.saveAppearance(RetroCrt.languageKey, select.value as RetroCrt.Language);
        showFeedback(appearanceResult, RetroCrt.uiLabels.saved);
      } catch {
        showFeedback(appearanceResult, RetroCrt.uiLabels.saveFailed, true);
      } finally {
        savingAppearance = null;
        select.value = select === controls.theme ? RetroCrt.theme : RetroCrt.language;
        controls.theme.disabled = controls.language.disabled = false;
        renderThemeChoices();
      }
    });
  const sampling = byId<HTMLInputElement>("developer-sampling");
  const menuColors = [...document.querySelectorAll<HTMLButtonElement>("[data-menu-color]")];
  for (const button of menuColors)
    button.addEventListener("click", async () => {
      if (savingColor) return;
      savingColor = true;
      updateSwitches();
      try {
        await RetroCrt.saveAppearance(
          RetroCrt.menuColorKey,
          button.dataset.menuColor === "blue" ? "blue" : "green",
        );
        showFeedback(appearanceResult, RetroCrt.uiLabels.saved);
      } catch {
        showFeedback(appearanceResult, RetroCrt.uiLabels.saveFailed, true);
      } finally {
        savingColor = false;
        updateSwitches();
      }
    });
  function updateSwitches() {
    for (const button of menuColors) {
      button.disabled = savingColor;
      button.setAttribute("aria-pressed", String(button.dataset.menuColor === RetroCrt.menuColor));
    }
    sampling.checked = RetroCrt.showSampling;
  }
  sampling.addEventListener("change", async () => {
    const result = byId("diagnostics-result");
    sampling.disabled = true;
    try {
      await preferences.saveDeveloper(sampling.checked);
      showFeedback(result, RetroCrt.uiLabels.saved);
    } catch {
      updateSwitches();
      showFeedback(result, RetroCrt.uiLabels.saveFailed, true);
    } finally {
      sampling.disabled = false;
    }
  });
  void RetroCrt.watchAppearance(
    () => {
      updateSwitches();
      const root = document.documentElement;
      const languageChanged = root.dataset.language !== RetroCrt.language;
      RetroCrt.applyAppearance(root);
      controls.theme.value = RetroCrt.theme;
      renderThemeChoices();
      controls.language.value = RetroCrt.language;
      if (languageChanged) translate();
      byId("summary-appearance").textContent = [controls.theme, controls.language]
        .map((select) => select.selectedOptions[0]?.textContent)
        .filter(Boolean)
        .join(" · ");
      if (!languageChanged) return;
      renderPlayback();
      renderLibrary();
      manager.draw();
      applySearch();
      renderShortcuts();
      RetroCrt.renderLicenseNotices(byId("license-list"));
      for (const [node, key] of feedback) node.textContent = typeof key === "function" ? key() : copy(key);
    },
    () => showFeedback(appearanceResult, RetroCrt.uiLabels.settingsReadFailed, true),
  ).finally(() => {
    controls.theme.disabled = controls.language.disabled = sampling.disabled = false;
    renderThemeChoices();
  });

  librarySearch.addEventListener("input", applySearch);
  clearSearch.addEventListener("click", () => {
    librarySearch.value = "";
    applySearch();
    librarySearch.focus();
  });
  byId("open-shortcuts").addEventListener("click", () => {
    void browser.tabs
      .create({ url: "chrome://extensions/shortcuts" })
      .catch(() => showFeedback(byId("shortcut-result"), RetroCrt.uiLabels.shortcutOpenFailed, true));
  });
  window.addEventListener("focus", () => void refreshShortcuts());
  void refreshShortcuts();
  for (const tab of libraryTabs)
    tab.addEventListener("click", (event) => {
      if (event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      if (location.hash !== tab.hash) history.pushState(null, "", tab.hash);
      navigate();
    });
  window.addEventListener("hashchange", navigate);
  navigate();
  void readStorage();
})();
