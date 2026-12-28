# 008 · Renderer lifetime

**English** · [简体中文](../zh-CN/decisions/0008-renderer-lifetime.md)

**Context.** A delayed frame callback or context restoration may arrive after navigation, video replacement or renderer disposal.

**Decision.** The [renderer session](../../src/renderer-session.ts) owns the renderer. [Frame driver](../../src/frame-driver.ts) cancels stale work by identity. Keep WebGL programs, texture allocation and cleanup in the [rendering layer](../../src/renderer.ts).

**Cost.** Scheduling and resource ownership need separate checks. Verify cancellation and delayed restoration in [contracts](../../tests/contracts.mjs). A simulated restore cannot establish behavior on every GPU.
