namespace RetroCrt {
  export const popupPortName = "retrocrt-active-playback";
  export interface PopupFilter {
    source: "builtin" | "imported" | "custom";
    id: string;
    title: string;
    subtitle: string;
    detail: string;
    description: string;
    search: string;
  }
  export interface PopupPlayback {
    profiles: ProfileState;
    session: number;
    phase: "waiting" | "applying" | "on" | "off" | "fallback" | "comparison";
    enabled: boolean;
    selected: PopupFilter | null;
    requestedId: string | null;
    appliedId: string | null;
    bezel: boolean;
    bezelApplied: boolean;
    television: TelevisionSettings;
    bezelState: "off" | "applied" | "waiting" | "omitted" | "failed" | "compare";
    reflection: boolean;
    reflectionStrength: number;
    editor: ParameterEditorState;
    presets: PopupFilter[];
    favorites: string[];
    sample: { mode: SampleMode; segment: string; status: Message; interrupted: boolean };
    locked: boolean;
    saving: boolean;
    comparison: boolean;
  }
  export const sampleModes = ["720/30", "1080/30", "1080/60"] as const;
  export type SampleMode = (typeof sampleModes)[number];
  export type SampleOperation =
    "configure" | "smoke" | "comparison" | "stability" | "inspect" | "stop" | "export";
  export type PopupAction =
    | ProfileAction
    | { action: "power" | "bezel"; enabled: boolean }
    | { action: "select" | "favorite"; id: string }
    | { action: "compare" | "television-reset" | "toggle-effects" }
    | { action: "step"; direction: -1 | 1 }
    | ({ action: "optic" } & TVEdit)
    | { action: "parameter"; source: string; epoch: number; edit: ParameterEdit; name?: string }
    | { action: "sample"; operation: SampleOperation; mode: SampleMode; segment: string };
  export type PopupCommand = PopupAction & { session: number; requestId: number };
  export type PopupMessage =
    | { type: "state"; playback: PopupPlayback }
    | { type: "result"; requestId: number; outcome: "done" | "confirm" | "error"; message?: Message };
  export interface PopupPort {
    name: string;
    sender?: { id?: string; url?: string };
    postMessage(message: PopupMessage | PopupCommand): void;
    disconnect(): void;
    onDisconnect: { addListener(listener: () => void): void };
    onMessage: { addListener(listener: (message: unknown) => void): void };
  }
}
