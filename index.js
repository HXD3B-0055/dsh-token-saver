/**
 * DSH Token Saver host plugin (v2.1).
 *
 * Real, request-observed and reversible savings:
 *  - agent/pre-step applies the official compaction/prune + surface replace
 *    pattern to already-stored tool/result events (long-result tiers, exact
 *    duplicate tombstones). Original events remain append-only and refs can be
 *    recovered from session history after a restart.
 *  - tools/post-execute never edits result content. It only applies the
 *    token_saver load/unload tool-group restriction before the tool returns.
 *  - llm/stream is read-only: it calls next(options) unchanged and records only
 *    what the actual request contains (visible result markers + hidden schemas).
 *  - v2.1 adds three saving presets, per-session pause, user rules (never /
 *    always compact), recall search with usage accounting, and daily stats.
 *  - Tool-call arguments and reasoning are not rewritten in v2; legacy v1
 *    simulated figures remain quarantined.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

export const name = 'token-saver';
export const inject = ['tools'];

const DEFAULTS = {
  enabled: true,
  preset: 'auto',
  hideToolGroups: true,
  compactResults: true,
  compactArgs: true,
  stripIdleReasoning: true,
  autoActivate: true,
  oldThreshold: 1800,
  oldHead: 480,
  oldTail: 170,
  recentThreshold: 3000,
  recentHead: 800,
  recentTail: 280,
  currentThreshold: 6000,
  currentHead: 2000,
  currentTail: 700,
  argsMinChars: 1000,
  argsHead: 320,
  argsTail: 100,
  jsonMinifyThreshold: 1500,
  maxRecallChars: 3000,
  dedupeResults: true,
  groupMcpServers: true,
  neverHideTools: [],
  rules: [],
  maxShrinkPercent: 65,
  reserveRecentTurns: 1,
};

const PRESET_NAMES = ['auto', 'light', 'standard', 'aggressive'];
const PRESET_KEYS = [
  'oldThreshold', 'oldHead', 'oldTail',
  'recentThreshold', 'recentHead', 'recentTail',
  'currentThreshold', 'currentHead', 'currentTail',
  'argsMinChars', 'argsHead', 'argsTail',
  'jsonMinifyThreshold', 'dedupeResults', 'maxShrinkPercent', 'reserveRecentTurns',
];
const PRESETS = {
  light: {
    oldThreshold: 5000, oldHead: 1200, oldTail: 400,
    recentThreshold: 8000, recentHead: 1800, recentTail: 600,
    currentThreshold: 16000, currentHead: 4000, currentTail: 1200,
    argsMinChars: 3000, argsHead: 600, argsTail: 180,
    jsonMinifyThreshold: 4000, dedupeResults: false,
    maxShrinkPercent: 50, reserveRecentTurns: 2,
  },
  standard: Object.fromEntries(PRESET_KEYS.map((key) => [key, DEFAULTS[key]])),
  aggressive: {
    oldThreshold: 900, oldHead: 240, oldTail: 90,
    recentThreshold: 1500, recentHead: 420, recentTail: 150,
    currentThreshold: 3000, currentHead: 1000, currentTail: 350,
    argsMinChars: 600, argsHead: 200, argsTail: 60,
    jsonMinifyThreshold: 800, dedupeResults: true,
    maxShrinkPercent: 85, reserveRecentTurns: 1,
  },
};

const RULE_MODES = new Set(['never', 'always']);
const RULE_TARGETS = new Set(['tool', 'text', 'regex']);
const MAX_RULES = 50;
const MAX_RULE_VALUE = 200;
const MAX_NEVER_HIDE = 30;
const MAX_NEVER_HIDE_PATTERN = 128;

function normalizeNeverHideTools(raw) {
  const source = Array.isArray(raw) ? raw : (typeof raw === 'string' ? raw.split(/[\n,，]+/) : []);
  const out = [];
  const seen = new Set();
  for (const item of source) {
    if (typeof item !== 'string') continue;
    const pattern = item.trim().slice(0, MAX_NEVER_HIDE_PATTERN);
    if (!pattern) continue;
    const key = pattern.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(pattern);
    if (out.length >= MAX_NEVER_HIDE) break;
  }
  return out;
}

function globMatches(toolName, pattern) {
  let source = '';
  for (const char of pattern) {
    if (char === '*') source += '.*';
    else source += char.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  }
  try { return new RegExp(`^${source}$`, 'i').test(toolName); } catch { return false; }
}

function normalizeRules(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    const mode = typeof item.mode === 'string' ? item.mode : '';
    const target = typeof item.target === 'string' ? item.target : '';
    const value = typeof item.value === 'string' ? item.value.trim().slice(0, MAX_RULE_VALUE) : '';
    if (!RULE_MODES.has(mode) || !RULE_TARGETS.has(target) || !value) continue;
    if (target === 'regex') {
      try { new RegExp(value, 'i'); } catch { continue; }
    }
    const key = `${mode}:${target}:${value.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const rawId = typeof item.id === 'string' && /^[a-zA-Z0-9_-]{1,24}$/.test(item.id) ? item.id : '';
    out.push({ id: rawId || `r-${hashText(key)}`, mode, target, value, enabled: item.enabled !== false });
    if (out.length >= MAX_RULES) break;
  }
  return out;
}

function ruleDecision(cfg, toolName, text) {
  const rules = Array.isArray(cfg?.rules) ? cfg.rules : [];
  let always = false;
  for (const rule of rules) {
    if (!rule || rule.enabled === false || !rule.value) continue;
    const needle = rule.value.toLowerCase();
    let hit = false;
    if (rule.target === 'tool') {
      hit = !!toolName && toolName.toLowerCase() === needle;
    } else if (rule.target === 'text') {
      hit = typeof text === 'string' && text.toLowerCase().includes(needle);
    } else if (rule.target === 'regex') {
      try { hit = typeof text === 'string' && new RegExp(rule.value, 'i').test(text); } catch { hit = false; }
    }
    if (!hit) continue;
    if (rule.mode === 'never') return 'never';
    if (rule.mode === 'always') always = true;
  }
  return always ? 'always' : '';
}

function applyPresetToConfig(cfg, preset) {
  if (!cfg || (preset !== 'auto' && !PRESETS[preset])) return false;
  const base = preset === 'auto' ? PRESETS.standard : PRESETS[preset];
  for (const key of PRESET_KEYS) cfg[key] = base[key];
  cfg.preset = preset;
  return true;
}

function clampConfig(out) {
  out.maxRecallChars = Math.max(200, Math.min(3500, out.maxRecallChars));
  out.maxShrinkPercent = Math.max(10, Math.min(95, Math.round(Number(out.maxShrinkPercent) || 65)));
  out.reserveRecentTurns = Math.max(0, Math.min(5, Math.floor(Number(out.reserveRecentTurns) || 0)));
  out.oldThreshold = Math.max(500, out.oldThreshold);
  out.recentThreshold = Math.max(600, out.recentThreshold);
  out.currentThreshold = Math.max(1000, out.currentThreshold);
  out.argsMinChars = Math.max(300, out.argsMinChars);
  out.argsHead = Math.min(out.argsHead, Math.floor(out.argsMinChars * 0.6));
  out.argsTail = Math.min(out.argsTail, Math.floor(out.argsMinChars * 0.3));
  out.oldHead = Math.max(80, Math.min(out.oldHead, Math.floor(out.oldThreshold * 0.6)));
  out.oldTail = Math.max(30, Math.min(out.oldTail, Math.floor(out.oldThreshold * 0.3)));
  out.recentHead = Math.max(120, Math.min(out.recentHead, Math.floor(out.recentThreshold * 0.6)));
  out.recentTail = Math.max(40, Math.min(out.recentTail, Math.floor(out.recentThreshold * 0.3)));
  out.currentHead = Math.max(200, Math.min(out.currentHead, Math.floor(out.currentThreshold * 0.6)));
  out.currentTail = Math.max(60, Math.min(out.currentTail, Math.floor(out.currentThreshold * 0.3)));
  return out;
}

function normalizeConfig(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  const preset = typeof input.preset === 'string' && PRESET_NAMES.includes(input.preset) ? input.preset : 'auto';
  const base = preset === 'auto' ? PRESETS.standard : PRESETS[preset];
  const out = { ...DEFAULTS, ...base, preset, rules: [], neverHideTools: [] };
  for (const [key, fallback] of Object.entries(DEFAULTS)) {
    if (key === 'preset' || key === 'rules' || key === 'neverHideTools') continue;
    const value = input[key];
    if (typeof fallback === 'boolean') {
      if (typeof value === 'boolean') out[key] = value;
    } else if (typeof value === 'number') {
      if (key === 'reserveRecentTurns') {
        if (Number.isFinite(value)) out[key] = Math.max(0, Math.floor(value));
      } else if (Number.isFinite(value) && value >= 1) out[key] = Math.floor(value);
    }
  }
  out.preset = preset;
  out.rules = normalizeRules(input.rules);
  out.neverHideTools = normalizeNeverHideTools(input.neverHideTools);
  return clampConfig(out);
}

const ANIMATION_RE = /\x1b\[[0-?]*[ -/]*[@-~]/g;
const VISION_NAME = 'read_image';

const CORE_TOOLS = new Set([
  'token_saver', VISION_NAME, 'write', 'edit', 'apply_patch',
  'ops_bash', 'ops_discover_tools', 'ops_glob', 'ops_grep', 'ops_inspect_local_file', 'ops_status',
  'read', 'glob', 'grep',
  'compress', 'decompress', 'search_context',
  'web_search', 'web_fetch',
  'present', 'ask_user_question', 'skill', 'cordis_inspect', 'load_workspace_dependencies',
]);

// QQ bridge tools are used by QQ sessions whose user prompt rarely mentions QQ,
// so they must never depend on keyword-based group activation. Prefix matching
// covers both mcp__snowluma__* and mcp__snowluma-host__*.
const ALWAYS_VISIBLE_PREFIXES = ['mcp__snowluma'];
function isAlwaysVisibleTool(toolName, config) {
  if (typeof toolName !== 'string') return false;
  if (CORE_TOOLS.has(toolName) || ALWAYS_VISIBLE_PREFIXES.some((prefix) => toolName.startsWith(prefix))) return true;
  const patterns = Array.isArray(config?.neverHideTools) ? config.neverHideTools : [];
  return patterns.some((pattern) => globMatches(toolName, pattern));
}

// A tool may only be hidden when its group matches. Unknown/new tools stay visible.
const GROUPS = [
  {
    id: 'cua', label: '桌面操作',
    match: (n) => n === 'cua_run_code',
    hint: /cua_run_code|cua|computer[-_ ]?use|桌面操作|操控电脑|操作(?:桌面|窗口|应用)|截屏|截图|鼠标|键盘|点击.{0,8}(?:按钮|图标|输入框)|打开.{0,6}(?:应用|软件|程序)/i,
  },
  {
    id: 'subagent', label: '子智能体',
    match: (n) => ['subagent', 'subagent_fork', 'send_message', 'list_agents', 'list_subagent_models', 'wait_agent'].includes(n),
    hint: /子智能体|子\s*agent|subagent|并行(?:处理|推进|执行|拆分)?|拆分任务|多智能体|子任务|子代理|委派|delegate/i,
  },
  {
    id: 'acp', label: '上下文高级工具',
    match: (n) => ['acp_status', 'acp_cache', 'acp_read_original_image'].includes(n),
    hint: /acp_|acp|缓存命中|原图|上下文(?:状态|压缩|统计|缓存)|省\s*token|节省.{0,4}token/i,
  },
  {
    id: 'goals', label: '目标 / 待办',
    match: (n) => ['create_goal', 'get_goal', 'update_goal', 'todo_write'].includes(n),
    hint: /目标|goal|待办|todo|计划清单|任务清单|长期任务/i,
  },
  {
    id: 'jobs', label: '后台任务',
    match: (n) => ['job_list', 'job_output', 'job_kill'].includes(n),
    hint: /后台任务|后台作业|后台运行|作业|job_|job\b|输出日志|任务输出/i,
  },
  {
    id: 'vision', label: '看图 / OCR / 截图',
    match: (n) => n.startsWith('vision_'),
    hint: /看图|识图|识别图|ocr|图片里|截图|照片里|视觉|vision_/i,
  },
  {
    id: 'imagegen', label: '生图 / 改图 / 画布',
    match: (n) => ['generate_image', 'generate_images', 'edit_image', 'decompose_image_layers', 'find_inspiration', 'canvas_state', 'view_canvas'].includes(n),
    hint: /生图|画一|画个|画张|画幅|画图|配图|海报|头像|壁纸|修图|p图|改图|插画|编辑.{0,6}图|生成.{0,6}图|图片.{0,4}(?:改|编辑|生成)|canvas|画布/i,
  },
  {
    id: 'ai', label: '本机 AI 网关',
    match: (n) => n.startsWith('mcp__ai-gateway__'),
    hint: /配音|语音|转写|转录|字幕|成课|视频.{0,4}课|写稿|本地模型|ai-gateway|gen_image|speak|transcribe|video_to_course/i,
  },
  {
    id: 'schedule', label: '定时任务',
    match: (n) => n.startsWith('schedule_'),
    hint: /定时|计划任务|每天|每周|每月|提醒|闹钟|rrule|schedule|自动执行/i,
  },
  {
    id: 'plugin', label: '插件管理',
    match: (n) => n === 'plugin_manager' || n === 'plugin_market',
    hint: /插件|plugin/i,
  },
  {
    id: 'workflow', label: '工作流',
    match: (n) => n === 'workflow',
    hint: /workflow|工作流/i,
  },
  {
    id: 'meme', label: '梗维基',
    match: (n) => n === 'search_meme_wiki' || n === 'feedback_meme_wiki',
    hint: /什么梗|这个梗|黑话|网络用语|meme|梗维基|缩略语/i,
  },
  {
    id: 'mcpres', label: 'MCP 资源',
    match: (n) => n === 'read_mcp_resource' || n === 'list_mcp_resources' || n === 'list_mcp_resource_templates',
    hint: /mcp.{0,6}资源|资源模板|mcp resource/i,
  },
  {
    id: 'purge', label: 'Prompt 清洗',
    match: (n) => n.startsWith('purge_'),
    hint: /purge|指令权威性|提示词清洗/i,
  },
  {
    id: 'worktree', label: 'Git 工作树',
    match: (n) => n === 'enter_worktree' || n === 'exit_worktree',
    hint: /worktree|工作树/i,
  },
  {
    id: 'remote', label: '远程主机',
    match: (n) => n === 'remote_list_hosts',
    hint: /远程主机|remote_list_hosts/i,
  },
  {
    id: 'webmcp', label: 'Web MCP（与原生搜索重复）',
    match: (n) => n.startsWith('mcp__web-search-safe__'),
    hint: /$^/,
  },
];

const MCP_TOOL_RE = /^mcp__(.+?)__(.+)$/;
const MCP_SAFE_RE = /^[A-Za-z0-9._-]$/;
const REGEX_SPECIAL_RE = /[.*+?^${}()|[\]\\]/g;

function parseMcpTool(toolName) {
  if (typeof toolName !== 'string') return null;
  const match = MCP_TOOL_RE.exec(toolName);
  if (!match || !match[1] || !match[2]) return null;
  return { server: match[1], tool: match[2] };
}

// Injective, shell/URL-safe ID escaping: safe ASCII stays readable, every
// other UTF-16 code unit becomes ~<hex>;. The separator is never emitted raw.
function escapeMcpServer(server) {
  let out = '';
  for (let i = 0; i < server.length; i++) {
    const ch = server[i];
    if (MCP_SAFE_RE.test(ch)) out += ch;
    else out += `~${server.charCodeAt(i).toString(16)};`;
  }
  return out;
}

function displayMcpServer(server) {
  let out = '';
  for (let i = 0; i < server.length && out.length < 48; i++) {
    const code = server.charCodeAt(i);
    out += code < 32 || code === 127 ? '?' : server[i];
  }
  return out || 'unknown';
}

function mcpGroupId(server) {
  const escaped = escapeMcpServer(server);
  const bounded = escaped.length > 96 ? `${escaped.slice(0, 86)}~h${hashText(server)}` : escaped;
  return `mcp:${bounded}`;
}

function dynamicGroupForTool(toolName) {
  const parsed = parseMcpTool(toolName);
  if (!parsed) return null;
  return {
    id: mcpGroupId(parsed.server),
    label: `MCP · ${displayMcpServer(parsed.server)}`,
    server: parsed.server,
    dynamic: true,
  };
}

// Always-visible tools (core + QQ/snowluma bridge) are never grouped. Static
// groups otherwise win; only unmatched mcp__<server>__<tool> names are dynamic.
function groupFor(toolName, config) {
  if (typeof toolName !== 'string' || isAlwaysVisibleTool(toolName, config)) return null;
  for (const group of GROUPS) {
    if (group.match(toolName)) return group.id;
  }
  if (!config || config.groupMcpServers !== false) {
    const dynamic = dynamicGroupForTool(toolName);
    if (dynamic) return dynamic.id;
  }
  return null;
}

function groupListForState(state, config) {
  const dynamic = new Map();
  if (!config || config.groupMcpServers !== false) {
    for (const tool of state.currentTools) {
      const group = dynamicGroupForTool(tool);
      if (!group || groupFor(tool, config) !== group.id || dynamic.has(group.id)) continue;
      dynamic.set(group.id, group);
    }
  }
  const rest = [...dynamic.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return [...GROUPS, ...rest];
}

const GROUP_BY_ID = new Map(GROUPS.map((g) => [g.id, g]));
const MAX_SESSIONS = 40;
const MAX_REF_CHARS = 4_000_000;
const MAX_HISTORY = 32;
const MAX_EVENTS = 80;
const VERSION = '2.3.0';
const STATS_SCHEMA = 2;
const MIN_DEDUPE_GAIN = 64;
const MAX_LEDGER_ENTRIES = 4096;

const PRECISE_TASK_RE = /(原文|完整(?:列出|输出|保留)?|逐字|一字不差|精确(?:匹配|修改|定位)?|不要省略|别省略|不要动|只改|代码审查|报错|error|stack|traceback|完整代码)/i;

function autoPresetFor(contextChars, lastText) {
  const size = safeNumber(contextChars);
  let preset = 'light';
  let reason = 'small';
  if (size >= 800000) { preset = 'aggressive'; reason = 'large'; }
  else if (size >= 120000) { preset = 'standard'; reason = 'medium'; }
  if (preset === 'aggressive' && size < 2000000 && PRECISE_TASK_RE.test(String(lastText || ''))) {
    preset = 'standard';
    reason = 'precise';
  }
  return { preset, reason, contextChars: size, at: Date.now() };
}

function effectiveConfigFor(cfg, info) {
  const base = PRESETS[info && info.preset] || PRESETS.standard;
  const out = { ...cfg };
  for (const key of PRESET_KEYS) {
    // The automatic preset adjusts compaction thresholds, never the user's
    // explicit safety budget (maxShrinkPercent / reserveRecentTurns).
    if (key === 'maxShrinkPercent' || key === 'reserveRecentTurns') continue;
    out[key] = base[key];
  }
  out.preset = 'auto';
  return out;
}

function lastHumanTextOf(messages) {
  if (!Array.isArray(messages)) return '';
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (!msg || msg.role !== 'user') continue;
    const kind = msg.source && typeof msg.source === 'object' ? msg.source.kind : undefined;
    if (kind && kind !== 'user') continue;
    const text = typeof msg.content === 'string'
      ? msg.content
      : (Array.isArray(msg.content) ? msg.content.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n') : '');
    if (text) return text;
  }
  return '';
}

function emptyUsage() {
  return {
    requests: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0,
    cacheReadTokens: 0, cacheWriteTokens: 0, reasoningTokens: 0,
    comparedSentChars: 0, comparedSentTokens: 0,
  };
}

function sanitizeUsage(raw) {
  if (!isPlainObject(raw)) return null;
  const inputTokens = safeNumber(raw.inputTokens);
  const outputTokens = safeNumber(raw.outputTokens);
  const totalTokens = safeNumber(raw.totalTokens) || inputTokens + outputTokens;
  if (!inputTokens && !outputTokens && !totalTokens) return null;
  return {
    inputTokens, outputTokens, totalTokens,
    cacheReadTokens: safeNumber(raw.cacheReadTokens),
    cacheWriteTokens: safeNumber(raw.cacheWriteTokens),
    reasoningTokens: safeNumber(raw.reasoningTokens),
  };
}

function sanitizeUsageAggregate(raw) {
  const out = emptyUsage();
  if (!isPlainObject(raw)) return out;
  for (const key of Object.keys(out)) out[key] = safeNumber(raw[key]);
  return out;
}

function summarizeUsage(raw) {
  const u = sanitizeUsageAggregate(raw);
  const cacheBase = u.inputTokens + u.cacheReadTokens;
  return {
    ...u,
    cacheHitPercent: u.inputTokens > 0 ? Math.min(100, Math.round((u.cacheReadTokens / Math.max(1, u.inputTokens + u.cacheReadTokens)) * 1000) / 10) : 0,
    calibration: u.comparedSentTokens > 0 ? Math.round((u.inputTokens / u.comparedSentTokens) * 1000) / 1000 : 0,
    charsPerInputToken: u.comparedSentChars > 0 && u.inputTokens > 0 ? Math.round((u.comparedSentChars / u.inputTokens) * 100) / 100 : 0,
    cacheBase,
  };
}

function sanitizeEvents(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const row of raw.slice(-MAX_EVENTS)) {
    if (!isPlainObject(row)) continue;
    const at = Number.isFinite(row.at) && row.at > 0 ? Math.floor(row.at) : 0;
    const type = typeof row.type === 'string' ? row.type.slice(0, 24) : '';
    const detail = typeof row.detail === 'string' ? row.detail.slice(0, 240) : '';
    if (!at || !type) continue;
    out.push({ at, type, detail });
  }
  return out.slice(-MAX_EVENTS);
}

function recordEvent(state, type, detail) {
  if (!state || typeof type !== 'string' || !type) return;
  if (!Array.isArray(state.events)) state.events = [];
  state.events.push({ at: Date.now(), type: type.slice(0, 24), detail: String(detail || '').slice(0, 240) });
  if (state.events.length > MAX_EVENTS) state.events.splice(0, state.events.length - MAX_EVENTS);
}
const MAX_SESSION_ID_CHARS = 256;
const MAX_DAILY_DAYS = 120;
const UNSAFE_RESTORE_IDS = new Set(['__proto__', 'prototype', 'constructor']);
const sessions = new Map();
let errorCount = 0;
let lastError = '';
let restoredStats = new Map();
let persistFile = '';
let persistLoaded = false;
let persistTimer = null;
let persistOverride = '';
let legacyStatsLoaded = false;
let legacySummary = null;
let agentRestrictions = new WeakMap();
let tmpCounter = 0;
let preStepBusy = new WeakSet();
let storedPrefs = null;
let activeConfig = null;
let activeCtx = null;

function emptyTotals() {
  return {
    requests: 0, baseChars: 0, toolsCharsSaved: 0, messageCharsSaved: 0,
    compacted: 0, compactedArgs: 0, reasoningSaved: 0, argsCharsSaved: 0,
    dedupedResults: 0, dedupCharsSaved: 0,
    recalls: 0, recallChars: 0, searches: 0,
  };
}

function sessionState(id) {
  const key = String(id || 'default');
  let state = sessions.get(key);
  if (state) {
    sessions.delete(key);
    sessions.set(key, state);
    return state;
  }
  state = {
    title: '',
    createdAt: Date.now(),
    lastUsedAt: Date.now(),
    activeTools: new Set(),
    loadedGroups: new Set(),
    dedupeSeen: new Map(),
    ledger: new Map(),
    toolSchemaChars: new Map(),
    refs: new Map(),
    refChars: 0,
    currentTools: [],
    lastRequest: {},
    totals: emptyTotals(),
    history: [],
    lastModel: null,
    paused: false,
    recallStats: {},
    daily: {},
    usage: emptyUsage(),
    events: [],
    lastAuto: null,
  };
  sessions.set(key, state);
  while (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
  return state;
}

function statsFilePath() {
  const home = process.env.DSH_HOME
    ? path.resolve(process.env.DSH_HOME)
    : path.join(os.homedir(), '.dsh');
  return path.join(home, 'token-saver-stats.json');
}

function safeNumber(value) {
  return Number.isFinite(value) && value > 0
    ? Math.min(Math.floor(value), Number.MAX_SAFE_INTEGER)
    : 0;
}

function isPlainObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeHistoryItem(item) {
  if (!isPlainObject(item)) return null;
  const num = safeNumber;
  const at = Number.isFinite(item.at) && item.at > 0 ? Math.floor(item.at) : 0;
  if (!at) return null;
  const savedChars = num(item.savedChars);
  const baseChars = Math.max(num(item.baseChars), savedChars);
  const sentChars = baseChars > 0 ? Math.max(0, baseChars - savedChars) : num(item.sentChars);
  // Live history entries store before/after lengths rather than messageCharsSaved.
  const messageSaved = Math.max(
    num(item.messageCharsSaved),
    Math.max(0, num(item.messageCharsBefore) - num(item.messageCharsAfter)),
  );
  const dedupCharsSaved = Math.min(
    num(item.dedupCharsSaved),
    messageSaved,
    num(item.resultsCharsSaved),
    savedChars,
  );
  const resultsCharsSaved = Math.max(num(item.resultsCharsSaved), dedupCharsSaved);
  return {
    at,
    baseChars,
    savedChars,
    sentChars,
    savedPercent: baseChars > 0 ? Math.round((savedChars / baseChars) * 1000) / 10 : 0,
    estTokensSaved: num(item.estTokensSaved),
    hiddenTools: num(item.hiddenTools),
    toolsBeforeChars: num(item.toolsBeforeChars),
    toolsAfterChars: num(item.toolsAfterChars),
    messageCharsBefore: num(item.messageCharsBefore),
    messageCharsAfter: num(item.messageCharsAfter),
    toolsCharsSaved: num(item.toolsCharsSaved),
    resultsCharsSaved,
    argsCharsSaved: num(item.argsCharsSaved),
    reasoningCharsSaved: num(item.reasoningCharsSaved),
    compactedResults: num(item.compactedResults),
    compactedArgs: num(item.compactedArgs),
    dedupedResults: num(item.dedupedResults),
    dedupCharsSaved,
    usage: sanitizeUsage(item.usage) || undefined,
    autoPreset: PRESET_NAMES.includes(item.autoPreset) ? item.autoPreset : undefined,
  };
}

function localDateKey(at) {
  const d = new Date(Number.isFinite(at) ? at : Date.now());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function sanitizeDaily(raw) {
  const out = {};
  if (!isPlainObject(raw)) return out;
  const keys = Object.keys(raw).filter((key) => /^\d{4}-\d{2}-\d{2}$/.test(key)).sort().slice(-MAX_DAILY_DAYS);
  for (const key of keys) {
    const row = raw[key];
    if (!isPlainObject(row)) continue;
    const requests = safeNumber(row.requests);
    const savedChars = safeNumber(row.savedChars);
    const baseChars = Math.max(savedChars, safeNumber(row.baseChars));
    if (!requests && !savedChars && !baseChars) continue;
    out[key] = { requests, savedChars, baseChars };
  }
  return out;
}

function sanitizeRecallStats(raw) {
  const out = {};
  if (!isPlainObject(raw)) return out;
  for (const key of Object.keys(raw).slice(0, 8192)) {
    if (!/^[a-zA-Z0-9_:-]{1,48}$/.test(key)) continue;
    const row = raw[key];
    if (!isPlainObject(row)) continue;
    const count = safeNumber(row.count);
    const searches = safeNumber(row.searches);
    if (!count && !searches) continue;
    const via = isPlainObject(row.via) ? row.via : {};
    out[key] = {
      ref: typeof row.ref === 'string' ? row.ref.slice(0, 48) : key,
      tool: typeof row.tool === 'string' ? row.tool.slice(0, 80) : 'tool',
      count,
      chars: safeNumber(row.chars),
      searches,
      lastAt: Number.isFinite(row.lastAt) ? row.lastAt : 0,
      via: {
        full: safeNumber(via.full),
        query: safeNumber(via.query),
        search: safeNumber(via.search),
      },
    };
  }
  return out;
}

function applyRestoredStats(state, item) {
  if (!isPlainObject(item)) return;
  if (typeof item.title === 'string' && item.title) state.title = item.title.slice(0, 60);
  if (Number.isFinite(item.createdAt)) state.createdAt = item.createdAt;
  if (Number.isFinite(item.lastUsedAt)) state.lastUsedAt = item.lastUsedAt;
  state.paused = item.paused === true;
  state.usage = sanitizeUsageAggregate(item.usage);
  state.events = sanitizeEvents(item.events);
  state.lastAuto = isPlainObject(item.lastAuto) && PRESETS[item.lastAuto.preset]
    ? {
      preset: item.lastAuto.preset,
      reason: typeof item.lastAuto.reason === 'string' ? item.lastAuto.reason.slice(0, 24) : 'small',
      contextChars: safeNumber(item.lastAuto.contextChars),
      at: Number.isFinite(item.lastAuto.at) ? item.lastAuto.at : Date.now(),
    }
    : null;
  const t = isPlainObject(item.totals) ? item.totals : {};
  const num = safeNumber;
  state.totals = {
    requests: num(t.requests),
    baseChars: num(t.baseChars),
    toolsCharsSaved: num(t.toolsCharsSaved),
    messageCharsSaved: num(t.messageCharsSaved),
    compacted: num(t.compacted),
    compactedArgs: num(t.compactedArgs),
    reasoningSaved: num(t.reasoningSaved),
    argsCharsSaved: num(t.argsCharsSaved),
    dedupedResults: num(t.dedupedResults),
    dedupCharsSaved: Math.min(num(t.dedupCharsSaved), num(t.messageCharsSaved)),
    recalls: num(t.recalls),
    recallChars: num(t.recallChars),
    searches: num(t.searches),
  };
  state.history = Array.isArray(item.history)
    ? item.history.map(sanitizeHistoryItem).filter(Boolean).slice(-MAX_HISTORY)
    : [];
  state.loadedGroups = new Set(Array.isArray(item.loadedGroups)
    ? item.loadedGroups.filter((x) => typeof x === 'string' && x && x.length <= 256).slice(0, 200)
    : []);
  const ledger = new Map();
  if (Array.isArray(item.ledger)) {
    for (const row of item.ledger.slice(-MAX_LEDGER_ENTRIES)) {
      if (!isPlainObject(row)) continue;
      if (typeof row.ref !== 'string' || !row.ref || row.ref.length > 256 || ledger.has(row.ref)) continue;
      if (row.kind !== 'compact' && row.kind !== 'dedupe') continue;
      const origChars = Math.min(safeNumber(row.origChars), 1_000_000_000);
      if (!origChars) continue;
      ledger.set(row.ref, {
        kind: row.kind,
        origChars,
        dedupeCharsSaved: Math.min(safeNumber(row.dedupeCharsSaved), origChars),
        savedChars: Math.min(safeNumber(row.savedChars), origChars),
        tool: typeof row.tool === 'string' ? row.tool.slice(0, 80) : '',
      });
    }
  }
  state.ledger = ledger;
  state.recallStats = sanitizeRecallStats(item.recallStats);
  state.daily = sanitizeDaily(item.daily);
  if (state.history.length) state.lastRequest = { ...state.history[state.history.length - 1] };
  if (isPlainObject(item.model)) {
    const provider = typeof item.model.provider === 'string' ? item.model.provider.slice(0, 80) : '';
    const model = typeof item.model.model === 'string' ? item.model.model.slice(0, 120) : '';
    if (provider || model) state.lastModel = { provider, model };
  }
}

function backupCorruptStats(file, reason) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  let backup = `${file}.corrupt-${stamp}`;
  let suffix = 2;
  while (fs.existsSync(backup)) backup = `${file}.corrupt-${stamp}-${suffix++}`;
  try {
    try {
      fs.renameSync(file, backup);
    } catch {
      // Locked/occupied on Windows: preserve the original and still keep a copy.
      fs.copyFileSync(file, backup);
      try { fs.chmodSync(backup, 0o600); } catch { /* best effort */ }
    }
    errorCount++;
    lastError = `stats corrupt (${reason}); backup=${path.basename(backup)}`.slice(0, 200);
  } catch (error) {
    errorCount++;
    lastError = `stats corrupt (${reason}); backup failed: ${String(error?.message || error).slice(0, 100)}`.slice(0, 200);
  }
}

