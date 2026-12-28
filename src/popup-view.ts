namespace RetroCrt {
  export interface PopupActions {
    read(): PopupPlayback | null;
    send(command: PopupAction): void;
  }

  export function popupElement<T extends HTMLElement = HTMLElement>(id: string): T {
    return requiredElement<T>(document, "#" + id);
  }

  // The home and sampling pages show the same selection and feedback.
  export function bindPopupView({ read, send }: PopupActions) {
    const find = popupElement;
    const controls = find("controls");
    const status = find("status");
    const feedback = find("feedback");
    const power = find<HTMLInputElement>("power");
    const bezel = find<HTMLInputElement>("bezel");
    const current = find("current-name");
    const original = find("current-original");
    const currentFilter = find("current-filter");
    const bezelControl = find("effect-switches");
    const linkPower = find<HTMLButtonElement>("link-power");
    const sampleOpen = find<HTMLButtonElement>("sample-open");
    const home = find("popup-home");
    const connectionStatus = find("connection-status");
    const master = find<HTMLButtonElement>("master");
    const compare = find<HTMLButtonElement>("compare");
    const bezelPage = find("popup-bezel");
    const parameterOpen = find<HTMLButtonElement>("parameters-open");
    linkPower.innerHTML = powerLinkArt;
    const bezelOpen = find<HTMLButtonElement>("bezel-open");
    bezelPage.insertAdjacentHTML("beforeend", tvTemplate);
    const sendTV = (edit: TVEdit) => send({ action: "optic", ...edit });
    const drawTV = bindTV(bezelPage, sendTV, () => send({ action: "television-reset" }));
    const sampleFeedback = find("sample-feedback");
    const sampleMode = find<HTMLSelectElement>("sample-mode");
    const sampleSegment = find<HTMLInputElement>("sample-segment");
    const sampleStatus = find("sample-status");
    const sampleButtons = find("sample-controls").querySelectorAll<HTMLButtonElement>("[data-sample]");
    const profilePage = find("profiles"),
      profileOpen = find<HTMLButtonElement>("profiles-open");
    profileOpen.innerHTML = profileIcon + `<span>${uiLabels.profile}</span>`;
    profilePage.innerHTML = profileTemplate;
    const drawProfiles = bindProfiles(profilePage, send);
    const quickModel = cabinetStrip(home, (key, value) => send({ action: "optic", key, value }));
    const drawQuickTV = bindQuickTV(home, sendTV);
    const sampleCurrent = find("sample-current");
    const sampleOriginal = find("sample-original");
    const samplePlayback = find("sample-playback");
    const modelStrip = find("model-strip");

    function render(playback: PopupPlayback): void {
      const { phase, selected } = playback;
      const bezelFailed = playback.bezelState === "failed" && phase !== "fallback";
      const message = bezelFailed ? tvNote("failed") : phase === "on" ? "" : copy(describePhase(playback));
      status.dataset.phase = bezelFailed ? "fallback" : phase;
      status.textContent = status.title = message;
      currentFilter.dataset.filterState =
        phase === "on" ? "applied" : phase === "off" && selected ? "remembered" : "";
      controls.hidden = bezelControl.hidden = false;
      sampleOpen.hidden = !showSampling && !playback.locked;
      connectionStatus.hidden = true;
      const disabled = playback.locked || phase === "waiting";
      bezelOpen.disabled = false;
      showPowerLink(linkPower, playback.television.linked);
      linkPower.disabled = power.disabled = bezel.disabled = disabled || playback.saving;
      paintSwitch(power, playback.enabled);
      paintSwitch(bezel, playback.bezel);
      profileOpen.disabled = false;
      drawProfiles(playback.profiles);
      drawTV(playback.television, bezel.disabled, tvNote(playback.bezelState));
      modelStrip.hidden = false;
      quickModel(playback.television, bezel.disabled);
      drawQuickTV(playback.television, bezel.disabled);
      master.disabled = disabled || playback.saving || phase === "applying";
      const active = playback.enabled || playback.bezel;
      master.setAttribute("aria-pressed", String(active));
      master.title = active ? translate("disableAll") : copy(uiLabels.resumeEffects);
      master.setAttribute("aria-label", master.title);
      compare.disabled =
        disabled || phase === "applying" || !(playback.enabled || playback.bezel || playback.comparison);
      compare.setAttribute("aria-pressed", String(playback.comparison));
      compare.title = copy(
        playback.comparison
          ? uiLabels.endComparison
          : playback.enabled
            ? uiLabels.splitView
            : uiLabels.showOriginal,
      );
      compare.setAttribute("aria-label", compare.title);
      parameterOpen.disabled = !selected;
      if (document.activeElement !== sampleMode) sampleMode.value = playback.sample.mode;
      if (document.activeElement !== sampleSegment) sampleSegment.value = playback.sample.segment;
      const sampleText = localize(playback.sample.status);
      sampleStatus.textContent = sampleStatus.title = playback.sample.interrupted
        ? localize(msg("sampleInterrupted", sampleText))
        : sampleText;
      for (const button of sampleButtons) {
        if (button.dataset.sample !== "stop" && button.dataset.sample !== "export")
          button.disabled = disabled;
      }
      const title = selected?.title ?? copy(uiLabels.unselected);
      const subtitle = selected?.subtitle ?? "";
      const detail = [selected?.title, selected?.detail, selected?.description].filter(Boolean).join(" · ");
      current.textContent = sampleCurrent.textContent = title;
      current.title = sampleCurrent.title = detail;
      original.textContent = sampleOriginal.textContent = subtitle;
      original.hidden = sampleOriginal.hidden = !subtitle || subtitle === title;
      samplePlayback.dataset.phase = phase;
      samplePlayback.textContent = samplePlayback.title = message || copy(uiLabels.applied);
    }
    function showFeedback(text: string, connectionText?: string): void {
      if (connectionText !== undefined) connectionStatus.textContent = connectionText;
      feedback.textContent = feedback.title = text;
      feedback.hidden = !text;
      status.hidden = !!text;
      sampleFeedback.textContent = sampleFeedback.title = text;
      sampleFeedback.hidden = !text;
      sampleStatus.hidden = !!text;
    }

    function unavailable(reason: PopupUnavailable): void {
      modelStrip.hidden = true;
      controls.hidden = bezelControl.hidden = sampleOpen.hidden = true;
      connectionStatus.hidden = false;
      master.disabled = bezelOpen.disabled = profileOpen.disabled = power.disabled = compare.disabled = true;
      status.dataset.phase = reason === "unsupported" ? "unsupported" : "unavailable";
    }

    const configureSample = (operation: SampleOperation) =>
      send({
        action: "sample",
        operation,
        mode: sampleMode.value as SampleMode,
        segment: sampleSegment.value,
      });
    sampleMode.addEventListener("change", () => configureSample("configure"));
    sampleSegment.addEventListener("input", () => configureSample("configure"));
    for (const button of sampleButtons) {
      button.addEventListener("click", () => configureSample(button.dataset.sample as SampleOperation));
    }
    master.addEventListener("click", () => send({ action: "toggle-effects" }));
    linkPower.addEventListener("click", () =>
      send({ action: "optic", key: "linked", value: !read()?.television.linked }),
    );
    power.addEventListener("change", () => {
      const value = power.checked;
      paintSwitch(power, read()?.enabled ?? false);
      send({ action: "power", enabled: value });
    });
    bezel.addEventListener("change", () => {
      const value = bezel.checked;
      paintSwitch(bezel, read()?.bezel ?? false);
      send({ action: "bezel", enabled: value });
    });

    compare.addEventListener("click", () => send({ action: "compare" }));
    return { render, showFeedback, unavailable };
  }
}
