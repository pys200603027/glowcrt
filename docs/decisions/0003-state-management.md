# 003 · Playback state

**English** · [简体中文](../zh-CN/decisions/0003-state-management.md)

**Context.** Several tabs can share saved preferences while showing unrelated videos. The Popup can disappear during a tuning session.

**Decision.** Keep a [PlaybackStore](../../src/playback-store.ts) per tab. Submit updates through commands. Keep the draft and request identity with the player. Send snapshots through the [Popup session](../../src/popup-session.ts). Use [Preferences](../../src/preferences.ts) for durable settings.

**Cost.** Notifications may be batched. Recheck ownership after an await and replace changed collections. Verify per-tab isolation, disconnection, draft protection and stale writes in [contracts](../../tests/contracts.mjs).
