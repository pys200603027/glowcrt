namespace RetroCrt {
  // Only low-frequency state shared by the commands and views. Never store a frame, DOM node or GPU resource.
  export interface PlaybackState {
    // The selected preset survives power-off. The requested ID may differ during loading.
    // Whether a frame is actually visible belongs to the renderer.
    selectedPresetId: string;
    requestedPresetId: string;
    selectionEpoch: number;
    watchSession: number;
    readyWatch: number;

    comparing: boolean;
    playbackEnabled: boolean;
    // Master pause remembers power only, never a copy of the edits.
    pausedEffects: Readonly<{ filter: boolean; bezel: boolean }> | null;
    blocked: boolean;
    presentedStatus: OutputStatus;
    televisionSettings: TelevisionSettings;

    parameterValues: ReadonlyMap<string, number>;
    saving: boolean;
    favorites: ReadonlySet<string>;
    favoritesReady: boolean;

    profiles: ReadonlyMap<string, DisplayProfile>;
    activeProfile: DisplayProfile | undefined;
    profileDefault: string | null;
    profileBusy: boolean;
    profileMessage: Message | null;
  }

  type Subscriber = (current: Readonly<PlaybackState>, previous: Readonly<PlaybackState>) => void;

  export function profilesBusy(state: Readonly<PlaybackState>, locked: boolean) {
    return state.profileBusy || state.saving || locked || state.requestedPresetId !== state.selectedPresetId;
  }

  export class PlaybackStore {
    private current: Readonly<PlaybackState>;
    private readonly subscribers = new Set<Subscriber>();
    private scheduled = false;

    constructor(originalId: string, defaults: TelevisionSettings) {
      this.current = Object.freeze({
        selectedPresetId: originalId,
        requestedPresetId: originalId,
        selectionEpoch: 0,
        watchSession: 0,
        readyWatch: -1,
        comparing: false,
        playbackEnabled: false,
        pausedEffects: null,
        blocked: false,
        presentedStatus: "off",
        televisionSettings: { ...defaults },
        parameterValues: new Map<string, number>(),
        saving: false,
        favorites: new Set<string>(),
        favoritesReady: false,
        profiles: new Map<string, DisplayProfile>(),
        activeProfile: undefined,
        profileDefault: null,
        profileBusy: false,
        profileMessage: null,
      });
    }

    get state() {
      return this.current;
    }

    subscribe(fn: Subscriber) {
      this.subscribers.add(fn);
      return () => this.subscribers.delete(fn);
    }

    // Commit synchronously so epochs and draft reference checks never read stale state.
    // Notify once per turn so views cannot observe a half-applied switch.
    patch(delta: Partial<PlaybackState>) {
      const before = this.current;
      if (
        !Object.keys(delta).some(
          (k) => !Object.is(before[k as keyof PlaybackState], delta[k as keyof PlaybackState]),
        )
      )
        return;
      this.current = Object.freeze({ ...before, ...delta });
      if (this.scheduled || !this.subscribers.size) return;
      this.scheduled = true;
      queueMicrotask(() => {
        this.scheduled = false;
        const next = this.current;
        for (const fn of this.subscribers) fn(next, before);
      });
    }

    nextSession() {
      const watchSession = this.current.watchSession + 1;
      this.patch({ watchSession });
      return watchSession;
    }

    nextSelection() {
      const selectionEpoch = this.current.selectionEpoch + 1;
      this.patch({ selectionEpoch });
      return selectionEpoch;
    }

    setFavorite(id: string, saved: boolean) {
      if (this.current.favorites.has(id) === saved) return;
      const favorites = new Set(this.current.favorites);
      if (saved) favorites.add(id);
      else favorites.delete(id);
      this.patch({ favorites });
    }

    setProfile(id: string, record: DisplayProfile | undefined) {
      const profiles = new Map(this.current.profiles);
      if (record) profiles.set(id, record);
      else profiles.delete(id);
      this.patch({ profiles });
    }
  }
}
