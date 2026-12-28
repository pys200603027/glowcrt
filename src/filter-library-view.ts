namespace RetroCrt {
  export type LibraryScope = "all" | "favorites" | "imported";
  interface LibraryView {
    list: HTMLElement;
    search: HTMLInputElement;
    clearSearch: HTMLButtonElement;
    entries: readonly PresetEntry[];
    scope: LibraryScope;
    effect: string;
    parameters: string;
    favorites: ReadonlySet<string>;
    favoritesReady: boolean;
    choose(id: string): void;
    toggleFavorite(id: string): void;
  }
  export function drawLibrary({
    list,
    search,
    clearSearch,
    entries,
    scope,
    effect,
    parameters,
    favorites,
    favoritesReady,
    choose,
    toggleFavorite,
  }: LibraryView) {
    function labelFavorite(control: HTMLButtonElement, id: string, title: string): void {
      const saved = favorites.has(id);
      control.disabled = !favoritesReady || id === original;
      paintFavorite(control, saved, " " + title);
    }

    const focused = document.activeElement;
    const focusedRow =
      focused instanceof HTMLElement ? focused.closest<HTMLElement>(".retrocrt-filter-row") : null;
    const focusClass = focused?.classList.contains("retrocrt-favorite")
      ? ".retrocrt-favorite"
      : ".retrocrt-filter-choice";
    const query = search.value.trim().toLowerCase();
    clearSearch.hidden = !search.value;
    const visiblePresets = entries.filter(
      (item) =>
        item.path !== original &&
        (scope !== "favorites" || favorites.has(item.path)) &&
        (scope !== "imported" || item.source === "Imported") &&
        [...RetroCrt.presetSearchTerms(item), item.path === effect ? parameters : ""].some((text) =>
          text.toLowerCase().includes(query),
        ),
    );
    list.replaceChildren();
    if (!visiblePresets.length) {
      const empty = document.createElement("p");
      empty.className = "retrocrt-empty";
      empty.textContent = copy(
        scope === "favorites" && !query ? RetroCrt.uiLabels.emptyFavorites : RetroCrt.uiLabels.noMatches,
      );
      list.append(empty);
      return;
    }
    for (const item of visiblePresets) {
      const row = document.createElement("div");
      row.className = "retrocrt-filter-row";
      row.dataset.preset = item.path;
      const pick = document.createElement("button");
      pick.type = "button";
      pick.className = "retrocrt-filter-choice";
      pick.addEventListener("click", () => choose(item.path));
      const title = document.createElement("strong");
      title.textContent = presetTitle(item);
      const detail = document.createElement("small");
      const originalName = RetroCrt.presetOriginalName(item);
      detail.textContent = presetSubtitle(item) || RetroCrt.presetSource(item, true);
      pick.title = [originalName, RetroCrt.presetSource(item, true)].filter(Boolean).join(" · ");
      pick.append(title, detail);
      const state = document.createElement("span");
      state.className = "retrocrt-row-state";
      state.setAttribute("aria-hidden", "true");
      state.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path class="retrocrt-state-check" d="m5 12 4 4L19 6"/><circle class="retrocrt-state-dot" cx="12" cy="12" r="6"/></svg>`;
      pick.append(state);
      const effectDescription = presetDescription(item);
      if (effectDescription) pick.title += ` · ${effectDescription}`;
      const star = document.createElement("button");
      star.type = "button";
      star.className = "retrocrt-favorite";
      star.innerHTML = RetroCrt.favoriteIcon;
      labelFavorite(star, item.path, title.textContent);
      star.addEventListener("click", () => {
        toggleFavorite(item.path);
        const replacement = [...list.querySelectorAll<HTMLElement>(".retrocrt-filter-row")]
          .find((node) => node.dataset.preset === item.path)
          ?.querySelector<HTMLButtonElement>(".retrocrt-favorite");
        (replacement ?? search).focus({ preventScroll: true });
      });
      row.append(pick, star);
      list.append(row);
      if (focusedRow?.dataset.preset === item.path) {
        row.querySelector<HTMLButtonElement>(focusClass)?.focus({ preventScroll: true });
      }
    }
  }

  const stateLabels = {
    applied: RetroCrt.uiLabels.applied,
    remembered: RetroCrt.uiLabels.remembered,
    loading: RetroCrt.uiLabels.applying,
    comparison: RetroCrt.uiLabels.comparison,
    fallback: RetroCrt.uiLabels.fallback,
  } as const;
  export function paintLibraryState(
    list: HTMLElement,
    selection: string,
    effect: string,
    { phase, appliedId }: ReturnType<typeof presentPlayback>,
  ): void {
    const stateFor = (id: string) =>
      id === selection && phase === "applying"
        ? "loading"
        : id === appliedId
          ? "applied"
          : id !== effect || id === original
            ? null
            : phase === "comparison"
              ? "comparison"
              : phase === "off"
                ? "remembered"
                : phase === "fallback"
                  ? "fallback"
                  : null;
    for (const row of list.querySelectorAll<HTMLElement>(".retrocrt-filter-row")) {
      const rowState = stateFor(row.dataset.preset!);
      const choice = row.querySelector<HTMLButtonElement>(".retrocrt-filter-choice")!;
      row.dataset.filterState = rowState ?? "";
      const status = rowState ? copy(stateLabels[rowState]).replace(/^✓ /, "") : "";
      choice.setAttribute("aria-description", [choice.title, status].filter(Boolean).join(" · "));
    }
  }

  export function selectLibraryRow(list: HTMLElement, effect: string) {
    for (const row of list.querySelectorAll<HTMLElement>(".retrocrt-filter-row")) {
      const current = row.dataset.preset === effect;
      row.classList.toggle("retrocrt-filter-current", current);
      row.querySelector(".retrocrt-filter-choice")!.setAttribute("aria-current", current ? "true" : "false");
    }
  }
}
