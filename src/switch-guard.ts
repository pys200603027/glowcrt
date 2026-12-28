namespace RetroCrt {
  export type SwitchChoice = "save" | "discard" | "cancel";
  export interface SwitchRequest {
    profile?: DisplayProfile;
    id: string;
    fromBrowser: boolean;
    previous: PanelPage;
    session: number;
    source: string;
    draft: ReadonlyMap<string, number>;
  }
  interface SwitchHost {
    isCurrentWatch(id: number): boolean;
    dirty(): boolean;
    available(id: string): boolean;
    page(): PanelPage;
    show(page: PanelPage): void;
    notice(text: string): void;
    target(request: SwitchRequest | null): void;
    save(request: SwitchRequest): Promise<boolean>;
    proceed(request: SwitchRequest): void;
  }
  export function createSwitchGuard(store: StateReader, host: SwitchHost) {
    const { isCurrentWatch } = host;
    let request: SwitchRequest | null = null;
    function validSwitch(candidate: SwitchRequest): boolean {
      return (
        request === candidate &&
        isCurrentWatch(candidate.session) &&
        candidate.source === store.state.selectedPresetId &&
        candidate.draft === store.state.parameterValues &&
        (candidate.profile
          ? store.state.profiles.has(candidate.profile.id)
          : !!store.state.activeProfile || candidate.id !== store.state.selectedPresetId) &&
        host.available(candidate.id)
      );
    }
    function cancelSwitch(notice = "") {
      const previous = request?.previous;
      if (!previous) return;
      request = null;
      host.target(null);
      if (host.page() === "confirm") host.show(previous);
      if (notice) host.notice(notice);
    }
    function confirmParameterSwitch(next: string, fromBrowser: boolean, profile?: DisplayProfile) {
      const state = store.state;
      if (
        (!profile && !state.activeProfile && next === state.selectedPresetId) ||
        !host.dirty() ||
        !isCurrentWatch(state.watchSession) ||
        !host.available(next)
      )
        return false;
      request = {
        profile,
        id: next,
        fromBrowser,
        previous: request?.previous ?? host.page(),
        session: state.watchSession,
        source: state.selectedPresetId,
        draft: state.parameterValues,
      };
      host.target(request);
      host.notice("");
      host.show("confirm");
      return true;
    }
    async function decide(action: SwitchChoice) {
      const candidate = request;
      if (!candidate) return;
      if (action === "cancel") {
        cancelSwitch();
        return;
      }
      if (store.state.saving) return;
      const invalid = RetroCrt.uiLabels.expiredSwitch;
      if (!validSwitch(candidate)) {
        cancelSwitch(invalid);
        return;
      }
      const saved = action !== "save" || (await host.save(candidate));
      if (request !== candidate) return;
      if (!validSwitch(candidate)) {
        cancelSwitch(invalid);
        return;
      }
      if (!saved) return;
      cancelSwitch();
      host.proceed(candidate);
    }
    return {
      get current() {
        return request;
      },
      clear() {
        request = null;
      },
      validSwitch,
      confirmParameterSwitch,
      cancelSwitch,
      decide,
    };
  }
}
