namespace RetroCrt {
  export type PlayerLayout = ReturnType<typeof createPlayerLayout>;
  export type PlayerView = ReturnType<typeof createPlayerView>;
  export function createPlayerMedia(
    store: StateWriter,
    layout: Pick<PlayerLayout, "queuePosition" | "findVideo" | "bindControls">,
    comparison: Pick<Comparison, "enabled" | "bypass">,
    session: Pick<RendererSession, "current" | "release" | "fail">,
    loop: Pick<FrameLoop, "refreshAndSchedule" | "refresh" | "cancelFrame" | "signalControl">,
    host: {
      status: ReportStatus;
      updateParameterControls(): void;
      stopSampling(reason: Message): void;
      stopInspection(): void;
      removeDisplay(): void;
      syncWatching(): void;
      pending(): boolean;
    },
  ) {
    const { status, updateParameterControls, stopInspection, syncWatching } = host;
    const { release, fail } = session;
    const { enabled, bypass } = comparison;
    const { queuePosition, findVideo, bindControls } = layout;
    const { refreshAndSchedule, refresh, cancelFrame, signalControl } = loop;

    let video: HTMLVideoElement | null = null;
    let videoSourceUrl = "";

    let reconcileFrame = 0;

    const mediaBinding = RetroCrt.createVideoBinding({
      queuePosition,
      refreshAndSchedule,
      cancelFrame,
      refresh,
      updateParameterControls,
      signalControl,
      sourceChanged(src) {
        release();
        store.patch({ blocked: false });
        videoSourceUrl = src;
        if (enabled()) status("waiting", RetroCrt.uiLabels.waitingSource);
      },
      mediaError(error) {
        if (enabled()) fail(error, "media-error");
      },
    });

    function bind(next: HTMLVideoElement | null): void {
      stopInspection();
      host.stopSampling(msg("sampleVideo"));
      release();
      mediaBinding.attach(next);
      video = next;
      if (!next) host.removeDisplay();
      videoSourceUrl = next?.currentSrc ?? "";
      store.patch({ blocked: false });
      if (!next) {
        return;
      }

      if (enabled()) status("waiting", RetroCrt.uiLabels.waitingFrame);
      refreshAndSchedule();
    }

    function reconcile(): void {
      reconcileFrame = 0;
      syncWatching();
      const next = findVideo();
      bindControls(next?.closest(".bpx-player-container") ?? null);
      queuePosition();
      if (video !== next) bind(next);
      else if (next) {
        const renderer = session.current;
        mediaBinding.observeStage(next);
        if (
          (enabled() || host.pending() || (store.state.televisionSettings.bezel && !bypass())) &&
          renderer?.canvas.parentElement !==
            (renderer?.bezelApplied ? mediaBinding.stage : next.parentElement)
        ) {
          refreshAndSchedule();
        }
      }
    }

    function queueReconcile(): void {
      if (!reconcileFrame) reconcileFrame = requestAnimationFrame(reconcile);
    }

    function fullDisplay() {
      return (
        !!document.fullscreenElement ||
        ["full", "web"].includes(video?.closest(".bpx-player-container")?.getAttribute("data-screen") ?? "")
      );
    }

    function detach() {
      cancelAnimationFrame(reconcileFrame);
      reconcileFrame = 0;
      bindControls(null);
      bind(null);
    }
    return {
      get video() {
        return video;
      },
      get source() {
        return videoSourceUrl;
      },
      setSource(src: string) {
        videoSourceUrl = src;
      },
      reconcile,
      queueReconcile,
      detach,
      fullDisplay,
    };
  }
}
