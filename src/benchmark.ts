namespace RetroCrt {
  interface Endpoint {
    wall: number;
    media: number;
    presented: number;
    total: number;
    dropped: number;
    audioBytes: number | null;
  }

  class WindowSamples {
    callbacks = 0;
    waits = 0;
    cpu: number[] = [];
    upload: number[] = [];
    submit: number[] = [];
    gpu: number[] = [];
    passSamples: number[][] = [];
    gpuDisjoint = false;

    constructor(readonly first: Endpoint) {}

    add(timing: FrameTiming | undefined, gpu: number[], disjoint: boolean, perPass: number[][]): void {
      this.callbacks++;
      if (timing) {
        this.cpu.push(timing.total);
        if (timing.upload !== null) this.upload.push(timing.upload);
        if (timing.submit !== null) this.submit.push(timing.submit);
      }
      this.gpu.push(...gpu);
      for (const frame of perPass) frame.forEach((ms, i) => (this.passSamples[i] ??= []).push(ms));
      this.gpuDisjoint ||= disjoint;
    }

    result(end: Endpoint, on: boolean) {
      const wallMs = end.wall - this.first.wall;
      const mediaSeconds = end.media - this.first.media;
      const submitted = end.presented - this.first.presented;
      const total = end.total - this.first.total;
      const dropped = end.dropped - this.first.dropped;
      const cpu = summarize(this.cpu);
      const gpu = this.gpuDisjoint ? null : summarize(this.gpu);
      return {
        wallMs,
        mediaStart: this.first.media,
        mediaEnd: end.media,
        submitted,
        measuredCallbacks: this.callbacks,
        drawnFrames: this.cpu.length,
        videoFps: wallMs > 0 ? (submitted * 1000) / wallMs : null,
        shaderFps: on && wallMs > 0 ? (this.cpu.length * 1000) / wallMs : null,
        estimatedInputFps: mediaSeconds > 0 ? total / mediaSeconds : null,
        browserTotal: total,
        browserDropped: dropped,
        dropPercent: total > 0 ? (dropped * 100) / total : null,
        callbackMissed: Math.max(0, submitted - this.callbacks),
        waitingEvents: this.waits,
        audioDecodedBytes:
          end.audioBytes !== null && this.first.audioBytes !== null
            ? end.audioBytes - this.first.audioBytes
            : null,
        cpuUploadDrawMs: cpu,
        cpuUploadMs: summarize(this.upload),
        cpuDrawSubmitMs: summarize(this.submit),
        cpuTimingValid: on && cpu !== null && this.cpu.length === this.callbacks,
        gpuDrawMs: gpu,
        gpuPerPassMs: this.gpuDisjoint ? null : this.passSamples.map(summarize),
        gpuDisjoint: this.gpuDisjoint,
        gpuSampleCoverage: this.cpu.length ? this.gpu.length / this.cpu.length : null,
        gpuTimingValid: on && gpu !== null && this.gpu.length >= this.cpu.length * 0.95,
      };
    }
  }

  interface ResourceSnapshot {
    renderersCreated: number;
    renderersDisposed: number;
    textureStorageAllocations: number;
    contextLosses: number;
    canvasCount: number;
    canvasSize: number[] | null;
    canvasCssSize: number[] | null;
    gpuRenderer: string | null;
    gpuTimerSupported: boolean | null;
    pendingGpuQueries: number;
    estimatedSurfacesBytes: number | null;
    framebufferTextures: { name: string; width: number; height: number; format: string }[];
    externalTextures: ReturnType<Renderer["diagnostics"]>["externalTextures"];
    passes: string[];
    loadMs: number;
    compileMs: number | null;
    compiledPrograms: number;
    switchToFirstFrameMs: number | null;
    jsHeapUsedBytes: number | null;
    devicePixelRatio: number;
    playbackMode: string;
  }

  interface BenchmarkHost {
    getVideo(): HTMLVideoElement | null;
    getEffect(): Effect;
    setEffect(effect: Effect): Promise<void>;
    schedule(): void;
    snapshot(): ResourceSnapshot;
  }

  interface Phase {
    id: number;
    on: boolean;
    started: number;
    duration: number;
    source: string;
    finish(): void;
    last: Endpoint | null;
    all: WindowSamples | null;
    window: WindowSamples | null;
    record: PhaseRecord;
  }

  interface PhaseRecord {
    filter: "OFF" | "ON";
    effect: Effect;
    status: "running" | "complete" | "interrupted";
    qualityLabel: string | null;
    videoWidth: number;
    videoHeight: number;
    aggregate: ReturnType<WindowSamples["result"]> | null;
    windows: {
      elapsedSeconds: number;
      metrics: ReturnType<WindowSamples["result"]>;
      resources: ResourceSnapshot;
    }[];
    startResources: ResourceSnapshot | null;
    endResources: ResourceSnapshot | null;
  }

  interface RunRecord {
    status: "running" | "complete" | "interrupted";
    reason: string | null;
    mode: "comparison" | "stability" | "smoke";
    requested: { width: number; height: number; fps: number; segmentStart: number; secondsPerPhase: number };
    startedAt: string;
    video: { id: string; part: string; title: string };
    phases: PhaseRecord[];
    comparable: boolean | null;
  }

  function qualityLabel(video: HTMLVideoElement): string | null {
    return (
      video
        .closest(".bpx-player-container")
        ?.querySelector(".bpx-player-ctrl-quality-result-name")
        ?.textContent?.trim()
        .slice(0, 50) || null
    );
  }

  function waitForSeek(video: HTMLVideoElement, time: number, signal: AbortSignal): Promise<void> {
    if (!video.seeking && Math.abs(video.currentTime - time) < 0.025) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const events = new AbortController();
      const timer = window.setTimeout(() => finish(new AppError("seekTimeout")), 12000);
      function finish(error?: unknown): void {
        clearTimeout(timer);
        events.abort();
        if (error === undefined) resolve();
        else reject(error);
      }
      signal.addEventListener("abort", () => finish(signal.reason), { signal: events.signal, once: true });
      video.addEventListener("seeked", () => finish(), { signal: events.signal, once: true });
      try {
        video.currentTime = time;
      } catch (error) {
        finish(error);
      }
    });
  }

  function playForSample(video: HTMLVideoElement, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const events = new AbortController();
      const timer = window.setTimeout(() => finish(new AppError("playTimeout")), 12000);
      function finish(error?: unknown): void {
        clearTimeout(timer);
        events.abort();
        if (error === undefined) resolve();
        else reject(error);
      }
      signal.addEventListener("abort", () => finish(signal.reason), { signal: events.signal, once: true });
      video.play().then(() => finish(), finish);
    });
  }

  export class Benchmark {
    private abort: AbortController | null = null;
    private phase: Phase | null = null;
    private nextId = 0;
    private readonly records: RunRecord[] = [];
    private browserVersion: string | null = null;

    constructor(
      private readonly host: BenchmarkHost,
      private readonly notice: (message: Message, interrupted?: boolean) => void,
    ) {}

    get active(): boolean {
      return this.abort !== null;
    }

    get phaseId(): number | null {
      return this.phase?.on && this.phase.all ? this.phase.id : null;
    }

    get needsFrame(): boolean {
      return this.phase !== null;
    }

    stop(reason: Message): void {
      this.abort?.abort(new AppError(reason.code, ...reason.values));
    }

    frame(
      video: HTMLVideoElement,
      wall: number,
      meta: VideoFrameCallbackMetadata,
      timing?: FrameTiming,
      gpu: number[] = [],
      disjoint = false,
      perPass: number[][] = [],
    ): void {
      const phase = this.phase;
      if (!phase || this.abort?.signal.aborted) return;
      const record = phase.record;
      if (
        video.videoWidth !== record.videoWidth ||
        video.videoHeight !== record.videoHeight ||
        video.currentSrc !== phase.source ||
        qualityLabel(video) !== record.qualityLabel
      ) {
        this.stop(msg("sampleQuality"));
        return;
      }
      const quality = video.getVideoPlaybackQuality();
      const audio = (video as HTMLVideoElement & { webkitAudioDecodedByteCount?: number })
        .webkitAudioDecodedByteCount;
      const end = {
        wall,
        media: meta.mediaTime,
        presented: meta.presentedFrames,
        total: quality.totalVideoFrames,
        dropped: quality.droppedVideoFrames,
        audioBytes: typeof audio === "number" ? audio : null,
      };
      if (
        phase.last &&
        (end.total < phase.last.total ||
          end.dropped < phase.last.dropped ||
          end.presented < phase.last.presented ||
          end.media < phase.last.media)
      ) {
        this.stop(msg("sampleReset"));
        return;
      }
      phase.last = end;
      if (!phase.all || !phase.window) {
        phase.all = new WindowSamples(end);
        phase.window = new WindowSamples(end);
        record.startResources = this.host.snapshot();
        return;
      }
      phase.all.add(timing, gpu, disjoint, perPass);
      phase.window.add(timing, gpu, disjoint, perPass);
      const elapsed = end.wall - phase.all.first.wall;
      if (end.wall - phase.window.first.wall >= 5000 || elapsed >= phase.duration) {
        this.flush(phase);
        this.notice(
          msg(
            "sampleProgress",
            effectNames[record.effect],
            Math.min(Math.floor(elapsed / 1000), phase.duration / 1000),
            phase.duration / 1000,
          ),
        );
      }
      if (elapsed >= phase.duration) phase.finish();
    }

    async start(mode: RunRecord["mode"], height: number, fps: number, segmentStart: number): Promise<void> {
      if (this.active) return;
      const video = this.host.getVideo();
      const width = height === 720 ? 1280 : 1920;
      const seconds = mode === "smoke" ? 12 : mode === "comparison" ? 60 : 900;
      const id =
        location.pathname.match(/^\/video\/(BV[a-zA-Z0-9]+|av\d+)(?:\/|$)/)?.[1] ??
        location.pathname.match(/^\/bangumi\/play\/((?:ep|ss)\d+)(?:\/|$)/)?.[1];
      if (!id || !video || document.hidden || typeof video.requestVideoFrameCallback !== "function") {
        this.notice(msg("sampleForeground"));
        return;
      }
      if (video.videoWidth !== width || video.videoHeight !== height || video.playbackRate !== 1) {
        this.notice(
          msg("sampleTarget", video.videoWidth, video.videoHeight, video.playbackRate, width, height),
        );
        return;
      }
      if (!Number.isFinite(segmentStart) || segmentStart < 0 || video.duration < segmentStart + seconds + 1) {
        this.notice(msg("sampleDuration", seconds + 1));
        return;
      }

      const restoreEffect = this.host.getEffect();
      const restorePaused = video.paused;
      const controller = new AbortController();
      this.abort = controller;
      const signal = controller.signal;
      const part = new URLSearchParams(location.search).get("p") ?? "1";
      const record: RunRecord = {
        status: "running",
        reason: null,
        mode,
        comparable: null,
        requested: { width, height, fps, segmentStart, secondsPerPhase: seconds },
        startedAt: new Date().toISOString(),
        video: { id, part: /^\d{1,5}$/.test(part) ? part : "1", title: document.title.slice(0, 250) },
        phases: [],
      };
      this.records.push(record);
      document.addEventListener(
        "visibilitychange",
        () => {
          if (document.hidden) this.stop(msg("sampleHidden"));
        },
        { signal },
      );
      const ua = (
        navigator as Navigator & {
          userAgentData?: {
            getHighEntropyValues(
              keys: string[],
            ): Promise<{ fullVersionList?: { brand: string; version: string }[] }>;
          };
        }
      ).userAgentData;
      void ua
        ?.getHighEntropyValues(["fullVersionList"])
        .then((value) => {
          this.browserVersion =
            value.fullVersionList?.find((item) => item.brand === "Google Chrome")?.version ?? null;
        })
        .catch(() => {});

      try {
        const states: Effect[] =
          mode === "comparison"
            ? [original, scanlines, defaultPreset]
            : [restoreEffect === "original" ? "scanlines" : restoreEffect];
        for (const selected of states) {
          this.notice(msg("sampleSeeking", effectNames[selected]));
          video.pause();
          await this.host.setEffect(selected);
          await waitForSeek(video, segmentStart, signal);
          signal.throwIfAborted();
          if (this.host.getVideo() !== video || video.videoWidth !== width || video.videoHeight !== height) {
            throw new AppError("sourceChanged");
          }
          await playForSample(video, signal);
          signal.throwIfAborted();
          await this.measure(video, selected, seconds, signal);
        }
        const phases = record.phases;
        const first = phases[0];
        record.comparable = phases.every((phase) => {
          const sample = phase.aggregate;
          return (
            sample &&
            phase.qualityLabel === first.qualityLabel &&
            first.aggregate &&
            Math.abs(sample.mediaStart - first.aggregate.mediaStart) < 0.5 &&
            Math.abs(sample.mediaStart - segmentStart) <= 0.5 &&
            Math.abs(sample.mediaEnd - first.aggregate.mediaEnd) < 0.75 &&
            Math.abs(sample.mediaEnd - sample.mediaStart - seconds) < 0.75 &&
            ((phase.filter === "ON" && mode === "comparison") ||
              (sample.estimatedInputFps !== null && Math.abs(sample.estimatedInputFps - fps) <= 1.5))
          );
        });
        record.status = "complete";
        this.notice(record.comparable ? msg("sampleDone") : msg("sampleVariance"));
      } catch (error) {
        record.status = "interrupted";
        record.reason = error instanceof Error ? error.message : String(error);
        this.notice(diagnosticOf(error), true);
      } finally {
        controller.abort();
        this.abort = null;
        if (this.host.getVideo() === video && video.isConnected) {
          if (restorePaused) video.pause();
          await this.host.setEffect(restoreEffect).catch(() => {});
        }
      }
    }

    export(): void {
      if (this.active || this.records.length === 0) {
        this.notice(this.active ? msg("sampleFinish") : msg("sampleRequired"));
        return;
      }
      const payload = {
        schema: "retrocrt-p1-5/1",
        extensionVersion: extensionApi.runtime.getManifest().version,
        collection: "browser-extension",
        exportedAt: new Date().toISOString(),
        chromeVersion: this.browserVersion,
        platform: navigator.platform,
        records: this.records,
      };
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "P1-5-performance.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    }

    private flush(phase: Phase): void {
      const { all, last, window, on, record } = phase;
      if (!window || !last || !all || last.wall <= window.first.wall) return;
      record.windows.push({
        elapsedSeconds: (last.wall - all.first.wall) / 1000,
        metrics: window.result(last, on),
        resources: this.host.snapshot(),
      });
      phase.window = new WindowSamples(last);
    }

    private measure(
      video: HTMLVideoElement,
      effect: Effect,
      seconds: number,
      signal: AbortSignal,
    ): Promise<void> {
      const on = effect !== "original";
      const firstRecord: PhaseRecord = {
        filter: on ? "ON" : "OFF",
        effect,
        status: "running",
        qualityLabel: qualityLabel(video),
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
        aggregate: null,
        windows: [],
        startResources: null,
        endResources: null,
      };
      this.records.at(-1)!.phases.push(firstRecord);
      return new Promise((resolve, reject) => {
        const events = new AbortController();
        const phase: Phase = {
          id: ++this.nextId,
          on,
          started: performance.now(),
          duration: seconds * 1000,
          source: video.currentSrc,
          finish: () => finish(),
          last: null,
          all: null,
          window: null,
          record: firstRecord,
        };
        this.phase = phase;
        const timer = window.setInterval(() => {
          if (performance.now() - (phase.last?.wall ?? phase.started) > 6000) this.stop(msg("sampleTimeout"));
        }, 500);
        const finish = (error?: unknown) => {
          clearInterval(timer);
          events.abort();
          this.flush(phase);
          firstRecord.endResources = this.host.snapshot();
          if (phase.all && phase.last) firstRecord.aggregate = phase.all.result(phase.last, on);
          firstRecord.status = error === undefined ? "complete" : "interrupted";
          this.phase = null;
          if (error === undefined) resolve();
          else reject(error);
        };
        signal.addEventListener("abort", () => finish(signal.reason), { signal: events.signal, once: true });
        for (const event of ["pause", "seeking", "ended", "ratechange", "emptied", "error"]) {
          video.addEventListener(event, () => this.stop(msg("sampleEvent", event)), {
            signal: events.signal,
          });
        }
        video.addEventListener(
          "waiting",
          () => {
            if (phase.all) phase.all.waits++;
            if (phase.window) phase.window.waits++;
          },
          { signal: events.signal },
        );
        this.host.schedule();
      });
    }
  }
}
