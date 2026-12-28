# Validation guide

**English** · [简体中文](zh-CN/TESTING.md)

Use the repository root. Follow [setup](../README.md#build-from-source) and run `npm ci --ignore-scripts` on a clean checkout. Use a local, disposable profile. Protect saved settings and personal media.

| Change | Checks and evidence |
|---|---|
| All contributions | `npm run verify` builds the five targets, checks localization, syntax, permissions, notices, format, lint and contracts. Record failures or skips. |
| Module or dependency | Run `npm audit --include=dev --audit-level=moderate` against the npm registry. After build, `npm run check:architecture` checks source registration and boundaries. Add a behavior test in [contracts](../tests/contracts.mjs) when a new invariant is introduced. |
| Localization | `npm run check:localization` for a focused check. Exercise the affected messages in the four UI modes. |
| UI or playback messages | After verify, `npm run test:browser` and `npm run test:structure`. Inspect the affected interaction. Include redacted screenshots for visible changes. |
| Packaging or assets | `npm run pack:local`. Check both archives, `dist/SHA256SUMS`, asset provenance and [inventory](../scripts/files.txt). Rebuild from the source ZIP in a new directory for reproducibility checks. |

Run only relevant local checks in addition to verify. To run the browser fixtures, set `RETROCRT_CHROME_BIN` to a Chrome for Testing executable or install Chromium as shown in [architecture](ARCHITECTURE.md). The tests intercept the player page and use [a local test chart](../tests/chart.webm). They cannot certify the live site, viewing comfort or long playback. The [CI workflow](../.github/workflows/check.yml) runs the browser and packaging jobs as well. Publishing is separate.

For layout changes, run the same [interaction checks](../tests/browser.mjs) against the normal build and the [modified layout](../tests/structure.mjs). Start with a scrolled list. A new search should reset it to the top. Opening settings and returning should preserve the current position and restore focus to the opener.

## Cold start and seek

The regular browser fixture restores an active bezel with the filter off, loads the paused test chart and seeks to 0.5 seconds. It checks for a visible output and rendering errors. Video readiness can precede the first decoded frame. Allocate texture level zero from the video dimensions before the first sub-image upload, including after size changes.

## Diagnose profile timeouts

Each command uses a fresh extension port. The test waits up to 4.5 seconds for the initial state, then starts a separate 4.5-second timer for the matching reply. Applying a profile waits for the [first frame](decisions/0007-first-frame.md) and uses the same 9-second limit as filter selection. The log records both durations per profile operation. A disconnect fails immediately. The fixture never retries writes.

## Test the guard itself

In a disposable copy, create `src/example-view.ts`. Build and run `npm run check:architecture`. An unregistered file should fail. Register the name once under `view`, add it to the intended ordered bundle inputs and list its path in `scripts/files.txt`. An empty module should now pass. Add `void globalThis.localStorage` to that file and the view dependency check should fail. Remove the temporary copy when done.

Review exceptions as code. Do not change the expected result to hide a failure. If the architecture must change, record the reasoning, update the relevant rule and demonstrate both an allowed and a forbidden case.

For documentation, run `npm run check:docs`. Follow the [language pairing rules](INTERNATIONALIZATION.md#documentation) and review the rendered Markdown.
