/**
 * DSH Token Saver client (v2.3.0)
 * Full-width bilingual token savings dashboard: six KPI cards, a three-column
 * workspace (session list, selected session detail, global insights) and
 * responsive fallbacks. All charts are inline SVG/CSS; no external dependencies.
 */
window.__ModuleLoader__.load({
  id: '@hxd3b_23600055/dsh-token-saver',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef, useCallback } = React;
    const API_URL = '/token-saver/stats';
    const CONTROL_URL = '/token-saver/control';
    const REFRESH_INTERVAL_MS = 4000;
    const FETCH_TIMEOUT_MS = 10000;
    const LANG_STORAGE_KEY = 'dsh-token-saver-lang';

    const COLORS = {
      tools: '#5b8def',
      results: '#22b07d',
      dedupe: '#9b72f2',
      amber: '#f0a43c',
      blue: '#4d6bfe',
    };

    // Every visible string lives here as a [简体中文, English] pair. Building
    // both dictionaries from one table makes missing translations impossible.
    const STRINGS = {
      appTitle: ['省 Token 看板', 'Token Savings Dashboard'],
      appSubtitle: ['请求级估算：根据插件记录的节省字符折算，不代表已验证的实际用量，真实用量以模型 usage 为准。旧版 v1.x 数据已隔离，不计入当前统计；新建对话会继续累计记录。', 'Request-level estimates derived from saved characters recorded by the plugin, not verified usage. Actual usage comes from model usage. Legacy v1.x data is isolated and excluded from current stats; new chats keep adding to the record.'],
      sidebarLabel: ['省Token', 'Token Saver'],
      updatedAt: ['更新于', 'Updated'],
      updatedTitle: ['数据最近一次成功更新的时间', 'Time of the latest successful data refresh'],
      refresh: ['立即刷新', 'Refresh now'],
      refreshing: ['刷新中…', 'Refreshing…'],
      refreshAria: ['立即刷新数据', 'Refresh stats now'],
      refreshingAria: ['正在刷新统计数据', 'Refreshing stats'],
      exportJson: ['导出 JSON', 'Export JSON'],
      exportAria: ['把当前统计数据导出为 JSON 文件', 'Export the current stats as a JSON file'],
      language: ['语言', 'Language'],
      langZh: ['中文', '中文'],
      langEn: ['EN', 'EN'],
      switchToZh: ['切换为中文', 'Switch to Chinese'],
      switchToEn: ['切换为英文', 'Switch to English'],

      'kpi.saved.label': ['累计估算节省', 'Estimated savings'],
      'kpi.saved.note': ['约 {chars} 字符 · {requests} 次请求', 'About {chars} chars · {requests} requests'],
      'kpi.rate.label': ['估算节省率', 'Estimated savings rate'],
      'kpi.rate.note': ['{saved} / {base} 字符', '{saved} / {base} chars'],
      'kpi.before.label': ['处理前估算', 'Estimated before'],
      'kpi.before.note': ['按 4 字符 ≈ 1 Token 粗估', 'Rough estimate: 4 chars ≈ 1 Token'],
      'kpi.after.label': ['处理后估算', 'Estimated after'],
      'kpi.after.note': ['按估算比原来少 {tokens} Tokens', 'About {tokens} fewer Tokens, estimated'],
      'kpi.sessions.label': ['已记录会话', 'Recorded sessions'],
      'kpi.sessions.note': ['最多保留 40 个 · 重启不丢', 'Up to 40 kept · survives restarts'],
      'kpi.actions.label': ['压缩动作记录', 'Compaction records'],
      'kpi.actions.note': ['长结果 {results} · 去重 {dedupe}', 'Results {results} · Duplicates {dedupe}'],
      'unit.sessions': ['个', 'sessions'],
      'unit.actions': ['次', 'actions'],
      'unit.items': ['条', 'items'],
      'unit.dedupeCount': ['条', 'duplicates'],
      'unit.times': ['次', 'actions'],

      searchPlaceholder: ['搜索会话标题或 ID…', 'Search chat title or ID…'],
      searchAria: ['搜索会话', 'Search conversations'],
      'sessions.title': ['每次会话', 'Conversations'],
      'sessions.sub': ['共 {count} 个 · 最近在前', '{count} total · most recent first'],
      'sessions.empty': ['没有匹配的会话', 'No matching conversations'],
      'sessions.hint': ['点击切换会话 · 列表可滚动', 'Select to switch · list scrolls'],
      'sessions.fewTitle': ['会话还不多，省下的每一笔都记在这里', 'Not many conversations yet — every saving still lands here'],
      'sessions.fewBody': ['新建对话后会自动出现在列表；列表变长时，这个面板会在内部滚动。', 'New conversations show up automatically; once the list grows it scrolls inside this panel.'],
      'sessions.fewTag1': ['长结果压缩', 'Long results'],
      'sessions.fewTag2': ['工具按需加载', 'On-demand tools'],
      'sessions.fewTag3': ['重复结果折叠', 'Duplicate folding'],
      'sessions.step1.title': ['压缩并留底', 'Compact, keep the raw'],
      'sessions.step1.text': ['超长结果只留头尾 + ref，原文留在本机可核验', 'Keep head, tail and a ref; the raw text stays on this machine'],
      'sessions.step2.title': ['重复只发一次', 'Send duplicates once'],
      'sessions.step2.text': ['重复结果变成引用标记，不再重复占上下文', 'Repeated results become a marker and stop taking up context'],
      'sessions.step3.title': ['要细节再召回', 'Recall on demand'],
      'sessions.step3.text': ['模型需要时可调用 token_saver，按 ref 取回原文', 'The model can call token_saver to restore the raw text by ref'],
      'quick.title': ['全局速览', 'At a glance'],
      'quick.sub': ['所有已记录会话', 'Across all recorded conversations'],
      'quick.sessions': ['已记录会话', 'Recorded conversations'],
      'quick.sessionsValue': ['{value} 个', '{value}'],
      'quick.requests': ['累计模型请求', 'Model requests'],
      'quick.requestsValue': ['{value} 次', '{value}'],
      'quick.rate': ['估算节省率', 'Estimated savings rate'],
      'quick.peak': ['单次最高估算节省', 'Peak estimated saving'],
      'quick.updated': ['最近更新', 'Last update'],
      'quick.storage': ['数据保存', 'Storage'],
      'quick.storageValue': ['仅本机', 'This device only'],

      'detail.kicker': ['当前选中会话 · {id}', 'Selected conversation · {id}'],
      'detail.lastUsed': ['最近使用 {time}', 'Last used {time}'],
      'detail.created': ['创建于 {time}', 'Created {time}'],
      'detail.model': ['模型 {model}', 'Model {model}'],
      'detail.hidden': ['当前隐藏 {groups} 个工具组 · {tools} 个工具可见', '{groups} tool groups hidden · {tools} tools exposed'],
      'detail.tools': ['工具 {count} 个', '{count} tools'],
      'detail.savedEyebrow': ['这个会话记录的估算节省', 'Estimated savings recorded in this conversation'],
      'detail.savedPill': ['估算节省 {pct}', '{pct} est. saved'],
      'detail.before': ['处理前估算 {tokens}', 'Est. before {tokens}'],
      'detail.after': ['处理后估算 {tokens}', 'Est. after {tokens}'],
      'detail.requests': ['{count} 次模型请求', '{count} model requests'],
      'detail.avgSaved': ['平均每次估算节省', 'Avg. est. saved / request'],
      'detail.avgBase': ['平均每次原输入', 'Avg. original / request'],
      'detail.avgPct': ['平均估算节省率', 'Avg. estimated rate'],
      'detail.chipModel': ['模型 {model}', 'Model {model}'],
      'detail.chipTop': ['最大省项 {category}', 'Top saver: {category}'],
      'detail.chipNoModel': ['未记录', 'Not recorded'],
      'detail.chipResults': ['压缩长结果 {count} 次', 'Results compacted: {count}'],
      'detail.chipDedupe': ['去重折叠 {count} 条', '{count} duplicates folded'],
      'detail.chipPeak': ['最高单次 {pct}', 'Best request: {pct}'],
      'detail.donutTop': ['会话节省率', 'Savings rate'],
      'detail.donutMain': ['会话节省率', 'Savings rate'],
      'detail.donutSub': ['之前 {base}\n之后 {sent}', 'Before {base}\nAfter {sent}'],
      'detail.ariaDonut': ['会话估算节省率环形图：{pct}，记录累计估算节省 {tokens} Tokens；处理前估算 {base}，处理后估算 {sent}。', 'Estimated savings-rate donut chart: {pct}, with {tokens} Tokens recorded as estimated savings; estimated before {base} and after {sent}.'],

      'breakdown.title': ['估算节省构成', 'Estimated savings breakdown'],
      'breakdown.sub': ['按记录的估算节省字符折算，三类相加得到累计估算值；均值按本会话请求数计算，实际用量以模型 usage 为准。', 'Estimated from recorded saved characters. The three categories sum to the cumulative estimate; averages use this conversation’s request count. Actual usage comes from model usage.'],
      'breakdown.total': ['估算合计 {tokens} Tokens · {chars} 字符', 'Est. total {tokens} Tokens · {chars} chars'],
      'cat.tools.label': ['工具按需展示', 'Tools on demand'],
      'cat.tools.short': ['工具定义', 'Tool defs'],
      'cat.tools.hint': ['不常用工具先不发 schema，用到时自动或按需加载，模型仍可随时调用。', 'Unused tool schemas stay hidden until loaded automatically or on demand. The model can still call any tool at any time.'],
      'cat.results.label': ['长结果压缩', 'Result compaction'],
      'cat.results.short': ['长结果', 'Results'],
      'cat.results.hint': ['超长工具结果只保留头尾 + ref；需要时 token_saver 可召回原文。不含已单列的去重增量。', 'Oversized tool results keep only the start, end, and a ref. token_saver can recall the original text when needed. Excludes the separately listed duplicate-folding gain.'],
      'cat.dedupe.label': ['重复结果折叠', 'Duplicate folding'],
      'cat.dedupe.short': ['重复折叠', 'Duplicates'],
      'cat.dedupe.hint': ['重复出现的工具结果改成短标记，回指首次结果；此处只计相对常规压缩的增量节省，不重复计入。', 'Repeated tool results collapse to a short pointer to the first copy. This card counts only the extra saving over normal compaction, with no double-counting.'],
      'cat.share': ['占估算节省 {pct}', '{pct} of estimate'],
      'cat.chars': ['{chars} 字符', '{chars} chars'],
      'cat.avg': ['均摊 {tokens} Tokens/次', 'Avg. {tokens} Tokens/request'],
      'cat.dedupeCount': ['已折叠 {count} 条重复结果 · 估算省 {tokens} Tokens', '{count} duplicate results folded · est. {tokens} Tokens saved'],

      'latest.title': ['最近一次请求记录', 'Latest request record'],
      'latest.noDetailSub': ['还没有请求明细', 'No request details yet'],
      'latest.empty': ['发一条消息后，这里会显示本次工具按需展示、长结果压缩与重复结果折叠的估算对比。', 'Send a message and this panel will compare tools on demand, result compaction, and duplicate folding for that request.'],
      'latest.sub': ['记录于 {time} · 处理前输入 {chars} 字符', 'Recorded {time} · {chars} chars before processing'],
      'latest.savedChip': ['估算节省 {pct}', '{pct} est. saved'],
      'latest.message': ['本次估算节省合计', 'Total estimated saving'],
      'latest.savedNow': ['本次估算节省', 'Estimated saving'],
      'latest.savedNowNote': ['估算：{base} → {sent} 字符', 'Estimate: {base} → {sent} chars'],
      'latest.resultsLabel': ['长结果压缩', 'Results compacted'],
      'latest.dedupeLabel': ['重复结果折叠', 'Duplicate folding'],
      'latest.dedup': ['本次重复结果折叠 {count} 条 · 估算节省 {tokens} Tokens', 'Duplicates folded this request: {count} · est. {tokens} Tokens saved'],
      'latest.foot': ['隐藏工具 {hidden} 个 · 工具定义估算节省 {tools} 字符 · 消息估算节省 {messages} 字符', '{hidden} tools hidden · Est. tool-definition savings {tools} chars · Message savings {messages} chars'],
      'compare.saved': ['估算节省 {tokens} Tokens', 'Est. {tokens} Tokens saved'],
      'compare.detail': ['估算：{before} 字符 → {after} 字符 · 减少 {pct}', 'Estimate: {before} chars → {after} chars · {pct} reduction'],
      'compare.none': ['本次没有可压缩的内容', 'Nothing to compact in this request'],

      'chart.title': ['估算节省走势', 'Estimated savings trend'],
      'chart.subMulti': ['最近 {count} 次请求 · 柱子越高，单次估算节省越多', 'Last {count} requests · taller bars mean larger estimated savings'],
      'chart.subSingle': ['单次请求数据', 'Single-request data'],
      'chart.peak': ['估算峰值 {pct}', 'Est. peak {pct}'],
      'chart.empty': ['有请求后，这里会画出每次请求的节省率走势。', 'Once requests arrive, this chart shows the savings rate of each request.'],
      'chart.barTitle': ['{time} · 估算节省 {pct} · {tokens} Tokens', '{time} · {pct} est. saved · {tokens} Tokens'],
      'chart.axisCount': ['{count} 次请求', '{count} requests'],
      'chart.aria': ['估算节省走势柱状图：共 {count} 次请求，最低 {min}，最高 {max}，最近一次 {last}。', 'Estimated savings-trend bar chart: {count} requests, low {min}, high {max}, latest {last}.'],

      'table.title': ['请求记录明细', 'Request record details'],
      'table.sub': ['最近 {count} 次请求 · 各环节估算节省折算 Tokens（字符 ÷ 4）', 'Last {count} requests · Each stage’s estimated savings in Tokens (chars ÷ 4)'],
      'table.subEmpty': ['等待请求数据', 'Waiting for request data'],
      'table.total': ['{count} 次累计', '{count} total'],
      'table.empty': ['暂无请求明细。', 'No request details yet.'],
      'table.caption': ['最近 {count} 次请求的估算节省明细', 'Estimated savings breakdown for the latest {count} requests'],
      'col.time': ['时间', 'Time'],
      'col.rate': ['节省率', 'Savings'],
      'col.saved': ['估算节省 Tokens', 'Est. Tokens saved'],
      'col.dedup': ['重复折叠', 'Duplicates'],
      'col.tools': ['工具定义', 'Tools'],
      'col.results': ['长结果', 'Results'],
      'col.flow': ['之前 → 估算后', 'Before → est. after'],
      'table.dedupTitle': ['重复结果折叠 {count} 条 · 估算节省 {tokens} Tokens', '{count} duplicate results folded · est. {tokens} Tokens saved'],

      'global.title': ['全局估算节省构成', 'Estimated savings mix'],
      'global.sub': ['{count} 个会话合计 · 三类估算', 'Across {count} conversations · three categories'],
      'global.centerTop': ['估算累计节省', 'Est. total saved'],
      'global.centerSub': ['Tokens', 'Tokens'],
      'global.aria': ['全局估算节省构成环形图：估算累计节省 {tokens} Tokens；{breakdown}。', 'Estimated savings-mix donut chart: {tokens} Tokens in estimated cumulative savings; {breakdown}.'],
      'global.legendSub': ['{tokens} Tokens · {chars} 字符', '{tokens} Tokens · {chars} chars'],
      'global.footBefore': ['处理前估算 {chars} 字符', 'Est. before {chars} chars'],
      'global.footAfter': ['处理后估算 {chars} 字符', 'Est. after {chars} chars'],
      'global.footSaved': ['估算共省 {chars} 字符', 'Est. saved {chars} chars'],

      'metrics.title': ['关键指标', 'Key metrics'],
      'metrics.sub': ['按已记录请求的平均与峰值', 'Averages and peak across recorded requests'],
      'metrics.avgSavedLabel': ['平均每请求估算节省', 'Avg. est. saved / request'],
      'metrics.avgSavedNote': ['共 {requests} 次模型请求', 'Across {requests} model requests'],
      'metrics.avgSentLabel': ['平均每次处理后估算', 'Avg. est. after / request'],
      'metrics.avgSentNote': ['平均原输入 {chars} 字符 · {tokens} Tokens', 'Avg. input {chars} chars · {tokens} Tokens'],
      'metrics.actionsLabel': ['压缩动作总数', 'Compaction actions'],
      'metrics.actionsNote': ['长结果 {results} · 去重 {dedupe}', 'Results {results} · Duplicates {dedupe}'],
      'metrics.peakLabel': ['单次最高估算节省率', 'Peak estimated savings rate'],
      'metrics.peakNote': ['共记录 {count} 个会话', 'Across {count} recorded conversations'],

      'rank.title': ['会话估算节省排行', 'Top estimated savings'],
      'rank.sub': ['按累计省下 Tokens 排序', 'Ranked by total Tokens saved'],
      'rank.saved': ['估算节省 {pct}', '{pct} est. saved'],
      'rank.requests': ['{count} 次请求', '{count} requests'],

      'fun.title': ['估算节省的文字有多少', 'Estimated savings in perspective'],
      'fun.sub': ['累计估算节省 {chars} 字符 · 趣味换算', '{chars} chars in estimated savings · Just for fun'],
      'fun.pagesLabel': ['A4 文字稿', 'A4 manuscript'],
      'fun.pagesUnit': ['页', 'pages'],
      'fun.pagesNote': ['按每页 1000 字', 'At 1,000 chars per page'],
      'fun.booksLabel': ['20 万字书籍', '200k-char books'],
      'fun.booksUnit': ['本', 'books'],
      'fun.booksNote': ['按每本 20 万字', 'At 200,000 chars per book'],
      'fun.readingLabel': ['连续阅读', 'Reading time'],
      'fun.readingUnit': ['小时', 'hours'],
      'fun.readingNote': ['按 500 字/分钟', 'At 500 chars per minute'],

      'config.title': ['当前运行配置', 'Active configuration'],
      'config.sub': ['压缩阈值与开关 · 来自插件配置', 'Compression thresholds and switches from plugin config'],
      'config.oldThreshold': ['旧轮阈值', 'Older turns'],
      'config.oldNote': ['超过 · 只留头尾', 'Above limit · keep head & tail'],
      'config.recentThreshold': ['上一轮阈值', 'Previous turn'],
      'config.recentNote': ['超过 · 缩短中段', 'Above limit · shorten middle'],
      'config.currentThreshold': ['当前轮阈值', 'Current turn'],
      'config.currentNote': ['超过 · 保守压缩', 'Above limit · conservative trim'],
      'config.jsonThreshold': ['JSON 压缩阈值', 'JSON minify threshold'],
      'config.jsonNote': ['超过 · 压缩 JSON 空白', 'Above limit · minify JSON whitespace'],
      'config.unitChars': ['字', 'chars'],
      'state.on': ['已开启', 'On'],
      'state.off': ['已关闭', 'Off'],
      'flag.hideToolGroups': ['工具按需展示', 'Tools on demand'],
      'flag.compactResults': ['长结果压缩', 'Result compaction'],
      'flag.groupMcpServers': ['按 MCP 服务器折叠', 'Group by MCP server'],
      'flag.dedupeResults': ['重复结果折叠', 'Fold duplicate results'],
      'config.activeGroups': ['当前会话已加载工具组', 'Tool groups loaded in this conversation'],
      'config.noGroups': ['暂无，首次用到时自动加载', 'None yet; loaded automatically on first use'],
      'config.note': ['阈值可在插件配置里覆盖；修改配置后重启 DSH 生效。', 'Override thresholds in the plugin config; restart DSH after changing them.'],

      'notes.title': ['数据说明', 'About the data'],
      'notes.sub': ['口径与刷新', 'Definitions and refresh behavior'],
      'notes.local.title': ['只存在本机', 'Stored on this device'],
      'notes.local.text': ['数据保存在 token-saver-stats.json，最多保留最近 40 个会话、每个会话最近 32 条请求快照；不上传。', 'Data stays in token-saver-stats.json, keeping up to 40 recent conversations with 32 request snapshots each. Nothing is uploaded.'],
      'notes.estimate.title': ['估算口径', 'How estimates work'],
      'notes.estimate.text': ['按 4 字符 ≈ 1 Token 估算（字符 ÷ 4）；节省率 = 记录节省字符 ÷ 处理前字符。这是请求级插件估算，用于说明相对原始输入少发的估算量，不等于模型 usage 或实际账单；真实用量以模型 usage 为准。', 'Estimates use 4 chars ≈ 1 Token (chars ÷ 4); savings rate = recorded saved chars ÷ chars before processing. These request-level plugin estimates describe the estimated reduction from the original input. They are not model usage or billing records; actual usage comes from model usage.'],
      'notes.dedup.title': ['去重口径', 'Duplicate folding'],
      'notes.dedup.text': ['重复结果折叠的节省从长结果类总节省中单列，剩余部分归入「长结果压缩」；两卡相加等于长结果相关总节省，不重复计入。去重卡只计相对常规压缩基线的增量收益；可选字段缺失按 0 处理，不显示去重提示。', 'Savings from duplicate folding are carved out of total result savings; the remainder stays under Result compaction. The two cards sum to total result-related savings without double-counting. The dedupe card counts only the extra gain over normal compaction. Missing optional fields default to 0 and hide dedupe notices.'],
      'notes.auto.title': ['自动更新', 'Auto-refresh'],
      'notes.auto.text': ['页面每 4 秒自动刷新；点右上角「立即刷新」可立刻拉取；新建对话后也会出现在左侧列表。这些数字是插件估算记录，不是实际计费或真实用量凭证。', 'This page refreshes every 4 seconds. Use “Refresh now” at the top right to fetch immediately. New conversations appear automatically. These numbers are plugin estimates, not billing records or proof of actual usage.'],

      loading: ['正在读取本机节省统计…', 'Reading local savings stats…'],
      'legacy.notice': ['旧版 v1.x 记录已归档（当时为模拟口径，不计入当前）。当前仅统计 v2 实际记录。', 'Legacy v1.x records are archived (they used simulated metrics and are excluded from current stats). Current statistics include only actual v2 records.'],
      'detail.hiddenOnly': ['当前隐藏 {groups} 个工具组', 'Hidden tool groups: {groups}'],
      'error.title': ['看板暂时没拿到数据', 'Unable to load dashboard data'],
      'error.unknown': ['未知错误', 'Unknown error'],
      'error.retry': ['重试', 'Retry'],
      'error.retrying': ['重试中…', 'Retrying…'],
      'error.retryAria': ['重新请求统计数据', 'Retry loading stats'],
      'error.banner': ['刷新失败：{message}', 'Refresh failed: {message}'],
      'error.retryAgain': ['再试一次', 'Try again'],
      'error.retryAgainAria': ['再次刷新统计数据', 'Try loading stats again'],
      'err.http404': ['当前 DSH 仍在运行旧版 Token Saver（统计接口 404）。请重启 DSH 加载最新版本后再打开看板。', 'DSH is still running an older Token Saver (stats endpoint returned 404). Restart DSH to load the latest version, then reopen the dashboard.'],
      'err.http': ['统计接口返回 HTTP {status}。', 'The stats endpoint returned HTTP {status}.'],
      'err.timeout': ['请求超时：统计接口在 10 秒内没有响应。', 'Request timed out: the stats endpoint did not respond within 10 seconds.'],
      'err.network': ['无法连接统计服务，请确认 DSH 仍在运行。', 'Could not reach the stats service. Check that DSH is still running.'],
      'err.invalid': ['统计数据格式无效。', 'The stats payload is invalid.'],
      'err.withDetail': ['{message}（{detail}）', '{message} ({detail})'],
      'empty.title': ['还没有会话统计', 'No conversation stats yet'],
      'empty.text': ['看板每 4 秒自动刷新。如果刚重启 DSH 或刚发过消息，点一下「立即刷新」；之后每一条新对话的估算节省记录都会自动出现在左侧列表，包含估算 Tokens、比例和分类明细。', 'The dashboard refreshes every 4 seconds. If you just restarted DSH or sent a message, choose “Refresh now.” Each new conversation’s estimated savings record will then appear in the list with estimated Tokens, rate, and category breakdown.'],
      'empty.action': ['立即刷新', 'Refresh now'],
      'footer.product': ['省 Token 管家 v{version} · 本地估算与统计', 'Token Saver v{version} · Local estimates and stats'],
      'footer.note': ['数据只存在本机 · 每 4 秒自动刷新 · 数值为估算记录，实际用量以模型 usage 为准', 'Data stays on this device · Auto-refreshes every 4s · Estimates only; actual usage comes from model usage'],
      'controls.title': ['压缩档位', 'Compression preset'],
      'controls.light': ['轻度', 'Light'],
      'controls.standard': ['标准', 'Standard'],
      'controls.aggressive': ['激进', 'Aggressive'],
      'controls.lightHint': ['只压超长内容，改动最少', 'Only very long content, fewest changes'],
      'controls.standardHint': ['平衡省量与保真（推荐）', 'Balanced savings and fidelity (recommended)'],
      'controls.aggressiveHint': ['更省，但旧输出保留更少', 'Saves more, keeps less of old output'],
      'controls.pause': ['暂停本会话压缩', 'Pause for this session'],
      'controls.resume': ['恢复本会话压缩', 'Resume for this session'],
      'controls.pausedBadge': ['本会话已暂停：只记录观察，不改上下文、不隐藏工具', 'Paused for this session: observation only, no context rewriting or tool hiding'],
      'controls.saved': ['已保存并立即生效（助手通道同步新的上下文策略）', 'Saved and active immediately (tool lanes pick up the new policy)'],
      'controls.saving': ['保存中…', 'Saving…'],
      'controls.error': ['设置失败：{message}', 'Setting failed: {message}'],
      'controls.aria': ['压缩设置', 'Compression settings'],
      'rules.title': ['自定义规则', 'Custom rules'],
      'rules.sub': ['永不压缩某个工具/文本；或强制压缩指定内容。规则保存在本机，重启后仍生效。', 'Never compress a tool/text, or always compact matching content. Rules stay on this device across restarts.'],
      'rules.mode.never': ['永不压缩', 'Never'],
      'rules.mode.always': ['强制压缩', 'Always'],
      'rules.target.tool': ['工具名', 'Tool'],
      'rules.target.text': ['包含文本', 'Text'],
      'rules.target.regex': ['正则表达式', 'Regex'],
      'rules.placeholder': ['输入工具名 / 文本片段 / 正则…', 'Tool name, text fragment, or regex…'],
      'rules.add': ['添加规则', 'Add rule'],
      'rules.remove': ['删除', 'Remove'],
      'rules.empty': ['还没有规则。比如：工具名 web_search 永不压缩，或包含「密码」的文本永不压缩。', 'No rules yet. Example: never compress the web_search tool, or any text containing “password.”'],
      'rules.need': ['先填写要匹配的内容。', 'Enter something to match first.'],
      'rules.limit': ['最多保存 50 条规则。', 'Up to 50 rules can be saved.'],
      'rules.badRegex': ['正则表达式无效：{message}', 'Invalid regular expression: {message}'],
      'rules.saved': ['规则已保存', 'Rules saved'],
      'pin.title': ['永不折叠的工具', 'Tools that are never hidden'],
      'pin.sub': ['这些工具不受「按需展示」影响，始终留在模型可用列表里。支持 * 通配符，比如 qq_*、mcp__github__*。', 'These tools stay available to the model even when on-demand display is on. * wildcards are supported, e.g. qq_* or mcp__github__*.'],
      'pin.builtin': ['QQ / snowluma MCP 已内置保护，不用手动填写。', 'QQ / snowluma MCP tools are protected out of the box; no entry needed.'],
      'pin.placeholder': ['工具名或通配符，如 qq_* / mcp__github__*', 'Tool name or wildcard, e.g. qq_* / mcp__github__*'],
      'pin.add': ['添加', 'Pin'],
      'pin.remove': ['移除', 'Remove'],
      'pin.empty': ['除了内置的 QQ 工具，还没有额外锁定其他工具。', 'Beyond built-in QQ tools, no extra tools are pinned yet.'],
      'pin.need': ['先填工具名或通配符。', 'Enter a tool name or wildcard first.'],
      'pin.limit': ['最多锁定 30 个工具/通配符。', 'Up to 30 tools or patterns can be pinned.'],
      'pin.saved': ['永不折叠名单已保存并生效', 'Protected-tools list saved and active'],
      'pin.bad': ['工具名只能写字母、数字、下划线、短横线，和 * 通配符。', 'Use letters, digits, underscore, hyphen, and * wildcards only.'],
      'requests.prev': ['上一页', 'Previous'],
      'requests.next': ['下一页', 'Next'],
      'requests.page': ['第 {page} / {pages} 页', 'Page {page} of {pages}'],
      'requests.range': ['显示第 {from}–{to} 条，共 {total} 条', 'Showing {from}–{to} of {total}'],
      'requests.latestOnly': ['最近 8 次请求', 'Latest 8 requests'],
      'bill.title': ['每日节省账单', 'Daily savings ledger'],
      'bill.sub': ['最近 7 天每天真实记录的估算节省字符与请求数，今天的数据会随使用继续增加。', 'Estimated saved characters and request count recorded for each of the last 7 days. Today keeps growing as you work.'],
      'bill.today': ['今天', 'Today'],
      'bill.week': ['最近 7 天', 'Last 7 days'],
      'bill.price': ['输入 Token 单价（元 / 百万）', 'Input price (CNY / million tokens)'],
      'bill.saved': ['估算省下', 'Estimated saved'],
      'bill.empty': ['还没有每日记录，发一条消息后就会出现。', 'No daily records yet. Send a message and today’s row appears.'],
      'bill.note': ['只是按输入单价做的参考估算，真实费用以模型账单为准。', 'Reference estimate from input price only; actual billing comes from your model provider.'],
      'recall.title': ['省下的内容都去哪了', 'What happened to saved content'],
      'recall.sub': ['原文没有删除：模型需要时通过 search / recall 取回，这里记录真实召回统计。', 'Original text is not deleted: the model can search or recall it on demand. These are the real recall counters.'],
      'recall.calls': ['召回次数', 'Recalls'],
      'recall.chars': ['取回字符', 'Chars recalled'],
      'recall.searches': ['关键词搜索', 'Searches'],
      'recall.empty': ['还没有召回记录。说明模型目前不需要回看旧内容，省下的就是净省的。', 'No recalls yet. The model has not needed to look back, so the savings are net savings.'],
      'recall.top': ['最常被召回的工具', 'Most recalled tools'],
      'recall.unknown': ['未知工具', 'Unknown tool'],
      'waste.title': ['最占输入的来源', 'Largest input sources'],
      'waste.sub': ['按工具汇总被压缩过的原始文本大小（估算节省的字符）。', 'Original text size compacted per tool (estimated saved characters).'],
      'waste.empty': ['还没有压缩记录。', 'Nothing compacted yet.'],
      'waste.items': ['{count} 次 · 省 {saved}', '{count}× · saved {saved}'],
      'insights.title': ['检索与明细', 'Search & detail'],
      'insights.sub': ['请求记录支持翻页；会话列表支持搜索；下方还有每日账单、自定义规则与工具来源。', 'Request history is paginated, conversations are searchable, and below you will find the daily ledger, custom rules, and top input sources.'],
      'fallback.sessionTitle': ['会话 {id}', 'Session {id}'],
      'fallback.untitled': ['未命名', 'Untitled'],
      'fallback.modelPending': ['等待下次请求记录', 'Waiting for the next request'],
      'fallback.noneYet': ['暂无', 'None yet'],
      'controls.auto': ['自动', 'Auto'],
      'controls.autoHint': ['按上下文大小自动选档（推荐）', 'Auto-picks a preset from context size (recommended)'],
      'controls.autoNow': ['当前自动选档 → {preset}（{reason}）', 'Auto now → {preset} ({reason})'],
      'auto.reason.small': ['短上下文', 'short context'],
      'auto.reason.medium': ['上下文中等', 'medium context'],
      'auto.reason.large': ['上下文很大', 'large context'],
      'auto.reason.precise': ['检测到精确任务', 'precise task detected'],
      'auto.badge': ['自动选档 · 当前 {preset}', 'Auto · now {preset}'],
      'usage.title': ['真实用量校准', 'Real usage calibration'],
      'usage.sub': ['读取模型返回的 usage，看看“4 字符 ≈ 1 Token”的估算偏了多少。', 'Reads model-returned usage to check the 4 chars ≈ 1 token estimate.'],
      'usage.calibration': ['校准系数（实际输入 ÷ 估算输入）', 'Calibration (actual ÷ estimated input)'],
      'usage.session': ['当前会话', 'THIS SESSION'],
      'usage.all': ['全部会话', 'ALL SESSIONS'],
      'usage.calibrationNote': ['实际输入约为估算的 {ratio} 倍，真实用量比估算{dir}。', 'Actual input is about {ratio}× the estimate; real usage is {dir} than estimated.'],
      'usage.dirHigh': ['偏高', 'higher'],
      'usage.dirLow': ['偏低', 'lower'],
      'usage.dirEven': ['基本一致', 'about even'],
      'usage.emptyNote': ['这个会话还没收到模型返回的 usage。发一条消息后，这里会显示真实输入、输出与缓存命中。', 'No model usage returned for this session yet. Send a message to populate real input, output and cache-hit figures.'],
      'usage.input': ['实际输入', 'Actual input'],
      'usage.output': ['实际输出', 'Actual output'],
      'usage.cache': ['缓存命中', 'Cache hit'],
      'usage.samples': ['有 usage 的请求', 'Requests with usage'],
      'usage.foot': ['有 usage 的请求：估算发 {sent} Tokens → 实际输入 {actual} Tokens（按 4 字符 ≈ 1 Token）。', 'Requests with usage: estimated {sent} Tokens sent → actual input {actual} Tokens (at 4 chars ≈ 1 token).'],
      'usage.waiting': ['等待真实数据', 'Awaiting data'],
      'timeline.title': ['会话时间线', 'Session timeline'],
      'timeline.sub': ['把请求、自动选档、预算拦截、召回与设置连成一线：一眼看出何时省得最狠。', 'Requests, auto-preset, budget stops, recalls and settings in one line: see where savings peaked at a glance.'],
      'timeline.empty': ['还没有时间线记录。发一条消息或调整一次设置后就会出现。', 'No timeline entries yet. Send a message or change a setting and they will appear here.'],
      'timeline.saved': ['省 {pct}', 'Saved {pct}'],
      'timeline.real': ['真实输入 {tokens}', 'Real input {tokens}'],
      'timeline.est': ['估省 {chars} 字符', 'Est. {chars} chars saved'],
      'timeline.peak': ['本会话最狠', 'Session peak'],
      'timeline.nodes': ['最近 {count} 条', 'Last {count}'],
      'timeline.event.auto': ['自动选档 → {preset}', 'Auto preset → {preset}'],
      'timeline.event.budget': ['预算封顶', 'Budget cap'],
      'timeline.event.preset': ['切换档位', 'Preset changed'],
      'timeline.event.pause': ['暂停 / 恢复', 'Pause / resume'],
      'timeline.event.rules': ['更新规则', 'Rules updated'],
      'timeline.event.tools': ['工具组调整', 'Tool groups changed'],
      'timeline.event.recall': ['召回原文', 'Recall original'],
      'timeline.event.search': ['搜索压缩内容', 'Search compacted'],
      'tuning.title': ['自动档 · 预算封顶', 'Auto · shrink cap'],
      'tuning.sub': ['控制自动压缩最多能动上下文的多少，以及保留最近几个用户轮不碰。', 'Caps how much compaction may shrink context and protects the most recent user turns.'],
      'tuning.budget': ['最多压缩（%）', 'Max shrink (%)'],
      'tuning.reserve': ['保留最近用户轮', 'Keep recent user turns'],
      'tuning.save': ['保存预算', 'Save budget'],
      'tuning.saved': ['预算已保存', 'Budget saved'],
      'config.autoNote': ['自动档 {preset} · {reason}', 'Auto preset {preset} · {reason}'],
      'config.autoPending': ['发送消息后按上下文自动选档', 'Auto-picks on the next request'],
    };

    const LANGS = ['zh', 'en'];
    const MESSAGES = { zh: {}, en: {} };
    for (const key of Object.keys(STRINGS)) {
      MESSAGES.zh[key] = STRINGS[key][0];
      MESSAGES.en[key] = STRINGS[key][1];
    }

    // Metadata only — every human-readable label comes from the dictionary.
    const CATEGORY_META = [
      { key: 'tools', color: COLORS.tools, icon: 'layers' },
      { key: 'results', color: COLORS.results, icon: 'inbox' },
      { key: 'dedupe', color: COLORS.dedupe, icon: 'copy' },
    ];

    function emptyOverall() {
      return {
        requests: 0, baseChars: 0, sentChars: 0, savedChars: 0,
        baseTokens: 0, sentTokens: 0, savedTokens: 0, savedPercent: 0,
        compactedResults: 0, dedupedResults: 0, dedupCharsSaved: 0,
        categories: {
          tools: { chars: 0, tokens: 0 },
          results: { chars: 0, tokens: 0 },
          dedupe: { chars: 0, tokens: 0 },
        },
      };
    }

    // ---------- payload normalization (v2 frozen shape + v1.3 compatibility) ----------
    function hasFinite(value) {
      if (value === null || value === undefined || value === '' || typeof value === 'boolean') return false;
      return Number.isFinite(Number(value));
    }

    function pickNumber(...values) {
      for (const value of values) {
        if (hasFinite(value)) return asNumber(value);
      }
      return 0;
    }

    function pickTimestamp(...values) {
      for (const value of values) {
        const direct = asNumber(value);
        if (direct > 0) return direct;
        if (typeof value === 'string' && value.trim()) {
          const parsed = Date.parse(value);
          if (Number.isFinite(parsed) && parsed > 0) return parsed;
        }
      }
      return undefined;
    }

    function normalizeTotals(rawInput) {
      const raw = rawInput && typeof rawInput === 'object' ? rawInput : {};
      const rawCats = raw.categories && typeof raw.categories === 'object' ? raw.categories : {};
      const baseChars = asNumber(raw.baseChars);
      const sentChars = asNumber(raw.sentChars);
      const rawSavedChars = hasFinite(raw.savedChars)
        ? asNumber(raw.savedChars)
        : (hasFinite(raw.baseChars) && hasFinite(raw.sentChars) ? Math.max(0, baseChars - sentChars) : 0);
      const toolsChars = pickNumber(raw.toolsCharsSaved, rawCats.tools && rawCats.tools.chars);
      // v2 really records only tools + result savings. Duplicate folding is a
      // slice of the result total, not an extra category.
      const resultChars = pickNumber(
        raw.resultsCharsSaved, raw.resultCharsSaved, rawCats.results && rawCats.results.chars,
        Math.max(0, rawSavedChars - toolsChars),
      );
      const split = splitResultSavings(resultChars, raw.dedupCharsSaved);
      const tools = { chars: toolsChars, tokens: Math.round(toolsChars / 4) };
      const results = { chars: split.compactChars, tokens: Math.round(split.compactChars / 4) };
      const dedupe = { chars: split.dedupeChars, tokens: Math.round(split.dedupeChars / 4) };
      // The three displayed buckets conserve recorded saved characters exactly.
      const savedChars = tools.chars + results.chars + dedupe.chars;
      const savedPercent = hasFinite(raw.savedPercent)
        ? asNumber(raw.savedPercent)
        : (baseChars > 0 ? Math.round(savedChars / baseChars * 1000) / 10 : 0);
      return {
        ...raw,
        requests: asNumber(raw.requests),
        compactedResults: pickNumber(raw.compactedResults, raw.compacted),
        dedupedResults: Math.round(asNumber(raw.dedupedResults)),
        dedupCharsSaved: dedupe.chars,
        baseChars,
        sentChars,
        savedChars,
        baseTokens: pickNumber(raw.baseTokens, Math.round(baseChars / 4)),
        sentTokens: pickNumber(raw.sentTokens, Math.round(sentChars / 4)),
        savedTokens: pickNumber(raw.savedTokens, Math.round(savedChars / 4)),
        savedPercent,
        categories: { tools, results, dedupe },
      };
    }

    function normalizeRequest(rawInput) {
      const raw = rawInput && typeof rawInput === 'object' ? rawInput : null;
      if (!raw) return {};
      const baseChars = asNumber(raw.baseChars);
      const savedChars = hasFinite(raw.savedChars)
        ? asNumber(raw.savedChars)
        : (hasFinite(raw.baseChars) && hasFinite(raw.sentChars) ? Math.max(0, baseChars - asNumber(raw.sentChars)) : 0);
      const sentChars = hasFinite(raw.sentChars)
        ? asNumber(raw.sentChars)
        : (hasFinite(raw.savedChars) && hasFinite(raw.baseChars) ? Math.max(0, baseChars - savedChars) : 0);
      const toolsBeforeChars = asNumber(raw.toolsBeforeChars);
      const toolsAfterChars = asNumber(raw.toolsAfterChars);
      const toolsCharsSaved = pickNumber(
        raw.toolsCharsSaved,
        toolsBeforeChars >= toolsAfterChars ? toolsBeforeChars - toolsAfterChars : 0,
      );
      const rawCats = raw.categories && typeof raw.categories === 'object' ? raw.categories : {};
      const toolsFinal = pickNumber(raw.toolsCharsSaved, rawCats.tools && rawCats.tools.chars, toolsCharsSaved);
      const resultTotalChars = pickNumber(
        raw.resultsCharsSaved, raw.resultCharsSaved, rawCats.results && rawCats.results.chars,
        Math.max(0, savedChars - toolsFinal),
      );
      const split = splitResultSavings(resultTotalChars, raw.dedupCharsSaved);
      const savedPercent = hasFinite(raw.savedPercent)
        ? asNumber(raw.savedPercent)
        : (baseChars > 0 ? Math.round(savedChars / baseChars * 1000) / 10 : 0);
      const category = (chars) => ({ chars, tokens: Math.round(chars / 4) });
      const rawCatsOut = {
        tools: category(toolsFinal),
        results: category(split.compactChars),
        dedupe: category(split.dedupeChars),
      };
      return {
        ...raw,
        at: pickTimestamp(raw.at, raw.generatedAt),
        baseChars, sentChars, savedChars, savedPercent,
        estTokensSaved: pickNumber(raw.estTokensSaved, raw.savedTokens, Math.round(savedChars / 4)),
        toolsBeforeChars, toolsAfterChars, toolsCharsSaved: toolsFinal,
        resultsCharsSaved: resultTotalChars,
        compactedResults: pickNumber(raw.compactedResults, raw.compacted),
        dedupedResults: Math.round(asNumber(raw.dedupedResults)),
        dedupCharsSaved: split.dedupeChars,
        hiddenTools: asNumber(raw.hiddenTools),
        categories: rawCatsOut,
      };
    }

    function normalizeSession(rawInput) {
      const raw = rawInput && typeof rawInput === 'object' ? rawInput : {};
      const totalsSource = raw.totals && typeof raw.totals === 'object' ? { ...raw.totals, ...raw } : raw;
      const normalized = normalizeTotals(totalsSource);
      const rawHistory = Array.isArray(raw.history) ? raw.history.filter((item) => item && typeof item === 'object') : [];
      const history = rawHistory.map(normalizeRequest);
      const candidate = raw.latest && typeof raw.latest === 'object' && Object.keys(raw.latest).length
        ? raw.latest
        : raw.lastRequest;
      const latest = candidate && typeof candidate === 'object' ? normalizeRequest(candidate) : {};
      const rawLastUsed = pickTimestamp(raw.lastUsedAt, raw.updatedAt, raw.lastRequest && raw.lastRequest.at);
      const rawUpdated = pickTimestamp(raw.updatedAt, raw.lastUsedAt);
      const updatedAt = rawUpdated === undefined ? undefined : rawUpdated;
      const lastUsedAt = rawLastUsed === undefined ? undefined : rawLastUsed;
      const createdAt = pickTimestamp(raw.createdAt);
      const activeGroups = Array.isArray(raw.activeGroups)
        ? raw.activeGroups.filter((item) => typeof item === 'string' && item.trim())
        : (Array.isArray(raw.loadedGroups) ? raw.loadedGroups.filter((item) => typeof item === 'string' && item.trim()) : []);
      const result = {
        ...raw, ...normalized,
        model: raw.model,
        activeGroups,
        loadedGroups: Array.isArray(raw.loadedGroups) ? raw.loadedGroups : activeGroups,
        history, latest,
      };
      if (lastUsedAt !== undefined) result.lastUsedAt = lastUsedAt; else delete result.lastUsedAt;
      if (updatedAt !== undefined) result.updatedAt = updatedAt; else delete result.updatedAt;
      if (createdAt !== undefined) result.createdAt = createdAt; else delete result.createdAt;
      // Keep a host-provided object alias only when it really is a request record.
      if (raw.lastRequest && typeof raw.lastRequest === 'object' && Object.keys(raw.lastRequest).length) {
        result.lastRequest = latest;
      } else {
        delete result.lastRequest;
      }
      if (raw.totalTools !== undefined) {
        if (hasFinite(raw.totalTools) && Number(raw.totalTools) >= 0) result.totalTools = Math.floor(Number(raw.totalTools));
        else delete result.totalTools;
      }
      if (raw.hiddenGroupCount !== undefined) {
        if (hasFinite(raw.hiddenGroupCount) && Number(raw.hiddenGroupCount) >= 0) result.hiddenGroupCount = Math.floor(Number(raw.hiddenGroupCount));
        else delete result.hiddenGroupCount;
      }
      return result;
    }

    function normalizePayload(rawInput) {
      const raw = rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput) ? rawInput : {};
      const overallRaw = raw.overall && typeof raw.overall === 'object'
        ? raw.overall
        : (raw.totals && typeof raw.totals === 'object' ? raw.totals : {});
      const overall = normalizeTotals(overallRaw);
      const sessions = Array.isArray(raw.sessions)
        ? raw.sessions.filter((item) => item && typeof item === 'object').map(normalizeSession)
        : [];
      const config = raw.config && typeof raw.config === 'object' && !Array.isArray(raw.config) ? raw.config : {};
      const legacy = raw.legacy && typeof raw.legacy === 'object' && !Array.isArray(raw.legacy) ? raw.legacy : null;
      const generatedAt = pickTimestamp(raw.generatedAt);
      return {
        ...raw, schemaVersion: hasFinite(raw.schemaVersion) ? Number(raw.schemaVersion) : 2,
        generatedAt: generatedAt === undefined ? undefined : generatedAt,
        overall, sessions, config, legacy,
      };
    }

    const ICON_DEFS = {
      coins: [
        ['ellipse', { cx: 12, cy: 6, rx: 7, ry: 3 }],
        ['path', { d: 'M5 6v6c0 1.66 3.13 3 7 3s7-1.34 7-3V6' }],
        ['path', { d: 'M5 12v6c0 1.66 3.13 3 7 3s7-1.34 7-3v-6' }],
      ],
      gauge: [
        ['path', { d: 'M4 18a8 8 0 1 1 16 0' }],
        ['path', { d: 'm12 14 4-5' }],
        ['circle', { cx: 12, cy: 14, r: 1.2 }],
      ],
      layers: [
        ['path', { d: 'M12 3 3 8l9 5 9-5-9-5Z' }],
        ['path', { d: 'm3 12 9 5 9-5' }],
        ['path', { d: 'm3 16 9 5 9-5' }],
      ],
      inbox: [
        ['path', { d: 'M12 3v12' }],
        ['path', { d: 'm7 10 5 5 5-5' }],
        ['path', { d: 'M4 20h16' }],
      ],
      list: [
        ['path', { d: 'M8 6h12' }], ['path', { d: 'M8 12h12' }], ['path', { d: 'M8 18h12' }],
        ['path', { d: 'M4 6h.01' }], ['path', { d: 'M4 12h.01' }], ['path', { d: 'M4 18h.01' }],
      ],
      bolt: [['path', { d: 'M13 2 4 14h7l-1 8 9-12h-7l1-8Z' }]],
      refresh: [
        ['path', { d: 'M20 11a8 8 0 0 0-14.2-4.8L4 8' }],
        ['path', { d: 'M4 4v4h4' }],
        ['path', { d: 'M4 13a8 8 0 0 0 14.2 4.8L20 16' }],
        ['path', { d: 'M20 20v-4h-4' }],
      ],
      search: [
        ['circle', { cx: 11, cy: 11, r: 7 }],
        ['path', { d: 'm20 21-4-4' }],
      ],
      download: [
        ['path', { d: 'M12 3v12' }],
        ['path', { d: 'm7 10 5 5 5-5' }],
        ['path', { d: 'M4 20h16' }],
      ],
      globe: [
        ['circle', { cx: 12, cy: 12, r: 9 }],
        ['path', { d: 'M3 12h18' }],
        ['path', { d: 'M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18' }],
      ],
      file: [
        ['path', { d: 'M6 3h8l4 4v14H6z' }],
        ['path', { d: 'M14 3v5h4' }],
        ['path', { d: 'M9 13h6' }],
        ['path', { d: 'M9 17h4' }],
      ],
      book: [
        ['path', { d: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5Z' }],
        ['path', { d: 'M4 19a2 2 0 0 1 2-2h13' }],
      ],
      clock: [
        ['circle', { cx: 12, cy: 12, r: 9 }],
        ['path', { d: 'M12 7v5l3 2' }],
      ],
      arrow: [
        ['path', { d: 'M5 12h14' }],
        ['path', { d: 'm13 6 6 6-6 6' }],
      ],
      spark: [
        ['path', { d: 'm12 3 1.7 4.6L18 9l-4.3 1.4L12 15l-1.7-4.6L6 9l4.3-1.4L12 3Z' }],
        ['path', { d: 'm19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z' }],
      ],
      shield: [
        ['path', { d: 'M12 3 4 6v6c0 5 3.4 8 8 9 4.6-1 8-4 8-9V6l-8-3Z' }],
        ['path', { d: 'm9 12 2 2 4-4' }],
      ],
      pulse: [['path', { d: 'M3 12h4l2-6 4 12 2-6h6' }]],
      chart: [
        ['path', { d: 'M4 20V10' }], ['path', { d: 'M10 20V4' }],
        ['path', { d: 'M16 20v-7' }], ['path', { d: 'M22 20H2' }],
      ],
      braces: [
        ['path', { d: 'M8 4H6v6l-2 2 2 2v6h2' }],
        ['path', { d: 'M16 4h2v6l2 2-2 2v6h-2' }],
      ],
      copy: [
        ['rect', { x: 8, y: 8, width: 11, height: 11, rx: 2 }],
        ['path', { d: 'M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2' }],
      ],
    };

    function Icon({ name, size = 18 }) {
      const defs = ICON_DEFS[name] || ICON_DEFS.coins;
      return h(
        'svg',
        {
          width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
          strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
          'aria-hidden': 'true', focusable: 'false', className: 'dts-icon',
        },
        defs.map(([tag, attrs], index) => h(tag, { key: index, ...attrs })),
      );
    }

    // ---------- language + i18n ----------
    function detectLanguage() {
      if (typeof navigator === 'undefined' || !navigator) return 'zh';
      const language = typeof navigator.language === 'string' ? navigator.language.trim() : '';
      if (!language) return 'zh';
      return language.toLowerCase().startsWith('zh') ? 'zh' : 'en';
    }

    function readStoredLanguage() {
      try {
        if (typeof localStorage !== 'undefined' && localStorage) {
          const saved = localStorage.getItem(LANG_STORAGE_KEY);
          if (saved === 'zh' || saved === 'en') return saved;
        }
      } catch (err) { /* storage can be denied or unavailable */ }
      return detectLanguage();
    }

    function storeLanguage(lang) {
      try {
        if (typeof localStorage !== 'undefined' && localStorage) {
          localStorage.setItem(LANG_STORAGE_KEY, lang === 'en' ? 'en' : 'zh');
        }
      } catch (err) { /* non-persistent fallback: language still switches in memory */ }
    }

    function translate(lang, key, vars) {
      const dict = MESSAGES[lang] || MESSAGES.zh;
      const fallback = MESSAGES.zh[key] !== undefined ? MESSAGES.zh[key] : key;
      const template = dict[key] !== undefined ? dict[key] : fallback;
      if (!vars) return String(template);
      return String(template).replace(/\{(\w+)\}/g, (match, name) => (
        vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : ''
      ));
    }

    function localeOf(lang) {
      return lang === 'en' ? 'en-US' : 'zh-CN';
    }

    // ---------- formatting helpers ----------
    function asNumber(value) {
      if (value === null || value === undefined || value === '' || typeof value === 'boolean') return 0;
      const n = Number(value);
      return Number.isFinite(n) && n > 0 ? n : 0;
    }

    // The host's result total includes duplicate-folding markers. Split that
    // total into normal result compaction and the reported dedupe slice while
    // clamping dirty optional values so the displayed three buckets conserve.
    function splitResultSavings(resultsCharsSaved, dedupCharsSaved) {
      const totalChars = Math.round(asNumber(resultsCharsSaved));
      const dedupeChars = Math.min(totalChars, Math.round(asNumber(dedupCharsSaved)));
      const compactChars = Math.max(0, totalChars - dedupeChars);
      return {
        totalChars, dedupeChars, compactChars,
        dedupeTokens: Math.round(dedupeChars / 4),
        compactTokens: Math.round(compactChars / 4),
      };
    }

    function fmt(value, lang = 'zh') {
      const n = Math.round(asNumber(value));
      try {
        return n.toLocaleString(localeOf(lang));
      } catch (err) {
        return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      }
    }

    function fmtPct(value, digits = 1) {
      return `${asNumber(value).toFixed(digits)}%`;
    }

    function trimZeros(text) {
      return String(text).replace(/\.?0+$/, '');
    }

    function compact(value, lang = 'zh') {
      const n = asNumber(value);
      if (lang === 'en') {
        if (n >= 999500000) return `${trimZeros((n / 1000000000).toFixed(1))}B`;
        if (n >= 999500) return `${trimZeros((n / 1000000).toFixed(1))}M`;
        if (n >= 999.5) return `${trimZeros((n / 1000).toFixed(1))}K`;
        return fmt(n, lang);
      }
      if (n >= 100000000) return `${trimZeros((n / 100000000).toFixed(2))}亿`;
      if (n >= 10000) return `${trimZeros((n / 10000).toFixed(1))}万`;
      return fmt(n, lang);
    }

    function pad2(n) {
      return String(n).padStart(2, '0');
    }

    const EN_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    function asDate(ts) {
      if (ts === null || ts === undefined || ts === '' || typeof ts === 'boolean') return null;
      const n = Number(ts);
      if (!Number.isFinite(n) || n <= 0) return null;
      const d = new Date(n);
      return Number.isFinite(d.getTime()) ? d : null;
    }

    function fmtDateTime(ts, lang = 'zh') {
      const d = asDate(ts);
      if (!d) return '—';
      if (lang === 'en') return `${EN_MONTHS[d.getMonth()]} ${d.getDate()}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
      return `${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
    }

    function fmtClock(ts) {
      const d = asDate(ts);
      if (!d) return '—';
      return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
    }

    function fmtFullDateTime(ts, lang = 'zh') {
      const d = asDate(ts);
      if (!d) return '—';
      const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
      if (lang === 'en') return `${EN_MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}, ${time}`;
      return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${time}`;
    }

    function relativeTime(ts, lang = 'zh', now) {
      const d = asDate(ts);
      if (!d) return '—';
      const current = Number.isFinite(Number(now)) ? Number(now) : Date.now();
      const diff = Math.max(0, current - d.getTime());
      if (diff < 60000) return lang === 'en' ? 'just now' : '刚刚';
      if (diff < 3600000) {
        const mins = Math.floor(diff / 60000);
        return lang === 'en' ? `${mins}m ago` : `${mins} 分钟前`;
      }
      if (diff < 86400000) {
        const hours = Math.floor(diff / 3600000);
        return lang === 'en' ? `${hours}h ago` : `${hours} 小时前`;
      }
      if (diff < 7 * 86400000) {
        const days = Math.floor(diff / 86400000);
        return lang === 'en' ? `${days}d ago` : `${days} 天前`;
      }
      if (lang === 'en') {
        const sameYear = new Date(current).getFullYear() === d.getFullYear();
        return `${EN_MONTHS[d.getMonth()]} ${d.getDate()}${sameYear ? '' : `, ${d.getFullYear()}`}`;
      }
      return fmtDateTime(ts, 'zh');
    }

    function barColor(pct) {
      const p = asNumber(pct);
      if (p >= 45) return COLORS.results;
      if (p >= 30) return COLORS.tools;
      if (p >= 15) return COLORS.dedupe;
      return COLORS.amber;
    }

    function shortId(id) {
      const s = String(id || '');
      return (s.startsWith('session-') ? s.slice(8) : s).slice(0, 8);
    }

    function cleanTitle(session, lang = 'zh') {
      const raw = String((session && session.title) || '').trim();
      const generated = !raw
        || raw.startsWith('[')
        || /(?:image-history format|dvr image|stable-v2)/i.test(raw)
        || !!(session && session.titleNeedsRefresh)
        || /^会话\s+[\w-]{1,12}$/.test(raw);
      if (generated) {
        const id = shortId(session && session.id);
        return id
          ? translate(lang, 'fallback.sessionTitle', { id })
          : translate(lang, 'fallback.untitled');
      }
      return raw;
    }

    function modelLabel(session, lang = 'zh') {
      const m = session && session.model;
      if (!m) return translate(lang, 'fallback.modelPending');
      if (typeof m === 'string') return m.trim() || translate(lang, 'fallback.modelPending');
      const parts = [m.provider, m.model || m.name || m.id].filter(Boolean);
      return parts.length ? parts.join(' / ') : translate(lang, 'fallback.modelPending');
    }

    function latestOf(session) {
      for (const candidate of [session && session.latest, session && session.lastRequest]) {
        if (candidate && typeof candidate === 'object' && Object.keys(candidate).length) {
          if (candidate.at || candidate.baseChars || candidate.toolsBeforeChars || candidate.messageCharsBefore || candidate.estTokensSaved || candidate.savedChars || candidate.dedupedResults) {
            return candidate;
          }
        }
      }
      const history = Array.isArray(session && session.history)
        ? session.history.filter((item) => item && typeof item === 'object')
        : [];
      return history.length ? history[history.length - 1] : null;
    }

    function peakPercentOf(sessions) {
      let peak = 0;
      for (const session of Array.isArray(sessions) ? sessions : []) {
        const latest = latestOf(session);
        const latestPct = asNumber(latest && latest.savedPercent);
        if (latestPct > peak) peak = latestPct;
        for (const item of Array.isArray(session && session.history) ? session.history : []) {
          const value = asNumber(item && item.savedPercent);
          if (value > peak) peak = value;
        }
      }
      return peak;
    }

    function dedupOf(record) {
      const count = Math.round(asNumber(record && record.dedupedResults));
      const chars = Math.round(asNumber(record && record.dedupCharsSaved));
      return { count, chars, tokens: Math.round(chars / 4), active: count > 0 || chars > 0 };
    }

    function dedupeCountText(record, lang = 'zh') {
      const d = dedupOf(record);
      if (!d.active) return '';
      return translate(lang, 'cat.dedupeCount', { count: fmt(d.count, lang), tokens: fmt(d.tokens, lang) });
    }

    function configFlags(config) {
      const cfg = config || {};
      return [
        { id: 'flag.hideToolGroups', on: cfg.hideToolGroups !== false },
        { id: 'flag.compactResults', on: cfg.compactResults !== false },
        // Newer hosts send these booleans. Stay interoperable with older payloads.
        { id: 'flag.groupMcpServers', on: cfg.groupMcpServers === true },
        { id: 'flag.dedupeResults', on: cfg.dedupeResults === true },
      ];
    }

    function buildExportFilename(date = new Date()) {
      const d = date instanceof Date && Number.isFinite(date.getTime()) ? date : new Date();
      return `token-saver-stats-${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}.json`;
    }

    function canExportJson() {
      return typeof document !== 'undefined'
        && typeof Blob !== 'undefined'
        && typeof URL !== 'undefined'
        && typeof URL.createObjectURL === 'function';
    }

    function exportJsonFile(data) {
      if (!canExportJson()) return false;
      try {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
        const href = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = href;
        anchor.download = buildExportFilename();
        anchor.style.display = 'none';
        (document.body || document.documentElement).appendChild(anchor);
        anchor.click();
        if (anchor.parentNode) anchor.parentNode.removeChild(anchor);
        setTimeout(() => { try { URL.revokeObjectURL(href); } catch (err) { /* already revoked */ } }, 0);
        return true;
      } catch (err) {
        return false;
      }
    }

    function formatError(error, lang = 'zh') {
      if (!error) return translate(lang, 'error.unknown');
      const message = translate(lang, error.key || 'error.unknown', error.vars || {});
      if (error.detail) return translate(lang, 'err.withDetail', { message, detail: error.detail });
      return message;
    }

    async function requestStats(signal) {
      let response;
      try {
        response = await fetch(API_URL, { credentials: 'same-origin', cache: 'no-store', signal });
      } catch (err) {
        const wrapped = new Error('stats request failed');
        wrapped.code = err && (err.name === 'AbortError' || err.code === 'ABORT_ERR') ? 'abort' : 'network';
        wrapped.original = err;
        throw wrapped;
      }
      if (!response || !response.ok) {
        const wrapped = new Error('stats HTTP error');
        wrapped.code = response && response.status === 404 ? 'http404' : 'http';
        wrapped.status = response ? response.status : 0;
        throw wrapped;
      }
      let json;
      try {
        json = await response.json();
      } catch (err) {
        if (err && (err.name === 'AbortError' || err.code === 'ABORT_ERR')) {
          const wrapped = new Error('stats aborted');
          wrapped.code = 'abort';
          throw wrapped;
        }
        const wrapped = new Error('invalid stats JSON');
        wrapped.code = 'invalid';
        throw wrapped;
      }
      if (!json || typeof json !== 'object' || Array.isArray(json) || json.ok === false) {
        const wrapped = new Error('invalid stats payload');
        wrapped.code = 'invalid';
        wrapped.detail = json && typeof json === 'object' && typeof json.error === 'string' ? json.error : '';
        throw wrapped;
      }
      return normalizePayload(json);
    }

    async function postControl(body) {
      const controller = new AbortController();
      const timer = setTimeout(() => { try { controller.abort(); } catch (err) { /* ignore */ } }, FETCH_TIMEOUT_MS);
      try {
        let response;
        try {
          response = await fetch(CONTROL_URL, {
            method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
            headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}),
          });
        } catch (err) {
          throw new Error(err && err.name === 'AbortError' ? translate(readStoredLanguage(), 'err.timeout') : translate(readStoredLanguage(), 'err.network'));
        }
        let json = null;
        try { json = await response.json(); } catch (err) { json = null; }
        if (!response || !response.ok || !json || json.ok !== true) {
          const detail = json && typeof json.error === 'string' ? json.error : `HTTP ${response ? response.status : 0}`;
          throw new Error(detail);
        }
        return json.payload ? normalizePayload(json.payload) : null;
      } finally {
        clearTimeout(timer);
      }
    }

    function errorFromException(err, timedOut) {
      if (timedOut) return { key: 'err.timeout' };
      const code = err && err.code;
      if (code === 'http404') return { key: 'err.http404' };
      if (code === 'http') return { key: 'err.http', vars: { status: err.status || 0 } };
      if (code === 'invalid') return { key: 'err.invalid', detail: err.detail || '' };
      if (code === 'network') return { key: 'err.network' };
      const detail = err && err.message ? String(err.message) : '';
      return { key: 'error.unknown', detail: detail && detail !== 'stats request failed' ? detail : '' };
    }


    // ---------- presentational primitives ----------
    function Donut({ percent, size = 136, stroke = 12, color = COLORS.results, label, ariaLabel, children }) {
      const reactId = typeof React.useId === 'function' ? React.useId() : 'donut';
      const titleId = `dts-donut-${String(reactId).replace(/[^a-zA-Z0-9_-]/g, '')}`;
      const pct = Math.min(100, asNumber(percent));
      const radius = (size - stroke) / 2;
      const center = size / 2;
      const circumference = 2 * Math.PI * radius;
      const dash = circumference * pct / 100;
      return h('div', { className: 'dts-donut', style: { width: size, height: size } },
        h('svg', {
          width: size, height: size, viewBox: `0 0 ${size} ${size}`, role: 'img',
          'aria-label': ariaLabel || label || '', 'aria-labelledby': titleId,
        },
        h('title', { id: titleId }, label || ariaLabel || ''),
        h('circle', { cx: center, cy: center, r: radius, fill: 'none', stroke: 'var(--dts-track)', strokeWidth: stroke }),
        h('circle', {
          cx: center, cy: center, r: radius, fill: 'none', stroke: color, strokeWidth: stroke,
          strokeLinecap: 'round', strokeDasharray: `${dash} ${Math.max(0, circumference - dash)}`,
          transform: `rotate(-90 ${center} ${center})`, className: 'dts-donut-ring',
          style: { opacity: pct > 0 ? 1 : 0 },
        })),
        h('div', { className: 'dts-donut-center', 'aria-hidden': 'true' }, children));
    }

    function LinearGauge({ percent, label, ariaLabel, valueText, subText, tone = 'results' }) {
      const pct = Math.max(0, Math.min(100, asNumber(percent)));
      return h('div', { className: `dts-gauge dts-gauge-${tone}`, role: 'img', 'aria-label': ariaLabel || label || '' },
        h('div', { className: 'dts-gauge-head' },
          h('span', { className: 'dts-gauge-label' }, label || ''),
          h('strong', { className: 'dts-gauge-value' }, valueText || '')),
        h('div', { className: 'dts-gauge-track', 'aria-hidden': 'true' },
          h('span', { className: 'dts-gauge-fill', style: { width: `${pct}%` } })),
        h('div', { className: 'dts-gauge-scale', 'aria-hidden': 'true' },
          [0, 25, 50, 75, 100].map((n) => h('span', { key: n }, `${n}`))),
        subText ? h('p', { className: 'dts-gauge-sub' }, subText) : null);
    }

    function KpiCard({ icon, color, label, value, unit, note, index }) {
      return h('article', { className: 'dts-card dts-kpi', style: { '--kpi': color } },
        h('div', { className: 'dts-kpi-top' },
          h('span', { className: 'dts-kpi-icon', 'aria-hidden': 'true' }, h(Icon, { name: icon, size: 16 })),
          h('span', { className: 'dts-kpi-index', 'aria-hidden': 'true' }, String(index || 1).padStart(2, '0'))),
        h('h2', null, label),
        h('div', { className: 'dts-kpi-value' },
          h('strong', null, value),
          unit ? h('span', { className: 'dts-kpi-unit' }, unit) : null),
        note ? h('p', { className: 'dts-kpi-note' }, note) : null);
    }

    function Header({ lang, onLanguage, loading, onRefresh, onExport, canExport, generatedAt, t }) {
      return h('header', { className: 'dts-header' },
        h('div', { className: 'dts-header-copy' },
          h('div', { className: 'dts-brandline' },
            h('span', { className: 'dts-brandmark', 'aria-hidden': 'true' }, h(Icon, { name: 'bolt', size: 13 })),
            h('span', { className: 'dts-eyebrow' }, 'TOKEN SAVER / LOCAL TELEMETRY')),
          h('h1', null, t('appTitle')),
          h('p', null, t('appSubtitle'))),
        h('div', { className: 'dts-actions' },
          h('div', { className: 'dts-lang', role: 'group', 'aria-label': t('language') },
            ['zh', 'en'].map((code) => h('button', {
              key: code, type: 'button', className: `dts-lang-btn${lang === code ? ' is-active' : ''}`,
              'aria-pressed': lang === code, 'aria-label': t(code === 'zh' ? 'switchToZh' : 'switchToEn'),
              title: t(code === 'zh' ? 'switchToZh' : 'switchToEn'), onClick: () => onLanguage(code), lang: code === 'zh' ? 'zh-CN' : 'en',
            }, t(code === 'zh' ? 'langZh' : 'langEn')))),
          canExport ? h('button', {
            type: 'button', className: 'dts-btn dts-export', 'aria-label': t('exportAria'), title: t('exportAria'),
            onClick: onExport,
          }, h(Icon, { name: 'download', size: 15 }), h('span', null, t('exportJson'))) : null,
          h('button', {
            type: 'button', className: 'dts-btn dts-refresh', 'aria-label': t(loading ? 'refreshingAria' : 'refreshAria'),
            title: t(loading ? 'refreshingAria' : 'refreshAria'), 'aria-busy': loading ? 'true' : 'false',
            disabled: loading, onClick: onRefresh,
          }, h('span', { className: loading ? 'dts-spin' : '' }, h(Icon, { name: 'refresh', size: 15 })),
          h('span', null, t(loading ? 'refreshing' : 'refresh'))),
          h('div', { className: 'dts-updated', title: t('updatedTitle') },
            h('span', { className: `dts-live-dot${loading ? ' is-loading' : ''}`, 'aria-hidden': 'true' }),
            h('span', null, `${t('updatedAt')} ${fmtClock(generatedAt)}`))));
    }

    function LoadingState({ t }) {
      return h('div', { className: 'dts-loading', role: 'status', 'aria-live': 'polite', 'aria-busy': 'true' },
        h('div', { className: 'dts-loading-line' },
          h('span', { className: 'dts-spinner', 'aria-hidden': 'true' }),
          h('span', null, t('loading'))),
        h('div', { className: 'dts-kpi-grid dts-skeleton-grid', 'aria-hidden': 'true' },
          Array.from({ length: 6 }, (_, i) => h('div', { key: i, className: 'dts-card dts-kpi dts-skeleton-card' },
            h('span', { className: 'dts-skeleton dts-skel-label' }),
            h('span', { className: 'dts-skeleton dts-skel-value' }),
            h('span', { className: 'dts-skeleton dts-skel-note' })))));
    }

    function ErrorState({ message, onRetry, loading, t }) {
      return h('div', { className: 'dts-card dts-state', role: 'alert' },
        h('div', { className: 'dts-state-icon dts-state-error', 'aria-hidden': 'true' }, h(Icon, { name: 'pulse', size: 26 })),
        h('h2', null, t('error.title')),
        h('p', { className: 'dts-state-message' }, message),
        h('button', {
          type: 'button', className: 'dts-btn dts-primary', onClick: onRetry, disabled: loading,
          'aria-label': t('error.retryAria'), 'aria-busy': loading ? 'true' : 'false',
        }, loading ? t('error.retrying') : t('error.retry')));
    }

    function EmptyState({ onRefresh, loading, t }) {
      return h('div', { className: 'dts-card dts-state', role: 'status' },
        h('div', { className: 'dts-state-icon', 'aria-hidden': 'true' }, h(Icon, { name: 'inbox', size: 27 })),
        h('h2', null, t('empty.title')),
        h('p', { className: 'dts-state-message' }, t('empty.text')),
        h('button', { type: 'button', className: 'dts-btn dts-primary', onClick: onRefresh, disabled: loading },
          loading ? t('refreshing') : t('empty.action')));
    }


    function PanelHead({ icon, color, title, sub, action }) {
      return h('div', { className: 'dts-panel-head' },
        h('span', { className: 'dts-panel-icon', 'aria-hidden': 'true', style: color ? { color } : null }, h(Icon, { name: icon, size: 16 })),
        h('div', { className: 'dts-panel-heading' },
          h('h2', null, title),
          sub ? h('p', null, sub) : null),
        action || null);
    }

    function SidebarColumn({ sessions, filtered, selectedId, onSelect, search, onSearch, lang, t, overall, generatedAt, now }) {
      const roomy = !search && filtered.length <= 8;
      return h('aside', { className: `dts-col dts-left${roomy ? ' is-roomy' : ''}`, 'aria-label': t('sessions.title') },
        h('section', { className: `dts-card dts-sessions${roomy ? ' is-roomy' : ''}`, 'aria-label': t('sessions.title') },
          h(PanelHead, { icon: 'list', color: COLORS.blue, title: t('sessions.title'), sub: t('sessions.sub', { count: fmt(sessions.length, lang) }) }),
          h('label', { className: 'dts-search' },
            h('span', { className: 'dts-sr-only' }, t('searchAria')),
            h(Icon, { name: 'search', size: 15 }),
            h('input', {
              type: 'search', value: search, onChange: (event) => onSearch(event.target.value),
              placeholder: t('searchPlaceholder'), 'aria-label': t('searchAria'),
              autoComplete: 'off', spellCheck: false,
            })),
          filtered.length ? h('ul', { className: 'dts-slist', 'aria-label': t('sessions.title') },
            filtered.map((session, index) => {
              const id = String(session.id || '');
              const isSelected = id === selectedId;
              const pct = Math.min(100, asNumber(session.savedPercent));
              const stamp = session.lastUsedAt || session.updatedAt || session.createdAt;
              return h('li', { key: id || `session-${index}` },
                h('button', {
                  type: 'button', className: `dts-session${isSelected ? ' is-selected' : ''}`, onClick: () => onSelect(id),
                  'aria-pressed': isSelected ? 'true' : 'false', 'aria-controls': 'dts-detail',
                },
                h('span', { className: 'dts-session-top' },
                  h('span', { className: 'dts-session-title', title: id ? `${cleanTitle(session, lang)} · ${id}` : cleanTitle(session, lang) }, cleanTitle(session, lang)),
                  h('span', { className: 'dts-session-pct' }, fmtPct(session.savedPercent))),
                h('span', { className: 'dts-session-mid' },
                  h('span', { className: 'dts-session-tokens' }, h('strong', null, fmt(session.savedTokens, lang)), ' Tokens'),
                  h('span', { className: 'dts-session-time', title: fmtFullDateTime(stamp, lang) }, relativeTime(stamp, lang, now))),
                h('span', { className: 'dts-session-bar', 'aria-hidden': 'true' },
                  h('span', { style: { width: `${pct}%`, background: barColor(pct) } })),
                h('span', { className: 'dts-session-note' },
                  `${t('detail.requests', { count: fmt(session.requests, lang) })} · ${fmt(session.baseTokens, lang)} → ${fmt(session.sentTokens, lang)} Tokens`)));
            })) : h('div', { className: 'dts-slist-empty', role: 'status' }, t('sessions.empty')),
          roomy ? h('div', { className: 'dts-sessions-fill' },
            h('span', { className: 'dts-fill-icon', 'aria-hidden': 'true' }, h(Icon, { name: 'shield', size: 21 })),
            h('strong', null, t('sessions.fewTitle')),
            h('p', null, t('sessions.fewBody')),
            h('div', { className: 'dts-fill-steps' },
              [1, 2, 3].map((n) => h('div', { key: n, className: 'dts-fill-step' },
                h('span', { className: 'dts-fill-num' }, `0${n}`),
                h('span', null,
                  h('strong', null, t(`sessions.step${n}.title`)),
                  h('em', null, t(`sessions.step${n}.text`)))))),
            h('div', { className: 'dts-fill-tags' },
              h('span', null, t('sessions.fewTag1')),
              h('span', null, t('sessions.fewTag2')),
              h('span', null, t('sessions.fewTag3')))) : null,
          h('p', { className: 'dts-sessions-hint' }, t('sessions.hint'))),
        h('section', { className: 'dts-card dts-quick', 'aria-label': t('quick.title') },
          h(PanelHead, { icon: 'gauge', color: COLORS.amber, title: t('quick.title'), sub: t('quick.sub') }),
          h('dl', { className: 'dts-quick-grid' },
            [
              { icon: 'layers', color: COLORS.tools, label: t('quick.sessions'), value: t('quick.sessionsValue', { value: fmt(sessions.length, lang) }) },
              { icon: 'bolt', color: COLORS.amber, label: t('quick.requests'), value: t('quick.requestsValue', { value: fmt(overall.requests, lang) }) },
              { icon: 'gauge', color: COLORS.results, label: t('quick.rate'), value: fmtPct(overall.savedPercent) },
              { icon: 'spark', color: COLORS.dedupe, label: t('quick.peak'), value: fmtPct(peakPercentOf(sessions)) },
              { icon: 'clock', color: COLORS.blue, label: t('quick.updated'), value: fmtClock(generatedAt) },
              { icon: 'shield', color: '#20a785', label: t('quick.storage'), value: t('quick.storageValue') },
            ].map((item) => h('div', { key: item.label, className: 'dts-quick-item' },
              h('dt', null, h('span', { className: 'dts-tint', 'aria-hidden': 'true', style: { '--tint': item.color } }, h(Icon, { name: item.icon, size: 12 })), item.label),
              h('dd', null, item.value))))));
    }


    function SessionDetail({ session, lang, t, now }) {
      const requests = asNumber(session.requests);
      const savedTokens = asNumber(session.savedTokens);
      const baseTokens = asNumber(session.baseTokens);
      const sentTokens = asNumber(session.sentTokens);
      const savedPercent = asNumber(session.savedPercent);
      const savedChars = asNumber(session.savedChars);
      const categories = session.categories || {};
      const latest = latestOf(session);
      const peakPct = asNumber(latest && latest.savedPercent);
      const topCategory = CATEGORY_META.reduce((best, meta) => (
        asNumber(categories[meta.key] && categories[meta.key].tokens) > asNumber(categories[best.key] && categories[best.key].tokens) ? meta : best
      ), CATEGORY_META[0]);
      const lastUsed = session.lastUsedAt || session.createdAt;
      const hasTotalTools = typeof session.totalTools === 'number' && Number.isFinite(session.totalTools);
      const hasHiddenGroups = typeof session.hiddenGroupCount === 'number' && Number.isFinite(session.hiddenGroupCount);
      const toolsSummary = hasHiddenGroups && hasTotalTools
        ? t('detail.hidden', { groups: fmt(session.hiddenGroupCount, lang), tools: fmt(session.totalTools, lang) })
        : (hasHiddenGroups
          ? t('detail.hiddenOnly', { groups: fmt(session.hiddenGroupCount, lang) })
          : (hasTotalTools ? t('detail.tools', { count: fmt(session.totalTools, lang) }) : null));
      const donutAria = t('detail.ariaDonut', {
        pct: fmtPct(savedPercent), tokens: fmt(savedTokens, lang),
        base: compact(baseTokens, lang), sent: compact(sentTokens, lang),
      });
      return h('div', { className: 'dts-center-top' },
        h('section', { className: 'dts-detail-head', 'aria-labelledby': 'dts-session-heading' },
          h('div', { className: 'dts-kicker' }, h('span', { className: 'dts-live-dot', 'aria-hidden': 'true' }), t('detail.kicker', { id: session.id || '—' })),
          h('h2', { id: 'dts-session-heading', className: 'dts-detail-title', title: cleanTitle(session, lang) }, cleanTitle(session, lang)),
          h('div', { className: 'dts-detail-meta' },
            lastUsed ? h('span', { title: fmtFullDateTime(lastUsed, lang) }, h(Icon, { name: 'clock', size: 13 }), t('detail.lastUsed', { time: relativeTime(lastUsed, lang, now) })) : null,
            session.createdAt ? h('span', { title: fmtFullDateTime(session.createdAt, lang) }, `${t('detail.created', { time: relativeTime(session.createdAt, lang, now) })}`) : null,
            h('span', { title: modelLabel(session, lang) }, h(Icon, { name: 'spark', size: 13 }), t('detail.model', { model: modelLabel(session, lang) })),
            session.auto && ['light', 'standard', 'aggressive'].includes(session.auto.preset)
              ? h('span', { className: 'dts-detail-auto' }, h(Icon, { name: 'bolt', size: 13 }), t('auto.badge', { preset: t(`controls.${session.auto.preset}`) }))
              : null,
            toolsSummary ? h('span', { className: 'dts-detail-hidden' }, toolsSummary) : null)),
        h('section', { className: 'dts-card dts-hero' },
          h('div', { className: 'dts-hero-main' },
            h('div', { className: 'dts-hero-eyebrow' }, h('span', { className: 'dts-live-dot', 'aria-hidden': 'true' }), t('detail.savedEyebrow')),
            h('div', { className: 'dts-hero-number' },
              h('strong', null, fmt(savedTokens, lang)), h('span', { className: 'dts-hero-unit' }, 'Tokens'),
              h('span', { className: 'dts-hero-pill' }, t('detail.savedPill', { pct: fmtPct(savedPercent) }))),
            h('p', { className: 'dts-hero-line' },
              h('span', null, t('detail.before', { tokens: fmt(baseTokens, lang) })),
              h(Icon, { name: 'arrow', size: 13 }),
              h('span', null, t('detail.after', { tokens: fmt(sentTokens, lang) })),
              h('span', { className: 'dts-hero-sep', 'aria-hidden': 'true' }, '·'),
              h('span', null, t('detail.requests', { count: fmt(requests, lang) }))),
            h('div', { className: 'dts-hero-stats' },
              h('div', { className: 'dts-hero-stat' }, h('span', null, t('detail.avgSaved')), h('strong', null, fmt(requests ? savedTokens / requests : 0, lang), h('small', null, ' Tokens'))),
              h('div', { className: 'dts-hero-stat' }, h('span', null, t('detail.avgBase')), h('strong', null, fmt(requests ? baseTokens / requests : 0, lang), h('small', null, ' Tokens'))),
              h('div', { className: 'dts-hero-stat' }, h('span', null, t('detail.avgPct')), h('strong', null, fmtPct(savedPercent)))),
            h('div', { className: 'dts-chips' },
              h('span', { className: 'dts-chip', title: modelLabel(session, lang) }, t('detail.chipModel', { model: modelLabel(session, lang) })),
              h('span', { className: 'dts-chip', style: { '--chip': topCategory.color } }, t('detail.chipTop', { category: t(`cat.${topCategory.key}.label`) })),
              h('span', { className: 'dts-chip' }, t('detail.chipResults', { count: fmt(session.compactedResults, lang) })),
              dedupOf(session).active ? h('span', { className: 'dts-chip' }, t('detail.chipDedupe', { count: fmt(dedupOf(session).count, lang) })) : null,
              peakPct > 0 ? h('span', { className: 'dts-chip' }, t('detail.chipPeak', { pct: fmtPct(peakPct) })) : null)),
          h('div', { className: 'dts-hero-ring dts-hero-meter' },
            h(LinearGauge, {
              percent: savedPercent, label: t('detail.donutTop'), ariaLabel: donutAria,
              valueText: fmtPct(savedPercent),
              subText: t('detail.donutSub', { base: compact(baseTokens, lang), sent: compact(sentTokens, lang) }),
              tone: 'results',
            }))),
        h('section', { className: 'dts-breakdown', 'aria-labelledby': 'dts-breakdown-heading' },
          h('div', { className: 'dts-breakdown-head' },
            h('div', { className: 'dts-breakdown-title' },
              h('span', { className: 'dts-panel-icon', 'aria-hidden': 'true' }, h(Icon, { name: 'layers', size: 16 })),
              h('div', null,
                h('h2', { id: 'dts-breakdown-heading' }, t('breakdown.title')),
                h('p', null, t('breakdown.sub')))),
            h('span', { className: 'dts-total-chip' }, t('breakdown.total', { tokens: fmt(savedTokens, lang), chars: fmt(savedChars, lang) }))),
          h('div', { className: 'dts-cat-grid' },
            CATEGORY_META.map((meta) => {
              const cat = categories[meta.key] || { chars: 0, tokens: 0 };
              const tokens = asNumber(cat.tokens);
              const chars = asNumber(cat.chars);
              const share = savedChars > 0 ? chars / savedChars * 100 : 0;
              const dedupLine = meta.key === 'dedupe' && dedupOf(session).active ? dedupeCountText(session, lang) : '';
              return h('article', { key: meta.key, className: 'dts-card dts-cat', style: { '--cat-color': meta.color } },
                h('div', { className: 'dts-cat-top' },
                  h('span', { className: 'dts-cat-icon', 'aria-hidden': 'true' }, h(Icon, { name: meta.icon, size: 18 })),
                  h('div', { className: 'dts-cat-name' }, h('h3', null, t(`cat.${meta.key}.label`)), h('span', null, t('cat.share', { pct: fmtPct(share) })))),
                h('div', { className: 'dts-cat-value' }, h('strong', null, fmt(tokens, lang)), h('span', null, 'Tokens')),
                h('div', { className: 'dts-cat-bar', 'aria-hidden': 'true' }, h('span', { style: { width: `${Math.min(100, share)}%` } })),
                h('div', { className: 'dts-cat-meta' },
                  h('span', null, t('cat.chars', { chars: fmt(chars, lang) })),
                  h('span', null, t('cat.avg', { tokens: fmt(requests ? tokens / requests : 0, lang) }))),
                dedupLine ? h('p', { className: 'dts-cat-dedup' }, h('span', { 'aria-hidden': 'true' }), dedupLine) : null,
                h('p', { className: 'dts-cat-hint' }, t(`cat.${meta.key}.hint`)));
            }))));
    }


    function LatestSection({ session, lang, t }) {
      const latest = latestOf(session);
      const baseChars = latest
        ? (asNumber(latest.baseChars) || asNumber(latest.toolsBeforeChars) + asNumber(latest.messageCharsBefore))
        : 0;
      const sub = latest
        ? t('latest.sub', { time: fmtDateTime(latest.at, lang), chars: fmt(asNumber(latest.messageCharsBefore) || baseChars, lang) })
        : t('latest.noDetailSub');
      if (!latest) {
        return h('section', { className: 'dts-card dts-latest' },
          h(PanelHead, { icon: 'pulse', color: COLORS.results, title: t('latest.title'), sub }),
          h('p', { className: 'dts-panel-empty' }, t('latest.empty')));
      }
      const hasSent = latest.sentChars !== undefined && latest.sentChars !== null && Number.isFinite(Number(latest.sentChars));
      let sentChars = hasSent ? asNumber(latest.sentChars) : 0;
      let savedChars = Math.round(asNumber(latest.savedChars));
      let savedTokens = Math.round(asNumber(latest.estTokensSaved));
      if (!savedTokens && savedChars) savedTokens = Math.round(savedChars / 4);
      if (!savedChars && savedTokens) savedChars = savedTokens * 4;
      if (!hasSent) sentChars = Math.max(0, baseChars - savedChars);
      if (!savedChars && hasSent) savedChars = Math.max(0, baseChars - sentChars);
      if (!savedTokens && savedChars) savedTokens = Math.round(savedChars / 4);
      let resultSavedChars = pickNumber(latest.resultsCharsSaved, latest.resultCharsSaved);
      const toolsSaved = hasFinite(latest.toolsCharsSaved)
        ? asNumber(latest.toolsCharsSaved)
        : Math.max(0, asNumber(latest.toolsBeforeChars) - asNumber(latest.toolsAfterChars));
      // Some diagnostic payloads omit resultCharsSaved; with before/after
      // message sizes, tools and dedupe are the only other recorded savings.
      if (!resultSavedChars && hasFinite(latest.messageCharsBefore) && hasFinite(latest.messageCharsAfter)) {
        resultSavedChars = Math.max(0, asNumber(latest.messageCharsBefore) - asNumber(latest.messageCharsAfter));
      }
      const messageSaved = hasFinite(latest.messageCharsBefore) && hasFinite(latest.messageCharsAfter)
        ? Math.max(0, asNumber(latest.messageCharsBefore) - asNumber(latest.messageCharsAfter))
        : resultSavedChars;
      const dedup = dedupOf(latest);
      const split = splitResultSavings(resultSavedChars, dedup.chars);
      const metrics = [
        { key: 'tools', color: COLORS.tools, label: t('cat.tools.label'), chars: toolsSaved },
        { key: 'results', color: COLORS.results, label: t('latest.resultsLabel'), chars: split.compactChars },
      ];
      if (dedup.active) metrics.push({ key: 'dedupe', color: COLORS.dedupe, label: t('latest.dedupeLabel'), chars: split.dedupeChars });
      return h('section', { className: 'dts-card dts-latest' },
        h(PanelHead, {
          icon: 'pulse', color: COLORS.results, title: t('latest.title'), sub,
          action: h('span', { className: 'dts-saved-chip' }, t('latest.savedChip', { pct: fmtPct(latest.savedPercent) })),
        }),
        h('div', { className: 'dts-latest-highlight' },
          h('div', null,
            h('span', { className: 'dts-mini-eyebrow' }, t('latest.message')),
            h('div', { className: 'dts-latest-big' }, h('strong', null, `-${fmt(savedTokens, lang)}`), h('span', null, 'Tokens')),
            h('p', { className: 'dts-latest-note' }, t('latest.savedNowNote', { base: fmt(baseChars, lang), sent: fmt(sentChars, lang) }))),
          h('div', { className: 'dts-latest-badge', 'aria-hidden': 'true' }, h(Icon, { name: 'bolt', size: 22 }))),
        h('div', { className: `dts-latest-metrics${metrics.length === 2 ? ' is-two' : ''}` },
          metrics.map((metric) => h('div', { key: metric.key, className: 'dts-latest-metric' },
            h('span', { className: 'dts-mini-eyebrow' }, h('span', { className: 'dts-dot', style: { background: metric.color }, 'aria-hidden': 'true' }), metric.label),
            h('strong', null, fmt(Math.round(metric.chars / 4), lang), h('small', null, ' Tokens'))))),
        dedup.active ? h('p', { className: 'dts-latest-dedup' }, t('latest.dedup', { count: fmt(dedup.count, lang), tokens: fmt(dedup.tokens, lang) })) : null,
        h('p', { className: 'dts-latest-foot' }, t('latest.foot', {
          hidden: fmt(latest.hiddenTools, lang), tools: fmt(toolsSaved, lang), messages: fmt(messageSaved, lang),
        })));
    }

    function TrendSection({ session, lang, t }) {
      const history = Array.isArray(session.history) ? session.history.filter((item) => item && typeof item === 'object') : [];
      const bars = history.slice(-20);
      if (!bars.length) {
        return h('section', { className: 'dts-card dts-trend' },
          h(PanelHead, { icon: 'chart', color: COLORS.tools, title: t('chart.title'), sub: t('chart.subSingle') }),
          h('p', { className: 'dts-panel-empty' }, t('chart.empty')));
      }
      const percents = bars.map((item) => asNumber(item.savedPercent));
      const max = Math.max(...percents);
      const min = Math.min(...percents);
      const last = percents[percents.length - 1];
      const aria = t('chart.aria', {
        count: fmt(bars.length, lang), min: fmtPct(min), max: fmtPct(max), last: fmtPct(last),
      });
      return h('section', { className: 'dts-card dts-trend' },
        h(PanelHead, {
          icon: 'chart', color: COLORS.tools, title: t('chart.title'),
          sub: t('chart.subMulti', { count: fmt(bars.length, lang) }),
          action: h('span', { className: 'dts-peak-chip' }, t('chart.peak', { pct: fmtPct(max) })),
        }),
        h('div', { className: 'dts-plot' },
          h('div', { className: 'dts-bars', role: 'img', 'aria-label': aria },
            bars.map((item, index) => {
              const pct = asNumber(item.savedPercent);
              const height = max > 0 ? Math.max(3, pct / max * 100) : 3;
              const label = t('chart.barTitle', {
                time: fmtDateTime(item.at, lang), pct: fmtPct(pct), tokens: fmt(item.estTokensSaved, lang),
              });
              return h('span', {
                key: `${item.at || 'request'}-${index}`, className: 'dts-bar-slot', title: label,
              }, h('span', {
                className: `dts-bar${index === bars.length - 1 ? ' is-latest' : ''}`,
                style: { height: `${height}%`, background: barColor(pct) }, title: label,
              }));
            }))),
        h('div', { className: 'dts-chart-foot' },
          h('span', null, t('chart.axisCount', { count: fmt(bars.length, lang) })),
          h('span', { 'aria-hidden': 'true' }, `${fmtPct(min)} — ${fmtPct(max)}`)));
    }

    function RequestsTable({ session, lang, t, totalRequests }) {
      const history = Array.isArray(session.history) ? session.history.filter((item) => item && typeof item === 'object') : [];
      const PAGE_SIZE = 8;
      const pages = Math.max(1, Math.ceil(history.length / PAGE_SIZE));
      const [page, setPage] = useState(0);
      useEffect(() => { setPage(0); }, [session.id]);
      const safePage = Math.max(0, Math.min(page, pages - 1));
      const rows = history.slice().reverse().slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);
      const sub = rows.length
        ? `${t('table.sub', { count: fmt(rows.length, lang) })} · ${t('requests.range', { from: fmt(safePage * PAGE_SIZE + 1, lang), to: fmt(safePage * PAGE_SIZE + rows.length, lang), total: fmt(history.length, lang) })}`
        : t('table.subEmpty');
      const anyDedup = rows.some((row) => dedupOf(row).active);
      const columns = ['time', 'rate', 'saved', 'tools', 'results'];
      if (anyDedup) columns.push('dedup');
      columns.push('flow');
      return h('section', { className: 'dts-card dts-table-card' },
        h(PanelHead, {
          icon: 'file', color: COLORS.dedupe, title: t('table.title'), sub,
          action: h('div', { className: 'dts-table-actions' },
            h('span', { className: 'dts-count-chip' }, t('table.total', { count: fmt(totalRequests, lang) })),
            pages > 1 ? h('div', { className: 'dts-pager' },
              h('button', {
                type: 'button', className: 'dts-btn dts-btn-ghost dts-pager-btn', disabled: safePage <= 0,
                onClick: () => setPage(Math.max(0, safePage - 1)), 'aria-label': t('requests.prev'),
              }, `‹ ${t('requests.prev')}`),
              h('span', { className: 'dts-pager-label' }, t('requests.page', { page: fmt(safePage + 1, lang), pages: fmt(pages, lang) })),
              h('button', {
                type: 'button', className: 'dts-btn dts-btn-ghost dts-pager-btn', disabled: safePage >= pages - 1,
                onClick: () => setPage(Math.min(pages - 1, safePage + 1)), 'aria-label': t('requests.next'),
              }, `${t('requests.next')} ›`)) : null),
        }),
        rows.length ? h('div', { className: 'dts-table-wrap', tabIndex: 0, role: 'region', 'aria-label': t('table.title') },
          h('table', { className: 'dts-table', 'aria-label': t('table.caption', { count: fmt(rows.length, lang) }) },
            h('caption', { className: 'dts-sr-only' }, t('table.caption', { count: fmt(rows.length, lang) })),
            h('thead', null, h('tr', null,
              columns.map((key) => h('th', { key, scope: 'col' }, t(`col.${key}`))))),
            h('tbody', null, rows.map((row, index) => {
              const pct = asNumber(row.savedPercent);
              const dedup = dedupOf(row);
              const resultChars = row.resultsCharsSaved !== undefined ? asNumber(row.resultsCharsSaved) : asNumber(row.resultCharsSaved);
              const toolsChars = hasFinite(row.toolsCharsSaved)
                ? asNumber(row.toolsCharsSaved)
                : Math.max(0, asNumber(row.toolsBeforeChars) - asNumber(row.toolsAfterChars));
              const split = splitResultSavings(resultChars, dedup.chars);
              const values = {
                tools: Math.round(toolsChars / 4),
                results: split.compactTokens,
              };
              return h('tr', { key: `${row.at || 'row'}-${index}` },
                h('td', { className: 'dts-td-time', title: fmtFullDateTime(row.at, lang) }, fmtDateTime(row.at, lang)),
                h('td', null, h('span', { className: 'dts-rate-pill' }, h('span', { className: 'dts-dot', style: { background: barColor(pct) }, 'aria-hidden': 'true' }), fmtPct(pct))),
                h('td', { className: 'dts-td-strong' }, fmt(asNumber(row.estTokensSaved) || asNumber(row.savedChars) / 4, lang)),
                h('td', null, fmt(values.tools, lang)),
                h('td', null, fmt(values.results, lang)),
                anyDedup ? h('td', dedup.active ? { title: t('table.dedupTitle', { count: fmt(dedup.count, lang), tokens: fmt(dedup.tokens, lang) }) } : null, dedup.active ? fmt(dedup.count, lang) : '—') : null,
                h('td', { className: 'dts-td-flow' }, `${compact(row.baseChars, lang)} → ${compact(row.sentChars, lang)}`));
            }))))
          : h('p', { className: 'dts-panel-empty' }, t('table.empty')));
    }


    function GlobalMixCard({ overall, sessionCount, lang, t }) {
      const savedTokens = asNumber(overall.savedTokens);
      const savedChars = asNumber(overall.savedChars);
      const savedPercent = asNumber(overall.savedPercent);
      const categories = overall.categories || {};
      const breakdown = CATEGORY_META.map((meta) => {
        const tokens = asNumber(categories[meta.key] && categories[meta.key].tokens);
        const share = savedTokens > 0 ? tokens / savedTokens * 100 : 0;
        return `${t(`cat.${meta.key}.label`)} ${fmtPct(share)}`;
      }).join(lang === 'en' ? ', ' : '、');
      const aria = t('global.aria', { tokens: fmt(savedTokens, lang), breakdown });
      return h('section', { className: 'dts-card dts-global' },
        h(PanelHead, {
          icon: 'chart', color: COLORS.results, title: t('global.title'),
          sub: t('global.sub', { count: fmt(sessionCount, lang) }),
        }),
        h('div', { className: 'dts-global-hero', role: 'img', 'aria-label': aria },
          h('div', { className: 'dts-global-total' },
            h('span', { className: 'dts-global-kicker' }, t('global.centerTop')),
            h('strong', null, compact(savedTokens, lang)),
            h('span', { className: 'dts-global-sub' }, t('global.centerSub'))),
          h('div', { className: 'dts-global-rate' },
            h('strong', null, fmtPct(savedPercent)),
            h('span', null, t('detail.donutTop')))),
        h('div', { className: 'dts-mixbar', 'aria-hidden': 'true' },
          CATEGORY_META.map((meta) => {
            const cat = categories[meta.key] || { chars: 0, tokens: 0 };
            const tokens = asNumber(cat.tokens);
            const share = savedTokens > 0 ? Math.max(0, tokens / savedTokens * 100) : 0;
            return h('span', { key: meta.key, style: { width: `${share}%`, background: meta.color } });
          })),
        h('ul', { className: 'dts-legend', 'aria-label': t('global.title') },
          CATEGORY_META.map((meta) => {
            const cat = categories[meta.key] || { chars: 0, tokens: 0 };
            const tokens = asNumber(cat.tokens);
            const share = savedTokens > 0 ? tokens / savedTokens * 100 : 0;
            return h('li', { key: meta.key },
              h('span', { className: 'dts-dot', style: { background: meta.color }, 'aria-hidden': 'true' }),
              h('div', { className: 'dts-legend-info' },
                h('div', { className: 'dts-legend-row' },
                  h('span', { className: 'dts-legend-name' }, t(`cat.${meta.key}.label`)),
                  h('strong', null, fmtPct(share))),
                h('span', { className: 'dts-legend-sub' }, t('global.legendSub', { tokens: fmt(tokens, lang), chars: fmt(cat.chars, lang) }))));
          })),
        h('div', { className: 'dts-global-foot' },
          [
            { label: t('global.footBefore'), chars: overall.baseChars, color: COLORS.tools },
            { label: t('global.footAfter'), chars: overall.sentChars, color: COLORS.dedupe },
            { label: t('global.footSaved'), chars: savedChars, color: COLORS.results },
          ].map((item) => h('div', { key: item.label },
            h('span', null, item.label),
            h('strong', { title: `${fmt(item.chars, lang)} ${lang === 'en' ? 'chars' : '字符'}` }, compact(item.chars, lang))))));
    }

    function KeyMetricsCard({ overall, sessionCount, lang, t }) {
      const requests = asNumber(overall.requests);
      const avgSaved = requests ? asNumber(overall.savedTokens) / requests : 0;
      const avgSent = requests ? asNumber(overall.sentTokens) / requests : 0;
      const avgBaseChars = requests ? asNumber(overall.baseChars) / requests : 0;
      const actions = asNumber(overall.compactedResults) + asNumber(overall.dedupedResults);
      const rows = [
        {
          key: 'avgSaved', icon: 'coins', color: COLORS.amber, label: t('metrics.avgSavedLabel'),
          note: t('metrics.avgSavedNote', { requests: fmt(requests, lang) }), value: fmt(avgSaved, lang), unit: 'Tokens',
        },
        {
          key: 'avgSent', icon: 'bolt', color: COLORS.tools, label: t('metrics.avgSentLabel'),
          note: t('metrics.avgSentNote', { chars: fmt(avgBaseChars, lang), tokens: fmt(avgBaseChars / 4, lang) }), value: fmt(avgSent, lang), unit: 'Tokens',
        },
        {
          key: 'actions', icon: 'layers', color: COLORS.dedupe, label: t('metrics.actionsLabel'),
          note: t('metrics.actionsNote', { results: fmt(overall.compactedResults, lang), dedupe: fmt(overall.dedupedResults, lang) }), value: fmt(actions, lang), unit: t('unit.times'),
        },
        {
          key: 'peak', icon: 'spark', color: COLORS.results, label: t('metrics.peakLabel'),
          note: t('metrics.peakNote', { count: fmt(sessionCount, lang) }), value: fmtPct(overall.peakPercent), unit: '',
        },
      ];
      return h('section', { className: 'dts-card dts-metrics' },
        h(PanelHead, { icon: 'gauge', color: COLORS.amber, title: t('metrics.title'), sub: t('metrics.sub') }),
        h('div', { className: 'dts-metric-list' },
          rows.map((row) => h('div', { key: row.key, className: 'dts-metric-row' },
            h('span', { className: 'dts-tint dts-tint-lg', 'aria-hidden': 'true', style: { '--tint': row.color } }, h(Icon, { name: row.icon, size: 16 })),
            h('div', { className: 'dts-metric-copy' }, h('span', null, row.label), h('small', null, row.note)),
            h('strong', { className: 'dts-metric-value' }, row.value, row.unit ? h('small', null, ` ${row.unit}`) : null)))));
    }

    function RankingCard({ sessions, onSelect, lang, t }) {
      const ranked = sessions.slice().sort((a, b) => asNumber(b.savedTokens) - asNumber(a.savedTokens)).slice(0, 5);
      return h('section', { className: 'dts-card dts-ranking' },
        h(PanelHead, { icon: 'layers', color: COLORS.blue, title: t('rank.title'), sub: t('rank.sub') }),
        h('ol', { className: 'dts-rank-list' },
          ranked.map((session, index) => h('li', { key: String(session.id || index) },
            h('button', {
              type: 'button', className: 'dts-rank-row', title: t('rank.saved', { pct: fmtPct(session.savedPercent) }),
              onClick: () => onSelect(String(session.id || '')),
            },
            h('span', { className: `dts-rank-no${index < 3 ? ' is-top' : ''}`, 'aria-hidden': 'true' }, String(index + 1)),
            h('span', { className: 'dts-rank-main' },
              h('strong', null, cleanTitle(session, lang)),
              h('span', null, `${t('rank.requests', { count: fmt(session.requests, lang) })} · ${fmtPct(session.savedPercent)}`)),
            h('span', { className: 'dts-rank-value' }, fmt(session.savedTokens, lang), h('small', null, ' Tokens')))))));
    }

    function FunCard({ overall, lang, t }) {
      const savedChars = asNumber(overall.savedChars);
      const items = [
        { key: 'pages', icon: 'file', color: COLORS.tools, label: t('fun.pagesLabel'), value: compact(Math.floor(savedChars / 1000), lang), unit: t('fun.pagesUnit'), note: t('fun.pagesNote') },
        { key: 'books', icon: 'book', color: COLORS.dedupe, label: t('fun.booksLabel'), value: compact(Math.floor(savedChars / 200000), lang), unit: t('fun.booksUnit'), note: t('fun.booksNote') },
        { key: 'reading', icon: 'clock', color: COLORS.amber, label: t('fun.readingLabel'), value: fmt(Math.floor(savedChars / 500 / 60), lang), unit: t('fun.readingUnit'), note: t('fun.readingNote') },
      ];
      return h('section', { className: 'dts-card dts-fun' },
        h(PanelHead, { icon: 'spark', color: COLORS.amber, title: t('fun.title'), sub: t('fun.sub', { chars: fmt(savedChars, lang) }) }),
        h('div', { className: 'dts-fun-list' },
          items.map((item) => h('div', { key: item.key, className: 'dts-fun-item' },
            h('span', { className: 'dts-tint dts-tint-lg', 'aria-hidden': 'true', style: { '--tint': item.color } }, h(Icon, { name: item.icon, size: 16 })),
            h('div', { className: 'dts-fun-copy' },
              h('span', { className: 'dts-fun-label' }, item.label),
              h('div', { className: 'dts-fun-value' }, h('strong', null, item.value), h('span', null, item.unit)),
              h('small', null, item.note))))));
    }

    function ControlBar({ config, session, t, busy, message, error, onControl }) {
      const cfg = config && typeof config === 'object' ? config : {};
      const preset = ['auto', 'light', 'standard', 'aggressive'].includes(cfg.preset) ? cfg.preset : 'auto';
      const paused = !!(session && session.paused);
      const presets = [
        { key: 'auto', icon: 'spark' },
        { key: 'light', icon: 'shield' },
        { key: 'standard', icon: 'gauge' },
        { key: 'aggressive', icon: 'bolt' },
      ];
      const autoInfo = preset === 'auto' && session && session.auto && typeof session.auto === 'object' ? session.auto : null;
      const autoNow = autoInfo && ['light', 'standard', 'aggressive'].includes(autoInfo.preset)
        ? t('controls.autoNow', { preset: t(`controls.${autoInfo.preset}`), reason: t(`auto.reason.${autoInfo.reason}`) })
        : t('controls.autoHint');
      const subtitle = preset === 'auto' ? autoNow : t(`controls.${preset}Hint`);
      return h('section', { className: 'dts-card dts-controls', 'aria-label': t('controls.aria') },
        h('div', { className: 'dts-controls-main' },
          h('div', { className: 'dts-controls-head' },
            h('span', { className: 'dts-controls-icon', 'aria-hidden': 'true' }, h(Icon, { name: 'bolt', size: 16 })),
            h('div', null,
              h('h2', { className: 'dts-controls-title' }, t('controls.title')),
              h('p', { className: 'dts-controls-sub' }, subtitle)),
            h('div', { className: 'dts-seg', role: 'group', 'aria-label': t('controls.title') },
              presets.map((item) => h('button', {
                key: item.key, type: 'button', disabled: busy,
                className: `dts-seg-btn${preset === item.key ? ' is-active' : ''}`,
                title: t(`controls.${item.key}Hint`), 'aria-pressed': preset === item.key,
                onClick: () => onControl({ action: 'preset', preset: item.key }),
              }, h(Icon, { name: item.icon, size: 14 }), h('span', null, t(`controls.${item.key}`))))))),
        h('div', { className: 'dts-controls-side' },
          h('button', {
            type: 'button', disabled: busy || !session,
            className: `dts-btn dts-pause-btn${paused ? ' is-paused' : ''}`,
            'aria-pressed': paused,
            onClick: () => session && onControl({ action: 'pause', sessionId: session.id, paused: !paused }),
          }, h(Icon, { name: paused ? 'bolt' : 'clock', size: 15 }), h('span', null, paused ? t('controls.resume') : t('controls.pause'))),
          paused ? h('p', { className: 'dts-controls-paused' }, t('controls.pausedBadge')) : null,
          message ? h('p', { className: 'dts-controls-msg', role: 'status' }, message) : null,
          !message && busy ? h('p', { className: 'dts-controls-msg' }, t('controls.saving')) : null,
          !message && !busy && error ? h('p', { className: 'dts-controls-msg is-error', role: 'alert' }, t('controls.error', { message: error })) : null));
    }

    function RulesCard({ config, t, busy, onControl }) {
      const cfg = config && typeof config === 'object' ? config : {};
      const rules = Array.isArray(cfg.rules) ? cfg.rules.filter((item) => item && typeof item === 'object') : [];
      const [mode, setMode] = useState('never');
      const [target, setTarget] = useState('tool');
      const [value, setValue] = useState('');
      const [localError, setLocalError] = useState('');
      const pinned = Array.isArray(cfg.neverHideTools) ? cfg.neverHideTools.filter((item) => typeof item === 'string') : [];
      const [pinValue, setPinValue] = useState('');
      const [pinError, setPinError] = useState('');
      const addRule = async () => {
        setLocalError('');
        const clean = value.trim();
        if (!clean) { setLocalError(t('rules.need')); return; }
        if (rules.length >= 50) { setLocalError(t('rules.limit')); return; }
        if (target === 'regex') {
          try { new RegExp(clean, 'i'); } catch (error) { setLocalError(t('rules.badRegex', { message: String(error && error.message || error).slice(0, 60) })); return; }
        }
        const ok = await onControl({ action: 'rules', rules: [...rules.map((r) => ({ id: r.id, mode: r.mode, target: r.target, value: r.value, enabled: r.enabled !== false })), { mode, target, value: clean, enabled: true }] });
        if (ok) setValue('');
      };
      const removeRule = (index) => onControl({ action: 'rules', rules: rules.filter((_, i) => i !== index).map((r) => ({ id: r.id, mode: r.mode, target: r.target, value: r.value, enabled: r.enabled !== false })) });
      const addPin = async () => {
        setPinError('');
        const clean = pinValue.trim();
        if (!clean) { setPinError(t('pin.need')); return; }
        if (!/^[A-Za-z0-9_*.-]+$/.test(clean)) { setPinError(t('pin.bad')); return; }
        if (pinned.some((item) => item.toLowerCase() === clean.toLowerCase())) { setPinValue(''); return; }
        if (pinned.length >= 30) { setPinError(t('pin.limit')); return; }
        const ok = await onControl({ action: 'neverHideTools', neverHideTools: [...pinned, clean] });
        if (ok) setPinValue('');
      };
      const removePin = (index) => onControl({ action: 'neverHideTools', neverHideTools: pinned.filter((_, i) => i !== index) });
      return h('section', { className: 'dts-card dts-rules' },
        h(PanelHead, { icon: 'shield', color: COLORS.blue, title: t('rules.title'), sub: t('rules.sub') }),
        h('div', { className: 'dts-rule-form' },
          h('select', { className: 'dts-select', value: mode, onChange: (event) => setMode(event.target.value), 'aria-label': t('rules.mode.never') },
            h('option', { value: 'never' }, t('rules.mode.never')), h('option', { value: 'always' }, t('rules.mode.always'))),
          h('select', { className: 'dts-select', value: target, onChange: (event) => setTarget(event.target.value), 'aria-label': t('rules.target.tool') },
            h('option', { value: 'tool' }, t('rules.target.tool')), h('option', { value: 'text' }, t('rules.target.text')), h('option', { value: 'regex' }, t('rules.target.regex'))),
          h('input', {
            className: 'dts-input', type: 'text', value, maxLength: 200, placeholder: t('rules.placeholder'),
            onChange: (event) => setValue(event.target.value),
            onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); addRule(); } },
          }),
          h('button', { type: 'button', className: 'dts-btn dts-btn-primary', disabled: busy, onClick: addRule }, t('rules.add'))),
        localError ? h('p', { className: 'dts-rules-error', role: 'alert' }, localError) : null,
        rules.length
          ? h('ul', { className: 'dts-rule-list' }, rules.map((rule, index) => h('li', { key: rule.id || index, className: 'dts-rule-item' },
            h('span', { className: `dts-rule-mode is-${rule.mode}` }, t(`rules.mode.${rule.mode}`)),
            h('span', { className: 'dts-rule-target' }, t(`rules.target.${rule.target}`)),
            h('code', { className: 'dts-rule-value', title: rule.value }, rule.value),
            h('button', { type: 'button', className: 'dts-rule-remove', disabled: busy, onClick: () => removeRule(index), 'aria-label': t('rules.remove') }, '×'))))
          : h('p', { className: 'dts-panel-empty' }, t('rules.empty')),
        h('div', { className: 'dts-pin-block' },
          h('div', { className: 'dts-pin-head' },
            h('span', { className: 'dts-pin-title' }, t('pin.title')),
            h('span', { className: 'dts-pin-sub' }, t('pin.sub'))),
          h('div', { className: 'dts-pin-form' },
            h('input', {
              className: 'dts-input', type: 'text', value: pinValue, maxLength: 128, placeholder: t('pin.placeholder'),
              onChange: (event) => setPinValue(event.target.value),
              onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); addPin(); } },
              'aria-label': t('pin.title'),
            }),
            h('button', { type: 'button', className: 'dts-btn dts-btn-primary', disabled: busy, onClick: addPin }, t('pin.add'))),
          pinError ? h('p', { className: 'dts-rules-error', role: 'alert' }, pinError) : null,
          pinned.length
            ? h('div', { className: 'dts-pin-list' }, pinned.map((pattern, index) => h('span', { key: pattern, className: 'dts-pin-chip' },
              h('code', { title: pattern }, pattern),
              h('button', { type: 'button', disabled: busy, onClick: () => removePin(index), 'aria-label': `${t('pin.remove')} ${pattern}` }, '×'))))
            : h('p', { className: 'dts-panel-empty' }, t('pin.empty')),
          h('p', { className: 'dts-pin-builtin' }, t('pin.builtin'))));
    }

    function BillCard({ daily, overall, lang, t }) {
      const rows = Array.isArray(daily) ? daily.filter((item) => item && typeof item.date === 'string') : [];
      const byDate = new Map(rows.map((item) => [item.date, item]));
      const today = new Date();
      const days = [];
      for (let i = 6; i >= 0; i -= 1) {
        const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const row = byDate.get(key) || { date: key, requests: 0, savedChars: 0, baseChars: 0 };
        days.push(row);
      }
      const maxSaved = Math.max(1, ...days.map((row) => asNumber(row.savedChars)));
      const todayRow = days[days.length - 1];
      const weekSaved = days.reduce((sum, row) => sum + asNumber(row.savedChars), 0);
      const [price, setPrice] = useState(() => {
        try { const saved = window.localStorage.getItem('dsh-token-saver-price'); return saved !== null && hasFinite(Number(saved)) ? String(saved) : '2'; } catch { return '2'; }
      });
      const unit = Math.max(0, Number(price) || 0);
      const savePrice = (next) => { setPrice(next); try { window.localStorage.setItem('dsh-token-saver-price', String(next)); } catch { /* storage may be unavailable */ } };
      const money = (chars) => `¥${((chars / 4) / 1e6 * unit).toFixed(2)}`;
      return h('section', { className: 'dts-card dts-bill' },
        h(PanelHead, { icon: 'coins', color: COLORS.results, title: t('bill.title'), sub: t('bill.sub') }),
        h('div', { className: 'dts-bill-summary' },
          h('div', { className: 'dts-bill-stat' },
            h('span', { className: 'dts-mini-eyebrow' }, t('bill.today')),
            h('strong', null, fmt(Math.round(asNumber(todayRow.savedChars) / 4), lang)), h('small', null, ' Tokens'),
            h('p', null, `${t('bill.saved')} ${money(asNumber(todayRow.savedChars))} · ${t('bill.today')} ${fmt(asNumber(todayRow.requests), lang)} 次请求`)),
          h('div', { className: 'dts-bill-stat' },
            h('span', { className: 'dts-mini-eyebrow' }, t('bill.week')),
            h('strong', null, fmt(Math.round(weekSaved / 4), lang)), h('small', null, ' Tokens'),
            h('p', null, `${t('bill.saved')} ${money(weekSaved)}`)),
          h('label', { className: 'dts-bill-price' },
            h('span', null, t('bill.price')),
            h('input', {
              type: 'number', min: 0, step: 0.1, inputMode: 'decimal', value: price,
              onChange: (event) => savePrice(event.target.value),
            }))),
        rows.length || weekSaved > 0
          ? h('div', { className: 'dts-bill-bars' }, days.map((row, index) => h('div', { key: row.date, className: 'dts-bill-col', title: `${row.date} · ${fmt(asNumber(row.savedChars), lang)} chars · ${fmt(asNumber(row.requests), lang)} req` },
            h('span', { className: 'dts-bill-col-value' }, row.savedChars > 0 ? compact(Math.round(row.savedChars / 4), lang) : '—'),
            h('div', { className: 'dts-bill-col-track' }, h('span', { className: 'dts-bill-col-bar', style: { height: `${Math.max(row.savedChars > 0 ? 6 : 0, Math.round(asNumber(row.savedChars) / maxSaved * 100))}%` } })),
            h('span', { className: `dts-bill-col-label${index === 6 ? ' is-today' : ''}` }, row.date.slice(5)))))
          : h('p', { className: 'dts-panel-empty' }, t('bill.empty')),
        h('p', { className: 'dts-bill-note' }, t('bill.note')));
    }

    function RecallCard({ overall, topRecalled, lang, t }) {
      const totals = overall || {};
      const items = Array.isArray(topRecalled) ? topRecalled.filter((item) => item && typeof item === 'object').slice(0, 5) : [];
      return h('section', { className: 'dts-card dts-recall' },
        h(PanelHead, { icon: 'search', color: COLORS.tools, title: t('recall.title'), sub: t('recall.sub') }),
        h('div', { className: 'dts-recall-stats' },
          h('div', { className: 'dts-recall-stat' }, h('span', null, t('recall.calls')), h('strong', null, fmt(asNumber(totals.recalls), lang))),
          h('div', { className: 'dts-recall-stat' }, h('span', null, t('recall.chars')), h('strong', null, compact(asNumber(totals.recallChars), lang))),
          h('div', { className: 'dts-recall-stat' }, h('span', null, t('recall.searches')), h('strong', null, fmt(asNumber(totals.searches), lang)))),
        items.length ? h('div', { className: 'dts-recall-list' },
          h('span', { className: 'dts-mini-eyebrow' }, t('recall.top')),
          items.map((item) => h('div', { key: item.tool, className: 'dts-recall-row' },
            h('code', null, item.tool), h('span', null, t('recall.calls') + ' ' + fmt(asNumber(item.count), lang)),
            item.searches > 0 ? h('span', null, t('recall.searches') + ' ' + fmt(asNumber(item.searches), lang)) : null)))
          : h('p', { className: 'dts-panel-empty' }, t('recall.empty')));
    }

    function WasteCard({ topWaste, lang, t }) {
      const items = Array.isArray(topWaste) ? topWaste.filter((item) => item && typeof item === 'object').slice(0, 5) : [];
      const maxChars = Math.max(1, ...items.map((item) => asNumber(item.chars)));
      return h('section', { className: 'dts-card dts-waste' },
        h(PanelHead, { icon: 'layers', color: COLORS.amber, title: t('waste.title'), sub: t('waste.sub') }),
        items.length ? h('div', { className: 'dts-waste-list' }, items.map((item) => h('div', { key: item.tool, className: 'dts-waste-row' },
          h('div', { className: 'dts-waste-head' },
            h('code', null, item.tool || t('recall.unknown')),
            h('span', null, t('waste.items', { count: fmt(asNumber(item.count), lang), saved: compact(Math.round(asNumber(item.savedChars) / 4), lang) + ' Tokens' }))),
          h('div', { className: 'dts-waste-track', 'aria-hidden': 'true' }, h('span', { style: { width: `${Math.max(4, Math.round(asNumber(item.chars) / maxChars * 100))}%` } })))))
          : h('p', { className: 'dts-panel-empty' }, t('waste.empty')));
    }

    function ConfigCard({ config, session, lang, t, busy, onControl }) {
      const cfg = config && typeof config === 'object' ? config : {};
      const [budget, setBudget] = useState(() => String(hasFinite(cfg.maxShrinkPercent) ? asNumber(cfg.maxShrinkPercent) : 65));
      const [reserve, setReserve] = useState(() => String(hasFinite(cfg.reserveRecentTurns) ? Math.round(asNumber(cfg.reserveRecentTurns)) : 1));
      useEffect(() => {
        setBudget(String(hasFinite(cfg.maxShrinkPercent) ? asNumber(cfg.maxShrinkPercent) : 65));
        setReserve(String(hasFinite(cfg.reserveRecentTurns) ? Math.round(asNumber(cfg.reserveRecentTurns)) : 1));
      }, [cfg.maxShrinkPercent, cfg.reserveRecentTurns]);
      const saveTuning = () => {
        if (!onControl) return;
        const nextBudget = Math.max(10, Math.min(95, Math.round(Number(budget) || 65)));
        const nextReserve = Math.max(0, Math.min(5, Math.round(Number(reserve) || 0)));
        setBudget(String(nextBudget));
        setReserve(String(nextReserve));
        onControl({ action: 'tuning', maxShrinkPercent: nextBudget, reserveRecentTurns: nextReserve });
      };
      const thresholds = [
        { key: 'old', label: t('config.oldThreshold'), note: t('config.oldNote'), value: cfg.oldThreshold },
        { key: 'recent', label: t('config.recentThreshold'), note: t('config.recentNote'), value: cfg.recentThreshold },
        { key: 'current', label: t('config.currentThreshold'), note: t('config.currentNote'), value: cfg.currentThreshold },
        { key: 'json', label: t('config.jsonThreshold'), note: t('config.jsonNote'), value: cfg.jsonMinifyThreshold },
      ];
      const groups = Array.isArray(session && session.activeGroups)
        ? session.activeGroups.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim())
        : [];
      return h('section', { className: 'dts-card dts-config' },
        h(PanelHead, { icon: 'braces', color: COLORS.tools, title: t('config.title'), sub: t('config.sub') }),
        h('div', { className: 'dts-config-grid' },
          thresholds.map((item) => h('div', { key: item.key, className: 'dts-config-cell' },
            h('span', { className: 'dts-config-label' }, item.label),
            h('strong', null, fmt(item.value, lang), h('small', null, ` ${t('config.unitChars')}`)),
            h('p', null, item.note)))),
        h('div', { className: 'dts-tuning' },
          h('div', { className: 'dts-tuning-head' },
            h('strong', null, t('tuning.title')),
            h('span', null, t('tuning.sub'))),
          h('div', { className: 'dts-tuning-row' },
            h('label', null, h('span', null, t('tuning.budget')),
              h('input', {
                className: 'dts-input', type: 'number', min: 10, max: 95, step: 5, value: budget,
                onChange: (event) => setBudget(event.target.value),
              })),
            h('label', null, h('span', null, t('tuning.reserve')),
              h('select', {
                className: 'dts-select', value: reserve,
                onChange: (event) => setReserve(event.target.value),
              }, [0, 1, 2, 3, 4, 5].map((n) => h('option', { key: n, value: String(n) }, String(n))))),
            h('button', {
              type: 'button', className: 'dts-btn dts-btn-primary', disabled: !!busy, onClick: saveTuning,
            }, t('tuning.save')))),
        h('div', { className: 'dts-flags' },
          configFlags(cfg).map((flag) => {
            const state = t(flag.on ? 'state.on' : 'state.off');
            return h('span', {
              key: flag.id, className: `dts-flag${flag.on ? ' is-on' : ''}`, title: `${t(flag.id)} · ${state}`,
            }, h('span', { className: 'dts-flag-dot', 'aria-hidden': 'true' }), h('span', { className: 'dts-flag-label' }, t(flag.id)), h('span', { className: 'dts-sr-only' }, ` · ${state}`));
          })),
        h('div', { className: 'dts-groups' },
          h('span', { className: 'dts-groups-label' }, t('config.activeGroups')),
          groups.length
            ? h('div', { className: 'dts-group-tags' }, groups.map((group, index) => h('code', { key: `${group}-${index}` }, group)))
            : h('span', { className: 'dts-groups-none' }, t('config.noGroups'))),
        session && session.auto && ['light', 'standard', 'aggressive'].includes(session.auto.preset)
          ? h('p', { className: 'dts-config-auto' }, t('config.autoNote', {
            preset: t(`controls.${session.auto.preset}`),
            reason: t(`auto.reason.${session.auto.reason}`),
          }))
          : null,
        h('p', { className: 'dts-config-note' }, t('config.note')));
    }

    function NotesCard({ t }) {
      const items = [
        { key: 'local', icon: 'shield', color: COLORS.results },
        { key: 'estimate', icon: 'gauge', color: COLORS.tools },
        { key: 'dedup', icon: 'layers', color: COLORS.dedupe },
        { key: 'auto', icon: 'refresh', color: COLORS.amber },
      ];
      return h('section', { className: 'dts-card dts-notes' },
        h(PanelHead, { icon: 'file', color: COLORS.blue, title: t('notes.title'), sub: t('notes.sub') }),
        h('div', { className: 'dts-notes-list' },
          items.map((item) => h('div', { key: item.key, className: 'dts-note' },
            h('span', { className: 'dts-note-icon', 'aria-hidden': 'true', style: { color: item.color } }, h(Icon, { name: item.icon, size: 15 })),
            h('div', null, h('h3', null, t(`notes.${item.key}.title`)), h('p', null, t(`notes.${item.key}.text`)))))));
    }


    const CSS = `
.dts-shell{width:100%;min-width:0;height:100%;max-height:100%;min-height:0;flex:1 1 0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-gutter:stable;container-type:inline-size}
.dts-page{
  --dts-bg:var(--dsw-alias-bg-base,#0b1018);
  --dts-card:var(--dsw-alias-bg-layer-1,#111925);
  --dts-border:var(--dsw-alias-border-l2,rgba(148,163,184,.16));
  --dts-text:var(--dsw-alias-label-primary,#e8eef7);
  --dts-text2:var(--dsw-alias-label-secondary,#a5b4c8);
  --dts-text3:var(--dsw-alias-label-tertiary,#8496ae);
  --dts-accent:var(--dsw-alias-interactive-primary,#5b7cff);
  --dts-track:rgba(148,163,184,.14);
  --dts-green:#22b07d;
  --dts-green-ink:color-mix(in srgb,#12b886 66%,var(--dts-text));
  box-sizing:border-box;width:100%;max-width:none;margin:0;padding:26px 30px 22px;min-height:100%;display:flex;flex-direction:column;
  color:var(--dts-text);background:var(--dts-bg);
  font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif;
  font-size:14px;line-height:1.5;font-variant-numeric:tabular-nums;
  -webkit-font-smoothing:antialiased;overflow-wrap:break-word;
}
.dts-page *,.dts-page *::before,.dts-page *::after{box-sizing:border-box}
.dts-page h1,.dts-page h2,.dts-page h3,.dts-page p,.dts-page ul,.dts-page ol,.dts-page dl,.dts-page dd{margin:0}
.dts-page ul,.dts-page ol{padding:0;list-style:none}
.dts-page button,.dts-page input{font-family:inherit}
.dts-page button:focus-visible,.dts-page [tabindex]:focus-visible{outline:2px solid var(--dts-accent);outline-offset:2px}
.dts-sr-only{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;white-space:nowrap!important;border:0!important}
.dts-card{min-width:0;background:var(--dts-card);border:1px solid var(--dts-border);border-radius:14px;box-shadow:0 1px 2px rgba(0,0,0,.06)}
.dts-dot{display:inline-block;width:6px;height:6px;border-radius:50%;flex:0 0 auto}
.dts-live-dot{display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--dts-green);box-shadow:0 0 0 3px rgba(34,176,125,.12);flex:0 0 auto}
.dts-live-dot.is-loading{opacity:.55}
.dts-icon{display:block;flex:0 0 auto}
.dts-tint{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:6px;flex:0 0 auto;color:var(--tint);background:rgba(148,163,184,.10);background:color-mix(in srgb,var(--tint) 15%,transparent)}
.dts-tint-lg{width:32px;height:32px;border-radius:9px}

/* Header and controls */
.dts-header{display:flex;align-items:flex-start;justify-content:space-between;gap:14px 20px;flex-wrap:wrap}
.dts-header-copy{flex:1 1 330px;min-width:0}
.dts-header h1{font-size:25px;line-height:1.3;font-weight:720;letter-spacing:-.02em;color:var(--dts-text)}
.dts-header p{margin-top:6px;color:var(--dts-text2);font-size:12.5px;line-height:1.6}
.dts-actions{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:8px;min-width:0}
.dts-lang{display:inline-flex;align-items:center;padding:2px;gap:2px;border:1px solid var(--dts-border);border-radius:9px;background:rgba(148,163,184,.05)}
.dts-lang-btn{appearance:none;border:0;background:transparent;color:var(--dts-text2);font-size:11.5px;font-weight:600;line-height:1.4;padding:4px 9px;border-radius:6px;cursor:pointer;white-space:nowrap;transition:background .15s,color .15s}
.dts-lang-btn:hover{color:var(--dts-text);background:rgba(148,163,184,.09)}
.dts-lang-btn.is-active{background:var(--dts-accent);color:#fff}
.dts-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:32px;padding:6px 11px;border:1px solid var(--dts-border);border-radius:8px;background:rgba(148,163,184,.055);color:var(--dts-text);font-size:12px;font-weight:550;line-height:1.4;white-space:nowrap;cursor:pointer;transition:border-color .15s,background .15s,color .15s,opacity .15s}
.dts-btn:hover:not(:disabled){border-color:var(--dts-accent);background:rgba(77,107,254,.10)}
.dts-btn:disabled{opacity:.68;cursor:wait}
.dts-refresh{background:var(--dts-card)}
.dts-primary{background:var(--dts-accent);border-color:transparent;color:#fff;padding:7px 18px}
.dts-primary:hover:not(:disabled){background:var(--dts-accent);border-color:transparent;filter:brightness(1.08)}
.dts-updated{display:inline-flex;align-items:center;gap:7px;margin-left:5px;color:var(--dts-text3);font-size:11px;white-space:nowrap}

/* KPI cards */
.dts-kpi-grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:13px;margin-top:20px}
.dts-kpi{position:relative;overflow:hidden;display:flex;flex-direction:column;padding:15px 16px 14px}
.dts-kpi-orb{position:absolute;width:92px;height:92px;border-radius:50%;right:-16px;top:-24px;background:var(--kpi);opacity:.085;pointer-events:none}
.dts-kpi-head{display:flex;align-items:center;gap:7px;min-width:0}
.dts-kpi-icon{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:7px;flex:0 0 auto;color:var(--kpi);background:rgba(148,163,184,.10);background:color-mix(in srgb,var(--kpi) 15%,transparent)}
.dts-kpi-head h2{font-size:11.5px;font-weight:550;line-height:1.4;color:var(--dts-text2);letter-spacing:.005em;min-width:0}
.dts-kpi-value{display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 5px;margin-top:9px;font-size:23px;font-weight:720;line-height:1.15;letter-spacing:-.025em;color:var(--dts-text)}
.dts-kpi-unit{font-size:10px;font-weight:500;letter-spacing:0;color:var(--dts-text3);white-space:nowrap}
.dts-kpi-note{margin-top:7px;font-size:10.5px;line-height:1.45;color:var(--dts-text3)}

/* Workspace and panel headings */
.dts-workspace{display:grid;grid-template-columns:300px minmax(0,1fr) 330px;grid-template-areas:"left center right";gap:16px;align-items:stretch;margin-top:18px}
.dts-col{display:flex;flex-direction:column;gap:14px;min-width:0}
.dts-left{grid-area:left;min-width:0}
.dts-center{grid-area:center;min-width:0}
.dts-right{grid-area:right;min-width:0}
.dts-bottom-band{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;align-items:stretch;margin-top:16px}
.dts-center-top{display:flex;flex-direction:column;gap:14px;min-width:0}
.dts-panel-head{display:flex;align-items:flex-start;gap:9px;min-width:0}
.dts-panel-icon{display:inline-flex;align-items:center;justify-content:center;width:27px;height:27px;border-radius:8px;flex:0 0 auto;color:var(--dts-text2);background:rgba(148,163,184,.09)}
.dts-panel-heading{flex:1 1 auto;min-width:0}
.dts-panel-heading h2{font-size:13px;line-height:1.4;font-weight:650;color:var(--dts-text);letter-spacing:.005em}
.dts-panel-heading p{margin-top:3px;font-size:10.5px;line-height:1.55;color:var(--dts-text3)}
.dts-panel-empty{margin-top:13px;padding:19px 14px;border:1px dashed var(--dts-border);border-radius:10px;background:rgba(148,163,184,.035);color:var(--dts-text3);font-size:11.5px;line-height:1.7;text-align:center}

/* Session list and quick overview */
.dts-sessions{padding:15px 12px 11px;max-height:none;min-height:0;flex:1 1 auto;display:flex;flex-direction:column}
.dts-sessions .dts-panel-head{padding:0 3px}
.dts-search{display:flex;align-items:center;gap:8px;height:36px;padding:0 10px;margin-top:12px;border:1px solid var(--dts-border);border-radius:9px;background:rgba(148,163,184,.05);color:var(--dts-text3);transition:border-color .15s,box-shadow .15s}
.dts-search:focus-within{border-color:var(--dts-accent);box-shadow:0 0 0 2px rgba(77,107,254,.16)}
.dts-search input{flex:1 1 auto;min-width:0;height:100%;padding:0;border:0;outline:0;background:transparent;color:var(--dts-text);font-size:11.5px}
.dts-search input::placeholder{color:var(--dts-text3);opacity:1}
.dts-search input:focus-visible{outline:none}
.dts-slist{display:flex;flex-direction:column;gap:5px;flex:1 1 auto;min-height:0;margin:10px -2px 0;padding:0 2px;overflow-y:auto;max-height:none;scrollbar-width:thin;scrollbar-color:rgba(148,163,184,.28) transparent}
.dts-sessions.is-roomy .dts-slist{flex:0 1 auto}
.dts-slist::-webkit-scrollbar,.dts-table-wrap::-webkit-scrollbar{height:8px;width:8px}
.dts-slist::-webkit-scrollbar-thumb,.dts-table-wrap::-webkit-scrollbar-thumb{background:rgba(148,163,184,.26);border-radius:8px}
.dts-session{display:flex;flex-direction:column;gap:3px;width:100%;min-width:0;padding:10px 10px 9px;border:1px solid transparent;border-radius:10px;background:transparent;color:inherit;text-align:left;cursor:pointer;transition:background .15s,border-color .15s}
.dts-session:hover{background:rgba(148,163,184,.065)}
.dts-session.is-selected{background:rgba(77,107,254,.11);border-color:rgba(77,107,254,.55)}
.dts-session.is-selected:hover{background:rgba(77,107,254,.145)}
.dts-session:focus-visible{outline-offset:-2px}
.dts-session-top{display:flex;align-items:baseline;justify-content:space-between;gap:7px;min-width:0}
.dts-session-title{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;font-weight:650;line-height:1.5;color:var(--dts-text)}
.dts-session-pct{flex:0 0 auto;font-size:11px;font-weight:650;color:var(--dts-accent)}
.dts-session-mid{display:flex;align-items:baseline;justify-content:space-between;gap:7px;min-width:0}
.dts-session-tokens{font-size:11.5px;color:var(--dts-text2);white-space:nowrap}
.dts-session-tokens strong{font-weight:650;color:var(--dts-text)}
.dts-session-time{flex:0 0 auto;font-size:10px;color:var(--dts-text3);white-space:nowrap}
.dts-session-bar{display:block;height:3px;margin-top:4px;border-radius:3px;overflow:hidden;background:var(--dts-track)}
.dts-session-bar>span{display:block;height:100%;border-radius:3px;min-width:0}
.dts-session-note{margin-top:2px;font-size:10px;line-height:1.5;color:var(--dts-text3)}
.dts-slist-empty{padding:24px 10px;text-align:center;font-size:11.5px;color:var(--dts-text3)}
.dts-sessions-hint{margin-top:8px;padding-top:2px;text-align:center;font-size:10px;color:var(--dts-text3)}
.dts-sessions-fill{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;flex:1 1 auto;min-height:170px;margin-top:12px;padding:16px 12px;border-top:1px dashed var(--dts-border);text-align:center;color:var(--dts-text3);font-size:10.5px;line-height:1.6}
.dts-fill-icon{display:inline-flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:13px;color:var(--dts-text2);background:rgba(148,163,184,.08);background:color-mix(in srgb,var(--dts-accent) 12%,transparent)}
.dts-sessions-fill strong{font-size:12px;font-weight:650;line-height:1.5;color:var(--dts-text2)}
.dts-sessions-fill p{max-width:250px}
.dts-fill-steps{width:100%;display:flex;flex-direction:column;gap:7px;margin-top:4px;text-align:left}
.dts-fill-step{display:flex;align-items:flex-start;gap:8px;padding:7px 9px;border:1px solid var(--dts-border);border-radius:9px;background:rgba(148,163,184,.035)}
.dts-fill-step>span:last-child{display:flex;flex-direction:column;min-width:0}
.dts-fill-step strong{font-size:10.5px;line-height:1.5}
.dts-fill-step em{font-style:normal;font-size:9.5px;line-height:1.55;color:var(--dts-text3)}
.dts-fill-num{flex:0 0 auto;padding-top:1px;font-size:9px;font-weight:700;letter-spacing:.04em;color:var(--dts-green-ink)}
.dts-fill-tags{display:flex;flex-wrap:wrap;justify-content:center;gap:5px;margin-top:2px}
.dts-fill-tags span{padding:3px 8px;border:1px solid var(--dts-border);border-radius:999px;background:rgba(148,163,184,.045);font-size:10px;line-height:1.5;color:var(--dts-text2);white-space:nowrap}
.dts-quick{padding:15px 14px 14px}
.dts-quick-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin-top:12px}
.dts-quick-item{min-width:0;padding:8px 8px 7px;border:1px solid rgba(148,163,184,.075);border-radius:9px;background:rgba(148,163,184,.04)}
.dts-quick-item dt{display:flex;align-items:center;gap:5px;color:var(--dts-text3);font-size:10px;line-height:1.4}
.dts-quick-item dd{margin-top:3px;font-size:12px;font-weight:650;line-height:1.4;color:var(--dts-text);white-space:nowrap}

/* Selected conversation */
.dts-detail-head{min-width:0;padding:2px 5px 0}
.dts-kicker{display:flex;align-items:center;gap:7px;color:var(--dts-text2);font-size:10.5px;line-height:1.5;min-width:0}
.dts-detail-title{margin-top:5px;font-size:24px;line-height:1.3;font-weight:720;letter-spacing:-.02em;color:var(--dts-text);overflow-wrap:anywhere}
.dts-detail-meta{display:flex;align-items:center;flex-wrap:wrap;gap:5px 15px;margin-top:7px;color:var(--dts-text3);font-size:10.5px;line-height:1.6}
.dts-detail-meta>span{display:inline-flex;align-items:center;gap:5px;min-width:0;overflow-wrap:anywhere}
.dts-detail-hidden{margin-left:auto}
.dts-hero{position:relative;overflow:hidden;display:flex;align-items:center;justify-content:space-between;gap:14px 18px;padding:22px 24px 20px;border-color:rgba(34,176,125,.27);background:linear-gradient(135deg,rgba(34,176,125,.125),rgba(34,176,125,.025) 46%,var(--dts-card) 82%)}
.dts-hero-main{flex:1 1 auto;min-width:0;position:relative;z-index:1}
.dts-hero-eyebrow{display:flex;align-items:center;gap:7px;color:var(--dts-text2);font-size:10.5px;line-height:1.5}
.dts-hero-number{display:flex;align-items:baseline;flex-wrap:wrap;gap:5px 8px;margin-top:8px}
.dts-hero-number>strong{font-size:clamp(28px,2.55vw,38px);line-height:1.16;font-weight:740;letter-spacing:-.03em;color:#24b987;color:var(--dts-green-ink)}
.dts-hero-unit{color:var(--dts-text2);font-size:12.5px;font-weight:500}
.dts-hero-pill{align-self:center;margin-left:3px;padding:3px 8px;border:1px solid rgba(34,176,125,.24);border-radius:999px;background:rgba(34,176,125,.13);color:var(--dts-text);font-size:10.5px;font-weight:650;line-height:1.45;white-space:nowrap}
.dts-hero-line{display:flex;align-items:center;flex-wrap:wrap;gap:5px 7px;margin-top:10px;color:var(--dts-text2);font-size:11px;line-height:1.6}
.dts-hero-line span{min-width:0}
.dts-hero-sep{color:var(--dts-text3)}
.dts-hero-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:15px;max-width:610px}
.dts-hero-stat{min-width:0;padding:9px 11px;border:1px solid rgba(148,163,184,.09);border-radius:9px;background:rgba(148,163,184,.045)}
.dts-hero-stat>span{display:block;color:var(--dts-text3);font-size:10.5px;line-height:1.4}
.dts-hero-stat>strong{display:block;margin-top:4px;color:var(--dts-text);font-size:13.5px;font-weight:650;line-height:1.35;letter-spacing:-.01em}
.dts-hero-stat small{font-size:10px;font-weight:450;color:var(--dts-text3)}
.dts-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:12px}
.dts-chip{max-width:100%;padding:3px 7px;border:1px solid rgba(148,163,184,.11);border-radius:6px;background:rgba(148,163,184,.065);color:var(--dts-text2);font-size:10px;line-height:1.45;overflow-wrap:anywhere}
.dts-hero-ring{flex:0 0 auto;display:flex;align-items:center;justify-content:center}

/* Donut and tooltip-safe chart */
.dts-donut{position:relative;max-width:100%;flex:0 0 auto}
.dts-donut>svg{display:block;overflow:visible}
.dts-donut-center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:17%;text-align:center;pointer-events:none}
.dts-donut-pct{font-size:21px;font-weight:720;line-height:1.15;letter-spacing:-.02em;color:var(--dts-text)}
.dts-donut-label{margin-top:2px;color:var(--dts-text2);font-size:10px;line-height:1.4}
.dts-donut-sub{margin-top:3px;color:var(--dts-text3);font-size:10px;line-height:1.5;white-space:pre-line}
.dts-donut-tiny{color:var(--dts-text3);font-size:10px;line-height:1.35}
.dts-donut-total{margin:1px 0;color:var(--dts-text);font-size:21px;font-weight:720;line-height:1.2;letter-spacing:-.02em}
.dts-donut-ring{transition:stroke-dasharray .4s ease}

/* Breakdown */
.dts-breakdown{display:flex;flex-direction:column;gap:10px;min-width:0}
.dts-breakdown-head{display:flex;align-items:center;justify-content:space-between;gap:8px 12px;flex-wrap:wrap;padding:1px 3px 0}
.dts-breakdown-title{display:flex;align-items:flex-start;gap:8px;min-width:0;flex:1 1 280px}
.dts-breakdown-title h2{font-size:13px;font-weight:650;line-height:1.4;color:var(--dts-text)}
.dts-breakdown-title p{margin-top:2px;color:var(--dts-text3);font-size:10.5px;line-height:1.55}
.dts-total-chip,.dts-peak-chip,.dts-count-chip,.dts-saved-chip{display:inline-flex;align-items:center;flex:0 0 auto;white-space:nowrap;border-radius:6px;padding:4px 8px;font-size:10px;font-weight:600;line-height:1.5;border:1px solid var(--dts-border);background:rgba(148,163,184,.055);color:var(--dts-text2)}
.dts-total-chip,.dts-saved-chip{color:var(--dts-text);border-color:rgba(34,176,125,.21);background:rgba(34,176,125,.10)}
.dts-peak-chip{color:var(--dts-text2);border-color:rgba(77,107,254,.20);background:rgba(77,107,254,.075)}
.dts-cat-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.dts-cat{position:relative;overflow:hidden;display:flex;flex-direction:column;padding:13px 12px 12px;background:linear-gradient(180deg,rgba(148,163,184,.045),transparent 46%),var(--dts-card)}
.dts-cat::before{content:"";position:absolute;left:0;right:0;top:0;height:2px;background:linear-gradient(90deg,var(--cat-color),transparent 78%);opacity:.85}
.dts-cat-top{display:flex;align-items:flex-start;gap:8px;min-width:0}
.dts-cat-icon{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:8px;flex:0 0 auto;color:var(--cat-color);background:rgba(148,163,184,.10);background:color-mix(in srgb,var(--cat-color) 15%,transparent)}
.dts-cat-name{min-width:0}
.dts-cat-name h3{font-size:12px;font-weight:650;line-height:1.4;color:var(--dts-text);overflow-wrap:anywhere}
.dts-cat-name span{display:block;margin-top:1px;color:var(--dts-text3);font-size:10px;line-height:1.4}
.dts-cat-value{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 5px;margin-top:11px;color:var(--dts-text)}
.dts-cat-value strong{font-size:19px;font-weight:720;line-height:1.2;letter-spacing:-.02em}
.dts-cat-value span{color:var(--dts-text3);font-size:10px}
.dts-cat-bar{display:block;height:4px;margin-top:8px;border-radius:4px;overflow:hidden;background:var(--dts-track)}
.dts-cat-bar>span{display:block;height:100%;border-radius:4px;background:var(--cat-color)}
.dts-cat-meta{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 6px;margin-top:7px;color:var(--dts-text3);font-size:10px;line-height:1.5}
.dts-cat-dedup{display:flex;align-items:flex-start;gap:5px;margin-top:8px;padding:6px 7px;border:1px solid rgba(34,176,125,.18);border-radius:7px;background:rgba(34,176,125,.075);color:var(--dts-text2);font-size:10px;line-height:1.5}
.dts-cat-dedup>span{width:5px;height:5px;margin-top:4px;border-radius:50%;background:var(--dts-green);flex:0 0 auto}
.dts-cat-hint{margin-top:9px;color:var(--dts-text3);font-size:10px;line-height:1.65}

/* Latest request and trend */
.dts-center-pair{display:grid;grid-template-columns:minmax(0,1.04fr) minmax(0,.96fr);gap:14px;align-items:stretch}
.dts-latest,.dts-trend,.dts-table-card{padding:15px 16px 13px;min-width:0}
.dts-latest-highlight{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:13px;padding:10px 12px;border:1px solid rgba(148,163,184,.075);border-radius:10px;background:rgba(148,163,184,.04)}
.dts-mini-eyebrow{display:flex;align-items:center;gap:5px;color:var(--dts-text3);font-size:10px;line-height:1.45}
.dts-latest-big{display:flex;align-items:baseline;gap:5px;margin-top:3px;min-width:0}
.dts-latest-big strong{font-size:25px;font-weight:720;line-height:1.2;letter-spacing:-.025em;color:var(--dts-text)}
.dts-latest-big span{color:var(--dts-text3);font-size:10px}
.dts-latest-note{margin-top:3px;color:var(--dts-text3);font-size:10px;line-height:1.5}
.dts-latest-badge{display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:50%;flex:0 0 auto;color:var(--dts-green);background:rgba(34,176,125,.10)}
.dts-latest-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin-top:10px}
.dts-latest-metrics.is-two{grid-template-columns:repeat(2,minmax(0,1fr))}
.dts-latest-metric{min-width:0;padding:8px 9px;border:1px solid rgba(148,163,184,.065);border-radius:8px;background:rgba(148,163,184,.03)}
.dts-latest-metric>strong{display:block;margin-top:5px;font-size:13px;font-weight:650;line-height:1.4;color:var(--dts-text)}
.dts-latest-metric small{font-size:10px;font-weight:450;color:var(--dts-text3)}
.dts-latest-dedup{margin-top:9px;padding:6px 8px;border:1px solid rgba(34,176,125,.18);border-radius:7px;background:rgba(34,176,125,.075);color:var(--dts-text2);font-size:10px;line-height:1.5}
.dts-latest-foot{margin-top:10px;color:var(--dts-text3);font-size:10px;line-height:1.55}
.dts-trend{display:flex;flex-direction:column}
.dts-plot{height:132px;margin-top:13px;padding:0 2px;border-bottom:1px solid rgba(148,163,184,.22);background:repeating-linear-gradient(to top,transparent 0,transparent calc(25% - 1px),rgba(148,163,184,.075) 25%)}
.dts-bars{display:flex;align-items:flex-end;gap:5px;height:100%;padding:0 4px;min-width:0}
.dts-bar-slot{flex:1 1 0;min-width:2px;height:100%;display:flex;align-items:flex-end;justify-content:center}
.dts-bar{display:block;width:100%;max-width:14px;min-height:3px;border-radius:4px 4px 2px 2px;opacity:.66;transition:height .25s ease,opacity .15s ease}
.dts-bar-slot:hover .dts-bar,.dts-bar.is-latest{opacity:1}
.dts-chart-foot{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:3px 10px;margin-top:8px;color:var(--dts-text3);font-size:10px;line-height:1.5}

/* Detail table */
.dts-table-wrap{width:100%;max-width:100%;margin-top:12px;overflow-x:auto;overscroll-behavior-x:contain;border:1px solid var(--dts-border);border-radius:10px;scrollbar-width:thin;scrollbar-color:rgba(148,163,184,.28) transparent}
.dts-table-wrap:focus-visible{outline-offset:2px}
.dts-table{width:100%;min-width:780px;border-collapse:collapse;font-size:11px;line-height:1.4;font-variant-numeric:tabular-nums}
.dts-table th{padding:8px 8px;text-align:left;white-space:nowrap;border-bottom:1px solid var(--dts-border);background:rgba(148,163,184,.045);color:var(--dts-text3);font-size:10px;font-weight:600;letter-spacing:.005em}
.dts-table td{padding:8px 8px;white-space:nowrap;border-top:1px solid rgba(148,163,184,.07);color:var(--dts-text2)}
.dts-table tbody tr:first-child td{border-top:0}
.dts-table tbody tr:hover td{background:rgba(148,163,184,.035)}
.dts-table th:first-child,.dts-table td:first-child{padding-left:11px}
.dts-table th:last-child,.dts-table td:last-child{padding-right:11px}
.dts-td-time{color:var(--dts-text3)!important}
.dts-td-strong{color:var(--dts-text)!important;font-weight:650}
.dts-td-flow{color:var(--dts-text3)!important}
.dts-rate-pill{display:inline-flex;align-items:center;gap:4px;padding:1px 5px;border-radius:5px;background:rgba(148,163,184,.075);color:var(--dts-text2);font-weight:650}

/* Right rail */
.dts-global,.dts-metrics,.dts-ranking,.dts-fun,.dts-config,.dts-notes{padding:15px 15px 14px;min-width:0}
.dts-global-donut{display:flex;justify-content:center;margin-top:13px}
.dts-legend{display:flex;flex-direction:column;gap:9px;margin-top:13px}
.dts-legend li{display:flex;align-items:flex-start;gap:8px;min-width:0}
.dts-legend li>.dts-dot{margin-top:6px;width:7px;height:7px}
.dts-legend-info{flex:1 1 auto;min-width:0}
.dts-legend-row{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.dts-legend-name{color:var(--dts-text);font-size:11px;font-weight:550;line-height:1.45}
.dts-legend-row strong{flex:0 0 auto;color:var(--dts-text2);font-size:10.5px;font-weight:650}
.dts-legend-sub{display:block;margin-top:1px;color:var(--dts-text3);font-size:10px;line-height:1.5}
.dts-global-foot{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:12px;padding-top:11px;border-top:1px solid rgba(148,163,184,.09)}
.dts-global-foot span{display:block;color:var(--dts-text3);font-size:10px;line-height:1.45}
.dts-global-foot strong{display:block;margin-top:2px;font-size:11.5px;font-weight:650;line-height:1.4;color:var(--dts-text);white-space:nowrap}
.dts-metric-list{display:flex;flex-direction:column;gap:12px;margin-top:13px}
.dts-metric-row{display:flex;align-items:center;gap:9px;min-width:0}
.dts-metric-copy{display:flex;flex-direction:column;flex:1 1 auto;min-width:0}
.dts-metric-copy>span{color:var(--dts-text);font-size:11.5px;font-weight:550;line-height:1.45}
.dts-metric-copy small{margin-top:2px;color:var(--dts-text3);font-size:10px;line-height:1.45}
.dts-metric-value{flex:0 0 auto;color:var(--dts-text);font-size:14.5px;font-weight:700;line-height:1.35;letter-spacing:-.01em;text-align:right;white-space:nowrap}
.dts-metric-value small{font-size:10px;font-weight:450;color:var(--dts-text3)}
.dts-rank-list{display:flex;flex-direction:column;gap:3px;margin-top:10px}
.dts-rank-row{display:flex;align-items:center;gap:8px;width:100%;min-width:0;padding:6px 5px;border:1px solid transparent;border-radius:8px;background:transparent;color:inherit;text-align:left;cursor:pointer;transition:background .15s}
.dts-rank-row:hover{background:rgba(148,163,184,.06)}
.dts-rank-no{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;flex:0 0 auto;border-radius:7px;background:rgba(148,163,184,.085);color:var(--dts-text3);font-size:10px;font-weight:700}
.dts-rank-no.is-top{background:rgba(77,107,254,.12);color:var(--dts-accent)}
.dts-rank-main{display:flex;flex-direction:column;flex:1 1 auto;min-width:0}
.dts-rank-main strong{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dts-text);font-size:11.5px;font-weight:600;line-height:1.5}
.dts-rank-main span{margin-top:1px;color:var(--dts-text3);font-size:10px;line-height:1.4}
.dts-rank-value{flex:0 0 auto;color:var(--dts-text);font-size:11.5px;font-weight:650;line-height:1.4;white-space:nowrap}
.dts-rank-value small{color:var(--dts-text3);font-size:10px;font-weight:450}
.dts-fun-list{display:flex;flex-direction:column;gap:10px;margin-top:13px}
.dts-fun-item{display:flex;align-items:flex-start;gap:9px;min-width:0}
.dts-fun-copy{flex:1 1 auto;min-width:0}
.dts-fun-label{display:block;color:var(--dts-text3);font-size:10.5px;line-height:1.4}
.dts-fun-value{display:flex;align-items:baseline;gap:4px;margin-top:1px}
.dts-fun-value strong{color:var(--dts-text);font-size:18px;font-weight:720;line-height:1.3;letter-spacing:-.015em}
.dts-fun-value span{color:var(--dts-text2);font-size:10px}
.dts-fun-copy small{display:block;margin-top:2px;color:var(--dts-text3);font-size:10px;line-height:1.45}
.dts-config-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin-top:12px}
.dts-config-cell{min-width:0;padding:8px 9px;border:1px solid rgba(148,163,184,.07);border-radius:8px;background:rgba(148,163,184,.035)}
.dts-config-label{display:block;color:var(--dts-text3);font-size:10px;line-height:1.4}
.dts-config-cell strong{display:block;margin-top:3px;color:var(--dts-text);font-size:12.5px;font-weight:650;line-height:1.4;white-space:nowrap}
.dts-config-cell small{color:var(--dts-text3);font-size:10px;font-weight:450}
.dts-config-cell p{margin-top:2px;color:var(--dts-text3);font-size:10px;line-height:1.4}
.dts-flags{display:flex;flex-wrap:wrap;gap:5px;margin-top:10px}
.dts-flag{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:3px 7px;border:1px solid rgba(148,163,184,.10);border-radius:6px;background:rgba(148,163,184,.035);color:var(--dts-text3);font-size:10px;line-height:1.5}
.dts-flag-dot{width:5px;height:5px;border-radius:50%;flex:0 0 auto;background:var(--dts-text3);opacity:.55}
.dts-flag.is-on{border-color:rgba(34,176,125,.18);background:rgba(34,176,125,.07);color:var(--dts-text2)}
.dts-flag.is-on .dts-flag-dot{background:var(--dts-green);opacity:1}
.dts-flag-label{overflow-wrap:anywhere}
.dts-groups{margin-top:11px;padding-top:10px;border-top:1px solid rgba(148,163,184,.08)}
.dts-groups-label{display:block;color:var(--dts-text2);font-size:10.5px;font-weight:550;line-height:1.5}
.dts-group-tags{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
.dts-group-tags code{max-width:100%;padding:2px 6px;border:1px solid rgba(77,107,254,.16);border-radius:5px;background:rgba(77,107,254,.075);color:var(--dts-text2);font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;font-size:10px;line-height:1.5;overflow-wrap:anywhere}
.dts-groups-none{display:inline-block;margin-top:4px;color:var(--dts-text3);font-size:10px;line-height:1.5}
.dts-config-note{margin-top:10px;color:var(--dts-text3);font-size:10px;line-height:1.55}
.dts-notes-list{display:flex;flex-direction:column;gap:11px;margin-top:13px}
.dts-note{display:flex;align-items:flex-start;gap:8px;min-width:0}
.dts-note-icon{display:inline-flex;align-items:center;justify-content:center;width:25px;height:25px;border-radius:7px;flex:0 0 auto;background:rgba(148,163,184,.075)}
.dts-note h3{color:var(--dts-text2);font-size:11px;font-weight:600;line-height:1.5}
.dts-note p{margin-top:2px;color:var(--dts-text3);font-size:10.5px;line-height:1.65}

/* v2.1 controls, rules, bill, recall, waste and pager */
.dts-controls{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px 20px;margin-top:16px;padding:14px 18px}
.dts-controls-main{display:flex;align-items:center;flex-wrap:wrap;gap:12px 16px;min-width:0;flex:1 1 560px}
.dts-controls-head{display:flex;align-items:center;gap:10px;min-width:0;flex:0 1 auto}
.dts-controls-icon{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:9px;flex:0 0 auto;background:rgba(77,107,254,.14);color:#7d95ff}
.dts-controls-title{color:var(--dts-text);font-size:13px;font-weight:650;line-height:1.4}
.dts-controls-sub{margin-top:2px!important;color:var(--dts-text3);font-size:10.5px;line-height:1.5}
.dts-seg{display:inline-flex;align-items:center;gap:3px;padding:3px;border:1px solid var(--dts-border);border-radius:10px;background:rgba(148,163,184,.05)}
.dts-seg-btn{display:inline-flex;align-items:center;gap:5px;padding:6px 11px;border:0;border-radius:7px;background:transparent;color:var(--dts-text2);font-size:11.5px;font-weight:550;line-height:1.4;cursor:pointer;transition:background .15s,color .15s}
.dts-seg-btn:hover{background:rgba(148,163,184,.08);color:var(--dts-text)}
.dts-seg-btn.is-active{background:rgba(77,107,254,.2);color:var(--dts-text);box-shadow:inset 0 0 0 1px rgba(77,107,254,.45)}
.dts-seg-btn:disabled,.dts-pause-btn:disabled,.dts-rule-remove:disabled,.dts-btn:disabled{opacity:.55;cursor:not-allowed}
.dts-controls-side{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;min-width:0}
.dts-pause-btn.is-paused{border-color:rgba(240,164,60,.4);background:rgba(240,164,60,.12);color:#f0b35a}
.dts-controls-paused{margin:0!important;color:#e4a54a;font-size:10.5px;line-height:1.5}
.dts-controls-msg{margin:0!important;color:var(--dts-text2);font-size:10.5px;line-height:1.5}
.dts-controls-msg.is-error{color:#e58b8b}
.dts-select,.dts-input{height:32px;min-width:0;padding:0 9px;border:1px solid var(--dts-border);border-radius:8px;background:rgba(148,163,184,.05);color:var(--dts-text);font-size:11.5px;line-height:1.4;outline:none}
.dts-select{padding-right:22px;cursor:pointer}
.dts-input::placeholder{color:var(--dts-text3);opacity:.85}
.dts-select:focus,.dts-input:focus{border-color:var(--dts-accent);box-shadow:0 0 0 2px rgba(77,107,254,.16)}
.dts-rule-form{display:grid;grid-template-columns:auto auto minmax(0,1fr) auto;gap:8px;align-items:center;margin-top:13px}
.dts-rules-error{margin-top:8px!important;color:#e58b8b;font-size:10.5px;line-height:1.55}
.dts-rule-list{display:flex;flex-direction:column;gap:6px;margin-top:10px;max-height:128px;overflow-y:auto;padding-right:2px}
.dts-rule-item{display:flex;align-items:center;gap:7px;min-width:0;padding:6px 8px;border:1px solid var(--dts-border);border-radius:8px;background:rgba(148,163,184,.035)}
.dts-rule-mode{flex:0 0 auto;padding:2px 6px;border-radius:5px;font-size:10px;font-weight:650;line-height:1.5;white-space:nowrap}
.dts-rule-mode.is-never{background:rgba(240,164,60,.15);color:#edb15a}
.dts-rule-mode.is-always{background:rgba(34,176,125,.16);color:#4bd4a2}
.dts-rule-target{flex:0 0 auto;color:var(--dts-text3);font-size:10.5px;white-space:nowrap}
.dts-rule-value{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dts-text2);font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;font-size:10.5px}
.dts-rule-remove{flex:0 0 auto;width:22px;height:22px;padding:0;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--dts-text3);font-size:15px;line-height:1;cursor:pointer}
.dts-rule-remove:hover{border-color:rgba(229,139,139,.3);background:rgba(229,139,139,.08);color:#e58b8b}
.dts-pin-block{margin-top:14px;padding-top:13px;border-top:1px solid var(--dts-border)}
.dts-pin-head{display:flex;flex-direction:column;gap:4px}
.dts-pin-title{font-size:12px;font-weight:650;color:var(--dts-text)}
.dts-pin-sub{font-size:10.5px;line-height:1.55;color:var(--dts-text3)}
.dts-pin-form{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;margin-top:9px}
.dts-pin-list{display:flex;flex-wrap:wrap;gap:6px;margin-top:9px}
.dts-pin-chip{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:3px 5px 3px 8px;border:1px solid rgba(75,212,162,.28);border-radius:999px;background:rgba(34,176,125,.08);color:#4bd4a2;font-size:10.5px}
.dts-pin-chip code{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace}
.dts-pin-chip button{flex:0 0 auto;width:18px;height:18px;padding:0;border:0;border-radius:50%;background:transparent;color:inherit;font-size:13px;line-height:1;cursor:pointer;opacity:.75}
.dts-pin-chip button:hover{background:rgba(75,212,162,.16);opacity:1}
.dts-pin-builtin{margin-top:8px!important;font-size:10px;line-height:1.5;color:var(--dts-text3)}
.dts-bill-summary{display:flex;align-items:stretch;flex-wrap:wrap;gap:10px;margin-top:13px}
.dts-bill-stat{flex:1 1 120px;min-width:0;padding:9px 11px;border:1px solid var(--dts-border);border-radius:10px;background:rgba(148,163,184,.035)}
.dts-bill-stat strong{display:inline-block;margin-top:2px;color:var(--dts-text);font-size:16px;font-weight:680;letter-spacing:-.02em}
.dts-bill-stat small{color:var(--dts-text3);font-size:10px}
.dts-bill-stat p{margin-top:3px!important;color:var(--dts-text3);font-size:10px;line-height:1.5}
.dts-bill-price{display:flex;align-items:center;gap:6px;flex:0 0 auto;color:var(--dts-text3);font-size:10.5px;white-space:nowrap}
.dts-bill-price input{width:56px;height:28px;padding:0 7px;border:1px solid var(--dts-border);border-radius:7px;background:rgba(148,163,184,.05);color:var(--dts-text);font-size:11px;outline:none}
.dts-bill-bars{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:7px;align-items:end;height:122px;margin-top:14px}
.dts-bill-col{display:flex;flex-direction:column;align-items:center;gap:4px;min-width:0;height:100%}
.dts-bill-col-value{height:13px;color:var(--dts-text3);font-size:9.5px;line-height:13px;white-space:nowrap}
.dts-bill-col-track{display:flex;align-items:flex-end;justify-content:center;width:100%;flex:1 1 auto;min-height:0;border-radius:6px;background:rgba(148,163,184,.07);overflow:hidden}
.dts-bill-col-bar{display:block;width:100%;max-width:28px;border-radius:6px 6px 2px 2px;background:linear-gradient(180deg,#2fc995,rgba(34,176,125,.42))}
.dts-bill-col-label{color:var(--dts-text3);font-size:9.5px;line-height:1.5;white-space:nowrap}
.dts-bill-col-label.is-today{color:var(--dts-text);font-weight:700}
.dts-bill-note{margin-top:10px!important;color:var(--dts-text3);font-size:10px;line-height:1.6}
.dts-waste-list{display:flex;flex-direction:column;gap:10px;margin-top:13px}
.dts-waste-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px;min-width:0;margin-bottom:5px;font-size:10.5px;line-height:1.5}
.dts-waste-head code{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dts-text2);font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace}
.dts-waste-head span{flex:0 0 auto;color:var(--dts-text3);text-align:right;white-space:nowrap}
.dts-waste-track{height:6px;border-radius:4px;background:var(--dts-track);overflow:hidden}
.dts-waste-track>span{display:block;height:100%;border-radius:4px;background:linear-gradient(90deg,#e99a32,#f4c25e)}
.dts-recall-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:13px}
.dts-recall-stat{min-width:0;padding:9px 10px;border:1px solid var(--dts-border);border-radius:9px;background:rgba(148,163,184,.035)}
.dts-recall-stat span{display:block;color:var(--dts-text3);font-size:10px;line-height:1.45}
.dts-recall-stat strong{display:block;margin-top:3px;color:var(--dts-text);font-size:16px;font-weight:680;line-height:1.3;overflow-wrap:anywhere}
.dts-recall-list{display:flex;flex-direction:column;gap:6px;margin-top:12px}
.dts-recall-row{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;color:var(--dts-text3);font-size:10.5px;line-height:1.5}
.dts-recall-row code{max-width:100%;padding:2px 6px;border-radius:5px;background:rgba(77,107,254,.11);color:var(--dts-text2);font-family:ui-monospace,SFMono-Regular,Consolas,"Liberation Mono",monospace;font-size:10px;overflow-wrap:anywhere}
.dts-pager{display:flex;align-items:center;justify-content:center;gap:10px;margin-top:12px}
.dts-pager-label{min-width:78px;color:var(--dts-text3);font-size:11px;line-height:1.5;text-align:center}
.dts-pager-btn{min-height:28px;padding:4px 10px;font-size:11px}
.dts-bottom-band.dts-bottom-rich{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:16px}
.dts-bottom-rich>*{grid-column:span 4;min-width:0}
.dts-bottom-rich>*:nth-child(n+4){grid-column:span 3}
@container (max-width:1150px){
  .dts-bottom-band.dts-bottom-rich{grid-template-columns:repeat(2,minmax(0,1fr))}
  .dts-bottom-rich>*,.dts-bottom-rich>*:nth-child(n+4){grid-column:auto}
  .dts-bottom-rich>*:last-child{grid-column:1/-1}
  .dts-rule-form{grid-template-columns:auto auto minmax(0,1fr)}
  .dts-rule-form>.dts-btn{grid-column:1/-1}
}
@container (max-width:720px){
  .dts-bottom-band.dts-bottom-rich{grid-template-columns:minmax(0,1fr)}
  .dts-bottom-rich>*:last-child{grid-column:auto}
  .dts-controls{padding:13px 14px}
  .dts-controls-main{flex-basis:100%}
  .dts-seg{flex:1 1 auto;justify-content:space-between}
  .dts-seg-btn{flex:1 1 0;justify-content:center;padding:6px 7px}
  .dts-rule-form{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
  .dts-rule-form>.dts-input{grid-column:1/-1}
  .dts-bill-summary{flex-direction:column}
  .dts-recall-stats{grid-template-columns:minmax(0,1fr)}
}

/* States, banner, footer */
.dts-loading{margin-top:20px}
.dts-loading-line{display:flex;align-items:center;gap:10px;padding:18px 18px;margin-bottom:14px;border:1px solid var(--dts-border);border-radius:14px;background:var(--dts-card);color:var(--dts-text2);font-size:12.5px}
.dts-spinner{display:inline-block;width:20px;height:20px;flex:0 0 auto;border:2px solid rgba(148,163,184,.25);border-top-color:var(--dts-accent);border-radius:50%;animation:dts-spin .8s linear infinite}
.dts-spinner-sm{width:13px;height:13px;border-width:2px}
.dts-spin{display:inline-flex;animation:dts-spin .9s linear infinite}
.dts-skeleton-grid{margin-top:0}
.dts-skeleton-card{min-height:109px;gap:11px}
.dts-skeleton{display:block;height:9px;border-radius:6px;background:linear-gradient(90deg,rgba(148,163,184,.075),rgba(148,163,184,.16),rgba(148,163,184,.075));background-size:200% 100%;animation:dts-shimmer 1.5s ease-in-out infinite}
.dts-skel-label{width:43%}
.dts-skel-value{width:72%;height:22px}
.dts-skel-note{width:88%}
.dts-state{margin-top:20px;padding:46px 24px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;flex:1 1 auto;min-height:320px}
.dts-state-icon{display:inline-flex;align-items:center;justify-content:center;width:58px;height:58px;border-radius:17px;color:var(--dts-text2);background:rgba(77,107,254,.10)}
.dts-state-error{color:#d99a41;background:rgba(240,164,60,.11)}
.dts-state h2{margin-top:13px;color:var(--dts-text);font-size:17px;font-weight:680;line-height:1.4}
.dts-state-message{max-width:650px;margin:9px 0 19px!important;color:var(--dts-text2);font-size:12px;line-height:1.8;overflow-wrap:anywhere}
.dts-banner{display:flex;align-items:center;gap:9px;margin-top:15px;padding:8px 10px 8px 13px;border:1px solid rgba(240,164,60,.32);border-radius:10px;background:rgba(240,164,60,.10);color:var(--dts-text);font-size:11.5px;line-height:1.55}
.dts-banner>svg{color:#d99a41;flex:0 0 auto}
.dts-banner>span{flex:1 1 auto;min-width:0;overflow-wrap:anywhere}
.dts-banner-btn{flex:0 0 auto;min-height:28px;padding:4px 9px;font-size:11px;background:transparent}
.dts-inline-loading{display:flex;align-items:center;gap:6px;margin-top:-4px;padding:0 3px;color:var(--dts-text3);font-size:10px;line-height:1.5}
.dts-legacy{display:flex;align-items:flex-start;gap:9px;margin:0 0 14px;padding:10px 12px;border:1px solid rgba(91,124,255,.28);border-radius:10px;background:rgba(91,124,255,.075);color:var(--dts-text2);font-size:11.5px;line-height:1.65}
.dts-legacy>.dts-icon{margin-top:2px;color:var(--dts-accent)}
.dts-legacy>span{flex:1 1 auto;min-width:0;overflow-wrap:anywhere}
 .dts-footer{display:flex;align-items:flex-start;justify-content:center;gap:7px;flex-wrap:wrap;margin-top:auto;padding-top:21px;color:var(--dts-text3);font-size:10px;line-height:1.65;text-align:center}
.dts-footer-mark{display:inline-flex;margin-top:2px;color:var(--dts-green);opacity:.9}
.dts-footer>div{display:flex;flex-direction:column;align-items:center;min-width:0}
.dts-footer strong{font-size:10.5px;font-weight:550;color:var(--dts-text3);line-height:1.7}
.dts-footer span{overflow-wrap:anywhere}
@keyframes dts-spin{to{transform:rotate(360deg)}}
@keyframes dts-shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}

@container (max-width:1560px){
  .dts-page{padding:22px 20px 24px}
  .dts-workspace{grid-template-columns:290px minmax(0,1fr);grid-template-areas:"left center" "right right";gap:16px}
  .dts-right{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:start;gap:16px}
  .dts-bottom-band{gap:14px}
  .dts-kpi-grid{gap:11px}
  .dts-cat-grid{gap:12px}
  .dts-center-pair{gap:14px}
}
@container (max-width:1150px){
  .dts-kpi-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
  .dts-workspace{grid-template-columns:minmax(0,1fr);grid-template-areas:"left" "center" "right";gap:16px}
  .dts-left{position:static;display:flex;flex-direction:column;gap:14px}
  .dts-sessions{max-height:none;flex:0 0 auto}
  .dts-slist{max-height:380px;flex:0 1 auto}
  .dts-sessions-fill{min-height:150px;flex:0 0 auto}
  .dts-right{display:flex;flex-direction:column;align-items:stretch;gap:14px}
  .dts-bottom-band{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
  .dts-detail-hidden{margin-left:0}
  .dts-hero-number>strong{font-size:38px}
}
@container (max-width:760px){
  .dts-page{padding:17px 14px 22px}
  .dts-header h1{font-size:23px}
  .dts-actions{justify-content:flex-start}
  .dts-kpi-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:17px}
  .dts-left{display:flex;flex-direction:column}
  .dts-right{display:flex;flex-direction:column;align-items:stretch}
  .dts-bottom-band{grid-template-columns:minmax(0,1fr)}
  .dts-center-pair{grid-template-columns:minmax(0,1fr)}
  .dts-cat-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
  .dts-detail-title{font-size:22px}
  .dts-hero{padding:19px 18px 17px}
  .dts-hero-number>strong{font-size:36px}
  .dts-slist{max-height:360px}
  .dts-sessions-fill{min-height:140px}
  .dts-state{padding:36px 18px}
}
@container (max-width:480px){
  .dts-page{padding:15px 12px 20px}
  .dts-header{gap:12px}
  .dts-header h1{font-size:22px}
  .dts-header p{font-size:12px}
  .dts-actions{gap:7px;width:100%}
  .dts-btn{min-height:31px;padding:5px 9px;font-size:11.5px}
  .dts-updated{flex-basis:100%;margin-left:1px;font-size:10.5px}
  .dts-kpi-grid{gap:8px;margin-top:15px}
  .dts-kpi{padding:12px 11px 11px;border-radius:13px}
  .dts-kpi-orb{width:72px;height:72px;right:-14px;top:-20px}
  .dts-kpi-head{gap:6px}
  .dts-kpi-icon{width:22px;height:22px;border-radius:6px}
  .dts-kpi-head h2{font-size:10.5px}
  .dts-kpi-value{margin-top:8px;font-size:clamp(18px,4.95vw,21px);gap:2px 4px}
  .dts-kpi-unit{font-size:9.5px}
  .dts-kpi-note{font-size:10px;line-height:1.42;margin-top:6px}
  .dts-workspace{gap:13px;margin-top:15px}
  .dts-col{gap:12px}
  .dts-center-top{gap:12px}
  .dts-card{border-radius:13px}
  .dts-detail-head{padding:1px 2px 0}
  .dts-detail-title{font-size:21px;margin-top:4px}
  .dts-detail-meta{gap:4px 10px;font-size:10px}
  .dts-hero{flex-wrap:wrap;gap:15px;padding:17px 14px 15px}
  .dts-hero-main{flex:1 1 100%}
  .dts-hero-number{gap:5px 7px;margin-top:8px}
  .dts-hero-number>strong{font-size:clamp(28px,8.3vw,34px)}
  .dts-hero-unit{font-size:12px}
  .dts-hero-pill{font-size:10px;padding:2px 7px}
  .dts-hero-line{font-size:10.5px;gap:4px 6px;margin-top:9px}
  .dts-hero-stats{grid-template-columns:minmax(0,1fr);gap:5px;margin-top:13px;max-width:none}
  .dts-hero-stat{display:flex;align-items:baseline;justify-content:space-between;gap:8px;padding:7px 10px}
  .dts-hero-stat>span{font-size:10.5px}
  .dts-hero-stat>strong{margin-top:0;font-size:13px;text-align:right}
  .dts-hero-ring{margin:0 auto}
  .dts-donut-sub{font-size:10px}
  .dts-chips{gap:4px;margin-top:11px}
  .dts-chip{font-size:10px;padding:2px 6px}
  .dts-panel-icon{width:25px;height:25px;border-radius:7px}
  .dts-panel-heading h2{font-size:12.5px}
  .dts-panel-heading p{font-size:10px}
  .dts-breakdown-head{gap:8px}
  .dts-breakdown-title h1,.dts-breakdown-title h2{font-size:12.5px}
  .dts-breakdown-title p{font-size:10px}
  .dts-total-chip{font-size:10px;padding:3px 7px;white-space:normal}
  .dts-cat-grid{grid-template-columns:minmax(0,1fr);gap:8px}
  .dts-cat{padding:13px 13px 12px}
  .dts-cat-name h3{font-size:13px}
  .dts-cat-value strong{font-size:21px}
  .dts-cat-meta{font-size:10px}
  .dts-cat-hint{font-size:10.5px;line-height:1.6}
  .dts-cat-dedup{font-size:10px}
  .dts-latest,.dts-trend,.dts-table-card{padding:14px 12px 12px}
  .dts-sessions{padding:14px 11px 11px}
  .dts-slist{max-height:330px}
  .dts-quick{padding:14px 12px 12px}
  .dts-global,.dts-metrics,.dts-ranking,.dts-fun,.dts-config,.dts-notes{padding:14px 13px 13px}
  .dts-saved-chip,.dts-peak-chip,.dts-count-chip{padding:3px 6px;font-size:10px}
  .dts-latest-highlight{padding:10px 11px;gap:7px}
  .dts-latest-big strong{font-size:24px}
  .dts-latest-badge{width:34px;height:34px}
  .dts-latest-metrics{grid-template-columns:minmax(0,1fr);gap:6px}
  .dts-latest-metrics.is-two{grid-template-columns:minmax(0,1fr)}
  .dts-latest-metric{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 9px}
  .dts-latest-metric>strong{margin-top:0;font-size:12.5px}
  .dts-latest-metric .dts-mini-eyebrow{font-size:10.5px}
  .dts-latest-foot{font-size:10px}
  .dts-plot{height:118px;margin-top:12px}
  .dts-bars{gap:3px;padding:0 2px}
  .dts-bar{max-width:12px}
  .dts-rate-pill{font-size:11px}
  .dts-panel-empty{font-size:11px;padding:17px 11px;line-height:1.65}
  .dts-config-grid{gap:6px}
  .dts-metric-copy small{font-size:10px}
  .dts-state{padding:32px 15px}
  .dts-state-message{font-size:12px}
  .dts-banner{flex-wrap:wrap;gap:7px;font-size:11px;padding:9px 10px}
  .dts-banner-btn{margin-left:auto}
  .dts-footer{margin-top:17px}
}
/* ===== v2.2 — Obsidian Telemetry theme ===== */
.dts-page{
  --dts-bg:#edf1f7;
  --dts-card:#ffffff;
  --dts-surface:rgba(255,255,255,.76);
  --dts-surface-strong:#ffffff;
  --dts-border:rgba(15,35,66,.10);
  --dts-border-strong:rgba(15,35,66,.19);
  --dts-text:#0b172a;
  --dts-text2:#485b75;
  --dts-text3:#7a8aa1;
  --dts-accent:#2563eb;
  --dts-accent-2:#0e93a8;
  --dts-on-accent:#ffffff;
  --dts-track:rgba(15,35,66,.08);
  --dts-green:#0e9f78;
  --dts-green-ink:#07805f;
  --dts-glow:rgba(37,99,235,.16);
  --dts-grid:rgba(15,35,66,.035);
  --dts-aurora-1:rgba(59,130,246,.14);
  --dts-aurora-2:rgba(13,148,136,.10);
  --dts-shadow:0 22px 48px -34px rgba(15,35,66,.28);
  --dts-inset:inset 0 1px 0 rgba(255,255,255,.9);
  --dts-chip-bg:rgba(15,35,66,.045);
  position:relative;padding:24px 26px 18px;
  color:var(--dts-text);background-color:var(--dts-bg);
  background-image:
    radial-gradient(1100px 520px at 6% -12%,var(--dts-aurora-1),transparent 62%),
    radial-gradient(900px 480px at 98% -16%,var(--dts-aurora-2),transparent 58%),
    linear-gradient(var(--dts-grid) 1px,transparent 1px),
    linear-gradient(90deg,var(--dts-grid) 1px,transparent 1px);
  background-size:auto,auto,46px 46px,46px 46px;
  background-position:0 0,0 0,0 0,0 0;
}
body[data-ds-dark-theme] .dts-page,html[data-theme="dark"] .dts-page{
  --dts-bg:#050810;
  --dts-card:#0a111d;
  --dts-surface:rgba(10,17,30,.78);
  --dts-surface-strong:rgba(14,24,41,.92);
  --dts-border:rgba(130,170,255,.12);
  --dts-border-strong:rgba(130,170,255,.25);
  --dts-text:#edf3ff;
  --dts-text2:#9bacc7;
  --dts-text3:#6c7e9c;
  --dts-accent:#6aa8ff;
  --dts-accent-2:#5fe3d2;
  --dts-on-accent:#05111f;
  --dts-track:rgba(130,170,255,.10);
  --dts-green:#4ade9f;
  --dts-green-ink:#5fe8b0;
  --dts-glow:rgba(78,140,255,.22);
  --dts-grid:rgba(130,170,255,.05);
  --dts-aurora-1:rgba(37,99,235,.20);
  --dts-aurora-2:rgba(13,148,136,.11);
  --dts-shadow:0 26px 60px -36px rgba(0,0,0,.8);
  --dts-inset:inset 0 1px 0 rgba(255,255,255,.055);
  --dts-chip-bg:rgba(130,170,255,.065);
}
.dts-page .dts-card{position:relative;border:1px solid var(--dts-border);border-radius:15px;background:linear-gradient(158deg,var(--dts-surface-strong),var(--dts-surface));box-shadow:var(--dts-shadow),var(--dts-inset)}
.dts-page .dts-card::before{content:"";position:absolute;left:14px;right:14px;top:0;height:1px;background:linear-gradient(90deg,transparent,var(--dts-border-strong) 22%,var(--dts-border-strong) 78%,transparent);opacity:.62;pointer-events:none}
.dts-page .dts-dot{border-radius:2px}
.dts-page .dts-live-dot{width:5px;height:5px;border-radius:50%;background:var(--dts-green);box-shadow:0 0 0 3px color-mix(in srgb,var(--dts-green) 16%,transparent)}
.dts-page .dts-panel-head{gap:10px}
.dts-page .dts-panel-icon{width:26px;height:26px;border-radius:7px;border:1px solid var(--dts-border);background:var(--dts-chip-bg);color:var(--dts-accent-2)}
.dts-page .dts-panel-heading h2{font-size:12.5px;font-weight:620;letter-spacing:.005em}
.dts-page .dts-panel-heading p{margin-top:3px;color:var(--dts-text3);font-size:10.5px;line-height:1.55}

/* Header */
.dts-page .dts-header{align-items:flex-end;gap:16px 24px;padding-bottom:18px;border-bottom:1px solid var(--dts-border)}
.dts-brandline{display:flex;align-items:center;gap:9px;margin-bottom:11px}
.dts-brandmark{display:inline-flex;align-items:center;justify-content:center;width:23px;height:23px;flex:0 0 auto;border-radius:6px;border:1px solid var(--dts-border-strong);background:linear-gradient(145deg,var(--dts-surface-strong),var(--dts-surface));color:var(--dts-accent-2);box-shadow:var(--dts-inset)}
.dts-eyebrow{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;font-size:9.5px;font-weight:600;line-height:1;letter-spacing:.17em;color:var(--dts-text3);white-space:nowrap}
.dts-page .dts-header h1{font-size:clamp(25px,2vw,32px);line-height:1.2;font-weight:650;letter-spacing:-.02em;color:var(--dts-text)}
.dts-page .dts-header p{max-width:900px;margin-top:7px;color:var(--dts-text2);font-size:12.5px;line-height:1.65}
.dts-page .dts-actions{gap:8px}
.dts-page .dts-updated{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10.5px;color:var(--dts-text3)}
.dts-page .dts-lang{gap:2px;padding:3px;border:1px solid var(--dts-border);border-radius:8px;background:var(--dts-chip-bg)}
.dts-page .dts-lang-btn{padding:4px 10px;border-radius:5px;font-size:11px;font-weight:600;letter-spacing:.02em;color:var(--dts-text3)}
.dts-page .dts-lang-btn:hover{background:var(--dts-chip-bg);color:var(--dts-text)}
.dts-page .dts-lang-btn.is-active{background:var(--dts-text);color:var(--dts-bg)}
.dts-page .dts-btn{min-height:33px;padding:6px 12px;gap:6px;border:1px solid var(--dts-border);border-radius:8px;background:var(--dts-chip-bg);color:var(--dts-text2);font-size:11.5px;font-weight:560;line-height:1.4}
.dts-page .dts-btn:hover:not(:disabled){border-color:var(--dts-border-strong);background:var(--dts-surface-strong);color:var(--dts-text)}
.dts-page .dts-btn-primary{border-color:transparent;background:linear-gradient(120deg,var(--dts-accent),var(--dts-accent-2));color:var(--dts-on-accent);font-weight:650;box-shadow:0 10px 26px -14px var(--dts-glow)}
.dts-page .dts-refresh{background:var(--dts-chip-bg)}

/* KPI cards */
.dts-page .dts-kpi-grid{gap:12px;margin-top:18px}
.dts-page .dts-kpi{display:flex;flex-direction:column;overflow:hidden;padding:15px 16px 14px;border-radius:14px;background:linear-gradient(160deg,var(--dts-surface-strong),var(--dts-surface))}
.dts-page .dts-kpi::after{content:"";position:absolute;left:0;top:0;right:0;height:1px;background:linear-gradient(90deg,var(--kpi),transparent 62%);opacity:.9;pointer-events:none}
.dts-page .dts-kpi-orb{display:none!important}
.dts-page .dts-kpi-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:13px}
.dts-page .dts-kpi-icon{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:7px;color:var(--dts-text);background:color-mix(in srgb,var(--kpi) 14%,transparent);border:1px solid color-mix(in srgb,var(--kpi) 24%,transparent)}
.dts-page .dts-kpi-index{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:9.5px;font-weight:600;line-height:1;letter-spacing:.14em;color:var(--dts-text3)}
.dts-page .dts-kpi h2{margin:0;color:var(--dts-text2);font-size:11px;font-weight:560;line-height:1.4;letter-spacing:.015em}
.dts-page .dts-kpi-value{display:flex;align-items:baseline;flex-wrap:wrap;gap:3px 6px;margin-top:7px;color:var(--dts-text);font-size:clamp(22px,1.75vw,27px);font-weight:660;line-height:1.15;letter-spacing:-.025em;white-space:nowrap}
.dts-page .dts-kpi-value>strong{font:inherit;color:inherit}
.dts-page .dts-kpi-unit{margin-left:3px;color:var(--dts-text3);font-size:10.5px;font-weight:500;line-height:1.4;white-space:nowrap}
.dts-page .dts-kpi-note{margin-top:10px;padding-top:9px;border-top:1px solid var(--dts-border);color:var(--dts-text3);font-size:10.5px;line-height:1.55}

/* Controls */
.dts-page .dts-controls{margin-top:12px;padding:12px 16px;border-radius:13px}
.dts-page .dts-controls-main{gap:12px 16px;flex:1 1 540px}
.dts-page .dts-controls-head{gap:10px}
.dts-page .dts-controls-icon{width:30px;height:30px;border-radius:8px;border:1px solid var(--dts-border);background:var(--dts-chip-bg);color:var(--dts-accent-2)}
.dts-page .dts-controls-title{color:var(--dts-text);font-size:12.5px;font-weight:620}
.dts-page .dts-controls-sub{margin-top:2px!important;color:var(--dts-text3);font-size:10.5px;line-height:1.5}
.dts-page .dts-seg{gap:2px;padding:3px;border:1px solid var(--dts-border);border-radius:9px;background:var(--dts-chip-bg)}
.dts-page .dts-seg-btn{gap:5px;padding:5px 11px;border:0;border-radius:6px;background:transparent;color:var(--dts-text3);font-size:11px;font-weight:560;line-height:1.4}
.dts-page .dts-seg-btn:hover{background:var(--dts-chip-bg);color:var(--dts-text)}
.dts-page .dts-seg-btn.is-active{background:var(--dts-surface-strong);color:var(--dts-text);box-shadow:var(--dts-inset),0 1px 3px rgba(0,0,0,.16)}
.dts-page .dts-controls-msg,.dts-page .dts-controls-paused{font-size:10.5px;line-height:1.5}
.dts-page .dts-pause-btn{min-height:31px;border-radius:8px}

/* Forms */
.dts-page .dts-input,.dts-page .dts-select{height:32px;padding:0 10px;border:1px solid var(--dts-border);border-radius:8px;background:var(--dts-chip-bg);color:var(--dts-text);font-size:11.5px;line-height:1.4}
.dts-page .dts-select{padding-right:24px}
.dts-page .dts-input::placeholder{color:var(--dts-text3);opacity:.9}
.dts-page .dts-select:focus,.dts-page .dts-input:focus{border-color:var(--dts-accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--dts-accent) 16%,transparent)}
.dts-page .dts-rule-item{border-color:var(--dts-border);border-radius:8px;background:var(--dts-chip-bg)}
.dts-page .dts-rule-list{max-height:172px}
.dts-page .dts-pin-chip{border-radius:6px;background:var(--dts-chip-bg);border:1px solid var(--dts-border)}

/* Panel interiors */
.dts-page .dts-search{height:34px;margin-top:12px;border:1px solid var(--dts-border);border-radius:8px;background:var(--dts-chip-bg)}
.dts-page .dts-search:focus-within{border-color:var(--dts-accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--dts-accent) 15%,transparent)}
.dts-page .dts-session{padding:10px 11px 9px;border-radius:9px}
.dts-page .dts-session:hover{background:var(--dts-chip-bg)}
.dts-page .dts-session.is-selected{border-color:color-mix(in srgb,var(--dts-accent) 34%,transparent);background:color-mix(in srgb,var(--dts-accent) 10%,transparent);box-shadow:inset 2px 0 0 var(--dts-accent)}
.dts-page .dts-session-bar{height:3px;border-radius:2px;background:var(--dts-track)}
.dts-page .dts-session-bar>span{border-radius:2px}
.dts-page .dts-sessions-fill{border-top:1px solid var(--dts-border);margin-top:12px;padding-top:14px;background:none}
.dts-page .dts-fill-icon{border-radius:8px;background:var(--dts-chip-bg);border:1px solid var(--dts-border);color:var(--dts-accent-2)}
.dts-page .dts-fill-step{padding:8px 9px;border:1px solid var(--dts-border);border-radius:8px;background:var(--dts-chip-bg)}
.dts-page .dts-fill-num{color:var(--dts-accent-2);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.dts-page .dts-fill-tags span{border:1px solid var(--dts-border);border-radius:6px;background:var(--dts-chip-bg);color:var(--dts-text3)}
.dts-page .dts-quick-item{padding:9px 9px 8px;border:1px solid var(--dts-border);border-radius:8px;background:var(--dts-chip-bg)}
.dts-page .dts-quick-item dd{font-size:12.5px;font-weight:640}

/* Hero */
.dts-page .dts-hero{align-items:stretch;padding:22px 24px 18px;border-color:var(--dts-border);background:linear-gradient(135deg,color-mix(in srgb,var(--dts-green) 8%,var(--dts-surface-strong)),var(--dts-surface) 62%)}
.dts-page .dts-hero-main{display:flex;flex-direction:column;justify-content:center}
.dts-page .dts-hero-eyebrow{color:var(--dts-text2);font-size:10.5px;letter-spacing:.02em}
.dts-page .dts-hero-number{gap:5px 8px;margin-top:8px}
.dts-page .dts-hero-number>strong{font-size:clamp(30px,2.35vw,40px);line-height:1.12;font-weight:680;letter-spacing:-.035em;color:var(--dts-green-ink)}
.dts-page .dts-hero-unit{color:var(--dts-text2);font-size:12px;font-weight:500}
.dts-page .dts-hero-pill{margin-left:3px;padding:3px 7px;border:1px solid color-mix(in srgb,var(--dts-green) 30%,transparent);border-radius:5px;background:color-mix(in srgb,var(--dts-green) 13%,transparent);color:var(--dts-text);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:9.5px;font-weight:650;line-height:1.45;letter-spacing:.05em;text-transform:uppercase}
.dts-page .dts-hero-line{margin-top:9px;color:var(--dts-text2);font-size:11px;line-height:1.6}
.dts-page .dts-hero-stats{gap:0;max-width:640px;margin-top:14px;padding-top:11px;border-top:1px solid var(--dts-border)}
.dts-page .dts-hero-stat{padding:1px 14px;border:0;border-left:1px solid var(--dts-border);border-radius:0;background:transparent}
.dts-page .dts-hero-stat:first-child{padding-left:0;border-left:0}
.dts-page .dts-hero-stat>span{color:var(--dts-text3);font-size:10px;line-height:1.4;letter-spacing:.01em}
.dts-page .dts-hero-stat>strong{margin-top:3px;font-size:13.5px;font-weight:640;letter-spacing:-.01em;color:var(--dts-text)}
.dts-page .dts-hero-stat small{color:var(--dts-text3);font-size:9.5px;font-weight:450}
.dts-page .dts-chips{gap:5px;margin-top:12px}
.dts-page .dts-chip{padding:2px 7px;border:1px solid var(--dts-border);border-radius:5px;background:var(--dts-chip-bg);color:var(--dts-text2);font-size:10px;line-height:1.5}
.dts-page .dts-hero-ring{flex:0 0 min(38%,320px);min-width:240px;display:flex;align-items:center;justify-content:center}
.dts-page .dts-gauge{width:100%;display:flex;flex-direction:column;justify-content:center;padding:4px 0 4px 22px;border-left:1px solid var(--dts-border)}
.dts-gauge-head{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
.dts-gauge-label{color:var(--dts-text3);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:9.5px;font-weight:600;line-height:1.4;letter-spacing:.12em;text-transform:uppercase}
.dts-gauge-value{color:var(--dts-green-ink);font-size:29px;line-height:1;font-weight:690;letter-spacing:-.03em;font-variant-numeric:tabular-nums;white-space:nowrap}
.dts-gauge-track{position:relative;height:9px;margin-top:14px;border-radius:2px;background:var(--dts-track);overflow:hidden}
.dts-gauge-track::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0,transparent calc(10% - 1px),var(--dts-bg) calc(10% - 1px),var(--dts-bg) 10%);opacity:.55;pointer-events:none}
.dts-gauge-fill{display:block;height:100%;border-radius:2px;background:linear-gradient(90deg,var(--dts-green),var(--dts-accent-2))}
.dts-gauge-scale{display:flex;justify-content:space-between;margin-top:6px;color:var(--dts-text3);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:8.5px;font-weight:500;line-height:1;letter-spacing:.04em}
.dts-gauge-sub{margin-top:12px;color:var(--dts-text3);font-size:10.5px;line-height:1.6}

/* Breakdown & content cards */
.dts-page .dts-breakdown-title h1,.dts-page .dts-breakdown-title h2{font-weight:620}
.dts-page .dts-breakdown-title p{color:var(--dts-text3)}
.dts-page .dts-cat{padding:13px 14px 12px;border:1px solid var(--dts-border);border-radius:10px;background:var(--dts-chip-bg)}
.dts-page .dts-cat-icon{border-radius:7px}
.dts-page .dts-cat-value strong{font-weight:680;letter-spacing:-.02em}
.dts-page .dts-cat-bar{height:4px;border-radius:2px;background:var(--dts-track)}
.dts-page .dts-cat-bar>span{border-radius:2px}
.dts-page .dts-latest-highlight{padding:11px 12px;border:1px solid var(--dts-border);border-radius:9px;background:var(--dts-chip-bg)}
.dts-page .dts-latest-big strong{font-weight:680}
.dts-page .dts-latest-metrics .dts-latest-metric{border:1px solid var(--dts-border);border-radius:8px;background:var(--dts-chip-bg)}
.dts-page .dts-chart-foot{border-top:1px solid var(--dts-border)}
.dts-page .dts-table-card{flex:1 1 auto;display:flex;flex-direction:column}
.dts-page .dts-table-wrap{flex:1 1 auto;border:1px solid var(--dts-border);border-radius:9px;background:color-mix(in srgb,var(--dts-surface-strong) 52%,transparent)}
.dts-page .dts-table{height:100%}
.dts-page .dts-table th{padding:9px 8px;border-bottom:1px solid var(--dts-border);background:var(--dts-chip-bg);color:var(--dts-text3);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:9.5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}
.dts-page .dts-table td{padding:9px 8px;border-top:1px solid var(--dts-border);color:var(--dts-text2)}
.dts-page .dts-table tbody tr:hover td{background:var(--dts-chip-bg)}
.dts-page .dts-pager{margin-top:12px}
.dts-page .dts-pager-btn{border-radius:7px;min-height:28px;padding:4px 10px}
.dts-page .dts-pager-label{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10px;letter-spacing:.03em}

/* Global mix */
.dts-page .dts-global-hero{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;margin-top:13px;padding:13px 14px;border:1px solid var(--dts-border);border-radius:10px;background:var(--dts-chip-bg)}
.dts-page .dts-global-total{display:flex;flex-direction:column;gap:2px;min-width:0}
.dts-page .dts-global-kicker{color:var(--dts-text3);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:9px;font-weight:600;line-height:1.4;letter-spacing:.09em;text-transform:uppercase}
.dts-page .dts-global-total strong{color:var(--dts-text);font-size:30px;font-weight:680;line-height:1.08;letter-spacing:-.035em;white-space:nowrap}
.dts-page .dts-global-sub{margin-top:2px;color:var(--dts-text3);font-size:10px;line-height:1.45}
.dts-page .dts-global-rate{flex:0 0 auto;text-align:right}
.dts-page .dts-global-rate strong{display:block;color:var(--dts-green-ink);font-size:17px;font-weight:660;line-height:1.25}
.dts-page .dts-global-rate span{display:block;color:var(--dts-text3);font-size:9.5px;line-height:1.5}
.dts-page .dts-mixbar{display:flex;gap:2px;height:7px;margin-top:11px;border-radius:2px;overflow:hidden;background:var(--dts-track)}
.dts-page .dts-mixbar>span{display:block;height:100%;min-width:0}
.dts-page .dts-legend{gap:10px;margin-top:13px}
.dts-page .dts-legend li{gap:9px}
.dts-page .dts-legend li>.dts-dot{width:7px;height:7px;margin-top:5px}
.dts-page .dts-legend-name{color:var(--dts-text);font-size:11px;font-weight:550}
.dts-page .dts-legend-row strong{color:var(--dts-text2);font-size:10.5px}
.dts-page .dts-legend-sub{color:var(--dts-text3);font-size:10px}
.dts-page .dts-global-foot{gap:6px;margin-top:12px;padding-top:11px;border-top:1px solid var(--dts-border)}
.dts-page .dts-global-foot span{color:var(--dts-text3);font-size:9.5px}
.dts-page .dts-global-foot strong{color:var(--dts-text);font-size:11.5px;font-weight:640}
.dts-page .dts-rank-row{padding:6px 5px;border-radius:8px}
.dts-page .dts-rank-row:hover{background:var(--dts-chip-bg)}
.dts-page .dts-rank-no{width:20px;height:20px;border-radius:5px;background:var(--dts-chip-bg);border:1px solid var(--dts-border);color:var(--dts-text3);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:9.5px;font-weight:600}
.dts-page .dts-rank-no.is-top{border-color:color-mix(in srgb,var(--dts-accent) 34%,transparent);background:color-mix(in srgb,var(--dts-accent) 12%,transparent);color:var(--dts-accent)}
.dts-page .dts-fun-value strong{font-weight:680}

/* Bottom band */
.dts-page .dts-bottom-band.dts-bottom-rich{grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-top:14px;align-items:stretch}
.dts-page .dts-bottom-band.dts-bottom-rich>.dts-card{grid-column:auto!important;display:flex;flex-direction:column;min-width:0;height:100%}
.dts-page .dts-bottom-rich .dts-bill-stat,.dts-page .dts-bottom-rich .dts-recall-stat,.dts-page .dts-bottom-rich .dts-config-cell{padding:9px 10px;border:1px solid var(--dts-border);border-radius:8px;background:var(--dts-chip-bg)}
.dts-page .dts-bill-price{display:flex;align-items:center;gap:6px}
.dts-page .dts-bill-bars{flex:1 1 auto;align-items:flex-end}
.dts-page .dts-bottom-rich .dts-waste-row{gap:7px}
.dts-page .dts-bottom-rich .dts-waste-track{border-radius:2px;background:var(--dts-track)}
.dts-page .dts-bottom-rich .dts-waste-track>span{border-radius:2px}
.dts-page .dts-recall-row code{border-radius:4px;background:var(--dts-chip-bg);color:var(--dts-text2)}
.dts-page .dts-notes-list{flex:1 1 auto;justify-content:space-between}

/* States, banners, footer */
.dts-page .dts-legacy,.dts-page .dts-banner{gap:8px;padding:9px 12px;border:1px solid var(--dts-border);border-radius:9px;background:var(--dts-chip-bg);color:var(--dts-text2)}
.dts-page .dts-legacy{margin-top:14px}
.dts-page .dts-state{border:1px solid var(--dts-border);border-radius:15px;background:linear-gradient(158deg,var(--dts-surface-strong),var(--dts-surface));box-shadow:var(--dts-shadow),var(--dts-inset)}
.dts-page .dts-footer{margin-top:auto;padding-top:18px;border-top:1px solid var(--dts-border);color:var(--dts-text3)}
.dts-page .dts-footer strong{color:var(--dts-text3);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:9.5px;font-weight:500;letter-spacing:.04em}
.dts-page .dts-footer-mark{color:var(--dts-accent-2)}

/* Layout: wide 3 columns, right rail grows to match center; 4 cards incl. FunCard */
.dts-page .dts-workspace{grid-template-columns:300px minmax(0,1fr) 336px;gap:14px;margin-top:14px;align-items:stretch}
.dts-page .dts-col{gap:14px;min-width:0}
.dts-page .dts-left{display:flex;flex-direction:column}
.dts-page .dts-left .dts-sessions{flex:1 1 auto;min-height:0}
.dts-page .dts-right{display:flex;flex-direction:column}
.dts-page .dts-right .dts-fun{flex:1 1 auto;display:flex;flex-direction:column}
.dts-page .dts-right .dts-fun .dts-fun-list{flex:1 1 auto;justify-content:space-evenly;gap:12px;margin-top:10px}
.dts-page .dts-center>.dts-table-card{min-height:0}

/* v2.3 — real-usage calibration, session timeline, budget tuning */
.dts-detail-auto{display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border:1px solid rgba(123,92,255,.35);border-radius:999px;background:rgba(123,92,255,.1);color:#a995ff;font-weight:600}
.dts-usage{padding-bottom:14px}
.dts-usage-hero{display:flex;align-items:flex-end;justify-content:space-between;gap:10px;margin-top:12px}
.dts-usage-cal{display:flex;flex-direction:column;gap:5px;min-width:0}
.dts-usage-kicker{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:8.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--dts-text3)}
.dts-usage-cal strong{font-size:27px;line-height:1;font-weight:700;letter-spacing:-.03em;color:var(--dts-green-ink,#34d399);font-variant-numeric:tabular-nums}
.dts-usage-cal strong.is-empty{color:var(--dts-text3)}
.dts-usage-scope{flex:0 0 auto;padding:3px 7px;border:1px solid var(--dts-border);border-radius:999px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:8px;letter-spacing:.07em;color:var(--dts-text3);white-space:nowrap}
.dts-usage-note{margin-top:8px;color:var(--dts-text2);font-size:10.5px;line-height:1.65}
.dts-usage-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;margin-top:11px}
.dts-usage-cell{display:flex;flex-direction:column;gap:4px;padding:8px 9px;border:1px solid var(--dts-border);border-radius:8px;background:rgba(148,163,184,.035);min-width:0}
.dts-usage-cell-label{display:flex;align-items:center;gap:5px;font-size:9.5px;color:var(--dts-text3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dts-usage-cell strong{font-size:13px;font-weight:650;color:var(--dts-text);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dts-usage-cell strong small{font-size:8.5px;font-weight:500;color:var(--dts-text3)}
.dts-usage-foot{margin-top:9px;color:var(--dts-text3);font-size:9.5px;line-height:1.6}
.dts-timeline{margin-top:14px;padding-bottom:13px}
.dts-tl-summary{flex:0 0 auto;padding:3px 8px;border:1px solid var(--dts-border);border-radius:999px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:9px;color:var(--dts-text3);white-space:nowrap}
.dts-tl-scroll{overflow-x:auto;margin:12px -3px 0;padding:0 3px 4px;scrollbar-width:thin;scrollbar-color:rgba(148,163,184,.28) transparent}
.dts-tl-track{display:flex;align-items:stretch;gap:0;min-width:100%;padding-top:2px}
.dts-tl-item{position:relative;flex:1 0 104px;min-width:104px;max-width:200px;padding:12px 12px 9px;border-left:1px solid var(--dts-border);display:flex;flex-direction:column;gap:6px}
.dts-tl-item:first-child{border-left:0;padding-left:4px}
.dts-tl-rail{display:flex;align-items:center;gap:6px}
.dts-tl-dot{width:7px;height:7px;border-radius:50%;background:var(--dts-accent);box-shadow:0 0 0 3px rgba(91,124,255,.14);flex:0 0 auto}
.dts-tl-time{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:8.5px;color:var(--dts-text3);letter-spacing:.02em;white-space:nowrap}
.dts-tl-copy{display:flex;flex-direction:column;gap:3px;min-width:0}
.dts-tl-copy strong{font-size:11px;color:var(--dts-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:650}
.dts-tl-copy span{font-size:9.5px;color:var(--dts-text3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dts-tl-item.is-request .dts-tl-dot{background:var(--dts-green)}
.dts-tl-item.is-auto .dts-tl-dot{background:#9b8cff}
.dts-tl-item.is-budget .dts-tl-dot{background:var(--dts-amber)}
.dts-tl-item.is-budget .dts-tl-copy strong{color:var(--dts-amber)}
.dts-tl-item.is-peak .dts-tl-copy strong{color:var(--dts-green-ink,#34d399)}
.dts-tl-item.is-peak{background:linear-gradient(180deg,rgba(52,211,153,.06),transparent)}
.dts-tl-peak-tag{align-self:flex-start;font-style:normal;font-size:8px;line-height:1;padding:3px 6px;border-radius:999px;border:1px solid rgba(52,211,153,.35);color:var(--dts-green-ink,#34d399);white-space:nowrap}
.dts-tuning{margin-top:12px;padding:11px 11px 10px;border:1px solid var(--dts-border);border-radius:9px;background:rgba(148,163,184,.035)}
.dts-tuning-head{display:flex;flex-direction:column;gap:3px}
.dts-tuning-head strong{font-size:11.5px;font-weight:650;color:var(--dts-text)}
.dts-tuning-head span{font-size:9.5px;line-height:1.55;color:var(--dts-text3)}
.dts-tuning-row{display:grid;grid-template-columns:minmax(92px,1fr) minmax(90px,1fr) auto;gap:7px;align-items:end;margin-top:9px}
.dts-tuning-row label{display:flex;flex-direction:column;gap:4px;min-width:0;font-size:9px;color:var(--dts-text3)}
.dts-tuning-row .dts-input,.dts-tuning-row .dts-select{height:31px;min-height:31px;padding:0 7px;font-size:11px}
.dts-tuning-row .dts-btn{height:31px;min-height:31px;padding:0 9px;font-size:10.5px}
.dts-config-auto{margin-top:8px;font-size:10px;line-height:1.6;color:var(--dts-text2)}

@container (max-width:1560px){
  .dts-page{padding:22px 22px 18px}
  .dts-page .dts-workspace{grid-template-columns:290px minmax(0,1fr);grid-template-areas:"left center" "right right"}
  .dts-page .dts-right{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
  .dts-page .dts-right>*:last-child{grid-column:1/-1}
  .dts-page .dts-right .dts-fun{min-height:0}
  .dts-page .dts-right .dts-fun .dts-fun-list{justify-content:center}
  .dts-page .dts-bottom-band.dts-bottom-rich{grid-template-columns:repeat(3,minmax(0,1fr))}
  .dts-page .dts-kpi-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
}
@container (max-width:1150px){
  .dts-page .dts-workspace{grid-template-columns:minmax(0,1fr);grid-template-areas:"left" "center" "right"}
  .dts-page .dts-right{grid-template-columns:repeat(2,minmax(0,1fr))}
  .dts-page .dts-bottom-band.dts-bottom-rich{grid-template-columns:repeat(2,minmax(0,1fr))}
  .dts-page .dts-bottom-band.dts-bottom-rich>.dts-card,.dts-page .dts-bottom-band.dts-bottom-rich>*:last-child{grid-column:auto!important}
  .dts-page .dts-kpi-grid{grid-template-columns:repeat(3,minmax(0,1fr))}
}
@container (max-width:900px){
  .dts-page .dts-hero{flex-direction:column;align-items:stretch}
  .dts-page .dts-hero-ring{flex:0 0 auto;min-width:0;width:100%}
  .dts-page .dts-gauge{padding:13px 0 0;border-left:0;border-top:1px solid var(--dts-border)}
  .dts-page .dts-center-pair{grid-template-columns:minmax(0,1fr)}
  .dts-page .dts-right{grid-template-columns:minmax(0,1fr)}
}
@container (max-width:720px){
  .dts-page{padding:16px 13px 16px}
  .dts-page .dts-kpi-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
  .dts-page .dts-bottom-band.dts-bottom-rich{grid-template-columns:minmax(0,1fr)}
  .dts-page .dts-hero{padding:18px 15px 15px}
  .dts-page .dts-hero-number>strong{font-size:32px}
  .dts-page .dts-hero-ring{flex-basis:auto}
  .dts-page .dts-global-total strong{font-size:25px}
}
@container (max-width:480px){
  .dts-page{padding:14px 11px 15px}
  .dts-page .dts-header h1{font-size:23px}
  .dts-page .dts-kpi{padding:12px 11px 11px}
  .dts-page .dts-kpi-value{font-size:20px}
  .dts-page .dts-hero-stat{padding:1px 9px}
  .dts-page .dts-hero-stat>strong{font-size:12px}
  .dts-page .dts-btn{min-height:31px;padding:5px 9px;font-size:11px}
  .dts-page .dts-tuning-row{grid-template-columns:repeat(2,minmax(0,1fr))}
  .dts-page .dts-tuning-row .dts-btn{grid-column:1/-1}
}

@media (prefers-reduced-motion:reduce){
  .dts-page *,.dts-page *::before,.dts-page *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}
  .dts-spinner{border-top-color:var(--dts-accent)}
}
`;


    function RealUsageCard({ sessionUsage, overallUsage, lang, t }) {
      const pick = (value) => (value && typeof value === 'object' && asNumber(value.requests) > 0 ? value : null);
      const perSession = pick(sessionUsage);
      const u = perSession || pick(overallUsage);
      const requests = u ? asNumber(u.requests) : 0;
      const calibration = u ? asNumber(u.calibration) : 0;
      const ratio = calibration > 0 ? `${calibration.toFixed(2)}×` : '—';
      const dirKey = calibration > 1.1 ? 'usage.dirHigh' : (calibration < 0.9 ? 'usage.dirLow' : 'usage.dirEven');
      const cells = [
        { key: 'input', icon: 'inbox', color: COLORS.tools, label: t('usage.input'), value: fmt(u ? u.inputTokens : 0, lang), unit: 'Tokens' },
        { key: 'output', icon: 'spark', color: COLORS.dedupe, label: t('usage.output'), value: fmt(u ? u.outputTokens : 0, lang), unit: 'Tokens' },
        { key: 'cache', icon: 'layers', color: COLORS.results, label: t('usage.cache'), value: u ? fmtPct(asNumber(u.cacheHitPercent)) : '—', unit: '' },
        { key: 'samples', icon: 'pulse', color: COLORS.amber, label: t('usage.samples'), value: fmt(requests, lang), unit: t('unit.times') },
      ];
      return h('section', { className: 'dts-card dts-usage' },
        h(PanelHead, { icon: 'pulse', color: COLORS.amber, title: t('usage.title'), sub: t('usage.sub') }),
        h('div', { className: 'dts-usage-hero' },
          h('div', { className: 'dts-usage-cal' },
            h('span', { className: 'dts-usage-kicker' }, t('usage.calibration')),
            h('strong', { className: calibration > 0 ? '' : 'is-empty' }, ratio)),
          h('span', { className: 'dts-usage-scope' }, t(perSession ? 'usage.session' : 'usage.all'))),
        h('p', { className: 'dts-usage-note' },
          u && calibration > 0
            ? t('usage.calibrationNote', { ratio, dir: t(dirKey) })
            : t('usage.emptyNote')),
        h('div', { className: 'dts-usage-grid' },
          cells.map((cell) => h('div', { key: cell.key, className: 'dts-usage-cell' },
            h('span', { className: 'dts-usage-cell-label', style: { color: cell.color } }, h(Icon, { name: cell.icon, size: 13 }), cell.label),
            h('strong', null, cell.value, cell.unit ? h('small', null, ` ${cell.unit}`) : null)))),
        h('p', { className: 'dts-usage-foot' },
          t('usage.foot', { sent: fmt(u ? u.comparedSentTokens : 0, lang), actual: fmt(u ? u.inputTokens : 0, lang) })));
    }

    function fmtTimelineClock(ts, lang) {
      const date = new Date(asNumber(ts));
      if (!Number.isFinite(date.getTime())) return '';
      return date.toLocaleTimeString(localeOf(lang), { hour: '2-digit', minute: '2-digit', hour12: false });
    }

    function TimelineCard({ session, lang, t }) {
      const history = Array.isArray(session && session.history)
        ? session.history.filter((item) => item && typeof item === 'object')
        : [];
      const events = Array.isArray(session && session.events)
        ? session.events.filter((item) => item && typeof item === 'object')
        : [];
      const requestNodes = history.map((item, index) => ({
        kind: 'request', at: asNumber(item.at), key: `req-${index}-${asNumber(item.at)}`,
        savedPercent: asNumber(item.savedPercent), savedChars: asNumber(item.savedChars), usage: item.usage || null,
      })).filter((node) => node.at > 0);
      const eventNodes = events.map((item, index) => ({
        kind: ['auto', 'budget', 'preset', 'pause', 'rules', 'tools', 'recall', 'search'].includes(item.type) ? item.type : 'tools',
        at: asNumber(item.at), key: `evt-${index}-${asNumber(item.at)}`, detail: typeof item.detail === 'string' ? item.detail : '',
      })).filter((node) => node.at > 0);
      const best = requestNodes.reduce((max, node) => Math.max(max, node.savedPercent), 0);
      const nodes = [...requestNodes, ...eventNodes].sort((a, b) => a.at - b.at).slice(-16);
      const describe = (node) => {
        if (node.kind === 'request') {
          const hasUsage = node.usage && asNumber(node.usage.inputTokens) > 0;
          return {
            title: t('timeline.saved', { pct: fmtPct(node.savedPercent) }),
            sub: hasUsage
              ? t('timeline.real', { tokens: fmt(node.usage.inputTokens, lang) })
              : t('timeline.est', { chars: fmt(node.savedChars, lang) }),
            peak: requestNodes.length > 1 && best > 0 && node.savedPercent >= best - 0.001,
          };
        }
        const parts = node.detail.split(' · ');
        if (node.kind === 'auto') {
          const preset = ['auto', 'light', 'standard', 'aggressive'].includes(parts[0]) ? t(`controls.${parts[0]}`) : parts[0];
          const reason = parts[1] && ['small', 'medium', 'large', 'precise'].includes(parts[1]) ? t(`auto.reason.${parts[1]}`) : parts[1] || '';
          return {
            title: t('timeline.event.auto', { preset: preset || '—' }),
            sub: [reason, parts[2] ? fmt(asNumber(parts[2]), lang) + ' chars' : ''].filter(Boolean).join(' · '),
            peak: false,
          };
        }
        if (node.kind === 'preset') {
          return { title: t('timeline.event.preset'), sub: ['auto', 'light', 'standard', 'aggressive'].includes(node.detail) ? t(`controls.${node.detail}`) : node.detail, peak: false };
        }
        return { title: t(`timeline.event.${node.kind}`), sub: node.detail, peak: false };
      };
      return h('section', { className: 'dts-card dts-timeline' },
        h(PanelHead, {
          icon: 'pulse', color: COLORS.blue, title: t('timeline.title'), sub: t('timeline.sub'),
          action: nodes.length ? h('span', { className: 'dts-tl-summary' }, t('timeline.nodes', { count: fmt(nodes.length, lang) })) : null,
        }),
        nodes.length
          ? h('div', { className: 'dts-tl-scroll' },
            h('div', { className: 'dts-tl-track' }, nodes.map((node) => {
              const copy = describe(node);
              return h('div', {
                key: node.key, className: `dts-tl-item is-${node.kind}${copy.peak ? ' is-peak' : ''}`,
                title: `${fmtDateTime(node.at, lang)} · ${copy.title}${copy.sub ? ` · ${copy.sub}` : ''}`,
              },
              h('div', { className: 'dts-tl-rail' },
                h('span', { className: 'dts-tl-dot', 'aria-hidden': 'true' }),
                h('span', { className: 'dts-tl-time' }, fmtTimelineClock(node.at, lang))),
              h('div', { className: 'dts-tl-copy' },
                h('strong', null, copy.title),
                h('span', null, copy.sub)),
              copy.peak ? h('em', { className: 'dts-tl-peak-tag' }, t('timeline.peak')) : null);
            })))
          : h('p', { className: 'dts-panel-empty' }, t('timeline.empty')));
    }

    function Workbench({
      data, lang, t, loading, selectedId, onSelect, search, onSearch,
      controlBusy, controlMessage, controlError, onControl,
    }) {
      const now = Date.now();
      const sessions = Array.isArray(data.sessions)
        ? data.sessions.filter((session) => session && typeof session === 'object')
        : [];
      const base = emptyOverall();
      const rawOverall = data.overall && typeof data.overall === 'object' ? data.overall : {};
      const mergedCategories = {};
      for (const meta of CATEGORY_META) {
        const fallback = base.categories[meta.key];
        mergedCategories[meta.key] = { ...fallback, ...((rawOverall.categories && rawOverall.categories[meta.key]) || {}) };
      }
      const overall = {
        ...base, ...rawOverall, categories: mergedCategories,
        peakPercent: peakPercentOf(sessions),
      };
      const query = String(search || '').trim().toLowerCase();
      const filtered = query
        ? sessions.filter((session) => [cleanTitle(session, lang), session.title || '', session.id || '', modelLabel(session, lang)].join(' ').toLowerCase().includes(query))
        : sessions;
      const selected = sessions.find((session) => String(session.id || '') === selectedId) || sessions[0];
      const selectedKey = String(selected.id || '');
      const actions = asNumber(overall.compactedResults) + asNumber(overall.dedupedResults);
      const kpis = [
        {
          key: 'saved', icon: 'coins', color: COLORS.results, label: t('kpi.saved.label'), value: fmt(overall.savedTokens, lang), unit: 'Tokens',
          note: t('kpi.saved.note', { chars: fmt(overall.savedChars, lang), requests: fmt(overall.requests, lang) }),
        },
        {
          key: 'rate', icon: 'gauge', color: COLORS.dedupe, label: t('kpi.rate.label'), value: fmtPct(overall.savedPercent), unit: '',
          note: t('kpi.rate.note', { saved: fmt(overall.savedChars, lang), base: fmt(overall.baseChars, lang) }),
        },
        {
          key: 'before', icon: 'layers', color: COLORS.tools, label: t('kpi.before.label'), value: fmt(overall.baseTokens, lang), unit: 'Tokens',
          note: t('kpi.before.note'),
        },
        {
          key: 'after', icon: 'inbox', color: COLORS.amber, label: t('kpi.after.label'), value: fmt(overall.sentTokens, lang), unit: 'Tokens',
          note: t('kpi.after.note', { tokens: fmt(overall.savedTokens, lang) }),
        },
        {
          key: 'sessions', icon: 'list', color: COLORS.results, label: t('kpi.sessions.label'), value: fmt(sessions.length, lang), unit: t('unit.sessions'),
          note: t('kpi.sessions.note'),
        },
        {
          key: 'actions', icon: 'bolt', color: COLORS.blue, label: t('kpi.actions.label'), value: fmt(actions, lang), unit: t('unit.actions'),
          note: t('kpi.actions.note', { results: fmt(overall.compactedResults, lang), dedupe: fmt(overall.dedupedResults, lang) }),
        },
      ];
      return h(React.Fragment, null,
        h('div', { className: 'dts-kpi-grid', 'aria-busy': loading ? 'true' : 'false' },
          kpis.map(({ key, ...kpi }, index) => h(KpiCard, { key, index: index + 1, ...kpi }))),
        h(ControlBar, {
          config: data.config, t, session: selected, busy: controlBusy, message: controlMessage,
          error: controlError, onControl, onRefresh: null,
        }),
        h('div', { className: 'dts-workspace' },
          h(SidebarColumn, {
            sessions, filtered, selectedId: selectedKey, onSelect, search, onSearch, lang, t, overall,
            generatedAt: data.generatedAt, now,
          }),
          h('main', { className: 'dts-col dts-center', id: 'dts-detail' },
            h(SessionDetail, { session: selected, lang, t, now }),
            h('div', { className: 'dts-center-pair' },
              h(LatestSection, { session: selected, lang, t }),
              h(TrendSection, { session: selected, lang, t })),
            h(TimelineCard, { session: selected, lang, t }),
            h(RequestsTable, { session: selected, lang, t, totalRequests: overall.requests })),
          h('aside', { className: 'dts-col dts-right', 'aria-label': t('appTitle') },
            h(GlobalMixCard, { overall, sessionCount: sessions.length, lang, t }),
            h(KeyMetricsCard, { overall, sessionCount: sessions.length, lang, t }),
            h(RankingCard, { sessions, onSelect, lang, t }),
            h(FunCard, { overall, lang, t }),
            h(RealUsageCard, { sessionUsage: selected && selected.usage, overallUsage: data.usage, lang, t }))),
        h('div', { className: 'dts-bottom-band dts-bottom-rich' },
          h(BillCard, { daily: data.daily, overall, lang, t }),
          h(WasteCard, { topWaste: data.topWaste, lang, t }),
          h(RecallCard, { overall, topRecalled: data.topRecalled, lang, t }),
          h(RulesCard, { config: data.config, t, busy: controlBusy, onControl }),
          h(ConfigCard, { config: data.config, session: selected, lang, t, busy: controlBusy, onControl }),
          h(NotesCard, { t })));
    }

    function Dashboard({ lang, t, onLanguage }) {
      const [data, setData] = useState(null);
      const [loading, setLoading] = useState(true);
      const [error, setError] = useState(null);
      const [refreshError, setRefreshError] = useState(null);
      const [selectedId, setSelectedId] = useState('');
      const [search, setSearch] = useState('');
      const [controlBusy, setControlBusy] = useState(false);
      const [controlMessage, setControlMessage] = useState('');
      const [controlError, setControlError] = useState('');
      const dataRef = useRef(null);
      const abortRef = useRef(null);
      const seqRef = useRef(0);
      const cancelledRef = useRef(false);
      const inFlightRef = useRef(false);
      const mountedEffectRef = useRef(false);

      const load = useCallback(async () => {
        if (cancelledRef.current) return;
        const id = ++seqRef.current;
        if (abortRef.current) {
          try { abortRef.current.abort(); } catch (err) { /* already settled */ }
        }
        const controller = new AbortController();
        abortRef.current = controller;
        inFlightRef.current = true;
        setLoading(true);
        if (!dataRef.current) setError(null);
        let timedOut = false;
        const timer = setTimeout(() => {
          timedOut = true;
          try { controller.abort(); } catch (err) { /* already settled */ }
        }, FETCH_TIMEOUT_MS);
        try {
          const json = await requestStats(controller.signal);
          if (cancelledRef.current || seqRef.current !== id) return;
          dataRef.current = json;
          setData(json);
          setError(null);
          setRefreshError(null);
        } catch (err) {
          if (cancelledRef.current || seqRef.current !== id) return;
          const info = errorFromException(err, timedOut);
          if (dataRef.current) setRefreshError(info);
          else {
            setError(info);
            setData(null);
          }
        } finally {
          clearTimeout(timer);
          if (seqRef.current === id) {
            inFlightRef.current = false;
            if (abortRef.current === controller) abortRef.current = null;
            if (!cancelledRef.current) setLoading(false);
          }
        }
      }, []);

      const onControl = useCallback(async (action, payload = {}) => {
        if (cancelledRef.current) return false;
        setControlBusy(true);
        setControlMessage('');
        setControlError('');
        try {
          const next = await postControl({ action, ...payload });
          if (cancelledRef.current) return false;
          if (next) {
            dataRef.current = next;
            setData(next);
            setError(null);
            setRefreshError(null);
          } else {
            await load();
          }
          setControlMessage(t('controls.saved'));
          return true;
        } catch (err) {
          if (!cancelledRef.current) setControlError(err && err.message ? String(err.message) : 'Error');
          return false;
        } finally {
          if (!cancelledRef.current) setControlBusy(false);
        }
      }, [load, t]);

      useEffect(() => {
        cancelledRef.current = false;
        load();
        const interval = setInterval(() => {
          if (!cancelledRef.current && !inFlightRef.current) load();
        }, REFRESH_INTERVAL_MS);
        return () => {
          cancelledRef.current = true;
          clearInterval(interval);
          seqRef.current += 1;
          inFlightRef.current = false;
          if (abortRef.current) {
            try { abortRef.current.abort(); } catch (err) { /* already settled */ }
            abortRef.current = null;
          }
        };
      }, [load]);

      const sessions = data && Array.isArray(data.sessions)
        ? data.sessions.filter((session) => session && typeof session === 'object')
        : [];
      const generatedAt = data ? data.generatedAt : undefined;
      const version = data && data.version ? String(data.version) : '2.3.0';
      const controlRequest = useCallback((body) => body && onControl(body.action, body), [onControl]);
      const footer = h('footer', { className: 'dts-footer' },
        h('span', { className: 'dts-footer-mark', 'aria-hidden': 'true' }, h(Icon, { name: 'shield', size: 14 })),
        h('div', null,
          h('strong', null, t('footer.product', { version })),
          h('span', null, t('footer.note'))));
      const header = h(Header, {
        lang, onLanguage, loading, onRefresh: load, canExport: canExportJson() && !!data,
        onExport: () => exportJsonFile(dataRef.current), generatedAt, t,
      });
      const legacyBanner = data && data.legacy
        ? h('div', { className: 'dts-legacy', role: 'status' },
          h(Icon, { name: 'book', size: 16 }),
          h('span', null, t('legacy.notice')))
        : null;
      const refreshBanner = data && refreshError
        ? h('div', { className: 'dts-banner', role: 'alert' },
          h(Icon, { name: 'pulse', size: 16 }),
          h('span', null, t('error.banner', { message: formatError(refreshError, lang) })),
          h('button', {
            type: 'button', className: 'dts-btn dts-banner-btn', onClick: load, disabled: loading,
            'aria-label': t('error.retryAgainAria'),
          }, t('error.retryAgain')))
        : null;
      let body;
      if (!data && loading) {
        body = h(LoadingState, { t });
      } else if (!data && error) {
        body = h(ErrorState, { message: formatError(error, lang), onRetry: load, loading, t });
      } else if (!data) {
        body = h(EmptyState, { onRefresh: load, loading, t });
      } else if (!sessions.length) {
        body = h(React.Fragment, null, legacyBanner, refreshBanner, h(EmptyState, { onRefresh: load, loading, t }));
      } else {
        body = h(React.Fragment, null,
          legacyBanner, refreshBanner,
          loading ? h('div', { className: 'dts-inline-loading', role: 'status', 'aria-live': 'polite' },
            h('span', { className: 'dts-spinner dts-spinner-sm', 'aria-hidden': 'true' }), t('refreshing')) : null,
          h(Workbench, {
            data, lang, t, loading, selectedId, onSelect: setSelectedId, search, onSearch: setSearch,
            controlBusy, controlMessage, controlError, onControl: controlRequest, onRefresh: load,
          }));
      }
      return h('div', { className: 'dts-shell' },
        h('div', { className: 'dts-page', lang: lang === 'en' ? 'en' : 'zh-CN' }, header, body, footer));
    }

    function SavingsPage() {
      const [lang, setLang] = useState(readStoredLanguage);
      const t = useCallback((key, vars) => translate(lang, key, vars), [lang]);
      const onLanguage = useCallback((next) => {
        const language = next === 'en' ? 'en' : 'zh';
        storeLanguage(language);
        setLang(language);
      }, []);
      return h(React.Fragment, null,
        h('style', { dangerouslySetInnerHTML: { __html: CSS } }),
        h(Dashboard, { lang, t, onLanguage }));
    }

    const initialLanguages = { sidebar: detectLanguage() };

    function apply(ctx) {
      ctx.slots.inject('sidebar.panellist', () => {
        ctx.slots.register({
          name: 'sidebar.panellist', id: 'token-saver', order: 2,
          label: translate(initialLanguages.sidebar, 'sidebarLabel'),
        }, function TokenSaverSidebarIcon() {
          return h('svg', {
            width: '1em', height: '1em', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
            strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
          },
          h('path', { d: 'M12 3v18' }),
          h('path', { d: 'M16.5 7.5c-.8-1.4-2.4-2.2-4.5-2.2-2.6 0-4.5 1.3-4.5 3.3 0 1.9 1.5 2.7 4.4 3.2 3.2.6 4.9 1.4 4.9 3.5 0 2.1-2 3.5-4.8 3.5-2.3 0-4-1-4.9-2.7' }),
          h('path', { d: 'M9 21h6' }));
        });
      });
      ctx.slots.inject('main', () => {
        ctx.slots.register({ name: 'main', key: 'token-saver' }, SavingsPage);
      });
      return {
        name: 'dsh-token-saver-client',
        version: '2.3.0',
        components: { SavingsPage },
      };
    }

    return {
      inject: ['slots'],
      apply,
      // Pure helpers for the dependency-free regression suite; not part of the host contract.
      __testing: {
        STRINGS, MESSAGES, LANGS, CATEGORY_META, COLORS, API_URL, REFRESH_INTERVAL_MS, FETCH_TIMEOUT_MS, LANG_STORAGE_KEY,
        emptyOverall, detectLanguage, readStoredLanguage, storeLanguage, translate,
        asNumber, fmt, fmtPct, compact, fmtDateTime, fmtClock, fmtFullDateTime, relativeTime, barColor,
        shortId, cleanTitle, modelLabel, latestOf, peakPercentOf, dedupOf, dedupeCountText, splitResultSavings, configFlags,
        normalizeTotals, normalizeRequest, normalizeSession, normalizePayload,
        buildExportFilename, canExportJson, exportJsonFile, formatError, errorFromException,
        SavingsPage, Dashboard, Workbench, RulesCard, ControlBar, ConfigCard, RealUsageCard, TimelineCard, fmtTimelineClock, apply,
      },
    };
  },
});
