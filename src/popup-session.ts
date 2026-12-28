namespace RetroCrt {
  interface PopupPresentation {
    available(id: string): boolean;
    profileState: ProfileSession["profileState"];
    playbackPresentation: PlaybackFeedback["playbackPresentation"];
    bezelState: PlaybackFeedback["bezelState"];
    parameterModel: ParameterSession["parameterModel"];
    navigation: PlayerLibrary["navigation"];
    snapshot: ReturnType<typeof createSampleController>["snapshot"];
    bezelApplied(): boolean;
    bypass(): boolean;
  }
  export function createPopupSession(
    store: StateReader,
    model: PopupPresentation,
    actions: Omit<PopupHost, "saving" | "profileError" | "available" | "television">,
  ) {
    const { profileState, playbackPresentation, bezelState, parameterModel, navigation, bypass } = model;

    let popupCatalog: RetroCrt.PopupFilter[] | null = null;

    function popupPlayback(): RetroCrt.PopupPlayback {
      const { ready, phase, appliedId } = playbackPresentation();
      return RetroCrt.popupModel(store.state, {
        profiles: profileState(),
        phase,
        appliedId,
        bezelState: bezelState(),
        bezelApplied: ready && !bypass() && model.bezelApplied(),
        editor: parameterModel(),
        presets: (popupCatalog ??= navigation().map(RetroCrt.describeFilter)),
        sample: model.snapshot(),
        locked: actions.busy(),
      });
    }

    const bridge = new PopupBridge(popupPlayback, {
      ...actions,
      saving: () => store.state.saving,

      profileError: () => store.state.profileMessage,
      available: (id) => id !== original && model.available(id),

      television: () => store.state.televisionSettings,
    });
    return {
      bridge,
      invalidateCatalog() {
        popupCatalog = null;
      },
    };
  }
}
