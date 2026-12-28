namespace RetroCrt {
  interface SwitchingConnections {
    available(id: string): boolean;
    isCurrentWatch(session: number): boolean;
    parametersDirty(): boolean;
    page(): PanelPage;
    showPanelPage(page: PanelPage): void;
    showParameterNotice(text: ParameterNotice): void;
    renderSwitchTarget(request: SwitchRequest | null): void;
    saveCustom(request: SwitchRequest): Promise<boolean>;
    profileOperation: ProfileSession["profileOperation"];
    revealPlayer(): boolean;
    sampling(): boolean;
    renderSelection(): void;
    stopSampling(reason: Message): void;
    enabled(): boolean;
    visible(): boolean;
  }
  export function createFilterSwitching(
    store: StateReader,
    selection: Pick<PresetSelection, "setEffect">,
    host: SwitchingConnections,
  ) {
    const {
      isCurrentWatch,
      parametersDirty,
      showPanelPage,
      showParameterNotice,
      renderSwitchTarget,
      saveCustom,
      profileOperation,
      revealPlayer,
      renderSelection,
      enabled,
    } = host;
    const { setEffect } = selection;

    const guard = RetroCrt.createSwitchGuard(store, {
      isCurrentWatch,
      dirty: parametersDirty,
      available: host.available,
      page: () => host.page(),
      show: (page) => showPanelPage(page),
      notice: showParameterNotice,
      target: renderSwitchTarget,
      save: saveCustom,
      proceed(request) {
        if (request.profile)
          void profileOperation({ action: "profile", op: "apply", id: request.profile.id }, true);
        else choose(request.id, { fromBrowser: request.fromBrowser, confirmed: true });
      },
    });
    const { confirmParameterSwitch, cancelSwitch } = guard;

    const selectFilter = RetroCrt.createFilterCommands(store, {
      isCurrentWatch,
      dirty: parametersDirty,
      confirm: confirmParameterSwitch,
      cancel: cancelSwitch,
      apply: (target) => setEffect(target, { persist: true }),
      reveal: revealPlayer,
    });

    function choose(next: string, options: RetroCrt.FilterSelectionOptions = {}): void {
      if (store.state.saving || !isCurrentWatch(store.state.watchSession)) return;
      if (host.sampling()) {
        renderSelection();
        host.stopSampling(msg("sampleSwitch"));
        return;
      }
      const applying = selectFilter(next, options);
      if (!applying) return;
      const epoch = store.state.selectionEpoch;
      void applying
        .then(() => {
          if (
            options.fromBrowser &&
            epoch === store.state.selectionEpoch &&
            store.state.selectedPresetId === next &&
            enabled() &&
            !store.state.blocked &&
            host.visible() &&
            host.page() === "browse"
          )
            showPanelPage("home");
        })
        .catch(reportActionError);
    }

    return { guard, selectFilter, choose, busy: () => host.sampling() || !!guard.current };
  }
}
