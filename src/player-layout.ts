namespace RetroCrt {
  export const videoSelector = ".bpx-player-container .bpx-player-video-wrap video";
  export const fullControlSelector = ".bpx-player-ctrl-full";
  export const screenControlsSelector = `${fullControlSelector}, .bpx-player-ctrl-web`;
  export const rightControlsSelector = ".bpx-player-control-bottom-right";
  export const progressSelector =
    ".bpx-player-control-top, .bpx-player-progress-area, .bpx-player-progress-wrap, .bpx-player-progress-thumb, .bpx-player-progress-move-indicator";
  export const playerMutationSelector = `video, .bpx-player-container, ${fullControlSelector}, ${rightControlsSelector}, ${progressSelector}`;
  interface LayoutHost {
    refreshAndSchedule(): void;
    requestOSD(): void;
    page(): string;
    glass(): DOMRect | null | undefined;
    opening(): DOMRect | null;
    fraction(): number;
    updateLine: ReturnType<typeof splitHandle>;
  }
  export function createPlayerLayout(view: ReturnType<typeof createPlayerView>, api: LayoutHost) {
    const { portal, entry, picker, button } = view;
    const { refreshAndSchedule, updateLine } = api;
    const controlsResize = new ResizeObserver(queuePosition);
    const controlsState = new MutationObserver((records) => {
      if (records.some((r) => r.attributeName === "data-screen")) refreshAndSchedule();
      queuePosition();
    });
    let controls: {
      player: Element;
      group: Element;
      nativeButton: Element;
      bottom: Element;
      progress: Element[];
    } | null = null;
    let positionFrame = 0;
    let menuAnchor: { player: DOMRect; glass: DOMRect; full: boolean; pinned: boolean } | null = null;
    function findVideo(): HTMLVideoElement | null {
      let best: HTMLVideoElement | null = null;
      let bestScore = 0;
      for (const candidate of document.querySelectorAll<HTMLVideoElement>(videoSelector)) {
        const area = candidate.offsetWidth * candidate.offsetHeight;
        if (!area || getComputedStyle(candidate).visibility !== "visible") continue;
        const score = area * (candidate.paused ? 1 : 2);
        if (score > bestScore) {
          best = candidate;
          bestScore = score;
        }
      }
      return best;
    }

    let barInset = 0;
    // Native flex sibling. The central spacer (danmaku editor in fullscreen)
    // allocates the space, and Bilibili owns the fade and pointer visibility.
    function fitEntry({ bottom, group, nativeButton }: NonNullable<typeof controls>): void {
      const bar = bottom.getBoundingClientRect();
      const cell = nativeButton.getBoundingClientRect();
      if (!bar.width || !cell.width || !cell.height) return;
      const glyph = nativeButton.querySelector("svg")?.getBoundingClientRect();
      const icon = glyph?.height ? glyph : cell;
      const row = Math.min(bar.height, cell.height);
      const height = Math.min(icon.height, cell.width, row);
      const top = Math.max(0, Math.min(row - height, icon.top - bar.top + (icon.height - height) / 2));
      const left = bottom.querySelector(".bpx-player-control-bottom-left");
      const padding = getComputedStyle(bottom);
      // The right edge stays fixed. Measure the room before adding our
      // slot so the input cannot repeatedly change breakpoints.
      const space =
        bar.width -
        parseFloat(padding.paddingLeft) -
        parseFloat(padding.paddingRight) -
        (left ? Math.max(left.scrollWidth, left.getBoundingClientRect().width) : 0) -
        group.getBoundingClientRect().width;
      const editor = bottom.querySelector(".bpx-player-sending-bar");
      const sending = !!editor?.getClientRects().length;
      // Leave the native send field first claim on its intrinsic width.
      const reserve = sending ? cell.width * 6 : 0;
      // Keep both native danmaku controls accessible even in a very narrow bar.
      entry.hidden = space < height + (sending ? 2 * cell.width : 0);
      const slot =
        space >= reserve && space < reserve + cell.width ? Math.max(height, space - reserve) : cell.width;
      entry.style.setProperty("--rc-cell", slot + "px");
      entry.style.setProperty("--rc-row", row + "px");
      entry.style.setProperty("--rc-icon", height + "px");
      entry.style.setProperty("--rc-top", top + "px");
    }

    function bindControls(player: Element | null): void {
      const group = player?.querySelector(rightControlsSelector);
      const nativeButton = group?.querySelector(fullControlSelector);
      const bottom = group?.closest(".bpx-player-control-bottom");
      const progress = Array.from(player?.querySelectorAll(progressSelector) ?? []);
      if (
        controls &&
        entry.nextElementSibling === group &&
        controls.player === player &&
        controls.group === group &&
        controls.nativeButton === nativeButton &&
        controls.bottom === bottom &&
        controls.progress.length === progress.length &&
        controls.progress.every((element, index) => element === progress[index])
      )
        return;
      controlsResize.disconnect();
      controlsState.disconnect();
      controls =
        player && group && nativeButton && bottom && progress.length
          ? { player, group, nativeButton, bottom, progress }
          : null;
      barInset = 0;
      if (!controls) {
        entry.remove();
        return;
      }
      if (entry.nextElementSibling !== controls.group) {
        entry.hidden = true;
        controls.group.before(entry);
      }
      const left = controls.bottom.querySelector(".bpx-player-control-bottom-left");
      if (left) controlsResize.observe(left);
      for (const element of [
        controls.player,
        controls.group,
        controls.nativeButton,
        controls.bottom,
        ...progress,
      ]) {
        controlsResize.observe(element);
      }
      for (const element of [
        controls.player,
        controls.bottom,
        ...progress.filter((element) => element.matches(".bpx-player-control-top")),
      ]) {
        controlsState.observe(element, {
          attributes: true,
          attributeFilter: ["class", "style", "data-screen", "data-ctrl-hidden"],
        });
      }
    }

    function positionControls(): void {
      positionFrame = 0;
      api.requestOSD();
      const fullscreen = document.fullscreenElement;
      if (
        !controls ||
        !controls.player.isConnected ||
        (fullscreen && !fullscreen.contains(controls.player) && !controls.player.contains(fullscreen)) ||
        fullscreen instanceof HTMLVideoElement
      ) {
        portal.hidden = true;
        return;
      }
      const host = fullscreen && controls.player.contains(fullscreen) ? fullscreen : controls.player;
      if (portal.parentElement !== host) {
        const focused = document.activeElement;
        host.append(portal);
        if (focused instanceof HTMLElement && portal.contains(focused))
          focused.focus({ preventScroll: true });
      }
      portal.hidden = false;
      const origin = portal.getBoundingClientRect();
      const player = (
        controls.player.querySelector(".bpx-player-video-area") ?? controls.player
      ).getBoundingClientRect();
      const viewport = window.visualViewport;
      const leftLimit = viewport?.offsetLeft ?? 0;
      const topLimit = viewport?.offsetTop ?? 0;
      const rightLimit = leftLimit + (viewport?.width ?? document.documentElement.clientWidth);
      const bottomLimit = topLimit + (viewport?.height ?? document.documentElement.clientHeight);
      const progressTop = Math.min(
        ...controls.progress
          .map((element) => element.getBoundingClientRect())
          .filter((rect) => rect.height > 0)
          .map((rect) => rect.top),
      );
      const gutter = 12;
      const minLeft = Math.max(leftLimit, player.left) + gutter;
      const maxRight = Math.min(rightLimit, player.right) - gutter;
      const minTop = Math.max(topLimit, player.top) + gutter;
      fitEntry(controls);
      // Hidden bars may slide down. Keep the open workspace clear of the
      // progress hit area when it comes back, even on paused videos.
      const inset = player.bottom - Math.min(progressTop, controls.bottom.getBoundingClientRect().top);
      // Bilibili fades with opacity. Keep the slots in flow but remove their
      // hit targets and tab stops until the bar returns. The menu stays live.
      const idle =
        controls.player.matches('[data-ctrl-hidden="true"]') ||
        Number(getComputedStyle(controls.bottom).opacity) === 0;
      if (entry.inert !== idle) entry.inert = idle;
      if (!idle && inset > 0) barInset = inset;
      const menuBottom = Math.min(bottomLimit, player.bottom - barInset) - gutter;
      const full =
        !!fullscreen || ["web", "full"].includes(controls.player.getAttribute("data-screen") ?? "");
      // Hold the menu under the pointer while power changes the glass opening.
      // A fresh menu, a different stage or fullscreen uses the live geometry.
      let glass: DOMRect | undefined;
      const pinnedAnchor = menuAnchor;
      if (
        pinnedAnchor?.pinned &&
        pinnedAnchor.full === full &&
        pinnedAnchor.player.width === player.width &&
        pinnedAnchor.player.height === player.height &&
        pinnedAnchor.player.x === player.x &&
        pinnedAnchor.player.y === player.y
      ) {
        glass = pinnedAnchor.glass;
      } else {
        glass = api.glass() || player;
        if (!picker.hidden) menuAnchor = { player, glass, full, pinned: false };
      }
      const insetX = glass ? Math.min(24, glass.width * 0.035) : 0;
      const space = glass
        ? Math.min(maxRight, glass.right - insetX) - Math.max(minLeft, glass.left + insetX)
        : maxRight - minLeft;
      picker.dataset.density = full && space >= 296 ? "comfortable" : "compact";
      if (maxRight <= minLeft || menuBottom <= minTop) {
        portal.hidden = true;
        return;
      }
      updateLine(api.opening(), origin, menuBottom, api.fraction());
      if (picker.hidden) return;
      const panelPage = api.page();
      const workspace =
        panelPage === "profiles" || panelPage === "browse" || panelPage === "adjust" || panelPage === "bezel";
      const panelStyle = getComputedStyle(picker);
      const targetWidth = parseFloat(
        panelStyle.getPropertyValue(workspace ? "--workspace-width" : "--quick-width"),
      );
      const targetHeight = parseFloat(
        panelStyle.getPropertyValue(workspace ? "--workspace-height" : "--quick-height"),
      );
      if (glass) {
        // All TV pages share the same origin. Reserve the largest child footprint
        // when choosing the anchor, even while only the compact menu is visible.
        const stageWidth = maxRight - minLeft;
        const widthLimit = Math.min(stageWidth, Math.max(264, space));
        const slotWidth = Math.min(widthLimit, parseFloat(panelStyle.getPropertyValue("--workspace-width")));
        const slotHeight = parseFloat(panelStyle.getPropertyValue("--workspace-height"));
        const left = space >= slotWidth ? glass.left + insetX : glass.left + (glass.width - slotWidth) / 2;
        let roof = Math.max(minTop, glass.top + gutter);
        let lower = Math.min(menuBottom, glass.bottom - gutter);
        // On very short stages, use the cabinet too, leaving the player controls clear.
        if (lower - roof < 240) {
          roof = minTop;
          lower = menuBottom;
        }
        const top = Math.max(roof, Math.min(glass.top + glass.height * 0.23, lower - slotHeight));
        const h = Math.min(targetHeight, lower - top);
        picker.style.left =
          Math.round(Math.min(maxRight - slotWidth, Math.max(minLeft, left)) - origin.left) + "px";
        picker.style.top = Math.round(top - origin.top) + "px";
        picker.style.width = Math.min(targetWidth, widthLimit) + "px";
        picker.style.maxHeight = h + "px";
        picker.style.setProperty("--available-height", h + "px");
        picker.toggleAttribute("data-cramped", workspace && h < 240);
        picker.style.visibility = h > 0 ? "visible" : "hidden";
        return;
      }
      const menuWidth = Math.min(targetWidth, maxRight - minLeft);
      const anchor = button.getBoundingClientRect();
      const panelLeft = Math.max(
        minLeft,
        Math.min(
          (anchor.width ? anchor.left + anchor.width / 2 : maxRight) - menuWidth / 2,
          maxRight - menuWidth,
        ),
      );
      const panelTop = Math.max(minTop, menuBottom - targetHeight);
      const maxHeight = menuBottom - panelTop;
      picker.style.width = menuWidth + "px";
      picker.toggleAttribute("data-cramped", workspace && maxHeight < 240);
      picker.style.setProperty("--available-height", `${Math.max(0, maxHeight)}px`);
      picker.style.maxHeight = `${Math.max(0, maxHeight)}px`;
      picker.style.left = `${panelLeft - origin.left}px`;
      picker.style.top = `${panelTop - origin.top}px`;
      picker.style.visibility = maxHeight > 0 ? "visible" : "hidden";
    }

    function queuePosition(): void {
      if (!positionFrame) positionFrame = requestAnimationFrame(positionControls);
    }
    return {
      queuePosition,
      findVideo,
      bindControls,
      get controls() {
        return controls;
      },
      pin() {
        if (menuAnchor) menuAnchor.pinned = true;
      },
      unpin() {
        menuAnchor = null;
      },
      fit() {
        if (controls) fitEntry(controls);
      },
      cancel() {
        cancelAnimationFrame(positionFrame);
        positionFrame = 0;
      },
    };
  }
}