function ensureStatsLoaded() {
  if (persistLoaded) return;
  persistLoaded = true;
  persistFile = persistOverride || statsFilePath();
  restoredStats = new Map();
  legacyStatsLoaded = false;
  legacySummary = null;
  storedPrefs = null;
  try {
    let rawText;
    try {
      rawText = fs.readFileSync(persistFile, 'utf8');
    } catch (error) {
      if (!error || error.code !== 'ENOENT') {
        errorCount++;
        lastError = `stats read: ${String(error?.message || error).slice(0, 160)}`;
      }
      return;
    }
    let raw;
    try {
      raw = JSON.parse(rawText);
    } catch {
      backupCorruptStats(persistFile, 'invalid JSON');
      return;
    }
    if (!isPlainObject(raw) || !Array.isArray(raw.sessions)) {
      backupCorruptStats(persistFile, 'invalid schema or shape');
      return;
    }
    // v1.3 persisted { schema: 1, updatedAt, sessions }. Also accept an
    // unversioned legacy object (some early builds had no schema marker).
    const hasSchema = raw.schema !== undefined || raw.schemaVersion !== undefined;
    const sourceSchema = raw.schema !== undefined ? raw.schema : raw.schemaVersion;
    if (hasSchema && sourceSchema !== 1 && sourceSchema !== STATS_SCHEMA) {
      backupCorruptStats(persistFile, 'invalid schema or shape');
      return;
    }
    legacyStatsLoaded = !hasSchema || sourceSchema !== STATS_SCHEMA;
    if (legacyStatsLoaded) {
      // v1 figures were produced by a non-effective request rewrite. Keep them
      // only as an explanatory summary; never restore them into live totals.
      let savedChars = 0;
      let requests = 0;
      let sessions = 0;
      for (const item of raw.sessions) {
        if (!isPlainObject(item)) continue;
        const id = item.id;
        if (typeof id !== 'string' || !id || id.length > MAX_SESSION_ID_CHARS || UNSAFE_RESTORE_IDS.has(id)) continue;
        sessions++;
        const t = isPlainObject(item.totals) ? item.totals : {};
        requests += safeNumber(t.requests);
        savedChars += safeNumber(t.toolsCharsSaved) + safeNumber(t.messageCharsSaved);
      }
      legacySummary = {
        sourceSchema: hasSchema ? sourceSchema : 0,
        requests,
        savedChars,
        estTokensSaved: Math.round(savedChars / 4),
        sessions,
        note: 'v1 模拟统计仅作历史说明，已排除在真实 totals 之外',
      };
      restoredStats.clear();
      return;
    }
    if (isPlainObject(raw.legacy)) legacySummary = raw.legacy;
    if (isPlainObject(raw.prefs)) {
      storedPrefs = {
        preset: typeof raw.prefs.preset === 'string' && PRESET_NAMES.includes(raw.prefs.preset) ? raw.prefs.preset : '',
        rules: normalizeRules(raw.prefs.rules),
        neverHideTools: normalizeNeverHideTools(raw.prefs.neverHideTools),
        maxShrinkPercent: Number.isFinite(raw.prefs.maxShrinkPercent) ? raw.prefs.maxShrinkPercent : undefined,
        reserveRecentTurns: Number.isFinite(raw.prefs.reserveRecentTurns) ? raw.prefs.reserveRecentTurns : undefined,
        loaded: true,
      };
    }
    const entries = raw.sessions;
    for (const item of entries) {
      if (!isPlainObject(item)) continue;
      const id = item.id;
      if (typeof id !== 'string' || !id || id.length > MAX_SESSION_ID_CHARS) continue;
      if (UNSAFE_RESTORE_IDS.has(id)) continue;
      restoredStats.set(id, item);
    }
  } catch (error) {
    // Defensive: stats loading must never break the host.
    errorCount++;
    lastError = `stats load: ${String(error?.message || error).slice(0, 160)}`.slice(0, 200);
  }
  const ordered = [...restoredStats.entries()]
    .sort((a, b) => (Number(a[1].lastUsedAt) || 0) - (Number(b[1].lastUsedAt) || 0));
  for (const [id, item] of ordered) {
    const existing = sessions.get(id);
    if (existing) {
      if (existing.totals.requests === 0) applyRestoredStats(existing, item);
      continue;
    }
    applyRestoredStats(sessionState(id), item);
  }
  restoredStats.clear();
}

