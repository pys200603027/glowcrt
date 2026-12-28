namespace RetroCrt {
  interface PanelConnections extends ViewingActions {
    suspended(): boolean;
    preset(): ParameterSource;
    choose(id: string, options?: FilterSelectionOptions): void;
    invalidateCatalog(): void;
  }
  export function createPlayerPanel(
    store: StateSubscription,
    view: PlayerView,
    layout: Pick<PlayerLayout, "controls" | "queuePosition" | "unpin">,
    guard: Pick<SwitchGuard, "current" | "decide" | "clear" | "cancelSwitch">,
    editor: Pick<ParameterSession, "execute" | "parametersDirty" | "notice" | "parameterModel">,
    feedback: Pick<PlaybackFeedback, "playbackPresentation" | "bezelState" | "replay">,
    profiles: Pick<ProfileSession, "profileOperation" | "profileState" | "clearMessage">,
    comparison: Pick<Comparison, "setComparison" | "bypass">,
    library: Pick<PlayerLibrary, "navigation" | "entries">,
    host: PanelConnections,
  ) {
    const {
      setPower,
      toggleEffects,
      editTV,
      choose,
      toggleFavorite,
      adjacentFilter,
      queuePopupState,
      toggleComparison,
    } = host;
    const { cancelSwitch } = guard;
    const { queuePosition } = layout;
    const { parametersDirty, parameterModel } = editor;
    const { playbackPresentation, bezelState } = feedback;
    const { profileOperation, profileState } = profiles;
    const { setComparison, bypass } = comparison;
    const { navigation } = library;

    let lastImportError: Message | undefined;
    let scope: RetroCrt.LibraryScope = "all";
    let renderedState: Readonly<RetroCrt.PlaybackState> | undefined;
    let renderedFavorites: ReadonlySet<string> | undefined;

    const { portal, button, picker, tunerRoot } = view;
    const tuner = RetroCrt.bindTuner(tunerRoot, {
      step: (direction) => stepFilter(direction),
      power: (on) => {
        void setPower(on).catch(reportActionError);
      },
      toggleEffects: () => {
        void toggleEffects().catch(reportActionError);
      },
      edit: editTV,
      page: (next) => showPanelPage(next),
    });

    function drawTuner() {
      if (panel.page !== "home" || picker.hidden) return;
      const { phase } = playbackPresentation();
      tuner.paint(
        RetroCrt.menuModel(store.state, navigation(), phase, bezelState(), {
          dirty: parametersDirty(),
          busy: host.busy() || !!guard.current,
        }),
      );
    }

    const list = RetroCrt.requiredElement<HTMLElement>(picker, ".retrocrt-list");

    const tvPage = RetroCrt.requiredElement<HTMLElement>(picker, ".retrocrt-tv-page");

    const drawTV = bindTV(tvPage, editTV, host.resetTV);
    const profilePage = RetroCrt.requiredElement<HTMLElement>(picker, ".rc-profiles");
    const drawProfiles = RetroCrt.bindProfiles(profilePage, (cmd) => void profileOperation(cmd));

    const originalButton = RetroCrt.requiredElement<HTMLButtonElement>(picker, ".retrocrt-original");
    const parameterPage = RetroCrt.requiredElement<HTMLElement>(picker, '[data-page="adjust"]');
    const parameterNotice = picker.querySelector(".retrocrt-parameter-notice")!;
    const clearSearch = RetroCrt.requiredElement<HTMLButtonElement>(picker, ".retrocrt-search-clear");
    function renderParameterNotice(): void {
      parameterNotice.textContent = editor.notice();
      renderParameters();
      queuePopupState();
    }

    const parameterEditor = new RetroCrt.ParameterEditor(parameterPage, (action) => {
      void editor.execute(action, "player")?.catch(reportActionError);
    });
    RetroCrt.stampPages(picker);
    const translatePicker = RetroCrt.bindStaticCopy(picker);
    const filterButtons = [...picker.querySelectorAll<HTMLButtonElement>("[data-filter]")];
    const search = RetroCrt.requiredElement<HTMLInputElement>(picker, "input[type=search]");
    function rebuildFilterList(): void {
      renderedFavorites = store.state.favorites;
      const parameters = [...(host.preset()?.parameterInfo.values() ?? [])]
        .map(({ id, label }) => id + " " + label)
        .join(" ");
      RetroCrt.drawLibrary({
        list,
        search,
        clearSearch,
        entries: library.entries(),
        scope,
        effect: store.state.selectedPresetId,
        parameters,
        favorites: store.state.favorites,
        favoritesReady: store.state.favoritesReady,
        choose: (id) => choose(id, { fromBrowser: true }),
        toggleFavorite,
      });
    }

    function revealPlayer() {
      if (!layout.controls) return false;
      setPicker(true);
      return true;
    }
    const drawSwitch = RetroCrt.bindSwitchDialog(
      picker,
      (action) => void guard.decide(action).catch(reportActionError),
    );
    function renderSwitchTarget(request: SwitchRequest | null) {
      const target = library.entries().find((entry) => entry.path === request?.id);
      drawSwitch(
        request?.profile?.name ??
          (target ? [presetTitle(target), presetSubtitle(target)].filter(Boolean).join(" · ") : ""),
      );
    }

    function paintFilterState(): void {
      drawTuner();
      RetroCrt.paintLibraryState(
        list,
        store.state.requestedPresetId,
        store.state.selectedPresetId,
        playbackPresentation(),
      );
    }
    function renderSelection(): void {
      renderedState = store.state;
      RetroCrt.selectLibraryRow(list, store.state.selectedPresetId);
      originalButton.setAttribute("aria-pressed", String(store.state.comparing));
      originalButton.disabled =
        !store.state.playbackEnabled && !store.state.televisionSettings.bezel && !bypass();
      originalButton.title = copy(
        store.state.comparing
          ? RetroCrt.uiLabels.endComparison
          : store.state.playbackEnabled
            ? RetroCrt.uiLabels.splitView
            : RetroCrt.uiLabels.showOriginal,
      );
      originalButton.setAttribute("aria-label", originalButton.title);
      updateParameterControls();
    }

    const panel = RetroCrt.createPanelNavigation(view, {
      search,
      profilePage,
      parameterPage,
      tvPage,
      queuePosition,
      focusMenu: () => tuner.focus(),
      paint(next) {
        drawTuner();
        if (next === "profiles") {
          profiles.clearMessage();
          drawProfiles(profileState());
        }
        if (next === "bezel") updateTelevisionControls();
        if (next === "adjust") {
          parameterEditor.scrollToStart();
          renderParameters();
        }
      },
    });
    const { showPanelPage, backOnePage } = panel;
    clearSearch.addEventListener("click", () => {
      search.value = "";
      refreshBrowser();
      search.focus();
    });

    function setPicker(open: boolean): void {
      const opening = open && picker.hidden;
      picker.hidden = !open;
      if (!open) layout.unpin();
      if (opening && panel.page === "home") {
        showPanelPage("home", true);
      }
      button.setAttribute("aria-expanded", String(open));
      if (!open) {
        guard.clear();
        showPanelPage("home", false);
        if (bypass() && !host.suspended()) setComparison(false);
      }
      queuePosition();
    }

    function updateTelevisionControls(): void {
      drawTV(store.state.televisionSettings, false, RetroCrt.tvNote(bezelState()));
      renderSelection();
    }

    RetroCrt.bindPlayerButton(view, setPicker);
    function refreshBrowser(): void {
      host.invalidateCatalog();
      rebuildFilterList();
      renderSelection();
      queuePosition();
    }

    function updateParameterControls(): void {
      paintFilterState();
      renderParameters();
      queuePopupState();
    }

    function renderParameters(): void {
      if (panel.page === "adjust") parameterEditor.update(parameterModel());
    }

    search.addEventListener("input", refreshBrowser);
    for (const control of filterButtons) {
      control.addEventListener("click", () => {
        scope = control.dataset.filter as RetroCrt.LibraryScope;
        for (const item of filterButtons) item.setAttribute("aria-pressed", String(item === control));
        refreshBrowser();
      });
    }

    function stepFilter(direction: number): void {
      const next = adjacentFilter(direction);
      if (next) choose(next);
    }

    originalButton.addEventListener("click", () => {
      toggleComparison();
    });

    picker.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        const openDetail = picker.querySelector<HTMLElement>(":popover-open");
        if (openDetail) {
          openDetail.hidePopover();
          picker
            .querySelector<HTMLButtonElement>(`[popovertarget="${CSS.escape(openDetail.id)}"]`)
            ?.focus({ preventScroll: true });
        } else if (panel.page === "confirm" && guard.current) cancelSwitch();
        else if (panel.page !== "home") backOnePage();
        else {
          setPicker(false);
          button.focus();
        }
      }
    });

    function start() {
      renderSelection();
      // One subscription for the lifetime of this tab, including BFCache restores.
      store.subscribe((state, previous) => {
        if (host.suspended()) return;
        const listChanged = state.favorites !== renderedFavorites;
        if (listChanged) rebuildFilterList();
        if (renderedState === state && !listChanged) return;
        if (state.televisionSettings !== previous.televisionSettings)
          drawTV(state.televisionSettings, false, RetroCrt.tvNote(bezelState()));
        renderSelection();
      });
      updateTelevisionControls();
    }
    function observeAppearance() {
      void RetroCrt.watchAppearance(() => {
        picker.dataset.tone = RetroCrt.menuColor;
        const profileBack = profilePage.querySelector<HTMLButtonElement>("[data-home]")!;
        const title = copy(RetroCrt.uiLabels.backToLibrary);
        if (portal.dataset.language === RetroCrt.language) {
          profileBack.setAttribute("aria-label", title);
          return;
        }
        RetroCrt.applyAppearance(portal, false);
        translatePicker();
        importError(lastImportError);
        profileBack.setAttribute("aria-label", title);
        drawTV(store.state.televisionSettings, false, RetroCrt.tvNote(bezelState()));
        renderSwitchTarget(guard.current);
        refreshBrowser();
        refreshProfiles();
        renderParameters();
        feedback.replay();
        renderParameterNotice();
        button.setAttribute("aria-label", copy(RetroCrt.uiLabels.launcher));
        queuePosition();
      });
    }
    function refreshTelevision() {
      if (panel.page === "bezel") drawTV(store.state.televisionSettings, false, tvNote(bezelState()));
    }
    function refreshProfiles() {
      if (panel.page === "profiles" && !picker.hidden) drawProfiles(profileState());
    }
    function importError(message?: Message) {
      lastImportError = message;
      if (message) search.title = `${copy(uiLabels.importListFailed)} · ${localize(message)}`;
      else search.removeAttribute("title");
    }
    return {
      start,
      observeAppearance,
      get page() {
        return panel.page;
      },
      get editing() {
        return parameterEditor.editing;
      },
      revealPlayer,
      setPicker,
      showPanelPage,
      renderSwitchTarget,
      renderParameterNotice,
      renderSelection,
      renderParameters,
      clearParameterSearch: () => parameterEditor.clearSearch(),
      updateTelevisionControls,
      updateParameterControls,
      refreshBrowser,
      rebuildFilterList,
      refreshProfiles,
      refreshTelevision,
      importError,
    };
  }
}
