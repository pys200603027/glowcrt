namespace RetroCrt {
  interface EditorFacts extends Pick<
    ParameterEditorState,
    "epoch" | "scene" | "writing" | "dirty" | "notice" | "canSave" | "customReady"
  > {
    source: ParameterSource;
    hasPreset: boolean;
    editableParameter(parameter: ShaderParameter): boolean;
    savedValue(id: string): number | undefined;
    sameValue(id: string, value: number, saved: number): boolean;
  }
  export function parameterViewModel(
    state: Readonly<PlaybackState>,
    facts: EditorFacts,
  ): ParameterEditorState {
    const {
      source,
      editableParameter,
      savedValue,
      sameValue,
      epoch,
      scene,
      writing,
      dirty,
      notice,
      canSave,
      customReady,
    } = facts;
    const active = effects.find(
      (item) => item.path === state.selectedPresetId && state.selectedPresetId !== original,
    );
    const name = active ? presetTitle(active) : copy(RetroCrt.uiLabels.unselected);
    const rows: RetroCrt.ParameterRow[] = [];
    const info = source?.parameterInfo;
    const common = new Set(RetroCrt.basicParameterIds(state.selectedPresetId));
    const ordered = [
      ...[...common].flatMap((id) => info?.get(id) ?? []),
      ...[...(info?.values() ?? [])].filter((parameter) => !common.has(parameter.id)),
    ];
    for (const parameter of ordered) {
      const { id, label, defined, minimum, maximum, step, conflict } = parameter;
      const meta = RetroCrt.parameterPresentation(state.selectedPresetId, id);
      const display = RetroCrt.parameterDisplay(state.selectedPresetId, id, label);
      const editable = editableParameter(parameter);
      const basic = common.has(id);
      const saved = savedValue(id);
      const value = state.parameterValues.get(id) ?? source?.parameters.get(id) ?? defined;
      const fits = (options: readonly number[]) =>
        saved !== undefined && options.includes(saved) && options.includes(value);
      const control = meta?.control;
      const useSwitch = control === "boolean" && minimum === 0 && maximum === 1 && step === 1 && fits([0, 1]);
      const useSelect = Array.isArray(control) && fits(control.map((choice) => choice.value));
      const range =
        Number.isFinite(minimum) && Number.isFinite(maximum)
          ? `${minimum}–${maximum}`
          : copy(RetroCrt.uiLabels.unspecified);
      const stepText = Number.isFinite(step) ? step : copy(RetroCrt.uiLabels.unspecified);
      const details = RetroCrt.translate("parameterDetails", defined, saved ?? "—", range, stepText);
      rows.push({
        id,
        ...display,
        group: copy(RetroCrt.parameterGroup(state.selectedPresetId, id)),
        basic,
        minimum,
        maximum,
        step,
        details,
        keywords: [...RetroCrt.parameterKeywords(state.selectedPresetId, id, label), details].map((text) =>
          text.toLowerCase(),
        ),
        hint: "",
        warning: meta?.warning ? copy(meta.warning) : "",
        unavailable: editable
          ? ""
          : copy(conflict ? RetroCrt.uiLabels.passConflict : RetroCrt.uiLabels.notEditable),
        description: [
          display.description,
          basic && meta?.direction ? copy(meta.direction) + (english() ? "." : "。") : "",
        ]
          .filter(Boolean)
          .join(" "),
        control: !editable ? null : useSwitch ? "boolean" : useSelect ? "enum" : "number",
        options: RetroCrt.parameterChoices(meta).map((choice) => ({
          value: choice.value,
          label: RetroCrt.parameterChoiceLabel(choice),
        })),
        value,
        field: RetroCrt.parameterFieldValue(value, basic ? meta : undefined),
        unit: RetroCrt.parameterSuffix(basic ? meta : undefined),
        resettable: saved !== undefined && !sameValue(id, value, saved),
      });
    }
    return {
      source: state.selectedPresetId,
      epoch,
      scene,
      writing,
      original: state.parameterValues.size === 0,
      heading: [
        name,
        (state.activeProfile && state.profiles.get(state.activeProfile.id)?.name) ||
          (active && presetSubtitle(active)),
      ]
        .filter(Boolean)
        .join(" · "),
      rows,
      empty: copy(
        active && state.selectedPresetId !== RetroCrt.scanlines && !facts.hasPreset
          ? RetroCrt.uiLabels.enableToRead
          : RetroCrt.uiLabels.noParameters,
      ),
      dirty,
      notice,
      enabled: state.playbackEnabled,
      custom: active?.source === "Custom",
      saving: state.saving,
      canSave,
      customReady,
    };
  }
}
