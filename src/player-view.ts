namespace RetroCrt {
  export function createPlayerView() {
    const portal = document.createElement("div");
    portal.className = "retrocrt-portal";
    portal.hidden = true;
    const entry = document.createElement("div");
    entry.className = "retrocrt-entry-host";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "retrocrt-entry";
    button.setAttribute("aria-label", RetroCrt.uiLabels.launcher);
    button.setAttribute("aria-controls", "retrocrt-picker");
    button.setAttribute("aria-expanded", "false");
    button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
    stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
    <g class="retrocrt-tube">
      <rect x="2.7" y="3.5" width="18.6" height="14.1" rx="3.1"/>
      <path class="retrocrt-scan" d="M7.2 8.4h9.6M7.2 12.6h9.6"/>
      <path d="M8 21h8"/>
    </g>
  </svg>`;
    entry.append(button);
    const picker = document.createElement("div");
    picker.id = "retrocrt-picker";
    picker.className = "retrocrt-picker";
    picker.hidden = true;
    portal.append(picker);
    picker.innerHTML = `
    <section class="retrocrt-page rc-profiles" data-page="profiles" hidden>${RetroCrt.profileTemplate}</section>
    <section class="retrocrt-page retrocrt-tv-page" data-page="bezel" aria-label="${RetroCrt.uiLabels.bezelSettings}" hidden>
      <header class="retrocrt-heading"><button class="retrocrt-back" type="button" data-home aria-label="${RetroCrt.uiLabels.backHome}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 5-7 7 7 7"/></svg></button><strong>${RetroCrt.uiLabels.bezelSettings}</strong></header>
      ${RetroCrt.tvTemplate}
    </section>
    <section class="retrocrt-page retrocrt-library" data-page="browse" aria-label="${RetroCrt.uiLabels.browse}" hidden>
      <header class="retrocrt-heading"><button class="retrocrt-back" type="button" data-home aria-label="${RetroCrt.uiLabels.backHome}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 5-7 7 7 7"/></svg></button><strong class="rc-standard-title">${RetroCrt.uiLabels.browse}</strong><strong class="rc-tv-title" data-short="Library">${RetroCrt.uiLabels.library}</strong><div class="retrocrt-heading-actions"><button type="button" class="retrocrt-icon rcp-open" title="${RetroCrt.uiLabels.profiles}" aria-label="${RetroCrt.uiLabels.profiles}">${RetroCrt.profileIcon}<span>${RetroCrt.uiLabels.profile}</span></button></div></header>
      <div class="retrocrt-search-row"><input class="retrocrt-search" type="search" placeholder="${RetroCrt.uiLabels.searchLibrary}" aria-label="${RetroCrt.uiLabels.searchFilters}"><button type="button" class="retrocrt-search-clear" aria-label="${RetroCrt.uiLabels.clearSearch}" title="${RetroCrt.uiLabels.clearSearch}" hidden>×</button></div>
      <div class="retrocrt-filters" role="group" aria-label="${RetroCrt.uiLabels.filterScope}">
        <button type="button" data-filter="all" aria-pressed="true">${RetroCrt.uiLabels.all}</button>
        <button type="button" data-filter="imported" aria-pressed="false">${RetroCrt.uiLabels.imported}</button>
        <button type="button" data-filter="favorites" aria-pressed="false">${RetroCrt.uiLabels.favorites}</button>
      </div>
      <div class="retrocrt-list"></div>
    </section>
    <section class="retrocrt-page retrocrt-parameters" data-page="adjust" aria-label="${RetroCrt.uiLabels.adjust}" hidden>
      ${RetroCrt.parameterEditorTemplate}
    </section>
    <section class="retrocrt-page retrocrt-confirm" data-page="confirm" hidden>
      <header class="retrocrt-heading"><strong>${RetroCrt.uiLabels.unsavedTitle}</strong></header>
      <p>${RetroCrt.uiLabels.unsavedHint}</p>
      <p data-switch-target></p>
      <button type="button" data-switch="save">${RetroCrt.uiLabels.saveAndSwitch}</button>
      <button type="button" data-switch="discard">${RetroCrt.uiLabels.discardAndSwitch}</button>
      <button type="button" data-switch="cancel">${RetroCrt.uiLabels.cancel}</button>
    </section>
    <p class="retrocrt-parameter-notice" aria-live="polite"></p>`;
    const tunerRoot = document.createElement("div");
    picker.append(tunerRoot);
    picker.dataset.skin = "tv";
    return { portal, entry, button, picker, tunerRoot };
  }

  export function bindPlayerButton(
    { button, picker }: ReturnType<typeof createPlayerView>,
    setPicker: (show: boolean) => void,
  ) {
    // Animate the glyph only. Fast clicks restart the feedback immediately
    // without queueing work or delaying the actual panel toggle.
    const tube = button.querySelector(".retrocrt-tube")!;
    const scan = tube.querySelector(".retrocrt-scan")!;
    button.addEventListener("click", () => {
      const opening = picker.hidden;
      setPicker(opening);
      for (const animation of tube.getAnimations({ subtree: true })) animation.cancel();
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const timing = { duration: 340, easing: "ease-out" };
      tube.animate(
        [
          { transform: "scale(1)" },
          { transform: "scale(.86)", offset: 0.24 },
          { transform: "scale(1.06)", offset: 0.62 },
          { transform: "scale(1)" },
        ],
        timing,
      );
      scan.animate(
        [
          { transform: "scaleY(1)" },
          { transform: "scaleY(.03)", offset: 0.24 },
          { transform: opening ? "translateY(-2px)" : "translateY(2px)", offset: 0.55 },
          { transform: "scaleY(1)" },
        ],
        timing,
      );
    });
  }

  export function bindSwitchDialog(picker: HTMLElement, choose: (action: SwitchChoice) => void) {
    const target = requiredElement(picker, "[data-switch-target]");
    for (const control of picker.querySelectorAll<HTMLButtonElement>("[data-switch]")) {
      const key = control.dataset.switch;
      if (key === "save" || key === "discard" || key === "cancel")
        control.addEventListener("click", () => choose(key));
    }
    return (title: string) => {
      target.textContent = title ? `${copy(RetroCrt.uiLabels.switchTo)} ${title}` : "";
    };
  }
  export function setPlayerStatus(
    button: HTMLButtonElement,
    code: OutputStatus,
    effect: string,
    detail: string,
  ) {
    button.dataset.status = statusToken[code];
    button.dataset.effect = effect;
    button.title = `GlowCRT · ${detail}`;
  }
}
