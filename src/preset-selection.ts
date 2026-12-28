namespace RetroCrt {
  export interface PendingSelection extends PresetRequest {
    session: number;
    started: number;
    loadMs: number;
    remember: boolean;
    resolve(): void;
    reject(error: unknown): void;
  }
  interface SelectionPorts {
    loadEffectPreset(id: string): Promise<ShaderPreset | null>;
    available(id: string): boolean;
    name(id: string): string;
    fallbackId(): string;
    report: typeof reportImportedEffect;
    isCurrentWatch(session: number): boolean;
    remember(): void;
    endMasterPause(): void;
    release(): void;
    refreshAndSchedule(): void;
    busy(): boolean;
    clearConfirmation(): void;
    clearParameters(): void;
    renderSelection(): void;
    renderParameters(): void;
    showParameterNotice(text: ParameterNotice): void;
    activated(full: boolean, uniforms: ReadonlySet<string> | undefined): void;
    diagnostic(error: unknown, stage: string, id: string): object;
  }
  export function createPresetSelection(
    store: Pick<PlaybackStore, "state" | "patch" | "nextSelection">,
    comparison: Pick<Comparison, "enabled" | "exitComparison">,
    feedback: Pick<PlaybackFeedback, "status" | "override">,
    host: SelectionPorts,
  ) {
    const { enabled, exitComparison } = comparison;
    const {
      isCurrentWatch,
      loadEffectPreset,
      endMasterPause,
      release,
      refreshAndSchedule,
      remember,
      renderSelection,
      renderParameters,
      showParameterNotice,
    } = host;
    const { status } = feedback;

    let preset: RetroCrt.ShaderPreset | null = null;
    let pending: PendingSelection | null = null;

    // Keep the failed cursor separate from the actual playing filter.
    let failedPresetId: string | undefined;

    async function setEffect(
      next: RetroCrt.Effect,
      {
        persist = false,
        profile,
        resume = false,
      }: { persist?: boolean; profile?: DisplayProfile; resume?: boolean } = {},
    ): Promise<void> {
      if (!host.available(next)) throw new Error("Unknown preset");
      const session = store.state.watchSession;
      if (!isCurrentWatch(session)) return;
      const epoch = store.nextSelection();
      cancelPendingSelection();
      failedPresetId = undefined;
      store.patch({ requestedPresetId: next });
      exitComparison();
      renderSelection();
      feedback.override(null);
      if (next === original) {
        store.patch({ requestedPresetId: store.state.selectedPresetId });
        turnOff(persist);
        return;
      }
      if (
        !profile &&
        (!store.state.activeProfile || resume) &&
        next === store.state.selectedPresetId &&
        (preset || next === RetroCrt.scanlines) &&
        !store.state.blocked
      ) {
        endMasterPause();
        store.patch({ playbackEnabled: true });
        renderSelection();
        refreshAndSchedule();
        if (persist && store.state.playbackEnabled) remember();
        return;
      }
      const started = performance.now();
      feedback.override({
        code: "waiting",
        detail: () => RetroCrt.translate("loadingFilter", host.name(next)),
      });
      status("waiting", "");
      let loaded: RetroCrt.ShaderPreset | null;
      try {
        loaded = await loadEffectPreset(next);
      } catch (error) {
        if (store.state.selectionEpoch !== epoch || !isCurrentWatch(session)) return;
        rejectSelection(next, error, "preset-load");
        throw error;
      }
      if (store.state.selectionEpoch !== epoch || !isCurrentWatch(session)) {
        closeImportedPreset(loaded);
        return;
      }
      return new Promise<void>((resolve, reject) => {
        pending = {
          profile,
          presetId: next,
          session,
          preset: loaded,
          started,
          loadMs: performance.now() - started,
          remember: persist,
          resolve,
          reject,
        };
        refreshAndSchedule();
      });
    }

    function turnOff(persist: boolean): void {
      store.patch({ playbackEnabled: false });
      release();
      store.patch({ blocked: false });
      renderSelection();
      refreshAndSchedule();
      status("off", RetroCrt.uiLabels.filterOff);
      if (persist) remember();
    }

    function filterPower(value: boolean): Promise<void> {
      failedPresetId = undefined;
      if (host.busy() || !isCurrentWatch(store.state.watchSession)) return Promise.resolve();
      exitComparison();
      feedback.override(null);
      if (value)
        return setEffect(
          store.state.selectedPresetId !== original ? store.state.selectedPresetId : host.fallbackId(),
          { persist: true, resume: true },
        );
      store.nextSelection();
      cancelPendingSelection();
      store.patch({ requestedPresetId: store.state.selectedPresetId });
      turnOff(true);
      return Promise.resolve();
    }

    // Preset loading and cancellation
    function closeImportedPreset(description: RetroCrt.ShaderPreset | null): void {
      if (description?.imported) {
        for (const texture of description.textures) texture.image.close();
      }
    }

    function cancelPendingSelection(): void {
      if (!pending) return;
      closeImportedPreset(pending.preset);
      pending.resolve();
      pending = null;
    }

    function abortPending(error: unknown) {
      if (!pending) return;
      closeImportedPreset(pending.preset);
      pending.reject(error);
      pending = null;
    }

    function commit(
      request: PendingSelection,
      values: ReadonlyMap<string, number>,
      full: boolean,
      uniforms: ReadonlySet<string> | undefined,
    ) {
      closeImportedPreset(preset);
      store.patch({ selectedPresetId: request.presetId });
      endMasterPause();
      preset = request.preset;
      store.patch({ playbackEnabled: true, activeProfile: request.profile, parameterValues: values });
      host.activated(full, uniforms);
      if (request.remember) remember();
      host.report(request.presetId, "Ready", msg("importReady"));
      request.resolve();
      pending = null;
      feedback.override(null);
      store.patch({ blocked: false });
      renderSelection();
      renderParameters();
    }

    function rejectSelection(next: string, error: unknown, stage: string): void {
      const failure = limitDiagnostic(diagnosticOf(error));
      host.report(
        next,
        error instanceof RetroCrt.ShaderCompileError ? "Compile Failed" : "Runtime Failed",
        failure,
      );
      console.warn(logPrefix, "preset-switch", JSON.stringify(host.diagnostic(error, stage, next)));
      feedback.override({
        code: "failed",
        detail: enabled()
          ? () => RetroCrt.translate("keepCurrent", host.name(store.state.selectedPresetId))
          : RetroCrt.uiLabels.fallbackOriginal,
        tooltip: localize(failure),
      });
      failedPresetId = next;
      store.patch({ requestedPresetId: store.state.selectedPresetId });
      if (!store.state.playbackEnabled) release();
      renderSelection();
      status("failed", () => localize(failure));
    }

    function resetViewing(reason = ""): void {
      failedPresetId = undefined;
      endMasterPause();
      store.patch({ activeProfile: undefined });
      store.nextSelection();
      cancelPendingSelection();
      release();
      closeImportedPreset(preset);
      preset = null;
      store.patch({ selectedPresetId: original, requestedPresetId: original });
      exitComparison();
      store.patch({ playbackEnabled: false, blocked: false });

      store.patch({ parameterValues: new Map() });
      host.clearParameters();
      host.clearConfirmation();
      showParameterNotice("");
      feedback.override(reason ? { code: "failed", detail: reason } : null);
      renderSelection();
      renderParameters();
      status("off", RetroCrt.uiLabels.filterOff);
      refreshAndSchedule();
    }

    return {
      get preset() {
        return preset;
      },
      get pending() {
        return pending;
      },
      get failedPresetId() {
        return failedPresetId;
      },
      setEffect,
      filterPower,
      turnOff,
      resetViewing,
      commit,
      abortPending,
      cancelPendingSelection,
      rejectSelection,
    };
  }
  export type PresetSelection = ReturnType<typeof createPresetSelection>;
}
