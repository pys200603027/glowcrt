namespace RetroCrt {
  export const playbackPreferencesKey = "retrocrtPlaybackPreferences";
  export const playbackMemoryKey = "retrocrtPlaybackMemory";
  export interface PlaybackPreferences {
    strategy: "restore" | "original" | "default";
    defaultPresetId: string | null;
  }
  export interface PlaybackMemory {
    profileId?: string;
    enabled: boolean;
    selectedPresetId: string | null;
  }
  export function readPlaybackPreferences(value: unknown): PlaybackPreferences {
    const data = value as Partial<PlaybackPreferences> | null;
    return {
      strategy: data?.strategy === "original" || data?.strategy === "default" ? data.strategy : "restore",
      defaultPresetId: typeof data?.defaultPresetId === "string" ? data.defaultPresetId : null,
    };
  }
  export function readPlaybackMemory(value: unknown): PlaybackMemory {
    const data = value as Partial<PlaybackMemory> | null;
    return {
      profileId: typeof data?.profileId === "string" ? data.profileId : undefined,
      enabled: data?.enabled === true,
      selectedPresetId: typeof data?.selectedPresetId === "string" ? data.selectedPresetId : null,
    };
  }
  export function watchKey(href: string): string {
    const url = new URL(href);
    return url.pathname.replace(/\/+$/, "") + "?p=" + (url.searchParams.get("p") || "1");
  }
}
