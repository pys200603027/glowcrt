namespace RetroCrt {
  // All subscriptions to one media element share its lifetime.
  interface VideoHost {
    queuePosition(): void;
    refreshAndSchedule(): void;
    cancelFrame(): void;
    refresh(): void;
    updateParameterControls(): void;
    sourceChanged(src: string): void;
    mediaError(error: Error): void;
    signalControl: Pick<ReturnType<typeof createSignalController>, "seeking" | "waiting" | "resetSignal">;
  }
  export function createVideoBinding(host: VideoHost) {
    const {
      queuePosition,
      refreshAndSchedule,
      cancelFrame,
      refresh,
      updateParameterControls,
      signalControl,
    } = host;
    let listeners: AbortController | null = null;
    const resize = new ResizeObserver(refreshAndSchedule);
    let observedStage: HTMLElement | null = null;
    function observeStage(target: HTMLVideoElement | null): void {
      const stage = target ? RetroCrt.televisionStage(target) : null;
      if (stage === observedStage) return;
      if (observedStage) resize.unobserve(observedStage);
      if (stage) resize.observe(stage);
      observedStage = stage;
    }
    function attach(next: HTMLVideoElement | null) {
      listeners?.abort();
      resize.disconnect();
      observedStage = null;
      observeStage(next);
      if (!next) return;
      listeners = new AbortController();
      const options = { signal: listeners.signal };
      for (const event of ["play", "pause", "ended"]) next.addEventListener(event, queuePosition, options);
      for (const event of [
        "loadeddata",
        "canplay",
        "playing",
        "seeked",
        "resize",
        "enterpictureinpicture",
        "leavepictureinpicture",
      ]) {
        next.addEventListener(event, refreshAndSchedule, options);
      }
      for (const event of ["pause", "ended", "seeking"]) {
        next.addEventListener(
          event,
          () => {
            if (event === "seeking") {
              signalControl.seeking();
            }
            cancelFrame();
            refresh();
          },
          options,
        );
      }
      for (const event of ["loadstart", "emptied"]) {
        next.addEventListener(
          event,
          () => {
            host.sourceChanged(next.currentSrc);
          },
          options,
        );
      }
      next.addEventListener("resize", updateParameterControls, options);
      next.addEventListener("loadeddata", updateParameterControls, options);
      next.addEventListener(
        "waiting",
        () => {
          signalControl.waiting();
          cancelFrame();
          refreshAndSchedule();
        },
        options,
      );
      next.addEventListener(
        "error",
        () => {
          signalControl.resetSignal();
          host.mediaError(new Error(`HTMLMediaElement error ${next.error?.code ?? "unknown"}`));
        },
        options,
      );
      resize.observe(next);
    }
    return {
      attach,
      observeStage,
      get stage() {
        return observedStage;
      },
    };
  }
}
