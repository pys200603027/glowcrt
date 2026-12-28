# Source inventory

**English** · [简体中文](zh-CN/SOURCE.md)

| Path | Contents |
|---|---|
| `src/` | TypeScript, local storage, UI, WebGL2 renderer, inline materials and on-screen artwork |
| `extension/assets/presets/original/` | Classic TV and Studio Monitor, each with a GLSL shader and a preset |
| `extension/assets/brand/` | GlowCRT sunset and scanline artwork. The 16 px icon uses a separate simplified SVG. Optional regeneration on macOS with `sh scripts/render-brand-icons.sh` |
| `extension/assets/dials/` | Three SVG preset illustrations |
| `extension/` | Manifest, HTML and CSS. TypeScript builds five JavaScript bundles. |
| `scripts/` | Generation, asset inventory, checks and packaging |
| `docs/preview.jpg` | Extension screenshot from an original coastal train demo |
| `docs/popup-light.png`, `docs/popup-dark.png` | Toolbar popup captures from a local test profile |

## Assets and build inputs

Scanlines is implemented in code. The distribution excludes Libretro filters, user imports, external fonts and film or TV clips. See [LICENSE](../LICENSE) and [NOTICE](../NOTICE) for the scope of the project assets. TypeScript 5.9.3 is a build dependency under [Apache-2.0](https://github.com/microsoft/TypeScript/blob/v5.9.3/LICENSE.txt). The compiler is not bundled.

After reviewing a shader change, update its SHA-256 in [the asset manifest](../scripts/preset-assets.json). The build regenerates parameter metadata and backup ranges. Validation compares the texture dimensions and decoded RGBA bytes with the seeded grain generator. Run `python3 scripts/grain.py` separately or add `--print` to emit the base64 data.

The local `tests/chart.webm` fixture has no audio. See [architecture](ARCHITECTURE.md) for the regeneration command. Development versions are pinned in `package-lock.json`. Both archives exclude `node_modules`, browsers and FFmpeg. The extension excludes tests and workflows.

## Artwork sources

[The channel and mascot](../src/osd-art.ts) use inline SVG paths. RCRT retains its two scanlines and displays the player's channel number. Triple Wiggle uses the project’s original drawing of a short-legged yellow leopard looking back, with a curled tail and hand-drawn lettering. The fly-by takes inspiration from vintage video disc idents. No reference image is bundled. The like, coin and star are animation cues only. The cabinet and station marks retain their stored keys and use localized display names.

The three preset illustrations are editable SVGs. The cover is a desktop Chrome capture of GlowCRT rendering a coastal train scene drawn for this project with Canvas. The cover and both popup captures are documentation images. The extension needs no film clips or promotional project files.

## Distribution

Provide the exact corresponding source, notices and build instructions alongside a distributed build at no extra cost. Review [GPL section 6](../LICENSE) for the chosen distribution method.
