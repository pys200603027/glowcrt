namespace RetroCrt {
  /** One port set per player. Snapshot state belongs to the host, never to the port. */
  export class PopupBridge {
    private ports = new Set<PopupPort>();
    private queued = false;
    private published = "";

    constructor(
      private snapshot: () => PopupPlayback,
      private host: PopupHost,
    ) {}

    get connected() {
      return this.ports.size > 0;
    }

    queue() {
      if (!this.connected || this.queued) return;
      this.queued = true;
      queueMicrotask(() => {
        this.queued = false;
        if (!this.connected) return;
        const playback = this.snapshot();
        const serialized = JSON.stringify(playback);
        if (this.published === serialized) return;
        this.published = serialized;
        for (const port of this.ports) this.send(port, { type: "state", playback });
      });
    }

    connect(port: PopupPort, id: string, origin: string) {
      if (port.name !== popupPortName || port.sender?.id !== id || !port.sender.url?.startsWith(origin))
        return;
      this.ports.add(port);
      port.onDisconnect.addListener(() => this.drop(port));
      const resend = () => this.send(port, { type: "state", playback: this.snapshot() });
      resend();
      port.onMessage.addListener((input) => {
        if (!this.ports.has(port) || !input || typeof input !== "object") return;
        const command = input as PopupCommand;
        if (!Number.isSafeInteger(command.requestId)) return;
        const reply: PopupReply = (outcome, message) =>
          this.send(port, { type: "result", requestId: command.requestId, outcome, message });
        routePopup(this.host, command, reply, resend);
      });
    }

    private drop(port: PopupPort) {
      this.ports.delete(port);
      if (!this.connected) this.published = "";
    }

    private send(port: PopupPort, message: PopupMessage) {
      if (!this.ports.has(port)) return;
      try {
        port.postMessage(message);
      } catch {
        this.drop(port);
      } // A popup may close before onDisconnect is delivered.
    }
  }
}
