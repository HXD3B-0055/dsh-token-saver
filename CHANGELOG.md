# Changelog

All notable changes to **DSH Token Saver** (`@hxd3b_23600055/dsh-token-saver`) are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

Releases before 2.0.0 were pre-open-source local iterations. Their exact calendar dates were not recorded, so only the year is given. **2.0.0 is the first open-source release, dated 2026-12-19.**

## [Unreleased]

Nothing yet. Add user-visible changes here before a release.

## [2.3.0] - 2026-12-21

### Added

- **Real usage calibration.** The plugin now reads `usage` chunks from `llm/stream` (read-only) and stores per-session/per-request input, output, total and cache-read token counts. The dashboard’s new **Real usage calibration** card compares actual input against the character-based estimate and shows a calibration multiplier, cache-hit rate and sampled-request count. No extra request is made and nothing leaves the machine.
- **Auto preset with a hard shrink budget.** The new default `preset: "auto"` picks `light`, `standard` or `aggressive` per session from context size and task precision (precision-sensitive requests refuse the aggressive tier). `maxShrinkPercent` (default `65`, range 10–95) caps how much of each request may be removed; once the budget is exhausted, further edits are skipped and a `budget` timeline event is recorded. `reserveRecentTurns` (default `1`, range 0–5) keeps the newest real human turns byte-identical. Both are persisted from the dashboard’s tuning form (`POST /token-saver/control` action `tuning`).
- **Session timeline.** A new horizontal timeline merges request records with automatic preset decisions, budget stops, recalls and setting changes into one scannable strip, with the peak-saving request highlighted.
- **Dashboard v2.3 visual refresh.** New premium ink-navy grid theme and porcelain light theme; circular ring charts are replaced everywhere by hairline linear gauges; cards grow to fill every column so wide and medium layouts have no dead bottom gaps; new usage and timeline cards; bilingual copy for every new control.

### Fixed

- **Same-pass duplicate folding.** Two identical results produced in the same `agent/pre-step` now see each other’s candidate key, so the second one folds immediately instead of waiting for a later model step.
- **The request ledger no longer throws on budget overflow.** Budget enforcement now lives at the end of the surface-compaction pass, not in the stream observer.
- **Tuning inputs clamp cleanly.** Negative `reserveRecentTurns` values clamp to `0`; out-of-range budgets clamp to `10–95`.

## [2.2.0] - 2026-12-21

### Changed

- **Dashboard 2.2 visual refresh.** New deep ink-navy grid theme for dark mode and a porcelain/ink-blue theme for light mode, with hairline borders, restrained corner glow, uppercase monospace telemetry labels and tabular numerals. Circular donut/orb charts are replaced by linear gauges and slim stacked bars.
- **No more dead space at the bottom of the dashboard.** The six lower cards now form a balanced 3 × 2 grid, the fun card moved to the right rail and grows to fill it, the session rail filler grows when there are few sessions, and the request table stretches to fill its card instead of leaving an empty strip below it. Layout verified at 1520 px and 2560 px widths in both themes and languages.
- Version 2.2.0 across host, client, package metadata and tests. Data files and statistics format are unchanged.

## [2.1.1] - 2026-12-19

### Fixed

- **QQ / snowluma bridge tools are never hidden or folded on demand.** `mcp__snowluma__*` and `mcp__snowluma-host__*` are always visible core tools, even in chat sessions whose prompt never mentions QQ or snowluma. The old `qq` group was removed, leaving 17 optional groups.
- **Configurable never-hide tools.** New `neverHideTools` config list (up to 30 names or `*` globs such as `qq_*` or `mcp__github__*`, case-insensitive) keeps matching tools visible regardless of on-demand grouping. Edit it from the dashboard’s Custom rules card or via `neverHideTools`; QQ/snowluma stay built-in protected. Rules card also exposes this list, and the dashboard now wires preset/pause/rule actions through to the host control endpoint.

## [2.1.0] - 2026-12-19

