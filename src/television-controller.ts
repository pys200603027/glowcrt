namespace RetroCrt {
  interface TelevisionHost {
    setPower(enabled: boolean): Promise<void>;
    endMasterPause(): void;
    updateTelevisionControls(): void;
    previewChange(): void;
    cancelTimer(): void;
    queuePosition(): void;
    pending(): boolean;
    release(): void;
    refreshAndSchedule(): void;
  }
  export function createTelevisionController(
    store: StateWriter,
    preferences: Pick<Preferences, "readTelevision" | "saveTelevision">,
    watch: Pick<WatchReader, "suspended">,
    comparison: Pick<Comparison, "enabled" | "bypass" | "exitComparison">,
    host: TelevisionHost,
  ) {
    const { enabled, bypass, exitComparison } = comparison;
    const { setPower, updateTelevisionControls, endMasterPause, queuePosition, release, refreshAndSchedule } =
      host;

    let televisionEdited = false;

    function editTV({ key, value }: RetroCrt.TVEdit) {
      if (!Object.hasOwn(televisionDefaults, key)) return;
      if (key === "bezel" && typeof value === "boolean" && store.state.televisionSettings.linked) {
        void setPower(value).catch(reportActionError).finally(updateTelevisionControls);
        return;
      }
      const next = RetroCrt.readTV({ ...store.state.televisionSettings, [key]: value });
      if (next[key] === value) changeTelevision(next, { persist: true, redraw: !key.startsWith("osd") });
    }

    function changeTelevision(
      next: RetroCrt.TelevisionSettings,
      { persist = false, redraw = true }: RetroCrt.TelevisionChangeOptions = {},
    ): void {
      if (persist) {
        televisionEdited = true;
        void preferences.saveTelevision(next).catch((error) => {
          console.warn(logPrefix, "tv-settings-write-failed", { error });
        });
      }
      if (!redraw && next.bezel === store.state.televisionSettings.bezel) {
        // Screen labels never reset the renderer, pending requests or comparisons.
        store.patch({ televisionSettings: next });
        updateTelevisionControls();
        host.previewChange();
        return;
      }
      if (next.bezel) endMasterPause();
      if (!store.state.playbackEnabled && next.bezel) store.patch({ blocked: false });
      if (!next.bezel && bypass()) exitComparison();
      if (
        store.state.televisionSettings.snow !== next.snow ||
        store.state.televisionSettings.snowStyle !== next.snowStyle
      ) {
        host.cancelTimer();
      }
      store.patch({ televisionSettings: next });
      queuePosition();
      updateTelevisionControls();
      if (!redraw) return;
      if (!next.bezel && !enabled() && !host.pending()) release();

      refreshAndSchedule();
    }

    function restore() {
      void preferences
        .readTelevision()
        .then(({ retrocrtTelevision }) => {
          if (
            televisionEdited ||
            watch.suspended ||
            typeof retrocrtTelevision !== "object" ||
            !retrocrtTelevision
          )
            return;
          const saved = retrocrtTelevision as Partial<RetroCrt.TelevisionSettings>;
          if (
            typeof saved.bezel === "boolean" &&
            typeof saved.reflection === "boolean" &&
            Number.isInteger(saved.strength) &&
            saved.strength! >= 0 &&
            saved.strength! <= 100
          ) {
            changeTelevision(RetroCrt.readTV(saved));
          }
        })
        .catch((error) => console.warn(logPrefix, "tv-settings-read-failed", { error }));
    }
    function applyProfileSettings(settings: TelevisionSettings, persist = false) {
      televisionEdited = true;
      changeTelevision({ ...settings }, { persist });
    }
    function resetTV() {
      changeTelevision({ ...televisionDefaults }, { persist: true });
    }
    return { editTV, changeTelevision, restore, applyProfileSettings, resetTV };
  }
}
