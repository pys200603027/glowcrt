namespace RetroCrt {
  interface SettingsHost {
    importedChanged(): void;
    updateCustom(id: string, value: unknown): void;
    updateProfile(id: string, value: unknown): void;
    ready(): void;
  }
  export function watchPlaybackPreferences(
    store: PlaybackStore,
    preferences: Preferences,
    events: typeof extensionApi.storage.onChanged,
    display: DisplayMemory,
    host: SettingsHost,
  ) {
    // A change event can arrive before the first read resolves.
    const touched = new Set<string>();
    events.addListener((changes, area) => {
      if (area !== "local") return;
      if (Object.hasOwn(changes, importRevision)) host.importedChanged();
      let favorites: Set<string> | undefined;
      for (const [key, { newValue: value }] of Object.entries(changes)) {
        display.receive(key, value);
        if (key.startsWith(profilePrefix)) host.updateProfile(key, value);
        if (key === playbackPreferencesKey) {
          const pref = readPlaybackPreferences(value);
          store.patch({ profileDefault: pref.strategy === "default" ? pref.defaultPresetId : null });
        }
        if (!key.startsWith(customPrefix) && !key.startsWith(favoritePrefix)) continue;
        if (!store.state.favoritesReady) touched.add(key);
        if (key.startsWith(customPrefix)) {
          host.updateCustom(key.slice(customPrefix.length), value);
        } else {
          const id = key.slice(favoritePrefix.length);
          if ((favorites ?? store.state.favorites).has(id) === (value === true)) continue;
          favorites ??= new Set(store.state.favorites);
          if (value === true) favorites.add(id);
          else favorites.delete(id);
        }
      }
      if (favorites) store.patch({ favorites });
    });
    return preferences.readAll().then((items) => {
      const favorites = new Set(store.state.favorites);
      for (const [key, value] of Object.entries(items)) {
        if (touched.has(key)) continue;
        display.receive(key, value, true);
        if (key.startsWith(customPrefix)) host.updateCustom(key.slice(customPrefix.length), value);
        if (key.startsWith(favoritePrefix) && value === true) favorites.add(key.slice(favoritePrefix.length));
      }
      store.patch({ favorites, favoritesReady: true });
      touched.clear();
      host.ready();
    });
  }

  export function startupPreferences(data: Record<string, unknown>) {
    const prefs = readPlaybackPreferences(data[playbackPreferencesKey]);
    const memory = readPlaybackMemory(data[playbackMemoryKey]);
    const profiles = new Map<string, DisplayProfile>();
    for (const [id, value] of Object.entries(data)) {
      if (!id.startsWith(profilePrefix)) continue;
      const record = readProfile(id, value);
      if (record) profiles.set(id, record);
    }
    return { prefs, memory, profiles };
  }
}
