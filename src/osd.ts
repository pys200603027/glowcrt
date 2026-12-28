namespace RetroCrt {
  export type DisplaySurface = Pick<Renderer, "opening" | "presenting" | "showingSnow" | "bezelApplied">;
  export function screenRect(v: HTMLVideoElement, renderer: DisplaySurface | null): DOMRect | undefined {
    const box = renderer?.opening() ?? v.getBoundingClientRect();
    if (!box.width || !box.height || !v.videoWidth || !v.videoHeight) return;
    if (!renderer || !renderer.presenting) {
      const style = getComputedStyle(v);
      if (style.objectFit === "contain" || style.objectFit === "scale-down") {
        const fit = Math.min(
          box.width / v.videoWidth,
          box.height / v.videoHeight,
          style.objectFit === "contain" ? Infinity : 1,
        );
        const w = fit * v.videoWidth,
          h = fit * v.videoHeight;
        const [x, y] = style.objectPosition.split(" ");
        const pos = (size: number, token: string) =>
          token?.endsWith("%") ? (size * parseFloat(token)) / 100 : parseFloat(token) || 0;
        box.x += pos(box.width - w, x);
        box.y += pos(box.height - h, y);
        box.width = w;
        box.height = h;
      }
    }
    return box;
  }

  type OSDContext = {
    video: HTMLVideoElement | null;
    renderer: DisplaySurface | null;
    settings: TelevisionSettings;
    watch: string;
    quiet: boolean;
    busy: boolean;
  };
  const two = (n: number) => String(n).padStart(2, "0");
  function counter(v: HTMLVideoElement) {
    const s = Math.max(0, Math.floor(v.currentTime));
    return two(Math.floor(s / 3600)) + ":" + two(Math.floor(s / 60) % 60) + ":" + two(s % 60);
  }

  // A display-only sibling of the canvas. No video writes, frame callback,
  // audio, screen readback or document keyboard accelerators.
  export class TVDisplay {
    private root?: HTMLDivElement;
    private boundVideo: HTMLVideoElement | null = null;
    private listeners?: AbortController;
    private previousSettings?: TelevisionSettings;
    private watchKey = "";
    private wasFullscreen = false;
    private lastHourKey = "";
    private message = "";
    private hasStarted = false;

    // Channel and station-logo timing
    private preview = false;
    private tune = false;
    private fly = false;
    private flightEnd = 0;
    private watchedMs = 0;
    private idleAfter = 0;
    private timeEnd = 0;
    private channelEnd = 0;
    private staticEnd = 0;

    // Short transport and volume notices
    private noticeEnd = 0;
    private notice = "";
    private noticeClass = "";
    private noticeAfter = 0;
    private deferred = false;
    private seekPriority = 0;

    // Scheduled repaint and render caches
    private animationFrameId = 0;
    private wakeTimerId = 0;
    private markKey = "";
    private previousTime = 0;
    private seekFrom: number | null = null;
    private channelNumber = 1;
    private renderedTime = "";
    private reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

    constructor(private context: () => OSDContext) {}

    previewChange() {
      this.preview = true;
      this.request();
    }

    request = () => {
      if (this.animationFrameId) return;
      const s = this.context().settings;
      if (!this.root && !s.osdStation && !s.osdClock && !s.osdChannel && !s.osdTransport) return;
      this.animationFrameId = requestAnimationFrame(this.paint);
    };

    // A quality switch may briefly remove the video entirely. Keep the
    // episode identity across that gap, not the detached DOM or timers.
    dispose(keepWatch = false) {
      this.listeners?.abort();
      this.listeners = undefined;
      clearTimeout(this.wakeTimerId);
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = 0;
      this.root?.remove();
      this.root = undefined;
      this.boundVideo = null;
      if (!keepWatch) {
        this.watchKey = "";
        this.previousSettings = undefined;
        this.tune = this.fly = false;
      }
      this.wasFullscreen = this.hasStarted = this.preview = false;
      this.message = this.markKey = this.lastHourKey = this.renderedTime = "";
      this.clearTransient();
    }

    private makeRoot() {
      const host = document.createElement("div");
      host.className = "retrocrt-osd";
      host.inert = true;
      host.setAttribute("aria-hidden", "true");
      host.hidden = true;
      const shadow = host.attachShadow({ mode: "open" });
      const css = new CSSStyleSheet();
      css.replaceSync(osdStyles);
      shadow.adoptedStyleSheets = [css];
      shadow.innerHTML = `<div id="screen"><div id="motion"><div id="mark"></div></div>
        <div id="clock"></div><div id="signal"></div>
        <canvas id="static" hidden width="300" height="180"></canvas></div><div id="case" hidden></div>`;
      return host;
    }

    private clearTransient() {
      this.flightEnd = this.timeEnd = this.channelEnd = this.staticEnd = this.noticeEnd = 0;
      this.seekFrom = null;
      this.deferred = false;
      this.seekPriority = 0;
    }

    private bind(v: HTMLVideoElement) {
      this.listeners?.abort();
      this.listeners = new AbortController();
      const opts = { signal: this.listeners.signal };
      this.boundVideo = v;
      this.previousTime = v.currentTime;
      this.seekFrom = null;
      this.hasStarted = !v.paused && v.readyState >= 2;
      let pausedByEvent = false;
      const show = (text: string, kind = "transport", delay = 0, seek = false) => {
        const s = this.context();
        if (!s.settings.osdTransport || s.quiet || document.hidden || v.error || v.ended) return;
        if (!seek && kind === "transport" && performance.now() < this.seekPriority) return;
        this.deferred = !!s.renderer?.showingSnow || v.seeking || v.readyState < 2;
        if (seek) this.seekPriority = performance.now() + 550;
        this.notice = text;
        this.noticeClass = kind;
        this.noticeAfter = performance.now() + delay;
        this.noticeEnd = this.noticeAfter + 1450;
        this.request();
      };
      const command = (name: string) => readout(name) + readout(counter(v));
      v.addEventListener(
        "play",
        () => {
          if (pausedByEvent && !v.seeking) show(command("PLAY"));
          pausedByEvent = false;
        },
        opts,
      );
      v.addEventListener(
        "playing",
        () => {
          this.hasStarted = true;
          this.request();
        },
        opts,
      );
      v.addEventListener(
        "pause",
        () => {
          if (!this.hasStarted || v.seeking || v.ended || v.readyState < 2) return;
          pausedByEvent = true;
          show(command("PAUSE"), "transport", 100);
        },
        opts,
      );
      // Accumulate foreground playback, never absolute currentTime. A seek,
      // a resumed episode or time spent buffering must not consume the intro.
      let sample = performance.now();
      const interaction = () => {
        if (this.fly) this.idleAfter = performance.now() + 1800;
      };
      const player = v.closest(".bpx-player-container");
      for (const type of ["pointerdown", "pointermove", "wheel", "keydown"])
        player?.addEventListener(type, interaction, { ...opts, capture: true, passive: true });
      v.addEventListener(
        "timeupdate",
        () => {
          const now = performance.now();
          if (
            this.fly &&
            !v.paused &&
            !v.seeking &&
            this.seekFrom === null &&
            !document.hidden &&
            !document.pictureInPictureElement &&
            !this.context().quiet
          ) {
            const played = ((v.currentTime - this.previousTime) * 1000) / Math.max(0.1, v.playbackRate);
            this.watchedMs += Math.max(0, Math.min(played, now - sample, 600));
            if (this.watchedMs >= 8000 && now >= this.idleAfter && !this.context().busy) this.request();
          }
          sample = now;
          if (!v.seeking && this.seekFrom === null) this.previousTime = v.currentTime;
        },
        opts,
      );
      v.addEventListener(
        "seeking",
        () => {
          this.seekFrom ??= this.previousTime;
          this.noticeEnd = this.flightEnd = 0;
          this.deferred = false;
          this.request();
        },
        opts,
      );
      v.addEventListener(
        "seeked",
        () => {
          const delta = v.currentTime - (this.seekFrom ?? this.previousTime);
          this.previousTime = v.currentTime;
          this.seekFrom = null;
          if (Math.abs(delta) > 0.45) show(command(delta > 0 ? "FF" : "REW"), "transport", 70, true);
          this.request();
        },
        opts,
      );
      v.addEventListener(
        "volumechange",
        () => {
          if (!this.context().settings.osdTransport) return;
          const percent = Math.round(v.volume * 100);
          if (v.muted || !percent) {
            show(readout("MUTE"), "sound");
            return;
          }
          const cells = Array.from({ length: 16 }, (_, i) =>
            i < Math.ceil(v.volume * 16) ? "<i></i>" : '<i class="empty"></i>',
          );
          show(readout("VOL " + two(percent)) + "<div>" + cells.join("") + "</div>", "sound");
        },
        opts,
      );
      for (const type of ["loadstart", "emptied", "ended", "error"])
        v.addEventListener(
          type,
          () => {
            this.noticeEnd = 0;
            this.deferred = false;
            this.hasStarted = pausedByEvent = false;
            this.seekFrom = null;
            this.request();
          },
          opts,
        );
      for (const type of [
        "loadeddata",
        "resize",
        "canplay",
        "enterpictureinpicture",
        "leavepictureinpicture",
      ])
        v.addEventListener(type, this.request, opts);
      this.reducedMotion.addEventListener("change", this.request, opts);
    }

    // The renderer already knows the final opening. Native video needs the
    // fitted content rect, not the black bars inside its element.
    private layout(stage: HTMLElement, v: HTMLVideoElement, renderer: DisplaySurface | null) {
      const bounds = stage.getBoundingClientRect();
      const box = screenRect(v, renderer);
      if (!bounds.width || !bounds.height || !box) return;
      const left = Math.max(0, box.left - bounds.left),
        top = Math.max(0, box.top - bounds.top);
      const width = Math.min(bounds.right, box.right) - bounds.left - left;
      const height = Math.min(bounds.bottom, box.bottom) - bounds.top - top;
      if (width < 210 || height < 132) return;
      const screen = this.el("screen");
      const coords = [
        left / bounds.width,
        top / bounds.height,
        width / bounds.width,
        height / bounds.height,
      ].map((n) => n * 100 + "%");
      const rect = "left:" + coords[0] + ";top:" + coords[1] + ";width:" + coords[2] + ";height:" + coords[3];
      if (screen.getAttribute("style") !== rect) screen.setAttribute("style", rect);
      // Reserve the inner wall and seams. Never make room for the clock by
      // shrinking the picture, even with the cabinet preference selected.
      if (!renderer?.bezelApplied) return false;
      // The material uses a 540-unit stage. The top of each right speaker
      // starts at 36 (cloth), 51 (ivory), 52 (rack) or ~84 (graphite).
      // Dock in its solid header and exclude the monitor's mounting flange.
      const k = bounds.height / 540,
        p = studio.parameters;
      const rim =
        p.housingWidth +
        p.bevelWidth +
        p.contactWidth +
        Math.min(p.innerRadius, (Math.min(width, height) * 0.46) / k) * (1 - Math.SQRT1_2);
      const margin = (bounds.width - left - width) / k - rim;
      const model = this.context().settings.cabinet;
      const rail = model === "monitor" ? Math.min(23, margin * 0.37) : 0;
      const bay = margin - rail;
      const dial = Math.min(54, bay - 16);
      if (dial < 33 || dial * k < 48) return false;
      const middle = model === "macbook" ? margin - Math.max(dial / 2 + 6, 32) : rail + bay * 0.5;
      const centerY = { classic: 18.5, ivory: 26, monitor: 26, macbook: 49 }[model];
      const panel = this.el("case");
      panel.style.width = ((dial * k) / bounds.width) * 100 + "%";
      panel.style.left = (1 - (middle * k) / bounds.width) * 100 + "%";
      panel.style.top = (centerY / 540) * 100 + "%";
      return true;
    }

    private el(id: string) {
      return this.root!.shadowRoot!.getElementById(id)!;
    }

    // When a route change replaces the decoder there may be no WebGL canvas
    // to reuse. Generate only a tiny, silent 200ms tuning burst in that case.
    private snow(canvas: HTMLCanvasElement, rolling: boolean, now: number) {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const { width: w, height: h } = canvas;
      const img = ctx.createImageData(w, h),
        data = img.data;
      for (let y = 0, i = 0; y < h; y++) {
        const gain = rolling ? 0.78 + 0.22 * Math.sin(y * 0.094 - now * 0.043) : 1;
        for (let x = 0; x < w; x++) {
          const n = (32 + Math.random() * 139) * gain;
          data[i++] = n;
          data[i++] = n;
          data[i++] = n;
          data[i++] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    }

    private paint = () => {
      this.animationFrameId = 0;
      clearTimeout(this.wakeTimerId);
      const { video: v, renderer, watch, quiet, settings: s } = this.context();
      if (!(s.osdStation || s.osdClock || s.osdTransport || s.osdChannel)) {
        this.dispose();
        return;
      }
      if (!v?.isConnected) {
        this.dispose(true);
        return;
      }
      const stage = televisionStage(v);
      if (!stage) {
        this.dispose(true);
        return;
      }
      const now = performance.now(),
        before = this.previousSettings;
      const initial = !before,
        changed = !!this.watchKey && this.watchKey !== watch;
      if (changed || initial) {
        const part = Number(new URLSearchParams(watch.split("?")[1]).get("p")) || 1;
        this.clearTransient();
        this.channelNumber = Math.max(1, Math.min(999, Math.floor(part)));
        if (changed && s.osdChannel && s.snow && !this.reducedMotion.matches && !quiet && !document.hidden)
          this.staticEnd = now + 200;
      }
      if (this.boundVideo !== v || changed) this.bind(v);
      this.watchKey = watch;
      this.previousSettings = s;
      const root = (this.root ??= this.makeRoot());
      if (root.parentElement !== stage) stage.append(root);
      const logoChange =
        s.osdArt !== before?.osdArt ||
        s.osdPlacement !== before.osdPlacement ||
        s.osdStation !== before.osdStation;
      if (logoChange || changed) {
        this.watchedMs = 0;
        this.fly = s.osdStation && s.osdPlacement === "fly";
        this.flightEnd = 0;
        this.el("motion").className = "";
      }
      if (!s.osdChannel) {
        this.channelEnd = this.staticEnd = 0;
        this.tune = false;
      } else if (changed || !before?.osdChannel) this.tune = true;
      if (!s.snow || this.reducedMotion.matches) this.staticEnd = 0;
      if (!s.osdTransport) {
        this.noticeEnd = 0;
        this.deferred = false;
      }

      const fs = document.fullscreenElement;
      const full =
        !!fs ||
        ["full", "web"].includes(stage.closest(".bpx-player-container")?.getAttribute("data-screen") ?? "");
      const date = new Date(),
        stamp = date.getDate() + "-" + date.getHours();
      if (
        s.osdClock &&
        full &&
        (!this.wasFullscreen ||
          !before?.osdClock ||
          s.osdTime !== before.osdTime ||
          stamp !== this.lastHourKey)
      )
        this.timeEnd = now + 4000;
      if (!full || !s.osdClock) this.timeEnd = 0;
      this.lastHourKey = stamp;
      this.wasFullscreen = full;
      if (
        quiet ||
        document.hidden ||
        document.pictureInPictureElement === v ||
        v.controls ||
        v.ended ||
        v.error ||
        (fs && !fs.contains(stage))
      ) {
        root.hidden = true;
        this.clearTransient();
        return;
      }

      let next = Infinity;
      const wake = (ms: number) => {
        if (ms > now) next = Math.min(next, ms);
      };
      const schedule = () => {
        if (Number.isFinite(next))
          this.wakeTimerId = window.setTimeout(
            this.request,
            Math.max(1, Math.ceil(next - performance.now())),
          );
      };
      const noise = this.el("static") as HTMLCanvasElement;
      const signal = this.el("signal"),
        clock = this.el("clock"),
        face = this.el("case"),
        motion = this.el("motion");
      const room = this.layout(stage, v, renderer);
      const existingSnow = renderer?.showingSnow;
      if (room === undefined || existingSnow) {
        root.hidden = true;
        this.flightEnd = 0;
        this.staticEnd = 0;
        return;
      }
      const tuning = now < this.staticEnd;
      noise.hidden = !tuning;
      if (tuning) {
        root.hidden = false;
        signal.hidden = motion.hidden = face.hidden = clock.hidden = true;
        this.snow(noise, s.snowStyle === "rolling", now);
        wake(Math.min(this.staticEnd, now + 50));
        schedule();
        return;
      }
      if (v.readyState < 2 || v.seeking) {
        root.hidden = true;
        return;
      }
      // A held snow frame must not use up the playback readout.
      if (this.deferred) {
        this.deferred = false;
        this.noticeAfter = now;
        this.noticeEnd = now + 1450;
      }
      // Do not consume on-entry identifiers on an autoplay-blocked poster.
      const ready = this.hasStarted || !v.paused || this.preview;
      this.preview = false;
      if (this.tune && ready) {
        this.tune = false;
        this.channelEnd = now + 1950;
      }
      const channel = two(this.channelNumber);
      const notice = this.noticeEnd > now && this.noticeAfter <= now;
      const showingChannel = this.channelEnd > now && !notice;
      if (notice) this.channelEnd = 0;
      if (notice || showingChannel) {
        const kind = notice ? this.noticeClass : "channel";
        const body = notice ? this.notice : readout("CH " + channel);
        if (this.message !== body) {
          signal.innerHTML = body;
          this.message = body;
        }
        signal.className = kind;
      }
      signal.hidden = !(notice || showingChannel);
      if (this.noticeEnd > now) {
        wake(this.noticeAfter);
        wake(this.noticeEnd);
      }
      wake(this.channelEnd);

      if (
        this.fly &&
        this.watchedMs >= 8000 &&
        now >= this.idleAfter &&
        !this.context().busy &&
        !v.paused &&
        v.readyState >= 3 &&
        signal.hidden
      ) {
        this.fly = false;
        this.flightEnd = now + (this.reducedMotion.matches ? 1450 : 6200);
      }
      const flying = now < this.flightEnd;
      const visible = s.osdStation && signal.hidden && (s.osdPlacement !== "fly" || flying);
      const key = s.osdArt + channel;
      if (visible && this.markKey !== key) {
        const mark = this.el("mark");
        mark.className = s.osdArt === "leopard" ? "leopard" : "";
        mark.innerHTML = s.osdArt === "leopard" ? tripleWiggleMark : stationMark(channel);
        this.markKey = key;
      }
      // An explicit playback action takes priority and cancels a fly-by.
      if (!signal.hidden) this.flightEnd = 0;
      motion.hidden = !visible;
      const cls = visible && flying ? "fly" : s.osdPlacement === "right" ? "right" : "";
      if (motion.className !== cls) motion.className = cls;
      wake(this.flightEnd);

      const timed = full && s.osdClock;
      const showTime = s.osdTime === "always" || this.timeEnd > now;
      const cabinet =
        timed && room && (s.osdTime === "cabinet" || (v.videoHeight > v.videoWidth && showTime));
      const inScreen = timed && !cabinet && signal.hidden && showTime;
      face.hidden = !cabinet;
      clock.hidden = !inScreen;
      if (timed) {
        const str = two(date.getHours()) + ":" + two(date.getMinutes());
        if ((inScreen || cabinet) && str !== this.renderedTime) {
          clock.innerHTML = face.innerHTML = digits(str);
          this.renderedTime = str;
        }
        clock.classList.toggle("on-left", visible && s.osdPlacement === "right");
        clock.classList.toggle("dim", s.osdTime === "always");
        wake(this.timeEnd);
        const min = s.osdTime === "always" || cabinet || this.timeEnd > now ? 1 : 60 - date.getMinutes();
        wake(now + min * 60000 - date.getSeconds() * 1000 - date.getMilliseconds() + 15);
      }
      root.hidden = motion.hidden && signal.hidden && clock.hidden && face.hidden;
      schedule();
    };
  }
}
