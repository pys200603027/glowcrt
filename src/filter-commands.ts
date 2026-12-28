namespace RetroCrt {
  export interface FilterSelectionOptions {
    fromBrowser?: boolean;
    confirmed?: boolean;
    reply?: PopupReply;
  }

  interface SelectionHost {
    isCurrentWatch(session: number): boolean;
    dirty(): boolean;
    confirm(next: string, fromBrowser: boolean): boolean;
    cancel(): void;
    apply(next: string): Promise<void>;
    reveal(): boolean;
  }
  // Both entry points use the same draft check. The popup also needs a reply
  // when the in-player confirmation dialog takes over the request.
  export function createFilterCommands(store: StateReader, host: SelectionHost) {
    return function select(
      next: string,
      { fromBrowser = false, confirmed = false, reply }: FilterSelectionOptions = {},
    ): Promise<void> | undefined {
      const state = store.state;
      if (!host.isCurrentWatch(state.watchSession)) {
        reply?.("error", msg("videoChanged"));
        return;
      }
      if (!confirmed && (next !== state.selectedPresetId || state.activeProfile) && host.dirty()) {
        if (reply && !host.reveal()) {
          reply("error", msg("openPlayerFirst"));
          return;
        }
        if (host.confirm(next, fromBrowser)) reply?.("confirm");
        else reply?.("error", msg("videoChanged"));
        return;
      }
      host.cancel();
      if (store.state.saving) {
        reply?.("error", msg("playerBusy"));
        return;
      }
      return host.apply(next);
    };
  }
}
