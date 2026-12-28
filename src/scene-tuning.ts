namespace RetroCrt {
  export interface PresetRequest {
    profile?: DisplayProfile;
    presetId: string;
    preset: ShaderPreset | null;
  }
  export function createSceneTuning(
    store: StateWriter,
    displayMemory: Pick<DisplayMemory, "get" | "save" | "writing" | "failed">,
    host: {
      preset(): ShaderPreset | null;
      fullDisplay(): boolean;
      hasVideo(): boolean;
      pending(): boolean;
      sampling(): boolean;
      invalidate(): void;
      updateParameterControls(): void;
      showParameterNotice(text: ParameterNotice): void;
      customValues(id: string): Record<string, number> | undefined;
    },
  ) {
    const { updateParameterControls, showParameterNotice, fullDisplay } = host;

    let fullscreenTuning = false;

    // Scene memory belongs only to the listed built-ins. Explicit saved profiles
    // and custom presets retain their own overrides and the normal dirty guard.
    const systemLine = {
      parameters: new Map([["rc_line_depth", 1]]),
      parameterInfo: new Map<string, RetroCrt.ShaderParameter>([
        [
          "rc_line_depth",
          {
            id: "rc_line_depth",
            label: "Scanline Depth",
            defined: 1,
            minimum: 0,
            maximum: 1,
            step: 0.01,
            conflict: false,
          },
        ],
      ]),
    };

    // Per-display tuning and parameter editing
    function parameterSource(path = store.state.selectedPresetId, source = host.preset()) {
      return path === RetroCrt.scanlines ? systemLine : source;
    }
    function rememberMode(
      path = store.state.selectedPresetId,
      profile: DisplayProfile | null | undefined = store.state.activeProfile,
    ) {
      return !profile && path === RetroCrt.scanlines;
    }

    function recommendedTuning(path: string, full: boolean) {
      const values = new Map<string, number>();
      if (!full) {
        if (path === RetroCrt.scanlines) values.set("rc_line_depth", 0.32);
      }
      return values;
    }
    function readTuning(path: string, source: RetroCrt.ShaderPreset | null, full: boolean) {
      const saved = displayMemory.get(memoryKey(path, full));
      const info = parameterSource(path, source)?.parameterInfo;
      if (!saved || typeof saved !== "object" || Array.isArray(saved) || !info)
        return recommendedTuning(path, full);
      const values = new Map<string, number>();
      for (const [id, value] of Object.entries(saved)) {
        const item = info.get(id);
        if (item && !item.conflict && typeof value === "number" && RetroCrt.parameterInRange(item, value))
          values.set(id, value);
      }
      return values;
    }
    function saveTuning(values: Map<string, number>) {
      const key = memoryKey(store.state.selectedPresetId, fullscreenTuning);
      void displayMemory.save(key, values, () => {
        if (rememberMode() && memoryKey(store.state.selectedPresetId, fullscreenTuning) === key)
          updateParameterControls();
      });
    }
    function syncDisplayTuning() {
      if (!rememberMode() || !host.hasVideo() || host.pending() || host.sampling()) return;
      const full = fullDisplay();
      if (fullscreenTuning === full) return;
      fullscreenTuning = full;
      store.patch({ parameterValues: readTuning(store.state.selectedPresetId, host.preset(), full) });
      host.invalidate();
      showParameterNotice("");
      updateParameterControls();
    }
    function editorEpoch() {
      return store.state.selectionEpoch * 2 + Number(rememberMode() && fullscreenTuning);
    }

    function selectionValues(request: PresetRequest, full: boolean) {
      const values = rememberMode(request.presetId, request.profile ?? null)
        ? readTuning(request.presetId, request.preset, full)
        : new Map(Object.entries(request.profile?.values ?? host.customValues(request.presetId) ?? {}));
      if (request.profile) {
        if (!store.state.profiles.has(request.profile.id)) throw new AppError("profileDeleted");
        for (const [id, value] of values) {
          const info = parameterSource(request.presetId, request.preset)?.parameterInfo.get(id);
          if (!info || !RetroCrt.parameterInRange(info, value))
            throw new AppError("parameterUnavailable", id);
        }
      }
      return values;
    }

    const currentKey = () => memoryKey(store.state.selectedPresetId, fullscreenTuning);
    return {
      parameterSource,
      rememberMode,
      saveTuning,
      syncDisplayTuning,
      editorEpoch,
      selectionValues,
      fullDisplay,
      activated(full: boolean) {
        fullscreenTuning = full;
      },
      recommended: () => recommendedTuning(store.state.selectedPresetId, fullscreenTuning),
      writeFailed: () => displayMemory.failed(currentKey()),
      writing: () => displayMemory.writing(currentKey()),
      scene: () =>
        rememberMode() ? (fullscreenTuning ? ("full" as const) : ("window" as const)) : undefined,
    };
  }
  export type SceneTuning = ReturnType<typeof createSceneTuning>;
}
