namespace RetroCrt {
  export function menuModel(
    state: Readonly<PlaybackState>,
    cycle: readonly PresetEntry[],
    phase: MenuState["phase"],
    bezelState: MenuState["bezelState"],
    { dirty, busy }: { dirty: boolean; busy: boolean },
  ): MenuState {
    const current = cycle.findIndex((item) => item.path === state.selectedPresetId);
    const active = cycle[current];
    return {
      position: current + 1 + "/" + cycle.length,
      imported: cycle[current]?.source === "Imported",
      television: state.televisionSettings,
      bezelState,
      phase,
      enabled: state.playbackEnabled,
      paused: !!state.pausedEffects,
      name:
        !active || state.selectedPresetId === original
          ? copy(RetroCrt.uiLabels.unselected)
          : presetTitle(active),
      dirty,
      hasFilters: cycle.length > 0,
      locked: busy || state.saving || phase === "waiting",
    };
  }
  export function profilesModel(
    state: Readonly<PlaybackState>,
    { locked, dirty }: { locked: boolean; dirty: boolean },
  ): ProfileState {
    const summary = (base: string, tv: RetroCrt.TelevisionSettings) => {
      const housing = tv.bezel
        ? copy(RetroCrt.cabinetThemes[tv.cabinet].label) +
          " · " +
          (tv.layout === "adaptive"
            ? RetroCrt.copy(RetroCrt.uiLabels.adaptive)
            : RetroCrt.copy(RetroCrt.uiLabels.immersive))
        : RetroCrt.translate("noBezel");
      return (effectNames[base] ?? RetroCrt.translate("baseUnavailable")) + " · " + housing;
    };
    const current = summary(
      state.playbackEnabled ? state.selectedPresetId : original,
      state.televisionSettings,
    );
    const busy = profilesBusy(state, locked);
    const rows = Array.from(state.profiles.values())
      .sort((a, b) => Number(b.favorite) - Number(a.favorite))
      .map((p) => ({
        id: p.id,
        name: p.name,
        summary: summary(p.base, p.tv),
        favorite: p.favorite,
        startup: p.id === state.profileDefault,
        available: Object.hasOwn(effectNames, p.base),
        selected:
          p.id === state.activeProfile?.id &&
          (state.playbackEnabled ? RetroCrt.baseEffect(state.selectedPresetId) : original) === p.base &&
          !dirty &&
          JSON.stringify(p.tv) === JSON.stringify(state.televisionSettings),
      }));
    return { current, busy, message: state.profileMessage ? localize(state.profileMessage) : "", rows };
  }
  export const describeFilter = (entry: RetroCrt.PresetEntry): RetroCrt.PopupFilter => ({
    source: entry.source === "Imported" ? "imported" : entry.source === "Custom" ? "custom" : "builtin",
    id: entry.path,
    title: presetTitle(entry),
    subtitle: presetSubtitle(entry),
    description: presetDescription(entry),
    search: RetroCrt.presetSearchTerms(entry).join("\n").toLowerCase(),
    detail: [
      entry.name === presetTitle(entry) ? "" : RetroCrt.presetOriginalName(entry),
      RetroCrt.presetSource(entry, true),
    ]
      .filter(Boolean)
      .join(" · "),
  });
  type PopupDetails = Pick<
    PopupPlayback,
    | "phase"
    | "appliedId"
    | "bezelApplied"
    | "bezelState"
    | "editor"
    | "presets"
    | "profiles"
    | "sample"
    | "locked"
  >;
  export function popupModel(state: Readonly<PlaybackState>, details: PopupDetails): PopupPlayback {
    const selected = details.presets.find((p) => p.id === state.selectedPresetId) ?? null;
    return {
      ...details,
      selected,
      session: state.watchSession,
      enabled: state.playbackEnabled,
      requestedId: state.requestedPresetId === original ? null : state.requestedPresetId,
      television: { ...state.televisionSettings },
      bezel: state.televisionSettings.bezel,
      reflection: state.televisionSettings.reflection,
      reflectionStrength: state.televisionSettings.strength,
      favorites: [...state.favorites],
      saving: state.saving,
      comparison: state.comparing,
    };
  }
}
