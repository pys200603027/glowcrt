namespace RetroCrt {
  export type OutputStatus = "on" | "off" | "waiting" | "failed" | "original";
  // These DOM and protocol tokens are independent of the UI language.
  export const statusToken: Record<OutputStatus, string> = {
    on: "ON",
    off: "OFF",
    original: "ORIGINAL",
    failed: "FAILED",
    waiting: "WAITING",
  };
  export interface PlaybackFacts {
    ready: boolean;
    appliedId: string | null;
    code: OutputStatus;
    comparing: boolean;
    blocked: boolean;
    changing: boolean;
    playbackEnabled: boolean;
  }
  export function presentPlayback({
    ready,
    appliedId,
    code,
    comparing,
    blocked,
    changing,
    playbackEnabled,
  }: PlaybackFacts) {
    let phase: RetroCrt.PopupPlayback["phase"];
    if (!ready) phase = "waiting";
    else if (comparing) phase = "comparison";
    else if (blocked || code === "failed") phase = "fallback";
    else if (changing || (playbackEnabled && !appliedId && code === "waiting")) phase = "applying";
    else if (appliedId) phase = "on";
    else phase = playbackEnabled ? "fallback" : "off";
    return { ready, phase, appliedId };
  }
}
