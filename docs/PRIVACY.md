# Privacy and data handling

Token Saver is a local DSH plugin. It has no server operated by the project, no analytics, no crash reporting, no remote fonts/assets and no update check. This document describes exactly what version 2.0.0 handles so you can decide whether its metadata is appropriate for your machine. It is a technical description, not a legal certification.

See [ARCHITECTURE.md](ARCHITECTURE.md) for how these fields are used.

## 1. Short version

- The plugin **does not send data over the network**. DSH itself sends model requests to the provider you configured, under your DSH/provider settings, independent of this plugin.
- **Raw tool output is not persisted in the statistics file.** It remains in DSH's own append-only session log, where it already existed. While DSH runs, recall originals are also held in bounded process memory.
- The statistics file contains **usage counters and metadata**, not a copy of your conversation. It is **plain JSON, not encrypted**.
- There is **no telemetry** and no automatic export/upload.
- Statistics, in-memory caches and the browser language preference can be removed independently; deleting stats does not erase DSH session logs.

## 2. Data categories

### 2.1 Statistics written to disk

Default path:

- `$DSH_HOME/token-saver-stats.json` when `DSH_HOME` is set;
- otherwise `~/.dsh/token-saver-stats.json` on Linux/macOS;
- on Windows the default is `%USERPROFILE%\.dsh\token-saver-stats.json`.

| Schema location | Fields | Why / possible sensitivity |
| --- | --- | --- |
| Top level | `schema` (`2`), `updatedAt` | Format version and last write time. |
| `legacy` (optional) | `sourceSchema`, `requests`, `savedChars`, `estTokensSaved`, `sessions`, a short explanatory `note` | Only when schema 1/unversioned statistics are encountered. Summarises excluded v1 estimates. |
| `sessions[]` | `id`, `title`, `createdAt`, `lastUsedAt` | Session identifier and timing metadata. The title is a short, cleaned first line derived from a real user message, up to 40 characters, or a generic session label. **A title can contain private information** even though it is short. |
| `sessions[].model` (optional) | `provider`, `model` | Labels seen in final request options, truncated to 80/120 characters. Not credentials intended by the plugin, but avoid sharing blindly. |
| `sessions[].totals` | `requests`, `baseChars`, `toolsCharsSaved`, `messageCharsSaved`, `compacted`, `compactedArgs`, `reasoningSaved`, `argsCharsSaved`, `dedupedResults`, `dedupCharsSaved` | Aggregate character/count estimates. Removed legacy categories stay zero in live v2 data. |
| `sessions[].loadedGroups` | Group ids such as `qq` or `mcp:server` | Per-session UI/tool visibility state. Server/group names can reveal what integrations you enabled. |
| `sessions[].ledger[]` | `ref`, `kind` (`compact`/`dedupe`), `origChars`, `dedupeCharsSaved` | Trusted metadata for markers this plugin installed or recovered. No original text. Message ids can be opaque identifiers. Up to 4,096 rows per session. |
| `sessions[].history[]` and `latest` (in memory/API) | `at`, `provider`/`model` when available, `baseChars`, `savedChars`, `sentChars`, `savedPercent`, `estTokensSaved`, `hiddenTools`, `toolsBeforeChars`, `toolsAfterChars`, `messageCharsBefore`, `messageCharsAfter`, `toolsCharsSaved`, `resultsCharsSaved`, `argsCharsSaved`, `reasoningCharsSaved`, `compactedResults`, `compactedArgs`, `dedupedResults`, `dedupCharsSaved` | Recent per-request snapshots: counts, percentages and labels, no text/tool schemas. Up to 32 per session. On restore only validated numeric fields are retained. |
| `sessions[].latest` in the API | The most recent snapshot with the same shape as above | Returned by `/token-saver/stats`; held in memory. |
| `prefs`, `sessions[].paused`, `sessions[].recallStats`, `sessions[].daily` (v2.1) | Preset name, never/always rule definitions, pause flag, per-tool recall counts, daily date/request/saved-character counters | Control and history metadata added in v2.1. Rules contain only the strings you type; they never store matched message or tool-result text. Daily counters are kept for up to 120 days, the API returns the latest 30. |

The file is capped at the **40 most recently used sessions**, each with at most **32 history snapshots** and **4,096 ledger rows**. The cleanup is part of normal state management; old backups or an exported file may remain until you delete them.

What the plugin does **not deliberately write** to the stats file:

- system prompts, user message text, assistant text, reasoning text or tool-call arguments;
- full tool outputs or full recall originals;
- tool parameter schemas or complete tool results;
- authentication credentials or API keys.

Do not confuse "not deliberately written" with encryption: a title, session id, provider label, MCP server/group name, ref or model name is metadata that may be sensitive. The plugin also reads request text/schemas transiently in memory to count characters and plan compaction; that processing is local and does not itself copy them into statistics.

### 2.2 Append-only DSH session log

