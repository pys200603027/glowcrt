namespace RetroCrt {
  export type Theme = "auto" | "light" | "dark";
  export const developerKey = "retrocrtShowSampling";
  export let showSampling = false;
  export type MenuColor = "green" | "blue";
  export const menuColorKey = "retrocrtMenuColor";
  const defaultMenuColor: MenuColor = "blue";
  export let menuColor: MenuColor = defaultMenuColor;
  export const menuKey = "retrocrtMenuStyle";
  // Older backups may contain menuKey. Do not apply it to the player.
  export const themeKey = "retrocrtTheme";
  export const languageKey = "retrocrtLanguage";
  export const favoritePrefix = "retrocrtFavorite:";
  export const settingsPaths = { general: "manager.html", library: "manager.html#shader-management" };

  const storage = browserAPI<"preferences">().storage;
  export let theme: Theme = "auto";
  export let language: Language = "bilingual";
  export const localize = (message: Message) => formatMessage(message, language);
  export const translate = (code: MessageCode, ...values: Message["values"]) =>
    localize(msg(code, ...values));
  export const errorText = (error: unknown) => localize(diagnosticOf(error));
  export const english = () => language === "en";
  export const bilingual = () => language === "bilingual";
  export const chineseUI = (text: string) => (language === "zh-TW" ? traditional(text) : text);
  export const t = (chinese: string, englishText: string) => (english() ? englishText : chineseUI(chinese));
  export function copy(chinese: string): string {
    return t(chinese, Object.hasOwn(englishCopy, chinese) ? englishCopy[chinese] : chinese);
  }

  export function applyAppearance(root: HTMLElement, withTheme = true): void {
    root.lang = bilingual() ? "zh-CN" : language;
    root.dataset.language = language;
    if (withTheme) root.dataset.theme = theme;
  }

  export function bindStaticCopy(root: HTMLElement): () => void {
    // Capture only template text and accessibility labels, before user data is rendered.
    const updates: (() => void)[] = [];
    const nodes = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (nodes.nextNode()) {
      const node = nodes.currentNode;
      const raw = node.nodeValue ?? "";
      const key = raw.trim();
      const short = node.parentElement?.dataset.short;
      if (node.parentElement?.closest("#language")) continue;
      if (Object.hasOwn(englishCopy, key) || Object.hasOwn(twCopy, key))
        updates.push(() => {
          node.nodeValue = raw.replace(key, english() && short ? short : copy(key));
        });
    }
    for (const element of [
      root,
      ...root.querySelectorAll<HTMLElement>("[aria-label], [title], [placeholder]"),
    ]) {
      for (const attribute of ["aria-label", "title", "placeholder"]) {
        const key = element.getAttribute(attribute);
        if (key && (Object.hasOwn(englishCopy, key) || Object.hasOwn(twCopy, key)))
          updates.push(() => element.setAttribute(attribute, copy(key)));
      }
    }
    return () => {
      for (const update of updates) update();
    };
  }

  export function watchAppearance(render: () => void, onError?: () => void): Promise<void> {
    const apply = (key: string, value: unknown) => {
      if (key === developerKey) showSampling = value === true;
      if (key === menuColorKey) menuColor = value === "green" || value === "blue" ? value : defaultMenuColor;
      if (key === themeKey) theme = value === "light" || value === "dark" ? value : "auto";
      if (key === languageKey)
        language = value === "zh-CN" || value === "zh-TW" || value === "en" ? value : "bilingual";
    };
    const touched = new Set<string>();
    const listener: StorageListener = (changes, area) => {
      if (area !== "local") return;
      let updated = false;
      for (const key of [themeKey, languageKey, menuColorKey, developerKey]) {
        if (!Object.hasOwn(changes, key)) continue;
        touched.add(key);
        apply(key, changes[key].newValue);
        updated = true;
      }
      if (updated) render();
    };
    storage.onChanged.addListener(listener);
    window.addEventListener("pagehide", (event) => {
      if (!event.persisted) storage.onChanged.removeListener(listener);
    });
    return storage.local.get([themeKey, languageKey, menuColorKey, developerKey]).then(
      (items) => {
        for (const key of [themeKey, languageKey, menuColorKey, developerKey])
          if (!touched.has(key)) apply(key, items[key]);
        render();
      },
      () => {
        render();
        onError?.();
      },
    );
  }

  export function saveAppearance(key: typeof menuColorKey, value: MenuColor): Promise<void>;
  export function saveAppearance(key: typeof themeKey, value: Theme): Promise<void>;
  export function saveAppearance(key: typeof languageKey, value: Language): Promise<void>;
  export function saveAppearance(key: string, value: Theme | Language | MenuColor): Promise<void> {
    return storage.local.set({ [key]: value });
  }
}
