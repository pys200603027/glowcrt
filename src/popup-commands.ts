namespace RetroCrt {
  export type PopupReply = (outcome: "done" | "confirm" | "error", message?: Message) => void;
  export type SampleCommand = Extract<PopupCommand, { action: "sample" }>;
  export type ParameterCommand = Extract<PopupCommand, { action: "parameter" }>;
  export interface PopupHost {
    isCurrentWatch(session: number): boolean;
    playerReady(): boolean;
    busy(): boolean;
    saving(): boolean;
    sample(command: SampleCommand, reply: PopupReply): void;
    parameter(command: ParameterCommand, reply: PopupReply, resend: () => void): void;
    profileOperation(command: ProfileAction): Promise<"done" | "confirm" | "error">;
    profileError(): Message | null;
    available(id: string): boolean;
    toggleFavorite(id: string): void;
    toggleComparison(): void;
    television(): TelevisionSettings;
    editTV(edit: TVEdit): void;
    resetTV(): void;
    adjacentFilter(direction: number): string | undefined;
    select(id: string, reply: PopupReply): Promise<void> | undefined;
    toggleEffects(): Promise<void>;
    setPower(enabled: boolean): Promise<void>;
    queuePopupState(): void;
  }
  export function routePopup(
    host: PopupHost,
    command: PopupCommand,
    reply: PopupReply,
    resend: () => void,
  ): void {
    if (!host.isCurrentWatch(command.session)) {
      reply("error", msg("videoChanged"));
      return;
    }
    if (command.action === "sample") {
      host.sample(command, reply);
      return;
    }
    if (!host.playerReady()) {
      reply("error", msg("playerNotReady"));
      return;
    }
    if (host.busy() || (host.saving() && command.action !== "select")) {
      reply("error", msg("playerBusy"));
      return;
    }
    if (command.action === "profile") {
      void host
        .profileOperation(command)
        .then((result) => reply(result, result === "error" ? (host.profileError() ?? undefined) : undefined));
      return;
    }
    if (command.action === "favorite" && typeof command.id === "string" && host.available(command.id)) {
      host.toggleFavorite(command.id);
      reply("done");
      return;
    }
    if (command.action === "compare") {
      host.toggleComparison();
      reply("done");
      return;
    }
    if (command.action === "optic" && !isTVEdit(command)) {
      reply("error", msg("actionFailed"));
      return;
    }
    const requestedBezel =
      command.action === "bezel"
        ? command.enabled
        : command.action === "optic" && command.key === "bezel"
          ? command.value
          : undefined;
    if (typeof requestedBezel === "boolean") {
      if (host.television().linked) {
        void host.setPower(requestedBezel).then(
          () => reply("done"),
          () => reply("error", msg("filterFailed")),
        );
      } else {
        host.editTV({ key: "bezel", value: requestedBezel });
        reply("done");
      }
      return;
    }
    if (command.action === "optic") {
      host.editTV(command);
      reply("done");
      return;
    }
    if (command.action === "television-reset") {
      host.resetTV();
      reply("done");
      return;
    }
    if (command.action === "parameter") {
      return host.parameter(command, reply, resend);
    }
    const target =
      command.action === "step" && (command.direction === -1 || command.direction === 1)
        ? host.adjacentFilter(command.direction)
        : command.action === "select"
          ? command.id
          : undefined;
    let action: Promise<void>;
    if (command.action === "toggle-effects") {
      action = host.toggleEffects();
    } else if (command.action === "power" && typeof command.enabled === "boolean") {
      action = host.setPower(command.enabled);
    } else if (typeof target === "string" && host.available(target)) {
      const change = host.select(target, reply);
      if (!change) return;
      action = change;
    } else {
      reply("error", msg("filterUnavailable"));
      return;
    }
    void action.then(
      () => {
        host.queuePopupState();
        reply("done");
      },
      () => {
        host.queuePopupState();
        reply("error", msg("filterFailed"));
      },
    );
  }
}
