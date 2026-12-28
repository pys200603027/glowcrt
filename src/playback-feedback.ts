namespace RetroCrt {
  interface PlayerStatus {
    code: RetroCrt.OutputStatus;
    detail: string | (() => string);
    tooltip?: string;
  }

  interface FeedbackHost {
    video(): HTMLVideoElement | null;
    output(): Pick<Renderer, "presenting" | "bezelFailed" | "bezelApplied"> | null;
    recovering(): boolean;
    pending(): boolean;
    queuePosition(): void;
    updateParameterControls(): void;
    display(code: OutputStatus, id: string, detail: string): void;
    queuePopupState(): void;
  }
  export function createPlaybackFeedback(
    store: StateWriter,
    watch: WatchReader,
    comparison: Pick<Comparison, "enabled" | "splitActive" | "bypass">,
    host: FeedbackHost,
  ) {
    const { enabled, splitActive, bypass } = comparison;
    const { queuePosition, updateParameterControls, queuePopupState } = host;

    let lastStatus: PlayerStatus = {
      code: "off",
      detail: "",
    };
    let statusOverride: (PlayerStatus & { reason?: "detached-draft" }) | null = null;

    function status(code: RetroCrt.OutputStatus, detail: string | (() => string), tooltip?: string): void {
      lastStatus = { code, detail, tooltip };
      if (store.state.comparing) queuePosition();
      const state: typeof lastStatus =
        statusOverride ??
        (store.state.comparing
          ? {
              code: splitActive() ? "on" : "original",
              detail: splitActive() ? RetroCrt.uiLabels.splitComparison : RetroCrt.uiLabels.comparison,
            }
          : lastStatus);
      store.patch({ presentedStatus: state.code });

      updateParameterControls();
      const displayedDetail = typeof state.detail === "function" ? state.detail() : copy(state.detail);
      host.display(state.code, store.state.selectedPresetId, displayedDetail);
      queuePopupState();
    }

    function bezelState(): RetroCrt.PopupPlayback["bezelState"] {
      const video = host.video(),
        renderer = host.output();
      if (!store.state.televisionSettings.bezel) return "off";
      if (bypass()) return "compare";
      if (renderer?.bezelFailed || store.state.blocked) return "failed";
      if (renderer?.bezelApplied) return "applied";
      if (
        !host.recovering() &&
        video &&
        video.readyState >= 2 &&
        store.state.televisionSettings.layout === "adaptive" &&
        !RetroCrt.tvLayout(video, store.state.televisionSettings)
      )
        return "omitted";
      return "waiting";
    }

    function playbackPresentation() {
      const video = host.video();
      const ready = !!(
        store.state.readyWatch === store.state.watchSession &&
        !watch.suspended &&
        video?.isConnected &&
        video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
      );
      const appliedId = ready && enabled() && host.output()?.presenting ? store.state.selectedPresetId : null;
      return RetroCrt.presentPlayback({
        ready,
        appliedId,
        code: store.state.presentedStatus,
        comparing: store.state.comparing,
        blocked: store.state.blocked,
        changing: host.pending() || store.state.requestedPresetId !== store.state.selectedPresetId,
        playbackEnabled: store.state.playbackEnabled,
      });
    }

    function playerReady(): boolean {
      const video = host.video();
      return (
        watch.ready &&
        store.state.readyWatch === store.state.watchSession &&
        watch.isCurrentWatch(store.state.watchSession) &&
        !!video?.isConnected &&
        !video.seeking &&
        !!video.videoWidth &&
        video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
      );
    }

    return {
      status,
      bezelState,
      playbackPresentation,
      playerReady,
      get overridden() {
        return statusOverride !== null;
      },
      get detached() {
        return statusOverride?.reason === "detached-draft";
      },
      override(value: typeof statusOverride) {
        statusOverride = value;
      },
      replay() {
        status(lastStatus.code, lastStatus.detail, lastStatus.tooltip);
      },
    };
  }
  export type PlaybackFeedback = ReturnType<typeof createPlaybackFeedback>;
}
