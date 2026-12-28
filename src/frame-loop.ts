namespace RetroCrt {
  interface FrameLoopPorts {
    video(): HTMLVideoElement | null;
    source(): string;
    setSource(src: string): void;
    pending(): boolean;
    suspended(): boolean;
    isCurrentWatch(id: number): boolean;
    player(): Element | undefined;
    requestOSD(): void;
    sampling(): boolean;
    benchmark(): Pick<Benchmark, "frame" | "needsFrame">;
    present: FramePresenter["draw"];
    syncDisplayTuning(): void;
    refreshTelevision(): void;
    queuePopupState(): void;
    status: ReportStatus;
  }
  export function createFrameLoop(
    store: StateWriter,
    comparison: Pick<Comparison, "enabled" | "bypass">,
    session: Pick<
      RendererSession,
      "needsActivation" | "current" | "recovering" | "release" | "fail" | "hide"
    >,
    metrics: Pick<Metrics, "reset">,
    host: FrameLoopPorts,
  ) {
    const { enabled, bypass } = comparison;
    const { release, fail } = session;
    const { status, isCurrentWatch, requestOSD, queuePopupState, syncDisplayTuning } = host;

    const frames = RetroCrt.createFrameDriver({
      current: host.video,
      draw: (now) => refresh(now),
      schedule,
      submitted(target, now, data) {
        const sample = refresh(now, data.presentedFrames);
        host
          .benchmark()
          .frame(
            target,
            now,
            data,
            sample?.cpu,
            sample?.gpu.profiled,
            sample?.gpu.profileDisjoint,
            sample?.gpu.perPass,
          );
      },
    });

    const signalControl = RetroCrt.createSignalController(store, {
      bypass,
      refreshAndSchedule,
      cancelFrame,
      refresh,
      fail,
      isCurrentWatch,
      canOverlay,
      get renderer() {
        return session.current;
      },
      get video() {
        return host.video();
      },
      get recovering() {
        return session.recovering;
      },
      get source() {
        return host.source();
      },
      get player() {
        return host.player();
      },
      get sampling() {
        return host.sampling();
      },
      requestOSD,
    });
    const { resetSignal, shouldHoldSignal, holdSignal } = signalControl;

    function cancelFrame() {
      frames.cancelFrame();
      metrics.reset();
    }

    function canOverlay(target: HTMLVideoElement): boolean {
      const fullscreen = document.fullscreenElement;
      return (
        !target.controls &&
        document.pictureInPictureElement !== target &&
        (!fullscreen || fullscreen.contains(target.parentElement))
      );
    }

    function refresh(now?: number, presented?: number) {
      const target = prepareVideoFrame();
      if (target) return host.present(target, now, presented);
    }
    function prepareVideoFrame(): HTMLVideoElement | null {
      const target = host.video();
      const pending = host.pending();
      if (session.current?.contextLost && !pending && !session.recovering) {
        session.hide();
        return null;
      }
      if (!target || (!enabled() && !pending && !store.state.televisionSettings.bezel) || !target.isConnected)
        return null;
      if (target.currentSrc !== host.source()) {
        release();
        store.patch({ blocked: false });
        host.setSource(target.currentSrc);
      }
      if (session.recovering && pending) release();
      if (session.recovering || (store.state.blocked && !pending)) {
        return null;
      }

      if (!canOverlay(target)) {
        release();
        status("original", RetroCrt.uiLabels.browserDisplay);
        return null;
      }
      if (bypass() && !pending) {
        resetSignal();
        session.hide();
        return null;
      }
      if (document.hidden) return null;
      if (shouldHoldSignal(target) || !target.videoWidth || !target.videoHeight) {
        if (session.current && !bypass()) holdSignal(target, session.current);
        if (store.state.presentedStatus !== "waiting") status("waiting", RetroCrt.uiLabels.awaitingFrame);
        return null;
      }
      signalControl.resume();
      return target;
    }

    function schedule(): void {
      const target = host.video();
      const pending = host.pending();
      if (
        !target ||
        frames.driver ||
        signalControl.busy ||
        host.suspended() ||
        session.recovering ||
        !(
          enabled() ||
          pending ||
          host.benchmark().needsFrame ||
          (!bypass() && store.state.televisionSettings.bezel && session.current?.bezelApplied)
        ) ||
        (store.state.blocked && !pending) ||
        target.paused ||
        target.ended ||
        target.seeking ||
        document.hidden ||
        !target.isConnected ||
        !canOverlay(target)
      )
        return;
      frames.request(target);
    }

    function refreshAndSchedule(): void {
      syncDisplayTuning();
      refresh();
      requestOSD();
      schedule();
      host.refreshTelevision();
      queuePopupState();
    }

    function pause() {
      resetSignal();
      cancelFrame();
    }
    function showOriginal() {
      pause();
      session.hide();
    }
    function previewValues(values: Map<string, number>, previous: ReadonlyMap<string, number>) {
      const renderer = session.current;
      const video = host.video();
      if (
        !renderer ||
        !video ||
        session.needsActivation ||
        document.hidden ||
        shouldHoldSignal(video) ||
        !canOverlay(video)
      )
        return null;
      renderer.previewParameters(video, values, previous);
      return () => renderer.show();
    }
    return {
      previewValues,
      refresh,
      schedule,
      refreshAndSchedule,
      cancelFrame,
      pause,
      showOriginal,
      signalControl,
      get driver() {
        return frames.driver;
      },
    };
  }
  export type FrameLoop = ReturnType<typeof createFrameLoop>;
}
