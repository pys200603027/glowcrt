namespace RetroCrt {
  export class ShaderCompileError extends Error {}
  interface PassInput extends Sampling {
    name: string;
    index: number;
    external?: string;
  }

  export class ShaderCompatibilityAdapter {
    vertex(pass: ShaderPass, aliasDefines: string): string {
      const path = this.source(pass);
      const attrs: { type: string; name: string }[] = [];
      const source = path.replace(
        /^(\s*)(?:COMPAT_ATTRIBUTE|IN)\s+(vec[24])\s+(VertexCoord|COLOR|Color|(?:Orig|Pass\d+|PassPrev\d+)?TexCoord)\s*;/gm,
        (_, space: string, type: string, name: string) => {
          attrs.push({ type, name });
          return `${space}${type} ${name};`;
        },
      );
      const setup = attrs.map(({ type, name }) => {
        if (name === "VertexCoord") return "VertexCoord = vec4(corner * 2.0 - 1.0, 0.0, 1.0);";
        if (name === "COLOR" || name === "Color") return `${name} = vec4(1.0);`;
        if (/^(?:TexCoord|(?:Orig|Pass\d+|PassPrev\d+)TexCoord)$/.test(name))
          return `${name} = ${type === "vec2" ? "uv.xy" : "uv"};`;
        throw new Error(`Unsupported vertex attribute: ${name}`);
      });
      return `#version 300 es
#define VERTEX
${aliasDefines}
${pass.parameterUniforms ? "#define PARAMETER_UNIFORM" : ""}
precision highp float;
precision highp int;
uniform bool FinalPass;
${source}
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vec4 uv = vec4(corner.x, FinalPass ? 1.0-corner.y : corner.y, 0.0, 1.0);
  ${setup.join("\n  ")}
  retroMain();
}
`;
    }

    fragment(pass: ShaderPass, inputs: PassInput[], final: boolean, aliasDefines: string): string {
      const sample = (name: string, sampling: Sampling) => {
        const code =
          sampling.wrap !== "clamp_to_border"
            ? "return texture(s, uv);"
            : sampling.linear
              ? `vec2 size = vec2(textureSize(s, 0));
  vec2 p = uv * size;
  vec2 w = clamp(min(p + 0.5, size + 0.5 - p), 0.0, 1.0);
  return texture(s, uv) * w.x * w.y;`
              : "if (any(lessThan(uv, vec2(0.0))) || any(greaterThanEqual(uv, vec2(1.0)))) return vec4(0.0); return texture(s, uv);";
        return `vec4 ${name}(sampler2D s, vec2 uv) { ${code} }`;
      };
      const aliases = new Map(inputs.map((input) => [input.name, input]));
      const path = this.source(pass);
      for (const [, alias, target] of path.matchAll(/^\s*#define\s+(\w+)\s+(\w+)\s*\r?$/gm)) {
        const input = aliases.get(target);
        if (input) aliases.set(alias, input);
      }
      const sampling = inputs.map((input) => sample(`retroSample${input.name}`, input)).join("\n");
      const source = path
        .replace(/\b(?:COMPAT_TEXTURE|tex2D)\s*\(\s*(\w+)(?=\s*,)/g, (_, sampler: string) => {
          const input = aliases.get(sampler);
          return `retroSample${input?.name ?? "Texture"}(${sampler}`;
        })
        .replace(/smoothstep\(1000\.0,\s*0\.0,\s*(temperature|b)\)/g, "(1.0 - smoothstep(0.0, 1000.0, $1))")
        .replace("fract(pix_co+blur*0.5)/blur", "fract(pix_co+blur*0.5)/max(blur,vec2(1e-6))");
      return `#version 300 es
#define FRAGMENT
${aliasDefines}
${pass.parameterUniforms ? "#define PARAMETER_UNIFORM" : ""}
precision highp float;
precision highp int;
${sampling}
${source}
void main() { retroMain(); ${final ? "FragColor[3] = 1.0;" : ""} }
`;
    }

    private source(pass: ShaderPass): string {
      return pass.source
        .replace(/^\s*#(?:pragma|version) [^\r\n]*/gm, "")
        .replace(/void\s+main\s*\(\s*(?:void\s*)?\)/g, "void retroMain()");
    }
  }

  export function createProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
    const shaders: WebGLShader[] = [];
    const program = gl.createProgram();
    if (!program) {
      const error = new Error("WebGL2 program allocation failed");
      markRenderFailure(error, { stage: "program-allocation" });
      throw error;
    }
    let stage = "vertex-compile";
    try {
      for (const [type, source] of [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment],
      ] as const) {
        stage = type === gl.VERTEX_SHADER ? "vertex-compile" : "fragment-compile";
        const shader = gl.createShader(type);
        if (!shader) throw new Error("WebGL2 shader allocation failed");
        shaders.push(shader);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
          throw new ShaderCompileError(gl.getShaderInfoLog(shader) || "Shader compile failed");
        gl.attachShader(program, shader);
      }
      stage = "program-link";
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw new ShaderCompileError(gl.getProgramInfoLog(program) || "Shader link failed");
      return program;
    } catch (error) {
      markRenderFailure(error, { stage });
      gl.deleteProgram(program);
      throw error;
    } finally {
      shaders.forEach((shader) => gl.deleteShader(shader));
    }
  }

  // Programs are tied to this one playback context. The bounded built-in catalog
  // shares GLSL variants across presets. FBOs are owned by the active chain.
  export class ProgramCache {
    private static readonly importLimit = 16; // One maximum-length preset.

    private readonly programs = new Map<string, WebGLProgram>();
    // Imported source variants are unbounded. Count pipeline owners while the
    // new first frame and the previous (rollback) chain may coexist.
    private readonly imported = new Map<string, number>();

    constructor(private readonly gl: WebGL2RenderingContext) {}

    get size(): number {
      return this.programs.size;
    }

    get(vertex: string, fragment: string, owner?: Set<string>): WebGLProgram {
      const key = vertex + "\0" + fragment;
      const cached = this.programs.get(key);
      const program = cached ?? createProgram(this.gl, vertex, fragment);
      if (!cached) this.programs.set(key, program);
      if (!owner) {
        // Shared with a built-in, whose lifetime is the renderer's.
        this.imported.delete(key);
      } else if (!cached || this.imported.has(key)) {
        const refs = this.imported.get(key) ?? 0;
        this.imported.delete(key);
        this.imported.set(key, refs + (owner.has(key) ? 0 : 1));
        owner.add(key);
        this.trim();
      }
      return program;
    }

    release(owner: Set<string>): void {
      for (const key of owner) {
        const refs = this.imported.get(key);
        if (refs !== undefined) this.imported.set(key, refs - 1);
      }
      owner.clear();
      this.trim();
    }

    dispose(): void {
      for (const program of this.programs.values()) this.gl.deleteProgram(program);
      this.programs.clear();
      this.imported.clear();
    }

    private trim(): void {
      if (this.imported.size <= ProgramCache.importLimit) return;
      for (const [key, refs] of this.imported) {
        if (refs) continue;
        this.gl.deleteProgram(this.programs.get(key)!);
        this.programs.delete(key);
        this.imported.delete(key);
        if (this.imported.size <= ProgramCache.importLimit) break;
      }
    }
  }

  interface TextureSize {
    width: number;
    height: number;
  }

  interface InputBinding extends PassInput {
    location: WebGLUniformLocation;
    sampler: WebGLSampler;
  }

  interface CompiledPass extends TextureSize {
    pass: ShaderPass;
    program: WebGLProgram;
    bindings: InputBinding[];
    output: WebGLTexture | null;
    target: WebGLFramebuffer | null;
    uniforms: Record<string, WebGLUniformLocation | null>;
    parameters: { id: string; location: WebGLUniformLocation; value: number }[];
  }

  const identity = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  export const surfaceBudget = 384 * 1024 * 1024;

  function scaled(scale: Scale, input: number, viewport: number): number {
    const base = scale.type === "source" ? input : scale.type === "viewport" ? viewport : 1;
    return Math.max(1, Math.floor(base * scale.value + 1e-6));
  }

  function passInputs({ passes, textures }: ShaderPreset, pass: ShaderPass, index: number): PassInput[] {
    const inputs: PassInput[] = [
      { name: "Texture", index: index - 1, linear: pass.linear, wrap: pass.wrap, mipmap: pass.mipmap },
    ];
    const names = new Set(
      Array.from(pass.source.matchAll(/\buniform\s+(?:\w+\s+)?sampler2D\s+(\w+)\s*;/g), (m) => m[1]),
    );
    const resolve = (name: string): PassInput | null => {
      const external = textures.find((texture) => texture.name === name);
      if (external)
        return {
          name,
          index: -1,
          external: name,
          linear: external.linear,
          wrap: external.wrap,
          mipmap: external.mipmap,
        };
      const previous = /^PassPrev(\d+)Texture$/.exec(name);
      const absolute = /^Pass(\d+)Texture$/.exec(name);
      const alias = passes.findIndex(
        (p) => p.alias && (name === `${p.alias}Texture` || name === `${p.alias}texture`),
      );
      const target = previous
        ? index - Number(previous[1])
        : absolute
          ? Number(absolute[1]) - 1
          : name === "OrigTexture"
            ? -1
            : alias;
      if (target < -1 || target >= index || (!previous && !absolute && alias < 0 && name !== "OrigTexture")) {
        return null;
      }
      const { linear, wrap, mipmap } = passes[target + 1];
      return { name, index: target, linear, wrap, mipmap };
    };
    const defines = [...pass.source.matchAll(/^\s*#define\s+(\w+)\s+(\w+)\s*\r?$/gm)];
    for (const name of names) {
      for (const [, alias, target] of defines) if (name === alias) names.add(target);
      if (name === "Texture") continue;
      const input = resolve(name);
      if (input) inputs.push(input);
    }
    return inputs;
  }

  export class ShaderPipeline {
    readonly editableParameters = new Set<string>();
    readonly names: string[];
    allocatedBytes = 0;

    private readonly incompatibleParameters = new Set<string>();
    private readonly chain: CompiledPass[] = [];
    private readonly samplers = new Map<string, WebGLSampler>();
    private readonly externalTextures = new Map<string, WebGLTexture>();
    private readonly textureBytes: number;
    private readonly reusedPrograms = new Set<WebGLProgram>();
    private configured = false;
    private readonly maxTextureSize: number;
    private layoutKey = "";
    private readonly ownedPrograms?: Set<string>;

    constructor(
      private readonly gl: WebGL2RenderingContext,
      private readonly preset: ShaderPreset,
      private readonly cache: ProgramCache,
    ) {
      if (preset.imported) this.ownedPrograms = new Set();
      const adapter = new ShaderCompatibilityAdapter();
      this.names = preset.passes.map((pass) => pass.name);
      this.maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE));
      this.textureBytes = preset.textures.reduce((total, { image, mipmap }) => {
        let { width, height } = image;
        if (Math.max(width, height) > this.maxTextureSize) throw new AppError("textureSize");
        total += width * height * 4;
        while (mipmap && (width > 1 || height > 1)) {
          width = Math.max(1, width >> 1);
          height = Math.max(1, height >> 1);
          total += width * height * 4;
        }
        return total;
      }, 0);
      if (this.textureBytes > surfaceBudget) throw new AppError("textureBudget");
      const floating = preset.passes.slice(0, -1).some((pass) => pass.format === "RGBA32F");
      const floatLinear = preset.passes.some(
        (pass, i) => i > 0 && pass.linear && preset.passes[i - 1].format === "RGBA32F",
      );
      if (floating && !gl.getExtension("EXT_color_buffer_float")) throw new AppError("floatFbo");
      if (floatLinear && !gl.getExtension("OES_texture_float_linear")) throw new AppError("floatFilter");
      try {
        gl.activeTexture(gl.TEXTURE0);
        for (const { name, image, mipmap } of preset.textures) {
          const texture = gl.createTexture();
          if (!texture) throw new Error(`External texture allocation failed: ${name}`);
          this.externalTextures.set(name, texture);
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
          if (mipmap) gl.generateMipmap(gl.TEXTURE_2D);
          const error = gl.getError();
          if (error !== gl.NO_ERROR)
            throw new Error(`External texture upload failed: ${name} (0x${error.toString(16)})`);
        }
        const maxUnits = Number(gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS));
        const aliasMacros = preset.passes.filter((pass) => pass.alias).map((pass) => `${pass.alias}_ALIAS`);
        for (const [index, pass] of preset.passes.entries()) {
          const final = index === preset.passes.length - 1;
          const inputs = passInputs(preset, pass, index);
          const aliasDefines = aliasMacros
            .filter((macro) => pass.source.includes(macro))
            .map((macro) => `#define ${macro}`)
            .join("\n");
          let program: WebGLProgram;
          try {
            program = cache.get(
              adapter.vertex(pass, aliasDefines),
              adapter.fragment(pass, inputs, final, aliasDefines),
              this.ownedPrograms,
            );
          } catch (error) {
            const detail = `${pass.name}: ${error instanceof Error ? error.message : String(error)}`;
            const failure =
              error instanceof ShaderCompileError ? new ShaderCompileError(detail) : new Error(detail);
            markRenderFailure(failure, {
              stage: "program-prepare",
              ...renderFailureContext(error),
              pass: pass.name,
              passIndex: index,
            });
            throw failure;
          }
          if (this.chain.some((step) => step.program === program)) this.reusedPrograms.add(program);
          const bindings: InputBinding[] = [];
          const uniformCount = Number(gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS));
          for (let i = 0; i < uniformCount; i++) {
            const uniform = gl.getActiveUniform(program, i);
            if (uniform) {
              const id = uniform.name.replace(/\[0\]$/, "");
              if (preset.parameters.has(id)) {
                if (uniform.type === gl.FLOAT && uniform.size === 1 && id === uniform.name)
                  this.editableParameters.add(id);
                else this.incompatibleParameters.add(id);
              }
            }
            if (!uniform || uniform.type !== gl.SAMPLER_2D) continue;
            const input = inputs.find((item) => item.name === uniform.name);
            const location = gl.getUniformLocation(program, uniform.name);
            if (!input || !location || uniform.size !== 1)
              throw new Error(`Unsupported sampler: ${uniform.name}`);
            bindings.push({ ...input, location, sampler: this.sampler(input) });
          }
          if (bindings.length > maxUnits) throw new Error(`Too many shader samplers: ${pass.name}`);
          const uniforms: CompiledPass["uniforms"] = {};
          const keys = new Set([
            "MVPMatrix",
            "FinalPass",
            "FrameDirection",
            "FrameCount",
            "InputSize",
            "TextureSize",
            "OutputSize",
            "OrigInputSize",
            "OrigTextureSize",
          ]);
          for (const match of pass.source.matchAll(
            /\b\w+(?:InputSize|TextureSize|video_size|texture_size)\b/g,
          ))
            keys.add(match[0]);
          for (const key of keys) uniforms[key] = gl.getUniformLocation(program, key);
          const parameters = [];
          for (const [key, value] of preset.parameters) {
            const location = gl.getUniformLocation(program, key);
            if (location) parameters.push({ id: key, location, value });
          }
          const step: CompiledPass = {
            pass,
            program,
            bindings,
            uniforms,
            parameters,
            output: null,
            target: null,
            width: 0,
            height: 0,
          };
          this.chain.push(step);
          if (!final) {
            step.output = gl.createTexture();
            step.target = gl.createFramebuffer();
            if (!step.output || !step.target) throw new Error("Shader FBO allocation failed");
          }
        }
        for (const id of this.incompatibleParameters) this.editableParameters.delete(id);
      } catch (error) {
        this.dispose();
        throw error;
      }
    }

    invalidateUniforms(): void {
      this.configured = false;
    }

    setParameters(values: ReadonlyMap<string, number>): void {
      for (const [id, value] of values) {
        const metadata = this.preset.parameterInfo.get(id);
        if (
          !metadata ||
          metadata.conflict ||
          !this.editableParameters.has(id) ||
          !Number.isFinite(metadata.step) ||
          metadata.step <= 0 ||
          metadata.minimum >= metadata.maximum ||
          !parameterInRange(metadata, value)
        )
          throw new AppError("parameterRejected", id);
      }
      for (const pass of this.chain) {
        for (const binding of pass.parameters)
          binding.value = values.get(binding.id) ?? this.preset.parameters.get(binding.id)!;
      }
      this.invalidateUniforms();
    }

    resize(width: number, height: number, viewportWidth: number, viewportHeight: number): TextureSize {
      const key = `${width}/${height}/${viewportWidth}/${viewportHeight}`;
      const final = this.chain.at(-1)!;
      if (this.layoutKey === key) return final;
      const gl = this.gl;
      let w = width,
        h = height;
      let bytes = width * height * 4 + this.textureBytes;
      const layout = this.chain.map((step) => {
        const { x, y, file, format } = step.pass;
        if (file.endsWith("/3xTo2x.glsl")) {
          viewportWidth = Math.max(viewportWidth, Math.round(w / 1.5));
          viewportHeight = Math.max(viewportHeight, Math.round(h / 1.5));
        }
        w = scaled(x, w, viewportWidth);
        h = scaled(y, h, viewportHeight);
        bytes += w * h * (step.target && format === "RGBA32F" ? 16 : 4);
        if (Math.max(w, h) > this.maxTextureSize || bytes > surfaceBudget) {
          throw new AppError("previewLimit");
        }
        return { step, w, h };
      });
      for (const { step, w, h } of layout) {
        if (w === step.width && h === step.height) continue;
        if (step.target) {
          const format = step.pass.format;
          gl.bindTexture(gl.TEXTURE_2D, step.output);
          gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl[format],
            w,
            h,
            0,
            gl.RGBA,
            format === "RGBA32F" ? gl.FLOAT : gl.UNSIGNED_BYTE,
            null,
          );
          gl.bindFramebuffer(gl.FRAMEBUFFER, step.target);
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, step.output, 0);
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
            const error = new Error(`Incomplete shader FBO: ${step.pass.name}`);
            markRenderFailure(error, { stage: "framebuffer-resize", pass: step.pass.name });
            throw error;
          }
        }
        step.width = w;
        step.height = h;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.allocatedBytes = bytes;
      this.layoutKey = key;
      this.configured = false;
      return final;
    }

    draw(
      texture: WebGLTexture,
      width: number,
      height: number,
      frame: number,
      draw: (index: number) => void,
      finalTarget: WebGLFramebuffer | null = null,
    ): void {
      const gl = this.gl;
      for (const [index, step] of this.chain.entries()) {
        const u = step.uniforms;
        gl.useProgram(step.program);
        gl.bindFramebuffer(gl.FRAMEBUFFER, step.target ?? finalTarget);
        gl.viewport(0, 0, step.width, step.height);
        const configure = !this.configured || this.reusedPrograms.has(step.program);
        if (configure) {
          gl.uniformMatrix4fv(u.MVPMatrix, false, identity);
          gl.uniform1i(u.FinalPass, Number(!step.target));
          gl.uniform1i(u.FrameDirection, 1);
          for (const { location, value } of step.parameters) gl.uniform1f(location, value);
          const setSize = (name: string, target: number) => {
            const size = this.chain[target];
            gl.uniform2f(u[name + "InputSize"] ?? null, size?.width ?? width, size?.height ?? height);
            gl.uniform2f(u[name + "TextureSize"] ?? null, size?.width ?? width, size?.height ?? height);
          };
          setSize("", index - 1);
          setSize("Orig", -1);
          setSize(`PassPrev${index + 1}`, -1);
          for (let i = 0; i < index; i++) {
            setSize(`Pass${i + 1}`, i);
            setSize(`PassPrev${index - i}`, i);
            const alias = this.chain[i].pass.alias;
            if (alias) {
              setSize(alias, i);
              const { width, height } = this.chain[i];
              gl.uniform2f(u[alias + "video_size"] ?? null, width, height);
              gl.uniform2f(u[alias + "texture_size"] ?? null, width, height);
            }
          }
          gl.uniform2f(u.OutputSize, step.width, step.height);
        }
        gl.uniform1i(u.FrameCount, step.pass.frameCountMod ? frame % step.pass.frameCountMod : frame);
        for (const [unit, input] of step.bindings.entries()) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(
            gl.TEXTURE_2D,
            input.external
              ? this.externalTextures.get(input.external)!
              : input.index < 0
                ? texture
                : this.chain[input.index].output,
          );
          gl.bindSampler(unit, input.sampler);
          if (configure) gl.uniform1i(input.location, unit);
        }
        draw(index);
        for (let unit = 0; unit < step.bindings.length; unit++) gl.bindSampler(unit, null);
      }
      gl.activeTexture(gl.TEXTURE0);
      this.configured = true;
    }

    resources() {
      const buffers = this.chain
        .filter((step) => step.target)
        .map((step) => ({
          name: step.pass.name,
          width: step.width,
          height: step.height,
          format: step.pass.format,
        }));
      const textures = this.preset.textures.map(({ name, image, wrap, mipmap, linear }) => ({
        name,
        width: image.width,
        height: image.height,
        wrap,
        mipmap,
        linear,
      }));
      return {
        buffers,
        textures,
        bytes: buffers.reduce(
          (sum, b) => sum + (b.format === "RGBA32F" ? 16 : 4) * b.width * b.height,
          this.textureBytes,
        ),
      };
    }

    dispose(): void {
      const gl = this.gl;
      for (const step of this.chain) {
        gl.deleteFramebuffer(step.target);
        gl.deleteTexture(step.output);
      }
      this.chain.length = 0;
      if (this.ownedPrograms) this.cache.release(this.ownedPrograms);
      for (const sampler of this.samplers.values()) gl.deleteSampler(sampler);
      this.samplers.clear();
      for (const texture of this.externalTextures.values()) gl.deleteTexture(texture);
      this.externalTextures.clear();
    }

    private sampler({ wrap, linear, mipmap }: Sampling): WebGLSampler {
      const gl = this.gl;
      const key = `${wrap}/${linear}/${mipmap}`;
      const cached = this.samplers.get(key);
      if (cached) return cached;
      const sampler = gl.createSampler();
      if (!sampler) throw new Error("Shader sampler allocation failed");
      this.samplers.set(key, sampler);
      const filter = linear ? gl.LINEAR : gl.NEAREST;
      const min = mipmap ? (linear ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST_MIPMAP_NEAREST) : filter;
      const mode =
        wrap === "repeat" ? gl.REPEAT : wrap === "mirrored_repeat" ? gl.MIRRORED_REPEAT : gl.CLAMP_TO_EDGE;
      gl.samplerParameteri(sampler, gl.TEXTURE_MIN_FILTER, min);
      gl.samplerParameteri(sampler, gl.TEXTURE_MAG_FILTER, filter);
      gl.samplerParameteri(sampler, gl.TEXTURE_WRAP_S, mode);
      gl.samplerParameteri(sampler, gl.TEXTURE_WRAP_T, mode);
      return sampler;
    }
  }
}
