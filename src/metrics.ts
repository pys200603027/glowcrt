namespace RetroCrt {
  // eslint-disable-next-line prefer-const -- Toggled from the isolated DevTools context for this tab only.
  export let debugLogging = false;
  export const logPrefix = "[GlowCRT]";

  export function summarize(values: number[]) {
    if (values.length === 0) return null;
    const ordered = values.slice().sort((a, b) => a - b);
    return {
      n: values.length,
      avg: Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(3)),
      p95: Number(ordered[Math.ceil(ordered.length * 0.95) - 1].toFixed(3)),
    };
  }

  export class Metrics {
    private start = 0;
    private presentedStart = 0;
    private presentedLast = 0;
    private totalStart = 0;
    private droppedStart = 0;
    private callbacks = 0;
    private cpu: number[] = [];
    private gpu: number[] = [];
    private gpuDisjoint = false;

    reset(): void {
      this.start = 0;
      this.cpu = [];
      this.gpu = [];
      this.gpuDisjoint = false;
      this.callbacks = 0;
    }

    sample(
      video: HTMLVideoElement,
      now: number,
      presented: number | undefined,
      cpuMs: number | null,
      gpuResult: ReturnType<Renderer["collectGpuTimes"]>,
    ): void {
      const quality = video.getVideoPlaybackQuality();
      const frames = presented ?? quality.totalVideoFrames - quality.droppedVideoFrames;
      if (
        !this.start ||
        frames < this.presentedLast ||
        quality.totalVideoFrames < this.totalStart ||
        quality.droppedVideoFrames < this.droppedStart
      ) {
        this.reset();
        this.start = now;
        this.presentedStart = frames;
        this.presentedLast = frames;
        this.totalStart = quality.totalVideoFrames;
        this.droppedStart = quality.droppedVideoFrames;
        return;
      }

      this.presentedLast = frames;
      this.callbacks++;
      if (cpuMs !== null) this.cpu.push(cpuMs);
      this.gpu.push(...gpuResult.times);
      this.gpuDisjoint ||= gpuResult.disjoint;
      const wallMs = now - this.start;
      if (wallMs < 2000) return;

      const presentedDelta = frames - this.presentedStart;
      console.info(
        logPrefix,
        "metrics",
        JSON.stringify({
          driver: presented === undefined ? "rAF" : "rVFC",
          size: `${video.videoWidth}x${video.videoHeight}`,
          wallMs: Math.round(wallMs),
          videoFps: Number(((1000 * presentedDelta) / wallMs).toFixed(2)),
          shaderFps: Number(((1000 * this.cpu.length) / wallMs).toFixed(2)),
          drawnFrames: this.cpu.length,
          callbackMissed: presented === undefined ? null : Math.max(0, presentedDelta - this.callbacks),
          browserTotal: quality.totalVideoFrames - this.totalStart,
          browserDropped: quality.droppedVideoFrames - this.droppedStart,
          cpuUploadDrawMs: summarize(this.cpu),
          gpuDrawMs: this.gpuDisjoint ? null : summarize(this.gpu),
          gpuDisjoint: this.gpuDisjoint,
        }),
      );
      this.reset();
    }
  }
}
