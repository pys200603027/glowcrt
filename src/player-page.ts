namespace RetroCrt {
  interface PageConnections {
    valid(): boolean;
    video(): HTMLVideoElement | null;
    outputConnected(): boolean;
    detach(): void;
    queueReconcile(): void;
    reconcile(): void;
    syncWatching(): void;
    refreshAndSchedule(): void;
    observeScrub(e: PointerEvent): void;
    requestOSD(): void;
    pause(): void;
    setPicker(open: boolean): void;
    enabled(): boolean;
    status: ReportStatus;
    onSuspend(): void;
    onRestore(): void;
  }
  export function createPlayerPage(
    watch: Pick<WatchContext, "suspend" | "suspended" | "resume">,
    view: Pick<PlayerView, "picker" | "portal" | "entry">,
    layout: Pick<PlayerLayout, "fit" | "queuePosition" | "cancel" | "controls">,
    host: PageConnections,
  ) {
    const { picker, portal, entry } = view;
    const { queuePosition } = layout;
    const {
      queueReconcile,
      reconcile,
      syncWatching,
      refreshAndSchedule,
      observeScrub,
      setPicker,
      enabled,
      status,
    } = host;

    let pageListeners: AbortController;

    const observerOptions = { childList: true, subtree: true };

    function relevant(node: Node): boolean {
      if (!(node instanceof Element)) return false;
      return node.matches(playerMutationSelector) || node.querySelector(playerMutationSelector) !== null;
    }

    const observer = new MutationObserver((records) => {
      const video = host.video();
      if (
        video &&
        (!video.isConnected ||
          (layout.controls && (!portal.isConnected || !entry.isConnected)) ||
          !host.outputConnected())
      ) {
        queueReconcile();
        return;
      }
      for (const record of records) {
        if ([...record.addedNodes, ...record.removedNodes].some(relevant)) {
          queueReconcile();
          return;
        }
      }
    });
    function onPlaying(event: Event): void {
      if (event.target instanceof HTMLVideoElement && event.target.matches(videoSelector)) queueReconcile();
    }

    // Page listeners and session transitions
    function resumePage(): void {
      watch.resume();
      pageListeners = new AbortController();
      const signal = pageListeners.signal;
      observer.observe(document.documentElement, observerOptions);
      // Extension reload may leave a paused canvas in an invalidated world.
      const lifetime = window.setInterval(() => {
        try {
          if (host.valid()) return;
        } catch {
          /* Extension was invalidated. */
        }
        suspendPage();
      }, 1500);
      signal.addEventListener("abort", () => clearInterval(lifetime), { once: true });
      document.addEventListener("playing", onPlaying, { signal, capture: true });
      const routeChanged = () => {
        syncWatching();
        queueReconcile();
      };
      (window as Window & { navigation?: EventTarget }).navigation?.addEventListener(
        "currententrychange",
        routeChanged,
        { signal },
      );
      window.addEventListener("popstate", routeChanged, { signal });
      document.addEventListener(
        "fullscreenchange",
        () => {
          queueReconcile();
          refreshAndSchedule();
        },
        { signal },
      );
      for (const type of ["transitionstart", "transitionend", "transitioncancel"]) {
        document.addEventListener(
          type,
          (event) => {
            const target = event.target;
            if (
              target instanceof Element &&
              (target === layout.controls?.bottom || layout.controls?.progress.includes(target))
            )
              queuePosition();
          },
          { signal },
        );
      }
      document.addEventListener("pointerdown", observeScrub, { capture: true, passive: true, signal });
      document.addEventListener(
        "pointerdown",
        (event) => {
          const target = event.target;
          if (
            target instanceof Node &&
            !picker.hidden &&
            !portal.contains(target) &&
            !entry.contains(target) &&
            !(
              target instanceof Element &&
              layout.controls?.player.contains(target) &&
              target.closest(screenControlsSelector)
            )
          )
            setPicker(false);
        },
        { capture: true, signal },
      );
      document.addEventListener(
        "visibilitychange",
        () => {
          host.requestOSD();
          if (document.hidden) {
            host.pause();
          } else {
            queueReconcile();
            refreshAndSchedule();
          }
        },
        { signal },
      );
      window.addEventListener(
        "resize",
        () => {
          layout.fit();
          queueReconcile();
          refreshAndSchedule();
        },
        { signal, capture: true },
      );
      window.addEventListener("scroll", queuePosition, { signal, capture: true, passive: true });
      window.addEventListener("popstate", queueReconcile, { signal });
      window.visualViewport?.addEventListener("resize", queuePosition, { signal });
      window.visualViewport?.addEventListener("scroll", queuePosition, { signal, passive: true });
      status(
        enabled() ? "waiting" : "off",
        enabled() ? RetroCrt.uiLabels.awaitingFrame : RetroCrt.uiLabels.chooseFilter,
      );
      reconcile();
    }
    function suspendPage() {
      if (watch.suspended) return;
      watch.suspend();
      pageListeners.abort();
      observer.disconnect();

      host.onSuspend();
      setPicker(false);
      layout.cancel();
      portal.remove();
      host.detach();
    }
    function start() {
      window.addEventListener("pagehide", suspendPage);
      window.addEventListener("pageshow", () => {
        if (!watch.suspended) return;
        resumePage();
        host.onRestore();
      });
      resumePage();
    }
    return { start };
  }
}
