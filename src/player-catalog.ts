namespace RetroCrt {
  // Read live entries: import and storage notifications can change the registry in place.
  export function createPlayerCatalog() {
    function updateCustom(id: string, value: unknown) {
      if (!/^custom:[\da-f-]{36}$/.test(id)) return false;
      const config = readCustomPreset(value);
      if (config) customPresets.set(id, config);
      else customPresets.delete(id);
      updateCustomEffects();
      return true;
    }
    return {
      available: (id: string) => Object.hasOwn(effectNames, id),
      name: (id: string) => effectNames[id],
      fallbackId: () => defaultPreset,
      entries: (): readonly PresetEntry[] => effects,
      base: baseEffect,
      custom: (id: string) => customPresets.get(id),
      updateCustom,
      replaceImports: updateImportedEffects,
      fetchPacks: () => importMessage<ImportPack[]>({ type: "retrocrt-import-list" }),
      loadEffectPreset,
      report: reportImportedEffect,
    };
  }
  export type PlayerCatalog = ReturnType<typeof createPlayerCatalog>;
}
