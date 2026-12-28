# 006 · Shader sources

**English** · [简体中文](../zh-CN/decisions/0006-shader-sources.md)

**Context.** A locally usable preset can have different redistribution terms. User imports may include shared textures and passes.

**Decision.** Keep the reviewed original assets in [the asset inventory](../../scripts/preset-assets.json). Keep user imports local. Additions to the distribution require provenance, license review and maintainers’ approval. Never copy imported files into a release automatically.

**Cost.** Contributions require an explicit asset review before updating hashes. Inspect [source notes](../SOURCE.md) and both archives after `npm run pack:local`. A matching checksum verifies the reviewed bytes only.
