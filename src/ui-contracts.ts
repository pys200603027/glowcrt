namespace RetroCrt {
  // Data shared by presenters and controls. No view or DOM dependencies.
  export interface ParameterRow {
    id: string;
    title: string;
    subtitle: string;
    originalLabel: string;
    group: string;
    basic: boolean;
    minimum: number;
    maximum: number;
    step: number;
    details: string;
    guide: string;
    keywords: string[];
    hint: string;
    warning: string;
    unavailable: string;
    description: string;
    control: "number" | "boolean" | "enum" | null;
    options: { value: number; label: string }[];
    value: number;
    field: string;
    unit: string;
    resettable: boolean;
  }

  export interface ParameterEditorState {
    source: string;
    epoch: number;
    heading: string;
    rows: ParameterRow[];
    empty: string;
    scene?: "window" | "full";
    writing?: boolean;
    original?: boolean;
    dirty: boolean;
    notice: string;
    enabled: boolean;
    custom: boolean;
    saving: boolean;
    canSave: boolean;
    customReady: boolean;
  }
  export type ParameterEdit =
    | { kind: "value"; id: string; value: number }
    | { kind: "text"; id: string; text: string }
    | { kind: "single-reset"; id: string }
    | { kind: "preview" | "recommend" | "reset" | "save" | "rename" | "delete" };

  export type ProfileAction = {
    action: "profile";
    op: "save" | "apply" | "rename" | "delete" | "favorite" | "default";
    id?: string;
    name?: string;
  };
  export interface ProfileState {
    current: string;
    busy: boolean;
    message: string;
    rows: {
      id: string;
      name: string;
      summary: string;
      available: boolean;
      selected: boolean;
      favorite: boolean;
      startup: boolean;
    }[];
  }

  export type MenuState = Pick<PopupPlayback, "enabled" | "phase" | "bezelState" | "television"> & {
    position: string;
    imported: boolean;
    name: string;
    paused: boolean;
    locked: boolean;
    dirty: boolean;
    hasFilters: boolean;
    notice?: string;
  };

  export type PanelPage = "profiles" | "home" | "browse" | "adjust" | "bezel" | "confirm";
}