### Added

- **Saving presets.** `light`, `standard` (default) and `aggressive` set every compaction threshold and head/tail budget with one click in the dashboard, or `preset` in plugin config. `light` disables duplicate folding; `aggressive` tightens all tiers.
- **Per-session pause.** Pause compaction and tool-group hiding for the current conversation without changing other sessions; fields and pending restrictions come back on resume.
- **User rules.** `never` / `always` rules targeting a tool name, plain text or regex. `never` wins and leaves matching results untouched even when the preset would compact them; `always` compacts matching content regardless of size thresholds (errors and `token_saver` results stay protected).
- **Ref search and recall statistics.** `token_saver` gains `search` action (finds refs by keyword, max 12 hits) and `hits` parameter; the dashboard shows recall counts, recalled characters, top recalled tools and search count.
- **Daily ledger and top input sources.** Local 30-day saved-character series, editable illustrative price (¥ per million tokens, stored only in the browser) and a top-waste tool list.
- **Dashboard v2.1 controls and tables.** Preset bar, pause button, rules editor, request-history pagination, 7-day bill card, waste card and recall card. Host exposes authenticated `POST /token-saver/control` for the same actions; JSON payload gains `daily`, `topWaste`, `topRecalled` and `config.preset/rules`.

### Fixed

- **Dashboard scrolling inside DSH.** `.dts-shell` is now an internal scroll container with `height: 100%` / `overflow-y: auto`, matching DSH's fixed-height, `overflow: hidden` main panel; previously the page could be cut off on shorter windows.
- Wider layouts keep a balanced 3-card / 4-card bottom grid with container-query fallbacks; a short guide fills the left rail when fewer than eight sessions exist.

### Changed

- Version 2.1.0 across host, client, package metadata and locales. No new runtime dependencies.

## [2.0.1] - 2026-12-19

### Fixed

- **The dashboard now fills the real DSH main pane.** Removed the 1560px cap that left a wide screen half empty, and replaced viewport-width breakpoints with container queries on an inline-size wrapper, so the layout adapts to the pane instead of the monitor.
- **Wide screens use a balanced three-column layout.** Global composition, key metrics and session ranking sit in the right rail; fun equivalents, runtime configuration and data notes move to a full-width bottom band. At 1520px the page becomes a two-row dashboard instead of stretching a single narrow column.
- **Sparse session lists no longer leave a blank left rail.** With up to eight sessions the list card shows a short “how saving works” guide with the three real categories, and longer lists scroll inside the card. Empty and error states stretch to fill the viewport.
- Added the missing `deepseek-harness` keyword to npm metadata; bumped version to 2.0.1.

## [2.0.0] - 2026-12-19

