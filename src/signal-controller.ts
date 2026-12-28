namespace RetroCrt {
  type SignalSurface = Pick<Renderer, "showingSnow" | "drawSnow" | "contextLost" | "presenting" | "canvas">;
  interface SignalHost {
    readonly renderer: SignalSurface | null;
    readonly video: HTMLVideoElement | null;
    readonly recovering: boolean;
    readonly source: string;
    readonly player: Element | undefined;
    readonly sampling: boolean;
    requestOSD(): void;
    bypass(): boolean;
    refreshAndSchedule(): void;
    cancelFrame(): void;
    refresh(): void;
    fail(error: unknown, stage: string): void;
    isCurrentWatch(session: number): boolean;
    canOverlay(v: HTMLVideoElement): boolean;
  }
  export function createSignalController(store: StateReader, host: SignalHost) {
    const { bypass, refreshAndSchedule, cancelFrame, refresh, fail, isCurrentWatch, canOverlay } = host;
    // Input is observed, never captured. Bilibili can defer the actual seek
    // until mouseup, or issue several seeks in the middle of one gesture.
    let progressGesture: AbortController | null = null;
    let scrubbing = false;
    let scrubReleaseTimer = 0;
    let signalTimer = 0;
    const minimumSnowMs = 200;
    let snowUntil = 0;
    let buffering = false;
    function stopSignal(): void {
      clearTimeout(signalTimer);
      signalTimer = 0;
      snowUntil = 0;
      const owner = host.renderer;
      if (owner?.showingSnow) {
        owner.showingSnow = false;
        host.requestOSD();
      }
    }
    function resetSignal(): void {
      stopSignal();
      clearTimeout(scrubReleaseTimer);
      scrubReleaseTimer = 0;
      progressGesture?.abort();
      progressGesture = null;
      scrubbing = buffering = false;
    }
    function observeScrub(e: PointerEvent): void {
      if (
        !e.isPrimary ||
        e.button !== 0 ||
        !host.renderer ||
        !host.video ||
        host.sampling ||
        bypass() ||
        !(e.target instanceof Element) ||
        !host.player?.contains(e.target) ||
        !e.target.closest(".bpx-player-progress-area, .bpx-player-progress-wrap, .bpx-player-progress-thumb")
      )
        return;
      progressGesture?.abort();
      clearTimeout(scrubReleaseTimer);
      scrubReleaseTimer = 0;
      const gesture = (progressGesture = new AbortController());
      const opts = { capture: true, passive: true, signal: gesture.signal };
      const finish = (end?: PointerEvent) => {
        if (end && end.pointerId !== e.pointerId) return;
        gesture.abort();
        progressGesture = null;
        if (!scrubbing) return;
        // Let the native up/click handlers commit currentTime before resuming.
        scrubReleaseTimer = window.setTimeout(() => {
          scrubReleaseTimer = 0;
          scrubbing = false;
          refreshAndSchedule();
        }, 50);
      };
      window.addEventListener(
        "pointermove",
        (move) => {
          if (move.pointerId !== e.pointerId) return;
          if (!move.buttons) {
            finish();
            return;
          }
          if (!scrubbing && Math.abs(move.clientX - e.clientX) >= 3) {
            scrubbing = true;
            cancelFrame();
            refresh();
          }
        },
        opts,
      );
      window.addEventListener("pointerup", finish, opts);
      window.addEventListener("pointercancel", finish, opts);
      window.addEventListener("blur", () => finish(), opts);
    }

    function shouldHoldSignal(v: HTMLVideoElement): boolean {
      return (
        scrubbing ||
        v.seeking ||
        v.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
        (buffering && !v.paused && !v.ended && v.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) ||
        (snowUntil > 0 &&
          store.state.televisionSettings.snow &&
          !host.sampling &&
          performance.now() < snowUntil)
      );
    }
    function holdSignal(v: HTMLVideoElement, owner: SignalSurface): void {
      if (signalTimer || document.hidden || host.sampling || v.error || !owner.presenting) return;
      if (!store.state.televisionSettings.snow) {
        if (owner.showingSnow) {
          stopSignal();
          try {
            owner.drawSnow(0, store.state.televisionSettings);
          } catch (error) {
            if (!owner.contextLost) fail(error, "seek-hold");
          }
        }
        return;
      }
      const session = store.state.watchSession;
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      let tick = 0;
      const paint = () => {
        signalTimer = 0;
        if (
          host.renderer !== owner ||
          v !== host.video ||
          !isCurrentWatch(session) ||
          host.recovering ||
          owner.contextLost ||
          document.hidden ||
          store.state.blocked ||
          v.error ||
          !v.isConnected ||
          !owner.canvas.isConnected ||
          bypass() ||
          !owner.presenting
        ) {
          stopSignal();
          return;
        }
        if (!shouldHoldSignal(v) || host.source !== v.currentSrc || !canOverlay(v)) {
          refreshAndSchedule();
          return;
        }
        try {
          if (!still || !tick) {
            ++tick;
            owner.drawSnow(
              store.state.televisionSettings.snowStyle === "rolling" ? -tick : tick,
              store.state.televisionSettings,
            );
          }
          // Start once on the first drawn frame. Dragging and buffering count
          // toward this time, even if another seek arrives before recovery.
          if (!snowUntil) {
            snowUntil = performance.now() + minimumSnowMs;
            owner.showingSnow = true;
            host.requestOSD();
          }
        } catch (error) {
          stopSignal();
          if (!owner.contextLost) fail(error, "seek-static");
          return;
        }
        // Recheck at the deadline even for a paused seek or reduced motion.
        const interval = still ? 250 : 50;
        const remaining = Math.ceil(snowUntil - performance.now());
        signalTimer = window.setTimeout(paint, remaining > 0 ? Math.min(interval, remaining) : interval);
      };
      // A buffered key seek usually completes before the grace period. Keep
      // the last composite in place and avoid a one-frame burst of noise.
      signalTimer = window.setTimeout(paint, scrubbing || owner.showingSnow ? 0 : 120);
    }
    return {
      resetSignal,
      shouldHoldSignal,
      holdSignal,
      observeScrub,
      get busy() {
        return !!signalTimer || scrubbing;
      },
      cancelTimer() {
        clearTimeout(signalTimer);
        signalTimer = 0;
      },
      resume() {
        stopSignal();
        buffering = false;
      },
      waiting() {
        buffering = true;
      },
      seeking() {
        buffering = true;
        if (scrubReleaseTimer) {
          clearTimeout(scrubReleaseTimer);
          scrubReleaseTimer = 0;
          scrubbing = false;
        }
      },
    };
  }
}
