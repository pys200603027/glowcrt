namespace RetroCrt {
  // The OSD and split handle use the same video opening as the player layout.
  export function createPlayerDisplay(
    store: StateReader,
    view: PlayerView,
    watch: Pick<WatchContext, "key" | "suspended">,
    comparison: Pick<Comparison, "move" | "fraction" | "splitActive">,
    host: {
      video(): HTMLVideoElement | null;
      renderer(): DisplaySurface | null;
      page(): PanelPage;
      refreshAndSchedule(): void;
      connected(): boolean;
      sampling(): boolean;
    },
  ) {
    const osd = new TVDisplay(() => ({
      video: host.video(),
      renderer: host.renderer(),
      watch: watch.key,
      settings: store.state.televisionSettings,
      busy: !view.picker.hidden || host.connected(),
      quiet: watch.suspended || store.state.comparing || host.sampling() || !!store.state.pausedEffects,
    }));
    const layout = createPlayerLayout(view, {
      refreshAndSchedule: host.refreshAndSchedule,
      updateLine: splitHandle(view.portal, comparison.move),
      requestOSD: () => osd.request(),
      page: host.page,
      glass: () => {
        const video = host.video();
        return video && screenRect(video, host.renderer());
      },
      opening: () => (comparison.splitActive() ? (host.renderer()?.opening() ?? null) : null),
      fraction: () => comparison.fraction,
    });
    return { osd, layout, removeDisplay: () => osd.dispose(!watch.suspended) };
  }
}
