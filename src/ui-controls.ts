namespace RetroCrt {
  export function requiredElement<T extends Element = HTMLElement>(root: ParentNode, selector: string): T {
    const element = root.querySelector<T>(selector);
    if (!element) throw new Error(`Missing UI element: ${selector}`);
    return element;
  }

  export function paintFavorite(
    button: HTMLButtonElement,
    selected: boolean,
    title = "",
    accessibleTitle = title,
  ): void {
    const action = copy(selected ? RetroCrt.uiLabels.unfavorite : RetroCrt.uiLabels.favorite);
    button.setAttribute("aria-pressed", String(selected));
    button.title = action + title;
    button.setAttribute("aria-label", action + accessibleTitle);
  }

  export function paintSwitch(control: HTMLButtonElement | HTMLInputElement, on: boolean): void {
    if (control instanceof HTMLInputElement) control.checked = on;
    else control.setAttribute("aria-checked", String(on));
  }
}
