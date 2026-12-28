# 005 · Localized messages

**English** · [简体中文](../zh-CN/decisions/0005-localization.md)

**Context.** A worker can report an import error before the user changes language or opens the library.

**Decision.** Pass a [message code and values](../../src/message-model.ts) at boundaries. Translate when displayed. Keep English diagnostic events and external details intact. Actions and selectors use stable keys.

**Cost.** Templates need consistent placeholder counts across catalogs. Check [resources](../../scripts/check-localization.mjs) and review a live language switch. Preserve unknown legacy details literally. See the [localization guide](../INTERNATIONALIZATION.md).
