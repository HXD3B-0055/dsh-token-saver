# Architecture

This document describes `dsh-token-saver` **2.0.0** as implemented by the bundled host (`index.js`) and web client (`client.js`). For the user-facing summary see the [English README](../README.md) or [简体中文 README](../README.zh-CN.md).

> **Measurement status.** The final frozen host (`index.js` SHA-256 `8998381bb66a56e539377571fb69301eaeb5746a88ff664d3c01e5e16319a930`) passed the host and client suites in the development workspace and an isolated real-process A/B check against a local mock provider. In that one short synthetic scenario, three main request bodies went from 176,262 to 121,221 bytes (31.23% fewer bytes) and offered tools from 24 to 12 per request. This is a scoped actual-payload observation, not a provider invoice or general savings rate. The [READMEs](../README.md) and [CHANGELOG](../CHANGELOG.md) state the evidence and limits; §11 records the details.

## 1. Goals and invariants

Token Saver reduces what a model is offered and shown on later steps without altering the record of what really happened.

1. **Append-only truth is immutable.** Original `tool/result` events stay in DSH's session log. Only the visible, derived session surface is shadowed using supported DSH APIs.
2. **Only stored tool-result text changes.** System prompts, real user content, assistant text and tool calls are never edited. Arguments and reasoning are not compressed in v2. Provider requests therefore remain provider-neutral.
3. **All displayed reductions are reversible at the tool level.** The model can reload hidden groups and recall paged original result text. There is no hidden summary model and no network round trip.
4. **Safety selects first, then size.** Errors, non-text blocks, the newest tool result, `token_saver` itself and already marked text cannot be rewritten as compaction candidates. Dedupe has a stricter age boundary than compaction.
5. **Optionality must never break DSH.** A failed hook, state write, recall reconstruction or browser fetch degrades to original content or a visible error. Model calls do not wait on dashboard availability.

The plugin has zero runtime package dependencies and one host module plus one browser module.

## 2. Components

```mermaid
flowchart TB
    subgraph DSH["DeepSeek Harness process"]
        Session["Session<br/>append-only events + derived surface"]
        Pre["agent/pre-step"]
        Post["tools/post-execute"]
        Stream["llm/stream"]
        Tool["token_saver tool"]
        Web["webServer<br/>authenticated GET /token-saver/stats"]

        subgraph Host["dsh-token-saver host plugin"]
            Groups["Group catalogue<br/>17 optional groups + mcp:&lt;server&gt;"]
            Compact["Tier selector + text normaliser<br/>+ JSON minifier"]
            Dedupe["Canonical-text dedupe<br/>prevHuman boundary"]
            Refs["Per-session memory refs<br/>and dedupe seeds"]
            Ledger["Trusted metadata ledger"]
            Stats["Statistics + atomic persistence"]
            Route["Exact stats route"]
        end
    end

    Log[("Append-only session log")]
    File[("$DSH_HOME/token-saver-stats.json")]
    Browser["Browser: sidebar/main slot"]
    Provider["Configured model provider"]

    Session --> Log
    Pre --> Compact --> Dedupe
    Compact --> Session
    Dedupe --> Refs
    Dedupe --> Ledger
    Post --> Groups --> Tool
    Tool --> Refs
    Tool --> Refs
    Stream -. read-only options .-> Stats
    Ledger --> Stats
    Stats --> File
    Web --> Route --> Stats --> Web --> Browser
    DSH --> Provider
```

| Unit in `index.js` | Responsibility |
| --- | --- |
| Group catalogue and restriction sync | Classify tool names, decide hidden/loaded/active tools, synchronise the agent-scoped restriction. |
| Candidate preparation | Normalise text, optionally minify JSON, select tier and build a shorter marker candidate. |
| Dedupe registry | Compare eligible canonical text when compaction is enabled, or untouched raw strings when `compactResults` is false; match exact earlier content, allocate `dd:` refs and guard minimum gain. |
| Session state and refs | Keep loaded groups, bounded original-text refs, dedupe seeds, trusted ledger, totals and recent history. |
| Surface compactor | Append `compaction/prune` then a frozen replacement `tool/result` for each accepted candidate. |
| Tool and hooks | Register `token_saver`; observe `llm/stream`; synchronise restrictions in post-execute and pre-step. |
| Persistence | Restore schema 2 or quarantine legacy data; debounce atomic writes. |
| Stats route | Serialise a snapshot for the authenticated same-origin dashboard. |