Original tool results, messages, reasoning, tool calls and DSH's own metadata live in DSH's session history. Token Saver **does not erase or rewrite that record**. When it changes what the model sees, DSH stores additional `compaction/prune` and replacement `tool/result` events in the same session log. Those records can contain refs, lengths, the replacement text (a head/tail excerpt or tombstone), and the full frozen replacement message with non-text blocks; they are part of DSH's data and share its storage/backup/access lifecycle.

Retention, sync, backup and deletion of DSH conversations are controlled by DSH, not by this plugin. Removing Token Saver or deleting its statistics does not delete DSH session logs.

### 2.3 Process memory

While DSH runs, the host keeps per-session state in memory:

- **Recall originals:** full raw text blocks, source tool name and ref/recovery state, up to roughly 4,000,000 referenced characters per session; oldest entries are evicted when over budget. These are the tool-result text only, not a separate copy of system prompts or the entire chat. They are needed to serve `recall` without reparsing a log on every request. They are never serialised to the statistics file.
- **Dedupe seeds:** canonicalised eligible text blocks keyed for exact matching by hash, up to 2,000 content keys per session. Not persisted.
- **Restriction and accounting state:** tool names, schema character counts, known tool groups, active/hidden/loaded sets, request snapshots, trusted ledger metadata, title and diagnostics.
- **Transient request data:** options passed to read-only observation and derived surface messages during pre-step. Counts and candidate copies exist only for the duration needed; accepted frozen copies are appended to the in-memory DSH session and may be persisted by DSH as above.

Disabling the plugin stops future optimisation and accounting and releases tool restrictions, but memory may remain until the plugin/process is disposed. Stopping DSH clears process memory. Neither action removes persisted statistics or DSH logs.

### 2.4 Browser storage and local download

The client uses exactly two `localStorage` keys on the DSH Web origin:

| Key | Values | Purpose |
| --- | --- | --- |
| `dsh-token-saver-lang` | `zh` or `en` | Remember the dashboard language you chose. |
| `dsh-token-saver-price` | number as text | Illustrative price in CNY per million tokens for the daily bill card. Local display only; never sent to the host. |

That is the only plugin-purpose browser persistence. Dashboard statistics are fetched over the same-origin DSH route with credentials and kept in page memory; no stats cache is placed in `localStorage`, cookies, IndexedDB or a service worker. There are no third-party scripts, pixel trackers, remote images or external CSS URLs in the client bundle.

Clicking **Export JSON** serialises the stats snapshot currently loaded in the page (including any `legacy` summary and metadata described above) and triggers a local browser download named `token-saver-stats-YYYYMMDD.json` using local date components. Nothing is uploaded. The downloaded file is ordinary unencrypted JSON and may be copied by browser download settings, backups or sync. Treat it like the statistics file. The filename date is not proof of the snapshot's freshness; inspect `generatedAt`/`updatedAt` in the content.

## 3. Network behavior and authentication

### Host plugin

The host code has no outbound HTTP client, socket connection, DNS lookup, analytics beacon or telemetry endpoint. It only:

- reads DSH session state and appends through DSH's Session APIs;
- registers the `token_saver` tool with DSH's in-process tool registry;
- uses DSH's agent-scoped restriction API;
- reads/writes the local statistics file with Node's `fs`/`path`/`os`.

When DSH sends a model request, it goes to the provider you configured just as without this plugin. After compaction, the request visible to DSH contains the summary markers instead of full raw old results; that text is still sent to your chosen model provider as part of the normal conversation. Recall text is returned to the model as a tool result when the model calls `token_saver`. "Local-only processing" does not mean tool content never leaves your machine — your configured model request still carries the conversation context that DSH sends. It means **Token Saver adds no separate network destination**.

### Stats and control routes

The only HTTP surface is on DSH's existing Web server: `GET /token-saver/stats` (metadata/counters, never raw recall originals) and, since v2.1, `POST /token-saver/control` for preset, pause, rules and boolean plugin-option changes. Both routes are registered as `auth: 'required'`, so DSH enforces authentication; the plugin contains no unauthenticated listener, CORS relaxation or alternate port. Control writes only the config values listed above. Browser requests use `credentials: 'same-origin'`, `cache: 'no-store'` and a timeout/abort signal. Responses use `Cache-Control: no-store` to reduce browser/proxy caching. DSH's Web interface itself should be treated as private: anyone with authenticated access to it may be able to see these metadata snapshots through the normal dashboard.

If `webServer` is unavailable the route is not installed. Host optimization and the `token_saver` tool continue to work. If DSH authentication is not configured properly, that is a DSH deployment concern rather than protection supplied by this plugin.

## 4. Export, backup and deletion

### 4.1 Export

- Open the panel as an authenticated DSH user and click Export JSON; the browser downloads the loaded snapshot.
- Or read `$DSH_HOME/token-saver-stats.json` directly while DSH is stopped.
- Exported files are **not** generated automatically. No export is uploaded.

### 4.2 Delete statistics safely

