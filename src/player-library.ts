namespace RetroCrt {
  interface LibraryConnections {
    editing(): boolean;
    parametersDirty(): boolean;
    exitComparison(): void;
    showParameterNotice(text: ParameterNotice): void;
    refreshBrowser(): void;
    rebuildFilterList(): void;
    renderSelection(): void;
    importError(message?: Message): void;
    suspended(): boolean;
  }
  export function createPlayerLibrary(
    store: StateWriter & Pick<PlaybackStore, "nextSelection" | "setFavorite">,
    preferences: Pick<Preferences, "setFavorite">,
    selection: Pick<
      PresetSelection,
      "cancelPendingSelection" | "turnOff" | "resetViewing" | "failedPresetId"
    >,
    feedback: Pick<PlaybackFeedback, "override" | "status" | "detached">,
    guard: Pick<SwitchGuard, "current" | "cancelSwitch">,
    catalog: Pick<
      PlayerCatalog,
      "updateCustom" | "available" | "name" | "entries" | "fetchPacks" | "replaceImports"
    >,
    host: LibraryConnections,
  ) {
    const { cancelPendingSelection, turnOff, resetViewing } = selection;
    const { status } = feedback;
    const { cancelSwitch } = guard;
    const {
      parametersDirty,
      exitComparison,
      showParameterNotice,
      refreshBrowser,
      rebuildFilterList,
      renderSelection,
    } = host;
    let catalogEpoch = 0;

    let customReady = false;

    function updateCustom(id: string, value: unknown): void {
      if (!catalog.updateCustom(id, value)) return;
      recoverUnavailableEffect();
      refreshBrowser();
    }

    const detachedDraft = RetroCrt.uiLabels.draftKept;
    function recoverUnavailableEffect(): void {
      if (guard.current && !catalog.available(guard.current.id)) {
        cancelSwitch(RetroCrt.uiLabels.unavailableTarget);
      }
      if (!catalog.available(store.state.selectedPresetId)) {
        if (parametersDirty() || host.editing()) {
          if (
            !store.state.playbackEnabled &&
            !store.state.comparing &&
            store.state.requestedPresetId === store.state.selectedPresetId &&
            feedback.detached
          )
            return;
          store.nextSelection();
          cancelPendingSelection();
          store.patch({ requestedPresetId: store.state.selectedPresetId });
          exitComparison();
          feedback.override({ reason: "detached-draft", code: "failed", detail: detachedDraft });
          turnOff(false);
          showParameterNotice(detachedDraft);
        } else resetViewing(RetroCrt.uiLabels.unavailableOriginal);
      } else if (!catalog.available(store.state.requestedPresetId)) {
        store.nextSelection();
        cancelPendingSelection();
        store.patch({ requestedPresetId: store.state.selectedPresetId });
        feedback.override(null);
        status(store.state.playbackEnabled ? "on" : "off", () => catalog.name(store.state.selectedPresetId));
      } else if (feedback.detached) {
        feedback.override(null);
        showParameterNotice("");
        status("off", RetroCrt.uiLabels.filterOff);
      }
    }
    function toggleFavorite(id: string): void {
      if (id === original || !store.state.favoritesReady) return;
      const save = !store.state.favorites.has(id);
      store.setFavorite(id, save);
      rebuildFilterList();
      renderSelection();
      const write = preferences.setFavorite(id, save);
      void write.catch((error) => {
        if (store.state.favorites.has(id) === save) {
          store.setFavorite(id, !save);
        }
        feedback.override({
          code: "failed",
          detail: RetroCrt.uiLabels.favoriteFailed,
          tooltip: RetroCrt.errorText(error),
        });
        status("failed", "");
      });
    }
    // Both home menus always use the current registry, independent of library search.
    function navigation() {
      return catalog.entries().filter((item) => item.path !== original);
    }
    function adjacentFilter(direction: number): string | undefined {
      const items = navigation();
      const total = items.length;
      if (!total) return;
      const { failedPresetId } = selection;
      const failed = failedPresetId ? items.findIndex((item) => item.path === failedPresetId) : -1;
      const current = items.findIndex((item) => item.path === store.state.requestedPresetId);
      // Reversing direction after a failure should not reapply the current preset.
      const index = failed >= 0 && (failed + direction + total) % total !== current ? failed : current;
      const next = index < 0 ? (direction > 0 ? 0 : total - 1) : (index + direction + total) % total;
      return items[next].path;
    }

    async function syncImportedEffects(): Promise<boolean> {
      const epoch = ++catalogEpoch;
      try {
        const packs = await catalog.fetchPacks();
        if (epoch !== catalogEpoch || host.suspended()) return false;
        host.importError();
        catalog.replaceImports(packs);
        recoverUnavailableEffect();
        refreshBrowser();
        return true;
      } catch (error) {
        if (epoch === catalogEpoch) host.importError(limitDiagnostic(diagnosticOf(error)));
        console.warn(logPrefix, "shader-library-read-failed", { error });
        return false;
      }
    }

    return {
      entries: catalog.entries,
      syncImportedEffects,
      adjacentFilter,
      navigation,
      toggleFavorite,
      updateCustom,
      ready() {
        customReady = true;
        refreshBrowser();
      },
      importedChanged() {
        if (!host.suspended()) void syncImportedEffects();
      },
      customReady: () => customReady,
    };
  }
  export type PlayerLibrary = ReturnType<typeof createPlayerLibrary>;
}
