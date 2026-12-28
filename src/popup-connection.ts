namespace RetroCrt {
  type PopupApi = ReturnType<typeof browserAPI<"popup", PopupPort>>;
  export type PopupUnavailable = "unsupported" | "retry" | "no-tab";
  interface PopupEvents {
    state(playback: PopupPlayback, sessionChanged: boolean): void;
    result(reply: Extract<PopupMessage, { type: "result" }>): void;
    unavailable(reason: PopupUnavailable): void;
  }

  // Only the session identifier is needed here. The entry owns the latest snapshot.
  export function createPopupConnection(api: PopupApi, events: PopupEvents) {
    let port: PopupPort | null = null;
    let session: number | undefined;
    let latestRequestId = 0;
    let timeout: number | undefined;
    let closed = false;

    function detach(): void {
      clearTimeout(timeout);
      const previous = port;
      port = null;
      session = undefined;
      previous?.disconnect();
    }

    async function connect(): Promise<void> {
      if (closed) return;
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      if (closed || port) return;
      const supported = isPlaybackPage(tab?.url);
      if (tab?.url && !supported) {
        events.unavailable("unsupported");
        return;
      }
      if (tab?.id === undefined) {
        events.unavailable(supported ? "retry" : "no-tab");
        return;
      }

      const connection = api.tabs.connect(tab.id, { name: popupPortName, frameId: 0 });
      port = connection;
      timeout = setTimeout(() => {
        if (port !== connection) return;
        detach();
        events.unavailable(supported ? "retry" : "no-tab");
      }, 1800);
      connection.onDisconnect.addListener(() => {
        void api.runtime.lastError;
        if (port !== connection) return;
        clearTimeout(timeout);
        const retry = supported || session !== undefined;
        port = null;
        session = undefined;
        events.unavailable(retry ? "retry" : "no-tab");
      });
      connection.onMessage.addListener((message) => {
        if (port !== connection || !message || typeof message !== "object") return;
        const response = message as PopupMessage;
        if (response.type === "state") {
          clearTimeout(timeout);
          const changed = session !== undefined && session !== response.playback.session;
          if (changed) latestRequestId++;
          session = response.playback.session;
          events.state(response.playback, changed);
        } else if (
          response.type === "result" &&
          session !== undefined &&
          response.requestId === latestRequestId
        ) {
          events.result(response);
        }
      });
    }

    function send(command: PopupAction): boolean {
      if (!port || session === undefined) return false;
      try {
        port.postMessage({ ...command, requestId: ++latestRequestId, session });
        return true;
      } catch {
        return false;
      }
    }

    function close(): void {
      closed = true;
      detach();
    }

    return { connect, send, close };
  }
}
