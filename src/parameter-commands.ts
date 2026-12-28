namespace RetroCrt {
  export type ParameterSource = Pick<ShaderPreset, "parameterInfo" | "parameters"> | null;
  interface ParameterHost {
    parameterSource(): ParameterSource;
    linked(): ReadonlySet<string>;
    rememberMode(): boolean;
    writeFailed(): boolean;
    recommended(): Map<string, number>;
    applyParameters(values: Map<string, number>, userEdit: boolean): void;
    updateParameterControls(): void;
    showParameterNotice(text: Message): void;
    queuePosition(): void;
    preview(): Promise<void>;
    save(name?: string): Promise<boolean>;
    manage(action: "rename" | "delete"): void;
  }
  export function createParameterCommands(store: StateReader, host: ParameterHost) {
    const {
      parameterSource,
      rememberMode,
      applyParameters,
      updateParameterControls,
      showParameterNotice,
      queuePosition,
    } = host;
    function savedOverrides(): Map<string, number> {
      return new Map(
        Object.entries(
          store.state.activeProfile?.values ??
            RetroCrt.customPresets.get(store.state.selectedPresetId)?.values ??
            {},
        ),
      );
    }

    function savedValue(id: string): number | undefined {
      return (
        (store.state.activeProfile?.values ??
          RetroCrt.customPresets.get(store.state.selectedPresetId)?.values)?.[id] ??
        parameterSource()?.parameters.get(id)
      );
    }

    function sameValue(id: string, left: number, right: number): boolean {
      const step = parameterSource()?.parameterInfo.get(id)?.step ?? 0;
      return Math.abs(left - right) <= Math.max(1e-9, Number.isFinite(step) ? step * 1e-6 : 0);
    }

    function parametersDirty(): boolean {
      if (rememberMode()) return host.writeFailed();
      const originalValues = savedOverrides();
      const ids = new Set([...store.state.parameterValues.keys(), ...originalValues.keys()]);
      for (const id of ids) {
        const base = parameterSource()?.parameters.get(id);
        const value = store.state.parameterValues.get(id) ?? base;
        const saved = originalValues.get(id) ?? base;
        if (value !== undefined && saved !== undefined && !sameValue(id, value, saved)) return true;
      }
      return false;
    }

    function editableParameter(parameter: RetroCrt.ShaderParameter): boolean {
      const value = savedValue(parameter.id);
      return (
        value !== undefined &&
        !parameter.conflict &&
        host.linked().has(parameter.id) &&
        Number.isFinite(parameter.step) &&
        parameter.step > 0 &&
        parameter.minimum < parameter.maximum &&
        RetroCrt.parameterInRange(parameter, value)
      );
    }

    function changeParameter(id: string, value: number): void {
      const info = parameterSource()?.parameterInfo.get(id);
      const base = parameterSource()?.parameters.get(id);
      if (
        !info ||
        base === undefined ||
        !editableParameter(info) ||
        !RetroCrt.parameterInRange(info, value)
      ) {
        updateParameterControls();
        return;
      }
      const values = new Map(store.state.parameterValues);
      if (sameValue(id, value, base)) values.delete(id);
      else values.set(id, value);
      applyParameters(values, true);
    }

    function resetParameter(id: string): void {
      const value = savedValue(id);
      if (value !== undefined) changeParameter(id, value);
    }

    function changeParameterText(id: string, text: string): void {
      const parameter = parameterSource()?.parameterInfo.get(id);
      if (!parameter || !editableParameter(parameter)) return;
      const definition = RetroCrt.parameterPresentation(store.state.selectedPresetId, id);
      const meta = definition?.basic ? definition : undefined;
      const parsed = RetroCrt.parseParameterField(text, parameter, meta);
      if (parsed !== undefined) {
        changeParameter(id, parsed);
        return;
      }
      const min = RetroCrt.parameterText(parameter.minimum, meta);
      const max = RetroCrt.parameterText(parameter.maximum, meta);
      const step = RetroCrt.parameterText(parameter.step, meta);
      showParameterNotice(msg("invalidNumber", min, max, step));
      queuePosition();
    }

    function execute(
      edit: ParameterEdit,
      origin: "player" | "popup",
      name?: string,
    ): Promise<boolean> | undefined {
      switch (edit.kind) {
        case "value":
          if (typeof edit.id === "string" && typeof edit.value === "number")
            changeParameter(edit.id, edit.value);
          break;
        case "text":
          if (typeof edit.id === "string" && typeof edit.text === "string")
            changeParameterText(edit.id, edit.text);
          break;
        case "single-reset":
          if (typeof edit.id === "string") resetParameter(edit.id);
          break;
        case "recommend":
          if (rememberMode()) applyParameters(host.recommended(), true);
          break;
        case "reset":
          applyParameters(savedOverrides(), true);
          break;
        case "preview":
          return host.preview().then(() => true);
        case "save":
          if (origin === "player" || typeof name === "string") return host.save(name);
          break;
        case "rename":
        case "delete":
          if (origin === "player") host.manage(edit.kind);
          break;
      }
      return undefined;
    }
    return { execute, parametersDirty, editableParameter, sameValue, savedValue };
  }
}