`client.js` is a separate browser bundle exporting a web client plugin. It registers a sidebar entry and a main page, fetches the stats route and renders the dashboard. It contains no model logic and never writes plugin state.

## 3. Request lifecycle

```mermaid
sequenceDiagram
    participant U as User
    participant D as DSH agent loop
    participant P as Token Saver host
    participant S as Session surface
    participant M as Model request
    participant C as Browser client

    U->>D: Message/new step
    D->>P: agent/pre-step
    P->>D: await next()
    P->>S: read derived surface nodes/events
    P->>P: sync restrictions; plan eligible text candidates
    P->>S: append compaction/prune(seq)
    P->>S: append tool/result(replace seq, frozen copy)
    S-->>D: frozen derivation with markers
    D->>M: final request built by DSH
    P->>D: llm/stream next(options)
    P->>P: read-only counters from final options
    D-->>U: assistant text or tool calls
    U->>P: token_saver load/unload/recall
    P-->>U: restriction changed / original or snippets
    C->>P: GET /token-saver/stats (same origin)
    P-->>C: rendered session snapshot, no raw transcript
```

The important distinction is between **before `next()` returns** and **after a candidate exists**. The pre-step handler lets the normal step machinery derive its context first (`await next()`), then reads the resulting surface and replaces stored results. It returns the original hook result; DSH derives again after the appended replacement. The stream hook is passive: it calls `next(options)` with the unchanged options and records only after the real request path runs.

If `enabled` is false, pre-step skips synchronisation and compaction. Loading/unloading becomes a reporting no-op and active restrictions are released. Already installed surface replacements are not reversed.

## 4. Host hooks and tool

| Surface | Token Saver behavior | Never does |
| --- | --- | --- |
| `tools/register` (via `ctx.tools.register`) | Registers the strict `token_saver` tool, returning JSON/text strings. | Does not register separate network tools or subagents. |
| `tools/post-execute` | For the `token_saver` tool only, synchronises restriction state before returning its result, so a following model step sees the new visibility. Also synchronises on `agent/created`. | Never edits the returned tool content or any other tool result. This is not a hidden third result-rewrite hook. |
| `agent/pre-step` | Calls `await next()`. When enabled, syncs the restriction state and runs the surface compactor on stored results. Compaction errors are recorded and do not turn a normal step into a failure. | Does not modify system/user/assistant/tool-call payloads, arguments or reasoning. |
| `llm/stream` | Calls `next(options)` as-is and observes the original result. After the final options are available on the real path, records counts when enabled. | Does not supply transformed options to `next`, mutate provider payloads or retry requests. |
| `webServer` injection | Registers the exact `/token-saver/stats` route when DSH provides the Web service. | Does not open a listener, serve static files or bypass DSH authentication. |
| Dispose | Clears timers, releases restrictions and disposes registered resources. | Does not delete statistics, session logs or previously installed replacements. |