Stop DSH first so the debounced writer cannot recreate the file. Determine your data directory: if `DSH_HOME` is set, use it; otherwise use your home directory's `.dsh` folder. **Only remove the named Token Saver files — never the whole DSH home, profile, sessions or database.**

On Linux/macOS (bash-style shell), inspect exactly what will be removed first:

```sh
dsh_data="${DSH_HOME:-$HOME/.dsh}"
ls -l "$dsh_data/token-saver-stats.json" "$dsh_data"/token-saver-stats.json.* 2>/dev/null
```

Then remove the live stats file and any Token Saver backups you do not want to retain:

```sh
rm -f "$dsh_data/token-saver-stats.json"
rm -f "$dsh_data"/token-saver-stats.json.v1-bak-*
rm -f "$dsh_data"/token-saver-stats.json.bak-*
rm -f "$dsh_data"/token-saver-stats.json.corrupt-*
```

On Windows PowerShell, inspect first:

```powershell
$dshData = if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }
Get-ChildItem -LiteralPath $dshData -Filter 'token-saver-stats.json*' | Select-Object FullName, Length, LastWriteTime
```

Then remove only the specific artifacts you confirmed:

```powershell
Remove-Item -LiteralPath (Join-Path $dshData 'token-saver-stats.json') -ErrorAction SilentlyContinue
Get-ChildItem -LiteralPath $dshData -File -Filter 'token-saver-stats.json.v1-bak-*' | Remove-Item
Get-ChildItem -LiteralPath $dshData -File -Filter 'token-saver-stats.json.bak-*' | Remove-Item
Get-ChildItem -LiteralPath $dshData -File -Filter 'token-saver-stats.json.corrupt-*' | Remove-Item
```

If a backup suffix differs, inspect and delete that explicit path rather than widening the pattern. Backups may contain older metadata, and a `.v1-bak-*` or `.corrupt-*` file is a verbatim copy of the earlier file's contents — review before sharing. The `.bak-*` file created transiently by the Windows replace fallback is normally removed on success; one may remain only if cleanup/rollback failed. Restart DSH after deletion; the plugin starts with no live v2 totals. Old DSH session logs still exist until you manage them in DSH. `legacy` summaries from schema 1 may reappear only if an old schema 1 stats file is still present (or restored and loaded again); removing DSH logs does not remove an old statistics file.

Disposal is ordinary filesystem deletion. On SSDs, journaling filesystems, cloud-synced folders, backups or snapshots, deleted bytes may persist in lower-level copies beyond the plugin's control. Full-disk encryption and OS account security are outside this plugin.

### 4.3 Delete the language preference

In the browser developer console for the DSH Web origin:

```js
localStorage.removeItem('dsh-token-saver-lang');
```

Clearing the entire site's storage also resets other DSH web preferences; do not use "clear all site data" if you only want to remove this key. The next dashboard load falls back to DSH/browser language detection.

### 4.4 Uninstall

Use DSH's plugin manager to remove the bundle, then restart if DSH asks. If the stats file remains under `$DSH_HOME`, delete it explicitly with the commands above. Uninstalling the plugin does not undo already recorded DSH log events or erase the browser origin's language key automatically. Keep [SECURITY.md](../SECURITY.md) / the repository issue tracker for private vulnerability reporting guidance rather than posting raw stats files in public issues.

## 5. Security properties and limits

- **No encryption at rest.** Stats and exports are readable by anyone/any process that can read your user files. Use OS file permissions, disk encryption and backups appropriate to your threat model. The writer requests mode `0600`; this is best effort and not equivalent to Windows NTFS ACL guarantees across all filesystems.
- **Not a sandbox or policy engine.** The optional tool restriction is agent visibility policy inside DSH, not OS access control. Recall and compaction are convenience mechanisms, not a redaction/DLP system; do not put secrets in prompts/tool output expecting this plugin to scrub them.
- **Scoped by the DSH process.** Session refs are per session id, tool exposure is per agent, and the route is protected by DSH's authentication. Local process inspection, malicious browser extensions or another authenticated DSH user with access to the same host are outside the plugin's control.
- **Error diagnostics are small.** `errors.last` is a truncated internal error summary exposed in stats, not uploaded. A hostile local file or path can influence a short diagnostic; review before publishing logs/screenshots.
- **Screenshots.** Always check for names, paths, tokens, provider/model labels, session titles and chart data before sharing a dashboard image. The repository preview was captured locally from the real v2 accounting UI in its final form: the aggregate display follows the real v2 counters, while the sample request rows and figures are synthetic and illustrative, not a benchmark. It contains only short synthetic labels and hex-style session ids; your live export is your own metadata.

## 6. Questions and changes

For a privacy-relevant bug (for example an unintended persistence path or network call), follow [SECURITY.md](../SECURITY.md) for private reporting. General documentation or data-field questions can use the repository's feature request / issue forms. If a future version adds any outbound behavior or changes the fields above, it must update this document and the changelog before release.
