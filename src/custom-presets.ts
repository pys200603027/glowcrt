namespace RetroCrt {
  interface CustomConnections {
    available(id: string): boolean;
    base: PlayerCatalog["base"];
    custom: PlayerCatalog["custom"];
    isCurrentWatch(session: number): boolean;
    validSwitch(request: SwitchRequest): boolean;
    currentSwitch(): SwitchRequest | null;
    hasPreset(): boolean;
    hasLinked(): boolean;
    prompt(message: string, initial: string): string | null;
    confirm(message: string): boolean;
    updateParameterControls(): void;
    queuePopupState(): void;
    updateCustom(id: string, value: unknown): void;
    remember(): void;
    showParameterNotice(text: ParameterNotice): void;
    refreshBrowser(): void;
    renderParameters(): void;
    status: ReportStatus;
  }
  export function createCustomPresets(
    store: StateWriter,
    preferences: Pick<Preferences, "saveCustom" | "deleteCustom">,
    host: CustomConnections,
  ) {
    const {
      isCurrentWatch,
      validSwitch,
      updateParameterControls,
      queuePopupState,
      updateCustom,
      remember,
      showParameterNotice,
      refreshBrowser,
      renderParameters,
      status,
    } = host;

    let saveOperation: object | null = null;

    async function saveCustom(request?: SwitchRequest, suppliedName?: string): Promise<boolean> {
      const session = store.state.watchSession;
      if (
        store.state.saving ||
        !host.hasPreset() ||
        !host.hasLinked() ||
        store.state.selectedPresetId === original ||
        !isCurrentWatch(session) ||
        (request && !validSwitch(request))
      )
        return false;
      const name = (suppliedName ?? host.prompt(copy(RetroCrt.uiLabels.promptPresetName), ""))?.trim();
      if (!name) return false;
      if (name.length > 60) {
        showParameterNotice(msg("nameTooLong"));
        return false;
      }
      const id = `custom:${crypto.randomUUID()}`;
      const previous = store.state.selectedPresetId;
      const epoch = store.state.selectionEpoch;
      const draft = store.state.parameterValues;
      const config = {
        base: host.base(store.state.selectedPresetId),
        name,
        values: Object.fromEntries(store.state.parameterValues),
      };
      const operation = {};
      saveOperation = operation;
      store.patch({ saving: true });
      updateParameterControls();
      queuePopupState();
      try {
        await preferences.saveCustom(id, config);
        updateCustom(id, config);
        if (request) return validSwitch(request);
        if (
          !isCurrentWatch(session) ||
          epoch !== store.state.selectionEpoch ||
          previous !== store.state.selectedPresetId ||
          draft !== store.state.parameterValues
        )
          return false;
        if (!host.available(id)) {
          showParameterNotice(RetroCrt.uiLabels.savedBaseMissing);
          return true;
        }
        // The new preset uses the same shader and current values, so no new pipeline is needed.
        store.patch({ activeProfile: undefined, selectedPresetId: id, requestedPresetId: id });
        remember();
        showParameterNotice(RetroCrt.uiLabels.savedAndSwitched);
        refreshBrowser();
        renderParameters();
        status(store.state.playbackEnabled ? "on" : "off", () => name);
        return true;
      } catch (error) {
        if (isCurrentWatch(session) && (!request || host.currentSwitch() === request)) {
          showParameterNotice(msg("saveError", messageOf(error)));
        }
        return false;
      } finally {
        if (saveOperation === operation) {
          saveOperation = null;
          store.patch({ saving: false });
          updateParameterControls();
          queuePopupState();
        }
      }
    }

    function manageCustom(action: "rename" | "delete"): void {
      const id = store.state.selectedPresetId;
      const config = host.custom(id);
      if (!config) return;
      if (action === "rename") {
        const name = host.prompt(copy(RetroCrt.uiLabels.renamePreset), config.name)?.trim();
        if (!name || name.length > 60) return;
        const renamed = { ...config, name };
        void preferences
          .saveCustom(id, renamed)
          .then(() => {
            updateCustom(id, renamed);
          })
          .catch((error) => {
            showParameterNotice(msg("operationError", messageOf(error)));
          });
      } else if (host.confirm(RetroCrt.translate("deleteCustom", config.name))) {
        void preferences
          .deleteCustom(id)
          .then(() => {
            updateCustom(id, undefined);
          })
          .catch((error) => {
            showParameterNotice(msg("operationError", messageOf(error)));
          });
      }
    }

    function cancelSave() {
      saveOperation = null;
      store.patch({ saving: false });
    }
    return { saveCustom, manageCustom, cancelSave };
  }
}
