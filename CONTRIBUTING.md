# Contributing to GlowCRT

**English** · [简体中文](CONTRIBUTING.zh-CN.md)

## Report a problem

When the repository issue tracker is available, use the [bug report](.github/ISSUE_TEMPLATE/bug_report.md) or [feature request](.github/ISSUE_TEMPLATE/feature_request.md) template. For a bug, include the details below. Remove account names and personal data from captures. Prefer a short, original test clip.

- Extension and Chrome versions, operating system and language.
- Window mode, actual decoded video dimensions, selected filter and bezel mode.
- Steps, expected result, actual result and whether the issue repeats.

Keep full backups, private links, unredacted sampling exports, personal paths, tokens, private conversations and files you cannot share out of public reports and commits. For sensitive cases, follow the [security reporting guide](SECURITY.md#english). See [privacy](PRIVACY.md#english).

## Before editing

Read [project instructions](AGENTS.md), [coding standards](CODING-STANDARDS.md) and the relevant [architecture path](docs/ARCHITECTURE.md). Discuss permission or site expansion, new runtime dependencies, changes to approved designs and deletion of user data with maintainers first. Keep changes focused. You are responsible for reviewing the diff and verifying the result.

Open the directory containing `package.json`. Codex and Cursor share `AGENTS.md`. The [Claude Code entry](CLAUDE.md) and [Copilot instructions](.github/copilot-instructions.md) point to the same file. Automatic loading depends on client settings. If needed, ask the tool to read the root instructions explicitly. Keep personal preferences out of shared instructions.

## Submit a change

1. Follow [build instructions](README.md#build-from-source). When adding a handwritten module, register its role in [architecture checks](tests/architecture.mjs), list the file in the consuming TypeScript targets and review its entry in [the source inventory](scripts/files.txt). Keep the inventory sorted.
2. Keep formatting scoped. `npm run format` covers handwritten TypeScript, tests and JavaScript tools. Do not commit generated JS, local dependencies or private exports.
3. Run `npm run verify`. For UI or playback messages also run `npm run test:browser` and `npm run test:structure` as described in [testing](docs/TESTING.md). Explain changes to checks and demonstrate the intended behavior. Never weaken a test to hide a failure.
4. Update both language versions together. Review the [UI guide](docs/DESIGN-SYSTEM.md), [localization guide](docs/INTERNATIONALIZATION.md) and [decisions](docs/decisions/README.md) as relevant. Include what changed, evidence, skipped checks and untested platforms in the [pull request](.github/pull_request_template.md).

Only contribute work you can provide under [GPL-3.0-only](LICENSE). Identify the author, source and license of new assets. See [source inventory](docs/SOURCE.md).
