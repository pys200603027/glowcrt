# Architecture decisions

**English** · [简体中文](../zh-CN/decisions/README.md)

These short records document the design already in the source tree. Each identifies a constraint, its cost and a place to verify it. They describe engineering choices, independent of release and visual approval.

| Record | Question |
|---|---|
| [001 · Native TypeScript](0001-native-typescript.md) | Why do bundles list files in order? |
| [002 · Composition root](0002-composition-root.md) | Where does new player behavior go? |
| [003 · Playback state](0003-state-management.md) | Who owns temporary edits across Popup sessions? |
| [004 · UI separation](0004-ui-separation.md) | How can a layout change leave the commands intact? |
| [005 · Localization](0005-localization.md) | What crosses the extension messaging boundary? |
| [006 · Shader sources](0006-shader-sources.md) | What may enter the distribution? |
| [007 · Preset transactions](0007-first-frame.md) | When is a requested filter actually active? |
| [008 · Renderer lifetime](0008-renderer-lifetime.md) | Who may draw or release GPU resources? |

For a lasting change to a decision, add a numbered record with context, choice, trade-off and evidence. Link the old and new records and identify which supersedes the other. Keep routine edits in the changelog.
