namespace RetroCrt {
  const vertexShader = `#version 300 es
out vec2 uv;
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = vec2(corner.x, 1.0 - corner.y);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

  const fragmentShader = `#version 300 es
precision highp float;
uniform sampler2D videoFrame;
uniform float rc_line_depth;
in vec2 uv;
out vec4 color;
void main() {
  vec3 rgb = texture(videoFrame, uv).rgb;
  float line = step(1.0, mod(floor(gl_FragCoord.y), 3.0));
  color = vec4(rgb * mix(1.0 - 0.32 * rc_line_depth, 1.0, line), 1.0);
}`;

  const originalShader = `#version 300 es
precision highp float;
uniform sampler2D videoFrame;
in vec2 uv;
out vec4 color;
void main(){color=vec4(texture(videoFrame,uv).rgb,1.0);}`;

  const snowFragment = `#version 300 es
precision highp float;
${snowGLSL}
uniform vec2 size;
in vec2 uv;
out vec4 color;
void main() { color = vec4(snowSignal(uv, size), 1.0); }`;

  interface TimerExtension {
    TIME_ELAPSED_EXT: GLenum;
    GPU_DISJOINT_EXT: GLenum;
  }

  export interface FrameTiming {
    total: number;
    upload: number | null;
    submit: number | null;
  }

  export class FrameSizeError extends Error {}

  interface GpuFrame {
    run: number | null;
    samples: number[];
    count: number;
    valid: boolean;
  }

  export class Renderer {
    readonly canvas = document.createElement("canvas");
    compileMs = 0;
    storageAllocations = 0;
    split: number | null = null;

    // Context and filter resources
    private readonly gl: WebGL2RenderingContext;
    private readonly texture: WebGLTexture;
    private readonly cache: ProgramCache;
    private readonly maxSize: number;
    private readonly timer: TimerExtension | null;
    private readonly queries: { query: WebGLQuery; group: GpuFrame }[] = [];
    private program: WebGLProgram | null = null;
    private pipeline: ShaderPipeline | null = null;
    private initialized = false;
    private lineDepth = 1;
    private lineUniform: WebGLUniformLocation | null = null;

    // Decoded texture, player layout and physical output have different units.
    private videoWidth = 0;
    private videoHeight = 0;
    private layoutWidthCssPx = 0;
    private layoutHeightCssPx = 0;
    private outputWidthPx = 0;
    private outputHeightPx = 0;
    private reallocate = false;
    private previousLayout = "";

    // Frame and bezel lifetime
    private frameCounter = 0;
    private frameTime = NaN;
    private bezel: BezelPass | null = null;
    private tv: TVLayout | null = null;
    private failedSettings?: TelevisionSettings;
    private originalFrame = false;
    private snowProgram?: {
      program: WebGLProgram;
      tick: WebGLUniformLocation | null;
      size: WebGLUniformLocation | null;
    };

    // Presentation is explicit. CSS and diagnostic attributes only reflect it.
    private displayed = false;
    private snow = false;

    constructor(private readonly onLoss: (event: Event) => void) {
      this.canvas.className = "retrocrt-output";
      this.canvas.setAttribute("aria-hidden", "true");
      this.canvas.style.visibility = "hidden";
      const gl = this.canvas.getContext("webgl2", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
      });
      if (!gl) throw new Error("WebGL2 context unavailable");
      this.gl = gl;
      this.cache = new ProgramCache(gl);
      this.maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      try {
        const texture = gl.createTexture();
        if (!texture) throw new Error("WebGL2 resource allocation failed");
        this.texture = texture;
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
        this.canvas.addEventListener("webglcontextlost", onLoss);
      } catch (error) {
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        throw error;
      }
    }

    get presenting(): boolean {
      return this.displayed && this.canvas.isConnected;
    }

    get showingSnow(): boolean {
      return this.snow;
    }

    set showingSnow(value: boolean) {
      this.snow = value;
      if (value) this.canvas.dataset.signal = "snow";
      else delete this.canvas.dataset.signal;
    }

    get bezelApplied() {
      return !!this.tv && this.presenting;
    }

    get bezelFailed() {
      return !!this.failedSettings;
    }

    get parameterUniforms(): ReadonlySet<string> | undefined {
      return (
        this.pipeline?.editableParameters ??
        (this.program && this.lineUniform ? new Set(["rc_line_depth"]) : undefined)
      );
    }

    get contextLost(): boolean {
      return this.gl.isContextLost();
    }

    get passNames(): string[] {
      const list = this.originalFrame ? [] : [...(this.pipeline?.names ?? ["Scanlines"])];
      if (!this.originalFrame && this.split !== null) list.push("Split original");
      return this.tv ? [...list, "Bezel V2"] : list;
    }

    opening(): DOMRect | null {
      if (!this.presenting) return null;
      const r = this.canvas.getBoundingClientRect();
      if (this.tv) {
        const [x, y, w, h] = this.tv.screen,
          k = r.height / 540;
        return new DOMRect(r.left + x * k, r.top + y * k, w * k, h * k);
      }
      const fit = this.canvas.style.objectFit;
      const ratio = this.canvas.width / this.canvas.height;
      if (fit === "fill" || !ratio) return r;
      const w = (fit === "cover" ? Math.max : Math.min)(r.width, r.height * ratio);
      const h = w / ratio;
      const [x, y] = this.canvas.style.objectPosition.split(" ");
      const offset = (free: number, v: string) =>
        v?.endsWith("%") ? (free * parseFloat(v)) / 100 : parseFloat(v) || 0;
      return new DOMRect(r.left + offset(r.width - w, x), r.top + offset(r.height - h, y), w, h);
    }

    // Prepare and draw the first frame before discarding the previous chain.
    select(
      preset: ShaderPreset | null,
      video: HTMLVideoElement,
      values: ReadonlyMap<string, number> = new Map(),
    ): void {
      const start = performance.now();
      const gl = this.gl;
      let program: WebGLProgram | null = null;
      let next: ShaderPipeline | null = null;
      try {
        if (preset) next = new ShaderPipeline(gl, preset, this.cache);
        else program = this.cache.get(vertexShader, fragmentShader);
      } catch (error) {
        markRenderFailure(
          error,
          preset
            ? { stage: "pipeline-prepare" }
            : { stage: "program-prepare", pass: "Scanlines", passIndex: 0 },
        );
        throw error;
      }
      const previous = this.pipeline;
      const previousProgram = this.program;
      const previousDepth = this.lineDepth,
        previousLocation = this.lineUniform;
      const wasInitialized = this.initialized;
      const previousTiming = this.compileMs;
      this.compileMs = performance.now() - start;
      this.pipeline = next;
      this.program = program;
      this.initialized = true;
      try {
        if (program) {
          this.lineUniform = gl.getUniformLocation(program, "rc_line_depth");
          this.setLineDepth(values);
        }
        if (values.size) next?.setParameters(values);
        this.draw(video);
      } catch (error) {
        markRenderFailure(error, { stage: "first-frame" });
        next?.dispose();
        this.pipeline = previous;
        this.program = previousProgram;
        this.lineDepth = previousDepth;
        this.lineUniform = previousLocation;
        this.compileMs = previousTiming;
        this.initialized = wasInitialized;
        // A candidate can share a program with the previous chain and change its uniforms.
        previous?.invalidateUniforms();
        if (
          wasInitialized &&
          !(error instanceof DOMException && error.name === "SecurityError") &&
          !gl.isContextLost()
        ) {
          try {
            this.draw(video);
          } catch {
            this.hide();
          }
        } else this.hide();
        throw error;
      }
      previous?.dispose();
    }

    previewParameters(
      video: HTMLVideoElement,
      values: ReadonlyMap<string, number>,
      previous: ReadonlyMap<string, number>,
    ): void {
      const pipeline = this.pipeline;
      if (pipeline) pipeline.setParameters(values);
      else if (this.program) this.setLineDepth(values);
      else throw new AppError("noShader");
      try {
        this.draw(video);
      } catch (error) {
        if (pipeline) pipeline.setParameters(previous);
        else this.setLineDepth(previous);
        try {
          this.draw(video);
        } catch {
          this.hide();
        }
        throw error;
      }
    }

    clear(): void {
      this.hide();
      this.pipeline?.dispose();
      this.pipeline = null;
      this.program = null;
      this.initialized = false;
      this.canvas.width = 1;
      this.canvas.height = 1;
      this.outputWidthPx = 0;
      this.outputHeightPx = 0;
    }

    align(video: HTMLVideoElement, settings?: TelevisionSettings): boolean {
      if (settings && this.failedSettings !== settings) this.failedSettings = undefined;
      this.tv = this.failedSettings ? null : tvLayout(video, settings);
      if (this.tv) {
        const mediaStyle = getComputedStyle(video);
        if (
          !video.offsetWidth ||
          !video.offsetHeight ||
          mediaStyle.visibility !== "visible" ||
          mediaStyle.display === "none" ||
          Number(mediaStyle.opacity) === 0
        )
          return false;
        const { stage } = this.tv;
        if (this.canvas.parentElement !== stage) stage.append(this.canvas);
        if (this.previousLayout !== "stage") {
          Object.assign(this.canvas.style, {
            left: "0",
            top: "0",
            width: "100%",
            height: "100%",
            objectFit: "fill",
            objectPosition: "center",
            transform: "none",
            transformOrigin: "center",
          });
          this.previousLayout = "stage";
        }
        this.layoutWidthCssPx = stage.clientWidth;
        this.layoutHeightCssPx = stage.clientHeight;
        return true;
      }
      this.detachBezel();
      if (this.canvas.parentElement !== video.parentElement) {
        video.parentElement?.append(this.canvas);
      }
      const style = getComputedStyle(video);
      const width = video.offsetWidth;
      const height = video.offsetHeight;
      this.layoutWidthCssPx = width;
      this.layoutHeightCssPx = height;
      const layout = [
        video.offsetLeft,
        video.offsetTop,
        width,
        height,
        style.objectFit,
        style.objectPosition,
        style.transform,
        style.transformOrigin,
      ].join("|");
      if (layout !== this.previousLayout) {
        Object.assign(this.canvas.style, {
          left: `${video.offsetLeft}px`,
          top: `${video.offsetTop}px`,
          width: `${width}px`,
          height: `${height}px`,
          objectFit: style.objectFit,
          objectPosition: style.objectPosition,
          transform: style.transform,
          transformOrigin: style.transformOrigin,
        });
        this.previousLayout = layout;
      }
      return (
        width > 0 &&
        height > 0 &&
        style.visibility === "visible" &&
        style.display !== "none" &&
        Number(style.opacity) > 0
      );
    }

    // Retain the last valid output dimensions, material and glass. No upload
    // from an undecoded video, preset passes, frame counting or timer queries.
    drawSnow(tick: number, settings: TelevisionSettings): void {
      const gl = this.gl;
      if (this.tv && this.bezel) {
        this.tv.settings = settings;
        this.bezel.draw(
          this.tv,
          this.texture,
          !this.originalFrame,
          () => gl.drawArrays(gl.TRIANGLES, 0, 3),
          tick,
        );
        this.bezel.check();
      } else {
        if (tick === 0) {
          // Disabling static mid-buffer: replay the resident texture once,
          // without reading the decoder, advancing the field or allocating.
          const submit = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.viewport(0, 0, this.outputWidthPx, this.outputHeightPx);
          if (this.pipeline) {
            this.pipeline.draw(
              this.texture,
              this.videoWidth,
              this.videoHeight,
              this.frameCounter,
              submit,
              null,
            );
          } else if (this.program) {
            gl.activeTexture(gl.TEXTURE0);
            gl.bindSampler(0, null);
            gl.bindTexture(gl.TEXTURE_2D, this.texture);
            gl.useProgram(this.program);
            submit();
          }
          if (this.split !== null) this.copySplit(null, this.outputWidthPx, this.outputHeightPx, submit);
          const error = gl.getError();
          if (error !== gl.NO_ERROR) throw new Error("Held frame GL 0x" + error.toString(16));
          return;
        }
        if (!this.snowProgram) {
          const program = this.cache.get(vertexShader, snowFragment);
          this.snowProgram = {
            program,
            tick: gl.getUniformLocation(program, "uSnowTick"),
            size: gl.getUniformLocation(program, "size"),
          };
        }
        const s = this.snowProgram;
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, this.canvas.width, this.canvas.height);
        gl.useProgram(s.program);
        gl.uniform1i(s.tick, tick);
        gl.uniform2f(s.size, this.canvas.width, this.canvas.height);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        const e = gl.getError();
        if (e !== gl.NO_ERROR) throw new Error("TV static GL 0x" + e.toString(16));
      }
    }

    drawOriginal(video: HTMLVideoElement): void {
      if (!this.tv) {
        this.hide();
        return;
      }
      this.renderFrame(video, "original");
      if (this.tv) this.show();
      else this.hide();
    }

    draw(video: HTMLVideoElement, measure = false, run: number | null = null): FrameTiming {
      return this.renderFrame(video, "filtered", measure, run);
    }

    collectGpuTimes(run: number | null) {
      const times: number[] = [];
      const profiled: number[] = [];
      const perPass: number[][] = [];
      let profileDisjoint = false;
      if (!this.timer || !this.queries.length)
        return { times, disjoint: false, profiled, perPass, profileDisjoint };
      const gl = this.gl;
      const disjoint = Boolean(gl.getParameter(this.timer.GPU_DISJOINT_EXT));
      while (this.queries.length) {
        const { query, group } = this.queries[0];
        if (!disjoint && !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break;
        this.queries.shift();
        const matches = run !== null && group.run === run;
        if (disjoint) {
          group.valid = false;
          profileDisjoint ||= matches;
        } else if (group.valid) {
          group.samples.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1_000_000);
          if (group.samples.length === group.count) {
            const ms = group.samples.reduce((a, b) => a + b, 0);
            times.push(ms);
            if (matches) {
              profiled.push(ms);
              perPass.push(group.samples);
            }
          }
        }
        gl.deleteQuery(query);
      }
      return { times, disjoint, profiled, perPass, profileDisjoint };
    }

    diagnostics() {
      const gl = this.gl;
      const debug = gl.getExtension("WEBGL_debug_renderer_info");
      const resources = this.pipeline?.resources();
      return {
        passes: this.passNames,
        framebufferTextures: [...(resources?.buffers ?? []), ...(this.bezel?.buffers() ?? [])],
        externalTextures: resources?.textures ?? [],
        estimatedSurfacesBytes:
          this.videoWidth * this.videoHeight * 4 +
          this.outputWidthPx * this.outputHeightPx * 4 +
          (resources?.bytes ?? 0) +
          (this.bezel?.bytes ?? 0),
        compileMs: this.compileMs,
        programCount: this.cache.size,
        renderer: debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : null,
        gpuTimerSupported: Boolean(this.timer),
        size: [this.canvas.width, this.canvas.height],
        pendingQueries: this.queries.length,
        storageAllocations: this.storageAllocations,
      };
    }

    hide(): void {
      this.displayed = false;
      this.canvas.style.visibility = "hidden";
    }

    show(): void {
      this.displayed = true;
      this.canvas.style.visibility = "visible";
    }

    dispose(invalidated = false): void {
      this.displayed = this.snow = false;
      this.initialized = false;
      this.canvas.removeEventListener("webglcontextlost", this.onLoss);
      this.canvas.remove();
      // After context restoration all previous names are invalid, including
      // queries and programs. The browser already reclaimed their storage.
      if (invalidated || this.gl.isContextLost()) return;
      this.detachBezel();
      for (const { query } of this.queries) this.gl.deleteQuery(query);
      this.gl.deleteTexture(this.texture);
      this.pipeline?.dispose();
      this.cache.dispose();
      this.gl.getExtension("WEBGL_lose_context")?.loseContext();
    }

    private setLineDepth(values: ReadonlyMap<string, number>) {
      const value = values.get("rc_line_depth") ?? 1;
      if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error("Invalid scanline depth");
      this.lineDepth = value;
    }

    private detachBezel() {
      this.bezel?.dispose();
      this.bezel = null;
      this.tv = null;
    }

    private fallbackBezel(video: HTMLVideoElement, error: unknown) {
      this.failedSettings = this.tv?.settings;
      this.detachBezel();
      const gl = this.gl;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE0);
      this.align(video);
      console.warn("[GlowCRT]", "bezel-disabled", { error });
    }

    private copySplit(
      target: WebGLFramebuffer | null,
      outWidth: number,
      outHeight: number,
      submit: () => void,
    ): void {
      const gl = this.gl;
      // Copy the decoded left half into the same final target. The bezel
      // sees the actual composite, including both sides of the split.
      if (this.split !== null) {
        const copy = this.cache.get(vertexShader, originalShader);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.viewport(0, 0, outWidth, outHeight);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindSampler(0, null);
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.useProgram(copy);
        gl.enable(gl.SCISSOR_TEST);
        try {
          gl.scissor(0, 0, Math.round(this.split * outWidth), outHeight);
          submit();
        } finally {
          gl.disable(gl.SCISSOR_TEST);
        }
      }
    }

    private renderFrame(
      video: HTMLVideoElement,
      source: "original" | "filtered",
      measure = false,
      run: number | null = null,
    ): FrameTiming {
      const raw = source === "original";
      const gl = this.gl;
      const start = performance.now();
      if (gl.isContextLost()) {
        const error = new Error("WebGL2 context lost");
        markRenderFailure(error, { stage: "frame-start", contextLost: true });
        throw error;
      }
      if (!raw && (!this.initialized || (!this.program && !this.pipeline))) {
        const error = new Error("Renderer has no initialized shader program");
        markRenderFailure(error, { stage: "frame-program" });
        throw error;
      }
      this.originalFrame = raw;
      const width = video.videoWidth;
      const height = video.videoHeight;
      const resized = this.videoWidth !== width || this.videoHeight !== height;
      const pixelScale = this.pipeline
        ? Math.max(
            1,
            Math.min(
              (this.layoutWidthCssPx * devicePixelRatio) / width,
              (this.layoutHeightCssPx * devicePixelRatio) / height,
            ),
          )
        : 1;
      const viewportWidth = Math.round(width * pixelScale);
      const viewportHeight = Math.round(height * pixelScale);
      const size = this.pipeline?.resize(width, height, viewportWidth, viewportHeight);
      const outWidth = size?.width ?? viewportWidth;
      const outHeight = size?.height ?? viewportHeight;
      let target: WebGLFramebuffer | null = null;
      if (this.tv) {
        try {
          const { width: w, height: h } = this.tv;
          // Pipeline accounting already includes its input and final output.
          const sourceBytes =
            this.pipeline?.allocatedBytes ?? (width * height + (raw ? 0 : outWidth * outHeight)) * 4;
          const bytes = sourceBytes + w * h * 4 + BezelPass.grainBytes;
          if (bytes > surfaceBudget || Math.max(w, h) > this.maxSize) throw new Error("Bezel surface budget");
          this.bezel ??= new BezelPass(gl, this.cache);
          if (!raw) target = this.bezel.target(outWidth, outHeight);
        } catch (error) {
          if (gl.isContextLost()) throw error;
          this.fallbackBezel(video, error);
          if (raw) return { total: 0, upload: null, submit: null };
        }
      }
      const cw = this.tv?.width ?? outWidth,
        ch = this.tv?.height ?? outHeight;
      if (this.outputWidthPx !== cw || this.outputHeightPx !== ch) {
        this.outputWidthPx = cw;
        this.outputHeightPx = ch;
        this.canvas.width = cw;
        this.canvas.height = ch;
        gl.viewport(0, 0, outWidth, outHeight);
      }
      gl.activeTexture(gl.TEXTURE0);
      if (this.program && !raw) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.useProgram(this.program);
        gl.uniform1f(this.lineUniform, this.lineDepth);
        gl.viewport(0, 0, outWidth, outHeight);
      }
      gl.bindTexture(gl.TEXTURE_2D, this.texture);
      const allocate = resized || this.reallocate;
      try {
        // Before the first decode a video upload can succeed without defining level zero.
        // Allocate independently so a paused seek always has a destination for its first frame.
        if (allocate) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        }
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, video);
      } catch (error) {
        markRenderFailure(error, { stage: "video-upload" });
        throw error;
      }
      const uploaded = run !== null ? performance.now() : null;
      const count = this.passNames.length;
      const group: GpuFrame | null =
        measure && this.timer && this.queries.length + count <= 24
          ? { run, count, samples: [], valid: true }
          : null;
      let lastSubmittedPassIndex = -1;
      const draw = (index: number) => {
        lastSubmittedPassIndex = index;
        const query = group?.valid ? gl.createQuery() : null;
        if (query && this.timer) gl.beginQuery(this.timer.TIME_ELAPSED_EXT, query);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (query && group && this.timer) {
          gl.endQuery(this.timer.TIME_ELAPSED_EXT);
          this.queries.push({ query, group });
        } else if (group) group.valid = false;
      };
      if (video.currentTime !== this.frameTime) {
        this.frameTime = video.currentTime;
        this.frameCounter++;
      }
      if (!raw) {
        if (this.pipeline) this.pipeline.draw(this.texture, width, height, this.frameCounter, draw, target);
        else draw(0);
        if (this.split !== null)
          this.copySplit(target, outWidth, outHeight, () => draw(count - (this.tv ? 2 : 1)));
      }

      const error = gl.getError();
      if (error !== gl.NO_ERROR) {
        if (group) group.valid = false;
        const glError = `0x${error.toString(16)}`;
        // A quality switch can change the uploaded frame before the video size catches up.
        const sizeMismatch = error === gl.INVALID_VALUE;
        if (sizeMismatch) this.reallocate = true;
        const failure = sizeMismatch
          ? new FrameSizeError(`WebGL2 upload/draw failed (${glError})`)
          : new Error(`WebGL2 upload/draw failed (${glError})`);
        const contextLost = gl.isContextLost();
        // getError reports the frame as a whole. This snapshot cannot identify the failing Pass.
        markRenderFailure(failure, {
          stage: "frame-gl-error",
          glError,
          contextLost,
          currentProgram: contextLost ? null : gl.getParameter(gl.CURRENT_PROGRAM) !== null,
          lastSubmittedPass: this.passNames[lastSubmittedPassIndex],
          lastSubmittedPassIndex: lastSubmittedPassIndex >= 0 ? lastSubmittedPassIndex : undefined,
        });
        throw failure;
      }
      if (this.tv && this.bezel) {
        try {
          this.bezel.draw(this.tv, this.texture, !raw, () => draw(count - 1));
          this.bezel.check();
        } catch (error) {
          if (group) group.valid = false;
          if (gl.isContextLost()) throw error;
          this.fallbackBezel(video, error);
          if (!raw) return this.draw(video);
        }
      }
      this.reallocate = false;
      if (allocate) this.storageAllocations++;
      this.videoWidth = width;
      this.videoHeight = height;
      const finished = performance.now();
      return {
        total: finished - start,
        upload: uploaded === null ? null : uploaded - start,
        submit: uploaded === null ? null : finished - uploaded,
      };
    }
  }
}
