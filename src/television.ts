namespace RetroCrt {
  export function televisionStage(video: HTMLVideoElement): HTMLElement | null {
    return video.closest<HTMLElement>(".bpx-player-video-area");
  }

  export interface TVLayout {
    stage: HTMLElement;
    width: number;
    height: number;
    screen: number[];
    settings: TelevisionSettings;
  }

  export function tvLayout(video: HTMLVideoElement, settings?: TelevisionSettings): TVLayout | null {
    if (!settings?.bezel) return null;
    const stage = televisionStage(video);
    if (!stage || !stage.clientWidth || !stage.clientHeight || !video.videoHeight || !video.videoWidth)
      return null;
    const width = Math.round(stage.clientWidth * devicePixelRatio);
    const height = Math.round(stage.clientHeight * devicePixelRatio);
    if (width < 32 || height < 32) return null;
    const w = (540 * width) / height;
    const aspect = video.videoWidth / video.videoHeight;
    if (settings.layout === "adaptive") {
      // Map the actual video element (including a narrower wrapper) into
      // the stage. Use CSS space here. Only uResolution is in device px.
      const box = stage.getBoundingClientRect(),
        rect = video.getBoundingClientRect();
      if (!(box.width && box.height && rect.width && rect.height)) return null;
      const style = getComputedStyle(video);
      const [xPos, yPos] = style.objectPosition.split(/\s+/);
      const offset = (free: number, token: string) =>
        token?.endsWith("%")
          ? (free * parseFloat(token)) / 100
          : token?.endsWith("px")
            ? parseFloat(token)
            : free / 2;
      const scale = Math.min(
        rect.width / video.videoWidth,
        rect.height / video.videoHeight,
        style.objectFit === "scale-down" ? 1 : Infinity,
      );
      const cw = scale * video.videoWidth,
        ch = scale * video.videoHeight;
      if (style.objectFit === "cover" && Math.max(rect.width - cw, rect.height - ch) > 1) return null;
      const x = ((rect.left - box.left + offset(rect.width - cw, xPos)) * w) / box.width;
      const y = ((rect.top - box.top + offset(rect.height - ch, yPos)) * 540) / box.height;
      const sw = (cw * w) / box.width,
        sh = (ch * 540) / box.height;
      if (
        ![x, y, sw, sh].every(Number.isFinite) ||
        Math.min(x, y, w - x - sw, 540 - y - sh) < -1 ||
        Math.max(w - sw, 540 - sh) < 2
      )
        return null;
      return { stage, width, height, settings, screen: [x, y, sw, sh] };
    }
    const m = studio.parameters;
    const pad = m.housingWidth + m.bevelWidth + m.contactWidth + m.innerRadius * (1 - Math.SQRT1_2) + 1.5;
    const h = Math.min(540 - 2 * pad, (w - 2 * pad) / aspect);
    if (h <= 0) return null;
    return { stage, width, height, screen: [(w - h * aspect) / 2, (540 - h) / 2, h * aspect, h], settings };
  }

  function color(hex: string) {
    return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
  }

  // One optional RGBA8 capture for the existing final filter pass. Original
  // directly samples the decoder upload. The program is owned by ProgramCache.
  export class BezelPass {
    static readonly grainBytes = ((4 * bezelGrainR2.size ** 2 - 1) / 3) * 4;

    private readonly program: WebGLProgram;
    private readonly uniformLocations: Record<string, WebGLUniformLocation | null> = {};
    private grain: WebGLTexture | null = null;
    private filtered: WebGLTexture | null = null;
    private buffer: WebGLFramebuffer | null = null;
    private framebufferWidth = 0;
    private framebufferHeight = 0;
    private configured = "";
    private snowTick = -1; // Cached program may have been used by a previous BezelPass.
    private lastSettings?: TelevisionSettings;

    constructor(
      private gl: WebGL2RenderingContext,
      cache: ProgramCache,
    ) {
      this.program = cache.get(bezelShaders.vertex, bezelShaders.fragment);
      const uniforms = this.uniformLocations;
      for (const key of [
        "Media",
        "Grain",
        "Cabinet",
        "Wear",
        "Resolution",
        "Screen",
        "Housing",
        "Bevel",
        "Light",
        "Geometry",
        "Radii",
        "Material",
        "LightStrength",
        "Frame",
        "View",
        "Refined",
        "Refinement",
        "Glass",
        "GlassEnabled",
        "Reflection",
        "ReflectionShape",
        "EnvironmentStyle",
        "Environment",
        "Filtered",
        "SnowTick",
      ]) {
        uniforms[key] = gl.getUniformLocation(this.program, "u" + key);
      }
      gl.activeTexture(gl.TEXTURE1);
      try {
        this.grain = this.texture();
        const { size, bytes } = bezelGrainR2;
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA8,
          size,
          size,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          Uint8Array.from(atob(bytes), (ch) => ch.charCodeAt(0)),
        );
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
        this.check();
      } catch (e) {
        this.dispose();
        throw e;
      } finally {
        gl.activeTexture(gl.TEXTURE0);
      }
    }

    get bytes() {
      return BezelPass.grainBytes + this.framebufferWidth * this.framebufferHeight * 4;
    }

    buffers() {
      return this.buffer
        ? [
            {
              name: "Bezel input",
              width: this.framebufferWidth,
              height: this.framebufferHeight,
              format: "RGBA8",
            },
          ]
        : [];
    }

    check() {
      const error = this.gl.getError();
      if (error !== this.gl.NO_ERROR) throw new Error("Bezel GL 0x" + error.toString(16));
    }

    target(width: number, height: number) {
      if (this.buffer && width === this.framebufferWidth && height === this.framebufferHeight)
        return this.buffer;
      const gl = this.gl;
      this.buffer ??= gl.createFramebuffer();
      if (!this.buffer) throw new Error("Bezel framebuffer allocation failed");
      gl.activeTexture(gl.TEXTURE0);
      this.filtered ??= this.texture();
      gl.bindTexture(gl.TEXTURE_2D, this.filtered);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.filtered, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.check();
      if (!ok) throw new Error("Incomplete Bezel framebuffer");
      this.framebufferWidth = width;
      this.framebufferHeight = height;
      return this.buffer;
    }

    draw(layout: TVLayout, video: WebGLTexture, filtered: boolean, submit: () => void, snowTick = 0) {
      const gl = this.gl;
      const { width, height, screen, settings: s } = layout;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.useProgram(this.program);
      if (this.snowTick !== snowTick) {
        gl.uniform1i(this.uniformLocations.SnowTick, snowTick);
        this.snowTick = snowTick;
      }
      gl.activeTexture(gl.TEXTURE1);
      gl.bindSampler(1, null);
      gl.bindTexture(gl.TEXTURE_2D, this.grain);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindSampler(0, null);
      gl.bindTexture(gl.TEXTURE_2D, filtered ? this.filtered : video);
      const key = [width, height, filtered, ...screen].join("/");
      if (this.configured !== key || this.lastSettings !== s) {
        const uniforms = this.uniformLocations;
        const p = studio.parameters;
        const a = (p.lightAngle * Math.PI) / 180;
        const e = (p.lightElevation * Math.PI) / 180;
        gl.uniform1i(uniforms.Media, 0);
        gl.uniform1i(uniforms.Grain, 1);
        gl.uniform1i(uniforms.Filtered, +filtered);
        gl.uniform1i(uniforms.Frame, 1);
        gl.uniform1i(uniforms.Refined, 1);
        gl.uniform1i(uniforms.View, 0);
        gl.uniform2f(uniforms.Resolution, width, height);
        gl.uniform4fv(uniforms.Screen, screen);
        const cabinet = cabinetThemes[s.cabinet];
        gl.uniform1i(uniforms.Cabinet, cabinet.face);
        gl.uniform1i(uniforms.Wear, +s.wear);
        gl.uniform3fv(uniforms.Housing, color(cabinet.housing ?? p.housingColor));
        gl.uniform3fv(
          uniforms.Bevel,
          color(
            s.cabinet === "ivory"
              ? "#635e57"
              : s.cabinet === "macbook"
                ? "#222329"
                : s.cabinet === "classic"
                  ? "#302f30"
                  : p.bevelColor,
          ),
        );
        gl.uniform3f(uniforms.Light, Math.sin(a) * Math.cos(e), -Math.cos(a) * Math.cos(e), Math.sin(e));
        gl.uniform1f(uniforms.LightStrength, p.lightStrength);
        gl.uniform4f(uniforms.Geometry, p.housingWidth, p.bevelWidth, p.bevelDepth, p.contactWidth);
        gl.uniform2f(
          uniforms.Radii,
          Math.min(p.innerRadius, Math.min(screen[2], screen[3]) * 0.46),
          p.outerRadius,
        );
        gl.uniform4f(uniforms.Material, p.housingRoughness, p.bevelRoughness, p.grainAmount, p.grainScale);
        gl.uniform2f(uniforms.Refinement, p.wallTransition, p.edgeSheen);
        const g = studio.glass.parameters,
          r = studio.reflection.parameters;
        gl.uniform1i(uniforms.GlassEnabled, 1);
        gl.uniform4f(uniforms.Glass, g.lipWidth, g.edgeProfile, g.contactStrength, s.highlight / 100);
        const gain = s.reflection ? s.strength / 50 : 0;
        gl.uniform4f(
          uniforms.Reflection,
          (gain * s.specular) / 100,
          (gain * s.diffuse) / 100,
          r.sampleDepth,
          1 - s.softness / 100,
        );
        gl.uniform2f(uniforms.ReflectionShape, r.distanceDecay, r.diffuseBlur);
        gl.uniform1i(uniforms.EnvironmentStyle, s.glare ? (s.glareStyle === "window" ? 1 : 2) : 0);
        gl.uniform4f(
          uniforms.Environment,
          s.glareStrength / 100,
          s.glareX / 100,
          s.glareY / 100,
          studio.environment.parameters.environmentSoftness,
        );
        this.lastSettings = s;
        this.configured = key;
      }
      submit();
    }

    dispose() {
      this.gl.deleteFramebuffer(this.buffer);
      this.gl.deleteTexture(this.filtered);
      this.gl.deleteTexture(this.grain);
    }

    private texture() {
      const gl = this.gl;
      const tex = gl.createTexture();
      if (!tex) throw new Error("Bezel texture allocation failed");
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return tex;
    }
  }
}
