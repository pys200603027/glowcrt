namespace RetroCrt {
  interface PopupDestination {
    panel: HTMLElement;
    open: HTMLButtonElement;
    back: HTMLButtonElement;
  }

  // Bind after the parameter and profile templates are installed.
  export function bindPopupNavigation(onOpenParameters: () => void) {
    const home = popupElement("popup-home");
    const scroller = popupElement("filter-scroller");
    const saveDialog = popupElement<HTMLDialogElement>("save-preset");
    const pages = {
      profiles: destination("profiles", "profiles-open"),
      parameters: destination("popup-parameters", "parameters-open"),
      bezel: destination("popup-bezel", "bezel-open", "#bezel-close"),
      sample: destination("sample-controls", "sample-open", "#sample-close"),
    };
    type Page = keyof typeof pages;
    let active: Page | null = null;
    let scrollTop = 0;

    function destination(id: string, trigger: string, back = "[data-home]"): PopupDestination {
      const panel = popupElement(id);
      return { panel, open: popupElement(trigger), back: requiredElement(panel, back) };
    }

    function show(next: Page | null, focus = true): void {
      if (active === next) return;
      const previous = active;
      if (!previous) scrollTop = scroller.scrollTop;
      document.querySelector<HTMLElement>(":popover-open")?.hidePopover();
      active = next;
      home.hidden = next !== null;
      for (const [key, view] of Object.entries(pages)) {
        view.panel.hidden = key !== next;
        view.open.setAttribute("aria-expanded", String(key === next));
      }
      if (!next) scroller.scrollTop = scrollTop;
      if (next === "parameters") onOpenParameters();
      if (!focus) return;
      if (next) pages[next].back.focus({ preventScroll: true });
      else if (previous) pages[previous].open.focus({ preventScroll: true });
    }

    for (const key of Object.keys(pages) as Page[]) {
      const view = pages[key];
      view.open.setAttribute("aria-controls", view.panel.id);
      view.open.setAttribute("aria-expanded", "false");
      view.open.addEventListener("click", () => show(key));
      view.back.addEventListener("click", () => show(null));
    }
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !active || saveDialog.open || document.querySelector(":popover-open"))
        return;
      event.preventDefault();
      show(null);
    });

    return {
      get page() {
        return active ?? "home";
      },
      reset: () => show(null, false),
    };
  }
}
