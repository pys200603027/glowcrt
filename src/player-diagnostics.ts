namespace RetroCrt {
  interface DiagnosticsSource {
    video(): HTMLVideoElement | null;
    renderer(): Pick<Renderer, "diagnostics" | "canvas" | "contextLost"> | null;
    driver(): string | null;
    recovering(): boolean;
    formatErrors(): number;
    pending(): PendingSelection | null;
  }
  export function createPlayerDiagnostics(store: StateReader, host: DiagnosticsSource) {
    // Local diagnostics
    let lastLoadMs = 0;
    let firstFrameMs: number | null = null;
    let renderersCreated = 0;
    let renderersDisposed = 0;
    let disposedStorageAllocations = 0;
    let contextLosses = 0;

    function renderDiagnostic(error: unknown, stage: string, shader: string) {
      const video = host.video(),
        renderer = host.renderer(),
        pending = host.pending();
      const e = error instanceof Error ? error : new Error(String(error));
      const currentSrc = video?.currentSrc;
      let mediaOrigin = "";
      try {
        if (currentSrc) mediaOrigin = new URL(currentSrc).origin;
      } catch {
        /* A diagnostic need only include a valid origin. */
      }
      return {
        stage,
        operation: stage,
        shader,
        activeShader: store.state.selectedPresetId,
        requestedShader: pending?.presetId ?? store.state.requestedPresetId,
        session: store.state.watchSession,
        selectionEpoch: store.state.selectionEpoch,
        name: e.name,
        code: error instanceof AppError ? error.diagnostic.code : undefined,
        message: e.message,
        mediaOrigin,
        mediaScheme: currentSrc?.split(":", 1)[0],
        crossOrigin: video?.crossOrigin,
        readyState: video?.readyState,
        videoSize: video ? [video.videoWidth, video.videoHeight] : undefined,
        encryptedMedia: Boolean(video?.mediaKeys),
        contextLost: renderer?.contextLost,
        ...RetroCrt.renderFailureContext(error),
      };
    }

    function snapshot() {
      const renderer = host.renderer(),
        video = host.video();

      const gl = renderer?.diagnostics();
      const canvas = renderer?.canvas;
      const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
      return {
        renderersCreated,
        renderersDisposed,
        contextLosses,
        textureStorageAllocations: disposedStorageAllocations + (gl?.storageAllocations ?? 0),
        canvasCount: document.querySelectorAll("canvas.retrocrt-output").length,
        canvasSize: gl?.size ?? null,
        canvasCssSize: canvas ? [canvas.clientWidth, canvas.clientHeight] : null,
        gpuRenderer: gl?.renderer ?? null,
        gpuTimerSupported: gl?.gpuTimerSupported ?? null,
        pendingGpuQueries: gl?.pendingQueries ?? 0,
        framebufferTextures: gl?.framebufferTextures ?? [],
        externalTextures: gl?.externalTextures ?? [],
        estimatedSurfacesBytes: gl?.estimatedSurfacesBytes ?? null,
        passes: gl?.passes ?? [],
        loadMs: lastLoadMs,
        compileMs: gl?.compileMs ?? null,
        compiledPrograms: gl?.programCount ?? 0,
        switchToFirstFrameMs: firstFrameMs,
        jsHeapUsedBytes: heap?.usedJSHeapSize ?? null,
        devicePixelRatio,
        playbackMode: video?.closest(".bpx-player-container")?.getAttribute("data-screen") ?? "unknown",
      };
    }
    function diagnostics() {
      const renderer = host.renderer(),
        recovering = host.recovering(),
        pending = host.pending(),
        formatErrors = host.formatErrors();

      const gpu = renderer && !recovering && !renderer.contextLost ? renderer.diagnostics() : null;
      return {
        session: store.state.watchSession,
        renderersCreated,
        renderersDisposed,
        contextLosses,
        recovering,
        driver: host.driver(),
        blocked: store.state.blocked,
        formatErrors,
        pendingSelection: !!pending || store.state.requestedPresetId !== store.state.selectedPresetId,
        canvases: document.querySelectorAll("canvas.retrocrt-output").length,
        programs: gpu?.programCount ?? 0,
        framebuffers: gpu?.framebufferTextures.length ?? 0,
        externalTextures: gpu?.externalTextures.length ?? 0,
        queries: gpu?.pendingQueries ?? 0,
      };
    }
    function firstFrame(
      request: PendingSelection,
      activeRenderer: Pick<Renderer, "diagnostics" | "compileMs">,
    ) {
      lastLoadMs = request.loadMs;
      firstFrameMs = performance.now() - request.started;
      if (RetroCrt.debugLogging)
        console.info(logPrefix, "effect-ready", request.presetId, {
          loadMs: lastLoadMs,
          compileMs: activeRenderer.compileMs,
          switchToFirstFrameMs: firstFrameMs,
          resources: activeRenderer.diagnostics(),
        });
    }
    return {
      snapshot,
      diagnostics,
      renderDiagnostic,
      firstFrame,
      created() {
        renderersCreated++;
      },
      lost() {
        contextLosses++;
      },
      disposed(allocations: number) {
        disposedStorageAllocations += allocations;
        renderersDisposed++;
      },
    };
  }
  export type PlayerDiagnostics = ReturnType<typeof createPlayerDiagnostics>;
}
