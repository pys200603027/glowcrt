namespace RetroCrt {
  interface ProfileConnections {
    available(id: string): boolean;
    pending(): boolean;
    sampling(): boolean;
    isCurrentWatch(session: number): boolean;
    parametersDirty(): boolean;
    remember(): void;
    revealPlayer(): boolean;
    applyProfileSettings(settings: TelevisionSettings, persist: boolean): void;
    renderParameters(): void;
    queuePopupState(): void;
  }
  export function createProfileSession(
    store: StateWriter & Pick<PlaybackStore, "setProfile">,
    preferences: Parameters<typeof createProfileCommands>[1],
    guard: Pick<SwitchGuard, "current" | "cancelSwitch" | "confirmParameterSwitch">,
    selection: Pick<PresetSelection, "resetViewing" | "setEffect">,
    host: ProfileConnections,
  ) {
    const { isCurrentWatch, parametersDirty, remember, revealPlayer, renderParameters, queuePopupState } =
      host;
    const { resetViewing, setEffect } = selection;
    const { cancelSwitch, confirmParameterSwitch } = guard;
    const busy = () => host.pending() || !!guard.current || host.sampling();

    function profileState(): RetroCrt.ProfileState {
      return RetroCrt.profilesModel(store.state, {
        locked: busy(),
        dirty: parametersDirty(),
      });
    }
    function updateProfile(id: string, value: unknown): void {
      const profile = RetroCrt.readProfile(id, value);
      store.setProfile(id, profile);
      if (guard.current?.profile?.id === id && !profile) cancelSwitch(RetroCrt.uiLabels.unavailableTarget);
    }
    async function applyProfile(profile: DisplayProfile, persist: boolean): Promise<boolean> {
      const session = store.state.watchSession;
      if (!isCurrentWatch(session) || !host.available(profile.base) || !store.state.profiles.has(profile.id))
        return false;
      if (profile.base === original) {
        resetViewing();
        store.patch({ activeProfile: profile });
      } else {
        const apply = setEffect(profile.base, { profile });
        const epoch = store.state.selectionEpoch;
        await apply;
        if (
          epoch !== store.state.selectionEpoch ||
          !isCurrentWatch(session) ||
          store.state.activeProfile !== profile ||
          !store.state.playbackEnabled
        )
          return false;
      }

      host.applyProfileSettings({ ...profile.tv }, persist);
      if (persist) remember();
      renderParameters();
      queuePopupState();
      return true;
    }

    const profileOperation = RetroCrt.createProfileCommands(store, preferences, {
      isCurrentWatch,
      busy,
      parametersDirty,
      remember,
      updateProfile,
      applyProfile,
      reveal: revealPlayer,
      confirm: (p) => confirmParameterSwitch(p.base, false, p),
    });

    return {
      clearMessage: () => store.patch({ profileMessage: null }),
      profileState,
      updateProfile,
      applyProfile,
      profileOperation,
    };
  }
  export type ProfileSession = ReturnType<typeof createProfileSession>;
}
