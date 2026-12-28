namespace RetroCrt {
  interface SamplingHost {
    readonly video: HTMLVideoElement | null;
    readonly watch: string;
    readonly pending: boolean;
    enabled(): boolean;
    setEffect(id: string): Promise<void>;
    schedule(): void;
    snapshot: ConstructorParameters<typeof Benchmark>[0]["snapshot"];
    requestOSD(): void;
    queuePopupState(): void;
    applyParameters(values: Map<string, number>): void;
    playerReady(): boolean;
  }
  export function createSampleController(store: StateReader, host: SamplingHost) {
    const { enabled, setEffect, schedule, queuePopupState, applyParameters, playerReady } = host;
    let benchmarkWatch: string | null = null;
    let sampleMode: RetroCrt.SampleMode = "720/30";
    let sampleSegment = "5";
    let sampleStatus = msg("sampleIntro");
    let interrupted = false;
    function sampleMessage(message: Message, stopped = false): void {
      interrupted = stopped;
      sampleStatus = message;
      queuePopupState();
    }
    let stopInspection: (() => void) | null = null;
    const benchmark = new Benchmark(
      {
        getVideo: () => host.video,
        getEffect: () => (enabled() ? store.state.selectedPresetId : original),
        setEffect: (next) => (benchmarkWatch === host.watch ? setEffect(next) : Promise.resolve()),
        schedule,
        snapshot: host.snapshot,
      },
      sampleMessage,
    );

    function startBenchmark(kind: "comparison" | "stability" | "smoke"): void {
      stopInspection?.();
      const [height, fps] = sampleMode.split("/").map(Number);
      if (kind === "stability" && height !== 1080) {
        sampleMessage(msg("sample1080"));
        return;
      }
      if (kind === "smoke" && !enabled()) {
        sampleMessage(msg("sampleEnable"));
        return;
      }
      if (
        benchmarkWatch ||
        store.state.comparing ||
        !enabled() ||
        host.pending ||
        store.state.requestedPresetId !== store.state.selectedPresetId
      ) {
        sampleMessage(msg("sampleCompare"));
        return;
      }
      const watched = host.watch;
      const savedEffect = store.state.selectedPresetId;
      const savedParameters = new Map(store.state.parameterValues);
      benchmarkWatch = watched;
      host.requestOSD();
      queuePopupState();
      void benchmark
        .start(
          kind,
          height,
          fps,
          kind === "smoke"
            ? (host.video?.currentTime ?? 0)
            : sampleSegment.trim()
              ? Number(sampleSegment)
              : NaN,
        )
        .finally(() => {
          benchmarkWatch = null;
          host.requestOSD();
          queuePopupState();
          if (host.watch === watched && store.state.selectedPresetId === savedEffect)
            applyParameters(savedParameters);
        });
    }
    function inspectVideo(): void {
      if (benchmark.active) return;
      stopInspection?.();
      const target = host.video;
      if (
        !target ||
        target.paused ||
        document.hidden ||
        typeof target.requestVideoFrameCallback !== "function"
      ) {
        sampleMessage(msg("samplePlay"));
        return;
      }
      const initialSize = `${target.videoWidth}×${target.videoHeight}`;
      let initial: { now: number; presented: number } | null = null;
      let id = target.requestVideoFrameCallback(sample);
      const watchdog = window.setTimeout(() => {
        stopInspection?.();
        sampleMessage(msg("inspectTimeout"));
      }, 6000);
      stopInspection = () => {
        clearTimeout(watchdog);
        target.cancelVideoFrameCallback(id);
        stopInspection = null;
      };
      sampleMessage(msg("inspectMeasuring", initialSize));
      function sample(now: number, meta: VideoFrameCallbackMetadata): void {
        if (
          !target ||
          target !== host.video ||
          `${target.videoWidth}×${target.videoHeight}` !== initialSize ||
          document.hidden
        ) {
          stopInspection?.();
          sampleMessage(msg("inspectChanged"));
          return;
        }
        initial ??= { now, presented: meta.presentedFrames };
        const elapsed = now - initial.now;
        if (elapsed < 2000) {
          id = target.requestVideoFrameCallback(sample);
          return;
        }
        const fps = ((meta.presentedFrames - initial.presented) * 1000) / elapsed;
        stopInspection?.();
        sampleMessage(msg("inspectFps", initialSize, fps.toFixed(2)));
      }
    }
    function runSampleCommand(command: RetroCrt.SampleCommand, reply: RetroCrt.PopupReply) {
      if (
        RetroCrt.sampleModes.includes(command.mode) &&
        typeof command.segment === "string" &&
        (command.segment === "" || Number.isFinite(Number(command.segment)))
      ) {
        sampleMode = command.mode;
        sampleSegment = command.segment;
        if (command.operation === "stop") benchmark.stop(msg("sampleStopped"));
        else if (command.operation === "export") benchmark.export();
        else if (command.operation !== "configure") {
          if (!playerReady()) {
            reply("error", msg("playerNotReady"));
            return;
          }
          if (command.operation === "inspect") inspectVideo();
          else if (["smoke", "comparison", "stability"].includes(command.operation))
            startBenchmark(command.operation);
        }
        queuePopupState();
      }
    }
    return {
      benchmark,
      runSampleCommand,
      stopInspection: () => stopInspection?.(),
      get busy() {
        return !!benchmarkWatch;
      },
      snapshot: () => ({ mode: sampleMode, segment: sampleSegment, status: sampleStatus, interrupted }),
    };
  }
}
