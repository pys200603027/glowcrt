# 004 · UI separation

**English** · [简体中文](../zh-CN/decisions/0004-ui-separation.md)

**Context.** The TV menu and Popup present the same operations with different navigation and layout.

**Decision.** Derive display data in view models. Let views own DOM, focus and scrolling. Route actions through stable keys and narrow callbacks. See [parameter model](../../src/parameter-view-model.ts), [editor](../../src/parameter-editor.ts) and [commands](../../src/parameter-commands.ts).

**Cost.** Each surface needs explicit bindings. Avoid positional selectors and forwarding clicks to hidden controls. [Structural tests](../../tests/structure.mjs) reorder controls and remove a field in a disposable build.