function uniqueSibling(file, tag) {
  tmpCounter = (tmpCounter + 1) % 1_000_000_000;
  return `${file}.${tag}-${process.pid}-${Date.now().toString(36)}-${tmpCounter.toString(36)}-${randomBytes(4).toString('hex')}`;
}

function replaceFileAtomic(tmp, target) {
  try {
    fs.renameSync(tmp, target);
    return;
  } catch (first) {
    const code = first && first.code;
    if (code !== 'EPERM' && code !== 'EACCES' && code !== 'EBUSY' && code !== 'EEXIST') throw first;
  }
  try {
    fs.renameSync(tmp, target);
    return;
  } catch {
    // Windows may keep the destination busy briefly. Move the old file aside
    // first, install the new one, and restore the old one on any failure.
  }
  let backup = '';
  let movedOld = false;
  try {
    if (fs.existsSync(target)) {
      backup = uniqueSibling(target, 'bak');
      fs.renameSync(target, backup);
      movedOld = true;
    }
    fs.renameSync(tmp, target);
    if (backup) {
      try { fs.unlinkSync(backup); } catch { /* best effort cleanup */ }
    }
  } catch (error) {
    if (movedOld) {
      try {
        if (!fs.existsSync(target)) fs.renameSync(backup, target);
        else { try { fs.unlinkSync(backup); } catch { /* best effort */ } }
      } catch {
        // Keep the .bak sibling for manual recovery; never delete user data.
      }
    }
    throw error;
  }
}

function flushPersist() {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (!persistLoaded) return false;
  if (!persistFile) persistFile = persistOverride || statsFilePath();
  let tmp = '';
  try {
    fs.mkdirSync(path.dirname(persistFile), { recursive: true });
    if (legacyStatsLoaded && fs.existsSync(persistFile)) {
      // Preserve the v1 file before the first atomic migration write.
      const legacyBackup = uniqueSibling(persistFile, 'v1-bak');
      fs.copyFileSync(persistFile, legacyBackup, fs.constants.COPYFILE_EXCL);
      try { fs.chmodSync(legacyBackup, 0o600); } catch { /* best effort */ }
    }
    const list = [...sessions.entries()]
      .sort((a, b) => (a[1].lastUsedAt || 0) - (b[1].lastUsedAt || 0))
      .map(([id, state]) => ({
        id,
        title: state.title,
        createdAt: state.createdAt,
        lastUsedAt: state.lastUsedAt,
        totals: { ...state.totals },
        model: state.lastModel || undefined,
        loadedGroups: [...(state.loadedGroups || [])],
        ledger: [...(state.ledger instanceof Map ? state.ledger.entries() : [])]
          .slice(-MAX_LEDGER_ENTRIES).map(([ref, value]) => ({ ref, ...value })),
        history: state.history.slice(-MAX_HISTORY).map((item) => ({ ...item })),
        paused: state.paused === true,
        recallStats: sanitizeRecallStats(state.recallStats),
        daily: sanitizeDaily(state.daily),
        usage: { ...emptyUsage(), ...(state.usage || {}) },
        events: sanitizeEvents(state.events),
        lastAuto: state.lastAuto || undefined,
      }));
    const prefs = activeConfig ? {
      preset: PRESET_NAMES.includes(activeConfig.preset) ? activeConfig.preset : 'auto',
      rules: normalizeRules(activeConfig.rules),
      neverHideTools: normalizeNeverHideTools(activeConfig.neverHideTools),
      maxShrinkPercent: activeConfig.maxShrinkPercent,
      reserveRecentTurns: activeConfig.reserveRecentTurns,
    } : undefined;
    const payload = JSON.stringify({
      schema: STATS_SCHEMA, updatedAt: Date.now(), legacy: legacySummary || undefined,
      prefs, sessions: list,
    });
    tmp = uniqueSibling(persistFile, 'tmp');
    fs.writeFileSync(tmp, payload, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    try { fs.chmodSync(tmp, 0o600); } catch { /* not supported on every platform */ }
    replaceFileAtomic(tmp, persistFile);
    legacyStatsLoaded = false;
    return true;
  } catch (error) {
    errorCount++;
    lastError = `persist: ${String(error?.message || error).slice(0, 160)}`.slice(0, 200);
    return false;
  } finally {
    if (tmp) {
      try {
        if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
      } catch {
        // Best effort: the destination was never replaced on this path.
      }
    }
  }
}

function schedulePersist() {
  if (!persistLoaded) return;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    flushPersist();
  }, 500);
  if (typeof persistTimer.unref === 'function') persistTimer.unref();
}

