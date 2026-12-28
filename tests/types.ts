// Compiled with the content entry, never shipped in an extension bundle.
namespace RetroCrtContract {
  export const ok: RetroCrt.PopupAction = { action: "optic", key: "osdClock", value: true };
  // @ts-expect-error Clock power is boolean, not a percentage.
  export const badPower: RetroCrt.PopupAction = { action: "optic", key: "osdClock", value: 77 };
  // @ts-expect-error Another setting's enum must not be accepted.
  export const badChoice: RetroCrt.PopupAction = { action: "optic", key: "osdTime", value: "rolling" };
}

namespace RetroCrtContract {
  export function checkSnapshot(snapshot: Readonly<RetroCrt.PlaybackState>) {
    // @ts-expect-error state must be committed via the tab store
    snapshot.selectedPresetId = "demo";
    // @ts-expect-error no in-place mutations of the active draft
    snapshot.parameterValues.set("x", 1);
    // @ts-expect-error no cross-view mutations of favorites
    snapshot.favorites.add("x");
  }
  // @ts-expect-error translated labels are not status codes
  export const translated: RetroCrt.OutputStatus = "滤镜已开启";
}
