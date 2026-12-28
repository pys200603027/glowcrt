namespace RetroCrt {
  export function createFramePresenter(
    store: StateWriter,
    session: Pick<
      RendererSession,
      "current" | "acquire" | "needsActivation" | "activated" | "fail" | "release"
    >,
    selection: Pick<
      PresetSelection,
      "preset" | "pending" | "commit" | "abortPending" | "rejectSelection" | "cancelPendingSelection"
    >,
    comparison: Pick<Comparison, "splitActive" | "fraction" | "enabled" | "bypass">,
    tuning: Pick<SceneTuning, "fullDisplay" | "selectionValues">,
    metrics: Pick<Metrics, "sample">,
    diagnostics: Pick<PlayerDiagnostics, "renderDiagnostic" | "firstFrame">,
    host: {
      name: PlayerCatalog["name"];
      status: ReportStatus;
      isCurrentWatch(session: number): boolean;
      syncWatching(): void;
      refreshAndSchedule(): void;
      queuePopupState(): void;
      updateTelevisionControls(): void;
      relink(uniforms: ReadonlySet<string> | undefined): void;
      video(): HTMLVideoElement | null;
      phaseId(): number | null;
      report: typeof reportImportedEffect;
    },
  ) {
    const {
      status,
      isCurrentWatch,
      syncWatching,
      refreshAndSchedule,
      queuePopupState,
      updateTelevisionControls,
    } = host;
    const { release, fail } = session;
    const { enabled, bypass, splitActive } = comparison;
    const { renderDiagnostic } = diagnostics;
    const { fullDisplay, selectionValues } = tuning;

    let formatRetryFrame = 0;
    let formatErrors = 0;

    function cancelRetry() {
      cancelAnimationFrame(formatRetryFrame);
      formatRetryFrame = 0;
      formatErrors = 0;
    }
    function draw(target: HTMLVideoElement, now?: number, presented?: number) {
      const pending = selection.pending;
      if (pending && presentFirstFrame(target, pending) !== "fallback") return;
      if (!enabled()) return drawBezelOnly(target);
      return drawFilteredFrame(target, now, presented);
    }

    function presentFirstFrame(target: HTMLVideoElement, request: PendingSelection): "handled" | "fallback" {
      if (!isCurrentWatch(request.session)) {
        selection.cancelPendingSelection();
        syncWatching();
        return "handled";
      }
      try {
        const renderer = session.acquire();
        renderer.split = splitActive() ? comparison.fraction : null;
        if (!renderer.align(target, bypass() ? undefined : store.state.televisionSettings)) {
          renderer.hide();
          return "handled";
        }
        const full = fullDisplay();
        const values = selectionValues(request, full);
        renderer.select(request.preset, target, values);

        // Only a successfully drawn first frame can take ownership of playback.
        formatErrors = 0;
        selection.commit(request, values, full, renderer.parameterUniforms);
        session.activated();
        diagnostics.firstFrame(request, renderer);
        if (!bypass()) renderer.show();
        status("on", () => host.name(store.state.selectedPresetId));
        return "handled";
      } catch (error) {
        selection.abortPending(error);
        if (
          (error instanceof DOMException && error.name === "SecurityError") ||
          session.current?.contextLost
        ) {
          host.report(request.presetId, "Runtime Failed", diagnosticOf(error));
          fail(error, "switch-first-frame", request.presetId);
          return "handled";
        }
        selection.rejectSelection(request.presetId, error, "switch-first-frame");
        return "fallback";
      }
    }

    function drawBezelOnly(target: HTMLVideoElement): void {
      if (
        !store.state.televisionSettings.bezel ||
        bypass() ||
        store.state.readyWatch !== store.state.watchSession
      )
        return;
      try {
        const renderer = session.acquire();
        if (renderer.align(target, store.state.televisionSettings)) {
          renderer.drawOriginal(target);
          if (store.state.presentedStatus === "waiting") status("off", RetroCrt.uiLabels.filterOff);
          if (formatErrors) {
            formatErrors = 0;
            updateTelevisionControls();
            queuePopupState();
          }
        } else renderer.hide();
      } catch (error) {
        const renderer = session.current;
        // A size transition can invalidate a sub-upload even on unfiltered video.
        // Keep the renderer: it has already requested a fresh texture allocation.
        if (error instanceof FrameSizeError && renderer && !renderer.contextLost && ++formatErrors < 3) {
          if (RetroCrt.debugLogging && formatErrors === 1)
            console.info(
              logPrefix,
              "bezel-frame-size-retry",
              JSON.stringify(renderDiagnostic(error, "bezel-video-upload", original)),
            );
          renderer.hide();
          // A hidden bezel no longer drives rVFC. Retry once on the next display
          // tick, including while paused. release() cancels the outstanding tick.
          if (!formatRetryFrame) {
            const owner = renderer,
              watchSession = store.state.watchSession;
            formatRetryFrame = requestAnimationFrame(() => {
              formatRetryFrame = 0;
              if (
                formatErrors &&
                owner === session.current &&
                target === host.video() &&
                isCurrentWatch(watchSession) &&
                !selection.pending &&
                !store.state.playbackEnabled &&
                store.state.televisionSettings.bezel
              )
                refreshAndSchedule();
            });
          }
        } else {
          console.warn(
            logPrefix,
            "Bezel unavailable, showing native video",
            JSON.stringify(renderDiagnostic(error, "bezel-original", original)),
          );
          release();
          store.patch({ blocked: true });
        }
        updateTelevisionControls();
        queuePopupState();
      }
    }

    function drawFilteredFrame(target: HTMLVideoElement, now?: number, presented?: number) {
      let stage = "renderer-create";
      try {
        const renderer = session.acquire();
        stage = "video-layout";
        renderer.split = splitActive() ? comparison.fraction : null;
        if (!renderer.align(target, bypass() ? undefined : store.state.televisionSettings)) {
          renderer.hide();
          status("waiting", RetroCrt.uiLabels.waitingForPlayer);
          return;
        }
        if (session.needsActivation) {
          stage = "renderer-reactivate";
          renderer.select(selection.preset, target, store.state.parameterValues);
          session.activated();
          host.relink(renderer.parameterUniforms);
          renderer.show();
          status("on", () => host.name(store.state.selectedPresetId));
          return;
        }
        const timed = now !== undefined && !target.paused && !target.ended;
        const phase = timed ? host.phaseId() : null;
        stage = "gpu-sample";
        const gpu = renderer.collectGpuTimes(phase);
        stage = "video-frame";
        const cpu = renderer.draw(target, timed && (RetroCrt.debugLogging || phase !== null), phase);
        formatErrors = 0;
        renderer.show();
        if (store.state.presentedStatus !== "on") status("on", () => host.name(store.state.selectedPresetId));
        if (timed && RetroCrt.debugLogging) metrics.sample(target, now, presented, cpu.total, gpu);
        return { cpu, gpu };
      } catch (error) {
        if (error instanceof FrameSizeError && ++formatErrors < 3) {
          if (RetroCrt.debugLogging && formatErrors === 1) console.info(logPrefix, "frame-size-retry");
          session.current?.hide();
          status("waiting", RetroCrt.uiLabels.reallocating);
          if (target.paused && !formatRetryFrame) {
            formatRetryFrame = requestAnimationFrame(() => {
              formatRetryFrame = 0;
              refreshAndSchedule();
            });
          }
          return;
        }
        fail(error, stage);
        return undefined;
      }
    }

    return {
      draw,
      cancelRetry,
      get formatErrors() {
        return formatErrors;
      },
    };
  }
  export type FramePresenter = ReturnType<typeof createFramePresenter>;
}
