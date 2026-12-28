namespace RetroCrt {
  interface LifetimePorts {
    create(onLoss: (e: Event) => void): VideoOutput;
    suspended(): boolean;
    resetSignal(): void;
    cancelFrame(): void;
    cancelRetry(): void;
    refreshAndSchedule(): void;
    stopSampling(reason: Message): void;
    renderSelection(): void;
    report: typeof reportImportedEffect;
  }
  // Sole owner of a WebGL context. A late restore cannot revive a replaced renderer.
  export function createRendererSession(
    store: StateWriter,
    selection: Pick<PresetSelection, "pending" | "abortPending">,
    comparison: Pick<Comparison, "enabled" | "exitComparison">,
    feedback: Pick<PlaybackFeedback, "status" | "override">,
    diagnostics: Pick<PlayerDiagnostics, "created" | "lost" | "disposed" | "renderDiagnostic">,
    host: LifetimePorts,
  ) {
    const { resetSignal, cancelFrame, refreshAndSchedule, renderSelection } = host;
    const { exitComparison, enabled } = comparison;
    const { status } = feedback;
    const { renderDiagnostic } = diagnostics;

    let renderer: VideoOutput | null = null;

    let needsActivation = false;
    let recovering = false;

    function acquire() {
      if (!renderer) {
        renderer = createRenderer();
        needsActivation = true;
      }
      return renderer;
    }
    function release(): void {
      resetSignal();
      const invalidated = recovering;
      recovering = false;
      cancelFrame();
      host.cancelRetry();
      needsActivation = store.state.selectedPresetId !== original;
      if (renderer) {
        diagnostics.disposed(renderer.storageAllocations);
        renderer.dispose(invalidated);
        renderer = null;
      }
    }

    function fail(
      error: unknown,
      stage: string,
      shader = selection.pending?.presetId ?? store.state.selectedPresetId,
    ): void {
      const diagnostic = renderDiagnostic(error, stage, shader);
      exitComparison();
      store.patch({ blocked: true });
      store.patch({ playbackEnabled: false });
      store.patch({ requestedPresetId: store.state.selectedPresetId });
      renderSelection();
      feedback.override(null);
      selection.abortPending(error);
      const { name, message } = diagnostic;
      host.report(store.state.selectedPresetId, "Runtime Failed", diagnosticOf(error));
      host.stopSampling(diagnosticOf(error));
      console.warn(
        logPrefix,
        name === "SecurityError" ? "texture-security" : "render-failed",
        JSON.stringify(diagnostic),
      );
      release();
      status("failed", () => RetroCrt.translate("graphicsFailed"), `${name}: ${message}`);
    }

    function createRenderer(): VideoOutput {
      const next = host.create((event) => {
        if (next !== renderer) return;
        resetSignal();
        diagnostics.lost();
        if (!selection.pending) {
          event.preventDefault();
          cancelFrame();
          recovering = true;
          next.hide();
          status("waiting", () => RetroCrt.translate("graphicsRestoring"));
          next.canvas.addEventListener(
            "webglcontextrestored",
            () => {
              if (renderer !== next || !recovering || host.suspended()) return;
              release();
              if (!enabled()) status("off", RetroCrt.uiLabels.filterOff);
              refreshAndSchedule();
            },
            { once: true },
          );
          return;
        }
        fail(new Error("WebGL2 context lost"), "context-lost-event");
      });
      diagnostics.created();
      return next;
    }

    return {
      outputConnected: () => renderer?.canvas.isConnected ?? true,
      acquire,
      release,
      fail,
      get current() {
        return renderer;
      },
      get recovering() {
        return recovering;
      },
      get needsActivation() {
        return needsActivation;
      },
      invalidate() {
        needsActivation = true;
      },
      activated() {
        needsActivation = false;
      },
      clearSplit() {
        if (renderer) renderer.split = null;
      },
      hide() {
        renderer?.hide();
      },
    };
  }
  export type RendererSession = ReturnType<typeof createRendererSession>;
}