function hashText(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function normalizeText(text) {
  let out = String(text)
    .replace(ANIMATION_RE, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return out;
}

function maybeMinifyJson(text, minLength) {
  if (text.length < minLength) return text;
  const first = text.charCodeAt(0);
  if (first === 123 || first === 91) { // { or [
    try {
      const value = JSON.parse(text);
      const compact = JSON.stringify(value);
      return compact.length < text.length ? compact : text;
    } catch {
      // Fall through: maybe a prefix such as "[cwd: ...]" precedes the JSON.
    }
  }
  const startMatch = /^[ \t]*[\[{]/m.exec(text);
  if (!startMatch) return text;
  const start = startMatch.index + startMatch[0].search(/[\[{]/);
  let end = Math.max(text.lastIndexOf('}'), text.lastIndexOf(']'));
  if (end <= start) return text;
  // Prefer the last closing bracket on its own line (keeps trailing footers intact).
  const tailMatch = /^[ \t]*[\]}][ \t]*$/gm;
  let lastLineEnd = -1;
  for (let match = tailMatch.exec(text); match; match = tailMatch.exec(text)) {
    lastLineEnd = match.index + match[0].search(/[\]}]/);
  }
  if (lastLineEnd > start) end = lastLineEnd;
  const candidate = text.slice(start, end + 1);
  if (candidate.length < minLength) return text;
  try {
    const compact = JSON.stringify(JSON.parse(candidate));
    if (compact.length < candidate.length) {
      return text.slice(0, start) + compact + text.slice(end + 1);
    }
  } catch {
    // Not a single JSON value; leave the text untouched.
  }
  return text;
}

function textSizeOfMessages(messages) {
  let size = 0;
  if (!Array.isArray(messages)) return 0;
  for (const msg of messages) {
    if (!msg || !Array.isArray(msg.content)) continue;
    for (const block of msg.content) {
      if (block && typeof block.text === 'string') size += block.text.length;
      else if (block && typeof block.arguments === 'string') size += block.arguments.length;
    }
  }
  return size;
}

function isDeepSeek(options) {
  return /deepseek/i.test(`${options?.provider || ''} ${options?.model || ''}`);
}

function pickRef(state, base, text) {
  let ref = base;
  let suffix = 2;
  while ((state.refs.has(ref) && state.refs.get(ref).text !== text) || (state.ledger instanceof Map && state.ledger.has(ref))) {
    ref = `${base}-${suffix++}`;
  }
  return ref;
}

// A ref is trusted only after this plugin actually wrote a replacement (or
// recovered the original bytes from the append-only session log). Marker text
// supplied by an arbitrary tool is never evidence of a saving by itself.
function rememberLedger(state, ref, kind, origChars, dedupeCharsSaved, savedChars = 0, tool = '') {
  if (!state || typeof ref !== 'string' || !ref || ref.length > 256) return;
  if (kind !== 'compact' && kind !== 'dedupe') return;
  const orig = Math.min(safeNumber(origChars), 1_000_000_000);
  if (!orig) return;
  if (!(state.ledger instanceof Map)) state.ledger = new Map();
  state.ledger.delete(ref);
  state.ledger.set(ref, {
    kind,
    origChars: orig,
    dedupeCharsSaved: Math.min(safeNumber(dedupeCharsSaved), orig),
    savedChars: Math.min(safeNumber(savedChars), orig),
    tool: typeof tool === 'string' ? tool.slice(0, 80) : '',
  });
  while (state.ledger.size > MAX_LEDGER_ENTRIES) state.ledger.delete(state.ledger.keys().next().value);
}

// New refs use `dd:` so a UUID beginning with `d` can never be mistaken for a
// dedupe hash. Legacy v2-alpha refs (`d` + 8 hex, optional collision suffix)
// remain recoverable.
function isLegacyDedupeRef(ref) {
  return typeof ref === 'string' && /^d[0-9a-f]{8}(?:-\d+)?$/.test(ref);
}

function isDedupeRef(ref) {
  return typeof ref === 'string' && (ref.startsWith('dd:') || isLegacyDedupeRef(ref));
}

function registerDedupeSeen(state, key, entry) {
  if (!state || !key || !entry) return;
  if (!(state.dedupeSeen instanceof Map)) state.dedupeSeen = new Map();
  const map = state.dedupeSeen;
  const bucket = map.get(key) || [];
  if (bucket.some((x) => x && x.ref === entry.ref && x.pointerRef === entry.pointerRef && x.text === entry.text)) return;
  if (!map.has(key) && map.size >= 2000) map.delete(map.keys().next().value);
  bucket.push(entry);
  map.set(key, bucket);
}

function compactToolText(text, tier, config) {
  const spec = tier === 'current'
    ? { threshold: config.currentThreshold, head: config.currentHead, tail: config.currentTail }
    : tier === 'recent'
      ? { threshold: config.recentThreshold, head: config.recentHead, tail: config.recentTail }
      : { threshold: config.oldThreshold, head: config.oldHead, tail: config.oldTail };
  if (text.length <= spec.threshold) return null;
  let head = spec.head;
  let tail = spec.tail;
  if (head + tail >= text.length) {
    head = Math.floor(text.length * 0.55);
    tail = Math.floor(text.length * 0.25);
  }
  const omitted = text.length - head - tail;
  return { headText: text.slice(0, head), tailText: text.slice(text.length - tail), omitted, head, tail };
}

function forcedCompactionConfig(cfg, tier, length) {
  const thresholdKey = `${tier}Threshold`;
  const headKey = `${tier}Head`;
  const tailKey = `${tier}Tail`;
  const baseThreshold = safeNumber(cfg[thresholdKey]) || 1800;
  const maxHead = Math.max(24, Math.floor(length * 0.28));
  const maxTail = Math.max(10, Math.floor(length * 0.1));
  return {
    ...cfg,
    [thresholdKey]: Math.min(baseThreshold, 60),
    [headKey]: Math.min(safeNumber(cfg[headKey]) || 480, maxHead),
    [tailKey]: Math.min(safeNumber(cfg[tailKey]) || 170, maxTail),
  };
}

function userTurnIndices(messages) {
  let lastHuman = -1;
  let prevHuman = -1;
  let lastAny = -1;
  let prevAny = -1;
  const humanIndices = [];
  if (!Array.isArray(messages)) return { lastHuman, prevHuman, lastAny, prevAny, humanIndices };
  messages.forEach((msg, index) => {
    if (!msg || msg.role !== 'user') return;
    prevAny = lastAny;
    lastAny = index;
    const kind = msg.source && typeof msg.source === 'object' ? msg.source.kind : undefined;
    if (kind && kind !== 'user') return;
    prevHuman = lastHuman;
    lastHuman = index;
    humanIndices.push(index);
  });
  if (lastHuman < 0) {
    lastHuman = lastAny;
    prevHuman = prevAny;
  }
  return { lastHuman, prevHuman, lastAny, prevAny, humanIndices };
}

function tierForMessage(index, turns) {
  if (index > turns.lastHuman) return 'current';
  if (index > turns.prevHuman) return 'recent';
  return 'old';
}

function stripInjectedContext(text) {
  return String(text || '').replace(/<(system-reminder|available_skills|runtime-context|acp)\b[\s\S]*?<\/\1>/gi, ' ');
}

const TITLE_SKIP = /^(?:the user changed|image tools current|generated image|current working directory|current dsh|current file|you are the root agent|time sampled|browser time zone|elapsed since|a skill is|available_skills|this session has|the following instructions|a new session|\[?dvr\b|\[?image-history|system-reminder)/i;

function titleFromText(raw) {
  let text = stripInjectedContext(String(raw || ''));
  text = text
    .replace(/<\/?acp\b[^>]*>/gi, ' ')
    .replace(/\[DVR[^\]]*\]/gi, ' ')
    .replace(/<[^>]{0,160}>/g, ' ');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/^\s*(?:[-*•#>]+|\d+[.)、])\s*/, '').replace(/\s+/g, ' ').trim();
    if (!line || line.length < 2) continue;
    if (/^m\d{5,}$/i.test(line)) continue;
    if (TITLE_SKIP.test(line)) continue;
    return line.slice(0, 40);
  }
  return '';
}

function isWeakTitle(title) {
  const text = String(title || '').trim();
  return !text || text.startsWith('[') || /(?:image-history format|dvr image|stable-v2|^会话\s*[0-9a-f]{4,})/i.test(text);
}

function deriveTitle(messages) {
  if (!Array.isArray(messages)) return '';
  for (const msg of messages) {
    if (!msg || msg.role !== 'user' || !Array.isArray(msg.content)) continue;
    if (msg.source && msg.source.kind && msg.source.kind !== 'user') continue;
    const texts = [];
    for (const block of msg.content) {
      if (block && block.type === 'text' && typeof block.text === 'string') texts.push(block.text);
    }
    const clean = titleFromText(texts.join('\n'));
    if (clean) return clean;
  }
  return '';
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function activeGroupsFor(state, config) {
  const cfg = config || DEFAULTS;
  const active = [];
  for (const group of groupListForState(state, cfg)) {
    let count = 0;
    const groupLoaded = !!(state.loadedGroups && state.loadedGroups.has(group.id));
    for (const tool of state.currentTools) {
      if (groupFor(tool, cfg) === group.id && (groupLoaded || state.activeTools.has(tool))) count++;
    }
    if (count > 0) active.push(`${group.id}(${count})`);
  }
  return active;
}

function hiddenGroupsFor(state, config) {
  const cfg = config || DEFAULTS;
  const hidden = [];
  for (const group of groupListForState(state, cfg)) {
    const groupLoaded = !!(state.loadedGroups && state.loadedGroups.has(group.id));
    if (groupLoaded) continue;
    const tools = state.currentTools.filter((tool) => groupFor(tool, cfg) === group.id && !state.activeTools.has(tool));
    if (tools.length) hidden.push({ group, tools });
  }
  return hidden;
}

function toolGroupRows(state, cfg) {
  const hidden = new Map(hiddenGroupsFor(state, cfg).map(({ group, tools }) => [group.id, tools]));
  return groupListForState(state, cfg).map((group) => {
    const tools = state.currentTools.filter((tool) => groupFor(tool, cfg) === group.id);
    return {
      id: group.id,
      label: group.label,
      count: tools.length,
      loaded: !!(state.loadedGroups && state.loadedGroups.has(group.id)),
      hidden: tools.some((tool) => (hidden.get(group.id) || []).includes(tool)),
      tools: tools.slice(0, 100),
    };
  });
}

function summarizeTotals(totals) {
  const t = totals || {};
  const num = (value) => (Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);
  const tools = num(t.toolsCharsSaved);
  const message = num(t.messageCharsSaved);
  const reasoning = Math.min(message, num(t.reasoningSaved));
  const afterReasoning = Math.max(0, message - reasoning);
  const args = Math.min(afterReasoning, num(t.argsCharsSaved));
  const results = Math.max(0, afterReasoning - args);
  const savedChars = tools + results + args + reasoning;
  const baseChars = Math.max(num(t.baseChars), savedChars);
  const sentChars = Math.max(0, baseChars - savedChars);
  const category = (chars) => ({ chars, tokens: Math.round(chars / 4) });
  return {
    requests: num(t.requests),
    compactedResults: num(t.compacted),
    dedupedResults: num(t.dedupedResults),
    dedupCharsSaved: Math.min(results, num(t.dedupCharsSaved)),
    compactedArgs: num(t.compactedArgs),
    recalls: num(t.recalls),
    recallChars: num(t.recallChars),
    searches: num(t.searches),
    baseChars,
    sentChars,
    savedChars,
    baseTokens: Math.round(baseChars / 4),
    sentTokens: Math.round(sentChars / 4),
    savedTokens: Math.round(savedChars / 4),
    savedPercent: baseChars > 0 ? Math.round((savedChars / baseChars) * 1000) / 10 : 0,
    categories: {
      tools: category(tools),
      results: category(results),
      args: category(args),
      reasoning: category(reasoning),
    },
  };
}

function shortSessionKey(id) {
  const s = String(id || '');
  return (s.startsWith('session-') ? s.slice(8) : s).slice(0, 8);
}

function summarizeSession(id, state, config) {
  const key = String(id || 'default');
  const weakTitle = isWeakTitle(state.title);
  const cfg = config || DEFAULTS;
  return {
    id: key,
    title: weakTitle ? `会话 ${shortSessionKey(key)}` : state.title,
    titleNeedsRefresh: weakTitle || undefined,
    model: state.lastModel || null,
    createdAt: state.createdAt,
    lastUsedAt: state.lastUsedAt,
    latest: state.lastRequest || {},
    history: state.history.slice(-MAX_HISTORY),
    totalTools: state.currentTools.length,
    activeGroups: activeGroupsFor(state, cfg),
    hiddenGroupCount: hiddenGroupsFor(state, cfg).length,
    loadedGroups: [...(state.loadedGroups || [])],
    toolGroups: toolGroupRows(state, cfg),
    paused: state.paused === true,
    auto: state.lastAuto || null,
    usage: summarizeUsage(state.usage),
    events: sanitizeEvents(state.events).slice(-40),
    ...summarizeTotals(state.totals),
  };
}

function buildStatsPayload(cfg) {
  ensureStatsLoaded();
  const sessionsList = [];
  const aggregate = emptyTotals();
  const daily = {};
  const wasteByTool = new Map();
  const recallByTool = new Map();
  const usageAggregate = emptyUsage();
  const options = cfg || DEFAULTS;
  for (const [id, state] of sessions) {
    sessionsList.push(summarizeSession(id, state, options));
    aggregate.requests += state.totals.requests;
    aggregate.baseChars += state.totals.baseChars;
    aggregate.toolsCharsSaved += state.totals.toolsCharsSaved;
    aggregate.messageCharsSaved += state.totals.messageCharsSaved;
    aggregate.compacted += state.totals.compacted;
    aggregate.dedupedResults += state.totals.dedupedResults || 0;
    aggregate.dedupCharsSaved += state.totals.dedupCharsSaved || 0;
    aggregate.compactedArgs += state.totals.compactedArgs;
    aggregate.reasoningSaved += state.totals.reasoningSaved;
    aggregate.argsCharsSaved += state.totals.argsCharsSaved;
    aggregate.recalls += state.totals.recalls || 0;
    aggregate.recallChars += state.totals.recallChars || 0;
    aggregate.searches += state.totals.searches || 0;
    const u = sanitizeUsageAggregate(state.usage);
    for (const key of Object.keys(usageAggregate)) usageAggregate[key] += u[key];
    for (const [day, row] of Object.entries(state.daily || {})) {
      if (!daily[day]) daily[day] = { requests: 0, savedChars: 0, baseChars: 0 };
      daily[day].requests += row.requests || 0;
      daily[day].savedChars += row.savedChars || 0;
      daily[day].baseChars += row.baseChars || 0;
    }
    for (const [ref, row] of (state.ledger instanceof Map ? state.ledger.entries() : [])) {
      if (!row || ref.startsWith('dd:') || row.kind === 'dedupe') continue;
      const tool = row.tool || '未知工具';
      const entry = wasteByTool.get(tool) || { tool, count: 0, chars: 0, savedChars: 0 };
      entry.count++;
      entry.chars += row.origChars || 0;
      entry.savedChars += row.savedChars || 0;
      wasteByTool.set(tool, entry);
    }
    for (const row of Object.values(state.recallStats || {})) {
      if (!row || !row.count && !row.searches) continue;
      const tool = row.tool || '未知工具';
      const entry = recallByTool.get(tool) || { tool, count: 0, searches: 0, chars: 0, refs: 0, lastAt: 0 };
      entry.count += row.count || 0;
      entry.searches += row.searches || 0;
      entry.chars += row.chars || 0;
      entry.refs++;
      entry.lastAt = Math.max(entry.lastAt, row.lastAt || 0);
      recallByTool.set(tool, entry);
    }
  }
  sessionsList.sort((a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0));
  const dailyRows = Object.entries(daily).sort(([a], [b]) => a.localeCompare(b)).slice(-30)
    .map(([date, row]) => ({ date, ...row }));
  const topWaste = [...wasteByTool.values()]
    .sort((a, b) => b.chars - a.chars || b.count - a.count).slice(0, 8);
  const topRecalled = [...recallByTool.values()]
    .sort((a, b) => b.count - a.count || b.searches - a.searches).slice(0, 8);
  return {
    ok: true,
    schemaVersion: STATS_SCHEMA,
    version: VERSION,
    generatedAt: Date.now(),
    legacy: legacySummary || undefined,
    overall: summarizeTotals(aggregate),
    usage: summarizeUsage(usageAggregate),
    sessions: sessionsList,
    daily: dailyRows,
    topWaste,
    topRecalled,
    config: {
      enabled: options.enabled !== false,
      preset: PRESET_NAMES.includes(options.preset) ? options.preset : 'auto',
      rules: normalizeRules(options.rules),
      neverHideTools: normalizeNeverHideTools(options.neverHideTools),
      oldThreshold: options.oldThreshold,
      oldHead: options.oldHead,
      oldTail: options.oldTail,
      recentThreshold: options.recentThreshold,
      recentHead: options.recentHead,
      recentTail: options.recentTail,
      currentThreshold: options.currentThreshold,
      currentHead: options.currentHead,
      currentTail: options.currentTail,
      argsMinChars: options.argsMinChars,
      argsHead: options.argsHead,
      argsTail: options.argsTail,
      compactResults: options.compactResults !== false,
      compactArgs: options.compactArgs !== false,
      dedupeResults: options.dedupeResults !== false,
      groupMcpServers: options.groupMcpServers !== false,
      stripIdleReasoning: options.stripIdleReasoning !== false,
      hideToolGroups: options.hideToolGroups !== false,
      autoActivate: options.autoActivate !== false,
      jsonMinifyThreshold: options.jsonMinifyThreshold,
      maxRecallChars: options.maxRecallChars,
      maxShrinkPercent: options.maxShrinkPercent,
      reserveRecentTurns: options.reserveRecentTurns,
    },
    errors: { count: errorCount, last: lastError || undefined },
  };
}

function recallText(state, args) {
  const ref = typeof args.ref === 'string' ? args.ref.trim() : '';
  if (!ref) return 'recall 需要 ref（工具压缩结果里给出的 ref，例如 m00005）。';
  const entry = state.refs.get(ref);
  if (!entry) return `未找到 ref=${ref}。只有被压缩过的工具结果才能 recall；请使用结果消息里的 ref。`;
  const maxChars = Math.max(200, Math.min(3500, Number(state.maxRecallChars) || 3000));
  const text = entry.text;
  const query = typeof args.query === 'string' ? args.query : '';
  if (query) {
    const needle = query.toLowerCase();
    const haystack = text.toLowerCase();
    const hits = [];
    let from = 0;
    while (hits.length < 6) {
      const at = haystack.indexOf(needle, from);
      if (at < 0) break;
      hits.push(at);
      from = at + Math.max(1, needle.length);
    }
    if (!hits.length) return `ref=${ref}（来源工具：${entry.tool || '未知'}）中未找到 query="${query}"（原文 ${text.length} 字符）。`;
    const lines = [`ref=${ref}（来源工具：${entry.tool || '未知'}）中 "${query}" 命中 ${hits.length} 处（原文 ${text.length} 字符）：`];
    let used = lines[0].length;
    for (const at of hits) {
      const start = Math.max(0, at - 180);
      const end = Math.min(text.length, at + query.length + 180);
      const snippet = text.slice(start, end).replace(/\n/g, ' ');
      const line = `@${at}: …${snippet}…`;
      if (used + line.length > maxChars) break;
      lines.push(line);
      used += line.length + 1;
    }
    lines.push(`用 recall(offset=${Math.max(0, hits[0] - 100)}, limit=${Math.min(1500, maxChars)}) 查看命中附近全文。`);
    return lines.join('\n').slice(0, maxChars);
  }
  let offset = Number.isFinite(Number(args.offset)) ? Math.max(0, Math.floor(Number(args.offset))) : 0;
  if (offset > text.length) offset = text.length;
  let limit = Number.isFinite(Number(args.limit)) ? Math.max(1, Math.floor(Number(args.limit))) : maxChars;
  limit = Math.min(limit, maxChars);
  const end = Math.min(text.length, offset + limit);
  const header = `ref=${ref}（来源工具：${entry.tool || '未知'}）原文 ${text.length} 字符，以下为 [${offset}, ${end})：\n`;
  return header + text.slice(offset, end);
}

function recordRecall(state, ref, entry, mode, chars) {
  if (!state || typeof ref !== 'string' || !ref) return;
  if (!isPlainObject(state.recallStats)) state.recallStats = {};
  const key = ref.slice(0, 48);
  let row = state.recallStats[key];
  if (!isPlainObject(row)) {
    row = state.recallStats[key] = {
      ref: key, tool: (entry && entry.tool) || 'tool', count: 0, chars: 0, searches: 0, lastAt: 0,
      via: { full: 0, query: 0, search: 0 },
    };
  }
  if (!isPlainObject(row.via)) row.via = { full: 0, query: 0, search: 0 };
  if (mode === 'search') {
    row.searches = safeNumber(row.searches) + 1;
  } else {
    const used = Math.max(0, safeNumber(chars));
    row.count = safeNumber(row.count) + 1;
    row.chars = safeNumber(row.chars) + used;
    state.totals.recalls = safeNumber(state.totals.recalls) + 1;
    state.totals.recallChars = safeNumber(state.totals.recallChars) + used;
  }
  row.via[mode] = safeNumber(row.via[mode]) + 1;
  row.lastAt = Date.now();
  recordEvent(state, 'recall', `${row.tool} · ${mode} · ${key}${mode === 'search' ? '' : ` · ${chars}字`}`);
  schedulePersist();
}

function lineNumberAt(text, at) {
  let line = 1;
  for (let i = text.indexOf('\n'); i >= 0 && i < at; i = text.indexOf('\n', i + 1)) line++;
  return line;
}

function searchRefs(state, args) {
  const query = args && typeof args.query === 'string' ? args.query.trim() : '';
  if (!query) return 'search 需要 query（要搜索的关键词）。';
  const maxChars = Math.max(200, Math.min(3500, Number(state.maxRecallChars) || 3000));
  const rawLimit = Number.isFinite(Number(args.hits)) ? args.hits : args.limit;
  const limit = Number.isFinite(Number(rawLimit)) ? Math.max(1, Math.min(12, Math.floor(Number(rawLimit)))) : 6;
  const needle = query.toLowerCase();
  const found = [];
  for (const [ref, entry] of state.refs.entries()) {
    if (!entry || typeof entry.text !== 'string') continue;
    const text = entry.text;
    const haystack = text.toLowerCase();
    const hits = [];
    let count = 0;
    let from = 0;
    while (count < 999) {
      const at = haystack.indexOf(needle, from);
      if (at < 0) break;
      count++;
      if (hits.length < 2) hits.push(at);
      from = at + Math.max(1, needle.length);
    }
    if (count > 0) found.push({ ref, entry, text, count, hits });
  }
  state.totals.searches = safeNumber(state.totals.searches) + 1;
  recordEvent(state, 'search', `"${query.slice(0, 60)}" · ${found.length} refs`);
  schedulePersist();
  if (!found.length) {
    return `没有 ref 命中 query="${query}"（当前缓存 ${state.refs.size} 个可召回 ref）。可以换一个更短的关键词，或直接 recall(ref=...) 看某条原文。`;
  }
  found.sort((a, b) => b.count - a.count || a.text.length - b.text.length);
  const shown = found.slice(0, limit);
  const lines = [`共 ${found.length} 个 ref 命中 "${query}"，显示前 ${shown.length} 个（完整原文用 action=recall + ref）：`];
  let used = lines[0].length;
  for (const item of shown) {
    const header = `ref=${item.ref} · 工具：${item.entry.tool || '未知'} · 命中 ${item.count} 处 · 原文 ${item.text.length} 字`;
    if (used + header.length + 12 > maxChars) break;
    lines.push(header);
    used += header.length + 1;
    let recorded = false;
    for (const at of item.hits) {
      const lineStart = item.text.lastIndexOf('\n', at - 1) + 1;
      let lineEnd = item.text.indexOf('\n', at + needle.length);
      if (lineEnd < 0) lineEnd = item.text.length;
      const snippet = item.text.slice(lineStart, lineEnd).trim().replace(/\s+/g, ' ').slice(0, 150);
      const line = `  L${lineNumberAt(item.text, at)} @${at}: ${snippet}`;
      if (used + line.length > maxChars - 20) break;
      lines.push(line);
      used += line.length + 1;
    }
    if (!recorded) recordRecall(state, item.ref, item.entry, 'search', 0);
  }
  lines.push(`看附近原文：recall(ref=..., query="${query}") 或 recall(ref=..., offset=0, limit=1500)。`);
  return lines.join('\n').slice(0, maxChars);
}

function recoverRefFromSession(state, ref, session) {
  if (!session) return null;
  let events = [];
  try {
    if (typeof session.snapshotEvents === 'function') events = session.snapshotEvents();
    else if (Array.isArray(session.log)) events = session.log;
  } catch { events = []; }
  const restore = (text, tool, kind, dedupeSaved = 0) => {
    rememberRef(state, ref, text, tool || 'tool', { recovered: true });
    rememberLedger(state, ref, kind, text.length, dedupeSaved, 0, tool || 'tool');
    return state.refs.get(ref);
  };
  const dedupeKind = isDedupeRef(ref);
  if (dedupeKind) {
    let bare = ref.startsWith('dd:') ? ref.slice(3) : ref.slice(1);
    bare = bare.replace(/-\d+$/, '');
    for (const ev of events) {
      const msg = ev && ev.type === 'tool/result' ? (ev.data && ev.data.message) : null;
      if (!msg || !Array.isArray(msg.content)) continue;
      const callName = typeof msg.name === 'string' ? msg.name : '';
      for (const block of msg.content) {
        if (block && block.type === 'text' && typeof block.text === 'string' && hashText(block.text) === bare) {
          // The marginal dedupe saving is original bytes minus the tombstone
          // actually shown on the surface. Scan replacements for that marker.
          let markerLen = 0;
          const markerStart = `[TS去重 ref=${ref} `;
          for (const other of events) {
            const shown = other && other.type === 'tool/result' ? (other.data && other.data.message) : null;
            if (!shown || !Array.isArray(shown.content)) continue;
            for (const b of shown.content) {
              if (b && b.type === 'text' && typeof b.text === 'string' && b.text.startsWith(markerStart) && b.text.endsWith(']')) {
                markerLen = b.text.length;
                break;
              }
            }
            if (markerLen) break;
          }
          return restore(block.text, callName, 'dedupe', markerLen ? Math.max(0, block.text.length - markerLen) : 0);
        }
      }
    }
    return null;
  }
  for (const ev of events) {
    const msg = ev && ev.type === 'tool/result' ? (ev.data && ev.data.message) : null;
    if (!msg || !Array.isArray(msg.content)) continue;
    const callName = typeof msg.name === 'string' ? msg.name : '';
    const hashAt = ref.indexOf('#');
    const msgId = hashAt >= 0 ? ref.slice(0, hashAt) : ref;
    const texts = msg.content.filter((b) => b && b.type === 'text' && typeof b.text === 'string');
    if (msg.id === msgId) {
      if (hashAt < 0 && texts.length === 1) return restore(texts[0].text, callName, 'compact');
      if (hashAt >= 0) {
        const idx = Number(ref.slice(hashAt + 1));
        if (Number.isInteger(idx) && idx >= 0 && idx < texts.length) return restore(texts[idx].text, callName, 'compact');
      }
    } else if (!msg.id) {
      // Synthetic messages without an id use the documented deterministic fallback.
      const idx = hashAt >= 0 ? Number(ref.slice(hashAt + 1)) : (texts.length === 1 ? 0 : -1);
      if (idx >= 0 && idx < texts.length) {
        const base = `${callName || 'tool'}-${hashText(texts[idx].text)}`;
        const owner = texts.length > 1 ? `${base}#${idx}` : base;
        if (msgId === owner) return restore(texts[idx].text, callName, 'compact');
      }
    }
  }
  return null;
}

function handleTool(args, exec, config) {
  const action = args && typeof args.action === 'string' ? args.action : '';
  const state = sessionState(exec?.agent?.session?.id ?? exec?.agent?.session?.header?.id);
  if (!(state.loadedGroups instanceof Set)) state.loadedGroups = new Set();
  if (action === 'status') {
    const summary = summarizeTotals(state.totals);
    return JSON.stringify({
      version: VERSION,
      schemaVersion: STATS_SCHEMA,
      enabled: config.enabled,
      preset: config.preset,
      paused: state.paused === true,
      activeGroups: activeGroupsFor(state, config),
      hiddenNow: hiddenGroupsFor(state, config).length,
      loadedGroups: [...state.loadedGroups],
      toolGroups: toolGroupRows(state, config),
      lastRequest: state.lastRequest,
      hasRequestObservation: state.totals.requests > 0,
      totals: {
        requests: state.totals.requests,
        toolsCharsSaved: state.totals.toolsCharsSaved,
        messageCharsSaved: state.totals.messageCharsSaved,
        compactedResults: state.totals.compacted,
        dedupedResults: state.totals.dedupedResults,
        dedupCharsSaved: state.totals.dedupCharsSaved,
        compactedArgs: state.totals.compactedArgs,
        reasoningCharsSaved: state.totals.reasoningSaved,
        argsCharsSaved: state.totals.argsCharsSaved,
        estTokensSaved: summary.savedTokens,
        baseTokens: summary.baseTokens,
        savedPercent: summary.savedPercent,
        recalls: summary.recalls,
        searches: summary.searches,
        categories: summary.categories,
      },
      errors: { count: errorCount, last: lastError || undefined },
    });
  }
  if (action === 'list') {
    if (!config.hideToolGroups) return '工具组折叠已关闭（hideToolGroups=false），所有工具都可见。';
    const rows = toolGroupRows(state, config).filter((row) => row.count > 0);
    const hidden = rows.filter((row) => row.hidden);
    const names = rows.map((row) => row.id).join(', ');
    if (!hidden.length) return `当前没有隐藏的工具组。已知组：${names || '（尚未同步工具列表）'}`;
    const lines = hidden.map((row) => `${row.id}（${row.label}，${row.count} 个）：${row.tools.slice(0, 3).join(', ')}${row.count > 3 ? ' …' : ''}`);
    return '当前隐藏的工具组：\n' + lines.join('\n') + '\n用 token_saver({action:"load",groups:["组名"]}) 加载；下个模型步生效。';
  }
  if (action === 'load' || action === 'unload') {
    if (!config.hideToolGroups) return '工具组折叠已关闭，无需加载或卸载。';
    const requested = Array.isArray(args.groups) ? args.groups : (typeof args.groups === 'string' ? args.groups.split(/[,，\s]+/) : []);
    if (!requested.length) return `${action} 需要 groups 数组，例如 ["vision","schedule"] 或 ["all"]。`;
    const rows = toolGroupRows(state, config);
    const groupIds = new Set(rows.map((row) => row.id));
    const touched = [];
    const unknown = [];
    const activate = action === 'load';
    for (const raw of requested) {
      const name = String(raw || '').trim();
      if (!name) continue;
      if (name.toLowerCase() === 'all' || name === '*') {
        for (const id of groupIds) {
          if (activate) state.loadedGroups.add(id); else state.loadedGroups.delete(id);
        }
        touched.push(`all(${groupIds.size})`);
        continue;
      }
      if (groupIds.has(name)) {
        if (activate) state.loadedGroups.add(name); else state.loadedGroups.delete(name);
        const count = rows.find((row) => row.id === name)?.count || 0;
        touched.push(`${name}(${count})`);
        continue;
      }
      const owner = state.currentTools.find((tool) => tool === name);
      const groupId = owner ? groupFor(owner, config) : null;
      if (groupId) {
        if (activate) state.loadedGroups.add(groupId); else state.loadedGroups.delete(groupId);
        touched.push(`${name}→${groupId}`);
      } else if (typeof name === 'string' && name.startsWith('mcp:')) {
        // Unknown dynamic group may not be registered yet; remember the intent.
        if (activate) state.loadedGroups.add(name); else state.loadedGroups.delete(name);
        touched.push(`${name}(0)`);
      } else {
        unknown.push(name);
      }
    }
    const verb = activate ? '已加载' : '已卸载';
    if (touched.length) recordEvent(state, 'tools', `${verb} ${touched.join(', ').slice(0, 160)}`);
    return `${verb}：${touched.join(', ') || '无'}${unknown.length ? `；未知：${unknown.join(', ')}` : ''}。将在本工具返回前更新限制，下个模型步生效。`;
  }
  if (action === 'recall') {
    state.maxRecallChars = config.maxRecallChars;
    const wanted = args && typeof args.ref === 'string' ? args.ref.trim() : '';
    if (wanted && !state.refs.has(wanted)) {
      try { recoverRefFromSession(state, wanted, exec?.agent?.session); } catch { /* leave refs intact */ }
    }
    const output = recallText(state, args || {});
    if (wanted && state.refs.has(wanted)) {
      const mode = args && typeof args.query === 'string' && args.query.trim() ? 'query' : 'full';
      recordRecall(state, wanted, state.refs.get(wanted), mode, output.length);
    }
    return output;
  }
  if (action === 'search') {
    state.maxRecallChars = config.maxRecallChars;
    return searchRefs(state, args || {});
  }
  return '未知 action。可用：status（请求级节省统计）、list（隐藏工具组）、load/unload（加载/卸载组或工具）、recall（取回压缩/去重原文）、search（在已压缩原文里搜关键词）。';
}

const TOOL_DESCRIPTION =
  '省 Token 管家：查看真实请求级节省、按需加载/卸载工具组、取回被压缩/去重结果的完整原文。' +
  'action: status=请求级实测统计；list=当前隐藏的工具组；load/unload + groups=[组名、工具名或 "all"]=在下个模型步启用/隐藏该组（组：cua、subagent、acp、goals、jobs、qq、vision、imagegen、ai、schedule、plugin、workflow、meme、mcpres、purge、worktree、remote、webmcp；其他 MCP server 自动按 mcp:<server> 分组）；' +
  'recall + ref=取回工具结果原文（可选 offset、limit、query 关键词）；search + query=在所有已压缩原文中搜索关键词（可选 limit）；压缩/去重标记里带有 ref，完整原文不进入模型请求但可由 recall 精确取回。';

const TOOL_PARAMETERS = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ['status', 'list', 'load', 'unload', 'recall', 'search'], description: '操作' },
    groups: { type: 'array', items: { type: 'string' }, description: 'load/unload 时的组名或工具名' },
    ref: { type: 'string', description: 'recall 时结果消息里的 ref' },
    offset: { type: 'integer', minimum: 0, description: 'recall 起始字符偏移' },
    limit: { type: 'integer', minimum: 1, maximum: 3500, description: 'recall 返回字符数' },
    query: { type: 'string', description: 'recall 时定位关键词；search 时必填' },
    hits: { type: 'integer', minimum: 1, maximum: 12, description: 'search 最多显示几个命中的 ref' },
  },
  required: ['action'],
  additionalProperties: false,
};

const TOGGLE_KEYS = new Set([
  'hideToolGroups', 'compactResults', 'compactArgs', 'stripIdleReasoning',
  'autoActivate', 'dedupeResults', 'groupMcpServers',
]);

function persistPrefsFromConfig(cfg) {
  storedPrefs = {
    preset: cfg.preset,
    rules: normalizeRules(cfg.rules),
    neverHideTools: normalizeNeverHideTools(cfg.neverHideTools),
    maxShrinkPercent: cfg.maxShrinkPercent,
    reserveRecentTurns: cfg.reserveRecentTurns,
    loaded: true,
  };
}

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  response.end(body);
}

async function readJsonBody(request, maxBytes = 65536) {
  if (request && isPlainObject(request.body)) return request.body;
  if (!request || typeof request.on !== 'function') return {};
  return await new Promise((resolve, reject) => {
    let bytes = 0;
    const chunks = [];
    request.on('data', (chunk) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      bytes += buffer.length;
      if (bytes > maxBytes) {
        reject(new Error('request-too-large'));
        if (typeof request.destroy === 'function') request.destroy();
        return;
      }
      chunks.push(buffer);
    });
    request.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('invalid-json'));
      }
    });
    request.on('error', () => reject(new Error('request-error')));
  });
}

