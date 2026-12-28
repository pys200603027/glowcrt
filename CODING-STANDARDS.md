# Coding standards

**English** · [简体中文](CODING-STANDARDS.zh-CN.md)

These rules apply to handwritten TypeScript. Keep long-lived state with its owner and temporary values near first use. Start with [architecture](docs/ARCHITECTURE.md) for build targets and boundaries.

## Find the state owner

- Each player tab has a [PlaybackStore](src/playback-store.ts) for selection, in-progress tuning and playback preferences. Submit changes through commands. Views and the popup consume snapshots and never maintain a second playback state.
- Video, callbacks, timers and GPU resources have separate lifetimes. See [video binding](src/player-media.ts), [frame scheduling](src/frame-loop.ts), [draw retries](src/frame-presenter.ts) and [renderer sessions](src/renderer-session.ts). Search, scrolling and focus belong to the view.
- Keep layout edits in the view. If the action changes, review the command and its safeguards. Preserve action keys, storage keys, message fields, translation keys and uniform IDs.
- Give the element that performs each action or receives each update a stable ID or scoped `data-*` key. Bind the scroll container directly. A new wrapper can change `parentElement` while leaving the layout identical. Cover this with a [structural test](tests/structure.mjs).

## Player entry point

- [content.ts](src/content.ts) creates components, wires dependencies and starts the tab. Put behavior in the responsible module. Do not keep session variables, branch on business rules, register DOM handlers or draw frames in the entry point.
- Define narrow interfaces from the consumer's perspective. Give read-only views state and subscriptions. Delegate writes to commands. Inject external capabilities with factories or callbacks instead of passing the application object. Defer reads until dependencies are wired. Do not invoke unconnected callbacks during construction.
- Identify who commits each change. Register new handwritten modules exactly once in [role checks](tests/architecture.mjs), in every consuming `tsconfig` and in the sorted [source inventory](scripts/files.txt). Add [behavior tests](tests/contracts.mjs) for new invariants.

## Declaration order

| Scope | Reading order |
|---|---|
| File or entry closure | Dependencies and types → constants and shared state → entry and related helpers → startup and cleanup |
| Class | Static fields → instance fields → constructor → accessors → public operations → private helpers |
| Function | Preconditions and early returns → main path → results and fallback |

Group fields by purpose, with public state before internal resources. Preserve initialization order and registrations with side effects. Keep constructor parameter properties in the constructor. Arrow handlers that capture `this` may sit with methods. Reordering must preserve callback binding and avoid reading uninitialized values.

Declare locals near first use. Prefer `const` and reserve `let` for reassignment. Keep loop temporaries inside the loop. Split long functions by responsibility so callers can follow the main path. For example, [presentFirstFrame](src/frame-presenter.ts) decides whether the previous preset can still be drawn after a failed first frame.

## Naming and interfaces

| Item | Convention |
|---|---|
| Files | kebab-case, e.g. `popup-filter-view.ts` |
| Classes, interfaces, types and enums | PascalCase, e.g. `PlaybackState`. Omit the I prefix on interfaces. |
| Local variables, fields and functions | camelCase. Use nouns for data and verbs for changes, e.g. `setFavorite`. |
| Booleans and events | Use predicates or actions such as `isClosed`, `hasStarted` and `handleVolumeChange`. |
| Fixed constants | UPPER_SNAKE_CASE is allowed. Ordinary local constants use camelCase. |
| Units and abbreviations | Distinguish `videoWidth`, `layoutWidthCssPx`, `outputWidthPx` and `loadMs`. Allow gl, UV, ID and short loop indices. |

`selectedPresetId` survives power-off. `requestedPresetId` identifies the target of a switch. `appliedPresetId` reflects visible output. Never infer playback state from UI text or style.

Use named options for multiple booleans. A single unambiguous flag can remain a boolean parameter. Async functions return a `Promise`. Recheck session, request and draft identities after `await` where applicable.

```ts
changeTelevision(next, { persist: true, redraw: false });
setEffect(id, { persist: true, resume: true });
```

## Before submitting

1. `npm run format` formats handwritten TypeScript, tests and JavaScript tools. Prettier uses two spaces and a target width of 110. Leave generated files and assets alone.
2. `npm run verify` checks filenames, compilation, resources, syntax, naming, member order, formatting and contracts. See [ESLint](eslint.config.mjs). Keep exceptions local and explain why they are needed.
3. Review meaning, units, resource ownership and initialization dependencies manually. Comments should explain constraints and reasons. For display or interaction changes run the [isolated browser checks](docs/TESTING.md).

## Localization and diagnostics

- Define stable English codes in [messages.ts](src/messages.ts). Supply Simplified Chinese, English and Traditional Chinese templates in that order. Use `{0}`, `{1}` for numbers and filenames. Bilingual mode keeps Simplified Chinese feedback and existing English subtitles.
- Throw `new AppError("zipSize")` for a known failure. Send or store `msg("missingShader", index)`. Use `localize` or `translate` at display time. Preserve user names and compiler output literally. Avoid dictionary lookups on assembled sentences.
- Keep fixed labels in [ui-labels.ts](src/ui-labels.ts), with [copy.ts](src/copy.ts) and [zh-tw.ts](src/zh-tw.ts) as dictionaries. Call `bindStaticCopy` on template nodes before inserting user data. Update the dictionaries alongside HTML.
- Use stable English event names and structured fields in logs. Branch on codes, never on translated text. The build includes `npm run check:localization`. Review meaning, layout and dynamic inputs separately.
