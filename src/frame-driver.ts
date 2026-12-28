namespace RetroCrt {
  interface FrameHost {
    current(): HTMLVideoElement | null;
    submitted(target: HTMLVideoElement, now: number, data: VideoFrameCallbackMetadata): void;
    draw(now: number): void;
    schedule(): void;
  }
  export function createFrameDriver(host: FrameHost) {
    let frame = 0;
    let driverEpoch = 0;
    let driver: "rVFC" | "rAF" | null = null;
    let lastFallbackFrame = -1;
    let lastFallbackTime = -1;
    function cancelFrame(): void {
      driverEpoch++;
      if (driver === "rVFC") host.current()?.cancelVideoFrameCallback(frame);
      if (driver === "rAF") cancelAnimationFrame(frame);
      driver = null;
      lastFallbackFrame = -1;
      lastFallbackTime = -1;
    }
    function request(target: HTMLVideoElement) {
      if (driver) return;
      // Late callbacks must never clear a replacement driver, even on the same video.
      const epoch = ++driverEpoch;
      if (typeof target.requestVideoFrameCallback === "function") {
        driver = "rVFC";
        frame = target.requestVideoFrameCallback((now, data) => {
          if (epoch !== driverEpoch || target !== host.current()) return;
          driver = null;
          host.submitted(target, now, data);
          host.schedule();
        });
      } else {
        driver = "rAF";
        frame = requestAnimationFrame((now) => {
          if (epoch !== driverEpoch || target !== host.current()) return;
          driver = null;
          const { totalVideoFrames, droppedVideoFrames } = target.getVideoPlaybackQuality();
          const displayed = totalVideoFrames - droppedVideoFrames;
          if (displayed !== lastFallbackFrame || (!displayed && target.currentTime !== lastFallbackTime)) {
            lastFallbackFrame = displayed;
            lastFallbackTime = target.currentTime;
            host.draw(now);
          }
          host.schedule();
        });
      }
    }
    return {
      request,
      cancelFrame,
      get driver() {
        return driver;
      },
    };
  }
}
