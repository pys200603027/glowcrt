namespace RetroCrt {
  type ParameterChoice = { value: number; zh: string; en: string };

  export interface ParameterPresentation {
    title: string;
    description: string;
    direction?: string;
    unit?: "percent" | "multiplier";
    control?: "boolean" | readonly ParameterChoice[];
    choices?: readonly ParameterChoice[];
    basic?: boolean;
    warning?: string;
  }

  const presentation: Readonly<Record<string, Readonly<Record<string, ParameterPresentation>>>> = {
    "original/classic.glslp": {
      RC_READ: {
        title: RetroCrt.uiLabels.textProtection,
        description: RetroCrt.uiLabels.textProtectionHint,
        unit: "percent",
        basic: true,
      },
      RC_SOFT: {
        title: RetroCrt.uiLabels.signalSoftness,
        description: RetroCrt.uiLabels.signalSoftnessHint,
        unit: "percent",
        basic: true,
      },
      RC_BOW: {
        title: RetroCrt.uiLabels.curvature,
        description: RetroCrt.uiLabels.curvatureHint,
        unit: "percent",
        basic: false,
      },
      RC_LINES: {
        title: RetroCrt.uiLabels.scanlines,
        description: RetroCrt.uiLabels.scanlinesHint,
        unit: "percent",
        basic: true,
      },
      RC_MASK: {
        title: RetroCrt.uiLabels.maskStrength,
        description: RetroCrt.uiLabels.maskStrengthHint,
        unit: "percent",
        basic: false,
      },
      RC_GLOW: {
        title: RetroCrt.uiLabels.glow,
        description: RetroCrt.uiLabels.glowHint,
        unit: "percent",
        basic: false,
      },
      RC_TINT: {
        title: RetroCrt.uiLabels.tone,
        description: RetroCrt.uiLabels.toneHint,
        unit: "percent",
        basic: false,
      },
      RC_GAIN: {
        title: RetroCrt.uiLabels.brightness,
        description: RetroCrt.uiLabels.brightnessHint,
        unit: "percent",
        basic: false,
      },
      RC_DENSITY: {
        title: RetroCrt.uiLabels.lineDensity,
        description: RetroCrt.uiLabels.lineDensityHint,
        unit: "percent",
        basic: false,
      },
    },
    "original/studio.glslp": {
      RC_READ: {
        title: RetroCrt.uiLabels.textProtection,
        description: RetroCrt.uiLabels.textProtectionHint,
        unit: "percent",
        basic: true,
      },
      RC_FOCUS: {
        title: RetroCrt.uiLabels.pixelFocus,
        description: RetroCrt.uiLabels.pixelFocusHint,
        unit: "percent",
        basic: true,
      },
      RC_BOW: {
        title: RetroCrt.uiLabels.curvature,
        description: RetroCrt.uiLabels.curvatureHint,
        unit: "percent",
        basic: false,
      },
      RC_LINES: {
        title: RetroCrt.uiLabels.scanlines,
        description: RetroCrt.uiLabels.scanlinesHint,
        unit: "percent",
        basic: true,
      },
      RC_MASK: {
        title: RetroCrt.uiLabels.maskStrength,
        description: RetroCrt.uiLabels.maskStrengthHint,
        unit: "percent",
        basic: false,
      },
      RC_GLOW: {
        title: RetroCrt.uiLabels.glow,
        description: RetroCrt.uiLabels.glowHint,
        unit: "percent",
        basic: false,
      },
      RC_TINT: {
        title: RetroCrt.uiLabels.tone,
        description: RetroCrt.uiLabels.toneHint,
        unit: "percent",
        basic: false,
      },
      RC_GAIN: {
        title: RetroCrt.uiLabels.brightness,
        description: RetroCrt.uiLabels.brightnessHint,
        unit: "percent",
        basic: false,
      },
      RC_DENSITY: {
        title: RetroCrt.uiLabels.lineDensity,
        description: RetroCrt.uiLabels.lineDensityHint,
        unit: "percent",
        basic: false,
      },
    },
    scanlines: {
      rc_line_depth: {
        title: RetroCrt.uiLabels.scanlineDepth,
        description: RetroCrt.uiLabels.scanlineDepthHint,
        unit: "percent",
        basic: true,
      },
    },
  };

  export function parameterShader(id: string): string {
    const base = baseEffect(id);
    return recommendedPresets.find((item) => item.path === base)?.base ?? base;
  }

  export function parameterPresentation(effect: string, id: string): ParameterPresentation | undefined {
    const entries = presentation[parameterShader(effect)];
    return entries && Object.hasOwn(entries, id) ? entries[id] : undefined;
  }

  export function basicParameterIds(effect: string): string[] {
    return Object.entries(presentation[parameterShader(effect)] ?? {})
      .filter(([, entry]) => entry.basic)
      .map(([id]) => id);
  }

  // Display guidance only. A missing rule means no extra condition has been
  // established, not that a uniform is necessarily active on every GPU.
  export function parameterGuide(effect: string, id: string) {
    const meta = parameterPresentation(effect, id);
    if (!meta) return "";
    const advice = meta.warning
      ? RetroCrt.translate("useCare")
      : meta.basic
        ? RetroCrt.translate("recommended")
        : RetroCrt.translate("advancedHelp");
    return advice;
  }

  export function parameterDisplay(effect: string, id: string, originalLabel: string) {
    const meta = parameterPresentation(effect, id);
    return {
      originalLabel,
      guide: parameterGuide(effect, id),
      title: meta && !english() ? chineseUI(meta.title) : originalLabel,
      subtitle: meta && bilingual() && meta.title !== originalLabel ? originalLabel : "",
      description: meta ? copy(meta.description) : "",
    };
  }

  export function parameterChoiceLabel(choice: ParameterChoice): string {
    return `${bilingual() ? `${choice.zh} / ${choice.en}` : t(choice.zh, choice.en)} (${choice.value})`;
  }

  export function parameterChoices(meta?: ParameterPresentation): readonly ParameterChoice[] {
    return meta?.choices ?? (Array.isArray(meta?.control) ? meta.control : []);
  }

  export function parameterKeywords(effect: string, id: string, originalLabel: string): string[] {
    const meta = parameterPresentation(effect, id);
    if (!meta) return [id, originalLabel];
    const terms = [meta.title, meta.description, ...parameterChoices(meta).map((choice) => choice.zh)];
    return [
      id,
      originalLabel,
      ...terms,
      ...terms.map(traditional),
      englishCopy[meta.description] ?? "",
      ...parameterChoices(meta).map((choice) => choice.en),
    ];
  }

  export function parameterSearchTerms(effect: string): string {
    const base = parameterShader(effect);
    return (builtInParameters[base] ?? [])
      .flatMap(([id, label]) => parameterKeywords(effect, id, label))
      .join(" ");
  }

  export function parameterGroup(effect: string, id: string): string {
    if (parameterPresentation(effect, id)?.basic) return RetroCrt.uiLabels.commonParameters;
    return RetroCrt.uiLabels.otherParameters;
  }

  export function presetSearchTerms(entry: PresetEntry): string[] {
    return [
      entry.displayName ?? "",
      entry.name,
      presetOriginalName(entry),
      entry.description ?? "",
      englishPresetDescription(entry),
      presetSource(entry),
      presetSource(entry, true),
      parameterSearchTerms(entry.path),
      ...(entry.tags ?? []),
      ...[entry.displayName ?? "", entry.description ?? "", ...(entry.tags ?? [])].map(traditional),
    ];
  }

  export function parameterText(value: number, meta?: ParameterPresentation): string {
    return parameterFieldValue(value, meta) + parameterSuffix(meta);
  }

  export function parameterSuffix(meta?: ParameterPresentation): string {
    return meta?.unit === "percent" ? "%" : meta?.unit === "multiplier" ? "×" : "";
  }

  export function parameterFieldValue(value: number, meta?: ParameterPresentation): string {
    if (meta?.unit !== "percent") return String(value);
    // Shift the decimal exponent without multiplying the binary representation.
    const [mantissa, exponent = "0"] = String(value).split("e");
    return String(Number(`${mantissa}e${Number(exponent) + 2}`));
  }

  export function parseParameterField(
    text: string,
    parameter: ShaderParameter,
    meta?: ParameterPresentation,
  ): number | undefined {
    const suffix = parameterSuffix(meta);
    const input = text.trim();
    const decimal = suffix && input.endsWith(suffix) ? input.slice(0, -suffix.length).trim() : input;
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(decimal)) return;
    const [mantissa, exponent = "0"] = decimal.toLowerCase().split("e");
    const value = suffix === "%" ? Number(`${mantissa}e${Number(exponent) - 2}`) : Number(decimal);
    if (!parameterInRange(parameter, value) || (value === 0 && /[1-9]/.test(mantissa))) return;
    const steps = (value - parameter.minimum) / parameter.step;
    const tolerance = Math.max(1e-8, Number.EPSILON * Math.abs(steps) * 8);
    if (Number.isFinite(steps) && Math.abs(steps - Math.round(steps)) <= tolerance) return value;
    return undefined;
  }
}