async function handleControlRequest(request, cfg, ctx) {
  const body = await readJsonBody(request);
  const action = typeof body.action === 'string' ? body.action : '';
  if (action === 'preset') {
    const preset = typeof body.preset === 'string' ? body.preset : '';
    if (!applyPresetToConfig(cfg, preset)) throw new Error('invalid-preset');
    persistPrefsFromConfig(cfg);
    syncAllAgents(activeCtx || ctx, cfg);
    for (const [, state] of sessions) recordEvent(state, 'preset', preset);
  } else if (action === 'pause') {
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId : '';
    if (!sessionId || sessionId.length > MAX_SESSION_ID_CHARS) throw new Error('invalid-session');
    const state = sessionState(sessionId);
    state.paused = body.paused !== false;
    recordEvent(state, 'pause', state.paused ? 'on' : 'off');
    syncAllAgents(activeCtx || ctx, cfg);
  } else if (action === 'rules') {
    if (!Array.isArray(body.rules)) throw new Error('invalid-rules');
    cfg.rules = normalizeRules(body.rules);
    persistPrefsFromConfig(cfg);
    for (const [, state] of sessions) recordEvent(state, 'rules', `${cfg.rules.length} rules`);
  } else if (action === 'neverHideTools') {
    const raw = body.neverHideTools !== undefined ? body.neverHideTools : body.patterns;
    if (!Array.isArray(raw) && typeof raw !== 'string') throw new Error('invalid-never-hide-tools');
    cfg.neverHideTools = normalizeNeverHideTools(raw);
    persistPrefsFromConfig(cfg);
    syncAllAgents(activeCtx || ctx, cfg);
    for (const [, state] of sessions) recordEvent(state, 'tools', `pin ${cfg.neverHideTools.join(', ').slice(0, 150)}`);
  } else if (action === 'tuning') {
    if (body.maxShrinkPercent !== undefined && !Number.isFinite(Number(body.maxShrinkPercent))) throw new Error('invalid-max-shrink');
    if (body.reserveRecentTurns !== undefined && !Number.isFinite(Number(body.reserveRecentTurns))) throw new Error('invalid-reserve-turns');
    if (body.maxShrinkPercent !== undefined) cfg.maxShrinkPercent = Math.max(10, Math.min(95, Math.round(Number(body.maxShrinkPercent))));
    if (body.reserveRecentTurns !== undefined) cfg.reserveRecentTurns = Math.max(0, Math.min(5, Math.floor(Number(body.reserveRecentTurns))));
    persistPrefsFromConfig(cfg);
    for (const [, state] of sessions) recordEvent(state, 'budget', `${cfg.maxShrinkPercent}% · keep ${cfg.reserveRecentTurns}`);
  } else if (action === 'toggle') {
    const key = typeof body.key === 'string' ? body.key : '';
    if (!TOGGLE_KEYS.has(key) || typeof body.value !== 'boolean') throw new Error('invalid-toggle');
    cfg[key] = body.value;
    if (key === 'hideToolGroups') syncAllAgents(activeCtx || ctx, cfg);
  } else {
    throw new Error('unknown-action');
  }
  // Control changes must survive a hard power loss right after the click.
  if (persistLoaded) flushPersist();
  else schedulePersist();
  return { ok: true, payload: buildStatsPayload(cfg) };
}

