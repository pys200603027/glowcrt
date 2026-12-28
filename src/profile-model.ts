namespace RetroCrt {
  export const profilePrefix = "profile:";
  export interface DisplayProfile {
    id: string;
    name: string;
    base: string;
    values: Record<string, number>;
    tv: TelevisionSettings;
    favorite: boolean;
  }
  export function readProfile(id: string, value: unknown): DisplayProfile | undefined {
    if (!/^profile:[0-9a-f-]{36}$/.test(id) || !value || typeof value !== "object") return;
    const v = value as Partial<DisplayProfile>;
    const preset = readCustomPreset(v);
    if (!preset || !v.tv || typeof v.tv !== "object") return;
    return { ...preset, id, tv: readTV(v.tv), favorite: v.favorite === true };
  }
}
