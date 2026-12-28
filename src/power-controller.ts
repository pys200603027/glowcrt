namespace RetroCrt {
  export interface TelevisionChangeOptions {
    persist?: boolean;
    redraw?: boolean;
  }

  interface PowerHost {
    requestOSD(): void;
    pin(): void;
    isCurrentWatch(session: number): boolean;
    busy(): boolean;
    pending(): boolean;
    filterPower(value: boolean): Promise<void>;
    changeTelevision(next: TelevisionSettings, options: TelevisionChangeOptions): void;
  }
  export function createPowerController(store: StateWriter, host: PowerHost) {
    const { isCurrentWatch, changeTelevision, filterPower } = host;
    function endMasterPause(): void {
      if (!store.state.pausedEffects) return;
      store.patch({ pausedEffects: null });
      host.requestOSD();
    }

    async function toggleEffects(): Promise<void> {
      if (
        !isCurrentWatch(store.state.watchSession) ||
        host.busy() ||
        store.state.saving ||
        store.state.profileBusy ||
        host.pending() ||
        store.state.requestedPresetId !== store.state.selectedPresetId ||
        store.state.readyWatch !== store.state.watchSession
      )
        return;
      host.pin();
      if (store.state.playbackEnabled || store.state.televisionSettings.bezel) {
        store.patch({
          pausedEffects: { filter: store.state.playbackEnabled, bezel: store.state.televisionSettings.bezel },
        });
        host.requestOSD();
        return setPower(false, { linked: true });
      }
      if (!store.state.pausedEffects) return setPower(true);
      if (store.state.pausedEffects.filter)
        return setPower(true, { linked: store.state.pausedEffects.bezel });
      changeTelevision({ ...store.state.televisionSettings, bezel: true }, { persist: true });
    }

    // Link only explicit power actions. Loading a viewing profile, comparing
    // or browsing presets must retain their existing state and cancellation rules.
    async function setPower(value: boolean, { linked }: { linked?: boolean } = {}): Promise<void> {
      if (!(linked ?? store.state.televisionSettings.linked)) return filterPower(value);
      const session = store.state.watchSession;
      if (host.busy() || !isCurrentWatch(session) || store.state.saving) return;
      if (!value) {
        if (store.state.televisionSettings.bezel)
          changeTelevision(
            { ...store.state.televisionSettings, bezel: false },
            { persist: true, redraw: false },
          );
        return filterPower(false);
      }
      if (
        !store.state.playbackEnabled ||
        host.pending() ||
        store.state.requestedPresetId !== store.state.selectedPresetId
      ) {
        const activation = filterPower(true);
        const epoch = store.state.selectionEpoch;
        await activation;
        if (epoch !== store.state.selectionEpoch || !isCurrentWatch(session) || !store.state.playbackEnabled)
          return;
      }
      if ((linked ?? store.state.televisionSettings.linked) && !store.state.televisionSettings.bezel) {
        changeTelevision({ ...store.state.televisionSettings, bezel: true }, { persist: true });
      }
    }
    return { setPower, toggleEffects, endMasterPause };
  }
}
