namespace RetroCrt {
  export const profileIcon =
    '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 3 2 8l10 5 10-5-10-5ZM2 12l10 5 10-5M2 16l10 5 10-5"/></svg>';
  export const profileTemplate = `
    <header class="retrocrt-heading"><button type="button" class="retrocrt-back icon soft" data-home aria-label="${RetroCrt.uiLabels.backHome}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg></button>
      <strong>${RetroCrt.uiLabels.profiles}<small lang="en">Display Profiles</small></strong></header>
    <div class="rcp-snapshot">
      <div class="rcp-summary"></div>
      <form data-profile-form><input data-profile-name aria-label="${RetroCrt.uiLabels.profileName}" placeholder="${RetroCrt.uiLabels.profileName}" required maxlength="60" autocomplete="off">
        <button type="submit">${RetroCrt.uiLabels.saveCurrent}</button></form>
    </div>
    <div class="rcp-list"></div><div class="rcp-message" role="status"></div>`;

  export function bindProfiles(root: HTMLElement, act: (cmd: ProfileAction) => void) {
    const form = requiredElement<HTMLFormElement>(root, "[data-profile-form]"),
      input = requiredElement<HTMLInputElement>(form, "[data-profile-name]");
    const list = root.querySelector<HTMLElement>(".rcp-list")!;
    const status = root.querySelector<HTMLElement>(".rcp-message")!;
    const summary = root.querySelector<HTMLElement>(".rcp-summary")!;
    let submitted = "",
      edit = "",
      remove = "",
      key = "",
      state: ProfileState | undefined;
    const button = (text: string, fn: () => void) => {
      const el = document.createElement("button");
      el.type = "button";
      el.textContent = text;
      el.addEventListener("click", fn);
      return el;
    };
    const cancel = button("", () => {
      edit = remove = input.value = "";
      draw(true);
    });
    form.append(cancel);
    const submit = requiredElement<HTMLButtonElement>(form, '[type="submit"]');
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!state || state.busy || !name) return;
      submitted = name;
      act({ action: "profile", op: edit ? "rename" : "save", id: edit || undefined, name });
    });
    function draw(force = false) {
      if (!state) return;
      const { rows, current, busy, message } = state;
      if (
        edit &&
        (!rows.some((x) => x.id === edit) ||
          (submitted && !busy && rows.some((x) => x.id === edit && x.name === submitted)))
      )
        edit = input.value = "";
      if (!busy && submitted) {
        if (!edit && rows.some((x) => x.name === submitted)) input.value = "";
        submitted = "";
      }
      if (remove && !rows.some((x) => x.id === remove)) remove = "";
      summary.textContent = summary.title = current;
      status.textContent = status.title = message;
      submit.disabled = busy;
      cancel.hidden = !edit;
      cancel.textContent = copy(RetroCrt.uiLabels.cancel);
      submit.textContent = edit ? RetroCrt.translate("profileRename") : copy(RetroCrt.uiLabels.saveCurrent);
      const identity = JSON.stringify([rows, busy, edit, remove, language]);
      if (!force && key === identity) return;
      key = identity;
      const top = list.scrollTop;
      const focus = document.activeElement as HTMLElement | null;
      const previous = focus?.closest<HTMLElement>("[data-profile]")?.dataset.profile;
      const action = focus?.dataset.op;
      list.replaceChildren();
      if (!rows.length) list.textContent = RetroCrt.translate("profileWelcome");
      for (const item of rows) {
        const { id, name, available, selected, favorite, startup } = item;
        const row = document.createElement("div");
        row.dataset.profile = id;
        const run = (op: ProfileAction["op"]) => act({ action: "profile", op, id });
        const apply = button("", () => run("apply"));
        apply.dataset.op = "apply";
        apply.disabled = busy || !available;
        apply.setAttribute("aria-pressed", String(selected));
        const title = document.createElement("strong"),
          sub = document.createElement("small");
        title.textContent = name;
        sub.textContent = item.summary;
        apply.title = name + " · " + item.summary;
        apply.append(title, sub);
        const star = button("", () => run("favorite"));
        star.disabled = busy;
        star.dataset.op = "favorite";
        star.innerHTML = favoriteIcon;
        star.setAttribute("aria-pressed", String(favorite));
        star.setAttribute(
          "aria-label",
          copy(favorite ? RetroCrt.uiLabels.unfavorite : RetroCrt.uiLabels.favorite) + " " + name,
        );
        row.append(apply, star);
        const actions = document.createElement("div");
        if (remove === id) {
          const ask = document.createElement("span");
          ask.textContent = startup
            ? RetroCrt.translate("deleteDefault")
            : RetroCrt.translate("deleteProfile");
          const no = button(copy(RetroCrt.uiLabels.cancel), () => {
            remove = "";
            draw(true);
          });
          no.dataset.op = "cancel";
          const ok = button(copy(RetroCrt.uiLabels.remove), () => run("delete"));
          ok.dataset.op = "confirm";
          ok.disabled = busy;
          actions.append(ask, no, ok);
        } else {
          const def = button(
            startup ? RetroCrt.translate("isDefault") : RetroCrt.translate("setDefault"),
            () => run("default"),
          );
          def.disabled = busy || startup || !available;
          def.dataset.op = "default";
          const rename = button(RetroCrt.translate("profileRename"), () => {
            edit = id;
            remove = "";
            input.value = name;
            draw(true);
            input.focus();
            input.select();
          });
          rename.dataset.op = "rename";
          const del = button(copy(RetroCrt.uiLabels.remove), () => {
            remove = id;
            edit = input.value = "";
            draw(true);
          });
          del.dataset.op = "delete";
          del.disabled = rename.disabled = busy;
          actions.append(def, rename, del);
        }
        row.append(actions);
        list.append(row);
        if (remove === id) requiredElement(actions, '[data-op="cancel"]').focus({ preventScroll: true });
        else if (previous === id && action)
          row
            .querySelector<HTMLElement>('[data-op="' + (action === "cancel" ? "delete" : action) + '"]')
            ?.focus({ preventScroll: true });
      }
      list.scrollTop = top;
    }
    return (next: ProfileState) => {
      state = next;
      draw();
    };
  }
}
