namespace RetroCrt {
  interface ComparisonHost {
    isCurrentWatch(session: number): boolean;
    busy(): boolean;
    pending(): boolean;
    resetSplit(): void;
    queuePosition(): void;
    refreshAndSchedule(): void;
    showOriginal(): void;
    clearOverride(): void;
    renderSelection(): void;
    status: ReportStatus;
  }
  export function createComparison(store: StateWriter, host: ComparisonHost) {
    const { isCurrentWatch, queuePosition, refreshAndSchedule, renderSelection, status } = host;

    let splitFraction = 0.5;

    const splitActive = () =>
      store.state.comparing && store.state.playbackEnabled && store.state.selectedPresetId !== original;
    const bypass = () => store.state.comparing && !splitActive();

    const enabled = () =>
      store.state.playbackEnabled && store.state.selectedPresetId !== original && !bypass();

    function move(value: number) {
      if (!splitActive()) return;
      splitFraction = value;
      refreshAndSchedule();
      queuePosition();
    }
    function exitComparison() {
      store.patch({ comparing: false });
      host.resetSplit();
      queuePosition();
    }

    function setComparison(value: boolean): void {
      if (!value) exitComparison();
      else {
        store.patch({ comparing: true });
        splitFraction = 0.5;
      }
      host.clearOverride();
      renderSelection();
      if (bypass()) {
        host.showOriginal();
        status("original", RetroCrt.uiLabels.comparison);
      } else {
        status(store.state.playbackEnabled ? "waiting" : "off", RetroCrt.uiLabels.restoring);
        refreshAndSchedule();
      }
    }
    function toggleComparison(): void {
      if (
        isCurrentWatch(store.state.watchSession) &&
        !host.busy() &&
        !host.pending() &&
        store.state.requestedPresetId === store.state.selectedPresetId &&
        (store.state.comparing || store.state.playbackEnabled || store.state.televisionSettings.bezel)
      )
        setComparison(!store.state.comparing);
    }

    return {
      splitActive,
      bypass,
      enabled,
      exitComparison,
      setComparison,
      toggleComparison,
      move,
      get fraction() {
        return splitFraction;
      },
    };
  }
  export type Comparison = ReturnType<typeof createComparison>;
}
