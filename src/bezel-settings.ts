namespace RetroCrt {
  // Persist the stable key, never the select index or the GPU material number.
  export const cabinetThemes = {
    classic: { label: RetroCrt.uiLabels.classicTV, face: 0, housing: "#454440" },
    monitor: { label: RetroCrt.uiLabels.monitor, face: 1, housing: "#454e56" },
    ivory: { label: RetroCrt.uiLabels.ivory, face: 2, housing: "#cec5b2" },
    macbook: { label: RetroCrt.uiLabels.graphite, face: 3, housing: "#1b1c20" },
  } as const;
  export type CabinetId = keyof typeof cabinetThemes;

  export interface TelevisionSettings {
    cabinet: CabinetId;
    linked: boolean;
    wear: boolean;
    osdStation: boolean;
    osdArt: "bili" | "leopard";
    osdPlacement: "left" | "right" | "fly";
    osdClock: boolean;
    osdTime: "brief" | "always" | "cabinet";
    osdChannel: boolean;
    osdTransport: boolean;
    snow: boolean;
    snowStyle: "classic" | "rolling";
    bezel: boolean;
    layout: "adaptive" | "immersive";
    reflection: boolean;
    strength: number;
    specular: number;
    diffuse: number;
    softness: number;
    highlight: number;
    glare: boolean;
    glareStyle: "window" | "soft";
    glareStrength: number;
    glareX: number;
    glareY: number;
  }

  // 50 is unity gain for the approved specular/diffuse mix.
  export const televisionDefaults: Readonly<TelevisionSettings> = Object.freeze({
    osdStation: true,
    osdArt: "leopard",
    osdPlacement: "fly",
    osdClock: false,
    osdTime: "brief",
    osdChannel: false,
    osdTransport: true,
    bezel: false,
    linked: true,
    wear: false,
    cabinet: "classic",
    snow: true,
    snowStyle: "classic",
    layout: "immersive",
    reflection: true,
    strength: 50,
    specular: 56,
    diffuse: 60,
    softness: 44,
    highlight: 92,
    glare: false,
    glareStyle: "window",
    glareStrength: 23,
    glareX: 79,
    glareY: 20,
  });

  export type TVKey = keyof TelevisionSettings;
  export type TVEdit = { [K in TVKey]: { key: K; value: TelevisionSettings[K] } }[TVKey];
  type Choices = {
    [K in TVKey as TelevisionSettings[K] extends string ? K : never]: Record<
      Extract<TelevisionSettings[K], string>,
      string
    >;
  };
  // Object order is also the order on the remote. Persist the key, never the index.
  export const tvChoices = {
    cabinet: Object.fromEntries(
      Object.entries(cabinetThemes).map(([id, theme]) => [id, theme.label]),
    ) as Record<CabinetId, string>,
    layout: { adaptive: RetroCrt.uiLabels.adaptive, immersive: RetroCrt.uiLabels.immersive },
    osdArt: { bili: RetroCrt.uiLabels.retroStation, leopard: RetroCrt.uiLabels.triplePlay },
    osdPlacement: {
      left: RetroCrt.uiLabels.topLeft,
      right: RetroCrt.uiLabels.topRight,
      fly: RetroCrt.uiLabels.flyAfterPlayback,
    },
    osdTime: {
      brief: RetroCrt.uiLabels.hourly,
      always: RetroCrt.uiLabels.alwaysFullscreen,
      cabinet: RetroCrt.uiLabels.cabinetFirst,
    },
    snowStyle: { classic: RetroCrt.uiLabels.classicSnow, rolling: RetroCrt.uiLabels.rollingSnow },
    glareStyle: { window: RetroCrt.uiLabels.windowGlare, soft: RetroCrt.uiLabels.softGlare },
  } satisfies Choices;
  export function nextTVChoice<K extends keyof Choices>(
    key: K,
    value: TelevisionSettings[K],
    delta: number,
  ): TelevisionSettings[K] {
    const keys = Object.keys(tvChoices[key]);
    return keys[(keys.indexOf(String(value)) + delta + keys.length) % keys.length] as TelevisionSettings[K];
  }
  export function isTVKey(key: unknown): key is TVKey {
    return typeof key === "string" && Object.hasOwn(televisionDefaults, key);
  }
  export function optionsFor(key: TVKey): Record<string, string> | undefined {
    return Object.hasOwn(tvChoices, key) ? tvChoices[key as keyof Choices] : undefined;
  }
  export function isTVEdit(edit: { key: unknown; value: unknown }): edit is TVEdit {
    const { key, value } = edit;
    if (!isTVKey(key)) return false;
    const choices = optionsFor(key);
    if (choices) return typeof value === "string" && Object.hasOwn(choices, value);
    if (typeof televisionDefaults[key] === "boolean") return typeof value === "boolean";
    return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100;
  }
  export function tvDisabled(key: TVKey, settings: TelevisionSettings, disabled: boolean) {
    return (
      disabled ||
      (key === "snowStyle" && !settings.snow) ||
      ((key === "osdArt" || key === "osdPlacement") && !settings.osdStation) ||
      (key === "osdTime" && !settings.osdClock) ||
      (!key.startsWith("osd") &&
        key !== "bezel" &&
        key !== "linked" &&
        key !== "snow" &&
        key !== "snowStyle" &&
        !settings.bezel) ||
      (["strength", "specular", "diffuse", "softness"].includes(key) && !settings.reflection) ||
      (key !== "glare" && key.startsWith("glare") && !settings.glare)
    );
  }
  export function readTV(data: Partial<TelevisionSettings>): TelevisionSettings {
    const result = { ...televisionDefaults };
    for (const key of Object.keys(result)) {
      if (!isTVKey(key)) continue;
      const edit = { key, value: data[key] };
      if (isTVEdit(edit)) Object.assign(result, { [key]: edit.value });
    }
    return result;
  }
}
