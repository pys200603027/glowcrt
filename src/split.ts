namespace RetroCrt {
  // Position in the visible video opening, independent of padding and DPR.
  export function splitHandle(host: HTMLElement, update: (value: number) => void) {
    const line = document.createElement("div");
    line.className = "retrocrt-split";
    line.hidden = true;
    const grip = document.createElement("button");
    grip.type = "button";
    grip.setAttribute("role", "slider");
    grip.setAttribute("aria-valuemin", "0");
    grip.setAttribute("aria-valuemax", "100");
    grip.innerHTML =
      '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 9l-3 3 3 3m6-6 3 3-3 3"/></svg>';
    line.append(grip);
    host.prepend(line);
    let left = 0,
      width = 0,
      position = 0.5,
      drag: number | null = null;
    function change(value: number) {
      position = Math.max(0, Math.min(1, value));
      update(position);
    }
    function move(e: PointerEvent) {
      if (e.pointerId === drag && width) change((e.clientX - left) / width);
    }
    grip.addEventListener("pointerdown", (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      drag = e.pointerId;
      grip.setPointerCapture(drag);
    });
    grip.addEventListener("pointermove", move);
    grip.addEventListener("lostpointercapture", () => {
      drag = null;
    });
    grip.addEventListener("dblclick", () => change(0.5));
    grip.addEventListener("keydown", (e) => {
      if (e.key === "Home") change(0);
      else if (e.key === "End") change(1);
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight")
        change(position + (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 0.1 : 0.01));
      else if (e.key === "Enter" || e.key === " ") change(0.5);
      else return;
      e.preventDefault();
    });
    return (bounds: DOMRect | null, origin: DOMRect, limit: number, fraction: number) => {
      line.hidden = !bounds;
      if (!bounds) return;
      position = fraction;
      left = bounds.left;
      width = bounds.width;
      const hint = RetroCrt.translate("splitHint");
      grip.setAttribute("aria-label", hint);
      grip.setAttribute("aria-valuenow", String(Math.round(position * 100)));
      Object.assign(line.style, {
        left: left - origin.left + width * position + "px",
        top: bounds.top - origin.top + "px",
        height: bounds.height + "px",
      });
      grip.style.height = Math.max(0, Math.min(bounds.height, limit - bounds.top)) + "px";
    };
  }
}