The v1 `llm/stream` cascade was not a supported replacement surface; values passed as arguments to `next(...)` were not forwarded. The current implementation removes that attempt. See the correction section of the [changelog](../CHANGELOG.md#savings-figures-withdrawn).

### 4.1 Grouped progressive tool exposure

DSH associates tools with an agent. On registration and each synchronisation, the plugin inspects the current tool ids and classifies recognised optional tools into **17 built-in optional groups**, including desktop control, subagents, vision, image generation, AI gateway, schedule, workspace/plugin management and others defined by the catalogue. Core and unrecognised tools are not hidden. QQ/snowluma bridge tools (`mcp__snowluma*`) are treated as always-visible core tools so QQ sessions can call them without a keyword trigger.

When `hideToolGroups` is true, tools in unloaded groups are removed from the agent's offered tool list via the agent-scoped restriction API. They remain installed in the process. When `groupMcpServers` is true, otherwise-unmatched `mcp__<server>__<tool>` names join dynamic group `mcp:<server>`, which can be loaded/unloaded like a built-in group. `groupMcpServers: false` leaves those tools always visible.

`token_saver` `load` and `unload` accept built-in group ids, individual tool names, `mcp:<server>`, and `all`/`*`. Loaded groups are stored per session and survive restart; they are not a claim that a tool was executed or that a keyword triggered it. Unknown names are reported. If `hideToolGroups` is false, the tool reports that hiding is off. The newest tool list observed for a session also supplies known schema character sizes used by the counterfactual tool-savings estimate.

### 4.2 `token_saver` schema

`action` is the only required property and must be one of `status`, `list`, `load`, `unload`, `recall`. Optional fields are `groups` (string array), `ref` (string), `offset` (integer ≥ 0), `limit` (integer 1–3500) and `query` (string). `additionalProperties` is false.

- `status` returns compact English-keyed JSON with version/schema, enabled, active/hidden/loaded groups, last request, aggregate totals, estimated tokens and error summary.
- `list` reports hidden groups with count and up to three example tool names.
- `load`/`unload` mutate only the calling session's loaded set and synchronise restrictions.
- `recall` works on text blocks only. `query` is case-insensitive substring search returning up to six snippets with offsets and a paging hint. Paged reads clamp `offset` to the text length and `limit` to `maxRecallChars` (config-clamped 200–3500). Recall output/prompt language is Chinese; field names are stable.

## 5. Surface compaction

### 5.1 Positions and tiers

The plugin pairs `surface.nodes` with their originating events and assigns positions in derived surface order. A **real human message** is role `user` with no source kind, or `source.kind === "user"`; injected context is not a new turn. If no real human marker exists, turn computation falls back to the last any-role user message. The real human positions `lastHuman` and `prevHuman` (the one immediately before it) drive both tier and dedupe decisions.

| Condition | Tier | Dedupe allowed? |
| --- | --- | --- |
| Position after `lastHuman` | `current` | No |
| Position after `prevHuman`, up to and including `lastHuman` (the most recently completed turn) | `recent` | No |
| Position at or before `prevHuman` | `old` | Yes, if `dedupeResults` and `prevHuman >= 0` |

The **newest tool result in the whole surface** is skipped unconditionally. Other current-turn results still compact at `current` when over budget. If there are fewer than two real human messages, `prevHuman` is absent and no result is dedupe-eligible. Typically duplicate folding begins with earlier-turn outputs when the third real user message arrives.

Only events with `type === "tool/result"` and message role `tool` are candidates. Results with `isError === true`, calls whose mapped tool name is `token_saver`, and messages with any text block that already starts with a Token Saver marker are excluded. Non-text blocks are copied unchanged if a sibling text block is replaced. `toolCallId` is resolved through observed call names for the marker's source-tool metadata.

### 5.2 Candidate preparation

With `compactResults` enabled, the plugin prepares each text block by stripping ANSI CSI sequences, converting CRLF→LF, trimming spaces/tabs at line ends, collapsing three or more newlines into two and trimming outer whitespace. At `jsonMinifyThreshold` characters or more, it tries to minify either the whole leading JSON object/array or an embedded bracketed JSON region with `JSON.parse`; the compact form is used only if it is valid and shorter.

With `compactResults` enabled, a tier's threshold is compared against the normalised candidate. Threshold defaults and floors are:

| Tier | Default threshold / head / tail | Minimum threshold |
| --- | --- | --- |
| `old` | 1800 / 480 / 170 | 500 |
| `recent` | 3000 / 800 / 280 | 600 |
| `current` | 6000 / 2000 / 700 | 1000 |

Head/tail proportions protect custom values: if the requested head+tail exceeds the available candidate length, both shrink proportionally so they fit. The resulting marker has the form:

```text
[TS压缩 ref=<ref> 原<raw-length>字 省略<omitted>字]
<head>
[...middle omitted...]
<tail>
```

A compact candidate is baseline output only if it is strictly shorter than the raw block. `ref` is the message id (or deterministic tool/hash identity for synthetic id-less test messages). When a message has several text blocks, the text index is appended as `#<index>` to distinguish them. Indexing is by text-block index, not content-block index.

When `compactResults` is false, no normalisation, JSON minification or head/tail compaction runs for any tool result. The candidate text remains the untouched raw string, and dedupe hashes that raw string and requires exact raw equality. An eligible later copy with byte-identical raw text can still be folded; formatting-only differences no longer match.

### 5.3 Exact duplicate folding

Dedupe eligibility is `dedupeResults !== false && prevHuman >= 0 && index < prevHuman`. It applies only to non-error, non-`token_saver` tool text and never crosses into the current or most recently completed turn.

1. The comparison text (canonical when compaction is enabled, untouched raw otherwise) is hashed with 32-bit FNV-1a to produce an eight-hex ref `dd:<hash>`. This is an identifier, not a cryptographic integrity mechanism.
2. A hash bucket stores candidates by exact comparison text. With compaction enabled, formatting-equivalent or whitespace-normalised copies can match; with it disabled only identical raw strings match. Unrelated colliding hashes do not match because the full text is checked. A suffix is allocated if a ref is already occupied by different content.
3. A stored candidate is skipped when its raw origin is the same event/block. Multiple occurrences inside one message share an origin and are not folded against each other by this path. Unchanged raw first occurrences are registered immediately; a compacted first occurrence is registered only after successful replacement, seeding from its displayed `comp` ref. If the first occurrence is not replaced it remains in the conversation as the raw master copy.
4. For a later matching occurrence, the provisional output is the compact candidate if compaction would apply, otherwise the raw text. A tombstone is accepted only when it saves at least **64 characters** relative to that baseline. Compaction and dedupe therefore cannot double count the same saving, and a tiny tombstone never beats a better compact form.

The tombstone is:

```text
[TS去重 ref=dd:<hash> 同前文 ref=<first-ref> 原<raw-length>字]
```

The `ref=<first-ref>` part appears only when the first occurrence had a ref (it was compacted). Raw first occurrences are intentionally not assigned refs; they are already present earlier in the conversation. The tombstone's own ref resolves to the original text block of the **later duplicate**, not to the first occurrence. Legacy development refs matching `d` + eight hex digits (optional collision suffix) remain recoverable, but new refs always use `dd:`.

### 5.4 Applying a replacement

For each accepted block the plugin clones and deep-freezes the message copy. If `structuredClone` is unavailable or cannot copy the event, the candidate is skipped rather than touching a live DSH object. It appends:

1. `compaction/prune` with a single-sequence `shadowedRange` and `shadowedSeqs`, plus an estimated shadowed token count when available;
2. `tool/result` carrying the frozen replaced message with `surfaceOp: { op: "replace", startSeq, endSeq }` and `sourceEventSeqs` scoped to that one original event.

Only after both appends succeed does the plugin install the ref mapping and trusted ledger entry and register the dedupe seed. An append failure is counted as an error, leaves that original visible, and stops further replacement attempts for that pass. Each pass works from the derived surface, so already-replaced markers are excluded and repeated passes are idempotent. Prune and replacement are per text-bearing result event; other events are not rewritten.

### 5.5 Why this design

- **Replacing visible events rather than filtering request arrays** keeps tool call/result pairing intact and respects DSH's own context/tool policy. Request-level filtering would need knowledge of every provider's wire format and signed replay fields.
- **Whole-tool visibility saves schema text without corrupting tool definitions.** Truncating parameter schemas while still offering a tool would make calls unreliable.
- **Canonical head/tail compaction is deterministic and cheap.** It avoids another model call, network traffic and unpredictable summaries. Search + recall covers detail outside the retained ends.
- **Dedupe excludes the most recently completed turn.** Models often reuse the immediately preceding tool output while reasoning across turns; waiting one more turn reduces surprise for a modest loss of folding opportunity.
- **The append APIs are the source of truth for effects.** No counter is treated as delivered unless a replacement was actually appended. `llm/stream` then measures what its final options show rather than what a hook intended.

## 6. Refs, recall and the trusted ledger

### 6.1 In-memory originals

`SessionState.refs` maps a ref string to the bounded in-memory raw text block of the referenced tool result, plus source tool name and recovery metadata. It is per session, never global. The character budget is approximately 4,000,000 referenced characters per session: inserting beyond it evicts the oldest entries while keeping at least one. This is process memory, not a persisted transcript cache. The dedicated runtime tests check recall reconstruction from the append-only log after memory is cleared; production behavior still depends on DSH exposing that original history. Truncated or deleted logs cannot reconstruct missing originals. The real-process resume check is recorded in §11 and applies to the recalled text block, not to every possible ref kind or message envelope.

On a recall miss, the plugin also consults the trusted ledger and tries `session.snapshotEvents()` (or an array `session.log` in test doubles). For a compaction ref it matches message id and text block index, or the documented synthetic identity. For a dedupe ref it strips `dd:`/legacy prefix, finds the raw block whose FNV hash matches and checks exact text through the bucket where available. Rebuilt entries are marked recovered, enter memory under the same bounds, and dedupe recovery recomputes marginal savings against the tombstone actually present. The bookkeeping `compaction/prune` records themselves are not rewritten.

### 6.2 Trusted ledger

Marker text is model-visible and may be copied or forged by a provider response. It is therefore not evidence for statistics. `rememberLedger` records `{ kind: "compact" | "dedupe", origChars, dedupeCharsSaved }` under a ref only when:

- this plugin successfully appended the corresponding replacement, or
- the ref was durably recovered from the original session log.

The ledger keeps up to 4,096 entries per session and is persisted with that session as `ledger: [{ ref, kind, origChars, dedupeCharsSaved }, …]`. It contains no original text. Restore accepts only reasonable refs/kind/length metadata. During observation, a ref must be in the ledger with matching kind; `saved = max(0, origChars − displayedTextLength)`, and a request-local `seenRefs` set ensures each ref counts once. Claimed lengths inside markers are ignored. Unknown or forged markers contribute zero. A legitimate marker whose metadata predates the ledger is not counted retroactively; this can undercount but cannot inflate savings. Because metadata is persisted, a legitimate restart-surviving marker can still be counted even before memory recall reconstruction.

### 6.3 Budget summary

| Resource | Bound |
| --- | --- |
| Sessions restored/persisted | 40 most recently used |
| Request history per session | 32 most recent snapshots |
| Recall originals | Process memory, about 4,000,000 characters per session, oldest evicted first |
| Dedupe seeds | In-memory hash map, at most 2,000 content keys; not persisted |
| Trusted ledger entries per session | Up to 4,096 metadata rows |

## 7. Statistics and persistence

### 7.1 What a request snapshot counts

`recordRequest` runs against final `options` on the real stream path. It never builds or substitutes a request.

- **Displayed tool result savings.** For each tool message text block starting with a compaction or dedupe marker, find its `ref`; count only trusted matching ledger entries; compute original length minus the actual displayed text length, capped at zero. Repeated refs within one request count once. Compaction entries increment `compactedResults`; dedupe entries increment `dedupedResults` and add their stored marginal amount to `dedupCharsSaved`. Error text that does not match markers is naturally ignored.
- **Counterfactual hidden-tool savings.** Sum schema-estimated characters for visible tools. For known schema-character entries in the session cache, add the size of each that is absent from visible names while at least one tool is visible. These hidden tools increment `hiddenTools`; their schema sizes were measured when those tools were previously offered. This estimates avoided serialization, not provider-tokenised input. Tool schemas are not visibly compacted.
- **Message characters.** Count text blocks of messages. Snapshot fields preserve before/after lengths. For v2 `argsCharsSaved` and `reasoningCharsSaved` are zero, and `compactedArgs` is zero; these fields remain for schema/UI compatibility.
- **Auxiliary calls.** A stream call with no tools and no user-role message (for example automatic title generation) is ignored so it does not dilute or inflate the ratio.

For a snapshot: `savedChars = resultsCharsSaved + toolsCharsSaved`, `sentChars = messageCharsAfter + toolsAfterChars`, `baseChars = sentChars + savedChars`. `savedPercent` rounds `savedChars / baseChars × 100` to one decimal when the base is positive. Estimated tokens are rounded character counts divided by four. Totals aggregate incrementally. `dedupCharsSaved` is capped by results/message savings and is a **subset** of tool-result savings, not an extra category. Historical `reasoning` and `args` categories are zero in v2.

A snapshot contains: `at`, `baseChars`, `savedChars`, `sentChars`, `savedPercent`, `estTokensSaved`, `hiddenTools`, `toolsBeforeChars`, `toolsAfterChars`, `messageCharsBefore`, `messageCharsAfter`, `toolsCharsSaved`, `resultsCharsSaved`, `argsCharsSaved`, `reasoningCharsSaved`, `compactedResults`, `compactedArgs`, `dedupedResults`, `dedupCharsSaved`, and optional `provider`/`model` labels truncated to 80/120 characters. These are local counter records, not API invoices.

### 7.2 File location and schema

The default location comes from `DSH_HOME` when set, otherwise the user's home `.dsh` directory: `$DSH_HOME/token-saver-stats.json` (normally `~/.dsh/token-saver-stats.json`, on Windows `%USERPROFILE%\.dsh\token-saver-stats.json`).

```json
{
  "schema": 2,
  "updatedAt": 1790000000000,
  "legacy": null,
  "sessions": [
    {
      "id": "session-example",
      "title": "Short derived title",
      "createdAt": 1790000000000,
      "lastUsedAt": 1790000000100,
      "totals": {
        "requests": 1,
        "baseChars": 120000,
        "toolsCharsSaved": 8000,
        "messageCharsSaved": 1200,
        "compacted": 1,
        "compactedArgs": 0,
        "reasoningSaved": 0,
        "argsCharsSaved": 0,
        "dedupedResults": 0,
        "dedupCharsSaved": 0
      },
      "model": { "provider": "provider-label", "model": "model-label" },
      "loadedGroups": ["qq"],
      "ledger": [
        { "ref": "example-ref", "kind": "compact", "origChars": 4200, "dedupeCharsSaved": 0 }
      ],
      "history": [
        {
          "at": 1790000000100,
          "baseChars": 120000,
          "savedChars": 9200,
          "sentChars": 110800,
          "hiddenTools": 2,
          "toolsCharsSaved": 8000,
          "resultsCharsSaved": 1200
        }
      ]
    }
  ]
}
```

The example is illustrative and omits optional fields; it is not measured data. History snapshots include the fields listed in §7.1. Provider/model are optional strings captured from request options and may be absent. A short title (at most 40 characters from a real user message, or a generic session label when weak) is metadata, not a transcript. Raw prompts, tool arguments, tool output and recall text are not written by the plugin to this file. `legacy` carries only an isolated aggregate summary of excluded v1 estimates when schema 1 or unversioned statistics were quarantined.

### 7.3 Restore, legacy quarantine and writing

- Statistics load lazily (or from an injected path in tests). A missing file is fine. Invalid JSON or an unknown schema is preserved using a unique `.corrupt-<timestamp>` sibling backup and not treated as live data.
- Schema 1 and unversioned older files are **not migrated session-by-session** and are not copied into live v2 totals because their values came from non-delivered candidate calculations. Only an isolated aggregate summary (`sourceSchema`, request count, saved characters, estimated tokens, session count and an explanatory note) is retained under `legacy`; the dashboard shows a quarantine notice and excludes it from real v2 totals. Before the first atomic v2 write replaces the old file, the entire old file is copied to a unique `.v1-bak-*` sibling. This backup is not loaded as v2 sessions. Invalid/unsafe ids are skipped.
- Valid schema 2 sessions restore totals, history, loaded groups, model labels and trusted ledger metadata. Inputs are clamped/finite-checked; invalid history rows or ledger rows are dropped. Ref originals are not restored from this file; they are reconstructed from the session log on demand.
- Writes are debounced about 500 ms with an unref'd timer, plus lifecycle flushes. The payload is written to a uniquely named sibling temp file with `wx` and mode `0600` where supported, fsynced by normal write completion only as the OS provides, then renamed over the target. On Windows `EPERM`/`EACCES`/`EBUSY`/`EEXIST`, it retries; if needed it moves the destination to a unique `.bak` sibling, installs the new file and restores the old file on failure. Leftover temp files are cleaned best-effort; an unremovable backup is kept. Errors increment in-memory diagnostics and never throw into a model call. This is robust local persistence, not a transactional database or protection against a crash mid-device-cache flush.

## 8. HTTP route and browser client

### 8.1 Endpoint

`ctx.inject(['webServer'], …)` registers an exact route:

| Property | Value |
| --- | --- |
| Path | `/token-saver/stats` |
| Kind | `exact` |
| Auth | `required` — enforced by DSH's Web server, not custom auth code |
| Methods | `GET`, `HEAD`; others get `405` with `Allow: GET, HEAD` |
| Headers | `application/json; charset=utf-8`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` |
| Success | `200` with `buildStatsPayload` JSON |
| Failure | `500 {"ok":false,"error":"stats-unavailable"}`; diagnostic recorded |

The payload has `ok`, `schemaVersion`, `version`, `generatedAt`, optional `legacy`, `overall` totals, `sessions` sorted by most recent use, effective option fields in `config` (including inert compatibility keys), and `errors: { count, last }`. Each session summary contains id/title metadata, model, latest snapshot, bounded history, current tools count, active/hidden groups, loaded groups and per-group tool visibility rows. The payload contains no raw tool text. The route is registered only when the host exposes `webServer`; if absent, optimization still works and the dashboard is simply unavailable. There is no separate HTTP server, no CORS relaxation and no cross-origin credential forwarding.

Security here means same-origin authenticated access plus DSH's process boundary. The plugin does not encrypt the local file or browser memory. Anyone who can read your DSH home can read its metadata; see [PRIVACY.md](PRIVACY.md).

### 8.2 Client slots

The client follows DSH's web client bundle shape (`dsh.client.platform = "web"`, immediate injection). Its `apply(ctx)` registers two slots:

- `sidebar.panellist`: id `token-saver`, order `2`, a custom stroke SVG icon and localized sidebar label (**省Token** / **Token Saver**).
- `main`: key `token-saver`, rendering the `SavingsPage` component. The sidebar entry opens this full-width main page.

`SavingsPage` injects its scoped CSS and renders with the client's React binding. `Dashboard` owns fetch, loading/error/empty states, language state and refresh. `fetch('/token-saver/stats', { credentials: 'same-origin', cache: 'no-store', signal })` uses same-origin credentials; it never sends tokens in a URL or stores fetched stats in `localStorage`. Requests are guarded against out-of-order responses and aborted on unmount. The only storage key is `dsh-token-saver-lang` with value `zh` or `en`. Initial language follows DSH's language; users can switch in the header.

The view is responsive and organised around the v2 counters: tool definitions/tools made visible on demand, long tool results, and duplicate folding (shown as a subset of result savings, not a fourth additive bucket). It provides six headline KPI cards, session search/selection, latest request, trend, per-request detail, global composition/ranking, illustrative equivalences and configuration. Compatibility estimates such as argument/reasoning savings are not advertised as active v2 savings. It refreshes every four seconds while open and idle (no overlapping load); manual refresh and retry are explicit. A refresh failure keeps the last successful snapshot visible with a banner; an initial failure shows an error and retry. Export serialises the currently loaded snapshot to a local JSON download named `token-saver-stats-YYYYMMDD.json`; it does not call the backend to change anything. `legacy` data displays an explanatory banner and is excluded from v2 headline totals.

The browser bundle is rendered code in DSH; client tests exercise its exported pure helpers and translation/formatting logic under Node. GitHub CI does not launch a browser or DSH desktop. Screenshot review and installation smoke tests remain release steps in [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md).

## 9. Failure modes and fallbacks

| Failure | Behavior | User-visible effect |
| --- | --- | --- |
| Compaction or restriction sync throws | Caught; error diagnostic incremented when available; pending error returned to caller where applicable. | Original results remain; DSH step is not aborted by a Token Saver bug. |
| `structuredClone` unavailable / unfreezable value | Candidate skipped. | Original message stays. |
| Session append fails partway | No ref/ledger/seed committed for that block; stop further pass replacements; error recorded. | Some earlier accepted replacements may persist; this block stays original. |
| Missing/corrupt ref or truncated log | Recall returns a clear not-found message. | No fabricated content; no crash. |
| Unknown or forged marker in stream | Not counted. | Stats may undercount, never trust marker claims. |
| Stats file corrupt/unknown schema | Renamed/copied to `.corrupt-*`; start without live totals. | Dashboard may be empty and report a diagnostic; backups retained. |
| Stats read/write/rename failure | Caught, counted; Windows fallback attempts recovery; pending tmp cleaned. | Model calls continue; latest statistics may not persist. |
| Missing `webServer` | Route not installed. | Host optimization still works; no dashboard in that host. |
| Auth expired or request aborted | HTTP auth rejects or fetch aborts; client shows stored-data warning/error with retry. | No retry storm beyond 4-second polling guard. |
| Plugin disabled | Future optimization/accounting stops; restrictions released. | Existing visible replacements remain; raw originals remain in log. |

## 10. Trade-offs and limits

- **No real-provider token count.** Characters/4 is deterministic, explainable and dependency-free, but does not match every tokenizer or multimodal content. Persisted totals are local observations and counterfactual schema estimates, not a billing reconciliation.
- **Lossy view, lossless log.** The model sees a head/tail excerpt and marker unless it calls recall; the original is in the append-only log. Detail in the omitted middle is not automatically re-injected. Recall reads a whole raw text block: it does not reconstruct reasoning blocks, binary payloads, structured image/tool-call blocks or a complete message envelope.
- **Memory refs are best-effort durable.** Rebuilding relies on DSH's public snapshot event APIs and the log remaining intact. The persisted ledger improves accounting across restarts; it deliberately does not persist full text.
- **Turn age is heuristic.** `prevHuman` protects the most recently completed turn and current turn from dedupe. Long agentic runs with one human message receive compaction but no dedupe. This favours predictability over maximal short-term folding.
- **Tombstones cost a line.** Each compact/dedupe marker adds bytes; 64-character minimum gain avoids negligible win attempts. `compactResults: false` keeps raw non-duplicate bytes exactly but dedupe can still shrink sufficiently old byte-identical raw duplicates.
- **Pure host module, bounded compatibility surface.** Inert old keys remain in default/serialised config to avoid breaking old profiles, but are not features. Optional options such as `enabled` are normalised at activation; changing config through DSH reloads the plugin.
- **Single-process local model.** Stats are written by one DSH process; concurrent external edits are not merged. No encryption, multi-user accounts or sync are provided.

## 11. Verification record

The final host and client were tested locally on Windows with Node from the DSH runtime environment. `npm test` passed all 16 host groups (Node reports 13 tests) and all 12 client checks; `npm run test:docs` passed. CI is configured for the full OS/Node matrix, but was not run by the assistant because no Git repository was initialized or pushed.

The final real-process check used isolated headless DSH `0.3.0-rc.4`, a loopback mock provider labelled `deepseek-flash`, real `read` executions over two synthetic files, and three main requests. Raw outbound HTTP request body bytes were **176,262 without** the plugin and **121,221 with** it: **55,041 bytes net less (31.23%)**. Tools went from 24 to 12 each request. The net bytes decompose into tool schemas +31,848 (57.862%), system +1,932 (3.510%), plugin metadata −135 (−0.245%), and compacted result messages +21,396 (38.873%). Fixed tools/system therefore supplied 33,645 bytes (61.127%) of the net reduction; result compaction contributed only in the third request. A tool result sent as a marker was 2,779 characters instead of 24,030 in that request.

DSH's session log held `compaction/prune` and same-id `tool/result` replacement records alongside the retained originals. In a new process resuming the same session, a scripted driver recalled original A in nine pages; concatenated bodies exactly equaled the original 24,030-character text block and SHA-256. This proves text integrity for that recalled ref under that test, not autonomous recall by a real model. Those nine recall turns emitted 456,580 bytes of extra test traffic. Dedupe was not exercised by this E2E because its two large fixtures differed; the unit suite covers it. See [CHANGELOG](../CHANGELOG.md#verification-and-measured-result-one-scenario) and the scoped result in both READMEs. Old v1 percentages are withdrawn.
