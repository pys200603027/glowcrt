# 002 · Composition root

**English** · [简体中文](../zh-CN/decisions/0002-composition-root.md)

**Context.** A tab connects video, rendering, catalog, controls and messaging. Centralizing their behavior in the entry script made small changes affect unrelated lifetimes.

**Decision.** [content.ts](../../src/content.ts) constructs the graph and starts it. Consumers ask for the smallest [capabilities](../../src/player-contracts.ts) they need. New behavior goes to a single owner.

**Cost.** Deferred references require explicit startup order. Avoid invoking callbacks in constructors before the graph is connected. The composition contract in [tests](../../tests/contracts.mjs) checks for mutable state, branching and direct side effects.
