namespace RetroCrt {
  export function describePhase(state: RetroCrt.PopupPlayback): string {
    switch (state.phase) {
      case "waiting":
        return RetroCrt.uiLabels.waitingVideo;
      case "applying":
        return RetroCrt.uiLabels.applying;
      case "on":
        return RetroCrt.uiLabels.filterOn;
      case "off":
        return state.selected ? RetroCrt.uiLabels.remembered : RetroCrt.uiLabels.filterOff;
      case "comparison":
        return state.enabled ? RetroCrt.uiLabels.splitComparison : RetroCrt.uiLabels.viewingOriginal;
      case "fallback":
        return state.appliedId ? RetroCrt.uiLabels.switchFailed : RetroCrt.uiLabels.notApplied;
    }
  }

  export function filterListModel(
    state: PopupPlayback,
    category: PopupFilter["source"],
    { searchOpen, query, favoritesOnly }: { searchOpen: boolean; query: string; favoritesOnly: boolean },
  ) {
    const favorites = new Set(state.favorites);
    const counts = { builtin: 0, imported: 0, custom: 0 };
    for (const entry of state.presets) counts[entry.source]++;
    const entries = state.presets.filter(
      (filter) =>
        (favoritesOnly ? favorites.has(filter.id) : searchOpen || filter.source === category) &&
        (!query || filter.search.includes(query)),
    );
    const empty = query
      ? RetroCrt.uiLabels.noMatchingFilters
      : favoritesOnly
        ? RetroCrt.uiLabels.noFavorites
        : !searchOpen && category === "imported"
          ? RetroCrt.uiLabels.noImports
          : !searchOpen && category === "custom"
            ? RetroCrt.uiLabels.noCustom
            : RetroCrt.uiLabels.noFilters;
    return { entries, counts, favorites, empty };
  }
  export function filterState(state: PopupPlayback, id: string) {
    const current = state.selected?.id === id;
    const requested = state.phase === "applying" && state.requestedId === id;
    const applied = state.appliedId === id;
    return {
      current,
      status: requested ? "loading" : applied ? "applied" : current ? "remembered" : "",
      description: requested
        ? RetroCrt.uiLabels.applying
        : applied
          ? RetroCrt.uiLabels.applied
          : describePhase(state),
    };
  }
}