function registerStatsRoute(ctx, cfg) {
  if (typeof ctx.inject !== 'function') return;
  try {
    ctx.inject(['webServer'], (webCtx) => {
      if (!webCtx || !webCtx.webServer || typeof webCtx.webServer.register !== 'function') return;
      const controlRoute = {
        kind: 'exact',
        path: '/token-saver/control',
        auth: 'required',
        async handler(request, response) {
          try {
            const method = String(request?.method || 'GET').toUpperCase();
            if (method !== 'POST') {
              response.writeHead(405, { allow: 'POST' });
              response.end();
              return;
            }
            const result = await handleControlRequest(request, cfg, ctx);
            sendJson(response, 200, result);
          } catch (error) {
            const message = String(error?.message || error);
            const status = message === 'request-too-large' ? 413 : 400;
            try {
              sendJson(response, status, { ok: false, error: message.slice(0, 80) });
            } catch { /* connection already closed */ }
          }
        },
      };
      const route = {
        kind: 'exact',
        path: '/token-saver/stats',
        auth: 'required',
        handler(request, response) {
          try {
            const method = String(request?.method || 'GET').toUpperCase();
            if (method !== 'GET' && method !== 'HEAD') {
              response.writeHead(405, { allow: 'GET, HEAD' });
              response.end();
              return;
            }
            const body = JSON.stringify(buildStatsPayload(cfg));
            response.writeHead(200, {
              'content-type': 'application/json; charset=utf-8',
              'cache-control': 'no-store',
              'x-content-type-options': 'nosniff',
            });
            response.end(method === 'HEAD' ? undefined : body);
          } catch (error) {
            errorCount++;
            lastError = `stats route: ${String(error?.message || error).slice(0, 160)}`;
            try {
              response.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
              response.end(JSON.stringify({ ok: false, error: 'stats-unavailable' }));
            } catch {
              // Response already closed.
            }
          }
        },
      };
      const install = () => {
        webCtx.webServer.register(route);
        webCtx.webServer.register(controlRoute);
      };
      if (typeof webCtx.effect === 'function') {
        webCtx.effect(install, 'token-saver: /token-saver/stats');
      } else {
        install();
      }
    });
  } catch (error) {
    errorCount++;
    lastError = `stats route: ${String(error?.message || error).slice(0, 160)}`;
  }
}

function sessionIdOf(agent) {
  const id = agent?.session?.id ?? agent?.session?.header?.id;
  return typeof id === 'string' && id ? id : 'default';
}

function deepFreezeCopy(value) {
  if (typeof structuredClone !== 'function') return null;
  let cloned;
  try {
    cloned = structuredClone(value);
  } catch {
    return null; // never freeze or mutate a live DSH object
  }
  const freeze = (node) => {
    if (!node || typeof node !== 'object' || Object.isFrozen(node)) return node;
    for (const key of Object.keys(node)) freeze(node[key]);
    return Object.freeze(node);
  };
  return freeze(cloned);
}

function hasTsMarker(msg) {
  return Array.isArray(msg?.content) && msg.content.some((block) =>
    block && block.type === 'text' && typeof block.text === 'string' &&
    (block.text.startsWith('[TS压缩 ref=') || block.text.startsWith('[TS去重 ref=')));
}

async function onPostExecute(exec, result, next, cfg, ctx) {
  const decision = await next();
  if (!ctx) return decision;
  try {
    if (exec && exec.name === 'token_saver') {
      const state = sessionState(sessionIdOf(exec.agent));
      // handleTool already updated loadedGroups; install the new restriction
      // before this tool returns so the next ToolStep capture sees it.
      syncAgentRestriction(ctx, exec.agent, cfg, state);
    }
  } catch (error) {
    errorCount++;
    lastError = `post-execute: ${String(error?.message || error).slice(0, 160)}`.slice(0, 200);
  }
  return decision;
}

function estimateToolSchemaChars(tool) {
  if (!tool || typeof tool.name !== 'string') return 0;
  try {
    return JSON.stringify({
      name: tool.name,
      description: typeof tool.description === 'string' ? tool.description : '',
      parameters: tool.parameters ?? tool.inputSchema ?? tool.schema ?? {},
    }).length;
  } catch {
    try { return JSON.stringify(tool).length; } catch { return 0; }
  }
}

