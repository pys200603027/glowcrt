namespace RetroCrt {
  export function renderLicenseNotices(root: HTMLElement): void {
    root.replaceChildren();
    for (const item of [systemScanlines, ...builtInPresets]) {
      const line = document.createElement("p");
      line.textContent = presetTitle(item) + " · GlowCRT";
      root.append(line);
    }
  }
}
