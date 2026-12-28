namespace RetroCrt {
  type ContentRuntime = ReturnType<typeof browserAPI<"content", PopupPort>>["runtime"];
  interface MessageConnections extends Pick<
    PopupHost,
    "playerReady" | "toggleComparison" | "setPower" | "busy"
  > {
    base: PlayerCatalog["base"];
    enabled(): boolean;
    presenting(): boolean;
    editing(): boolean;
    pending(): boolean;
    parametersDirty(): boolean;
    diagnostics: PlayerDiagnostics["diagnostics"];
    selectFilter: ReturnType<typeof createFilterCommands>;
  }
  export function bindPlayerMessages(
    runtime: Pick<ContentRuntime, "id" | "onConnect" | "getURL" | "onMessage">,
    store: StateReader,
    popupBridge: Pick<PopupBridge, "connect">,
    guard: Pick<SwitchGuard, "current">,
    displayMemory: Pick<DisplayMemory, "busy">,
    host: MessageConnections,
  ) {
    const { enabled, parametersDirty, playerReady, setPower, toggleComparison, selectFilter } = host;

    const snapshot = () => ({
      enabled: store.state.playbackEnabled,
      selectedPresetId: store.state.selectedPresetId === original ? null : store.state.selectedPresetId,
      requestedPresetId: store.state.requestedPresetId === original ? null : store.state.requestedPresetId,
      parameters: Object.fromEntries(store.state.parameterValues),
      comparing: store.state.comparing,
      television: { ...store.state.televisionSettings },
      appliedPresetId: enabled() && host.presenting() ? store.state.selectedPresetId : null,
      status: RetroCrt.statusToken[store.state.presentedStatus],
    });

    runtime.onConnect.addListener((port) => popupBridge.connect(port, runtime.id, runtime.getURL("")));
    runtime.onMessage.addListener((input, sender, reply) => {
      if (
        sender.id !== runtime.id ||
        !sender.url?.startsWith(runtime.getURL("")) ||
        !input ||
        typeof input !== "object"
      )
        return false;
      const request = input as { type?: string; enabled?: unknown; presetId?: unknown; ids?: unknown };
      // Only extension pages reach this point. No media URL, image or user data.
      if (request.type === "retrocrt-playback-diagnostics") {
        reply(host.diagnostics());
        return false;
      }
      if (request.type === "retrocrt-playback-get") {
        reply(snapshot());
        return false;
      }
      if (request.type === "retrocrt-backup-impact") {
        reply({
          busy:
            parametersDirty() ||
            host.editing() ||
            store.state.saving ||
            host.busy() ||
            !!guard.current ||
            host.pending() ||
            store.state.requestedPresetId !== store.state.selectedPresetId ||
            displayMemory.busy,
        });
        return false;
      }
      if (request.type === "retrocrt-import-impact" && Array.isArray(request.ids)) {
        const ids = new Set(request.ids);
        const current =
          ids.has(store.state.selectedPresetId) || ids.has(host.base(store.state.selectedPresetId));
        const target =
          guard.current?.id ??
          (store.state.requestedPresetId !== store.state.selectedPresetId
            ? store.state.requestedPresetId
            : null);
        const editing = host.editing();
        reply({
          current,
          dirty: current && (parametersDirty() || !!editing || store.state.saving || host.busy()),
          pending: !!target && (ids.has(target) || ids.has(host.base(target))),
        });
        return false;
      }
      if (!playerReady() || host.busy() || store.state.saving) return false;
      if (request.type === "retrocrt-command-toggle" || request.type === "retrocrt-command-compare") {
        if (
          document.hidden ||
          document.activeElement?.closest(
            "input, textarea, select, [contenteditable]:not([contenteditable=false])",
          )
        )
          return false;
        if (request.type === "retrocrt-command-compare") {
          toggleComparison();
          return false;
        }
        void setPower(
          !(
            store.state.playbackEnabled ||
            host.pending() ||
            store.state.requestedPresetId !== store.state.selectedPresetId
          ),
        ).catch(reportActionError);
        return false;
      }
      if (
        request.type === "retrocrt-playback-select" &&
        (request.presetId !== store.state.selectedPresetId || store.state.activeProfile) &&
        parametersDirty()
      ) {
        reply({ error: msg("pendingEdits") });
        return false;
      }
      const action =
        request.type === "retrocrt-playback-power" && typeof request.enabled === "boolean"
          ? setPower(request.enabled)
          : request.type === "retrocrt-playback-select" &&
              typeof request.presetId === "string" &&
              request.presetId !== original
            ? selectFilter(request.presetId)
            : null;
      if (!action) return false;
      void action.then(
        () => reply(snapshot()),
        (error) => reply({ error: diagnosticOf(error) }),
      );
      return true;
    });
  }
}
