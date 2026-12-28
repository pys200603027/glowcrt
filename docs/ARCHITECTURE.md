# GlowCRT architecture

**English** · [简体中文](zh-CN/ARCHITECTURE.md)

## Reading guide

[Project instructions](../AGENTS.md) · [Coding standards](../CODING-STANDARDS.md) · [Decisions](decisions/README.md) · [UI](DESIGN-SYSTEM.md) · [Localization](INTERNATIONALIZATION.md) · [Tests](TESTING.md)

- [content.ts](../src/content.ts) creates the components, wires typed ports and starts the tab. Resolve deferred callbacks only after connecting their dependencies. See [player contracts](../src/player-contracts.ts).
- [PlaybackStore](../src/playback-store.ts) tracks the selected preset (selectedPresetId) and switch target (requestedPresetId). Commit only after a successful first frame. The snapshot reports appliedPresetId only while output is visible.
- The [player panel](../src/player-panel.ts) and [popup session](../src/popup-session.ts) share actions and the parameter model. The [player message handler](../src/player-messages.ts) accepts requests from the extension itself and validates the session before dispatch.
- The [Popup entry](../src/popup.ts) holds the latest snapshot and connects the [home controls](../src/popup-view.ts) and [parameter editor](../src/popup-editor.ts) to the same actions. [Navigation](../src/popup-navigation.ts) changes pages and restores focus and scroll position. The [library](../src/popup-library.ts) manages categories, search, favorite filtering and counts. The [view model](../src/popup-view-model.ts) derives list data and the [card view](../src/popup-filter-view.ts) emits selection and favorite actions.
- The [Popup connection](../src/popup-connection.ts) manages the port to the player tab and tracks requests. The [player bridge](../src/popup-bridge.ts) routes incoming commands and batches snapshot updates.

## State and dependencies

The extension uses native TypeScript, DOM components and one-way data flow. Each player tab owns a PlaybackStore. The popup holds a snapshot and local UI state such as search and focus. Menus and parameter editors use explicit view models. Views send actions to controllers that validate sessions and requests before committing. No framework or two-way binding is required.

```text
Player / Popup → commands → PlaybackStore → view models → views / PopupBridge
                              ↕
                  Preferences + storage changes
Video events → frame driver → rendering coordinator → Renderer
```

- State commits synchronously. A microtask batches notifications. Snapshots are frozen at the top level. Expose collections as read-only and replace them on change. Controllers check draft identity by reference and epoch. Keep GPU objects, frame counts and timers in their runtime owners.
- Focus changes and some redraws are explicit. The content bundle uses a shared namespace, structural types, factories and callbacks. The entry injects a renderer factory, preset catalog and persistence capabilities. Commands do not create WebGL contexts or access Chrome APIs directly.
- The player and settings page persist data through Preferences. Appearance, import storage and backup transactions have dedicated interfaces. Tabs share persisted configuration while playback and draft tuning stay local to each tab.

## Follow a request

| Path | Responsibilities |
|---|---|
| Enter or revisit a video | [player-page](../src/player-page.ts) manages page listeners and cleanup. [watch-context](../src/watch-context.ts) checks the session. [watch-startup](../src/watch-startup.ts) reads preferences and restores playback. [player-media](../src/player-media.ts) replaces video nodes. |
| Select a filter | [filter-switching](../src/filter-switching.ts) protects unsaved edits. [preset-selection](../src/preset-selection.ts) rejects stale results, tracks pending and current presets and releases replaced import textures. |
| Present a frame | [frame-loop](../src/frame-loop.ts) schedules frames and checks eligibility. [frame-presenter](../src/frame-presenter.ts) handles first frames, regular draws, bezel-only output and size retries. [renderer-session](../src/renderer-session.ts) manages renderer activation, loss, recovery and disposal. [player-diagnostics](../src/player-diagnostics.ts) records resource and error context. |
| Edit and save | [parameter-session](../src/parameter-session.ts) accepts edits from both surfaces and checks preview results. [scene-tuning](../src/scene-tuning.ts) handles window-specific values. [custom-presets](../src/custom-presets.ts) saves presets. [profile-session](../src/profile-session.ts) coordinates viewing profiles. |
| Imports and favorites | [player-catalog](../src/player-catalog.ts) adapts the registry. [player-library](../src/player-library.ts) handles availability, navigation, fallback and favorite writes. |
| Viewing controls | [comparison-controller](../src/comparison-controller.ts) handles comparison. [television-controller](../src/television-controller.ts) applies TV settings. [player-display](../src/player-display.ts) connects the on-screen display and layout. [playback-feedback](../src/playback-feedback.ts) produces feedback. |

