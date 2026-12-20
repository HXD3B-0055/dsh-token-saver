# DSH Token Saver

**English** | [简体中文](README.zh-CN.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-22b07d?style=flat-square)](LICENSE)
[![DSH: 0.3.0-rc.4+](https://img.shields.io/badge/DSH-0.3.0--rc.4%2B-4d6bfe?style=flat-square)](package.json)
[![Node.js: >=20](https://img.shields.io/badge/Node.js-%3E%3D20-5fa04e?style=flat-square)](package.json)
[![Runtime dependencies: 0](https://img.shields.io/badge/runtime%20dependencies-0-22b07d?style=flat-square)](package.json)

A local-first, zero-dependency **DeepSeek Harness (DSH)** plugin that gives the model less to read: unused tool schemas stay out of the request, long tool results become a small head/tail summary with a `ref`, and exact older duplicates collapse into a pointer. The model can call `token_saver` to load a tool group or recover the referenced text. You get a bilingual local dashboard that shows what the plugin observed and recorded for each request.

> [!IMPORTANT]
> **v2.0.0 was measured on its final frozen build, within one narrow scenario.** In an isolated headless A/B run with real DSH, real tool execution and a local mock provider, three main request bodies shrank from 176,262 to 121,221 bytes (31.23% fewer bytes) and offered tools went from 24 to 12 per request. This is a single synthetic short workload, not a general savings rate or a bill. Earlier v1 percentages measured a transformation that never reached the provider and are withdrawn. See [Verified end-to-end result](#verified-end-to-end-result-one-scenario) and [CHANGELOG.md](CHANGELOG.md).

![Token Saver v2 local dashboard preview with Chinese UI and dark theme](assets/dashboard.png)

<sub>**Preview:** a local preview under the real v2 statistics/accounting lens (aggregate display + synthetic request details), shown in Chinese with the dark theme. The figures are local estimates for that preview, not provider billing data or a benchmark result. No OS user name or absolute path is shown.</sub>

## Why Token Saver

Every request repeats tool definitions and old tool output. Much of that is useful once, then becomes dead weight in later turns. Token Saver trims that repeated context at the DSH session layer — not by changing your prompts or hiding data from you.

- **17 optional tool groups, loaded on demand.** Desktop control, subagents, image generation, workflows and other specialised tools are hidden from the model until needed. Core tools, unrecognised tools and the QQ/snowluma bridge (`mcp__snowluma__*`, `mcp__snowluma-host__*`) always stay visible. Add more tools to `neverHideTools` in plugin config, or in the dashboard’s Custom rules card, using names or wildcards such as `mcp__github__*`.
- **Three-tier, reversible result compaction.** Old, recent and current-turn results have separate size budgets. Oversized results keep their beginning and end plus a `ref`; `recall` pages through the original text.
- **Exact duplicate folding.** Identical old tool results become a short “same as before” tombstone with its own `ref`. Normalized formatting and equivalent pretty-printed/compact JSON count as the same content.
- **Manual, transparent control.** `token_saver` offers `status`, `list`, `load`, `unload` and `recall`. Loaded groups persist per session.
- **Auto preset with a hard safety budget.** The default `auto` mode chooses `light`, `standard` or `aggressive` for each session from context size and task precision. It never shrinks more than `maxShrinkPercent` (default 65%) of a request and keeps the newest `reserveRecentTurns` human turn(s) (default 1) byte-identical. Both limits are editable in the dashboard’s configuration card.
- **Real usage calibration and a session timeline.** When the provider returns `usage`, the plugin observes it read-only and compares actual input, output and cache-hit figures with the 4-chars≈1-token estimate. A horizontal timeline merges requests, auto-preset choices, budget stops, recalls and setting changes.
- **A real local dashboard.** A full-width sidebar panel with six KPI cards, session search, request history, charts, global totals, export to JSON and light/dark themes. Chinese and English are included. The v2.3 visual refresh uses an ink-navy grid theme / porcelain light theme, linear gauges instead of ring charts, a session timeline and a balanced grid that fills the viewport at 1520 px and 2560 px widths without dead space.
- **Local-first by construction.** Zero runtime dependencies, no telemetry, no uploads, no external assets. DSH's Web server protects the stats endpoint with its normal authentication.
- **Cross-platform and tested.** Pure ES modules for Windows, macOS and Linux.

### What v2 does *not* claim to do

v2 does **not** rewrite tool-call arguments, tool schemas in place, reasoning blocks, system prompts, user messages or assistant text. The v1 design for “historical argument compaction”, “idle reasoning trimming” and automatic keyword/history activation is retired; those options are inert compatibility keys. Keeping argument and reasoning payloads byte-for-byte intact also avoids touching signed replay fields used by some providers.

## How it saves context

```mermaid
flowchart LR
    A["DSH session<br/>append-only events + visible surface"] --> B["agent/pre-step<br/>compact older tool results"]
    B --> C["Session APIs<br/>compaction/prune + surface replace"]
    C --> A
    A --> D["Next model request"]
    D --> E["llm/stream<br/>read-only observation"]
    E --> F["Local statistics"]
    F --> G["Dashboard<br/>same-origin, authenticated"]
    H["token_saver<br/>load / unload"] --> I["Agent-scoped tool restriction"]
    I --> D
    J["token_saver recall"] --> K["Per-session memory refs<br/>fallback: original session log"]
```

1. **Hide schemas, keep capabilities.** DSH's agent-scoped tool restriction removes recognised optional tools from what that agent is offered. Tools are not uninstalled. Use `token_saver({ "action": "load", "groups": ["schedule"] })` to bring a group back; `unload` hides it again. QQ/snowluma bridge tools are always visible and are not part of any group. The new restriction is installed before the `token_saver` call returns and applies to the next model step. Loaded groups are stored in the statistics file.

2. **Compact old tool results on the session surface.** Before a model step, Token Saver inspects stored `tool/result` events. It normalises text, optionally minifies embedded JSON, and when an eligible result exceeds the tier budget replaces it with a marker plus head and tail. The append-only original is never edited: DSH receives an official `compaction/prune` record and a frozen replacement via `surface replace`.

3. **Fold only sufficiently old exact duplicates.** With result compaction enabled, canonical forms (normalised text, with eligible JSON minified) are compared. With `compactResults: false`, no normalisation or JSON minification is applied and only byte-identical raw text strings match. The first eligible occurrence stays as it would otherwise appear — raw or compacted — and seeds the registry, including short raw occurrences that were not compacted. Later copies may become a tombstone. Dedupe is independent of compaction, so it still operates when `compactResults` is `false`.

4. **Recover on demand.** A `ref` is the handle the model uses with `token_saver({ "action": "recall", ... })`. While the process is running, the ref table holds that result's original **text block** (not the whole message envelope) within a bounded per-session memory budget. After a restart, recall can rebuild it from the same session's append-only `tool/result` records when those originals remain present and readable; this is not a durable backup.

### Compaction tiers

A *real human turn* is a `user`-role message with no source kind or `source.kind === "user"`. Injected context does not start a new turn. Positions are assigned on the derived session surface.

| Tier | Position | Default trigger | Keeps head | Keeps tail |
| --- | --- | --- | ---: | ---: |
| `old` | At or before the second-to-last real human message | `> 1800` chars | 480 | 170 |
| `recent` | After the second-to-last real human message, up to and including the latest | `> 3000` chars | 800 | 280 |
| `current` | After the latest real human message | `> 6000` chars | 2000 | 700 |

The exact boundary rules matter:

- **Current turn is not completely frozen.** All older messages in the current turn can still be head/tail compacted using the `current` tier. The **newest tool result in the session** always stays raw. Current-turn results are never deduplicated.
- **The most recently completed turn still compacts.** Messages after `prevHuman` up to and including the latest real human message use the `recent` tier and are shortened when over budget. They are **not** deduplicated.
- **Dedupe is older still.** A result is eligible only when `dedupeResults` is enabled and its surface index is `< prevHuman`, where `prevHuman` is the real human message immediately before the latest one. It must be strictly before the most recently completed turn; that turn is left out of dedupe on purpose. In a typical thread, earlier-turn outputs become eligible from the third real user message onward. With fewer than two real human messages, dedupe does nothing.
- A marker is used only when it is actually shorter. Dedupe also requires a net gain of at least **64 characters** over what would have been shown otherwise. Head+tail fallback proportions protect tiny custom thresholds.
- Results with `isError: true`, all `token_saver` calls/results, messages that already start with a Token Saver marker, and every non-text content block are left alone. No tool result is touched if `enabled` is false.

### Text tidy-up and JSON

When `compactResults` is enabled, an eligible over-budget result is prepared by:

- stripping ANSI terminal escape sequences;
- converting CRLF to LF, trimming trailing spaces/tabs on each line, collapsing three or more newlines to two, and trimming outer whitespace;
- at `jsonMinifyThreshold` characters or more (default 1500), trying to compact a whole JSON object/array or one embedded bracketed JSON region when the shorter form is valid JSON.

Tidy-up is not a standalone rewrite of short or under-budget messages. It is part of producing a shorter candidate; if no shorter marker-wrapped candidate is produced, the original stays. `compactResults: false` turns off normalisation, JSON minification and head/tail compaction for every result; raw bytes stay unchanged unless an eligible older result is an exact raw duplicate. Dedupe then compares untouched raw strings only and remains independent of the compaction switch.

### Marker and recall format

Compacted and deduplicated text blocks begin with literal markers like these (the internal marker words are Chinese in both UI languages):

```text
[TS压缩 ref=<message-id-or-ref> 原<raw-length>字 省略<omitted>字]
<head text>
[...middle omitted...]
<tail text>
```

```text
[TS去重 ref=dd:<hash> 同前文 ref=<first-ref> 原<raw-length>字]
```

New dedupe refs use `dd:` so a message UUID beginning with `d` is never mistaken for a tombstone. Legacy development refs in the form `d` + eight hex digits remain recoverable. References are opaque strings: pass them back unchanged, do not parse them.

| Recall parameter | Meaning |
| --- | --- |
| `ref` | Reference from a compaction or dedupe marker. |
| `offset` | Zero-based character offset into the original text block. |
| `limit` | Maximum characters returned; capped by `maxRecallChars` (default 3000, clamp 200–3500). |
| `query` | Case-insensitive search; returns up to six snippets with offsets and a hint for the next paged recall. |

When a ref is not in memory, `recall` first checks the plugin's trusted ledger, then tries to rebuild the original text block from that session's original `tool/result` events. If the append-only log is missing, truncated or no longer contains those records, recall reports that it cannot find the ref. Recall is a convenience within the available process memory or DSH session history, not durable backup storage. For dedupe, the retained text belongs to the **later duplicate** block; the first occurrence is already present earlier in the conversation.

## Verified end-to-end result (one scenario)

The final frozen host (`index.js` SHA-256 begins `8998381b`) was exercised in an isolated headless DSH `0.3.0-rc.4` process with a loopback mock provider. The model label was `deepseek-flash`; the mock drove two large `read` calls and then a short final answer. A and B used the same executable and scripted decisions, with Token Saver absent in A and enabled in B. The experiment captured the raw HTTP request bodies that DSH actually sent to the local provider endpoint, not a hypothetical rewrite.

| Observation in this scenario | Without Token Saver | With Token Saver | Difference |
| --- | ---: | ---: | ---: |
| Three main request bodies, total bytes | 176,262 | 121,221 | **−55,041 bytes (−31.23%)** |
| Three main request bodies, total characters | 176,034 | 119,927 | −56,107 characters |
| Tools offered per main request | 24 | 12 | 13 hidden, `token_saver` added |
| `messages` in the third main request | 51,327 bytes | 29,931 bytes | −21,396 bytes |

The net byte reduction decomposes into tool schemas **31,848 bytes (57.86%)**, system content **1,932 bytes (3.51%)**, extra plugin metadata **−135 bytes (−0.25%)**, and compacted historical tool-result messages **21,396 bytes (38.87%)**. In other words, fixed tool/system overhead accounts for **33,645 bytes (61.13%)** of the net reduction in this short run. This is not solely a result-compression win.

The session log showed the real DSH operations: `compaction/prune` plus a `tool/result` surface replacement with the same message id while the original event remained appended. After a new process resumed the same session, a scripted loop called `token_saver` `recall` nine times. Concatenated page bodies equaled the original 24,030-character stored text block character-for-character, with matching SHA-256 `80d538da…`. The nine recall turns are not free: their outbound bodies totalled 456,580 bytes in this test, which is additional test cost rather than a saving. The original full text block survived in the append-only session history, and this test did not measure a reduction in disk usage.

**Read the scope before quoting anything.** This is one synthetic, short, nearly ASCII workload with three main requests, two large reads and scripted mock decisions. It does not measure general average savings, external provider billing, tokenizer counts, answer quality, recall choice by a real model, cache hit rate or latency. Dedupe is covered by the host tests, not by this E2E run (its two large fixtures differed). The 4-characters-per-token figures in the dashboard remain rough estimates. v1 percentages are withdrawn; see [CHANGELOG.md](CHANGELOG.md) for the correction record.

## Installation

**Requirements:** DeepSeek Harness with the `^0.3.0-rc.4` engine contract (prepared against DSH `0.3.0-rc.4`), and Node.js 20 or newer for the package's `engines` and development tools. The plugin itself has no runtime packages and no build step.

DSH handles package installation and bundle selection. Its install flow requires **pnpm** to be available; install pnpm with the Node toolchain you use and confirm it is on `PATH`, then consult the DSH documentation for your platform.

### From the DSH user interface (recommended)

1. Open **Plugins → Add plugin** (Chinese UI: **插件 → 添加插件**).
2. Supply one of the specs DSH accepts: the local `token-saver` directory, the published npm package name `@hxd3b_23600055/dsh-token-saver`, a GitHub repository URL, or a path/URL to a packed tarball. DSH resolves dependencies and chooses the bundle.
3. If DSH says a client plugin needs a restart, restart the DSH client. Client modules are loaded at startup; refreshing a page alone may not be enough.
4. Check that the **Token Saver** bundle/row is enabled. If installation succeeded but it was not enabled automatically, enable the row or add its bundle on the **Plugins** page.

### From the CLI

```sh
dsh plugin --profile <profile> add <spec>
```

The command forwards installation to pnpm in that profile. `<profile>` is the profile name you start DSH with. Examples of `<spec>`:

| Goal | Spec |
| --- | --- |
| Local checkout (recommended for development) | Absolute path to the `token-saver` directory, quoted if it contains spaces |
| Published npm package | `@hxd3b_23600055/dsh-token-saver` |
| GitHub repository or packed tarball | The repository URL or tarball location supported by DSH |

Then open **Plugins** and enable **Token Saver** if it is not already enabled. Restart DSH when prompted for the client plugin. The npm and GitHub examples apply after a maintainer publishes the artifact; publishing is tracked in [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md).

## Quick start

1. Install and enable Token Saver. Open a new conversation so the agent-scoped tool restriction starts clean.
2. Ask the model to run `token_saver` with `status`, or call it yourself: it is always visible. `list` shows hidden groups. Load only what this conversation needs:

   ```json
   { "action": "load", "groups": ["schedule"] }
   ```

   Use `unload` with the same group names or tool names to hide them again, or `{ "action": "load", "groups": ["all"] }` to show everything. `*` is accepted as an alias for `all`. Unknown names are reported, not guessed.

3. Open the DSH web sidebar and choose **省Token** (Chinese UI) or **Token Saver** (English UI). The dashboard and UI copy follow your language setting and can be switched from the panel. It refreshes every four seconds while open, offers a manual refresh, and can export the currently loaded statistics as `token-saver-stats-YYYYMMDD.json`.
4. Send a few tool-heavy turns. When an old oversized result is compacted it begins with `[TS压缩 ref=…]` and can be recalled. When a truly old exact duplicate is folded it begins with `[TS去重 ref=dd:…]`.

The dashboard is available from DSH's local Web interface when the `webServer` service is present. Host-side optimization and the `token_saver` tool do not depend on the browser panel. The endpoint is `GET /token-saver/stats` on the same DSH origin; requests require DSH authentication. The plugin adds no unauthenticated port or listener.

### `token_saver` reference

| Action | Arguments | Result |
| --- | --- | --- |
| `status` | — | JSON string with version, schema, enabled state, current groups, last-request snapshot, session totals, estimated tokens and error summary. |
| `list` | — | Human-readable list of hidden groups, counts and example tool names. |
| `load` | `groups`: group ids, tool names, `mcp:<server>` or `all` | Adds groups to this session's loaded set; unknown entries are listed. |
| `unload` | `groups`: same forms | Removes groups from the loaded set. |
| `recall` | `ref`; optional `offset`, `limit`, `query` | Original text from the referenced compacted or deduplicated block, or matching snippets. |
| `search` | `query` (required); optional `hits` (1–12) | Searches every stored original by keyword and returns matching refs with short context; recorded in the recall/search stats. |

The tool schema is strict: `action` is required; `additionalProperties` is `false`; `limit` accepts 1–3500; `hits` accepts 1–12. Status/list/recall prose is Chinese; `status` uses stable English JSON keys and the dashboard is fully bilingual.

### Presets, pause, rules and dashboard controls

- **Presets** — `auto` (default), `light`, `standard` and `aggressive`. Switching a preset rewrites the threshold/head/tail/minify keys; `light` turns duplicate folding off, while `aggressive` tightens every tier. `auto` picks a tier for each session from context size and task precision, then honors the `maxShrinkPercent` and `reserveRecentTurns` guardrails. The current preset is shown and switchable in the dashboard top bar.

| Preset | old (threshold/head/tail) | recent | current | jsonMinifyThreshold | dedupeResults |
| --- | --- | --- | --- | ---: | --- |
| `light` | 5000 / 1200 / 400 | 8000 / 1800 / 600 | 16000 / 4000 / 1200 | 4000 | `false` |
| `standard` | 1800 / 480 / 170 | 3000 / 800 / 280 | 6000 / 2000 / 700 | 1500 | `true` |
| `aggressive` | 900 / 240 / 90 | 1500 / 420 / 150 | 3000 / 1000 / 350 | 800 | `true` |

- **Per-session pause** — the pause button (or `POST /token-saver/control` with `{ "action": "pause", "sessionId": "...", "paused": true }`) stops new compaction and releases this session's tool-group restriction; other sessions are unaffected. Resume restores both.
- **Rules** — `config.rules` is an array of `{ mode: "never" | "always", target: "tool" | "text" | "regex", value: "..." }`. A `never` hit leaves the tool result untouched even if a preset would compact it; `always` compacts matching content regardless of the size thresholds. `never` wins when both match; invalid regexes are ignored; up to 50 rules of 200 characters each. Errors and `token_saver` results remain protected.
- **Dashboard** — top bar controls preset and pause; paginated request table shows every saved request; bottom cards add a 7-day daily ledger, illustrative price converter, top-waste sources, ref recall/search counters, real-usage calibration, a session timeline, tunable budget guardrails and a rules editor. All new strings are bilingual.
- **Control endpoint** — authenticated same-origin `POST /token-saver/control` accepts `{ "action": "preset", "preset": "auto" }`, `{ "action": "pause", "sessionId": "...", "paused": true }`, `{ "action": "rules", "rules": [...] }`, `{ "action": "tuning", "maxShrinkPercent": 65, "reserveRecentTurns": 1 }` and `{ "action": "toggle", "key": "compactResults", "value": false }`. It returns the refreshed stats payload and writes prefs to the same local stats file (no separate network port).

## Configuration

Options live in the plugin's `config` object in DSH. Defaults are declared by the bundle patch; the host normalises values at activation. Numeric values are floored and must be finite positive numbers. Unknown keys are ignored.

| Key | Default | Effect |
| --- | ---: | --- |
| `enabled` | `true` | Master switch for new compaction, tool restrictions and request recording. `false` stops optimisation going forward and releases tool restrictions. |
| `preset` | `"auto"` | Saving preset: `auto`, `light`, `standard` or `aggressive`. Auto picks a tier per session from context size and task precision. Individual threshold keys from config override the preset values. |
| `maxShrinkPercent` | `65` | Hard shrink cap per request, clamped to 10–95%. The newest `reserveRecentTurns` human turn(s) are kept intact first, then older edits are applied only while the budget allows. |
| `reserveRecentTurns` | `1` | Number of newest real human turns kept byte-identical, clamped to 0–5. |
| `rules` | `[]` | Up to 50 never/always rules matching a tool name, plain text or regex. `never` takes priority over `always`; see the rules section above. |
| `neverHideTools` | `[]` | Up to 30 tool names or `*` wildcards (for example `qq_*` or `mcp__github__*`), case-insensitive. Matching tools ignore on-demand hiding and stay available to the model. Edit them in the dashboard’s Custom rules card or in config. QQ/snowluma tools are protected out of the box and need no entry. |
| `hideToolGroups` | `true` | Use agent-scoped restrictions for recognised optional groups. `false` leaves all tools visible; `load`/`unload` report that hiding is off. |
| `compactResults` | `true` | Normalise/minify and head-tail compact tool-result text. `false` applies no normalisation, JSON minification or head/tail compaction to any result; non-duplicates stay byte-for-byte intact, and dedupe compares only untouched raw strings. |
| `dedupeResults` | `true` | Fold eligible old exact duplicates. Independent of `compactResults`: when compaction is disabled, only untouched raw strings are compared. |
| `groupMcpServers` | `true` | Put otherwise-unmatched `mcp__<server>__<tool>` tools into a dynamic `mcp:<server>` group, hidden until loaded. `false` leaves them visible. |
| `oldThreshold` / `oldHead` / `oldTail` | `1800` / `480` / `170` | `old` tier trigger and kept character counts. Minimum threshold after normalisation: 500. |
| `recentThreshold` / `recentHead` / `recentTail` | `3000` / `800` / `280` | `recent` tier. Minimum threshold: 600. |
| `currentThreshold` / `currentHead` / `currentTail` | `6000` / `2000` / `700` | `current` tier. Minimum threshold: 1000. |
| `jsonMinifyThreshold` | `1500` | Minimum text length before JSON minification is attempted during compaction. |
| `maxRecallChars` | `3000` | Maximum characters one `recall` returns; clamped to 200–3500. |

Example — more aggressive budgets, useful when the model rarely needs old detail:

```json
{
  "oldThreshold": 1200,
  "recentThreshold": 2200,
  "currentThreshold": 4000
}
```

A conservative setup raises thresholds, or sets `compactResults: false` / `dedupeResults: false`. The latter two are independent.

**Retired v1 keys:** `compactArgs`, `stripIdleReasoning`, `autoActivate`, `argsMinChars`, `argsHead` and `argsTail` are retained only so old configs and payloads do not break. They do **not** enable argument rewriting, reasoning trimming or automatic activation in v2. Do not use them as feature switches.

### Compatibility and safety boundaries

- **Only stored tool results change, and only through DSH APIs.** The plugin reads the derived surface in `agent/pre-step`, then appends official `compaction/prune` plus `tool/result` with `surfaceOp: replace`. It never directly mutates a live DSH message object, system prompt, user message, assistant text, reasoning block or tool call.
- **Append-only truth is preserved.** Raw original events remain in DSH's session log. The replacement shadows an event on the visible surface; it does not erase history. That is also why recall can work after a restart while the log survives.
- **v2 is provider-neutral.** Because it no longer edits arguments or reasoning, it does not need DeepSeek-only special cases or signed-field handling. `llm/stream` only observes. Tool-result compaction applies to any provider configured in DSH.
- **Errors and the tool itself are sacrosanct.** `isError: true` results and `token_saver` calls/results are never compacted or deduplicated. Non-text blocks are copied untouched when a sibling text block is replaced.
- **Existing surface replacements are not rolled back.** Disabling the plugin or `enabled: false` stops future optimisation and accounting and disposes restrictions, but already-appended replacements remain part of that session's surface. Raw originals are still in its log.
- **Stats are estimates, not a bill.** Token figures use **4 characters ≈ 1 estimated token**, separately rounded per reported aggregate. Request observations count characters visible in final `llm/stream` options plus a counterfactual estimate for hidden known tool schemas. Providers tokenise differently and may report different usage. `llm/stream` never substitutes a modified request.
- **Trusted accounting.** Only refs this plugin installed or recovered from the session log enter the in-memory ledger. That ledger, containing ref/kind/length metadata but no transcript, is persisted with statistics so valid markers can still be accounted for after restart. Unknown or forged markers contribute zero; pre-ledger markers are not counted retroactively.

## Privacy in one minute

| Data | Where it goes |
| --- | --- |
| Visible tool results, compacted candidates and recall originals | Process memory only; raw originals already exist in DSH's append-only session log, which this plugin does not erase. |
| Statistics file | `$DSH_HOME/token-saver-stats.json`; defaults to `~/.dsh/token-saver-stats.json` on Linux/macOS and `%USERPROFILE%\.dsh\token-saver-stats.json` on Windows. |
| Stats fields | Counters, timestamps, session id, model/provider labels, a short title derived from a real user message (up to 40 characters), loaded group ids, request snapshots and the ref ledger metadata. No raw prompts, messages, tool schemas, arguments or tool outputs are intentionally written there. |
| Dashboard language | One `localStorage` key, `dsh-token-saver-lang`, for this DSH origin. |
| Network | None initiated by the plugin. The dashboard fetches its own DSH origin and normal model requests go from DSH to your chosen provider. |

The statistics file is plain JSON, **not encrypted**, and may contain private metadata in titles or identifiers. Export via the dashboard is a local browser download. To erase stats, stop DSH, remove only the statistics file (and any `token-saver-stats.json.corrupt-*`, `.bak`, `.v1-bak` backups you want gone), then restart. Deleting stats does not delete DSH session logs; compress or delete those through DSH itself. Full details, schemas and deletion commands are in [docs/PRIVACY.md](docs/PRIVACY.md).

## Architecture and documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — component and request-flow diagrams, host hooks and tool actions, surface replacement, refs and ledger, stats schema, HTTP route security, client slots, failure fallbacks and design trade-offs.
- [docs/PRIVACY.md](docs/PRIVACY.md) — exact stored fields, retention bounds, export and deletion steps, memory handling and limits.
- [docs/PLATFORMS.md](docs/PLATFORMS.md) — Windows, macOS and Linux support matrix, per-OS install commands, test evidence and why one package replaces three source forks.
- [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md) — maintainer-only path from this working copy to GitHub and npm, including metadata, verification and fresh-profile tests.
- [CHANGELOG.md](CHANGELOG.md) — version history, including the v1 measurement correction and v2 changes.
- [SECURITY.md](SECURITY.md) — supported versions and private reporting.
- [CONTRIBUTING.md](CONTRIBUTING.md) — local workflow, safety rules and review expectations.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) — Contributor Covenant 2.1.

## Development and testing

No `npm install` is needed: runtime and tests have zero external dependencies. Node.js 20 or newer supplies `node:test`.

```sh
cd token-saver
npm test                 # node --test test.mjs test-client.mjs
npm run test:host        # host: compaction, tool restrictions, refs, stats, persistence
npm run test:client      # dashboard module, i18n, formatting, export helpers
npm run test:docs        # relative links and anchors in documentation
npm run test:all         # host + client + docs
npm run check:pack       # npm pack --dry-run, inspect the shipped file list
```

On the final frozen tree, `npm test` passed the host suite (16 groups, 13 Node tests) and all 12 client tests locally on Windows. The host suite drives real DSH `Session` surface APIs where the bundled test runtime is available, plus isolated mocks for failure paths. The CI workflow is configured to run the tests on **Ubuntu, Windows and macOS** with **Node 20, 22 and 24**, check docs links and anchors, run `npm pack --dry-run`, and verify the tarball manifest contains required runtime/docs/locales/community files and no tests, stats, logs or temporary artifacts. CI is verification-only with `contents: read`; there is no publish workflow.

For local plugin development, install this directory by absolute path through DSH. After host changes, reload/re-enable the plugin or restart DSH as DSH requests; after client changes, make sure the client bundle is reloaded. See [CONTRIBUTING.md](CONTRIBUTING.md) for the full workflow.

## Roadmap

Short, non-binding directions — only shipped behavior is documented above:

- broaden end-to-end scenarios beyond the single short synthetic workload, including multiple providers and real recall choices;
- broaden regression coverage for more DSH host versions, tool-schema shapes and dynamic MCP tools;
- improve summarisation controls and dashboard insights without weakening local-first or reversibility.

Ideas and bug reports are welcome through issues; security reports follow [SECURITY.md](SECURITY.md).

## Contributing

Contributions are welcome: bug reports, cross-platform testing, documentation, translations and focused pull requests. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), run the relevant tests, and keep raw conversation data, credentials and absolute personal paths out of issues and screenshots.

## License

[MIT](LICENSE) © 2026 dsh-token-saver contributors.
