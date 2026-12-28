# UI contribution guide

**English** · [简体中文](zh-CN/DESIGN-SYSTEM.md)

GlowCRT uses Design System v1.2 R2 with the shipped TV menu and Popup refinements. The authoritative implementation for contributors is the checked-in CSS, templates and view bindings. The [preview](preview.jpg) illustrates the bezel, not every control.

| Surface | Normal size in CSS px | Edit here |
|---|---|---|
| Compact player | Home 280 × 216, workspace 320 × 420 | [density rules](../extension/content.css) |
| Comfortable player | Home 344 × 300, workspace 400 × 580 | [positioning](../src/player-layout.ts) |
| Toolbar Popup | 400 × 580 across pages | [Popup layout](../extension/popup.css) |
| Player TV menu | Same anchor for parent and child | [tuner](../src/tv-menu.ts), [menu styles](../extension/tv-menu.css) |

- The Popup power strip controls the effects and their link. Each card uses one 36 px header button for settings. Keep the changing filter heading in its own text span. Restore focus to the header on return.
- Keep the current name and status between the previous and next buttons. Leave the favorite control outside that group. Check that notices leave both arrows clickable.
- Keep action keys on the interactive controls. Mark the scroll container, each source count and the current filter status explicitly in the [Popup template](../extension/popup.html). Wrapping a list, changing a count's tag or reordering controls should leave behavior intact.
- Reuse [tokens](../extension/ui-tokens.css), [themes](../extension/theme.css) and [shared controls](../src/ui-controls.ts). Keep the Popup separate from the player’s retro palette. Share actions, state and [parameter controls](../src/parameter-editor.ts).
- Let layout select density and clamp the panel when space is tight. Use the shared workspace sizes, internal scrolling, stable status space and a visible route back. Avoid whole-panel scaling. Keep names and touch targets usable across all four languages.
- Preserve semantic action keys, keyboard focus, switch state and accessible labels. Bind direction by `data-dir`. Keep the global player controls usable. Stop wheel propagation at [the panel](../src/panel-navigation.ts) while retaining native scrolling, including at both ends.
- Keep CSS coordinates separate from physical canvas pixels. Adaptive uses spare space. Immersive may shrink proportionally. Preserve video aspect, active pixels and existing shader settings.

**Review.** Show a real isolated extension capture of the touched surface for visual changes. Inspect it at the relevant size and language. Check the adjacent control or return path. A passing test or a mockup cannot establish visual approval. See [testing](TESTING.md).