## Where to make a change

| Task | Entry points | Boundary |
|---|---|---|
| Menu order, labels and focus | [src/tv-menu.ts](../src/tv-menu.ts), [src/player-menu-settings.ts](../src/player-menu-settings.ts), [extension/tv-menu.css](../extension/tv-menu.css) | Bind `data-tune`, `data-action`, `data-dir` and `data-value`. Share action keys across languages. |
| Player shell and filter library | [src/player-view.ts](../src/player-view.ts), [src/filter-library-view.ts](../src/filter-library-view.ts) | Send search and favorite intents through view inputs and callbacks. Use `path` as the filter ID. |
| Add a clock option | [src/bezel-settings.ts](../src/bezel-settings.ts) (`TelevisionSettings`, `tvChoices`), translations and display behavior | Define defaults, enumeration order and availability in the model. Persist stable keys. The view may supply shorter labels. |
| Quick controls or details | [extension/popup.html](../extension/popup.html), [src/bezel-controls.ts](../src/bezel-controls.ts) | Bind separate controls to the same snapshot and `TVEdit`. Never clone or drive hidden controls. |
| Application state or messages | [src/playback-presentation.ts](../src/playback-presentation.ts), [src/popup-protocol.ts](../src/popup-protocol.ts), [src/popup-commands.ts](../src/popup-commands.ts), [src/popup-bridge.ts](../src/popup-bridge.ts) | Validate sender and session first. Validate source and epoch for parameters. Preserve request confirmation and failure handling. |
| Tab behavior | [src/playback-store.ts](../src/playback-store.ts), [src/watch-context.ts](../src/watch-context.ts), [src/watch-startup.ts](../src/watch-startup.ts) | Track selection, visible output, edits and session per tab. Use labels only for display. |
| Parameter edits and switches | [src/parameter-commands.ts](../src/parameter-commands.ts), [src/filter-commands.ts](../src/filter-commands.ts), [src/switch-guard.ts](../src/switch-guard.ts), [src/power-controller.ts](../src/power-controller.ts) | Share commands between surfaces. Recheck requests and drafts across asynchronous commits. |
| Presentation and controls | [src/ui-contracts.ts](../src/ui-contracts.ts), `src/*-view-model.ts`, [src/ui-controls.ts](../src/ui-controls.ts), [src/panel-navigation.ts](../src/panel-navigation.ts) | Pass values into controls and emit actions. Never infer playback state from CSS or translations. |
| Persistence | [src/preferences.ts](../src/preferences.ts), [src/playback-preferences.ts](../src/playback-preferences.ts), [src/profile-commands.ts](../src/profile-commands.ts), [src/display-memory.ts](../src/display-memory.ts) | Keep existing keys. First reads must preserve newer favorites and custom preset changes. |
| Layout and media events | [src/player-layout.ts](../src/player-layout.ts), [src/video-binding.ts](../src/video-binding.ts), [src/frame-driver.ts](../src/frame-driver.ts), [src/signal-controller.ts](../src/signal-controller.ts) | Keep one active frame driver per video. Remove listeners when replacing the video. |
| Browser and GPU access | [src/browser-api.ts](../src/browser-api.ts), [src/renderer.ts](../src/renderer.ts), [src/shader-pipeline.ts](../src/shader-pipeline.ts) | Declare platform capabilities per entry. The manifest governs permissions. Rendering components own GPU resources. |

