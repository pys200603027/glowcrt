namespace RetroCrt {
  interface EditorConnections {
    recovering(): boolean;
    pending(): boolean;
    sampling(): boolean;
    bypass(): boolean;
    hasPreset(): boolean;
    customReady(): boolean;
    invalidate(): void;
    previewValues(values: Map<string, number>, previous: ReadonlyMap<string, number>): (() => void) | null;
    noticeChanged(): void;
    clearSearch(): void;
    updateParameterControls(): void;
    queuePosition(): void;
    preview(): Promise<void>;
    save(name?: string): Promise<boolean>;
    manage(action: "rename" | "delete"): void;
  }
  export function createParameterSession(
    store: StateWriter,
    tuning: Pick<
      SceneTuning,
      | "parameterSource"
      | "rememberMode"
      | "writeFailed"
      | "recommended"
      | "saveTuning"
      | "editorEpoch"
      | "scene"
      | "writing"
      | "activated"
    >,
    host: EditorConnections,
  ) {
    const { parameterSource, rememberMode, saveTuning, editorEpoch } = tuning;
    const { queuePosition, updateParameterControls } = host;

    let linkedParameters: ReadonlySet<string> = new Set();

    let notice: ParameterNotice = "";

    function currentNotice(): string {
      if (typeof notice === "function") return notice();
      return typeof notice === "string" ? copy(notice) : localize(notice);
    }
    function showParameterNotice(text: ParameterNotice = ""): void {
      notice = text;
      host.noticeChanged();
    }
    const parameters = RetroCrt.createParameterCommands(store, {
      parameterSource,
      linked: () => linkedParameters,
      rememberMode,

      writeFailed: tuning.writeFailed,
      recommended: tuning.recommended,
      applyParameters,
      updateParameterControls,
      showParameterNotice,

      queuePosition,
      preview: host.preview,
      save: host.save,
      manage: host.manage,
    });
    const { parametersDirty, editableParameter, sameValue, savedValue } = parameters;

    function applyParameters(values: Map<string, number>, userEdit = false): void {
      if (
        !parameterSource() ||
        store.state.blocked ||
        host.recovering() ||
        host.pending() ||
        store.state.selectedPresetId !== store.state.requestedPresetId ||
        host.sampling()
      ) {
        showParameterNotice(RetroCrt.uiLabels.editUnavailable);
      } else if (!store.state.playbackEnabled || host.bypass()) {
        store.patch({ parameterValues: values });
        host.invalidate();
        showParameterNotice("");
      } else {
        try {
          // Commit the draft only after the renderer has accepted it.
          const show = host.previewValues(values, store.state.parameterValues);
          if (show) {
            store.patch({ parameterValues: values });
            show();
            showParameterNotice("");
          } else showParameterNotice(RetroCrt.uiLabels.previewRequired);
        } catch (error) {
          showParameterNotice(() => RetroCrt.translate("previousValues", RetroCrt.errorText(error)));
        }
      }
      if (userEdit && values === store.state.parameterValues && rememberMode()) saveTuning(values);
      updateParameterControls();
      queuePosition();
    }

    function parameterModel(): RetroCrt.ParameterEditorState {
      return RetroCrt.parameterViewModel(store.state, {
        source: parameterSource(),
        editableParameter,
        savedValue,
        sameValue,
        epoch: editorEpoch(),
        scene: tuning.scene(),
        writing: rememberMode() && tuning.writing(),
        hasPreset: host.hasPreset(),
        dirty: parametersDirty(),
        notice: currentNotice(),
        canSave: host.hasPreset() && host.customReady() && !!linkedParameters.size,
        customReady: host.customReady(),
      });
    }

    function runParameterCommand(
      command: RetroCrt.ParameterCommand,
      reply: RetroCrt.PopupReply,
      resend: () => void,
    ) {
      const edit = command.edit;
      if (
        !edit ||
        command.source !== store.state.selectedPresetId ||
        command.epoch !== editorEpoch() ||
        host.pending() ||
        store.state.requestedPresetId !== store.state.selectedPresetId
      ) {
        reply("error", msg("editUnavailable"));
        return;
      }
      const before = store.state.parameterValues;
      const previousNotice = notice;
      const result = parameters.execute(edit, "popup", command.name);
      if (result) {
        void result.then(
          (saved) => {
            if (saved) return reply("done");
            // Do not reuse a previous edit's translated success or failure as the save error.
            reply(
              "error",
              notice !== previousNotice && typeof notice === "object" ? notice : msg("actionFailed"),
            );
          },
          () => reply("error", msg("filterFailed")),
        );
        return;
      }
      // A rejected/no-op edit must also restore controls to their authoritative value.
      if (before === store.state.parameterValues) resend();
      reply("done");
      return;
    }

    function relink(uniforms?: ReadonlySet<string>) {
      linkedParameters = new Set(uniforms ?? []);
    }
    function activated(full: boolean, uniforms?: ReadonlySet<string>) {
      tuning.activated(full);
      relink(uniforms);
      host.clearSearch();
      showParameterNotice("");
    }
    return {
      execute: parameters.execute,
      parametersDirty,
      showParameterNotice,
      notice: currentNotice,
      applyParameters,
      parameterModel,
      runParameterCommand,
      relink,
      activated,
      hasLinked: () => !!linkedParameters.size,
    };
  }
  export type ParameterSession = ReturnType<typeof createParameterSession>;
}