First open-source release. This is a community project under the MIT License, not an official DeepSeek product. Earlier v1 metrics are withdrawn; see [Savings figures withdrawn](#savings-figures-withdrawn).

### Added

- **Reversible tool-result compaction on DSH's real session surface.** Before a model step, `agent/pre-step` reads the derived session surface, then appends official `compaction/prune` and replacement `tool/result` events (`surfaceOp: replace`). The append-only original log is untouched. Oversized text keeps a tier-dependent head and tail plus a `ref`; the newest tool result in the session always remains raw and complete. Current-turn results can compact at the `current` tier, the most recently completed turn compacts at `recent`, and older messages use `old`. Defaults are 1800/3000/6000 characters with retained heads/tails of 480/170, 800/280 and 2000/700.
- **Exact duplicate folding (`dedupeResults`, default `true`).** Only results at surface index `< prevHuman` are eligible, where `prevHuman` is the real human message immediately before the latest real human message. The most recently completed turn is therefore still compacted but never deduplicated; the current turn never participates in dedupe. With fewer than two real human messages, dedupe does nothing. The first eligible occurrence seeds the registry whether or not it was compacted, including short raw results. New tombstones use `ref=dd:<hash>`. Errors, `token_saver` calls/results, non-text content and existing markers are excluded. A tombstone requires a net gain of at least 64 characters over the alternative. Dedupe still works when `compactResults` is `false`; in that mode no normalisation or JSON minification is done and only untouched raw strings match.
- **Dynamic MCP server groups (`groupMcpServers`, default `true`).** Otherwise-unmatched tools named `mcp__<server>__<tool>` are grouped under `mcp:<server>` and hidden until that group is loaded. Set the option to `false` to leave them visible.
- **Trusted recall and accounting.** A per-session in-memory ref table stores the original tool-result text blocks for recall, within a bounded memory budget. A bounded trusted ledger stores only `ref`, `kind`, original length and dedupe savings metadata, and is persisted inside statistics. Unknown or forged markers contribute nothing. Uncompressed first occurrences can seed dedupe without becoming recall refs. Recall falls back to rebuilding a missing original from the same session's append-only `tool/result` records when available. Legacy development refs shaped `d` + eight hex digits remain recoverable alongside `dd:`.
- **New fields:** per-request/session/aggregate `dedupedResults` and `dedupCharsSaved`. Dedupe savings are a subset of tool-result savings and are not added again to the total. The existing `argsCharsSaved` and `reasoningCharsSaved` remain zero-valued compatibility fields.
- **Full-width bilingual dashboard.** The **省 Token / Token Saver** sidebar panel has six KPI cards, session search, light/dark themes, responsive layout, a donut, request/trend views, three savings categories, per-request detail, global composition, session ranking, illustrative equivalences, current configuration, explanation and JSON export. It refreshes every four seconds while open. Simplified Chinese and English labels can be switched in the panel; the choice is stored only in `localStorage`.
- **Open-source repository materials.** Matching English and Simplified Chinese READMEs, architecture, privacy and release documents, changelog, contributing guide, security policy, Contributor Covenant 2.1, MIT license, editor/ignore configuration, a v2 dashboard preview, issue forms and pull-request template.
- **Cross-platform tests and CI workflow.** Host and client suites run with Node's built-in test runner; a docs link/anchor checker and tarball manifest validator are included. CI is configured for Ubuntu, Windows and macOS across Node 20, 22 and 24 with read-only permissions and no publish workflow.

### Changed

- **Public package metadata:** `@hxd3b_23600055/dsh-token-saver` 2.0.0, MIT, author `dsh-token-saver contributors`, Node.js `>=20`, `engines.dsh: ^0.3.0-rc.4`. Zero runtime dependencies. The npm registry required a scope because an unscoped name was too similar to an existing package; the repository, homepage and bug links point to [HXD3B-0055/dsh-token-saver](https://github.com/HXD3B-0055/dsh-token-saver).
- **Tool exposure via agent-scoped restrictions.** Recognised optional tools are hidden from the model's offered tool list in sync with `token_saver` load/unload; they are not uninstalled. Unrecognised tools remain visible. Restrictions persist per session through the statistics file and are released on disable or dispose.
- **Request observation is read-only.** `llm/stream` now only observes final options and records statistics; it never substitutes content. The v1 attempt to use the waterfall for rewriting is removed. Compaction and recall do not rely on provider-specific tool-call argument JSON or reasoning blocks, so v2's result compaction is provider-neutral.
- **Statistics schema 2 and safer persistence.** Stats live in `$DSH_HOME/token-saver-stats.json` (default `~/.dsh/token-saver-stats.json`; on Windows `%USERPROFILE%\.dsh\token-saver-stats.json`). Limits remain 40 most recently used sessions with 32 history entries each. Writes use a uniquely named temp sibling, best-effort owner-only `0600`, atomic rename and a Windows-friendly fallback. Corrupt files are copied to `.corrupt-<timestamp>`. A schema 1 or unversioned statistics file is not migrated into live sessions: only an isolated aggregate summary is kept under `legacy`, excluded from v2 totals and shown behind a quarantine notice. The original file is copied to a `.v1-bak-*` sibling before the first v2 write, so no per-session legacy history is presented as compatible data.
- **Dashboard counters describe observations, not a guarantee of provider billing.** Token figures estimate four characters per token. Old hypothetical per-request counts are not promoted to v2 live totals; only records with trusted references count toward observed result savings.
- **Tests, docs and packaging.** `npm test` runs host and client suites with Node's built-in runner. A docs checker validates relative links and anchors. The pack validator checks the manifest against the intended release contents; the CI workflow runs tests, docs checks and `npm pack --dry-run` verification.

### Removed / retired

- **Historical tool-call argument shortening is retired.** `compactArgs`, `argsMinChars`, `argsHead`, `argsTail` remain inert compatibility keys and do not rewrite arguments. The append-only log and v2 surface replacements are not touched by them.
- **Idle reasoning trimming is retired.** `stripIdleReasoning` is an inert compatibility key. Reasoning blocks are preserved.
- **Automatic keyword/history tool activation is retired.** `autoActivate` is an inert compatibility key. Use explicit `token_saver` `load`/`unload`; unknown tools stay visible, and manual group loading is unaffected.
- The v1 `llm/stream` rewrite attempt is removed; see the correction below.

### Security and compatibility

- Local-first: the host plugin initiates no network requests, includes no telemetry and uploads nothing. The dashboard reads only the same-origin, authenticated `GET /token-saver/stats` endpoint served through DSH's Web server. No separate listener is opened.
- Only stored tool results are candidates, and only through supported DSH Session append APIs. System prompts, real user messages, assistant text, tool-call arguments, reasoning and append-only originals are not rewritten. Provider requests still contain tool schemas for visible tools because truncating schema text would break tool calling; the three levers are hiding whole tools, compacting long results and folding duplicates.
- Recalled originals live in bounded process memory and are never written to the statistics file. Metadata and bounded counters are persisted. Disabling the plugin or `enabled: false` stops future optimisation/accounting and releases restrictions, but does not undo replacements already on a session surface.

### Savings figures withdrawn

An audit found that v1.1.0 and v1.2.0 registered `llm/stream` as a Cascading/waterfall hook and passed a transformed options object into `next(...)`. The hook does not forward that argument as a replacement. The provider therefore received an unchanged request: differing candidate strings and replay estimates measured a hypothetical transformation, not delivered savings. The v1.3.0 dashboard showed those estimates and is not evidence either.

**Every v1 percentage or token-saving total is withdrawn, along with earlier statements that real v1 requests were provably smaller. They must not be quoted as achievements.** The v1 sections below are kept as a transparent history of local prototypes; features listed there as argument or reasoning rewriting never delivered those candidates.

### Verification and measured result (one scenario)

- **Unit and integration checks.** On the final tree in the Windows development workspace, `npm test` passed the host suite (16 groups, reported by Node as 13 tests) and all 12 client tests. Host checks exercise real bundled DSH `Session` surface APIs plus isolated failure paths. `npm run test:docs` passed. The CI matrix is configured for Node 20/22/24 on Ubuntu, Windows and macOS; it only runs after the maintainer pushes a repository.
- **Real end-to-end A/B.** On the frozen host `index.js` (1849 lines, SHA-256 `8998381bb66a56e539377571fb69301eaeb5746a88ff664d3c01e5e16319a930`, verified unchanged before and after), an isolated headless DSH `0.3.0-rc.4` process used a loopback mock provider labelled `deepseek-flash`, real `read` tool calls over two synthetic large files, and scripted model decisions. Three main requests without the plugin sent **176,262 bytes**; with the plugin they sent **121,221 bytes**, a net reduction of **55,041 bytes (31.23%)**. Characters went from 176,034 to 119,927. Visible tools went from 24 to 12 per request: 13 optional tools hidden and `token_saver` added.
- **Where those bytes came from.** Net contribution to the 55,041 bytes: tool schemas 31,848 bytes (57.862%), system 1,932 bytes (3.510%), added plugin metadata −135 bytes (−0.245%), compacted historical result messages 21,396 bytes (38.873%). Fixed tools/system net reduction was 33,645 bytes (61.127%). The first two requests changed only via tool/system exposure; result compaction appeared in the third. The result saving is a real reduction in that request's serialized `messages`, not a mere candidate count.
- **Real surface effect and recall.** DSH session records contained `compaction/prune` and same-message-id `tool/result` replacement with `surfaceOp.replace`; original events remained. A new process resumed the same session and a scripted loop performed nine `token_saver` paged `recall` calls. The page bodies reconstructed all 24,030 characters of the stored original A text block exactly, with matching SHA-256. The original B block was also replaced in the log later. Recall turns were an extra measured cost of 456,580 bytes in total; this was not a saving, and disk usage did not decrease in the test.
- **Limits.** This is one short synthetic nearly ASCII workload with a local mock, not an external provider run, invoice, tokenizer count or general average. It does not establish answer quality, recall accuracy under real model choice, cache effects, latency or behaviour for other providers/tool sets. Dedupe was exercised by unit tests rather than this E2E because the two fixtures differed. The old replay estimate percentages (40%+ class) are invalid and are not quoted as delivered savings. The detailed report is retained only in the development workspace as temporary evidence, not as a file in the package.

## [1.3.0] - 2026

Pre-open-source local iteration; historical, not a supported release.

### Added

- Full-width estimator dashboard with six KPI cards, session rail/search, savings donut, category cards, latest-request comparison, trend and per-request table, global composition/ranking, illustrative equivalences and displayed configuration.
- Per-request snapshots persisted with totals and history. Estimates shown in this dashboard were later traced to the non-delivered v1 candidate, so they are withdrawn as evidence of savings.

## [1.2.0] - 2026

Pre-open-source local iteration; historical, not a supported release.

### Attempted / later withdrawn as effective behavior

- Three tool-result age tiers (old, recent, current) with separate thresholds and head/tail budgets. The tier model was experimental in v1 and is implemented effectively on the DSH session surface in v2.
- ANSI/whitespace cleanup and JSON minification routines for oversized text; the routines were reused as part of v2 compaction rather than treated as delivered v1 savings.
- Recorded a simulated replay percentage for a candidate transformation. **Withdrawn:** the old `llm/stream` hook never applied that candidate, so this figure does not show that any real request or bill decreased.

## [1.1.0] - 2026

Pre-open-source local iteration; historical, not a supported release.

### Added

- Earlier sidebar savings dashboard with request counters, estimated tokens and a breakdown that included tool, result and reasoning categories, plus persisted session totals.
- Published an internal replay estimate for the then-default configuration. **Withdrawn:** the old request handler did not apply its candidate transformation; this estimate is not delivered savings and is not used by v2.

## [1.0.0] - 2026

Pre-open-source local iteration; historical prototype, not a supported release.

### Added

- Initial local DSH Token Saver prototype: grouped optional tool categories for progressive disclosure, exploratory automatic keyword/history activation, and a `token_saver` tool for status, listing, loading and recalling earlier compacted content.
- Early result-compaction and text-cleanup attempts, plus an experimental `llm/stream` transformation attempt later found not to alter the provider request. Those v1 mechanisms are not claimed as effective optimization and are retired or replaced in v2.

## Correction history

- **v2.0.0, 2026-12-19:** retired all v1 savings claims after a source audit showed `llm/stream` was not a supported replacement point. Moved effective optimization to supported session-surface APIs, replaced the attempted v1 mechanisms, and made request-stream code observation-only. Later on the same date, final isolated headless A/B and resume checks established the scoped result above; the old replay figures remain withdrawn.

If you find a remaining claim that conflicts with this record, please open an issue using the [bug report template](.github/ISSUE_TEMPLATE/bug_report.yml) without pasting private data.