function disposeAgentRestriction(agent) {
  const rec = agentRestrictions.get(agent);
  if (!rec) return;
  try { if (typeof rec.dispose === 'function') rec.dispose(); } catch { /* already disposed */ }
  rec.dispose = null;
}

function syncAgentRestriction(ctx, agent, cfg, knownState) {
  if (!agent || typeof agent !== 'object') return;
  const tools = ctx?.tools;
  if (!tools || typeof tools.getAll !== 'function') return;
  const id = sessionIdOf(agent);
  const state = knownState || sessionState(id);
  let rec = agentRestrictions.get(agent);
  if (!rec) { rec = { dispose: null, knownTools: new Set() }; agentRestrictions.set(agent, rec); }
  try {
    for (const tool of (tools.getAll() || [])) if (tool && typeof tool.name === 'string') rec.knownTools.add(tool.name);
  } catch { /* unscoped view may be unavailable on some hosts */ }
  try {
    for (const tool of (tools.getAll(agent) || [])) if (tool && typeof tool.name === 'string') rec.knownTools.add(tool.name);
  } catch { /* keep names discovered on an earlier turn */ }
  state.currentTools = [...rec.knownTools];
  const schemaMap = new Map();
  try {
    for (const tool of (tools.getAll() || [])) {
      if (tool && typeof tool.name === 'string') schemaMap.set(tool.name, estimateToolSchemaChars(tool));
    }
  } catch { /* best effort schema estimate */ }
  state.toolSchemaChars = schemaMap;
  if (!cfg || cfg.enabled === false || cfg.hideToolGroups === false || state.paused === true) {
    disposeAgentRestriction(agent);
    return;
  }
  const loaded = state.loadedGroups instanceof Set ? state.loadedGroups : new Set();
  const deny = [];
  for (const name of rec.knownTools) {
    if (name === 'run_code') continue;
    const group = groupFor(name, cfg);
    if (group && !loaded.has(group)) deny.push(name);
  }
  const scopedTools = agent.ctx && agent.ctx.tools;
  if (!scopedTools || typeof scopedTools.restrict !== 'function') return;
  let nextDispose = null;
  try {
    if (deny.length) nextDispose = scopedTools.restrict({ deny });
  } catch (error) {
    errorCount++;
    lastError = `tools.restrict: ${String(error?.message || error).slice(0, 150)}`.slice(0, 200);
    return; // retain the previous working restriction
  }
  disposeAgentRestriction(agent);
  rec.dispose = nextDispose;
}

function syncAllAgents(ctx, cfg) {
  let list = [];
  try { list = ctx?.agents?.list?.() || []; } catch { list = []; }
  for (const agent of list) {
    try { syncAgentRestriction(ctx, agent, cfg); } catch (error) {
      errorCount++;
      lastError = `agent sync: ${String(error?.message || error).slice(0, 150)}`.slice(0, 200);
    }
  }
}

function disposeAllAgentRestrictions(ctx) {
  let list = [];
  try { list = ctx?.agents?.list?.() || []; } catch { list = []; }
  for (const agent of list) disposeAgentRestriction(agent);
}

function rememberRef(state, ref, text, tool, meta) {
  const old = state.refs.get(ref);
  if (old) {
    state.refChars -= old.text.length;
    state.refs.delete(ref);
  }
  state.refs.set(ref, { text, tool, ...(meta && typeof meta === 'object' ? meta : {}) });
  state.refChars += text.length;
  while (state.refChars > MAX_REF_CHARS && state.refs.size > 1) {
    const [key, value] = state.refs.entries().next().value;
    state.refs.delete(key);
    state.refChars -= value.text.length;
  }
}

function compactSurfacePreStep(payload, cfg, meter) {
  const session = payload?.agent?.session;
  if (!session || !session.surface || typeof session.deriveEventMessage !== 'function' || typeof session.append !== 'function') return;
  if (preStepBusy.has(session)) return;
  const nodeSeqs = [...session.surface.nodes];
  if (!nodeSeqs.length) return;
  preStepBusy.add(session);
  try {
    const state = sessionState(sessionIdOf(payload.agent));
    if (state.paused) return;
    const pairs = [];
    for (const seq of nodeSeqs) {
      let event;
      if (typeof session.eventAt === 'function') event = session.eventAt(seq);
      else if (Array.isArray(session.log)) event = session.log[seq];
      if (!event) continue;
      const msg = session.deriveEventMessage(event);
      if (!msg) continue;
      pairs.push({ seq, event, msg, index: pairs.length });
    }
    if (!pairs.length) return;
    const turns = userTurnIndices(pairs.map((pair) => pair.msg));
    const reserveN = Math.max(0, Math.min(5, Math.floor(Number(cfg.reserveRecentTurns) || 0)));
    const humanList = Array.isArray(turns.humanIndices) ? turns.humanIndices : [];
    const reserveStart = reserveN > 0 && humanList.length
      ? humanList[Math.max(0, humanList.length - reserveN)]
      : Infinity;
    const contextBaseChars = textSizeOfMessages(pairs.map((pair) => pair.msg));
    const maxShrinkPercent = Math.max(10, Math.min(95, Math.round(Number(cfg.maxShrinkPercent) || 65)));
    const budgetLimit = Math.floor(contextBaseChars * maxShrinkPercent / 100);
    let budgetUsed = 0;
    let budgetHit = 0;
    if (isWeakTitle(state.title)) {
      const title = deriveTitle(pairs.map((pair) => pair.msg));
      if (title) state.title = title;
    }
    let latestToolIndex = -1;
    for (const { msg, index } of pairs) if (msg.role === 'tool') latestToolIndex = index;
    const callNames = new Map();
    for (const { msg } of pairs) {
      if (msg.role !== 'assistant' || !Array.isArray(msg.content)) continue;
      for (const block of msg.content) {
        if (block && block.type === 'tool-call' && typeof block.id === 'string' && typeof block.name === 'string') {
          callNames.set(block.id, block.name);
        }
      }
    }
    if (!(state.dedupeSeen instanceof Map)) state.dedupeSeen = new Map();
    const dedupeSeen = state.dedupeSeen;
    // Seeds produced by this pass become visible to later blocks in the same
    // pass (e.g. two identical tool results). They are still committed to the
    // persistent map only after their surface append succeeds.
    const passSeen = new Map();
    for (const { seq, event, msg, index } of pairs) {
      if (event.type !== 'tool/result' || !msg || msg.role !== 'tool' || msg.isError === true) continue;
      const toolName = callNames.get(msg.toolCallId) || (typeof msg.name === 'string' ? msg.name : '');
      if (toolName === 'token_saver' || hasTsMarker(msg) || !Array.isArray(msg.content)) continue;
      const tier = tierForMessage(index, turns);
      // Keep the requested number of newest human turns fully raw so the
      // model always has intact working material for the current task.
      if (index >= reserveStart) continue;
      // Keep the newest tool result raw (it is what the model is working from).
      // Older results in the current turn may be compacted, but never deduped.
      if (tier === 'current' && index >= latestToolIndex) continue;
      // Dedupe also keeps the newest completed turn untouched: only results
      // strictly before the preceding real human message are candidates.
      const dedupeEligible = cfg.dedupeResults !== false && turns.prevHuman >= 0 && index < turns.prevHuman;
      let before = 0;
      let after = 0;
      let dedupCharsSaved = 0;
      const newContent = [];
      const pendingRefs = [];
      const pendingSeen = [];
      let changed = false;
      let blockIndex = 0;
      for (const block of msg.content) {
        if (!block || block.type !== 'text' || typeof block.text !== 'string') {
          newContent.push(block);
          continue;
        }
        const myIndex = blockIndex++;
        const originKey = `${typeof msg.id === 'string' && msg.id ? msg.id : `seq:${seq}`}:${myIndex}`;
        const raw = block.text;
        const rule = ruleDecision(cfg, toolName, raw);
        // `never` means this tool's results are part of the request and must
        // stay byte-for-byte intact: no compaction, no dedupe, no seed.
        if (rule === 'never') {
          newContent.push(block);
          continue;
        }
        const forceCompact = rule === 'always';
        const compactionEnabled = forceCompact || cfg.compactResults !== false;
        // With compactResults:false neither normalization nor minification is
        // applied at all: dedupe compares the untouched raw strings.
        let text = raw;
        if (compactionEnabled) {
          text = normalizeText(raw);
          text = maybeMinifyJson(text, cfg.jsonMinifyThreshold);
        }
        const info = forceCompact
          ? compactToolText(text, tier, forcedCompactionConfig(cfg, tier, text.length))
          : (compactionEnabled ? compactToolText(text, tier, cfg) : null);
        const textBlocks = msg.content.filter((b) => b && b.type === 'text').length;
        const idBase = typeof msg.id === 'string' && msg.id ? msg.id : `${toolName || 'tool'}-${hashText(raw)}`;
        let compactRef = '';
        let baseline = raw;
        if (info) {
          const compactBase = textBlocks > 1 ? `${idBase}#${myIndex}` : idBase;
          compactRef = pickRef(state, compactBase, raw);
          const candidate = `[TS压缩 ref=${compactRef} 原${raw.length}字 省略${info.omitted}字]\n${info.headText}\n[...中间省略...]\n${info.tailText}`;
          if (candidate.length < raw.length) baseline = candidate;
        }
        let replacement = baseline;
        let pendingRef = compactRef && baseline !== raw ? { ref: compactRef, text: raw, tool: toolName || 'tool', kind: 'compact' } : null;
        let usedCompaction = baseline !== raw;
        let usedDedupe = false;
        let firstPointer = '';
        let dedupeEntry = null;
        if (dedupeEligible && text) {
          const h = hashText(text);
          const bucket = [...(dedupeSeen.get(h) || []), ...(passSeen.get(h) || [])];
          for (const candidate of bucket) {
            let candidateText = candidate.text;
            if (candidateText === undefined) {
              const stored = candidate.ref ? state.refs.get(candidate.ref) : null;
              if (!stored || typeof stored.text !== 'string') continue;
              candidateText = maybeMinifyJson(normalizeText(stored.text), cfg.jsonMinifyThreshold);
            }
            if (candidateText === text) {
              // A raw first occurrence is itself in the registry; never fold
              // the original against its own seed on the next pre-step.
              if (candidate.rawOrigin === originKey) continue;
              dedupeEntry = candidate;
              break;
            }
          }
          if (dedupeEntry) {
            firstPointer = dedupeEntry.pointerRef || '';
            const dBase = `dd:${hashText(raw)}`;
            const dRef = pickRef(state, dBase, raw);
            const marker = `[TS去重 ref=${dRef} 同前文${firstPointer ? ` ref=${firstPointer}` : ''} 原${raw.length}字]`;
            const gain = baseline.length - marker.length;
            if (gain >= MIN_DEDUPE_GAIN) {
              replacement = marker;
              pendingRef = { ref: dRef, text: raw, tool: toolName || 'tool', kind: 'dedupe' };
              usedDedupe = true;
              usedCompaction = false;
              dedupCharsSaved += gain;
            }
          }
        }
        if (replacement.length < raw.length) {
          const gain = raw.length - replacement.length;
          if (budgetUsed + gain > budgetLimit) {
            replacement = raw;
            pendingRef = null;
            usedCompaction = false;
            usedDedupe = false;
            dedupeEntry = null;
            if (gain > budgetHit) budgetHit = gain;
          } else {
            budgetUsed += gain;
          }
        }
        if (replacement !== raw) {
          changed = true;
          before += raw.length;
          after += replacement.length;
          if (pendingRef) {
            if (usedDedupe) pendingRef.dedupeCharsSaved = dedupCharsSaved;
            pendingRef.savedChars = Math.max(0, raw.length - replacement.length);
            pendingRefs.push(pendingRef);
          }
          if (dedupeEligible && text && !dedupeEntry) {
            // Defer registration until append succeeds; a ref that was never
            // installed on the surface must not become a trusted first copy.
            const finalRef = usedCompaction ? compactRef : '';
            pendingSeen.push({
              key: hashText(text),
              entry: { ref: finalRef || undefined, text: finalRef ? undefined : text, pointerRef: finalRef },
            });
            const h = hashText(text);
            if (!passSeen.has(h)) passSeen.set(h, []);
            passSeen.get(h).push({ text, pointerRef: finalRef });
          }
          newContent.push({ ...block, text: replacement });
        } else {
          // Unchanged first occurrences (notably short raw results below the
          // compaction threshold) must still become dedupe seeds.
          if (dedupeEligible && text && !dedupeEntry) {
            registerDedupeSeen(state, hashText(text), { text, pointerRef: '', rawOrigin: originKey });
          }
          newContent.push(block);
        }
      }
      if (!changed || after >= before) continue;
      const original = msg;
      const frozen = deepFreezeCopy({ ...original, content: newContent });
      if (!frozen) continue; // cannot clone safely: leave live event untouched
      let shadowedTokens = Math.max(1, Math.ceil(before / 4));
      try {
        const estimated = meter && typeof meter.estimateMessage === 'function' ? meter.estimateMessage(original) : null;
        if (Number.isFinite(estimated) && estimated > 0) shadowedTokens = Math.floor(estimated);
      } catch { /* character fallback */ }
      try {
        session.append('compaction/prune', {
          shadowedRange: { start: seq, end: seq },
          shadowedSeqs: [seq],
          shadowedTokenCount: shadowedTokens,
        });
        session.append('tool/result', { ...event.data, message: frozen }, {
          surfaceOp: { op: 'replace', startSeq: seq, endSeq: seq },
          sourceEventSeqs: [seq],
        });
      } catch (error) {
        errorCount++;
        lastError = `pre-step surface: ${String(error?.message || error).slice(0, 160)}`.slice(0, 200);
        break;
      }
      for (const item of pendingRefs) {
        const kind = item.kind === 'dedupe' ? 'dedupe' : 'compact';
        const dedupeSaved = kind === 'dedupe' ? safeNumber(item.dedupeCharsSaved) : 0;
        rememberRef(state, item.ref, item.text, item.tool, { dedupeCharsSaved: dedupeSaved });
        rememberLedger(state, item.ref, kind, item.text.length, dedupeSaved, item.savedChars || 0, item.tool || 'tool');
      }
      for (const item of pendingSeen) registerDedupeSeen(state, item.key, item.entry);
    }
    if (budgetHit > 0 && (state.lastBudgetEventAt || 0) < Date.now() - 60000) {
      state.lastBudgetEventAt = Date.now();
      recordEvent(state, 'budget', `limit ${maxShrinkPercent}% · skipped ${budgetHit} chars`);
    }
  } finally {
    preStepBusy.delete(session);
  }
}