The five TypeScript entry points compile to ordinary scripts. Use dependency order in each target and register new paths in `scripts/files.txt`. A shared module must not require controls from a particular page. Edit sources, leaving generated JS and `*.generated.ts` to the build.

## Adding a module

1. Identify the owner below. Add the relative name (without `src/` or `.ts`) exactly once in [modules](../tests/architecture.mjs). Preserve the narrowest role compatible with its behavior.
2. Register the file in each consuming bundle in dependency order and in [scripts/files.txt](../scripts/files.txt) in sorted order. Keep generated files out of the source archive.
3. Run `npm run verify`. The architecture test reconciles files on disk, compiled inputs, roles and the source inventory. It inspects every handwritten module in each target. Keep ownership tests for cancellation, storage and first draw in [contracts](../tests/contracts.mjs).

| Role | Responsibility and boundary |
|---|---|
| composition | Wire one tab in `content.ts`. No business branches or DOM listeners. |
| model | Commands, state, view models, session policy and data. No direct DOM, view implementation, Chrome API or WebGL dependency. |
| view | Bind DOM controls to actions. No direct store writes, storage, Chrome API or renderer dependency. |
| catalog | Localized strings and artwork data. Keep I/O and UI mutations outside. |
| runtime | Coordinate video, timing, layout signals and renderer lifetime through ports. |
| graphics | Own GPU objects and drawing. Keep storage and playback decisions outside. |
| platform | Implement Chrome, storage and asset access. Keep DOM in the page or view. |
| page | Bind page-specific platform integrations. Keep reusable UI in views. |

Choose the narrowest matching role. Respect owners of templates, copy, DOM and storage. Static checks cover selected identifiers, literal property accesses and some cross-file calls. Dynamic access, indirect dependencies, role choices and behavioral coverage still need review.

## Local checks

Run these commands from the repository root. If RETROCRT_CHROME_BIN points to a local Chrome for Testing executable, skip the browser download. The temporary profile uses an intercepted player page. Only the fixture popup receives an explicit tab ID. Extension connections, player code and commands run normally.

```sh
npm ci --ignore-scripts
npm run verify
npx --no-install playwright-core install chromium
npm run test:browser
npm run test:structure
npm run pack:local
```

The composition root wires typed ports and starts one tab. Playback state, renderer lifetime, preset transactions and view state have separate owners. The contracts reject business branches in the entry point and exercise out-of-order loads, stale imports, route changes and delayed context restores.

Verify builds all targets, checks the manifest, notices, embedded grain, documentation and formatting, lints handwritten code and runs contracts. Browser checks need no Bilibili login. The [structural fixture](../tests/structure.mjs) wraps the Popup list, swaps the arrows and removes a field in a temporary copy. Set SHOTS to a path outside the repository for screenshots. CI has no publish job.

The silent test clip is included. Tests need no local FFmpeg installation. To regenerate an equivalent clip, use the following command.

```sh
ffmpeg -f lavfi -i 'testsrc2=size=320x240:rate=12:duration=1' \
  -c:v libvpx -b:v 240k -an tests/chart.webm
```

Package only reviewed files from the inventory. Inspect the provenance and purpose of new files before registering sorted paths. Never package the whole workspace. Controlled browser checks do not establish live site behavior or long-term stability.

## Messages and localization

The [message model](../src/message-model.ts) works across player, popup, settings and worker contexts. The worker does not read UI preferences. Known errors preserve their code and parameters in `AppError.diagnostic`. Logs use English. Localize import records, sampling progress and popup errors at display time. Preserve third-party errors with `raw`. Interpret known legacy messages at display time without rewriting the database.

[Appearance](../src/appearance.ts) selects the language and translates static templates. Maintain [labels](../src/ui-labels.ts), [messages](../src/messages.ts) and [help](../src/help-copy.ts) separately. [Chrome locales](../extension/_locales/) control extension metadata independently of the four application language modes. See [coding standards](../CODING-STANDARDS.md).
