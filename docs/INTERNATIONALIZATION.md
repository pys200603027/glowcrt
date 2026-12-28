# Localization

**English** · [简体中文](zh-CN/INTERNATIONALIZATION.md)

Choose the lifetime of the text before choosing its representation. The application supports `zh-CN`, `zh-TW`, `en` and `bilingual`. Bilingual feedback uses simplified Chinese and existing English secondary labels. Chrome localizes the extension description and shortcut names separately.

| Text | Edit | Display |
|---|---|---|
| Fixed UI label | [ui-labels](../src/ui-labels.ts), [English](../src/copy.ts), [traditional](../src/zh-tw.ts) | `copy(uiLabels.cabinet)` |
| Static template | HTML and both dictionaries, including accessible text | `bindStaticCopy` before injecting user data |
| Short TV menu or help copy | [menu](../src/player-menu-settings.ts), [help](../src/help-copy.ts) | Keep segment lengths readable in context |
| Parameterized feedback | [messages](../src/messages.ts), [message model](../src/message-model.ts) | [appearance](../src/appearance.ts) at display time |
| Extension metadata | [Chrome locales](../extension/_locales/) | `en`, `zh_CN`, `zh_TW`, with manifest keys |

## Example

For an absent shader entry, the existing template `missingShader` takes one index. In the shared namespace, throw `new AppError("missingShader", index)` at the failing operation. A boundary can call `diagnosticOf(error)`, pass the resulting `Message`, and let the UI call `localize(message)`. Use `isMessage` to validate untrusted objects. Workers do not need access to UI preferences.

- Keep a stable English code and corresponding placeholder indexes in all three templates. Numeric values, resource names and file paths stay separate from the sentence.
- Use event identifiers and structured values in logs. Keep private data out. Preserve raw browser, compiler and unknown legacy messages, user names and shader IDs. Do not branch on displayed text.
- Run `npm run check:localization`. It covers catalog structure, known literal calls, selected text and attribute patterns, source literals outside named exceptions and Chrome keys. Check live text, hints and layout manually when they change. Static checks cannot verify meaning or every computed string.

## Documentation

Repository guides use English and Simplified Chinese. Root guides pair `NAME.md` with `NAME.zh-CN.md`. Under `docs/`, mirror the English path under `docs/zh-CN/`. Use the same decision number, keep the language switch at the top, and point readers to guides in their own language. Keep short shared notices bilingual. The [agent instructions](../AGENTS.md) and [license](../LICENSE) have one authoritative English copy.

Run `npm run check:docs`. Check the paired structure, local links and anchors, examples and version references. Review terminology, omissions and the meaning of restrictions manually. A link or a matching command alone cannot demonstrate translation accuracy.
