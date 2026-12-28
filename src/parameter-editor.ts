namespace RetroCrt {
  export const parameterEditorTemplate = `
      <header class="retrocrt-parameter-head">
      <div class="retrocrt-heading"><button class="retrocrt-back" type="button" data-home aria-label="${RetroCrt.uiLabels.backHome}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 5-7 7 7 7"/></svg></button><div class="retrocrt-parameter-header"><strong>${RetroCrt.uiLabels.adjust}</strong><small data-parameter-heading></small></div></div>
        <input type="search" class="retrocrt-search" data-parameter-search aria-label="${RetroCrt.uiLabels.searchOriginal}" placeholder="${RetroCrt.uiLabels.parameterSearch}">
      </header>
      <div class="retrocrt-parameter-scroll">
        <div class="retrocrt-parameter-off" hidden><p>${RetroCrt.uiLabels.previewOff}</p><button type="button" data-enable-preview>${RetroCrt.uiLabels.enableFilter}</button></div>
        <div class="retrocrt-parameter-list"></div>
      </div>
      <footer class="retrocrt-parameter-footer">
        <div class="retrocrt-parameter-status">
          <p data-parameter-state role="status"></p>
          <button type="button" class="retrocrt-status-detail" popovertarget="retrocrt-parameter-feedback" hidden></button>
          <div popover class="retrocrt-detail" id="retrocrt-parameter-feedback" role="region" aria-label="${RetroCrt.uiLabels.parameterHint}">
            <button type="button" popovertarget="retrocrt-parameter-feedback" popovertargetaction="hide" aria-label="${RetroCrt.uiLabels.close}">×</button>
            <p data-parameter-notice></p>
          </div>
        </div>
        <div class="retrocrt-parameter-actions">
          <button type="button" data-parameter="recommend" hidden>${RetroCrt.uiLabels.windowRecommendation}</button>
          <button type="button" data-parameter="reset">${RetroCrt.uiLabels.restoreParameters}</button>
          <button type="button" data-parameter="save">${RetroCrt.uiLabels.saveAs}</button>
          <button type="button" data-parameter="rename" hidden>${RetroCrt.uiLabels.rename}</button>
          <button type="button" data-parameter="delete" hidden>${RetroCrt.uiLabels.remove}</button>
        </div>
      </footer>
`;

  // Owns controls and their focus, while the active video tab owns all effective values.
  export class ParameterEditor {
    private readonly list: HTMLElement;
    private readonly search: HTMLInputElement;
    private state: ParameterEditorState | null = null;
    private structure = "";
    private locked = false;
    private updates = new Map<string, (row: ParameterRow) => void>();

    constructor(
      private readonly root: HTMLElement,
      private readonly edit: (action: ParameterEdit) => void,
      private readonly customActions = true,
    ) {
      this.list = root.querySelector(".retrocrt-parameter-list")!;
      this.search = requiredElement<HTMLInputElement>(root, "[data-parameter-search]");
      this.search.addEventListener("input", () => this.filter());
      root.querySelector("[data-enable-preview]")!.addEventListener("click", () => edit({ kind: "preview" }));
      for (const button of root.querySelectorAll<HTMLButtonElement>("[data-parameter]")) {
        button.addEventListener("click", () =>
          edit({ kind: button.dataset.parameter as "reset" | "save" | "rename" | "delete" }),
        );
      }
    }

    get editing(): boolean {
      const active = document.activeElement;
      return !!active && this.root.contains(active) && active.hasAttribute("data-parameter-number");
    }
    clearSearch(): void {
      this.search.value = "";
    }
    scrollToStart(): void {
      requiredElement(this.root, ".retrocrt-parameter-scroll").scrollTop = 0;
    }
    update(state: ParameterEditorState, locked = false): void {
      this.state = state;
      this.locked = locked;
      const heading = requiredElement(this.root, "[data-parameter-heading]");
      heading.textContent = heading.title = state.heading;
      const status = this.root.querySelector<HTMLElement>("[data-parameter-state]")!;
      status.textContent = copy(
        state.dirty ? RetroCrt.uiLabels.unsavedParameters : RetroCrt.uiLabels.usingPreset,
      );
      if (state.scene) {
        const scene =
          state.scene === "full" ? copy(RetroCrt.uiLabels.fullscreen) : copy(RetroCrt.uiLabels.windowed);
        const message = state.dirty
          ? RetroCrt.uiLabels.saveFailed
          : state.writing
            ? RetroCrt.uiLabels.saving
            : RetroCrt.uiLabels.autoMemory;
        status.textContent = scene + " · " + copy(message);
      }
      status.dataset.dirty = String(state.dirty);
      this.root.querySelector<HTMLElement>(".retrocrt-parameter-off")!.hidden = state.enabled;
      this.root.querySelector<HTMLButtonElement>("[data-enable-preview]")!.disabled = locked;
      const notice = this.root.querySelector<HTMLButtonElement>(".retrocrt-status-detail")!;
      const details = this.root.querySelector<HTMLElement>("#retrocrt-parameter-feedback")!;
      notice.textContent = notice.title = state.notice;
      notice.hidden = !state.notice;
      requiredElement(details, "[data-parameter-notice]").textContent = state.notice;
      if (!state.notice && details.matches(":popover-open")) details.hidePopover();
      for (const button of this.root.querySelectorAll<HTMLButtonElement>("[data-parameter]")) {
        const action = button.dataset.parameter;
        if (action === "reset")
          button.textContent = copy(
            state.scene ? RetroCrt.uiLabels.resetOriginal : RetroCrt.uiLabels.restoreParameters,
          );
        if (action === "save") button.hidden = state.source === "scanlines";
        else if (action === "recommend") button.hidden = state.scene !== "window";
        else
          button.hidden =
            (action === "rename" || action === "delete") && (!state.custom || !this.customActions);
        button.disabled =
          locked ||
          state.saving ||
          (action === "reset"
            ? state.scene
              ? state.original === true && !state.dirty
              : !state.dirty
            : action === "save"
              ? !state.canSave
              : !state.customReady);
      }
      const structure = JSON.stringify([
        state.source,
        state.epoch,
        state.empty,
        state.rows.map(({ value, field, hint, resettable, ...definition }) => definition),
      ]);
      if (this.structure !== structure) {
        this.structure = structure;
        this.filter();
      } else for (const row of state.rows) this.updates.get(row.id)?.(row);
    }

    private filter(): void {
      if (!this.state) return;
      const { rows, empty } = this.state;
      const query = this.search.value.trim().toLowerCase();
      this.list.replaceChildren();
      this.updates.clear();
      const groups = new Map<string, HTMLElement>();
      for (const definition of rows) {
        if (query && !definition.keywords.some((text) => text.includes(query))) continue;
        let group = groups.get(definition.group);
        if (!group) {
          group = document.createElement("section");
          const heading = document.createElement("h4");
          heading.textContent = definition.group;
          group.append(heading);
          groups.set(definition.group, group);
          this.list.append(group);
        }
        group.append(this.row(definition));
      }
      if (!this.list.childElementCount)
        this.list.textContent = rows.length ? copy(RetroCrt.uiLabels.noParametersMatch) : empty;
    }

    private row(definition: ParameterRow): HTMLElement {
      const { id, title, subtitle, originalLabel, control, minimum, maximum, step, unit } = definition;
      const row = document.createElement("div");
      row.className = "retrocrt-parameter";
      row.dataset.parameterRow = id;
      row.dataset.basic = String(definition.basic);
      if (control) row.dataset.control = control;
      const label = document.createElement("div");
      label.className = "retrocrt-parameter-label";
      const heading = document.createElement("strong");
      heading.textContent = title;
      const secondary = document.createElement("small");
      secondary.textContent = subtitle;
      secondary.hidden = !subtitle;
      label.append(heading, secondary);
      row.append(label);
      const name = title === originalLabel ? title : `${title} · ${originalLabel}`;
      let input: HTMLInputElement | HTMLSelectElement | undefined;
      let field: HTMLInputElement | undefined;
      let output: HTMLOutputElement | undefined;
      let reset: HTMLButtonElement | undefined;
      let latest = definition;
      const editValue = (value: number) => this.edit({ kind: "value", id, value });
      if (control === "enum") {
        const select = document.createElement("select");
        for (const option of definition.options)
          select.append(new Option(option.label, String(option.value)));
        select.addEventListener("change", () => editValue(Number(select.value)));
        input = select;
      } else if (control === "boolean") {
        const toggle = document.createElement("input");
        toggle.type = "checkbox";
        toggle.className = "retrocrt-switch";
        toggle.setAttribute("role", "switch");
        toggle.addEventListener("change", () => editValue(toggle.checked ? 1 : 0));
        input = toggle;
      } else if (control === "number") {
        const slider = document.createElement("input");
        slider.type = "range";
        slider.min = String(minimum);
        slider.max = String(maximum);
        slider.step = String(step);
        slider.addEventListener("input", () => editValue(slider.valueAsNumber));
        input = slider;
        const precision = document.createElement("span");
        precision.className = "retrocrt-precision";
        field = document.createElement("input");
        field.type = "text";
        field.inputMode = "decimal";
        field.autocomplete = "off";
        field.spellcheck = false;
        field.dataset.parameterNumber = "";
        field.setAttribute(
          "aria-label",
          `${name} · ${copy(RetroCrt.uiLabels.currentValue)}${unit ? ` (${unit})` : ""}`,
        );
        const suffix = document.createElement("span");
        suffix.textContent = unit;
        suffix.setAttribute("aria-hidden", "true");
        precision.append(field, suffix);
        row.append(precision);
        let canceled = false;
        field.addEventListener("focus", () => {
          canceled = false;
        });
        const numeric = field;
        field.addEventListener("blur", () => {
          const text = numeric.value.trim();
          numeric.value = latest.field;
          if (numeric.isConnected && !canceled && text !== latest.field)
            this.edit({ kind: "text", id, text });
        });
        field.addEventListener("keydown", (event) => {
          event.stopPropagation();
          if (event.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
          event.preventDefault();
          canceled = event.key === "Escape";
          numeric.blur();
        });
      } else {
        output = document.createElement("output");
        output.setAttribute("aria-label", copy(RetroCrt.uiLabels.currentValue));
        row.append(output);
      }
      if (input) {
        input.dataset.uniform = id;
        input.setAttribute("aria-label", name);
        row.append(input);
        reset = document.createElement("button");
        reset.type = "button";
        reset.dataset.parameterReset = "";
        reset.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 11a7 7 0 1 1 2 6M5 11V5m0 6h6"/></svg>`;
        reset.title = `${copy(RetroCrt.uiLabels.reset)} ${title}`;
        reset.setAttribute("aria-label", reset.title);
        reset.addEventListener("click", () => this.edit({ kind: "single-reset", id }));
        row.append(reset);
      }
      const meta = document.createElement("div");
      meta.className = "retrocrt-parameter-meta";
      const description = document.createElement("small");
      description.dataset.parameterDescription = "";
      description.textContent = definition.unavailable || definition.description;
      if (definition.unavailable) description.className = "retrocrt-parameter-warning";
      const hint = document.createElement("small");
      hint.dataset.availability = "";
      hint.className = "retrocrt-parameter-warning";
      const info = document.createElement("button");
      info.type = "button";
      info.title = copy(RetroCrt.uiLabels.technicalDetails);
      info.setAttribute("aria-label", `${info.title} · ${title}`);
      info.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.1"/></svg>`;
      const detail = document.createElement("div");
      detail.className = "retrocrt-detail";
      detail.id = `retrocrt-uniform-${id}`;
      detail.setAttribute("popover", "auto");
      detail.setAttribute("role", "region");
      detail.setAttribute("aria-label", title);
      info.setAttribute("popovertarget", detail.id);
      const close = document.createElement("button");
      close.type = "button";
      close.textContent = "×";
      close.setAttribute("aria-label", copy(RetroCrt.uiLabels.close));
      close.setAttribute("popovertarget", detail.id);
      close.setAttribute("popovertargetaction", "hide");
      const detailTitle = document.createElement("strong");
      detailTitle.textContent = title;
      detail.append(close, detailTitle);
      for (const text of [
        title !== originalLabel ? originalLabel : "",
        `Uniform ID · ${id}`,
        definition.details,
        definition.guide,
        definition.description,
        definition.options.map((option) => option.label).join(" · "),
      ]) {
        if (!text) continue;
        const line = document.createElement("p");
        line.textContent = text;
        detail.append(line);
      }
      meta.append(description, hint, info);
      row.append(meta, detail);
      if (definition.warning) {
        const warning = document.createElement("small");
        warning.className = "retrocrt-parameter-warning";
        warning.textContent = definition.warning;
        row.append(warning);
      }
      const update = (value: ParameterRow) => {
        latest = value;
        if (field && document.activeElement !== field) field.value = value.field;
        if (field) field.disabled = this.locked;
        if (input) {
          input.disabled = this.locked;
          if (input instanceof HTMLInputElement && input.type === "checkbox")
            input.checked = value.value === 1;
          else if (Number(input.value) !== value.value) input.value = String(value.value);
        }
        if (output) output.textContent = value.field + value.unit;
        if (reset) reset.disabled = this.locked || !value.resettable;
        hint.textContent = value.hint;
        hint.hidden = !value.hint;
        description.hidden = !hint.hidden;
        row.toggleAttribute("data-critical", !!(value.hint || value.warning || value.unavailable));
      };
      this.updates.set(id, update);
      update(definition);
      return row;
    }
  }
}
