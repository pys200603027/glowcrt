# 007 · Commit after first draw

**English** · [简体中文](../zh-CN/decisions/0007-first-frame.md)

**Context.** A preset can load successfully and still fail during its first frame. Another request can overtake it.

**Decision.** [Preset selection](../../src/preset-selection.ts) owns the pending request. [Frame presentation](../../src/frame-presenter.ts) commits a successful current draw. Keep requested, selected and visibly applied identities distinct. Preserve the previous valid output when safe or follow the existing fallback.

**Cost.** UI feedback needs pending and failure states. Preserve unsaved-edit checks and disposal of stale assets. Verify out-of-order loads and cancellation in [contracts](../../tests/contracts.mjs).
