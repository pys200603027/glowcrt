namespace RetroCrt {
  type Key = keyof TelevisionSettings;
  const labels: Record<Key, [string, string]> = {
    cabinet: [RetroCrt.uiLabels.cabinet, "Cabinet"],
    linked: [RetroCrt.uiLabels.linkSwitches, "Link switches"],
    wear: [RetroCrt.uiLabels.wear, "Cabinet wear"],
    osdStation: [RetroCrt.uiLabels.stationLogo, "Station logo"],
    osdArt: [RetroCrt.uiLabels.logoStyle, "Logo style"],
    osdPlacement: [RetroCrt.uiLabels.logoPosition, "Placement"],
    osdClock: [RetroCrt.uiLabels.fullscreenClock, "Clock"],
    osdTime: [RetroCrt.uiLabels.clockMode, "Clock mode"],
    osdChannel: [RetroCrt.uiLabels.channelEffect, "Channel"],
    osdTransport: [RetroCrt.uiLabels.transportOverlay, "Seek & volume OSD"],
    snow: [RetroCrt.uiLabels.snow, "TV Static"],
    snowStyle: [RetroCrt.uiLabels.snowStyle, "Static Style"],
    bezel: [RetroCrt.uiLabels.bezel, "TV Bezel"],
    layout: [RetroCrt.uiLabels.displayMode, "Layout"],
    reflection: [RetroCrt.uiLabels.reflection, "Screen Reflection"],
    strength: [RetroCrt.uiLabels.reflectionStrength, "Reflection Strength"],
    glare: [RetroCrt.uiLabels.glare, "Glass Glare"],
    glareStrength: [RetroCrt.uiLabels.glareStrength, "Glare Strength"],
    specular: [RetroCrt.uiLabels.specular, "Specular"],
    diffuse: [RetroCrt.uiLabels.diffuse, "Diffuse"],
    softness: [RetroCrt.uiLabels.softness, "Specular Softness"],
    highlight: [RetroCrt.uiLabels.glassHighlight, "Glass Edge Highlight"],
    glareStyle: [RetroCrt.uiLabels.glareStyle, "Glare Style"],
    glareX: [RetroCrt.uiLabels.horizontal, "Horizontal Position"],
    glareY: [RetroCrt.uiLabels.vertical, "Vertical Position"],
  };

  function row(key: Key) {
    const choices = optionsFor(key);
    const options = choices && Object.entries(choices);
    const [cn, en] = labels[key];
    const label = `<span>${cn}<small lang="en">${en}</small></span>`;
    const id = "retrocrt-tv-" + key;
    const attrs = `id="${id}" data-optic="${key}"`;
    if (options && (key === "cabinet" || key === "osdArt" || key === "osdPlacement" || key === "osdTime")) {
      return `<div class="rc-optic"><label for="${id}">${label}</label><div class="rc-dial">
        <button type="button" data-delta="-1" aria-controls="${id}" aria-label="${RetroCrt.uiLabels.previous}">◀</button>
        <select ${attrs}>${options.map(([value, text]) => `<option value="${value}">${text}</option>`).join("")}</select>
        <button type="button" data-delta="1" aria-controls="${id}" aria-label="${RetroCrt.uiLabels.next}">▶</button>
      </div></div>`;
    }
    if (options)
      return `<label class="rc-optic">${label}<select ${attrs}>${options
        .map(([value, text]) => `<option value="${value}">${text}</option>`)
        .join("")}</select></label>`;
    if (typeof televisionDefaults[key] === "boolean")
      return `<label class="rc-optic">${label}<input type="checkbox" role="switch" class="switch retrocrt-switch" ${attrs}></label>`;
    return `<div class="rc-slider"><div class="rc-optic"><label for="${id}">${label}</label><output for="${id}"></output></div>
      <input type="range" min="0" max="100" step="1" ${attrs}></div>`;
  }

  export const powerLinkArt = `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M10 7H8a5 5 0 0 0 0 10h2m4 0h2a5 5 0 0 0 0-10h-2M8 12h8"/>
    <path d="M9 7H7a5 5 0 0 0 0 10h1m7 0h2a5 5 0 0 0 0-10h-1M7 12h2m6 0h2M11 3l1 3m0 12 1 3"/>
  </svg>`;
  export function showPowerLink(button: HTMLButtonElement, linked: boolean) {
    button.setAttribute("aria-pressed", String(linked));
    button.setAttribute("aria-label", copy(RetroCrt.uiLabels.linkPower));
    button.title = linked ? RetroCrt.translate("unlinkHint") : RetroCrt.translate("linkHint");
  }

  export function cabinetStrip(root: HTMLElement, edit: (key: "cabinet", value: CabinetId) => void) {
    const strip = requiredElement(root, "#cabinet-quick");
    strip.innerHTML = `<button type="button" data-delta="-1" aria-label="${RetroCrt.uiLabels.previous}"></button>
      <strong data-cabinet-name></strong><button type="button" data-delta="1" aria-label="${RetroCrt.uiLabels.next}"></button>`;
    let current: CabinetId = "classic";
    const name = requiredElement(strip, "[data-cabinet-name]");
    const buttons = strip.querySelectorAll<HTMLButtonElement>("[data-delta]");
    for (const b of buttons)
      b.addEventListener("click", () => {
        const next = nextTVChoice("cabinet", current, Number(b.dataset.delta));
        edit("cabinet", next);
      });
    return (settings: TelevisionSettings, disabled: boolean) => {
      current = settings.cabinet;
      strip.hidden = false;
      name.textContent = copy(cabinetThemes[current].label);
      for (const b of buttons) b.disabled = disabled || !settings.bezel;
    };
  }

  export const tvTemplate = `<div class="rc-optics">
    <div class="rc-scroll">
      <div class="rc-group">${row("bezel")}${row("linked")}
        ${row("cabinet")}
        ${row("layout")}${row("wear")}</div>
      <details class="rc-group rc-osd-settings" open><summary>${RetroCrt.uiLabels.osdSettings}</summary>
        ${row("osdTransport")}
        ${row("osdStation")}
        ${row("osdArt")}
        ${row("osdPlacement")}
        ${row("osdClock")}
        ${row("osdTime")}
        ${row("osdChannel")}
      </details>
      <div class="rc-group">${row("reflection")}${row("strength")}</div>
      <div class="rc-group">${row("glare")}${row("glareStrength")}</div>
      <div class="rc-group">${row("snow")}${row("snowStyle")}</div>
      <details class="rc-group"><summary>${RetroCrt.uiLabels.advanced}</summary>
        ${row("specular")}${row("diffuse")}${row("softness")}${row("highlight")}
        ${row("glareStyle")}
        ${row("glareX")}${row("glareY")}
      </details>
    </div>
    <div class="rc-footer"><span role="status"></span><button type="button" class="ghost" data-tv-reset>${RetroCrt.uiLabels.resetDefaults}</button></div>
  </div>`;

  export function tvNote(state: PopupPlayback["bezelState"]) {
    if (state === "compare") return RetroCrt.translate("viewingOriginalNoEffects");
    if (state === "omitted") return RetroCrt.translate("frameOmitted");
    if (state === "failed") return RetroCrt.translate("bezelUnavailable");
    if (state === "waiting") return RetroCrt.translate("waitingPicture");
    return "";
  }

  export function bindTV(root: HTMLElement, edit: (change: TVEdit) => void, reset: () => void) {
    const area = requiredElement(root, ".rc-optics");
    const controls = [...area.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-optic]")];
    const button = requiredElement<HTMLButtonElement>(area, "[data-tv-reset]");
    button.addEventListener("click", reset);
    const status = requiredElement(area, '[role="status"]');
    const refresh = controls.map((el) => bindOptic(area, el, el.dataset.optic, edit));
    return (settings: TelevisionSettings, disabled: boolean, note: string) => {
      button.disabled = disabled;
      const message = note || (!disabled && !settings.bezel ? RetroCrt.translate("osdIndependent") : "");
      if (status.textContent !== message) status.textContent = message;
      for (const draw of refresh) draw(settings, disabled);
    };
  }
  type Optic = HTMLInputElement | HTMLSelectElement;
  function bindOptic(area: HTMLElement, el: Optic, key: unknown, edit: (change: TVEdit) => void) {
    if (!isTVKey(key)) throw Error("Invalid TV control: " + String(key));
    const output =
      el.type === "range" ? requiredElement<HTMLOutputElement>(area, `output[for="${el.id}"]`) : null;
    const steps = area.querySelectorAll<HTMLButtonElement>(`[data-delta][aria-controls="${el.id}"]`);
    if (el instanceof HTMLSelectElement) {
      for (const button of steps) {
        button.addEventListener("click", () => {
          if (el.disabled) return;
          el.selectedIndex = (el.selectedIndex + Number(button.dataset.delta) + el.length) % el.length;
          el.dispatchEvent(new Event("input", { bubbles: true }));
        });
      }
    }
    el.addEventListener("input", () => {
      if (el.disabled) return;
      const value =
        el instanceof HTMLSelectElement ? el.value : el.type === "checkbox" ? el.checked : el.valueAsNumber;
      const change = { key, value };
      if (!isTVEdit(change)) return;
      if (output) output.value = value + "%";
      edit(change);
    });
    return (settings: TelevisionSettings, disabled: boolean) => {
      el.disabled = tvDisabled(key, settings, disabled);
      for (const button of steps) button.disabled = el.disabled;
      const value = settings[key];
      if (el instanceof HTMLInputElement && typeof value === "boolean") paintSwitch(el, value);
      else if (!el.matches(":active")) {
        if (el.value !== String(value)) el.value = String(value);
        if (output) output.value = value + "%";
      }
    };
  }
  export function bindQuickTV(home: HTMLElement, edit: (change: TVEdit) => void) {
    const refresh = [...home.querySelectorAll<HTMLElement>("[data-quick]")].map((slot) => {
      const key = slot.dataset.quick;
      if (!isTVKey(key)) throw Error("Invalid TV shortcut: " + key);
      const options = optionsFor(key);
      let el: Optic;
      if (options) {
        el = document.createElement("select");
        for (const [value, label] of Object.entries(options)) {
          el.append(
            new Option(key === "osdPlacement" && value === "fly" ? RetroCrt.uiLabels.flyDelay : label, value),
          );
        }
      } else {
        el = document.createElement("input");
        if (typeof televisionDefaults[key] === "boolean") {
          el.type = "checkbox";
          el.setAttribute("role", "switch");
          el.className = "switch retrocrt-switch";
        } else {
          el.type = "range";
          el.min = "0";
          el.max = "100";
          el.step = "1";
        }
      }
      el.id = "quick-" + key;
      el.setAttribute("aria-label", slot.getAttribute("aria-label") ?? labels[key][0]);
      slot.removeAttribute("aria-label");
      slot.prepend(el);
      return bindOptic(slot, el, key, edit);
    });
    return (settings: TelevisionSettings, disabled: boolean) => {
      for (const draw of refresh) draw(settings, disabled);
    };
  }
}
