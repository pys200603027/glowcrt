namespace RetroCrt {
  export type Effect = string;
  export const original = "original";
  export const scanlines = "scanlines";
  export const defaultPreset = builtInPresets[0].path;
  export const effects: PresetEntry[] = [
    { path: original, name: "Original", group: "System", source: "System" },
    ...recommendedPresets,
    systemScanlines,
    ...builtInPresets,
  ];
  const builtInCount = effects.length;
  export const effectNames: Record<string, string> = Object.assign(
    Object.create(null),
    Object.fromEntries(effects.map(({ path, name }) => [path, name])),
  );

  export interface ShaderAssetProvider {
    read(path: string): Promise<Blob>;
  }

  export class ImportedShaderProvider implements ShaderAssetProvider {
    constructor(private readonly readAsset: (path: string) => Promise<Blob>) {}
    read(path: string): Promise<Blob> {
      return this.readAsset(importPath(path));
    }
  }

  export const extensionApi = browserAPI<"content", never, ImportRequest>();

  export async function importMessage<T>(request: ImportRequest): Promise<T> {
    const reply = (await extensionApi.runtime.sendMessage(request)) as ImportReply<T>;
    if (!reply) throw new AppError("storeUnavailable");
    if ("error" in reply) throw new AppError(reply.error.code, ...reply.error.values);
    return reply.value;
  }

  const imported = new Map<string, { id: string; path: string }>();
  export interface CustomPreset {
    base: string;
    name: string;
    values: Record<string, number>;
  }
  export const customPrefix = "retrocrtCustom:";
  export const customPresets = new Map<string, CustomPreset>();

  export function readCustomPreset(value: unknown): CustomPreset | undefined {
    if (!value || typeof value !== "object") return;
    const { base, name, values } = value as Partial<CustomPreset>;
    if (
      typeof base !== "string" ||
      base.length > 600 ||
      base.startsWith("custom:") ||
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 60 ||
      !values ||
      typeof values !== "object" ||
      Array.isArray(values)
    )
      return;
    const entries = Object.entries(values);
    if (
      entries.some(
        ([key, value]) => !/^\w+$/.test(key) || typeof value !== "number" || !Number.isFinite(value),
      )
    )
      return;
    return { base, name, values: Object.fromEntries(entries) };
  }

  export function baseEffect(effect: string): string {
    return customPresets.get(effect)?.base ?? effect;
  }

  export function presetOriginalName(entry: PresetEntry): string {
    const baseId = baseEffect(entry.path);
    const recommendation = recommendedPresets.find((item) => item.path === baseId);
    if (!recommendation) return entry.source === "Custom" ? (effectNames[baseId] ?? "") : entry.name;
    const shader = builtInPresets.find((item) => item.path === recommendation.base);
    return [recommendation.name, shader?.name].filter(Boolean).join(" · ");
  }

  export function presetSource(entry: PresetEntry, localized = false): string {
    const label = localized ? copy : (text: string) => text;
    if (entry.source === "Custom") {
      const base = effects.find((item) => item.path === baseEffect(entry.path));
      return base
        ? `${label(RetroCrt.uiLabels.custom)} · ${presetSource(base, localized)}`
        : label(RetroCrt.uiLabels.custom);
    }
    if (entry.source === "Imported") return `${label(RetroCrt.uiLabels.importFilter)} · ${entry.group}`;
    if (entry.source === "Recommended") return label(RetroCrt.uiLabels.tunedSource);
    if (entry.source === "System") return label(RetroCrt.uiLabels.systemEffect);
    return entry.source === "Built-in Libretro" ? "Libretro" : entry.source;
  }

  export function updateCustomEffects(): void {
    for (let index = effects.length - 1; index >= builtInCount; index--) {
      if (effects[index].source !== "Custom") continue;
      delete effectNames[effects[index].path];
      effects.splice(index, 1);
    }
    for (const [id, custom] of customPresets) {
      const base = effects.find((item) => item.path === custom.base && item.source !== "Custom");
      if (!base || base.source === "System") continue;
      const name = custom.name;
      effects.push({ path: id, name, source: "Custom", group: RetroCrt.uiLabels.custom });
      effectNames[id] = name;
    }
  }

  export function updateImportedEffects(packs: ImportPack[]): void {
    for (const { path } of effects.slice(builtInCount)) delete effectNames[path];
    imported.clear();
    effects.splice(builtInCount);
    for (const pack of packs) {
      if (!pack.enabled) continue;
      for (const preset of pack.presets) {
        if (!importPresetEnabled(preset)) continue;
        const effect = importPresetId(pack.id, preset.path);
        imported.set(effect, { id: pack.id, path: preset.path });
        const name = importPresetName(preset.path);
        effects.push({
          path: effect,
          name,
          source: "Imported",
          group: `${pack.name} (${pack.id.slice(0, 8)})`,
        });
        effectNames[effect] = name;
      }
    }
    updateCustomEffects();
  }

  export function reportImportedEffect(
    effect: string,
    state: "Ready" | "Compile Failed" | "Runtime Failed",
    detail: Message,
  ): void {
    const target = imported.get(baseEffect(effect));
    if (target)
      void importMessage({
        type: "retrocrt-import-result",
        ...target,
        state,
        detail: limitDiagnostic(detail),
      }).catch((error) => console.warn("[GlowCRT]", "shader-diagnostic-write-failed", { error }));
  }

  export class BuiltInShaderProvider implements ShaderAssetProvider {
    constructor(private readonly root: string) {}

    async read(path: string): Promise<Blob> {
      if (
        !/^[\w .+/-]+$/.test(path) ||
        path.split("/").some((part) => !part || part === "." || part === "..")
      ) {
        throw new AppError("assetPath");
      }
      const response = await fetch(new URL(path, this.root));
      if (!response.ok) throw new AppError("missingAsset", path);
      return response.blob();
    }
  }

  type WrapMode = "clamp_to_border" | "clamp_to_edge" | "repeat" | "mirrored_repeat";
  export interface Sampling {
    linear: boolean;
    wrap: WrapMode;
    mipmap: boolean;
  }
  export interface ShaderTexture extends Sampling {
    name: string;
    image: ImageBitmap;
  }

  type ScaleType = "source" | "viewport" | "absolute";
  export interface Scale {
    type: ScaleType;
    value: number;
  }
  export interface ShaderPass extends Sampling {
    name: string;
    alias: string;
    file: string;
    source: string;
    parameterUniforms: boolean;
    frameCountMod: number;
    format: "RGBA8" | "SRGB8_ALPHA8" | "RGBA32F";
    x: Scale;
    y: Scale;
  }
  export interface ShaderPreset {
    passes: ShaderPass[];
    textures: ShaderTexture[];
    parameters: ReadonlyMap<string, number>;
    parameterInfo: ReadonlyMap<string, ShaderParameter>;
    imported: boolean;
  }
  export interface ShaderParameter {
    id: string;
    label: string;
    defined: number;
    minimum: number;
    maximum: number;
    step: number;
    conflict: boolean;
  }

  export function parameterInRange(parameter: ShaderParameter, value: number): boolean {
    return (
      Number.isFinite(value) &&
      Number.isFinite(Math.fround(value)) &&
      Number.isFinite(parameter.minimum) &&
      Number.isFinite(parameter.maximum) &&
      value >= parameter.minimum &&
      value <= parameter.maximum
    );
  }

  function relativeAsset(preset: string, file: string): string {
    const parts = preset.split("/").slice(0, -1);
    for (const part of file.replace(/\\/g, "/").split("/")) {
      if (part === "..") {
        if (!parts.length) throw new AppError("outsideRoot");
        parts.pop();
      } else if (part === ".") {
        continue;
      } else {
        parts.push(importPath(part));
      }
    }
    return parts.join("/");
  }

  type EntryReader = (key: string) => string | undefined;

  function parseWrap(value = "clamp_to_border"): WrapMode {
    if (
      value === "clamp_to_border" ||
      value === "clamp_to_edge" ||
      value === "repeat" ||
      value === "mirrored_repeat"
    )
      return value;
    throw new AppError("wrapMode", value);
  }

  function parseScale(get: EntryReader, i: number, last: boolean) {
    const type = get(`scale_type${i}`) ?? (last ? "viewport" : "source");
    const value = get(`scale${i}`) ?? "1";
    const axis = (key: "x" | "y"): Scale => {
      const kind = get(`scale_type_${key}${i}`) ?? type;
      const amount = Number(get(`scale_${key}${i}`) ?? value);
      if (
        (kind !== "source" && kind !== "viewport" && kind !== "absolute") ||
        !Number.isFinite(amount) ||
        amount <= 0
      )
        throw new AppError("passScale", i + 1);
      return { type: kind, value: amount };
    };
    return { x: axis("x"), y: axis("y") };
  }

  export class ShaderPresetLoader {
    private readonly sources = new Map<string, Promise<string>>();

    constructor(private readonly provider: ShaderAssetProvider) {}

    async load(path: string, parameterUniforms = true): Promise<ShaderPreset> {
      const config = new Map<string, string>();
      const text = await this.source(path);
      const localImport = this.provider instanceof ImportedShaderProvider;
      for (const raw of text.split(/\r?\n/)) {
        if (/^\s*#\s*reference\b/.test(raw)) throw new AppError("reference");
        if (!raw.trim() || /^\s*(?:\/\/|#)/.test(raw)) continue;
        // Two numeric assignments in the original denseDot+ScaleFX end before their closing quote.
        const line = path.endsWith("/denseDot+ScaleFX.glslp")
          ? raw.replace(/^(\s*DOT_PITCH_[XY]\s*=\s*"0\.70000)$/, '$1"')
          : raw;
        const entry = /^\s*(\w+)\s*=\s*(?:"([^"]*)"|([^\s"#]+))\s*(?:#.*)?$/.exec(line);
        if (!entry || config.has(entry[1])) throw new AppError("presetLine");
        config.set(entry[1], entry[2] ?? entry[3]);
      }
      const get = (key: string) => {
        const value = config.get(key);
        config.delete(key);
        return value;
      };
      const flag = (key: string, defaultValue = false) => {
        const value = get(key);
        if (value === undefined) return defaultValue;
        if (value !== "false" && value !== "true") throw new AppError("invalidFlag", key);
        return value === "true";
      };
      const count = Number(get("shaders"));
      if (!Number.isInteger(count) || count < 1 || count > 16) throw new AppError("passCount");
      const feedback = get("feedback_pass");
      if (localImport && feedback !== undefined && feedback !== "-1") throw new AppError("feedbackPass");
      if (
        feedback !== undefined &&
        feedback !== "-1" &&
        (!/^\d+$/.test(feedback) || Number(feedback) >= count)
      )
        throw new AppError("invalidFeedback");
      const passes = await Promise.all(
        Array.from({ length: count }, async (_, i): Promise<ShaderPass> => {
          const name = get(`shader${i}`);
          if (!name) throw new AppError("missingShader", i);
          if (!/\.glsl$/i.test(name)) throw new AppError("passNeedsGlsl", i + 1);
          const file = relativeAsset(path, name);
          const alias = get(`alias${i}`) ?? "";
          const linear = flag(`filter_linear${i}`);
          const srgb = flag(`srgb_framebuffer${i}`);
          const floating = flag(`float_framebuffer${i}`);
          const wrapMode = get(`wrap_mode${i}`);
          const legacyWrapMode = get(`texture_wrap_mode${i}`);
          const wrap = parseWrap(wrapMode ?? legacyWrapMode);
          if (flag(`mipmap_input${i}`)) throw new AppError("mipmap", i + 1);
          if ((srgb && floating) || !/^(?:[A-Za-z_]\w*)?$/.test(alias)) {
            throw new AppError("passSettings", i + 1);
          }
          const frameCountMod = Number(get(`frame_count_mod${i}`) ?? 0);
          if (!Number.isInteger(frameCountMod) || frameCountMod < 0 || frameCountMod > 0x7fffffff) {
            throw new AppError("frameModulus", i + 1);
          }
          const last = i === count - 1;
          const size = parseScale(get, i, last);
          const source = await this.source(file);
          const declarations = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, "");
          if (/^\s*#\s*include\b/m.test(declarations)) throw new AppError("unsupportedInclude", file);
          if (/\b(?:Prev\d*|Feedback)(?:Texture|InputSize|TextureSize|TexCoord)\b/.test(declarations)) {
            throw new AppError("frameFeedback", file);
          }
          if (
            /(?:^\s*#\s*(?:include\b|version\s+(?!(?:130|330)\s*$)))|\b(?:Prev\d*|Feedback)(?:Texture|InputSize|TexCoord)\b/m.test(
              declarations,
            )
          ) {
            throw new AppError("unsupportedDependency", file);
          }
          return {
            name: alias || file.split("/").at(-1)!.slice(0, -5),
            alias,
            file,
            source,
            linear,
            parameterUniforms,
            frameCountMod,
            wrap,
            mipmap: false,
            format: floating ? "RGBA32F" : srgb ? "SRGB8_ALPHA8" : "RGBA8",
            ...size,
          };
        }),
      );
      const parameters = new Map<string, number>();
      const parameterInfo = new Map<string, ShaderParameter>();
      for (const pass of passes) {
        for (const match of pass.source.matchAll(
          /^[ \t]*#pragma[ \t]+parameter[ \t]+(\w+)[ \t]+"([^"\r\n]+)"[ \t]+(\S+)(?:[ \t]+(\S+)[ \t]+(\S+)(?:[ \t]+(\S+))?)?/gm,
        )) {
          const [, id, label, defined, minimum, maximum, step] = match;
          const value = Number(defined);
          if (!Number.isFinite(value)) throw new AppError("invalidDefault", match[1]);
          const previous = parameterInfo.get(id);
          const info = {
            id,
            label,
            defined: value,
            minimum: Number(minimum),
            maximum: Number(maximum),
            step: Number(step),
            conflict: false,
          };
          if (!previous) {
            parameters.set(id, value);
            parameterInfo.set(id, info);
          } else if (
            previous.defined !== info.defined ||
            !Object.is(previous.minimum, info.minimum) ||
            !Object.is(previous.maximum, info.maximum) ||
            !Object.is(previous.step, info.step)
          )
            previous.conflict = true;
        }
      }
      get("parameters"); // RetroArch presets can override any declared parameter, independently of this list.
      if (path.endsWith("/Dot-diffusion.glslp")) get("BRT"); // Legacy preset assignment. None of the shipped dependencies binds this uniform.
      for (const key of parameters.keys()) {
        const value = get(key);
        if (value === undefined) continue;
        if (!value.trim() || !Number.isFinite(Number(value))) throw new AppError("invalidOverride", key);
        parameters.set(key, Number(value));
      }
      const textureNames = (get("textures") ?? "")
        .split(";")
        .map((name) => name.trim())
        .filter(Boolean);
      if (textureNames.length > 16 || new Set(textureNames).size !== textureNames.length) {
        throw new AppError("textureCount");
      }
      const textureEntries = textureNames.map((name) => {
        const file = get(name);
        if (!/^[A-Za-z_]\w*$/.test(name) || name === "Texture" || !file?.toLowerCase().endsWith(".png")) {
          throw new AppError("textureName", name);
        }
        return {
          name,
          file: relativeAsset(path, file),
          wrap: parseWrap(get(`${name}_wrap_mode`)),
          linear: flag(`${name}_linear`, true),
          mipmap: flag(`${name}_mipmap`),
        };
      });
      if (config.size) throw new AppError("presetFields", [...config.keys()].join(", "));
      const textures: ShaderTexture[] = [];
      try {
        let pixels = 0;
        for (const { file, ...entry } of textureEntries) {
          const blob = await this.provider.read(file);
          const header = new DataView(await blob.slice(0, 24).arrayBuffer());
          if (
            header.byteLength !== 24 ||
            header.getUint32(0) !== 0x89504e47 ||
            header.getUint32(4) !== 0x0d0a1a0a ||
            header.getUint32(12) !== 0x49484452
          ) {
            throw new AppError("texturePng", file);
          }
          const width = header.getUint32(16),
            height = header.getUint32(20);
          pixels += width * height;
          if (!width || !height || pixels > 16 * 1024 * 1024) throw new AppError("decodedLimit");
          const image = await createImageBitmap(blob, {
            colorSpaceConversion: "none",
            premultiplyAlpha: "none",
            imageOrientation: "none",
          });
          textures.push({ ...entry, image });
        }
        return { passes, parameters, textures, parameterInfo, imported: localImport };
      } catch (error) {
        for (const texture of textures) texture.image.close();
        throw error;
      }
    }

    private source(file: string): Promise<string> {
      const cached = this.sources.get(file);
      if (cached) return cached;
      const text = this.provider
        .read(file)
        .then((blob) => blob.text())
        .catch((error) => {
          this.sources.delete(file);
          throw error;
        });
      this.sources.set(file, text);
      return text;
    }
  }

  let builtIn: ShaderPresetLoader | undefined;
  const descriptions = new Map<Effect, Promise<ShaderPreset>>();

  export function loadEffectPreset(effect: Effect): Promise<ShaderPreset | null> {
    if (effect === original || effect === scanlines) return Promise.resolve(null);
    if (!Object.hasOwn(effectNames, effect)) return Promise.reject(new Error("Shader preset is unavailable"));
    effect = baseEffect(effect);
    const entry = imported.get(effect);
    if (entry) {
      const provider = new ImportedShaderProvider(async (path) => {
        const encoded = await importMessage<string>({
          type: "retrocrt-import-asset",
          id: entry.id,
          path,
          owner: entry.path,
        });
        const binary = atob(encoded);
        return new Blob([Uint8Array.from(binary, (char) => char.charCodeAt(0))]);
      });
      return new ShaderPresetLoader(provider).load(entry.path);
    }
    const recommendation = recommendedPresets.find((item) => item.path === effect);
    const cached = descriptions.get(effect);
    if (cached) return cached;
    if (recommendation) {
      const description = loadEffectPreset(recommendation.base)
        .then((base) => {
          if (!base) throw new AppError("baseMissing");
          return {
            ...base,
            parameters: new Map([...base.parameters, ...Object.entries(recommendation.values)]),
          };
        })
        .catch((error) => {
          descriptions.delete(effect);
          throw error;
        });
      descriptions.set(effect, description);
      return description;
    }
    builtIn ??= new ShaderPresetLoader(
      new BuiltInShaderProvider(extensionApi.runtime.getURL("assets/presets/")),
    );
    const description = builtIn.load(effect).catch((error) => {
      descriptions.delete(effect);
      throw error;
    });
    descriptions.set(effect, description);
    return description;
  }
}
