namespace RetroCrt {
  interface FilterCardOptions {
    state: ReturnType<typeof filterState>;
    disabled: boolean;
    saved: boolean;
    starTemplate: HTMLButtonElement;
    send(command: PopupAction): void;
  }

  // These local illustrations identify the presets, not live video previews.
  const artwork = new Map([
    ["scanlines", "lines"],
    ["original/classic.glslp", "classic"],
    ["original/studio.glslp", "studio"],
  ]);

  // The host owns focus, scroll position and the currently selected category.
  export function createFilterCard(
    filter: PopupFilter,
    { state, disabled, saved, starTemplate, send }: FilterCardOptions,
  ) {
    const wrapper = document.createElement("div");
    wrapper.className = "choice-row";
    const item = document.createElement("button");
    item.type = "button";
    item.className = "choice";
    item.dataset.preset = filter.id;
    const { current: isSelected, status, description } = state;
    wrapper.dataset.filterState = item.dataset.filterState = status;
    item.setAttribute("aria-current", String(isSelected));
    if (status) item.setAttribute("aria-description", copy(description));
    item.disabled = disabled;
    item.title = [filter.title, filter.detail, filter.description].filter(Boolean).join(" · ");
    appendIllustration(filter, wrapper, item);
    const title = document.createElement("span");
    title.textContent = filter.title;
    item.append(title);
    if (filter.subtitle && filter.subtitle !== filter.title) {
      const subtitle = document.createElement("small");
      subtitle.textContent = filter.subtitle;
      item.dataset.subtitle = "";
      item.append(subtitle);
    }
    const cue = document.createElement("em");
    cue.textContent = filter.detail;
    item.append(cue);
    item.addEventListener("click", () => send({ action: "select", id: filter.id }));
    const star = starTemplate.cloneNode(true) as HTMLButtonElement;
    star.removeAttribute("id");
    star.dataset.star = filter.id;
    star.disabled = item.disabled;
    paintFavorite(star, saved, "", " · " + filter.title);
    star.addEventListener("click", () => send({ action: "favorite", id: filter.id }));
    wrapper.append(item, star);
    return { wrapper, item, star };
  }

  function appendIllustration(filter: PopupFilter, wrapper: HTMLDivElement, item: HTMLButtonElement): void {
    const art = artwork.get(filter.id);
    if (art) {
      const illustration = document.createElement("img");
      illustration.alt = "";
      illustration.src = "assets/dials/" + art + ".svg";
      item.append(illustration);
    } else {
      const glyph = document.createElement("span");
      glyph.className = "dial-source";
      glyph.setAttribute("aria-hidden", "true");
      wrapper.classList.add("personal");
      glyph.innerHTML =
        filter.source === "custom"
          ? profileIcon
          : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>';
      item.append(glyph);
    }
  }
}
