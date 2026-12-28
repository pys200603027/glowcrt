namespace RetroCrt {
  interface StartupConnections {
    available(id: string): boolean;
    requestOSD(): void;
    cancelSave(): void;
    stopSampling(reason: Message): void;
    setPicker(open: boolean): void;
    applyProfile(profile: DisplayProfile, persist: boolean): Promise<boolean>;
    applyProfileSettings(settings: TelevisionSettings, persist?: boolean): void;
    renderSelection(): void;
    refreshAndSchedule(): void;
    syncImportedEffects(): Promise<boolean>;
  }
  export function createWatchStartup(
    store: StateWriter & Pick<PlaybackStore, "nextSelection">,
    watch: Pick<WatchContext, "isCurrentWatch" | "begin" | "suspended" | "routeChanged" | "markReady">,
    preferences: Pick<Preferences, "readAll" | "saveMemory">,
    selection: Pick<PresetSelection, "cancelPendingSelection" | "resetViewing" | "setEffect">,
    feedback: Pick<PlaybackFeedback, "status" | "override" | "overridden">,
    host: StartupConnections,
  ) {
    const { setPicker, applyProfile, renderSelection, refreshAndSchedule, syncImportedEffects } = host;
    const { status } = feedback;
    const { isCurrentWatch } = watch;
    const { resetViewing, setEffect } = selection;

    function remember(): void {
      const memory: RetroCrt.PlaybackMemory = {
        profileId:
          store.state.activeProfile && store.state.profiles.has(store.state.activeProfile.id)
            ? store.state.activeProfile.id
            : undefined,
        enabled: store.state.playbackEnabled,
        selectedPresetId: store.state.selectedPresetId === original ? null : store.state.selectedPresetId,
      };
      void preferences.saveMemory(memory).catch((error) => {
        console.warn(logPrefix, "memory-write-failed", { error });
      });
    }

    function syncWatching(): void {
      if (watch.routeChanged()) {
        void initializeWatching().catch((error) =>
          console.warn(logPrefix, "playback-preferences-read-failed", { error }),
        );
      }
    }

    async function initializeWatching(): Promise<void> {
      if (watch.suspended) return;
      const session = watch.begin();
      host.requestOSD();
      host.cancelSave();
      host.stopSampling(msg("sampleWatch"));
      resetViewing();
      setPicker(false);
      const epoch = store.state.selectionEpoch;
      const data = await preferences.readAll();
      if (epoch !== store.state.selectionEpoch || !isCurrentWatch(session)) return;
      store.patch({ readyWatch: session });
      const { prefs, memory, profiles } = RetroCrt.startupPreferences(data);
      store.patch({
        profiles,
        profileMessage: null,
        profileDefault: prefs.strategy === "default" ? prefs.defaultPresetId : null,
      });
      const startup =
        store.state.profileDefault ??
        (prefs.strategy === "restore" &&
        memory.enabled &&
        memory.profileId &&
        store.state.profiles.has(memory.profileId)
          ? memory.profileId
          : null);
      if (startup?.startsWith(RetroCrt.profilePrefix)) {
        const item = store.state.profiles.get(startup);
        let startupEpoch = epoch;
        if (item) {
          const next = store.state.profileDefault
            ? item
            : {
                ...item,
                tv: RetroCrt.readTV((data.retrocrtTelevision ?? item.tv) as RetroCrt.TelevisionSettings),
              };
          const applying = applyProfile(next, false);
          startupEpoch = store.state.selectionEpoch;
          try {
            if (await applying) return;
          } catch {
            /* use the visible fallback below */
          }
        }
        if (!isCurrentWatch(session) || store.state.selectionEpoch !== startupEpoch) return;

        host.applyProfileSettings({ ...store.state.televisionSettings, bezel: false });
        resetViewing(RetroCrt.uiLabels.selectionUnavailable);
        return;
      }
      const valid = (id: string | null): id is string => !!id && id !== original && host.available(id);
      const remembered = valid(memory.selectedPresetId) ? memory.selectedPresetId : original;
      const selected = prefs.strategy === "default" ? prefs.defaultPresetId : memory.selectedPresetId;
      if ((selected && !valid(selected)) || (prefs.strategy === "default" && !selected)) {
        store.patch({ selectedPresetId: remembered, requestedPresetId: remembered });
        feedback.override({ code: "failed", detail: RetroCrt.uiLabels.selectionUnavailable });
      } else {
        const selectedPresetId = valid(selected) ? selected : original;
        store.patch({ selectedPresetId, requestedPresetId: selectedPresetId });
      }
      renderSelection();
      status("off", RetroCrt.uiLabels.filterOff);
      if (
        store.state.selectedPresetId !== original &&
        !feedback.overridden &&
        (prefs.strategy === "default" || (prefs.strategy === "restore" && memory.enabled))
      ) {
        await setEffect(store.state.selectedPresetId).catch(reportActionError);
      } else if (store.state.televisionSettings.bezel) refreshAndSchedule();
    }

    function suspend() {
      host.cancelSave();
      store.nextSelection();
      selection.cancelPendingSelection();
    }
    function restore() {
      void syncImportedEffects()
        .then(() => initializeWatching())
        .catch((error) => console.warn(logPrefix, "playback-preferences-read-failed", { error }));
    }
    function start(localSettings: Promise<unknown>) {
      void localSettings.catch((error) => console.warn(logPrefix, "preferences-read-failed", { error }));

      void Promise.all([syncImportedEffects(), localSettings])
        .then(() => {
          watch.markReady();
          if (!store.state.selectionEpoch) return initializeWatching();
          return undefined;
        })
        .catch((error) => console.warn(logPrefix, "playback-preferences-read-failed", { error }));
    }
    return { start, restore, suspend, remember, syncWatching };
  }
}
