# Contributing to Token Saver

Thanks for helping improve Token Saver! Bug reports, documentation fixes,
translations, and focused pull requests are welcome.

By participating, you agree to follow the
[Code of Conduct](CODE_OF_CONDUCT.md). Please report security vulnerabilities
privately as described in [SECURITY.md](SECURITY.md), not in a public issue.

## Before you start

- Read the [architecture notes](docs/ARCHITECTURE.md) and the
  [privacy model](docs/PRIVACY.md).
- Search existing issues and pull requests before opening a new one.
- For a large behavior, configuration, storage-schema, or UI change, open an
  issue first so the design and compatibility impact can be discussed.
- Never include API keys, private conversation text, usernames, absolute paths,
  or raw profile data in an issue, test fixture, screenshot, or commit.

## Development setup

Requirements: Node.js 20 or newer and npm (included with Node.js). DSH
`^0.3.0-rc.4` is the compatibility target. There are **no runtime or development
dependencies**, so no `npm install` step is needed.

```sh
cd token-saver
node --version
npm test
```

`npm test` runs both host and client tests with the built-in Node.js test runner
(`node --test test.mjs test-client.mjs`). You can also run one side at a time:

```sh
npm run test:host
npm run test:client
npm run check:pack
```

Tests must not access the network, a real DSH profile, or real session data.
Use temporary directories and fixtures, and clean them up.

To try a local checkout in DSH, install the absolute path of this directory
through **Plugins → Add plugin** or `dsh plugin --profile <profile> add
<absolute-path-to-token-saver>`. Restart DSH when prompted for the client
plugin. See the [README](README.md#installation) for details.

## Project layout

| Path | Purpose |
| --- | --- |
| `index.js` | Host plugin: progressive tool exposure, surface compaction, `token_saver` tool, request observer, stats, route |
| `client.js` | DSH web client module: dashboard UI and slots |
| `cordis.patch.yml` | DSH bundle patch and default switch values |
| `locale/` | Plugin Manager display metadata |
| `test.mjs`, `test-client.mjs` | Host and client tests using `node:test` |
| `docs/` | Architecture, privacy, and release documentation |
| `README.md`, `README.zh-CN.md` | English and Simplified Chinese guides |

## Making changes

1. Fork the repository and create a focused branch.
2. Keep the plugin **zero-dependency** and **local-first**: no telemetry, no
   uploads, no new network calls, and no new runtime packages.
3. Preserve the safety boundaries documented in the README and architecture:
   never edit system prompts, real user messages, assistant text, or the
   append-only record of original events; change stored tool results only
   through DSH's official compaction/prune and surface-replacement APIs; leave
   error results, non-text blocks, the newest tool result, and
   `token_saver` calls/results intact. `llm/stream` must remain read-only and
   `tools/post-execute` must never rewrite result content.
4. Add or update tests for every behavior change. Cover the host and, when UI
   or client boot code changes, the client.
5. Update docs when you add or change a configuration key, tool action, stats
   field, storage field, route, or visible UI behavior. Add a note under
   `Unreleased` in [CHANGELOG.md](CHANGELOG.md) for user-visible changes.
6. Prefer small, readable code over clever abstractions. Match the surrounding
   style: ES modules, two-space indentation, single quotes, semicolons, and
   plain `React.createElement` calls in `client.js` (no JSX, no build step).
7. Run `npm test` and `npm run check:pack` before opening a pull request.

## Localization and UI text

Dashboard strings are kept inline in `client.js` with English and Simplified
Chinese variants. Keep both languages in sync with the same meaning, preserve
the product naming **省 Token / Token Saver**, and avoid hard-coded local paths,
usernames, or screenshots containing personal data. Update
`assets/dashboard.png` only with sanitized, real or clearly labeled sample data.

## Commit and pull request guidance

- Use clear, imperative commit subjects (for example,
  `fix: keep error tool results intact`) and keep unrelated changes separate.
- Explain the problem, the approach, and tradeoffs in the pull request.
- List the exact verification commands you ran and any platform you could not
  test.
- Do not bump versions, publish packages, or create release tags in a feature
  pull request unless a maintainer asks you to.
- Draft or work-in-progress pull requests are fine; mark them ready only when
  tests and docs are complete.

## License

By contributing, you agree that your contributions are licensed under the
[MIT License](LICENSE), consistent with the rest of the project.
