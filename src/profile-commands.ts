namespace RetroCrt {
  interface ProfileHost {
    isCurrentWatch(session: number): boolean;
    busy(): boolean;
    parametersDirty(): boolean;
    remember(): void;
    updateProfile(id: string, item: DisplayProfile | undefined): void;
    applyProfile(p: DisplayProfile, persist: boolean): Promise<boolean>;
    reveal(): boolean;
    confirm(p: DisplayProfile): boolean;
  }
  export function createProfileCommands(
    store: StateWriter,
    preferences: Pick<Preferences, "saveProfile" | "deleteProfile" | "savePlayback">,
    host: ProfileHost,
  ) {
    const { isCurrentWatch, parametersDirty, updateProfile, remember, applyProfile } = host;
    async function profileOperation(
      cmd: RetroCrt.ProfileAction,
      confirmed = false,
    ): Promise<"done" | "confirm" | "error"> {
      if (!isCurrentWatch(store.state.watchSession) || profilesBusy(store.state, host.busy())) return "error";
      const { op, id } = cmd,
        p = id ? store.state.profiles.get(id) : undefined;
      const name = cmd.name?.trim().slice(0, 60);
      const session = store.state.watchSession,
        draft = store.state.parameterValues,
        epoch = store.state.selectionEpoch;

      store.patch({ profileBusy: true });
      store.patch({ profileMessage: null });

      try {
        if (op === "save" && name) {
          if (!store.state.playbackEnabled && parametersDirty()) throw new AppError("enableToSave");
          const item: DisplayProfile = {
            id: RetroCrt.profilePrefix + crypto.randomUUID(),
            name,
            base: store.state.playbackEnabled ? RetroCrt.baseEffect(store.state.selectedPresetId) : original,
            values: store.state.playbackEnabled ? Object.fromEntries(draft) : {},
            tv: { ...store.state.televisionSettings },
            favorite: false,
          };
          await preferences.saveProfile(item);
          updateProfile(item.id, item);
          if (
            isCurrentWatch(session) &&
            epoch === store.state.selectionEpoch &&
            store.state.parameterValues === draft &&
            (store.state.playbackEnabled || store.state.selectedPresetId === original)
          ) {
            store.patch({ activeProfile: item });
            remember();
          }
          store.patch({ profileMessage: msg("profileSaved") });
        } else if (p && op === "apply") {
          if (!confirmed && parametersDirty()) {
            if (!host.reveal()) throw new AppError("resolveEdits");

            if (host.confirm(p)) return "confirm";
            return "error";
          }
          if (!(await applyProfile(p, true))) throw new AppError("profileCanceled");
          store.patch({ profileMessage: msg("profileApplied", p.name) });
        } else if (p && op === "delete") {
          await preferences.deleteProfile(p.id);
          updateProfile(p.id, undefined);
          store.patch({ profileMessage: msg("profileRemoved") });
        } else if (p && op === "default" && Object.hasOwn(effectNames, p.base)) {
          await preferences.savePlayback({ strategy: "default", defaultPresetId: p.id });
          store.patch({ profileDefault: p.id });
          store.patch({ profileMessage: msg("applyNext") });
        } else if (p && (op === "favorite" || (op === "rename" && name))) {
          const changed = op === "favorite" ? { ...p, favorite: !p.favorite } : { ...p, name: name! };
          await preferences.saveProfile(changed);
          updateProfile(p.id, changed);
        } else throw new AppError("profileUnavailable");
        return "done";
      } catch (e) {
        store.patch({ profileMessage: diagnosticOf(e) });
        return "error";
      } finally {
        store.patch({ profileBusy: false });
      }
    }

    return profileOperation;
  }
}
