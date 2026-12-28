# GlowCRT

**English** · [简体中文](README.zh-CN.md)

**Turn the Bilibili player into a vintage TV.**

[Install](#install) · [Update](#verify-and-update) · [Build](#build-from-source) · [Privacy](PRIVACY.md#english) · [Contribute](CONTRIBUTING.md) · [GPL v3](LICENSE)

![A coastal train at sunset, framed by a dark CRT cabinet with speakers on both sides](docs/preview.jpg)

*GlowCRT v0.12.0 running in desktop Chrome with an original 4:3 test clip.*

GlowCRT is an extension for Google Chrome™ that renders CRT filters and TV bezels on Bilibili videos in real time. Fill the space beside an old show with a TV cabinet, or compare a filtered screen recording against the original to check small text.

| Watching | Try | What changes |
|---|---|---|
| Hand-drawn animation and vintage TV shows | Classic TV | Warm colors, gentle curvature and soft glow |
| Pixel games, screen recordings and fine text | Studio Monitor | Flat aperture grille and crisp edges |
| A subtle effect close to the original | Scanlines | Horizontal lines only |

## Install

Use desktop Chrome 114 or later with WebGL2 enabled. Try a separate browser profile for a first look.

| File | Purpose |
|---|---|
| `GlowCRT-v0.12.0.zip` | Built extension to extract and load |
| `GlowCRT-v0.12.0-source.zip` | Matching source and build instructions |
| `SHA256SUMS` | Checksums for both ZIPs from the same build |

1. Look for the extension ZIP under **Releases → v0.12.0 → Assets** on GitHub. If the release is unavailable or you have GitHub’s automatic Source code archive, [build from source](#build-from-source). Keep the extracted extension or built `extension/` in a permanent folder with `manifest.json` and `content.js` at its root.
2. Open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the directory from step 1.
3. Refresh a Bilibili video, series or movie page. Click GlowCRT in the player controls, turn **Power** on and try **Compare**. You can also select a filter from the Chrome toolbar popup.

## Verify and update

GlowCRT was previously named RetroCRT. If Chrome assigns a new extension ID, export a full backup from the old installation before switching. Keep the old copy disabled until you verify the restore.

Put all three files in one directory. On macOS run `shasum -a 256 -c SHA256SUMS`, on Linux run `sha256sum -c SHA256SUMS`, or use `Get-FileHash *.zip -Algorithm SHA256` in Windows PowerShell and compare against the list. Stop if either checksum differs.

Save your edits and make a full backup in Settings. Keep it private. Use the same browser profile and extension path. Keep a copy of the old folder elsewhere, replace its contents with the complete new build, click **Reload** in `chrome://extensions` and refresh the video page. Uninstalling clears local extension data. To roll back, put the previous build back at the same path and reload it.

## Watching a video

<details>
<summary>Preview the Chrome toolbar popup in light and dark modes</summary>

[<img src="docs/popup-light.png" width="48%" alt="Light mode with English labels">](docs/popup-light.png)
[<img src="docs/popup-dark.png" width="48%" alt="Dark mode with Simplified Chinese labels">](docs/popup-dark.png)

</details>

- In the toolbar popup, use the arrows beside the current filter name to switch filters. Click anywhere on a card header to open **Filter settings** or **Bezel settings**, even when the effect is off.
- In the TV menu, click a row label to toggle an effect and use the arrows to change the option. Link the filter and bezel switches to control both together, or turn the link off to use them independently. **Power** suspends and restores the current combination.
- Open **Library** to search filters, mark favorites and manage profiles. Use picture adjustments to tune a filter and save a custom preset. Press Esc to go back one level.
- **Adaptive** fills unused player space. **Immersive** scales the image proportionally to fit a cabinet on all four sides. Bars encoded in the video remain. Use bezel settings for reflections, station logos, static and the fullscreen clock.

Supported paths on `www.bilibili.com` are `/video/*` and `/bangumi/play/*`. GlowCRT supplies no video and leaves access rights unchanged. Protected frames may be unavailable. Turn effects off if flicker causes discomfort. Only import trusted local resources that you have permission to use.

## Build from source

Use Node.js 24 (recommended) or 22.x from 22.13 onward, npm and Python 3.10+. Set `PYTHON` to override the Python executable. In the directory containing `package.json`, run the following commands.

```sh
npm ci --ignore-scripts
npm run verify
npm run pack:local
```

Dependency setup needs the npm registry or all locked packages in cache. The build fetches no shaders. Load `extension/` in Chrome. Packaging writes the extension ZIP, corresponding source ZIP and checksums to `dist/` locally. It does not upload anything.

## Development

Start with the [project instructions](AGENTS.md), [coding standards](CODING-STANDARDS.md), [architecture](docs/ARCHITECTURE.md), [decisions](docs/decisions/README.md) and [test guide](docs/TESTING.md). If your coding tool does not discover the instructions automatically, ask it to read `AGENTS.md` before editing.

The interface supports Simplified Chinese, Traditional Chinese, English and bilingual display. Chrome localizes the extension description and shortcut names separately. Run `npm run check:localization` for UI resources and `npm run check:docs` for documentation links and language pairs. See [localization](docs/INTERNATIONALIZATION.md).

[Source inventory](docs/SOURCE.md) · [Changes](CHANGELOG.md) · [Security reports](SECURITY.md#english) · [Name and logo](docs/BRAND.md#english)

Independent project, unaffiliated with Bilibili or hardware manufacturers. Provided under [GPL-3.0-only](LICENSE), without warranty. Imported resources retain their own licenses.

Google Chrome is a trademark of Google LLC.
