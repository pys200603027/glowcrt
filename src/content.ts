// Composition root for one tab. Back references are callbacks: routing and
// observers start only once every participant has been connected.
(() => {
  const { runtime, storage } = RetroCrt.browserAPI<"content", RetroCrt.PopupPort>();
  const preferences = new RetroCrt.Preferences(storage.local);
  const displayMemory = new RetroCrt.DisplayMemory(preferences);
  const store = new RetroCrt.PlaybackStore(RetroCrt.original, RetroCrt.televisionDefaults);
  const watch = RetroCrt.createWatchContext(store, () => RetroCrt.watchKey(location.href));
  const catalog = RetroCrt.createPlayerCatalog();
  const { available, report } = catalog;
  const view = RetroCrt.createPlayerView();
  const metrics = new RetroCrt.Metrics();
  const { isCurrentWatch } = watch;

  // Deferred connections between the render loop and its clients.
  const video = (): HTMLVideoElement | null => media.video;
  const renderer = (): RetroCrt.VideoOutput | null => session.current;
  const suspended = (): boolean => watch.suspended;
  const pending = (): boolean => !!selection.pending;
  const recovering = (): boolean => session.recovering;
  const sampling = (): boolean => samples.busy;
  const stopSampling = (reason: RetroCrt.Message): void => samples.benchmark.stop(reason);
  const refreshAndSchedule = (): void => loop.refreshAndSchedule();
  const syncWatching = (): void => startup.syncWatching();
  const remember = (): void => startup.remember();
  const queuePosition = (): void => layout.queuePosition();
  const requestOSD = (): void => osd.request();
  const renderSelection = (): void => panel.renderSelection();
  const renderParameters = (): void => panel.renderParameters();
  const queuePopupState = (): void => {
    panel.refreshProfiles();
    popup.bridge.queue();
  };
  const updateParameterControls = (): void => panel.updateParameterControls();
  const updateTelevisionControls = (): void => panel.updateTelevisionControls();
  const showParameterNotice = (text: RetroCrt.ParameterNotice): void => editor.showParameterNotice(text);
  const revealPlayer = (): boolean => panel.revealPlayer();
  const refreshBrowser = (): void => panel.refreshBrowser();
  const page = (): RetroCrt.PanelPage => panel.page;
  const editing = (): boolean => panel.editing;

  // Display, status and television.
  const comparison = RetroCrt.createComparison(store, {
    isCurrentWatch,
    busy: sampling,
    pending,
    resetSplit: () => session.clearSplit(),
    queuePosition,
    refreshAndSchedule,
    showOriginal: () => loop.showOriginal(),
    clearOverride: () => feedback.override(null),
    renderSelection,
    status: (...args) => feedback.status(...args),
  });
  const { enabled, bypass, toggleComparison } = comparison;
  const { layout, osd, removeDisplay } = RetroCrt.createPlayerDisplay(store, view, watch, comparison, {
    video,
    renderer,
    page,
    refreshAndSchedule,
    connected: () => popup.bridge.connected,
    sampling,
  });
  const feedback = RetroCrt.createPlaybackFeedback(store, watch, comparison, {
    video,
    output: renderer,
    recovering,
    pending,
    queuePosition,
    updateParameterControls,
    display: (code, id, detail) => RetroCrt.setPlayerStatus(view.button, code, id, detail),
    queuePopupState,
  });
  const { status, playerReady } = feedback;
  const endMasterPause = (): void => power.endMasterPause();
  const release = (): void => session.release();
  const tv = RetroCrt.createTelevisionController(store, preferences, watch, comparison, {
    setPower: (on) => power.setPower(on),
    endMasterPause,
    updateTelevisionControls,
    previewChange: () => osd.previewChange(),
    cancelTimer: () => loop.signalControl.cancelTimer(),
    queuePosition,
    pending,
    release,
    refreshAndSchedule,
  });
  const { editTV, resetTV, applyProfileSettings } = tv;
  const tuning = RetroCrt.createSceneTuning(store, displayMemory, {
    preset: () => selection.preset,
    fullDisplay: () => media.fullDisplay(),
    hasVideo: () => !!video(),
    pending,
    sampling,
    invalidate: () => session.invalidate(),
    updateParameterControls,
    showParameterNotice,
    customValues: (id) => catalog.custom(id)?.values,
  });

  // Preset transactions and WebGL lifetime.
  const diagnostics = RetroCrt.createPlayerDiagnostics(store, {
    video,
    renderer,
    driver: () => loop.driver,
    recovering,
    formatErrors: () => presenter.formatErrors,
    pending: () => selection.pending,
  });
  const selection = RetroCrt.createPresetSelection(store, comparison, feedback, {
    loadEffectPreset: catalog.loadEffectPreset,
    available,
    name: catalog.name,
    fallbackId: catalog.fallbackId,
    report,
    isCurrentWatch,
    remember,
    endMasterPause,
    release,
    refreshAndSchedule,
    busy: sampling,
    clearConfirmation: () => guard.clear(),
    clearParameters: () => editor.relink(),
    renderSelection,
    renderParameters,
    showParameterNotice,
    activated: (full, uniforms) => editor.activated(full, uniforms),
    diagnostic: diagnostics.renderDiagnostic,
  });
  const session = RetroCrt.createRendererSession(store, selection, comparison, feedback, diagnostics, {
    create: (onLoss) => new RetroCrt.Renderer(onLoss),
    suspended,
    resetSignal: () => loop.signalControl.resetSignal(),
    cancelFrame: () => loop.cancelFrame(),
    cancelRetry: () => presenter.cancelRetry(),
    refreshAndSchedule,
    stopSampling,
    renderSelection,
    report,
  });
  const presenter = RetroCrt.createFramePresenter(
    store,
    session,
    selection,
    comparison,
    tuning,
    metrics,
    diagnostics,
    {
      status,
      isCurrentWatch,
      syncWatching,
      refreshAndSchedule,
      queuePopupState,
      updateTelevisionControls,
      relink: (uniforms) => {
        editor.relink(uniforms);
        renderParameters();
      },
      video,
      name: catalog.name,
      phaseId: () => samples.benchmark.phaseId,
      report,
    },
  );
  const loop = RetroCrt.createFrameLoop(store, comparison, session, metrics, {
    video,
    source: () => media.source,
    setSource: (src) => media.setSource(src),
    pending,
    suspended,
    isCurrentWatch,
    player: () => layout.controls?.player,
    requestOSD,
    sampling,
    benchmark: () => samples.benchmark,
    present: presenter.draw,
    syncDisplayTuning: tuning.syncDisplayTuning,
    refreshTelevision: () => panel.refreshTelevision(),
    queuePopupState,
    status,
  });
  const media = RetroCrt.createPlayerMedia(store, layout, comparison, session, loop, {
    status,
    updateParameterControls,
    stopSampling,
    stopInspection: () => samples.stopInspection(),
    removeDisplay,
    syncWatching,
    pending,
  });

  // Editing, switching and persistence.
  const power = RetroCrt.createPowerController(store, {
    isCurrentWatch,
    changeTelevision: tv.changeTelevision,
    filterPower: selection.filterPower,
    pin: layout.pin,
    requestOSD,
    busy: () => switches.busy(),
    pending,
  });
  const { setPower, toggleEffects } = power;
  const hasPreset = (): boolean => !!selection.preset;
  const editor = RetroCrt.createParameterSession(store, tuning, {
    recovering,
    pending,
    sampling: () => samples.benchmark.active,
    bypass,
    hasPreset,
    customReady: () => library.customReady(),
    invalidate: session.invalidate,
    previewValues: loop.previewValues,
    noticeChanged: () => panel.renderParameterNotice(),
    clearSearch: () => panel.clearParameterSearch(),
    updateParameterControls,
    queuePosition,
    preview: () => selection.filterPower(true),
    save: (name) => custom.saveCustom(undefined, name),
    manage: (action) => custom.manageCustom(action),
  });
  const { parametersDirty } = editor;
  const switches = RetroCrt.createFilterSwitching(store, selection, {
    available,
    isCurrentWatch,
    parametersDirty,
    page,
    showPanelPage: (next) => panel.showPanelPage(next),
    showParameterNotice,
    renderSwitchTarget: (request) => panel.renderSwitchTarget(request),
    saveCustom: (request) => custom.saveCustom(request),
    profileOperation: (...args) => profiles.profileOperation(...args),
    revealPlayer,
    sampling,
    renderSelection,
    stopSampling,
    enabled,
    visible: () => !view.picker.hidden,
  });
  const { guard, choose, selectFilter } = switches;
  const profiles = RetroCrt.createProfileSession(store, preferences, guard, selection, {
    available,
    pending,
    sampling,
    isCurrentWatch,
    parametersDirty,
    remember,
    revealPlayer,
    applyProfileSettings,
    renderParameters,
    queuePopupState,
  });
  const library = RetroCrt.createPlayerLibrary(store, preferences, selection, feedback, guard, catalog, {
    editing,
    parametersDirty,
    exitComparison: comparison.exitComparison,
    showParameterNotice,
    refreshBrowser,
    rebuildFilterList: () => panel.rebuildFilterList(),
    renderSelection,
    importError: (message) => panel.importError(message),
    suspended,
  });
  const { updateCustom, adjacentFilter, toggleFavorite } = library;
  const custom = RetroCrt.createCustomPresets(store, preferences, {
    available,
    base: catalog.base,
    custom: catalog.custom,
    isCurrentWatch,
    validSwitch: guard.validSwitch,
    currentSwitch: () => guard.current,
    hasPreset,
    hasLinked: editor.hasLinked,
    prompt: window.prompt.bind(window),
    confirm: window.confirm.bind(window),
    updateParameterControls,
    queuePopupState,
    updateCustom,
    remember,
    showParameterNotice,
    refreshBrowser,
    renderParameters,
    status,
  });

  // Two views, one set of commands.
  const samples = RetroCrt.createSampleController(store, {
    get video() {
      return video();
    },
    get watch() {
      return watch.key;
    },
    get pending() {
      return pending();
    },
    enabled,
    setEffect: selection.setEffect,
    schedule: loop.schedule,
    queuePopupState,
    applyParameters: editor.applyParameters,
    playerReady,
    requestOSD,
    snapshot: diagnostics.snapshot,
  });
  const actions: RetroCrt.ViewingActions = {
    toggleEffects,
    setPower,
    editTV,
    resetTV,
    busy: sampling,
    toggleFavorite,
    toggleComparison,
    adjacentFilter,
    queuePopupState,
  };
  const popup = RetroCrt.createPopupSession(
    store,
    {
      available,
      profileState: profiles.profileState,
      playbackPresentation: feedback.playbackPresentation,
      bezelState: feedback.bezelState,
      parameterModel: editor.parameterModel,
      navigation: library.navigation,
      snapshot: samples.snapshot,
      bezelApplied: () => !!session.current?.bezelApplied,
      bypass,
    },
    {
      ...actions,
      isCurrentWatch,
      playerReady,
      sample: samples.runSampleCommand,
      parameter: editor.runParameterCommand,
      profileOperation: profiles.profileOperation,
      select: (target, reply) => selectFilter(target, { reply }),
    },
  );
  const panel = RetroCrt.createPlayerPanel(
    store,
    view,
    layout,
    guard,
    editor,
    feedback,
    profiles,
    comparison,
    library,
    {
      ...actions,
      suspended,
      preset: () => selection.preset,
      choose,
      invalidateCatalog: popup.invalidateCatalog,
    },
  );
  const { setPicker } = panel;
  const startup = RetroCrt.createWatchStartup(store, watch, preferences, selection, feedback, {
    available,
    requestOSD,
    cancelSave: custom.cancelSave,
    stopSampling,
    setPicker,
    applyProfile: profiles.applyProfile,
    applyProfileSettings,
    renderSelection,
    refreshAndSchedule,
    syncImportedEffects: library.syncImportedEffects,
  });
  const playerPage = RetroCrt.createPlayerPage(watch, view, layout, {
    valid: () => !!runtime.id,
    video,
    outputConnected: session.outputConnected,
    detach: media.detach,
    queueReconcile: media.queueReconcile,
    reconcile: media.reconcile,
    syncWatching,
    refreshAndSchedule,
    observeScrub: loop.signalControl.observeScrub,
    requestOSD,
    pause: loop.pause,
    setPicker,
    enabled,
    status,
    onSuspend: startup.suspend,
    onRestore: startup.restore,
  });

  // Start subscriptions only after all callback targets exist.
  panel.start();
  playerPage.start();
  tv.restore();
  const localSettings = RetroCrt.watchPlaybackPreferences(
    store,
    preferences,
    storage.onChanged,
    displayMemory,
    {
      importedChanged: library.importedChanged,
      updateProfile: profiles.updateProfile,
      updateCustom,
      ready: library.ready,
    },
  );
  RetroCrt.bindPlayerMessages(runtime, store, popup.bridge, guard, displayMemory, {
    enabled,
    base: catalog.base,
    presenting: () => !!session.current?.presenting,
    editing,
    pending,
    parametersDirty,
    diagnostics: diagnostics.diagnostics,
    selectFilter,
    playerReady,
    toggleComparison,
    setPower,
    busy: sampling,
  });
  panel.observeAppearance();
  startup.start(localSettings);
})();
