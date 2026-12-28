# 001 · Native TypeScript

**English** · [简体中文](../zh-CN/decisions/0001-native-typescript.md)

**Context.** The player, settings, Popup, help and service worker run in separate Chrome contexts. A content script needs a single ordered bundle.

**Decision.** Compile strict TypeScript with the existing namespace and one ordered file list per target. Use DOM components and built-in WebGL2. This keeps the extension free of runtime framework dependencies.

**Cost.** Declaration and initialization order matter. Register a new shared file in each target that uses it. Check [content inputs](../../tsconfig.json), [worker inputs](../../tsconfig.worker.json) and run all five builds with `npm run build`.
