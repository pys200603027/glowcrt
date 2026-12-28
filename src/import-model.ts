namespace RetroCrt {
  export const importLimits = {
    files: 2048,
    presets: 128,
    archive: 32 * 1024 ** 2,
    file: 4 * 1024 ** 2,
    expanded: 64 * 1024 ** 2,
    packs: 24,
    library: 256 * 1024 ** 2,
    path: 512,
  };
  export const importRevision = "retrocrtImportRevision";
  export const importStates = [
    "Ready",
    "Unsupported",
    "Missing Dependency",
    "Compile Failed",
    "Runtime Failed",
  ] as const;
  export type ImportState = (typeof importStates)[number];
  export interface ImportPreset {
    path: string;
    state: ImportState;
    detail: Message | string;
    management?: "disabled" | "deleted";
    passes?: number;
    textures?: number;
  }
  export interface ImportPack {
    id: string;
    name: string;
    enabled: boolean;
    bytes: number;
    fingerprint?: string;
    presets: ImportPreset[];
    notices: string[];
  }
  export type ImportRequest =
    | { type: "retrocrt-import-list" | "retrocrt-import-open" }
    | { type: "retrocrt-import-asset"; id: string; path: string; owner: string }
    | {
        type: "retrocrt-import-result";
        id: string;
        path: string;
        state: "Ready" | "Compile Failed" | "Runtime Failed";
        detail: Message;
      };
  export type ImportReply<T> = { value: T } | { error: Message };

  export const importPresetId = (id: string, path: string): string => `imported:${id}:${path}`;
  export const importPresetName = (path: string): string => path.split("/").at(-1)!.slice(0, -6);
  export function importPresetEnabled(preset: ImportPreset): boolean {
    return preset.management === undefined && preset.passes !== undefined;
  }

  export function importPath(path: string): string {
    const value = path.replace(/\\/g, "/").normalize("NFC");
    const parts = value.split("/");
    if (
      value.length > importLimits.path ||
      /[:\u0000-\u001f\u007f]/.test(value) ||
      parts.some((part) => !part || part === "." || part === "..")
    ) {
      throw new AppError("invalidPath", value.slice(0, 120));
    }
    return value;
  }

  export function importAsset(path: string): boolean {
    return /\.(?:glslp|glsl|png)$/i.test(path);
  }
  export function importNotice(path: string): boolean {
    return /(?:^|\/)(?:licen[cs]e|copying|notice)(?:[._ -][^/]*)?$/i.test(path);
  }
  export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
}
