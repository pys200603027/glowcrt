namespace RetroCrt {
  // The menu is a view of the current player. Only the highlighted row is local.
  type Line = "linked" | "filter" | "cabinet" | "logo" | "place" | "clock";
  type Step = -1 | 1;
  interface Commands {
    step: (direction: Step) => void;
    power: (on: boolean) => void;
    toggleEffects: () => void;
    edit: (change: TVEdit) => void;
    page: (page: "adjust" | "bezel" | "browse") => void;
  }

  const menuSVG = (d: string) =>
    '<svg aria-hidden="true" viewBox="0 0 16 16" fill-rule="evenodd"><path d="' + d + '"/></svg>';
  const prevMark = menuSVG("M10 2h2v12h-2v-2H8v-2H6V9H4V7h2V6h2V4h2Z");
  const nextMark = menuSVG("M6 2H4v12h2v-2h2v-2h2V9h2V7h-2V6H8V4H6Z");

  // Same bitmap grid as VOL / FF. Text and action labels remain accessible.
  export function stampPages(root: HTMLElement) {
    for (const [selector, stamp] of [
      [".retrocrt-parameter-head .retrocrt-heading", "PICTURE"],
      [".retrocrt-tv-page header, #popup-bezel header", "TV SET"],
      [".retrocrt-confirm header", "SAVE"],
      [".rc-profiles header", "PRESET"],
    ]) {
      const host = root.querySelector(selector);
      if (!host) continue;
      const tag = document.createElement("span");
      tag.className = "rc-legend";
      tag.setAttribute("aria-hidden", "true");
      tag.innerHTML = readout(stamp);
      host.append(tag);
    }
  }
  export function bindTuner(root: HTMLElement, actions: Commands) {
    const keys: Line[] = ["filter", "cabinet", "linked", "logo", "place", "clock"];
    const rows = keys.map(
      (key) => `<div class="rc-channel" data-tune="${key}">
      <button type="button" data-action="toggle"><span data-label></span>${key === "place" ? menuSVG("M2 1h2v8h7V6l4 4-4 4v-3H2Z") : '<i class="rc-state" aria-hidden="true"></i>'}</button>
      <button type="button" data-dir="-1">${prevMark}</button>
      <button type="button" data-value><span></span></button>
      <button type="button" data-dir="1">${nextMark}</button>
    </div>`,
    );
    root.className = "rc-tuner";
    root.hidden = true;
    root.setAttribute("role", "group");
    root.innerHTML = `<div class="rc-signal">${readout("TV MENU")}<span role="status"></span>
      <label class="rc-master"><b></b><button type="button" role="switch" class="retrocrt-switch" aria-checked="false"></button></label>
    </div>
      <div class="rc-lines">${rows.join("")}</div>
      <div class="rc-keys"><button type="button" data-nav="adjust" data-short="Adjust" title="${RetroCrt.uiLabels.adjust}">${RetroCrt.uiLabels.adjust}</button>
        <button type="button" data-nav="bezel" data-short="Bezel" title="${RetroCrt.uiLabels.bezelSettings}">${RetroCrt.uiLabels.bezelSettings}</button>
        <button type="button" data-nav="browse" data-short="Library" title="${RetroCrt.uiLabels.library}">${RetroCrt.uiLabels.library}</button><button class="retrocrt-original retrocrt-icon" type="button" aria-label="${RetroCrt.uiLabels.showOriginal}" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 2v20"/><path d="M15 8h3v8h-3z" fill="currentColor" stroke="none"/></svg><span>${RetroCrt.uiLabels.compare}</span></button></div>`;
    const master = root.querySelector<HTMLButtonElement>(".rc-master button")!;
    const caption = root.querySelector<HTMLElement>(".rc-master b")!;
    // Native disabled during a first load would drop focus and route Esc to the player.
    master.addEventListener("click", () => {
      if (master.getAttribute("aria-disabled") !== "true") actions.toggleEffects();
    });
    const alert = root.querySelector<HTMLElement>('[role="status"]')!;
    let state: MenuState | undefined;
    let index = -1;
    const lines = keys.map((key) => {
      const el = root.querySelector<HTMLElement>(`[data-tune="${key}"]`)!;
      return {
        el,
        target: el.querySelector<HTMLButtonElement>("[data-value]")!,
        badge: el.querySelector<HTMLElement>(".rc-state"),
        buttons: [
          ...el.querySelectorAll<HTMLButtonElement>(
            "button[data-action=toggle],button[data-value],button[data-dir]",
          ),
        ],
        label: el.querySelector<HTMLElement>("[data-label]")!,
        toggleButton: el.querySelector<HTMLButtonElement>("[data-action=toggle]")!,
        value: el.querySelector<HTMLElement>("[data-value] span"),
      };
    });
    function light(i: number) {
      if (i === index) return;
      if (index >= 0) lines[index].el.removeAttribute("data-lit");
      index = i;
      lines[i].el.setAttribute("data-lit", "");
    }
    function change(key: Line, step: Step, toggle = false) {
      if (!state || state.locked) return;
      const s = state.television;
      switch (key) {
        case "linked":
          if (state.phase !== "applying") actions.edit({ key: "linked", value: !s.linked });
          break;
        case "filter":
          if (toggle) actions.power(!state.enabled);
          else actions.step(step);
          break;
        case "cabinet":
          if (toggle || !s.bezel) actions.edit({ key: "bezel", value: !s.bezel });
          else actions.edit({ key: "cabinet", value: nextTVChoice("cabinet", s.cabinet, step) });
          break;
        case "logo":
          if (toggle || !s.osdStation) actions.edit({ key: "osdStation", value: !s.osdStation });
          else actions.edit({ key: "osdArt", value: nextTVChoice("osdArt", s.osdArt, step) });
          break;
        case "place":
          if (s.osdStation)
            actions.edit({ key: "osdPlacement", value: nextTVChoice("osdPlacement", s.osdPlacement, step) });
          break;
        case "clock":
          if (toggle || !s.osdClock) actions.edit({ key: "osdClock", value: !s.osdClock });
          else actions.edit({ key: "osdTime", value: nextTVChoice("osdTime", s.osdTime, step) });
          break;
      }
    }
    function focus(i = index) {
      const line = lines[i];
      if (line.target.disabled) i = lines.findIndex((l) => !l.target.disabled);
      (i >= 0 ? lines[i].target : root.querySelector<HTMLButtonElement>("[data-nav=browse]"))?.focus({
        preventScroll: true,
      });
    }
    lines.forEach(({ el, buttons, target }, i) => {
      el.addEventListener("pointerenter", () => {
        if (!target.disabled) light(i);
      });
      el.addEventListener("focusin", () => light(i));
      buttons.forEach((b) =>
        b.addEventListener("click", () => {
          light(i);
          change(keys[i], b.dataset.dir === "-1" ? -1 : 1, b.dataset.action === "toggle");
        }),
      );
    });
    root.querySelectorAll<HTMLButtonElement>("[data-nav]").forEach((b) => {
      b.addEventListener("click", () => actions.page(b.dataset.nav as "adjust" | "bezel" | "browse"));
    });
    root.addEventListener("keydown", (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !e.key.startsWith("Arrow")) return;
      if (e.target === master) {
        e.preventDefault();
        if (e.key === "ArrowDown") focus(0);
        else if (e.key === "ArrowUp") focus(keys.length - 1);
        return;
      }
      if ((e.target as HTMLElement).closest(".rc-keys") && e.key !== "ArrowUp") return;
      e.preventDefault();
      const step = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 1;
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        for (let n = 1; n <= keys.length; n++) {
          const i = (index + n * step + keys.length) % keys.length;
          if (!lines[i].target.disabled) {
            focus(i);
            break;
          }
        }
      } else if (!lines[index].target.disabled) {
        focus(index);
        change(keys[index], step);
      }
    });
    light(0);
    function paint(s: MenuState) {
      state = s;
      const v = s.television;
      const on = s.enabled || v.bezel;
      const label = copy(RetroCrt.uiLabels.power);
      if (caption.textContent !== label) caption.textContent = label;
      master.setAttribute("aria-label", label);
      paintSwitch(master, on);
      master.setAttribute("aria-disabled", String(s.locked || s.phase === "applying"));
      master.title = caption.title = s.paused
        ? copy(RetroCrt.uiLabels.resumeEffects)
        : translate(on ? "turnEffectsOff" : "turnEffectsOn");
      const toggles: Partial<Record<Line, boolean>> = {
        filter: s.enabled,
        cabinet: v.bezel,
        linked: v.linked,
        logo: v.osdStation,
        clock: v.osdClock,
      };
      const values: Record<Line, string> = {
        linked: copy(v.linked ? RetroCrt.uiLabels.together : RetroCrt.uiLabels.independently),
        filter: s.name || copy(RetroCrt.uiLabels.unselected),
        cabinet: copy(cabinetThemes[v.cabinet].label),
        logo: copy(tvChoices.osdArt[v.osdArt]),
        place: copy(
          {
            left: RetroCrt.uiLabels.topLeft,
            right: RetroCrt.uiLabels.topRight,
            fly: RetroCrt.uiLabels.flyAfterStart,
          }[v.osdPlacement],
        ),
        clock: copy(tvChoices.osdTime[v.osdTime]),
      };
      const note =
        s.notice ||
        (s.phase === "waiting"
          ? RetroCrt.uiLabels.waitingForPlayback
          : s.phase === "applying"
            ? RetroCrt.uiLabels.loading
            : s.phase === "fallback" || s.bezelState === "failed"
              ? RetroCrt.uiLabels.inactive
              : s.phase === "comparison"
                ? RetroCrt.uiLabels.comparison
                : s.bezelState === "omitted"
                  ? RetroCrt.uiLabels.omitted
                  : s.dirty
                    ? RetroCrt.uiLabels.unsaved
                    : s.paused
                      ? RetroCrt.uiLabels.original
                      : "");
      const info = copy(note);
      if (alert.textContent !== info) alert.textContent = alert.title = info;
      root.title = copy(RetroCrt.uiLabels.navigationHint);
      lines.forEach(({ el, badge, buttons, label, value, toggleButton }, i) => {
        const key = keys[i],
          name = menuLabel(key);
        const short =
          key === "linked"
            ? copy(RetroCrt.uiLabels.link)
            : key === "filter" && s.imported
              ? RetroCrt.translate("importAction")
              : !english()
                ? name
                : key === "place"
                  ? "Place"
                  : name;
        const unavailable = key === "place" && tvDisabled("osdPlacement", v, false);
        const disabled =
          unavailable ||
          s.locked ||
          (key === "linked" && s.phase === "applying") ||
          (key === "filter" && !s.hasFilters);
        const on = toggles[key];
        const val = values[key];
        const toggle = on !== undefined;
        if (label.textContent !== short) label.textContent = short;
        const visible = key === "filter" && s.imported ? val.replace(/^RetroCRT[- ]/i, "") : val;
        if (value && value.textContent !== visible) value.textContent = visible;
        el.toggleAttribute("data-off", on === false);
        if (toggle && badge) {
          const text = copy(on ? RetroCrt.uiLabels.on : RetroCrt.uiLabels.off);
          if (badge.textContent !== text) badge.textContent = text;
          toggleButton.setAttribute("role", "switch");
          paintSwitch(toggleButton, on);
        }
        buttons.forEach((b) => {
          b.disabled = disabled;
          const paired = v.linked && (key === "filter" || key === "cabinet");
          const hint =
            key === "linked"
              ? copy(v.linked ? RetroCrt.uiLabels.independently : RetroCrt.uiLabels.together)
              : b.dataset.action === "toggle" && toggle
                ? paired
                  ? on
                    ? RetroCrt.translate("turnBothOff")
                    : RetroCrt.translate("turnBothOn")
                  : on
                    ? RetroCrt.translate("powerOff")
                    : RetroCrt.translate("powerOn")
                : copy(b.dataset.dir === "-1" ? RetroCrt.uiLabels.previous : RetroCrt.uiLabels.next);
          const position = key === "filter" && !s.position.startsWith("0/") ? " " + s.position : "";
          b.title = name + position + " · " + val + " · " + hint;
          b.setAttribute("aria-label", b.dataset.action === "toggle" && toggle ? name : b.title);
        });
      });
      if (lines[index].target.disabled) light(0);
      root.setAttribute("aria-label", copy(RetroCrt.uiLabels.tvMenu));
    }
    // A selected row already has a reverse-video cursor. Outline individual
    // buttons only for explicit keyboard navigation, never two rows at once.
    root.addEventListener("pointermove", () => root.removeAttribute("data-keys"));
    root.addEventListener("pointerdown", () => root.removeAttribute("data-keys"));
    root.addEventListener("keydown", (e) => {
      if (e.key === "Tab") root.toggleAttribute("data-keys", true);
    });
    return { paint, focus };
  }
}
