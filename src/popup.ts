(() => {
  const { copy, settingsPaths, popupElement: find } = RetroCrt;
  const chrome = RetroCrt.browserAPI<"popup", RetroCrt.PopupPort>();
  let playback: RetroCrt.PopupPlayback | null = null;
  let feedback: string | RetroCrt.Message = "";
  let disconnectedCopy: string = RetroCrt.uiLabels.checkingTab;

  const actions: RetroCrt.PopupActions = { read: () => playback, send };
  const view = RetroCrt.bindPopupView(actions);
  const library = RetroCrt.bindPopupLibrary(actions);
  const editor = RetroCrt.bindPopupEditor(actions);
  const navigation = RetroCrt.bindPopupNavigation(renderEditor);
  const translatePopup = RetroCrt.bindStaticCopy(document.body);
  const connection = RetroCrt.createPopupConnection(chrome, {
    state(next, sessionChanged) {
      playback = next;
      if (sessionChanged) report("");
      render();
    },
    result(reply) {
      if (reply.outcome === "confirm") {
        if (navigation.page === "profiles") window.close();
        else report(RetroCrt.uiLabels.unsavedSwitch);
      } else if (reply.outcome === "error" && reply.message?.code !== "filterFailed") {
        report(reply.message ?? RetroCrt.msg("actionFailed"));
      }
    },
    unavailable,
  });

  function send(command: RetroCrt.PopupAction): void {
    if (!playback) return;
    if (feedback) report("");
    if (!connection.send(command)) report(RetroCrt.uiLabels.disconnected);
  }

  function renderEditor(): void {
    if (playback) editor(playback, feedbackText());
  }

  function render(): void {
    if (!playback) return;
    view.render(playback);
    if (navigation.page === "parameters") renderEditor();
    library.render();
  }

  function feedbackText(): string {
    return typeof feedback === "string" ? copy(feedback) : RetroCrt.localize(feedback);
  }
  function report(message: string | RetroCrt.Message): void {
    feedback = message;
    const text = feedbackText();
    view.showFeedback(text, playback ? undefined : text || copy(disconnectedCopy));
    if (navigation.page === "parameters") renderEditor();
  }

  function unavailable(reason: RetroCrt.PopupUnavailable): void {
    playback = null;
    navigation.reset();
    view.unavailable(reason);
    disconnectedCopy =
      reason === "unsupported"
        ? RetroCrt.uiLabels.unsupportedPage
        : reason === "retry"
          ? RetroCrt.uiLabels.retryConnection
          : RetroCrt.uiLabels.needVideoTab;
    report("");
  }

  for (const [id, path] of [
    ["manage", settingsPaths.library],
    ["import-open", "manager.html#imported"],
  ])
    find(id).addEventListener("click", () => {
      void chrome.tabs
        .create({ url: chrome.runtime.getURL(path) })
        .catch(() => report(RetroCrt.uiLabels.openLibraryFailed));
    });
  find("settings").addEventListener("click", () => {
    void chrome.runtime.openOptionsPage().catch(() => report(RetroCrt.uiLabels.openSettingsFailed));
  });
  window.addEventListener("pagehide", connection.close, { once: true });
  void RetroCrt.watchAppearance(() => {
    RetroCrt.applyAppearance(document.documentElement);
    translatePopup();
    library.updateSearch();
    render();
    report(feedback);
  })
    .then(connection.connect)
    .catch(() => unavailable("no-tab"));
})();
