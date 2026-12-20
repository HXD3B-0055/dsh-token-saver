import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

// The override lets the release staging check exercise a candidate file without
// touching the installed client. Normal `node --test test-client.mjs` uses the
// client.js sitting next to this test.
const here = path.dirname(fileURLToPath(import.meta.url));
const clientPath = process.env.TOKEN_SAVER_CLIENT_UNDER_TEST
  ? path.resolve(here, process.env.TOKEN_SAVER_CLIENT_UNDER_TEST)
  : path.join(here, 'client.js');
const source = fs.readFileSync(clientPath, 'utf8');

function makeReact() {
  const hooks = { slots: [], cursor: 0, effects: [] };
  const React = {
    Fragment: 'mock-fragment',
    createElement(type, props, ...children) {
      return { type, props: props || {}, children: children.flat(Infinity) };
    },
    useState(initial) {
      const index = hooks.cursor++;
      if (!(index in hooks.slots)) hooks.slots[index] = typeof initial === 'function' ? initial() : initial;
      return [hooks.slots[index], (next) => {
        hooks.slots[index] = typeof next === 'function' ? next(hooks.slots[index]) : next;
      }];
    },
    useCallback(fn) { return fn; },
    useRef(initial) {
      const index = hooks.cursor++;
      if (!(index in hooks.slots)) hooks.slots[index] = { current: initial };
      return hooks.slots[index];
    },
    useEffect(fn) { hooks.effects.push(fn); },
  };
  return {
    React, hooks,
    render(Component, props) { hooks.cursor = 0; return Component(props); },
  };
}

function loadClient(env = {}) {
  let definition;
  const window = { __ModuleLoader__: { load(value) { definition = value; } } };
  const requires = [];
  const react = env.react || makeReact().React;
  const evaluate = new Function('window', 'navigator', 'localStorage', 'document', 'URL', 'Blob', source);
  evaluate(window, env.navigator, env.storage, env.document, env.URL, env.Blob);
  assert.ok(definition, 'client must register a module');
  const mod = definition.factory((name) => {
    requires.push(name);
    return react;
  });
  return { definition, mod, requires };
}

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
  };
}

function exerciseApply(mod) {
  const injected = [];
  const registered = [];
  const ctx = {
    slots: {
      inject(name, callback) { injected.push(name); callback(); },
      register(options, component) { registered.push({ options, component }); },
    },
  };
  const result = mod.apply(ctx);
  return { result, injected, registered };
}

test('module loader contract: id, lazy react require, inject, version and two registrations', () => {
  const { definition, mod, requires } = loadClient({ navigator: { language: 'zh-CN' } });
  assert.equal(definition.id, '@hxd3b_23600055/dsh-token-saver');
  assert.deepEqual(requires, ['react']);
  assert.deepEqual(mod.inject, ['slots']);
  const { result, injected, registered } = exerciseApply(mod);
  assert.deepEqual(injected, ['sidebar.panellist', 'main']);
  assert.equal(registered.length, 2);
  assert.equal(registered[0].options.name, 'sidebar.panellist');
  assert.equal(registered[0].options.id, 'token-saver');
  assert.equal(registered[0].options.order, 2);
  assert.equal(registered[0].options.label, '省Token');
  assert.equal(typeof registered[0].component, 'function');
  assert.deepEqual(registered[1].options, { name: 'main', key: 'token-saver' });
  assert.equal(registered[1].component, mod.__testing.SavingsPage);
  assert.equal(result.name, 'dsh-token-saver-client');
  assert.equal(result.version, '2.3.0');
  assert.equal(result.components.SavingsPage, mod.__testing.SavingsPage);
  const second = exerciseApply(mod);
  assert.equal(second.registered.length, 2, 'apply must be repeatable without leaking registrations');
});

test('sidebar registration follows the language at module load', () => {
  const zh = loadClient({ navigator: { language: 'zh-Hans-CN' } }).mod;
  assert.equal(exerciseApply(zh).registered[0].options.label, '省Token');
  const en = loadClient({ navigator: { language: 'en-US' } }).mod;
  assert.equal(exerciseApply(en).registered[0].options.label, 'Token Saver');
});