function recordRequest(options, state, cfg) {
  if (!state || !options || typeof options !== 'object') return null;
  if (state.paused === true) return null;
  const at = Date.now();
  const messages = Array.isArray(options.messages) ? options.messages : [];
  const sentTextChars = textSizeOfMessages(messages);
  let resultsSaved = 0;
  let compactedResults = 0;
  let dedupedResults = 0;
  let dedupCharsSaved = 0;
  const compactRe = /^\[TS压缩 ref=([^\s\]]+) 原(\d+)字/;
  const dedupRe = /^\[TS去重 ref=([^\s\]]+) 同前文(?:[^\]]*?) 原(\d+)字\]/;
  const seenRefs = new Set();
  for (const msg of messages) {
    if (!msg || msg.role !== 'tool' || !Array.isArray(msg.content)) continue;
    for (const block of msg.content) {
      if (!block || block.type !== 'text' || typeof block.text !== 'string') continue;
      const text = block.text;
      let match = compactRe.exec(text);
      let kind = 'compact';
      if (!match) { match = dedupRe.exec(text); kind = 'dedupe'; }
      if (!match) continue;
      const ref = match[1];
      if (seenRefs.has(ref)) continue;
      const ledger = state.ledger instanceof Map ? state.ledger.get(ref) : null;
      // Never trust the marker's claimed length or an unknown ref. Only the
      // plugin's own ledger (written on real replacement or durable recovery)
      // can establish what the model originally had.
      if (!ledger || ledger.kind !== kind) continue;
      const originalChars = ledger.origChars;
      const saved = Math.max(0, originalChars - text.length);
      if (saved <= 0) continue;
      seenRefs.add(ref);
      resultsSaved += saved;
      if (kind === 'compact') compactedResults++;
      else {
        dedupedResults++;
        dedupCharsSaved += Math.min(saved, safeNumber(ledger.dedupeCharsSaved));
      }
    }
  }
  const visibleTools = Array.isArray(options.tools) ? options.tools : [];
  const visibleNames = new Set();
  let sentToolsChars = 0;
  for (const tool of visibleTools) {
    if (!tool || typeof tool.name !== 'string') continue;
    visibleNames.add(tool.name);
    sentToolsChars += estimateToolSchemaChars(tool);
  }
  let toolsSaved = 0;
  let hiddenTools = 0;
  if (visibleTools.length > 0 && state.toolSchemaChars instanceof Map) {
    for (const [name, chars] of state.toolSchemaChars) {
      if (visibleNames.has(name) || !chars) continue;
      hiddenTools++;
      toolsSaved += chars;
    }
  }
  // Auxiliary LLM calls (automatic titles, summaries, etc.) carry neither
  // request tools nor a user-role message. They are real calls but must not
  // inflate the user's token-saver ratio.
  if (visibleTools.length === 0 && !messages.some((msg) => msg && msg.role === 'user')) return null;
  const savedChars = resultsSaved + toolsSaved;
  const sentChars = sentTextChars + sentToolsChars;
  const baseChars = sentChars + savedChars;
  const provider = typeof options.provider === 'string' ? options.provider.slice(0, 80) : '';
  const model = typeof options.model === 'string' ? options.model.slice(0, 120) : '';
  if (provider || model) state.lastModel = { provider, model };
  const item = {
    at,
    baseChars,
    savedChars,
    sentChars,
    savedPercent: baseChars > 0 ? Math.round((savedChars / baseChars) * 1000) / 10 : 0,
    estTokensSaved: Math.round(savedChars / 4),
    hiddenTools,
    toolsBeforeChars: sentToolsChars + toolsSaved,
    toolsAfterChars: sentToolsChars,
    messageCharsBefore: sentTextChars + resultsSaved,
    messageCharsAfter: sentTextChars,
    toolsCharsSaved: toolsSaved,
    resultsCharsSaved: resultsSaved,
    argsCharsSaved: 0,
    reasoningCharsSaved: 0,
    compactedResults,
    compactedArgs: 0,
    dedupedResults,
    dedupCharsSaved: Math.min(resultsSaved, dedupCharsSaved),
    provider: provider || undefined,
    model: model || undefined,
    autoPreset: state.lastAuto && PRESET_NAMES.includes(state.lastAuto.preset) ? state.lastAuto.preset : undefined,
  };
  state.lastUsedAt = at;
  state.lastRequest = { ...item };
  state.history.push(item);
  if (state.history.length > MAX_HISTORY) state.history.splice(0, state.history.length - MAX_HISTORY);
  state.totals.requests++;
  state.totals.baseChars += baseChars;
  state.totals.toolsCharsSaved += toolsSaved;
  state.totals.messageCharsSaved += resultsSaved;
  state.totals.compacted += compactedResults;
  state.totals.dedupedResults += dedupedResults;
  state.totals.dedupCharsSaved += Math.min(resultsSaved, dedupCharsSaved);
  // Daily rollup: only request/character aggregates are kept (never content).
  if (!isPlainObject(state.daily)) state.daily = {};
  const dayKey = localDateKey(at);
  let day = state.daily[dayKey];
  if (!isPlainObject(day)) day = state.daily[dayKey] = { requests: 0, savedChars: 0, baseChars: 0 };
  day.requests = safeNumber(day.requests) + 1;
  day.savedChars = safeNumber(day.savedChars) + savedChars;
  day.baseChars = safeNumber(day.baseChars) + baseChars;
  const dayKeys = Object.keys(state.daily).sort();
  while (dayKeys.length > MAX_DAILY_DAYS) {
    const oldest = dayKeys.shift();
    if (oldest) delete state.daily[oldest];
  }
  schedulePersist();
  return item;
}

function recordUsage(state, item, rawUsage) {
  if (!state || !item || item.usage) return;
  const usage = sanitizeUsage(rawUsage);
  if (!usage) return;
  item.usage = usage;
  if (state.lastRequest && state.lastRequest.at === item.at && state.lastRequest.sentChars === item.sentChars) {
    state.lastRequest.usage = usage;
  }
  const u = sanitizeUsageAggregate(state.usage);
  const sentChars = safeNumber(item.sentChars);
  u.requests += 1;
  u.inputTokens += usage.inputTokens;
  u.outputTokens += usage.outputTokens;
  u.totalTokens += usage.totalTokens;
  u.cacheReadTokens += usage.cacheReadTokens;
  u.cacheWriteTokens += usage.cacheWriteTokens;
  u.reasoningTokens += usage.reasoningTokens;
  u.comparedSentChars += sentChars;
  u.comparedSentTokens += Math.round(sentChars / 4);
  state.usage = u;
  schedulePersist();
}

async function onPreStep(payload, next, cfg, ctx) {
  const result = await next();
  if (!cfg.enabled) return result;
  try {
    let workCfg = cfg;
    const state = sessionState(sessionIdOf(payload?.agent));
    if (state.paused) {
      syncAgentRestriction(payload?.ctx || ctx, payload?.agent, cfg);
      return result;
    }
    if (cfg.preset === 'auto') {
      let oldMessages = [];
      try { oldMessages = payload?.agent?.session?.deriveMessages?.() || []; } catch { oldMessages = []; }
      const allMessages = oldMessages.concat(Array.isArray(payload?.messages) ? payload.messages : []);
      const info = autoPresetFor(textSizeOfMessages(allMessages), lastHumanTextOf(allMessages));
      const before = state.lastAuto ? `${state.lastAuto.preset}:${state.lastAuto.reason}` : '';
      if (!state.events) state.events = [];
      state.lastAuto = info;
      if (before !== `${info.preset}:${info.reason}`) {
        recordEvent(state, 'auto', `${info.preset} · ${info.reason} · ${info.contextChars}`);
        schedulePersist();
      }
      workCfg = effectiveConfigFor(cfg, info);
    }
    syncAgentRestriction(payload?.ctx || ctx, payload?.agent, workCfg);
    let meter = null;
    try { meter = ctx && typeof ctx.get === 'function' ? ctx.get('tokenMeter') : null; } catch { meter = null; }
    compactSurfacePreStep(payload, workCfg, meter);
  } catch (error) {
    errorCount++;
    lastError = `pre-step: ${String(error?.message || error).slice(0, 160)}`.slice(0, 200);
  }
  return result;
}

export function apply(ctx, config) {
  const rawConfig = config && typeof config === 'object' ? config : {};
  let cfg = normalizeConfig(rawConfig);
  ensureStatsLoaded();
  // UI choices are persisted inside token-saver-stats.json. When present they
  // are the user's latest intent and win over static plugin config; a fresh
  // install with no prefs uses config as before.
  if (isPlainObject(storedPrefs) && storedPrefs.loaded === true) {
    const merged = { ...rawConfig };
    if (storedPrefs.preset && PRESET_NAMES.includes(storedPrefs.preset)) merged.preset = storedPrefs.preset;
    if (Array.isArray(storedPrefs.rules)) merged.rules = storedPrefs.rules;
    if (Array.isArray(storedPrefs.neverHideTools)) merged.neverHideTools = storedPrefs.neverHideTools;
    if (Number.isFinite(storedPrefs.maxShrinkPercent)) merged.maxShrinkPercent = storedPrefs.maxShrinkPercent;
    if (Number.isFinite(storedPrefs.reserveRecentTurns)) merged.reserveRecentTurns = storedPrefs.reserveRecentTurns;
    cfg = normalizeConfig(merged);
  }
  activeConfig = cfg;
  activeCtx = ctx;
  const tool = {
    name: 'token_saver',
    description: TOOL_DESCRIPTION,
    parameters: TOOL_PARAMETERS,
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
    },
    execute: async (args, exec) => {
      try {
        return handleTool(args, exec, cfg);
      } catch (error) {
        return `token_saver 出错：${String(error?.message || error).slice(0, 300)}`;
      }
    },
  };
  ctx.tools.register(tool);
  // Existing agents: restrict before their next ToolStep capture.
  syncAllAgents(ctx, cfg);
  if (typeof ctx.on === 'function') {
    ctx.on('tools/post-execute', (exec, result, next) => onPostExecute(exec, result, next, cfg, ctx));
    ctx.on('agent/pre-step', (payload, next) => onPreStep(payload, next, cfg, ctx));
    ctx.on('agent/created', async (payload) => {
      try {
        syncAgentRestriction(ctx, payload?.agent, cfg);
      } catch (error) {
        errorCount++;
        lastError = `agent/created: ${String(error?.message || error).slice(0, 150)}`.slice(0, 200);
      }
      return undefined;
    });
    ctx.on('agent/disposed', (payload) => {
      try { disposeAgentRestriction(payload?.agent); } catch { /* best effort */ }
      return undefined;
    });
    // Read-only observation of the final request. Never mutate options, never
    // call next with a replacement, never record a saving not present here.
    ctx.on('llm/stream', (options, next) => {
      let output;
      try {
        output = next(options);
      } catch (error) {
        throw error;
      }
      let observedState = null;
      let observedItem = null;
      if (cfg.enabled) {
        try {
          const state = sessionState(typeof options?.sessionId === 'string' ? options.sessionId : 'default');
          observedState = state;
          observedItem = recordRequest(options, state, cfg);
        } catch (error) {
          errorCount++;
          lastError = `stream observe: ${String(error?.message || error).slice(0, 160)}`.slice(0, 200);
        }
      }
      if (observedItem && output && typeof output[Symbol.asyncIterator] === 'function') {
        return (async function* observeUsage() {
          for await (const chunk of output) {
            if (chunk && chunk.type === 'usage' && chunk.usage) {
              try { recordUsage(observedState, observedItem, chunk.usage); } catch { /* never break the stream */ }
            }
            yield chunk;
          }
        })();
      }
      return output;
    });
  }
  registerStatsRoute(ctx, cfg);
  if (typeof ctx.effect === 'function') {
    try {
      ctx.effect(() => () => {
        disposeAllAgentRestrictions(ctx);
        flushPersist();
      }, 'token-saver: lifecycle');
    } catch {
      // Lifecycle hook unavailable in lightweight test contexts.
    }
  }
}

export const __testing = {
  DEFAULTS, GROUPS, groupFor, groupListForState, dynamicGroupForTool, parseMcpTool, mcpGroupId,
  activeGroupsFor, hiddenGroupsFor, normalizeConfig, handleTool, sessionState,
  normalizeText, maybeMinifyJson, compactToolText, recordRequest, onPostExecute, onPreStep, syncAgentRestriction, syncAllAgents,
  compactSurfacePreStep, searchRefs, recordRecall, normalizeRules, ruleDecision, applyPresetToConfig,
  forcedCompactionConfig, handleControlRequest, readJsonBody, sanitizeDaily, sanitizeRecallStats,
  autoPresetFor, effectiveConfigFor, recordUsage, summarizeUsage, sanitizeUsage, recordEvent,
  PRESETS, PRESET_KEYS, PRESET_NAMES, RULE_MODES, RULE_TARGETS, pairThinkChars: null,
  storedPrefs: () => storedPrefs,
  activeConfig: () => activeConfig,
  reset: () => {
    sessions.clear();
    errorCount = 0;
    lastError = '';
    restoredStats.clear();
    persistLoaded = false;
    legacyStatsLoaded = false;
    legacySummary = null;
    storedPrefs = null;
    activeConfig = null;
    activeCtx = null;
    persistFile = persistOverride;
    preStepBusy = new WeakSet();
    agentRestrictions = new WeakMap();
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
  },
  buildStatsPayload,
  summarizeTotals,
  ensureStatsLoaded,
  flushPersist,
  setStatsFile: (file) => {
    persistOverride = typeof file === 'string' ? file : '';
    persistLoaded = false;
    legacyStatsLoaded = false;
    legacySummary = null;
    persistFile = persistOverride;
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
  },
  statsFile: () => persistFile,
  statsFilePath,
  sessions,
};
