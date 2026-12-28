namespace RetroCrt {
  // Narrow local storage adapter shared by the active tab and settings page.
  // Import blobs (IndexedDB) and the backup transaction have distinct lifetimes.
  export const tunePrefix = "retrocrtDisplay:";
  export class Preferences {
    constructor(private readonly local: typeof extensionApi.storage.local) {}
    readAll() {
      return this.local.get(null);
    }
    readTelevision() {
      return this.local.get("retrocrtTelevision");
    }
    saveTelevision(tv: TelevisionSettings) {
      return this.local.set({ retrocrtTelevision: tv });
    }
    savePlayback(value: PlaybackPreferences) {
      return this.local.set({ [playbackPreferencesKey]: value });
    }
    saveMemory(value: PlaybackMemory) {
      return this.local.set({ [playbackMemoryKey]: value });
    }
    saveDeveloper(active: boolean) {
      return this.local.set({ [developerKey]: active });
    }
    setFavorite(id: string, active: boolean) {
      const key = favoritePrefix + id;
      return active ? this.local.set({ [key]: true }) : this.local.remove(key);
    }
    async readCustom(id: string) {
      const key = customPrefix + id;
      return readCustomPreset((await this.local.get(key))[key]);
    }
    saveCustom(id: string, item: CustomPreset) {
      return this.local.set({ [customPrefix + id]: item });
    }
    deleteCustom(id: string) {
      return this.local.remove(customPrefix + id);
    }
    saveProfile(item: DisplayProfile) {
      return this.local.set({ [item.id]: item });
    }
    async deleteProfile(id: string) {
      const saved = readPlaybackPreferences(
        (await this.local.get(playbackPreferencesKey))[playbackPreferencesKey],
      );
      if (saved.defaultPresetId === id)
        await this.savePlayback({
          strategy: saved.strategy === "default" ? "original" : saved.strategy,
          defaultPresetId: null,
        });
      await this.local.remove(id);
    }
    saveTuning(key: string, values: Record<string, number>) {
      if (!key.startsWith(tunePrefix)) throw new Error("Invalid display tuning key");
      return this.local.set({ [key]: values });
    }
    notifyImports() {
      return this.local.set({ [importRevision]: crypto.randomUUID() });
    }
  }
}
