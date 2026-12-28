namespace RetroCrt {
  export interface PresetEntry {
    path: string;
    name: string;
    group: string;
    source: "System" | "Built-in Libretro" | "Imported" | "GlowCRT Original" | "Recommended" | "Custom";
    displayName?: string;
    description?: string;
    tags?: readonly string[];
  }

  export const systemScanlines: PresetEntry = {
    path: "scanlines",
    name: "Scanlines",
    displayName: RetroCrt.uiLabels.classicScanlines,
    group: RetroCrt.uiLabels.systemEffect,
    source: "System",
    description: RetroCrt.uiLabels.scanlinesDescription,
    tags: [RetroCrt.uiLabels.tagLines, RetroCrt.uiLabels.tagRetro, RetroCrt.uiLabels.tagLight],
  };

  export const builtInPresets: readonly PresetEntry[] = [
    {
      path: "original/classic.glslp",
      name: "Classic TV",
      displayName: RetroCrt.uiLabels.classicTV,
      group: "GlowCRT",
      source: "GlowCRT Original",
      description: RetroCrt.uiLabels.classicDescription,
      tags: [
        RetroCrt.uiLabels.tagAnimation,
        RetroCrt.uiLabels.tagTV,
        "R3",
        "Video",
        RetroCrt.uiLabels.tagGame,
      ],
    },
    {
      path: "original/studio.glslp",
      name: "Studio Monitor",
      displayName: RetroCrt.uiLabels.studioMonitor,
      group: "GlowCRT",
      source: "GlowCRT Original",
      description: RetroCrt.uiLabels.studioDescription,
      tags: [RetroCrt.uiLabels.tagMonitor, "HUD", "R3", "Video", RetroCrt.uiLabels.tagGame],
    },
  ];

  interface RecommendedPreset extends PresetEntry {
    base: string;
    values: Readonly<Record<string, number>>;
  }

  export const recommendedPresets: readonly RecommendedPreset[] = [];
}

namespace RetroCrt {
  export function presetTitle(entry: PresetEntry): string {
    if (english() || entry.source === "Custom" || entry.source === "Imported") return entry.name;
    return chineseUI(
      entry.displayName ?? (entry.path === "original" ? RetroCrt.uiLabels.original : entry.name),
    );
  }

  export function presetSubtitle(entry: PresetEntry): string {
    return bilingual() && entry.name !== presetTitle(entry) ? entry.name : "";
  }

  export function presetDescription(entry: PresetEntry): string {
    return copy(
      entry.description ?? (entry.path === "original" ? RetroCrt.uiLabels.originalDescription : ""),
    );
  }

  export function englishPresetDescription(entry: PresetEntry): string {
    return (
      englishCopy[
        entry.description ?? (entry.path === "original" ? RetroCrt.uiLabels.originalDescription : "")
      ] ?? ""
    );
  }
}
