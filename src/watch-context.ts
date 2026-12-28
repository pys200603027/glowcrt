namespace RetroCrt {
  // A tab can stay alive while its route, media element and BFCache lifetime change.
  export function createWatchContext(
    store: Pick<PlaybackStore, "state" | "nextSession">,
    readKey: () => string,
  ) {
    let currentWatchKey = readKey();
    let suspended = false;
    let ready = false;
    function isCurrentWatch(session: number) {
      return !suspended && session === store.state.watchSession && currentWatchKey === readKey();
    }
    return {
      get key() {
        return currentWatchKey;
      },
      get suspended() {
        return suspended;
      },
      get ready() {
        return ready;
      },
      isCurrentWatch,
      routeChanged: () => ready && currentWatchKey !== readKey(),
      markReady() {
        ready = true;
        currentWatchKey = readKey();
      },
      begin() {
        currentWatchKey = readKey();
        return store.nextSession();
      },
      suspend() {
        suspended = true;
        store.nextSession();
      },
      resume() {
        suspended = false;
      },
    };
  }
  export type WatchContext = ReturnType<typeof createWatchContext>;
  export type WatchReader = Pick<WatchContext, "isCurrentWatch" | "suspended" | "ready" | "key">;
  export function reportActionError(error: unknown) {
    console.warn(logPrefix, "player-action-failed", { error });
  }
}