test('language detection: browser languages, missing APIs, and saved preference', () => {
  for (const [language, expected] of [['zh-CN', 'zh'], ['zh-TW', 'zh'], ['en-US', 'en'], ['fr-FR', 'en'], ['', 'zh']]) {
    const { readStoredLanguage, detectLanguage } = loadClient({ navigator: { language } }).mod.__testing;
    assert.equal(detectLanguage(), expected, `navigator.language=${JSON.stringify(language)}`);
    assert.equal(readStoredLanguage(), expected);
  }
  const withoutNavigator = loadClient({}).mod.__testing;
  assert.equal(withoutNavigator.detectLanguage(), 'zh');
  assert.equal(withoutNavigator.readStoredLanguage(), 'zh');

  const storage = memoryStorage({ 'dsh-token-saver-lang': 'en' });
  assert.equal(loadClient({ navigator: { language: 'zh-CN' }, storage }).mod.__testing.readStoredLanguage(), 'en');
  storage.setItem('dsh-token-saver-lang', 'bogus');
  assert.equal(loadClient({ navigator: { language: 'zh-CN' }, storage }).mod.__testing.readStoredLanguage(), 'zh');

  const denied = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
  const helpers = loadClient({ navigator: { language: 'en-GB' }, storage: denied }).mod.__testing;
  assert.equal(helpers.readStoredLanguage(), 'en');
  assert.doesNotThrow(() => helpers.storeLanguage('zh'));
  assert.equal(helpers.LANG_STORAGE_KEY, 'dsh-token-saver-lang');
});

test('language switch re-renders SavingsPage, updates every translation, and persists', () => {
  const storage = memoryStorage();
  const mock = makeReact();
  const { mod } = loadClient({ navigator: { language: 'zh-CN' }, storage, react: mock.React });
  const { SavingsPage, Dashboard, LANG_STORAGE_KEY } = mod.__testing;
  const elementFor = () => mock.render(SavingsPage, {});
  const dashboardFor = (element) => element.children.find((child) => child.type === Dashboard);
  const first = dashboardFor(elementFor());
  assert.ok(first);
  assert.equal(first.props.lang, 'zh');
  assert.equal(first.props.t('language'), mod.__testing.MESSAGES.zh.language);
  assert.match(first.props.t('appTitle'), /省 Token/);

  first.props.onLanguage('en');
  assert.equal(storage.getItem(LANG_STORAGE_KEY), 'en');
  assert.equal(storage.getItem('dsh-token-saver-lang'), 'en');
  const second = dashboardFor(elementFor());
  assert.equal(second.props.lang, 'en');
  assert.equal(second.props.t('language'), mod.__testing.MESSAGES.en.language);
  assert.equal(second.props.t('language'), 'Language');

  // A fresh module instance (page reload) honors the stored preference even
  // when the browser language is still Chinese.
  const remounted = loadClient({ navigator: { language: 'zh-CN' }, storage, react: makeReact().React }).mod;
  const afterReload = remounted.__testing.SavingsPage({});
  assert.equal(afterReload.children.find((child) => child.type === remounted.__testing.Dashboard).props.lang, 'en');
});

