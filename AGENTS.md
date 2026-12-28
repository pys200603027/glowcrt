# GlowCRT contributor instructions

This is a Manifest V3 desktop Chrome extension. The same review standards apply to people and coding agents. Use the directory containing this file and `package.json` as the project root.

## Before editing

1. Read [coding standards](CODING-STANDARDS.md) and the relevant path in [architecture](docs/ARCHITECTURE.md). Identify the state owner, its callers and the smallest test that can disprove your change.
2. Check [decisions](docs/decisions/README.md) for constraints. For views read [UI](docs/DESIGN-SYSTEM.md). For messages, diagnostics and templates read [localization](docs/INTERNATIONALIZATION.md).
3. Keep changes scoped. Discuss new runtime dependencies, permission or site expansion, data deletion and major visual or interaction changes with maintainers first. Preserve existing local data, ongoing edits and unrelated work.

## Code boundaries

- Use strict TypeScript, the shared `RetroCrt` namespace and existing DOM components. Edit handwritten sources. The build owns generated TS, JS bundles and copied notices.
- `src/content.ts` wires dependencies and starts the tab. Put decisions, state, listeners and drawing in their owning modules. Pass narrow interfaces and callbacks. Bind before starting observers.
- A tab owns one `PlaybackStore`. Views read snapshots and emit actions through commands. Keep transient search, focus and scroll state in the view. Popup sends requests to the tab. Keep rendering resources and timers in their sessions.
- Bind actions, scroll containers, counts and status fields by stable IDs or scoped `data-*` keys. Avoid assumptions about parents, tag names and sibling order. For layout changes, exercise the same behavior after wrapping or reordering elements in the [structural fixture](tests/structure.mjs).
- A requested filter becomes selected after a successful first draw. Recheck request and session identity after async work. Release stale resources without affecting newer work.
- Keep message codes, action keys, persisted IDs and shader uniforms stable. Localize at display time. Keep structured developer diagnostics in English. Never branch on translated text.
- Use kebab-case files, PascalCase types and camelCase functions. Group class fields before the constructor. Keep local values near first use. Narrow unknown input. Explain constraints in comments.
- Register each new handwritten module in [architecture checks](tests/architecture.mjs), its ordered `tsconfig*.json` inputs and [source inventory](scripts/files.txt). Add focused behavior coverage. Review any change to existing boundaries or exceptions explicitly.

## Before handing off

- Use `npm ci --ignore-scripts` for a clean checkout. Run `npm run verify`. Follow [testing](docs/TESTING.md) for browser and packaging checks. Fix failures at their cause. Keep assertions, fixtures and inventories meaningful.
- Inspect the diff for accidental runtime, permission, resource or generated-file changes. Use disposable profiles, original fixtures and redacted evidence. Keep private recordings, backups and tokens out of the repo.
- Update affected guides and record durable trade-offs. Report scope, commands actually run, results and limits. Leave acceptance and publication to the maintainer. See [contributing](CONTRIBUTING.md).
