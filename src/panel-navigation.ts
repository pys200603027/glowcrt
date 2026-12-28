namespace RetroCrt {
  export function createPanelNavigation(
    view: ReturnType<typeof createPlayerView>,
    host: {
      search: HTMLInputElement;
      profilePage: HTMLElement;
      parameterPage: HTMLElement;
      tvPage: HTMLElement;
      focusMenu(): void;
      paint(next: PanelPage): void;
      queuePosition(): void;
    },
  ) {
    const { search, profilePage, parameterPage, tvPage, queuePosition } = host;
    const { picker, tunerRoot, portal, entry } = view;
    let panelPage: PanelPage = "home";
    function tunerHome() {
      return panelPage === "home";
    }
    const pages = [...picker.querySelectorAll<HTMLElement>(".retrocrt-page")];
    const profileOpen = RetroCrt.requiredElement<HTMLButtonElement>(picker, ".rcp-open");
    for (const surface of [portal, entry]) {
      for (const event of [
        "pointerdown",
        "pointerup",
        "mousedown",
        "mouseup",
        "click",
        "dblclick",
        "keydown",
        "keyup",
      ]) {
        surface.addEventListener(event, (e) => e.stopPropagation());
      }
    }

    // Bilibili can listen for legacy mousewheel events. Stop both at the shared
    // panel boundary and leave native scrolling to the browser.
    for (const type of ["wheel", "mousewheel"]) {
      picker.addEventListener(type, (event) => event.stopPropagation(), { passive: true });
    }

    function showPanelPage(next: PanelPage, focus = true): void {
      const previous = panelPage;
      picker.querySelector<HTMLElement>(":popover-open")?.hidePopover();
      panelPage = next;
      for (const page of pages) page.hidden = page.dataset.page !== next || tunerHome();
      tunerRoot.hidden = !tunerHome();
      picker.toggleAttribute("data-tuner", tunerHome());

      picker.dataset.screen = next;
      picker.scrollTop = 0;
      if (next === "bezel" && previous === "home") requiredElement(tvPage, ".rc-scroll").scrollTop = 0;
      host.paint(next);
      queuePosition();
      if (focus) {
        if (tunerHome()) {
          const backTo = tunerRoot.querySelector<HTMLButtonElement>('[data-nav="' + previous + '"]');
          if (backTo) backTo.focus({ preventScroll: true });
          else host.focusMenu();
          return;
        }
        const target =
          next === "browse"
            ? previous === "profiles"
              ? profileOpen
              : search
            : next === "profiles"
              ? profilePage.querySelector<HTMLButtonElement>("[data-home]")
              : next === "adjust"
                ? parameterPage.querySelector<HTMLButtonElement>("[data-home]")
                : next === "bezel"
                  ? tvPage.querySelector<HTMLButtonElement>("[data-home]")
                  : next === "confirm"
                    ? picker.querySelector<HTMLButtonElement>('[data-switch="cancel"]')
                    : null;
        target?.focus({ preventScroll: true });
      }
    }

    profileOpen.addEventListener("click", () => showPanelPage("profiles"));
    function backOnePage() {
      showPanelPage(panelPage === "profiles" ? "browse" : "home");
    }
    for (const back of picker.querySelectorAll("[data-home]")) back.addEventListener("click", backOnePage);
    return {
      showPanelPage,
      backOnePage,
      get page() {
        return panelPage;
      },
    };
  }
}
