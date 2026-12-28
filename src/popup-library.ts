namespace RetroCrt {
  export function bindPopupLibrary({ read, send }: PopupActions) {
    const find = popupElement;
    const home = find("popup-home");
    const scroller = find("filter-scroller");
    const filters = find("filters");
    const search = find<HTMLInputElement>("filter-search");
    const searchToggle = find<HTMLButtonElement>("search-toggle");
    const heading = find("filter-heading");
    const sources = find("sources");
    const tabs = [...sources.querySelectorAll<HTMLButtonElement>("[data-source]")].map((button) => ({
      button,
      source: button.dataset.source as PopupFilter["source"],
      count: requiredElement(button, "[data-source-count]"),
    }));
    const favorite = find<HTMLButtonElement>("favorite-current");
    const scopeButton = find<HTMLButtonElement>("favorite-scope");
    favorite.innerHTML = scopeButton.innerHTML = favoriteIcon;
    const turns = [...home.querySelectorAll<HTMLButtonElement>("[data-turn]")];
    let renderedListSignature = "";
    let category: PopupFilter["source"] = "builtin";
    let lastSelectedId: string | undefined;
    let favoritesOnly = false;

    function updateSearch() {
      const label = search.hidden ? copy(uiLabels.searchFilters) : translate("closeSearch");
      searchToggle.title = label;
      searchToggle.setAttribute("aria-label", label);
      searchToggle.setAttribute("aria-expanded", String(!search.hidden));
    }
    function toggleSearch() {
      search.hidden = !search.hidden;
      sources.hidden = !search.hidden;
      updateSearch();
      if (search.hidden) {
        search.value = "";
        scroller.scrollTop = 0;
        renderFilters();
        searchToggle.focus();
      } else {
        renderFilters();
        search.focus();
      }
    }

    function renderFilters(): void {
      const playback = read();
      if (!playback) return;
      const { phase, selected, appliedId, requestedId, locked } = playback;
      const query = search.value.trim().toLowerCase();
      const follow = lastSelectedId !== selected?.id;
      if (follow && selected) category = selected.source;
      lastSelectedId = selected?.id;
      const signature = JSON.stringify([
        category,
        search.hidden,
        query,
        favoritesOnly,
        phase,
        selected?.id,
        appliedId,
        requestedId,
        locked,
        playback.favorites,
        playback.presets,
        language,
      ]);
      if (signature === renderedListSignature) return;
      for (const button of turns)
        button.disabled =
          locked || phase === "waiting" || phase === "applying" || playback.presets.length < 2;
      renderedListSignature = signature;
      const active = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
      const focused = active?.dataset.preset;
      const starred = active?.dataset.star;
      const scroll = scroller.scrollTop;
      filters.replaceChildren();
      const {
        entries,
        counts,
        favorites,
        empty: emptyMessage,
      } = filterListModel(playback, category, { searchOpen: !search.hidden, query, favoritesOnly });
      // Search and favorites span sources. Browsing a category never changes playback.
      for (const { button, source, count } of tabs) {
        button.setAttribute("aria-pressed", String(!favoritesOnly && category === source));
        count.textContent = String(counts[source]);
      }
      heading.textContent = favoritesOnly ? copy(uiLabels.favorites) : translate("filterPresets");
      if (!entries.length) {
        const empty = document.createElement("p");
        empty.className = "empty";
        empty.textContent = copy(emptyMessage);
        filters.append(empty);
      }
      for (const filter of entries) {
        const { wrapper, item, star } = createFilterCard(filter, {
          state: filterState(playback, filter.id),
          disabled: locked || phase === "waiting",
          saved: favorites.has(filter.id),
          starTemplate: favorite,
          send,
        });
        filters.append(wrapper);
        if (focused === filter.id) item.focus({ preventScroll: true });
        if (starred === filter.id) star.focus({ preventScroll: true });
      }
      if (starred && !filters.contains(document.activeElement)) scopeButton.focus({ preventScroll: true });
      scroller.scrollTop = scroll;
      if (follow && !home.hidden && search.hidden && !favoritesOnly)
        filters.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" });
    }
    function render(): void {
      const playback = read();
      if (!playback) return;
      const { selected, locked, phase } = playback;
      favorite.disabled = locked || phase === "waiting" || !selected;
      paintFavorite(favorite, !!selected && playback.favorites.includes(selected.id));
      renderFilters();
    }
    favorite.addEventListener("click", () => {
      const selected = read()?.selected;
      if (selected) send({ action: "favorite", id: selected.id });
    });
    for (const button of turns)
      button.addEventListener("click", () => {
        send({ action: "step", direction: button.dataset.turn === "-1" ? -1 : 1 });
      });
    searchToggle.addEventListener("click", toggleSearch);
    search.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        toggleSearch();
      }
    });

    for (const { button, source } of tabs)
      button.addEventListener("click", () => {
        category = source;
        favoritesOnly = false;
        scopeButton.setAttribute("aria-pressed", "false");
        scroller.scrollTop = 0;
        renderFilters();
      });
    scopeButton.addEventListener("click", () => {
      favoritesOnly = !favoritesOnly;
      scopeButton.setAttribute("aria-pressed", String(favoritesOnly));
      scroller.scrollTop = 0;
      renderFilters();
    });
    search.addEventListener("input", () => {
      scroller.scrollTop = 0;
      renderFilters();
    });
    return { render, updateSearch };
  }
}
