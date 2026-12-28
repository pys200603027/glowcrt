namespace RetroCrt {
  export type StateReader = Pick<PlaybackStore, "state">;
  export type StateSubscription = Pick<PlaybackStore, "state" | "subscribe">;
  export type StateWriter = Pick<PlaybackStore, "state" | "patch">;
  export type NoticeText = string | (() => string);
  export type ParameterNotice = NoticeText | Message;
  export type ReportStatus = (code: OutputStatus, detail: NoticeText, tooltip?: string) => void;

  export type SwitchGuard = ReturnType<typeof createSwitchGuard>;
  // Both controls issue the same operations. Neither needs the other view or its transport.
  export interface ViewingActions {
    toggleEffects(): Promise<void>;
    setPower(enabled: boolean): Promise<void>;
    editTV(edit: TVEdit): void;
    resetTV(): void;
    busy(): boolean;
    toggleFavorite(id: string): void;
    toggleComparison(): void;
    adjacentFilter(direction: number): string | undefined;
    queuePopupState(): void;
  }

  // The factory supplies only public drawing capabilities; no renderer internals.
  export type VideoOutput = Pick<
    Renderer,
    | "canvas"
    | "split"
    | "parameterUniforms"
    | "storageAllocations"
    | "compileMs"
    | "presenting"
    | "contextLost"
    | "bezelApplied"
    | "bezelFailed"
    | "showingSnow"
    | "opening"
    | "align"
    | "select"
    | "show"
    | "hide"
    | "draw"
    | "drawOriginal"
    | "drawSnow"
    | "previewParameters"
    | "collectGpuTimes"
    | "diagnostics"
    | "dispose"
  >;
}