test('i18n dictionaries are complete, paired, placeholder-safe, and English-only where expected', () => {
  const { STRINGS, MESSAGES, LANGS, CATEGORY_META, configFlags } = loadClient({}).mod.__testing;
  assert.deepEqual(LANGS, ['zh', 'en']);
  assert.ok(Object.keys(STRINGS).length > 200);
  const keys = Object.keys(STRINGS);
  assert.deepEqual(Object.keys(MESSAGES.zh).sort(), keys.slice().sort());
  assert.deepEqual(Object.keys(MESSAGES.en).sort(), keys.slice().sort());
  const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
  for (const key of keys) {
    const pair = STRINGS[key];
    assert.ok(Array.isArray(pair) && pair.length === 2, `pair for ${key}`);
    assert.equal(typeof pair[0], 'string', `zh type for ${key}`);
    assert.equal(typeof pair[1], 'string', `en type for ${key}`);
    assert.ok(pair[0].trim().length, `zh text for ${key}`);
    assert.ok(pair[1].trim().length, `en text for ${key}`);
    assert.equal(MESSAGES.zh[key], pair[0]);
    assert.equal(MESSAGES.en[key], pair[1]);
    assert.deepEqual(placeholders(pair[1]), placeholders(pair[0]), `placeholder drift in ${key}`);
    if (key !== 'langZh') assert.doesNotMatch(pair[1], /[\u3400-\u9fff]/, `untranslated Chinese in en.${key}`);
    assert.doesNotMatch(pair[0], /\b(undefined|null|NaN)\b/, `dirty placeholder text in zh.${key}`);
    assert.doesNotMatch(pair[1], /\b(undefined|null|NaN)\b/, `dirty placeholder text in en.${key}`);
  }
  for (const meta of CATEGORY_META) {
    for (const suffix of ['label', 'short', 'hint']) {
      const key = `cat.${meta.key}.${suffix}`;
      assert.ok(MESSAGES.zh[key] && MESSAGES.en[key], `missing category copy ${key}`);
    }
  }
  assert.deepEqual(CATEGORY_META.map((item) => item.key), ['tools', 'results', 'dedupe']);
  for (const retired of ['cat.args.label', 'cat.args.hint', 'cat.reasoning.label', 'cat.reasoning.hint', 'col.args', 'col.reasoning', 'flag.autoActivate', 'flag.stripIdleReasoning']) {
    assert.equal(MESSAGES.zh[retired], undefined, `retired v1 copy must not return: ${retired}`);
    assert.equal(MESSAGES.en[retired], undefined, `retired v1 copy must not return: ${retired}`);
  }
  for (const flag of configFlags({})) {
    assert.ok(MESSAGES.zh[flag.id] && MESSAGES.en[flag.id], `missing flag copy ${flag.id}`);
  }
  // Every literal t('…') key in the rendered client must exist in both locales.
  const literalKeys = [...source.matchAll(/\bt\(\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);
  assert.ok(literalKeys.length > 100);
  for (const key of new Set(literalKeys)) assert.ok(MESSAGES.zh[key] && MESSAGES.en[key], `untranslated literal key ${key}`);
  // Dynamic keys used by the error and state renderers.
  for (const key of ['error.unknown', 'err.timeout', 'err.http404', 'err.http', 'err.network', 'err.invalid', 'err.withDetail']) {
    assert.ok(MESSAGES.zh[key] && MESSAGES.en[key], `missing error copy ${key}`);
  }
  for (const lang of LANGS) {
    for (const key of keys) {
      const vars = Object.fromEntries(placeholders(MESSAGES[lang][key]).map((name) => [name, 'X']));
      const rendered = loadClient({}).mod.__testing.translate(lang, key, vars);
      assert.doesNotMatch(rendered, /\{[a-zA-Z]\w*\}/, `unresolved placeholder in ${lang}.${key}`);
      assert.ok(rendered.trim().length, `empty translation ${lang}.${key}`);
    }
  }
  assert.match(MESSAGES.zh['notes.estimate.text'], /请求级插件估算/);
  assert.match(MESSAGES.zh['notes.estimate.text'], /真实用量以模型 usage 为准/);
  assert.match(MESSAGES.zh['appSubtitle'], /请求级估算/);
  assert.match(MESSAGES.zh['appSubtitle'], /旧版 v1\.x 数据已隔离/);
  assert.match(MESSAGES.en['notes.estimate.text'], /request-level plugin estimates/i);
  assert.match(MESSAGES.en['notes.estimate.text'], /actual usage comes from model usage/i);
  assert.match(MESSAGES.zh['notes.dedup.text'], /从长结果类总节省中单列/);
  assert.match(MESSAGES.zh['notes.dedup.text'], /重复计入/);
  assert.doesNotMatch(source, /compactedArgs|argsLabel|reasoningLabel|argsCharsSaved|reasoningCharsSaved|flag\.autoActivate|flag\.stripIdleReasoning/);
});

test('compact numbers, separators, percentages and relative time follow language safely', () => {
  const h = loadClient({}).mod.__testing;
  assert.equal(h.fmt(1234567, 'zh'), '1,234,567');
  assert.equal(h.fmt(1234567, 'en'), '1,234,567');
  assert.equal(h.compact(12345, 'zh'), '1.2万');
  assert.equal(h.compact(12345, 'en'), '12.3K');
  assert.equal(h.compact(100000000, 'zh'), '1亿');
  assert.equal(h.compact(100000000, 'en'), '100M');
  assert.equal(h.compact(1500000000, 'en'), '1.5B');
  assert.equal(h.fmtPct(42.345), '42.3%');
  for (const dirty of [undefined, null, NaN, -5, '', false, {}]) {
    assert.equal(h.fmt(dirty, 'zh'), '0', `fmt ${String(dirty)}`);
    assert.equal(h.fmtPct(dirty), '0.0%', `fmtPct ${String(dirty)}`);
    assert.equal(h.compact(dirty, 'en'), '0', `compact ${String(dirty)}`);
  }
  const stamp = new Date(2026, 0, 5, 9, 7, 3).getTime();
  assert.equal(h.fmtClock(stamp), '09:07:03');
  assert.equal(h.fmtDateTime(stamp, 'zh'), '01-05 09:07');
  assert.equal(h.fmtDateTime(stamp, 'en'), 'Jan 5, 09:07');
  assert.equal(h.fmtFullDateTime(stamp, 'zh'), '2026-01-05 09:07:03');
  assert.equal(h.fmtFullDateTime(stamp, 'en'), 'Jan 5, 2026, 09:07:03');
  assert.equal(h.relativeTime(stamp + 120000, 'zh', stamp + 300000), '3 分钟前');
  assert.equal(h.relativeTime(stamp + 120000, 'en', stamp + 300000), '3m ago');
  assert.equal(h.relativeTime(stamp, 'zh', stamp + 300000), '5 分钟前');
  assert.equal(h.relativeTime(stamp, 'en', stamp + 300000), '5m ago');
  assert.equal(h.relativeTime(stamp, 'zh', stamp + 2 * 3600000), '2 小时前');
  assert.equal(h.relativeTime(stamp, 'en', stamp + 2 * 3600000), '2h ago');
  assert.equal(h.fmtDateTime(undefined, 'en'), '—');
  assert.equal(h.relativeTime(NaN, 'zh'), '—');
  assert.equal(h.cleanTitle({ id: 'session-8056e146', title: '[DVR image-history stable-v2]' }, 'zh'), '会话 8056e146');
  assert.equal(h.cleanTitle({ id: 'session-8056e146', title: '[DVR image-history stable-v2]' }, 'en'), 'Session 8056e146');
});

test('optional dedup fields: show estimates when present, nothing for missing/invalid data', () => {
  const h = loadClient({}).mod.__testing;
  assert.deepEqual(h.dedupOf(null), { count: 0, chars: 0, tokens: 0, active: false });
  assert.deepEqual(h.dedupOf({}), { count: 0, chars: 0, tokens: 0, active: false });
  assert.deepEqual(h.dedupOf({ dedupedResults: -3, dedupCharsSaved: 'broken' }), { count: 0, chars: 0, tokens: 0, active: false });
  assert.deepEqual(h.dedupOf({ dedupedResults: 3, dedupCharsSaved: 160 }), { count: 3, chars: 160, tokens: 40, active: true });
  assert.equal(h.dedupeCountText({}, 'zh'), '');
  assert.equal(h.dedupeCountText({ dedupedResults: 0, dedupCharsSaved: 0 }, 'en'), '');
  const zh = h.dedupeCountText({ dedupedResults: 3, dedupCharsSaved: 160 }, 'zh');
  assert.match(zh, /3 条重复结果/);
  assert.match(zh, /40 Tokens/);
  const en = h.dedupeCountText({ dedupedResults: 3, dedupCharsSaved: 160 }, 'en');
  assert.match(en, /3 duplicate results folded/);
  assert.match(en, /40 Tokens/);
  assert.match(en, /est\./i);
  assert.equal(h.latestOf({ latest: {}, history: [{ at: 1, savedPercent: 2 }, null, { at: 2, savedPercent: 3 }] }).at, 2);
  assert.equal(h.peakPercentOf([{ latest: { savedPercent: 20 }, history: [{ savedPercent: 45 }] }]), 45);
});

test('config exposes only real v2 flags; groupMcpServers and dedupe default safely off', () => {
  const { configFlags } = loadClient({}).mod.__testing;
  const legacy = Object.fromEntries(configFlags({}).map((item) => [item.id, item.on]));
  assert.deepEqual(legacy, {
    'flag.hideToolGroups': true,
    'flag.compactResults': true,
    'flag.groupMcpServers': false,
    'flag.dedupeResults': false,
  });
  const current = Object.fromEntries(configFlags({ groupMcpServers: true, dedupeResults: true, compactArgs: false, autoActivate: false }).map((item) => [item.id, item.on]));
  assert.equal(current['flag.groupMcpServers'], true);
  assert.equal(current['flag.dedupeResults'], true);
  assert.equal(current['flag.compactArgs'], undefined);
  assert.equal(current['flag.autoActivate'], undefined);
  assert.equal(Object.fromEntries(configFlags({ groupMcpServers: 'yes' }).map((item) => [item.id, item.on]))['flag.groupMcpServers'], false);
});

test('true-v2 normalization displays three conserving buckets; dedupe is carved out of result savings', () => {
  const h = loadClient({}).mod.__testing;
  assert.deepEqual(h.splitResultSavings(1000, 150), { totalChars: 1000, dedupeChars: 150, compactChars: 850, dedupeTokens: 38, compactTokens: 213 });
  assert.deepEqual(h.splitResultSavings(1000, 9999), { totalChars: 1000, dedupeChars: 1000, compactChars: 0, dedupeTokens: 250, compactTokens: 0 });
  assert.deepEqual(h.splitResultSavings(undefined, 150), { totalChars: 0, dedupeChars: 0, compactChars: 0, dedupeTokens: 0, compactTokens: 0 });
  const rawTotals = {
    requests: 5, baseChars: 200000, sentChars: 100000, savedChars: 100000,
    savedPercent: 50, toolsCharsSaved: 20000, resultsCharsSaved: 80000, dedupCharsSaved: 12000,
    compactedResults: 17, dedupedResults: 9,
    categories: { tools: { chars: 20000 }, results: { chars: 68000 } },
  };
  const totals = h.normalizeTotals(rawTotals);
  assert.deepEqual(Object.keys(totals.categories), ['tools', 'results', 'dedupe']);
  assert.deepEqual(totals.categories, {
    tools: { chars: 20000, tokens: 5000 },
    results: { chars: 68000, tokens: 17000 },
    dedupe: { chars: 12000, tokens: 3000 },
  });
  assert.equal(totals.savedChars, totals.categories.tools.chars + totals.categories.results.chars + totals.categories.dedupe.chars);
  assert.equal(totals.savedChars, 100000);
  assert.equal(totals.dedupedResults, 9);
  assert.equal(totals.compactedResults, 17);
  assert.equal(totals.categories.args, undefined);
  assert.equal(totals.categories.reasoning, undefined);
  const legacyMissing = h.normalizeTotals({ baseChars: 1000, sentChars: 600, toolsCharsSaved: 100, resultsCharsSaved: 300 });
  assert.equal(legacyMissing.dedupCharsSaved, 0);
  assert.equal(legacyMissing.categories.dedupe.chars, 0);
  assert.equal(legacyMissing.categories.results.chars, 300);
  const row = h.normalizeRequest({
    at: 123, baseChars: 10000, sentChars: 8000, toolsBeforeChars: 2000, toolsAfterChars: 1500,
    messageCharsBefore: 8000, messageCharsAfter: 6500, resultsCharsSaved: 1500, dedupCharsSaved: 220,
    compactedResults: 2, dedupedResults: 3,
  });
  assert.deepEqual(row.categories, {
    tools: { chars: 500, tokens: 125 }, results: { chars: 1280, tokens: 320 }, dedupe: { chars: 220, tokens: 55 },
  });
  assert.equal(row.dedupCharsSaved, 220);
  assert.equal(row.toolsCharsSaved + row.resultsCharsSaved, row.savedChars);
  assert.equal(row.argsCharsSaved, undefined);
  assert.equal(row.reasoningCharsSaved, undefined);
});

test('frozen schemaVersion 2 payload accepts totals/lastRequest/loadedGroups and optional dedupe deletion', () => {
  const h = loadClient({}).mod.__testing;
  const at = 1760000000000;
  const payload = h.normalizePayload({
    schemaVersion: 2, generatedAt: at, version: '2.3.0',
    totals: { requests: 2, baseChars: 1000, sentChars: 600, savedChars: 400, savedPercent: 40, toolsCharsSaved: 100, resultsCharsSaved: 300, compactedResults: 3, dedupedResults: 4, dedupCharsSaved: 80 },
    config: { enabled: true, hideToolGroups: true, compactResults: true, dedupeResults: true, groupMcpServers: true, jsonMinifyThreshold: 1500 },
    sessions: [{ id: 's1', requests: 2, baseChars: 1000, sentChars: 600, savedChars: 400, savedPercent: 40, toolsCharsSaved: 100, resultsCharsSaved: 300, compactedResults: 3, dedupedResults: 4, dedupCharsSaved: 80, loadedGroups: ['mcp:github(3)', 'vision(4)'], lastRequest: { at, baseChars: 1000, sentChars: 600, toolsBeforeChars: 250, toolsAfterChars: 150, messageCharsBefore: 750, messageCharsAfter: 450, resultsCharsSaved: 300, compactedResults: 3, dedupedResults: 4, dedupCharsSaved: 80 }, history: [] }],
    legacy: { requests: 99, note: 'archived' },
  });
  assert.equal(payload.schemaVersion, 2);
  assert.equal(payload.generatedAt, at);
  assert.equal(payload.overall.savedChars, 400);
  assert.equal(payload.overall.categories.tools.chars, 100);
  assert.equal(payload.overall.categories.results.chars, 220);
  assert.equal(payload.overall.categories.dedupe.chars, 80);
  assert.equal(payload.sessions[0].savedTokens, 100);
  assert.deepEqual(payload.sessions[0].activeGroups, ['mcp:github(3)', 'vision(4)']);
  assert.equal(payload.sessions[0].latest.at, at);
  assert.equal(payload.sessions[0].latest.toolsCharsSaved, 100);
  assert.equal(payload.sessions[0].latest.resultsCharsSaved, 300);
  assert.equal(payload.sessions[0].latest.dedupCharsSaved, 80);
  assert.equal(payload.sessions[0].latest.dedupedResults, 4);
  assert.equal(payload.config.jsonMinifyThreshold, 1500);
  assert.equal(payload.legacy.requests, 99);
});

test('export filename and client-only Blob download work; unsupported environments degrade cleanly', async () => {
  const noApis = loadClient({}).mod.__testing;
  assert.equal(noApis.buildExportFilename(new Date(2026, 0, 2)), 'token-saver-stats-20260102.json');
  assert.match(noApis.buildExportFilename(new Date(NaN)), /^token-saver-stats-\d{8}\.json$/);
  assert.equal(noApis.canExportJson(), false);
  assert.equal(noApis.exportJsonFile({ ok: true }), false);

  const events = [];
  class BlobStub {
    constructor(parts, options) { this.parts = parts; this.type = options.type; }
  }
  const body = {
    children: [],
    appendChild(node) { this.children.push(node); node.parentNode = this; events.push('append'); },
    removeChild(node) { this.children = this.children.filter((item) => item !== node); node.parentNode = null; events.push('remove'); },
  };
  const document = {
    body,
    createElement(tag) {
      return { tag, style: {}, click() { events.push(`click:${this.download}:${this.href}`); } };
    },
  };
  const URLStub = {
    createObjectURL(blob) { events.push(['create', blob]); return 'blob:fixture'; },
    revokeObjectURL(href) { events.push(`revoke:${href}`); },
  };
  const h = loadClient({ document, URL: URLStub, Blob: BlobStub }).mod.__testing;
  const data = { ok: true, version: '2.3.0', overall: { dedupedResults: 3, dedupCharsSaved: 160 } };
  assert.equal(h.canExportJson(), true);
  assert.equal(h.exportJsonFile(data), true);
  const blob = events.find((item) => Array.isArray(item))[1];
  assert.equal(blob.type, 'application/json;charset=utf-8');
  assert.deepEqual(JSON.parse(blob.parts[0]), data);
  assert.ok(events.includes(`click:${h.buildExportFilename(new Date())}:blob:fixture`));
  assert.ok(events.includes('append'));
  assert.ok(events.includes('remove'));
  assert.equal(body.children.length, 0);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(events.includes('revoke:blob:fixture'));
});

test('bilingual error and empty-state copy is returned by the pure formatters', () => {
  const h = loadClient({}).mod.__testing;
  const timedOut = { key: 'err.timeout' };
  assert.equal(h.formatError(timedOut, 'zh'), h.translate('zh', 'err.timeout'));
  assert.equal(h.formatError(timedOut, 'en'), h.translate('en', 'err.timeout'));
  assert.notEqual(h.formatError(timedOut, 'zh'), h.formatError(timedOut, 'en'));
  assert.match(h.formatError({ key: 'err.withDetail', detail: 'boom' }, 'en'), /boom/);
  assert.equal(h.formatError(null, 'en'), h.translate('en', 'error.unknown'));
  assert.equal(h.translate('missing-locale', 'language'), h.MESSAGES.zh.language);
  assert.equal(h.translate('en', 'no.such.key'), 'no.such.key');
  assert.match(h.MESSAGES.zh['error.title'], /加载|失败|异常|错误|没拿到/);
  assert.match(h.MESSAGES.en['empty.title'], /No .*yet/i);
});

test('dashboard layout fills wide panes via container queries without the old 1560px cap', () => {
  const cssStart = source.indexOf('const CSS = `');
  const css = source.slice(cssStart, source.indexOf('\n`;', cssStart));
  assert.match(css, /\.dts-shell\{[^}]*container-type:inline-size/);
  assert.match(css, /\.dts-page\{[\s\S]*?max-width:none/);
  assert.ok(!css.includes('max-width:1560px;margin:0 auto'), 'base page must not be capped at 1560px');
  assert.match(css, /@container \(max-width:1560px\)/);
  assert.match(css, /@container \(max-width:1150px\)/);
  assert.doesNotMatch(css, /@media \(max-width:/);
  assert.match(css, /\.dts-bottom-band\{display:grid/);
  assert.match(css, /\.dts-sessions-fill\{/);
  assert.match(source, /className: 'dts-bottom-band dts-bottom-rich'/);
  assert.match(source, /className: 'dts-shell'/);
});

test('dashboard passes control handlers to workbench and rules card renders never-hide tools', () => {
  assert.match(source, /const controlRequest = useCallback\(\(body\) => body && onControl\(body\.action, body\)/);
  assert.match(source, /h\(Workbench, \{[\s\S]*?controlBusy, controlMessage, controlError, onControl: controlRequest/);
  assert.match(source, /action: 'neverHideTools'/);
  const harness = makeReact();
  const h = loadClient({ react: harness.React }).mod.__testing;
  const t = (key, vars) => h.translate('zh', key, vars);
  const tree = harness.render(h.RulesCard, {
    config: { rules: [], neverHideTools: ['qq_*', 'mcp__github__*'] },
    t, busy: false, onControl: async () => true,
  });
  const serialized = JSON.stringify(tree);
  assert.match(serialized, /dts-pin-block/);
  assert.match(serialized, /qq_\*/);
  assert.match(serialized, /mcp__github__\*/);
  assert.equal(h.translate('en', 'pin.title'), 'Tools that are never hidden');
  assert.equal(h.translate('zh', 'pin.title'), '永不折叠的工具');
});

function walkTree(node, fn) {
  if (!node || typeof node !== 'object') return;
  fn(node);
  for (const child of node.children || []) walkTree(child, fn);
}

test('v2.3 automatic preset bar and budget tuning form call the control endpoint with the right payload', () => {
  const harness = makeReact();
  const h = loadClient({ react: harness.React }).mod.__testing;
  const t = (key, vars) => h.translate('zh', key, vars);
  const config = {
    preset: 'auto', maxShrinkPercent: 65, reserveRecentTurns: 1,
    oldThreshold: 1800, recentThreshold: 3000, currentThreshold: 6000, jsonMinifyThreshold: 1500,
    hideToolGroups: true, dedupeResults: true, neverHideTools: [],
  };
  const session = { id: 's1', paused: false, auto: { preset: 'standard', reason: 'medium' }, visibleTools: 118, hiddenTools: 12 };
  const calls = [];
  const bar = harness.render(h.ControlBar, {
    config, session, t, busy: false, message: '', error: '',
    onControl: (body) => calls.push(body),
  });
  const barText = JSON.stringify(bar);
  assert.match(barText, /dts-seg-btn is-active/);
  assert.match(barText, /当前自动选档/);
  assert.match(barText, /自动选档/);
  walkTree(bar, (node) => {
    if (calls.length) return;
    if (node.type === 'button' && JSON.stringify(node.children).includes(t('controls.light'))) node.props.onClick();
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].action, 'preset');
  assert.equal(calls[0].preset, 'light');

  const controlCalls = [];
  const cfgTree = harness.render(h.ConfigCard, {
    config, session, lang: 'zh', t, busy: false,
    onControl: (body) => controlCalls.push(body),
  });
  walkTree(cfgTree, (node) => {
    if (controlCalls.length) return;
    if (node.type === 'button' && JSON.stringify(node.children).includes(t('tuning.save'))) node.props.onClick();
  });
  assert.equal(controlCalls.length, 1);
  assert.equal(controlCalls[0].action, 'tuning');
  assert.equal(controlCalls[0].maxShrinkPercent, 65);
  assert.equal(controlCalls[0].reserveRecentTurns, 1);
});

test('v2.3 real usage card and timeline render measured usage, peak markers and bilingual empty states', () => {
  const harness = makeReact();
  const h = loadClient({ react: harness.React }).mod.__testing;
  const zh = (key, vars) => h.translate('zh', key, vars);
  const en = (key, vars) => h.translate('en', key, vars);
  const usage = {
    requests: 2, inputTokens: 1250, outputTokens: 310, totalTokens: 1560,
    cacheReadTokens: 400, cacheHitPercent: 24.2, comparedSentTokens: 1000, calibration: 1.25,
  };
  const card = harness.render(h.RealUsageCard, { sessionUsage: usage, overallUsage: null, lang: 'zh', t: zh });
  const cardText = JSON.stringify(card);
  assert.match(cardText, /1\.25×/);
  assert.match(cardText, /1,250/);
  assert.match(cardText, /24\.2%/);
  assert.match(cardText, /真实用量校准/);
  const empty = JSON.stringify(harness.render(h.RealUsageCard, { sessionUsage: null, overallUsage: null, lang: 'en', t: en }));
  assert.match(empty, /No model usage returned/);
  assert.match(empty, /—/);

  const timeline = harness.render(h.TimelineCard, {
    lang: 'zh', t: zh,
    session: {
      history: [
        { at: 1700000000000, savedTokens: 1200, savedPercent: 42.5, usedEstimate: true, usage: { inputTokens: 1250 } },
        { at: 1700000060000, savedTokens: 300, savedPercent: 10 },
      ],
      events: [
        { at: 1700000030000, type: 'auto', preset: 'standard', reason: 'medium' },
        { at: 1700000040000, type: 'budget', limitPercent: 65, skipped: 3 },
      ],
    },
  });
  const timelineText = JSON.stringify(timeline);
  assert.match(timelineText, /本会话最狠/);
  assert.match(timelineText, /自动选档/);
  assert.match(timelineText, /预算封顶/);
  assert.match(timelineText, /真实输入/);
  const emptyTimeline = JSON.stringify(harness.render(h.TimelineCard, { session: null, lang: 'en', t: en }));
  assert.match(emptyTimeline, /No timeline entries yet/i);
});
