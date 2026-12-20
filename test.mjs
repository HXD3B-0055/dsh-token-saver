import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { apply, __testing, name, inject } from './index.js';

const T = __testing;
const root = path.dirname(fileURLToPath(import.meta.url));
const workspace = path.dirname(root);
// Legacy behavioral fixtures below isolate tier/dedupe behavior from the new
// v2.3 default preset (auto) and always-on shrink cap.
const cfg = T.normalizeConfig({ preset: 'standard', maxShrinkPercent: 95, reserveRecentTurns: 0 });
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'token saver 测试-'));
const statsFile = path.join(tmpRoot, '子目录 with spaces', 'stats.json');
const pass = (label) => console.log('PASS', label);
let passed = 0;
const ok = (label) => { passed++; pass(label); };
const tool = (n, desc = n + ' desc') => ({ name: n, description: desc, parameters: { type: 'object', properties: { q: { type: 'string' } } } });
const userMsg = (text, kind = 'user') => ({ role: 'user', source: { kind }, content: [{ type: 'text', text }] });

function fakeSession(id, messages) {
  const events = messages.map((m, seq) => ({ seq, type: m.role === 'user' ? 'user/message' : 'tool/result', data: { message: m, turn: 0, step: seq } }));
  const s = {
    id, events, appended: [], seq: events.length - 1, surface: { nodes: events.map((e) => e.seq) },
    eventAt(seq) { return events[seq]; }, snapshotEvents() { return this.events; },
    deriveEventMessage(ev) { return ev?.data?.message ?? null; },
    deriveMessages() { return this.surface.nodes.map((seq) => this.eventAt(seq).data.message); },
    append(type, data, opts) {
      const ev = { type, seq: ++this.seq, data, opts };
      this.events.push(ev); this.appended.push(ev);
      if (type === 'tool/result' && opts?.surfaceOp?.op === 'replace') {
        const at = this.surface.nodes.indexOf(opts.surfaceOp.startSeq);
        if (at >= 0) this.surface.nodes[at] = ev.seq;
      }
      return ev;
    },
  };
  return s;
}
const txt = (m) => m.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
function makeHistory(dupe = true) {
  const A = 'A'.repeat(7000) + ' END-A';
  const B = ' Z'.repeat(4000);
  const C = 'C'.repeat(7000);
  return [
    userMsg('轮1'), { role: 'tool', toolCallId: 'c1', content: [{ type: 'text', text: A }], isError: false },
    { role: 'tool', toolCallId: 'c2', content: [{ type: 'text', text: dupe ? A : B }], isError: false },
    userMsg('轮2'), { role: 'tool', toolCallId: 'c3', content: [{ type: 'text', text: C }], isError: false },
    userMsg('轮3'), { role: 'tool', toolCallId: 'c4', content: [{ type: 'text', text: 'D'.repeat(6500) }], isError: false },
    { role: 'tool', toolCallId: 'c5', content: [{ type: 'text', text: 'E'.repeat(6500) }], isError: false },
  ];
}
function fresh() { T.reset(); T.setStatsFile(statsFile); }

// --- config / groups (kept compatible) ---
assert.equal(name, 'token-saver');
assert.ok(Array.isArray(inject) && inject.includes('tools'));
assert.equal(T.DEFAULTS.dedupeResults, true);
assert.equal(T.DEFAULTS.oldThreshold, 1800);
assert.equal(T.DEFAULTS.preset, 'auto');
assert.equal(T.DEFAULTS.maxShrinkPercent, 65);
assert.equal(T.DEFAULTS.reserveRecentTurns, 1);
assert.equal(T.normalizeConfig({ dedupeResults: false }).dedupeResults, false);
assert.equal(T.normalizeConfig({ dedupeResults: 'no' }).dedupeResults, true);
assert.equal(T.groupFor('mcp__snowluma__qq_send_message', cfg), null);
assert.equal(T.groupFor('mcp__snowluma-host__snowluma_status', cfg), null);
assert.equal(T.groupFor('mcp__snowluma_qq_extra', cfg), null);
assert.equal(T.groupFor('mcp__ai-gateway__chat', cfg), 'ai');
assert.equal(T.groupFor('mcp__acme__lookup', cfg), 'mcp:acme');
assert.equal(T.groupFor('ops_bash', cfg), null);
assert.equal(T.groupFor('run_code', cfg), null);
assert.ok(T.GROUPS.length >= 17);
assert.equal(T.GROUPS.some((g) => g.id === 'qq'), false);
ok('defaults/groups');

// --- pre-step real surface replacement, tier guards, dedupe, recall ---
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'surface.json'));
  const msgs = makeHistory(true); const s = fakeSession('s1', msgs);
  await T.onPreStep({ agent: { session: s } }, async () => 'next-result', cfg, {});
  const out = s.deriveMessages();
  assert.match(txt(out[4]), /^\[TS压缩 ref=/, 'completed-turn result can compact by recent tier');
  assert.match(txt(out[6]), /^\[TS压缩 ref=/, 'older result in current turn compacted');
  assert.equal(out[7].content[0].text, 'E'.repeat(6500), 'latest tool result untouched');
  assert.match(txt(out[1]), /^\[TS压缩 ref=/);
  assert.match(txt(out[2]), /^\[TS去重 ref=/);
  assert.match(txt(out[2]), /同前文 ref=/, 'dedupe points at compacted first ref');
  assert.equal(s.appended[0].type, 'compaction/prune');
  assert.equal(s.appended[1].type, 'tool/result');
  assert.deepEqual(s.appended[0].data.shadowedSeqs, [1]);
  assert.deepEqual(s.appended[1].opts.sourceEventSeqs, [1]);
  const ref1 = /ref=([^\s]+)/.exec(txt(out[1]))[1];
  const ref2 = /ref=([^\s]+)/.exec(txt(out[2]))[1];
  assert.notEqual(ref1, ref2);
  const state = T.sessionState('s1');
  assert.equal(state.refs.get(ref1).text, msgs[1].content[0].text);
  assert.equal(state.refs.get(ref2).text, msgs[2].content[0].text);
  assert.equal(state.refs.get(ref2).tool, 'tool');
  assert.equal(state.totals.requests, 0, 'pre-step alone must not invent request stats');
  const r = T.handleTool({ action: 'recall', ref: ref2, limit: 100 }, { agent: { session: s } }, cfg);
  assert.ok(r.includes('来源工具：') && r.includes(msgs[2].content[0].text.slice(0, 100)));
  const before = s.appended.length;
  await T.onPreStep({ agent: { session: s } }, async () => undefined, cfg, {});
  assert.equal(s.appended.length, before, 'second pass is idempotent');
  assert.equal(s.events.filter((e) => e.type === 'compaction/prune').length, 4);
  // Simulate a fresh process: in-memory refs are gone, original append-only events remain.
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'surface-restart.json'));
  assert.equal(T.sessionState('s1').refs.size, 0);
  const recoveredDedupe = T.handleTool({ action: 'recall', ref: ref2, limit: 100 }, { agent: { session: s } }, cfg);
  assert.ok(recoveredDedupe.includes('来源工具：') && recoveredDedupe.includes(msgs[2].content[0].text.slice(0, 100)), 'dedupe ref recovers original from event log');
  const recoveredCompact = T.handleTool({ action: 'recall', ref: ref1, limit: 100 }, { agent: { session: s } }, cfg);
  assert.ok(recoveredCompact.includes(msgs[1].content[0].text.slice(0, 100)), 'compaction ref recovers original from event log');
  ok('pre-step replace/dedupe/guards/recall/idempotent/event-log recovery');
}
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'no-dedupe.json'));
  const s = fakeSession('s2', makeHistory(true));
  await T.onPreStep({ agent: { session: s } }, async () => undefined, T.normalizeConfig({ dedupeResults: false, preset: 'standard', maxShrinkPercent: 95, reserveRecentTurns: 0 }), {});
  assert.equal(s.deriveMessages().filter((m) => /^\[TS去重/.test(txt(m))).length, 0);
  assert.ok(s.deriveMessages().filter((m) => /^\[TS压缩/.test(txt(m))).length >= 3);
  ok('dedupeResults:false disables only dedupe');
}
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'gain.json'));
  const small = 'tiny repeat'; const rows = [userMsg('a'), { role: 'tool', toolCallId: 'x1', content: [{ type: 'text', text: small }] }, { role: 'tool', toolCallId: 'x2', content: [{ type: 'tool', text: small }] }, userMsg('b'), userMsg('c')];
  rows[2].content = [{ type: 'text', text: small }];
  const s = fakeSession('s3', rows);
  await T.onPreStep({ agent: { session: s } }, async () => undefined, cfg, {});
  assert.equal(s.appended.length, 0, 'small duplicate with insufficient net gain stays raw');
  ok('minimum net gain guard');
}
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'json.json'));
  const a = JSON.stringify({ alpha: Array.from({ length: 220 }, (_, i) => ({ i, s: 'value ' + i })) });
  const b = JSON.stringify(JSON.parse(a), null, 2);
  // Extra user text keeps the new hard budget cap (<=95% of context) above the
  // combined dedupe + compaction gain exercised by this legacy fixture.
  const rows = [userMsg('a'.repeat(1000)), { role: 'tool', toolCallId: 'j1', content: [{ type: 'text', text: a }] }, { role: 'tool', toolCallId: 'j2', content: [{ type: 'text', text: b }] }, userMsg('b'), userMsg('c')];
  const s = fakeSession('json', rows);
  await T.onPreStep({ agent: { session: s } }, async () => undefined, cfg, {});
  const tombstones = s.deriveMessages().filter((m) => /^\[TS去重 ref=/.test(txt(m)));
  assert.equal(tombstones.length, 1, 'normalized minified JSON duplicate folds');
  const ref = /ref=([^\s]+)/.exec(txt(tombstones[0]))[1];
  assert.equal(T.sessionState('json').refs.get(ref).text, b, 'recall stores the full second original bytes');
  ok('normalized/pretty JSON duplicate and original bytes');
}
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'special.json'));
  const rows = [userMsg('a'), { role: 'tool', toolCallId: 'e1', content: [{ type: 'text', text: 'ERR' }], isError: true }, { role: 'tool', toolCallId: 't1', content: [{ type: 'text', text: 'x'.repeat(5000) }] }, userMsg('b')];
  const s = fakeSession('special', rows);
  // token_saver + error are skipped; non-tool-result events never replaced
  await T.onPreStep({ agent: { session: s } }, async () => undefined, cfg, {});
  assert.equal(rows[1].content[0].text, 'ERR');
  assert.ok(txt(s.deriveMessages()[2]).length < 5000);
  assert.equal(s.events.filter((e) => e.type === 'user/message').length, 2);
  ok('error/special event safety');
}

// --- real buildRequest/tool pipeline pieces when bundled runtime is available ---
{
  const runtime = path.join(workspace, '.tmp', 'token-saver-oss', 'runtime', 'node_modules', '@deepseek-ai');
  if (fs.existsSync(path.join(runtime, 'dsh-session'))) {
    const imp = (p) => import(pathToFileURL(path.join(runtime, p)).href);
    const { SessionId, checkSessionLog, buildSessionHeader } = await imp('dsh-session/lib/index.js');
    const { ArraySessionData } = await imp('dsh-session-data/lib/index.js');
    const { Session } = await imp('dsh-session-store/lib/index.js');
    const { createUserMessage, createToolResultMessage } = await imp('dsh-llm/lib/index.js');
    T.reset(); T.setStatsFile(path.join(tmpRoot, 'real-session.json'));
    const id = SessionId('real-session');
    const log = checkSessionLog(id, buildSessionHeader(id), undefined, undefined, 'create');
    const s = Session.fromData(new ArraySessionData(log, null), { mode: 'create' });
    const um = (text) => createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } });
    const tm = (callId, text) => createToolResultMessage({ callId, content: [{ type: 'text', text }], isError: false });
    s.append('user/message', um('old'), { surfaceOp: 'append' });
    const big1 = 'R'.repeat(6500) + '尾1';
    s.append('tool/result', { turn: 0, step: 0, message: tm('old1', big1) }, { surfaceOp: 'append' });
    s.append('tool/result', { turn: 0, step: 1, message: tm('old2', 'S'.repeat(6400) + '尾2') }, { surfaceOp: 'append' });
    s.append('user/message', um('mid'), { surfaceOp: 'append' });
    s.append('user/message', um('now'), { surfaceOp: 'append' });
    s.append('tool/result', { turn: 2, step: 0, message: tm('cur1', 'C'.repeat(6500)) }, { surfaceOp: 'append' });
    s.append('tool/result', { turn: 2, step: 1, message: tm('cur2', 'D'.repeat(6500)) }, { surfaceOp: 'append' });
    const beforeDerived = s.deriveMessages().map((m) => txt(m).length);
    const beforeApi = big1.length + 'S'.repeat(6400).length + 2 + 6500 + 6500;
    const meter = { calls: 0, estimateMessage(m) { this.calls++; return 123; } };
    await T.onPreStep({ agent: { session: s } }, async () => 'ok', cfg, { get: (k) => k === 'tokenMeter' ? meter : null });
    const afterMsgs = s.deriveMessages();
    const after = afterMsgs.map((m) => txt(m).length);
    assert.ok(after.reduce((a, b) => a + b, 0) < beforeDerived.reduce((a, b) => a + b, 0) - 12000, 'real derived model messages shrink');
    assert.match(txt(afterMsgs[2]), /^\[TS压缩 ref=/, 'recent old2 is compacted');
    const r2 = /ref=([^\s]+)/.exec(txt(afterMsgs[2]))[1];
    assert.equal(T.sessionState('real-session').refs.get(r2).text, 'S'.repeat(6400) + '尾2', 'old2 full original stored verbatim');
    assert.ok(!/^\[TS/.test(txt(afterMsgs[6])), 'latest tool result stays raw');
    const r1 = /ref=([^\s]+)/.exec(txt(afterMsgs[1]))[1];
    const old = s.deriveMessages();
    const recalled = T.handleTool({ action: 'recall', ref: r1, limit: 3500 }, { agent: { session: s } }, cfg);
    assert.ok(recalled.includes(big1.slice(0, 3000)));
    assert.ok(meter.calls >= 2, 'tokenMeter estimateMessage used');
    const pruned = s.snapshotEvents().filter((e) => e.type === 'compaction/prune');
    assert.ok(pruned.length >= 2 && pruned.every((e) => e.data.shadowedTokenCount === 123));
    // event log still has original tool result values
    assert.ok(s.snapshotEvents().some((e) => e.type === 'tool/result' && e.data.message.toolCallId === 'old1' && txt(e.data.message) === big1));
    // request-level observation from actual derived messages, read-only
    const options = { sessionId: 'real-session', provider: 'deepseek', model: 'deepseek-flash', messages: old, tools: [] };
    const frozen = JSON.stringify(options.messages); const snapshot = options.messages;
    assert.equal(T.recordRequest(options, T.sessionState('real-session'), cfg).savedChars > 0, true);
    assert.equal(options.messages, snapshot); assert.equal(JSON.stringify(options.messages), frozen);
    ok(`real Session surface replacement (${beforeApi}->${after.reduce((a, b) => a + b, 0)} chars) + recall + read-only request stats`);
  } else ok('real Session skipped — bundled runtime not present');
}

// --- mock applied context: restrict, agent lifecycle, load/unload before return, legacy, corruption ---
function makeHost() {
  const all = [tool('ops_bash', 'bash schema '.repeat(50)), tool('mcp__snowluma__qq_send_message', 'qq '.repeat(30)), tool('vision_ocr'), tool('schedule_list'), tool('new_tool'), tool('run_code')];
  const restrictions = new Map(); const handlers = new Map(); let toolDef;
  const tools = {
    all,
    register(t) { toolDef = t; if (!all.some((x) => x.name === t.name)) all.push(t); },
    getAll(agent) { if (!agent) return all; const deny = restrictions.get(agent) || new Set(); return all.filter((t) => !deny.has(t.name)); },
    restrictCalls: [],
  };
  const ctx = {
    tools,
    on(ev, fn) { (handlers.get(ev) || handlers.set(ev, []).get(ev)).push(fn); },
    effect(fn) { return fn(); },
    get(k) { return k === 'tokenMeter' ? { estimateMessage: () => 50 } : undefined; },
    async emit(ev, ...args) { for (const fn of handlers.get(ev) || []) await fn(...args); },
    handlers,
    get tool() { return toolDef; },
  };
  const makeAgent = (id) => {
    const agent = { session: { id }, ctx: {} };
    agent.ctx.tools = {
      restrict(filter) { tools.restrictCalls.push({ agent, filter }); const set = new Set(filter.deny); restrictions.set(agent, set); return () => { if (restrictions.get(agent) === set) restrictions.delete(agent); }; },
    };
    return agent;
  };
  ctx.agents = { list: () => [] };
  return { ctx, tools, makeAgent, restrictions };
}
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'host.json'));
  const { ctx, tools, makeAgent, restrictions } = makeHost();
  const existing = makeAgent('existing'); ctx.agents.list = () => [existing];
  apply(ctx, {});
  let visible = tools.getAll(existing).map((t) => t.name);
  assert.ok(visible.includes('ops_bash') && visible.includes('new_tool') && visible.includes('run_code'));
  assert.ok(visible.includes('mcp__snowluma__qq_send_message'), 'QQ/snowluma bridge stays visible');
  assert.ok(!visible.includes('vision_ocr') && !visible.includes('schedule_list'));
  const firstDeny = tools.restrictCalls.at(-1).filter.deny;
  assert.ok(!firstDeny.includes('run_code') && !firstDeny.includes('ops_bash'));
  assert.ok(!firstDeny.includes('mcp__snowluma__qq_send_message'), 'QQ/snowluma bridge is never restricted');
  // new agent is restricted at creation
  const created = makeAgent('created');
  await ctx.emit('agent/created', { agent: created });
  assert.ok(!tools.getAll(created).map((t) => t.name).includes('vision_ocr'));
  // load through actual tool execution then post-execute hook; next capture sees group
  const result = { kind: 'accept' };
  const next = async () => ({ kind: 'accept' });
  const args = { action: 'load', groups: ['schedule', 'vision_ocr'] };
  const text = await ctx.tool.execute(args, { agent: created, callId: 'ts1', name: 'token_saver' });
  assert.match(text, /已加载/);
  const post = ctx.handlers.get('tools/post-execute')[0];
  let passedNext = 0;
  const decision = await post({ name: 'token_saver', callId: 'ts1', agent: created, arguments: args }, result, async () => { passedNext++; return next(); });
  assert.equal(decision.kind, 'accept'); assert.equal(passedNext, 1);
  visible = tools.getAll(created).map((t) => t.name);
  assert.ok(visible.includes('mcp__snowluma__qq_send_message') && visible.includes('vision_ocr') && visible.includes('schedule_list'), 'load active before tool returns / next request');
  const st = JSON.parse(T.handleTool({ action: 'status' }, { agent: created }, cfg));
  assert.ok(st.loadedGroups.includes('vision') && st.toolGroups.find((g) => g.id === 'vision').loaded === true);
  assert.equal(st.totals.requests, 0);
  // unload again
  await ctx.tool.execute({ action: 'unload', groups: ['schedule', 'vision_ocr'] }, { agent: created, callId: 'ts2' });
  await post({ name: 'token_saver', callId: 'ts2', agent: created, arguments: { action: 'unload' } }, result, next);
  assert.ok(!tools.getAll(created).map((t) => t.name).includes('vision_ocr'));
  assert.ok(tools.getAll(created).map((t) => t.name).includes('mcp__snowluma__qq_send_message'));
  // load all removes restriction; hideToolGroups:false disposes
  await ctx.tool.execute({ action: 'load', groups: ['all'] }, { agent: created, callId: 'ts3' });
  await post({ name: 'token_saver', callId: 'ts3', agent: created, arguments: {} }, result, next);
  assert.ok(!restrictions.has(created), 'all loaded releases restriction');
  const { ctx: ctx2, makeAgent: make2, restrictions: res2 } = makeHost(); const a2 = make2('hidden');
  ctx2.agents.list = () => [a2];
  apply(ctx2, {});
  assert.ok(res2.has(a2));
  T.syncAllAgents(ctx2, T.normalizeConfig({ hideToolGroups: false }));
  assert.ok(!res2.has(a2), 'hideToolGroups:false disposes existing restriction');
  // post-execute never alters content, errors, token_saver stays; observation only
  T.reset(); const { ctx: c3 } = makeHost(); apply(c3, {});
  const post3 = c3.handlers.get('tools/post-execute')[0];
  const rr = { isError: false, content: [{ type: 'text', text: 'Q'.repeat(9000) }] };
  const d = await post3({ name: 'read', callId: 'r1' }, rr, next);
  assert.equal(d.content, undefined); assert.equal(rr.content[0].text.length, 9000);
  assert.equal(c3.handlers.has('agent/created'), true);
  const streamHandlers = c3.handlers.get('llm/stream'); assert.equal(streamHandlers.length, 1);
  const opts = Object.freeze({ sessionId: 'obs', messages: Object.freeze([userMsg('hi')]), tools: [] });
  let observedArg; const ret = streamHandlers[0](opts, (o) => { observedArg = o; return 'stream'; });
  assert.equal(ret, 'stream'); assert.equal(observedArg, opts); assert.equal(observedArg.messages[0].content[0].text, 'hi');
  assert.equal(T.sessionState('obs').totals.requests, 1);
  assert.equal(T.sessionState('obs').totals.messageCharsSaved, 0);
  const aux = Object.freeze({ sessionId: 'obs', messages: Object.freeze([{ role: 'system', content: [{ type: 'text', text: 'Generate a short title' }] }]), tools: [] });
  streamHandlers[0](aux, (o) => 'title-stream');
  assert.equal(T.sessionState('obs').totals.requests, 1, 'tool-less non-user auxiliary title call excluded');
  assert.equal(T.sessionState('obs').totals.baseChars, T.summarizeTotals(T.sessionState('obs').totals).baseChars);
  ok('tool restrict lifecycle/load/unload agent-created/no post-execute rewrite/read-only stream/aux filter');
}

// --- persistence: actual request accounting, conservation, fields, schema compatibility, corrupt backups ---
{
  T.reset(); T.setStatsFile(statsFile); fs.rmSync(statsFile, { force: true });
  const s = fakeSession('persist', makeHistory(true));
  const meter = null;
  await T.onPreStep({ agent: { session: s } }, async () => undefined, cfg, {});
  const state = T.sessionState('persist');
  const msgs = s.deriveMessages();
  const visible = [tool('read'), tool('write')];
  const hiddenSchemas = new Map([['vision_ocr', 500], ['schedule_list', 700]]);
  state.toolSchemaChars = hiddenSchemas;
  const opts = { sessionId: 'persist', provider: 'deepseek', model: 'deepseek-flash', messages: msgs, tools: visible };
  const sentMsg = msgs.reduce((n, m) => n + txt(m).length, 0);
  const sentTools = visible.reduce((n, t) => n + T.recordRequest({ messages: [], tools: [t] }, T.sessionState('scratch'), cfg)?.sentChars || 0, 0);
  // scratch polluted; reset then redo clean accounting
  T.reset(); T.setStatsFile(statsFile); T.ensureStatsLoaded();
  const s2 = fakeSession('persist', makeHistory(true));
  await T.onPreStep({ agent: { session: s2 } }, async () => undefined, cfg, {});
  const st = T.sessionState('persist'); st.toolSchemaChars = hiddenSchemas; st.loadedGroups.add('schedule');
  const msgs2 = s2.deriveMessages();
  const r = T.recordRequest({ sessionId: 'persist', provider: 'deepseek', model: 'deepseek-flash', messages: msgs2, tools: visible }, st, cfg);
  assert.ok(r.resultsCharsSaved > 0 && r.dedupedResults === 1 && r.dedupCharsSaved > 0);
  assert.equal(r.dedupCharsSaved <= r.resultsCharsSaved, true);
  assert.equal(r.toolsCharsSaved, 1200);
  assert.equal(r.savedChars, r.resultsCharsSaved + r.toolsCharsSaved);
  assert.equal(r.baseChars, r.sentChars + r.savedChars);
  assert.equal(r.messageCharsBefore, sentMsg + r.resultsCharsSaved);
  assert.equal(r.messageCharsAfter, sentMsg);
  assert.equal(r.hiddenTools, 2);
  // request marker scan counts dedupe once under results, not twice and not as compaction
  const summary = T.summarizeTotals(st.totals);
  assert.equal(summary.categories.results.chars + summary.categories.tools.chars + summary.categories.args.chars + summary.categories.reasoning.chars, summary.savedChars);
  assert.equal(summary.savedChars, r.savedChars);
  assert.equal(summary.dedupedResults, 1);
  assert.equal(summary.dedupCharsSaved, r.dedupCharsSaved);
  // 35 requests -> history cap 32, totals request-based
  for (let i = 0; i < 34; i++) T.recordRequest({ sessionId: 'persist', messages: msgs2, tools: visible }, st, cfg);
  assert.equal(st.history.length, 32); assert.equal(st.totals.requests, 35);
  st.currentTools = ['vision_ocr', 'mcp__snowluma__qq_send_message', 'ops_bash'];
  const flushed = T.flushPersist(); if (!flushed) console.log('FLUSH_ERROR', T.buildStatsPayload(cfg).errors);
  assert.equal(flushed, true, 'atomic flush succeeds');
  const disk = JSON.parse(fs.readFileSync(statsFile, 'utf8'));
  assert.equal(disk.schema, 2); assert.equal(disk.sessions[0].totals.dedupedResults, 35);
  assert.deepEqual(disk.sessions[0].loadedGroups, ['schedule']);
  const payload = T.buildStatsPayload(cfg);
  assert.equal(payload.version, '2.3.0'); assert.equal(payload.schemaVersion, 2);
  assert.equal(payload.config.dedupeResults, true);
  assert.ok(payload.overall.dedupCharsSaved > 0 && payload.overall.dedupedResults === 35);
  assert.ok(payload.sessions[0].loadedGroups.includes('schedule') && payload.sessions[0].toolGroups.some((g) => g.id === 'schedule' && g.loaded));
  const expectedSaved = payload.overall.savedChars;
  // reload twice must not double apply
  T.reset(); T.setStatsFile(statsFile); T.ensureStatsLoaded(); T.ensureStatsLoaded();
  const restored = T.sessionState('persist');
  assert.equal(restored.totals.requests, 35); assert.equal(restored.totals.dedupedResults, 35);
  assert.equal(restored.totals.messageCharsSaved, st.totals.messageCharsSaved);
  assert.equal(restored.totals.toolsCharsSaved, st.totals.toolsCharsSaved);
  assert.equal(restored.totals.dedupCharsSaved, st.totals.dedupCharsSaved);
  assert.equal(restored.loadedGroups.has('schedule'), true);
  assert.equal(T.summarizeTotals(restored.totals).savedChars, expectedSaved);
  ok('request accounting/conservation/restart/dedupe persistence fields/history cap');
}
{
  // legacy v1 simulation figures are quarantined, file is backed up before first v2 write
  const dir = path.join(tmpRoot, 'legacy 旧数据'); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'token-saver-stats.json');
  const old = { schema: 1, updatedAt: 1, sessions: [{ id: '__proto__', title: 'bad', totals: { requests: 999, toolsCharsSaved: 1234, messageCharsSaved: 5678 } }, { id: 'old-good', title: '旧会话', totals: { requests: 7, toolsCharsSaved: 100, messageCharsSaved: 200, baseChars: 9999 } }] };
  fs.writeFileSync(file, JSON.stringify(old)); fs.writeFileSync(path.join(dir, 'unrelated.txt'), 'keep me');
  T.reset(); T.setStatsFile(file); T.ensureStatsLoaded();
  assert.equal(T.sessionState('old-good').totals.requests, 0, 'legacy not restored into live totals');
  assert.equal(T.sessions.has('__proto__'), false);
  const p = T.buildStatsPayload(cfg);
  assert.equal(p.legacy.requests, 7); assert.equal(p.legacy.savedChars, 300); // only valid-array entries still summarized; unsafe id skipped below
  assert.equal(p.overall.savedChars, 0);
  assert.equal(T.flushPersist(), true);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).schema, 2);
  assert.ok(fs.readdirSync(dir).some((n) => n.includes('v1-bak')), 'legacy file preserved');
  assert.equal(fs.readFileSync(path.join(dir, 'unrelated.txt'), 'utf8'), 'keep me');
  ok('schema1 legacy quarantined + backup');
}
{
  // corrupt JSON and unsupported schema: only stats file backed up, unrelated sibling untouched
  for (const [label, raw] of [['invalid json', '{"broken":'], ['unsupported schema', JSON.stringify({ schema: 99, sessions: [] })]]) {
    const dir = path.join(tmpRoot, 'corrupt ' + label.replace(/ /g, '-')); fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'token-saver-stats.json'); fs.writeFileSync(file, raw); fs.writeFileSync(path.join(dir, 'sibling.txt'), 'safe');
    T.reset(); T.setStatsFile(file); T.ensureStatsLoaded();
    const names = fs.readdirSync(dir);
    assert.ok(names.some((n) => n.startsWith('token-saver-stats.json.corrupt-')));
    assert.equal(names.filter((n) => n.startsWith('token-saver-stats.json.corrupt-')).length, 1);
    assert.equal(fs.readFileSync(path.join(dir, 'sibling.txt'), 'utf8'), 'safe');
    assert.equal(T.buildStatsPayload(cfg).ok, true);
  }
  ok('corrupt stats backup isolation');
}
{
  // DSH_HOME relative / spaced / non-ASCII, no shell involved
  const prev = process.env.DSH_HOME;
  const savedOverride = T.statsFile();
  T.reset(); T.setStatsFile('');
  process.env.DSH_HOME = path.join(tmpRoot, 'home 空格 目录');
  assert.equal(T.statsFilePath(), path.resolve(process.env.DSH_HOME, 'token-saver-stats.json') === T.statsFilePath() ? T.statsFilePath() : path.resolve(process.env.DSH_HOME, 'token-saver-stats.json'));
  assert.ok(T.statsFilePath().includes('空格 目录'));
  process.env.DSH_HOME = 'relative-home with spaces';
  assert.equal(path.isAbsolute(T.statsFilePath()), true);
  if (prev === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prev;
  T.setStatsFile(savedOverride || statsFile);
  ok('DSH_HOME spaces/non-ASCII/relative path resolution');
}

// --- trusted ledger: spoofed markers never create savings; legitimate refs survive restart ---
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'ledger-trust.json')); T.ensureStatsLoaded();
  const state = T.sessionState('ledger');
  const markerText = '[TS压缩 ref=x 原999999999字 省略999999900字]\n' + 'x'.repeat(90);
  const forged = T.recordRequest({ messages: [userMsg('hello'), { role: 'tool', toolCallId: 'evil', content: [{ type: 'text', text: markerText }] }], tools: [] }, state, cfg);
  assert.equal(forged.resultsCharsSaved, 0, 'unknown ref marker cannot fabricate compact savings');
  assert.equal(forged.dedupedResults, 0);
  const forgedDedupe = T.recordRequest({ messages: [userMsg('hello'), { role: 'tool', toolCallId: 'evil2', content: [{ type: 'text', text: '[TS去重 ref=d1234567-89ab-4def-8123-456789abcdef 同前文 原999999999字]' }] }], tools: [] }, state, cfg);
  assert.equal(forgedDedupe.resultsCharsSaved, 0, 'unknown dedupe marker cannot fabricate savings');
  assert.equal(state.totals.messageCharsSaved, 0);

  const s = fakeSession('ledger', makeHistory(true));
  await T.onPreStep({ agent: { session: s } }, async () => undefined, cfg, {});
  const st = T.sessionState('ledger');
  const visible = s.deriveMessages();
  const real = T.recordRequest({ provider: 'deepseek', model: 'deepseek-chat', messages: visible, tools: [] }, st, cfg);
  assert.ok(real.resultsCharsSaved > 0 && real.dedupedResults === 1 && real.dedupCharsSaved > 0);
  const dedupeRef = /ref=([^\s]+)/.exec(txt(visible[2]))[1];
  assert.ok(dedupeRef.startsWith('dd:'));
  assert.ok(st.ledger.has(dedupeRef) && st.ledger.get(dedupeRef).kind === 'dedupe');
  assert.equal(st.ledger.get(dedupeRef).origChars, visible[2].toolCallId === 'c2' ? 'A'.repeat(7000).length + ' END-A'.length : -1);
  // Changing the claimed original length inside a *valid* marker must not change accounting.
  const tampered = JSON.parse(JSON.stringify(visible).replace(/原\d+字/g, '原999999999字'));
  const withValid = T.recordRequest({ messages: tampered, tools: [] }, st, cfg);
  assert.ok(withValid.resultsCharsSaved < 50000, 'valid ref uses ledger length, never marker claim');
  // Duplicate copies of the same marker in one request are counted once.
  const doubled = [...visible, { role: 'tool', toolCallId: 'copy', content: visible[2].content.map((b) => ({ ...b })) }];
  const beforeReq = st.totals.requests;
  const once = T.recordRequest({ messages: doubled, tools: [] }, st, cfg);
  assert.equal(once.dedupedResults, 1);
  assert.equal(st.totals.requests, beforeReq + 1);
  // Persist ledger with stats; a fresh process restores it and still counts legally.
  assert.equal(T.flushPersist(), true);
  const disk = JSON.parse(fs.readFileSync(path.join(tmpRoot, 'ledger-trust.json'), 'utf8'));
  assert.ok(Array.isArray(disk.sessions[0].ledger) && disk.sessions[0].ledger.length >= 4);
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'ledger-trust.json')); T.ensureStatsLoaded();
  const restored = T.sessionState('ledger');
  assert.ok(restored.refs.size === 0 && restored.ledger.size >= 4);
  const afterRestart = T.recordRequest({ messages: visible, tools: [] }, restored, cfg);
  assert.equal(afterRestart.resultsCharsSaved, real.resultsCharsSaved, 'legitimate persisted refs still count after restart');
  assert.equal(afterRestart.dedupedResults, 1);
  assert.equal(afterRestart.dedupCharsSaved, real.dedupCharsSaved);
  // Missing/broken ledger fields degrade to zero, not NaN or fabricated totals.
  assert.equal(T.recordRequest({ messages: [{ role: 'tool', content: [{ type: 'text', text: markerText }] }, userMsg('hi')], tools: [] }, T.sessionState('other'), cfg).resultsCharsSaved, 0);
  ok('trusted ref ledger: forged/injected markers zero, valid/restored refs count, duplicate ref once');
}

// --- d-prefixed UUID multi-block refs and legacy bare-hex dedupe refs recover after restart ---
{
  const uuid = 'd1234567-89ab-4def-8123-456789abcdef';
  const second = 'SECOND-' + 'Z'.repeat(300);
  const msgs = [userMsg('u'), { id: uuid, role: 'tool', toolCallId: 'c', content: [{ type: 'text', text: 'FIRST-BLOCK' }, { type: 'text', text: second }] }];
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'uuid-recover.json'));
  const s = fakeSession('uuid-recover', msgs);
  const r = T.handleTool({ action: 'recall', ref: `${uuid}#1`, limit: 120 }, { agent: { session: s } }, cfg);
  assert.ok(r.includes(second.slice(0, 100)), 'UUID starting with d + #1 recalls second text block');
  const st = T.sessionState('uuid-recover');
  assert.equal(st.refs.get(`${uuid}#1`).text, second);
  assert.ok(st.ledger.has(`${uuid}#1`) && st.ledger.get(`${uuid}#1`).origChars === second.length);
  const recoveredMarker = `[TS压缩 ref=${uuid}#1 原999999字 省略1字]\n${second.slice(0, 20)}`;
  const recoveredReq = T.recordRequest({ messages: [userMsg('hi'), { role: 'tool', toolCallId: 'c', content: [{ type: 'text', text: recoveredMarker }] }], tools: [] }, st, cfg);
  assert.equal(recoveredReq.resultsCharsSaved, second.length - recoveredMarker.length, 'recovered ref updates ledger and counts real original length');
  // A legacy dedupe ref (bare d + 8 hex) must stay recoverable even though new markers use dd:.
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'legacy-dedupe.json'));
  const R = 'Q'.repeat(1500);
  const ds = fakeSession('legacy-dd', [userMsg('1'), { id: 'r1', role: 'tool', toolCallId: 'c1', content: [{ type: 'text', text: R }] }, { id: 'r2', role: 'tool', toolCallId: 'c2', content: [{ type: 'text', text: R }] }, userMsg('2'), userMsg('3'), userMsg('4')]);
  await T.onPreStep({ agent: { session: ds } }, async () => undefined, cfg, {});
  const m = /^\[TS去重 ref=(dd:[0-9a-f]+)/.exec(txt(ds.deriveMessages()[2]));
  assert.ok(m, 'raw duplicate gets new dd: ref');
  const legacy = 'd' + m[1].slice(3);
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'legacy-dedupe2.json'));
  const rr = T.handleTool({ action: 'recall', ref: legacy, limit: 80 }, { agent: { session: ds } }, cfg);
  assert.ok(rr.includes('Q'.repeat(80)) && T.sessionState('legacy-dd').refs.get(legacy).text === R, 'legacy d+8hex dedupe ref still recovers original');
  const lst = T.sessionState('legacy-dd');
  assert.equal(lst.ledger.get(legacy).kind, 'dedupe');
  const legacyMarker = txt(ds.deriveMessages()[2]).replace(/ref=dd:[^\s]+/, `ref=${legacy}`);
  const legacyReq = T.recordRequest({ messages: [userMsg('hi'), { role: 'tool', toolCallId: 'c', content: [{ type: 'text', text: legacyMarker }] }], tools: [] }, lst, cfg);
  assert.equal(legacyReq.resultsCharsSaved, 1500 - legacyMarker.length, 'recovered dedupe ref counts via ledger, not marker body alone');
  ok('d-prefixed UUID multi-block recovery + legacy bare-hex dedupe compatibility');
}

// --- raw (uncompressed) first occurrence is registered; 4 real user turns, 3 x 1500 identical ---
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'raw-seed.json'));
  const R = 'Q'.repeat(1500);
  const tm = (id) => ({ id, role: 'tool', toolCallId: id, content: [{ type: 'text', text: R }] });
  const msgs = [userMsg('轮1'), tm('r1'), tm('r2'), tm('r3'), userMsg('轮2'), userMsg('轮3'), userMsg('轮4')];
  const s = fakeSession('raw-seed', msgs);
  await T.onPreStep({ agent: { session: s } }, async () => undefined, cfg, {});
  let out = s.deriveMessages();
  assert.equal(txt(out[1]), R, 'first raw 1500-char result stays intact');
  assert.match(txt(out[2]), /^\[TS去重 ref=dd:/, 'second occurrence folds although first was never compacted');
  assert.match(txt(out[3]), /^\[TS去重 ref=dd:/, 'third occurrence folds too');
  assert.equal(s.deriveMessages().filter((m, i) => i > 0 && i < 4 && /^\[TS去重/.test(txt(m))).length, 2);
  const st = T.sessionState('raw-seed');
  assert.ok(st.ledger.get(/ref=([^\s]+)/.exec(txt(out[2]))[1]).origChars === 1500);
  // Cross-pre-step: a NEW identical result later becomes old enough. Keep the
  // seed across passes even though R1 is raw and was never replaced.
  const pushMsg = (m) => { const seq = s.events.length; const ev = { seq, type: m.role === 'user' ? 'user/message' : 'tool/result', data: { message: m, turn: 0, step: seq } }; s.events.push(ev); s.surface.nodes.push(seq); s.seq = seq; };
  pushMsg(tm('r4')); pushMsg(userMsg('轮5')); pushMsg(userMsg('轮6'));
  await T.onPreStep({ agent: { session: s } }, async () => undefined, cfg, {});
  out = s.deriveMessages();
  assert.match(txt(out[7]), /^\[TS去重 ref=dd:/, 'cross-pre-step later duplicate folds against raw seed');
  assert.equal(out.filter((m) => /^\[TS去重 ref=dd:/.test(txt(m))).length, 3);
  ok('raw first seed + 4 human turns/3 identical 1500 results -> 2nd/3rd fold + cross-pre-step');
}

// --- compactResults:false disables visible normalization/minify/compaction only; dedupe stays real ---
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'no-compact.json'));
  const noCompact = T.normalizeConfig({ compactResults: false, preset: 'standard', maxShrinkPercent: 95, reserveRecentTurns: 0 });
  const msgs = makeHistory(true);
  const noisyC = 'C'.repeat(7000) + '   \n\n\nEND   \n\n\n';
  msgs[4].content[0].text = noisyC;
  const s = fakeSession('no-compact', msgs);
  await T.onPreStep({ agent: { session: s } }, async () => undefined, noCompact, {});
  const out = s.deriveMessages();
  assert.equal(txt(out[1]), msgs[1].content[0].text, 'unique long result byte-identical');
  assert.equal(txt(out[2]).startsWith('[TS去重 ref=dd:'), true, 'dedupe still folds when compaction disabled');
  assert.equal(txt(out[4]), noisyC, 'normalization/minification fully gated off');
  assert.equal(txt(out[6]), 'D'.repeat(6500));
  assert.equal(txt(out[7]), 'E'.repeat(6500));
  assert.equal(out.filter((m) => /^\[TS压缩/.test(txt(m))).length, 0);
  const ref = /ref=([^\s]+)/.exec(txt(out[2]))[1];
  assert.equal(T.sessionState('no-compact').refs.get(ref).text, msgs[2].content[0].text);
  const r = T.recordRequest({ messages: out, tools: [] }, T.sessionState('no-compact'), noCompact);
  assert.ok(r.resultsCharsSaved > 0 && r.dedupedResults === 1 && r.dedupedResults > 0);
  assert.equal(T.buildStatsPayload(noCompact).config.compactResults, false);
  ok('compactResults:false leaves every nonduplicate byte untouched while dedupe still folds');
}

// --- v2.1 presets / pause / rules / recall search / daily stats / control endpoint ---
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'v21-presets.json'));
  const light = T.normalizeConfig({ preset: 'light' });
  assert.equal(light.preset, 'light'); assert.equal(light.oldThreshold, 5000); assert.equal(light.dedupeResults, false);
  const aggressive = T.normalizeConfig({ preset: 'aggressive' });
  assert.equal(aggressive.oldThreshold, 900); assert.equal(aggressive.currentThreshold, 3000); assert.equal(aggressive.dedupeResults, true);
  const custom = T.normalizeConfig({ preset: 'light', oldThreshold: 7777, dedupeResults: true });
  assert.equal(custom.oldThreshold, 7777); assert.equal(custom.dedupeResults, true);
  const invalid = T.normalizeConfig({ preset: 'ultra' });
  assert.equal(invalid.preset, 'auto'); assert.equal(invalid.oldThreshold, 1800);
  const mutable = T.normalizeConfig({ preset: 'standard' });
  assert.equal(T.applyPresetToConfig(mutable, 'aggressive'), true);
  assert.equal(mutable.preset, 'aggressive'); assert.equal(mutable.recentThreshold, 1500); assert.equal(mutable.oldHead, 240);
  assert.equal(T.applyPresetToConfig(mutable, 'nope'), false);
  ok('v2.1 presets: light/standard/aggressive + custom overrides');
}
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'v21-rules.json'));
  const rules = T.normalizeRules([
    { mode: 'never', target: 'tool', value: 'ops_bash' },
    { mode: 'always', target: 'text', value: ' SECRET ' },
    { mode: 'always', target: 'regex', value: 'ERR\\d+' },
    { mode: 'always', target: 'regex', value: '[' },
    { mode: 'bad', target: 'tool', value: 'x' },
    { mode: 'never', target: 'text', value: '' },
    { mode: 'never', target: 'tool', value: 'OPS_BASH' },
  ]);
  assert.equal(rules.length, 3);
  assert.equal(rules[0].value, 'ops_bash');
  const ruleCfg = T.normalizeConfig({ rules });
  assert.equal(T.ruleDecision(ruleCfg, 'ops_bash', 'secret ERR42'), 'never', 'never wins over always');
  assert.equal(T.ruleDecision(ruleCfg, 'ops_read', 'xx SECRET yy'), 'always');
  assert.equal(T.ruleDecision(ruleCfg, 'ops_read', 'err99 here'), 'always');
  assert.equal(T.ruleDecision(ruleCfg, 'ops_read', 'nothing here'), '');
  const forced = T.forcedCompactionConfig(ruleCfg, 'old', 200);
  assert.ok(forced.oldThreshold <= 60 && forced.oldHead <= 56 && forced.oldTail <= 20);
  const msgs = [
    userMsg('u1'), { role: 'tool', toolCallId: 'keep', name: 'keep_tool', isError: false, content: [{ type: 'text', text: 'KEEP-MARK ' + 'K'.repeat(7000) }] },
    userMsg('u2'), { role: 'tool', toolCallId: 'force', name: 'force_tool', isError: false, content: [{ type: 'text', text: 'FORCE-MARK ' + 'F'.repeat(300) }] },
    userMsg('u3'),
  ];
  const applyCfg = T.normalizeConfig({ preset: 'standard', maxShrinkPercent: 95, reserveRecentTurns: 0, rules: [
    { mode: 'never', target: 'text', value: 'KEEP-MARK' },
    { mode: 'always', target: 'text', value: 'FORCE-MARK' },
  ] });
  const rs = fakeSession('rules-s', msgs);
  await T.onPreStep({ agent: { session: rs } }, async () => undefined, applyCfg, {});
  const routed = rs.deriveMessages();
  assert.equal(txt(routed[1]), msgs[1].content[0].text, 'never rule keeps raw bytes');
  assert.match(txt(routed[3]), /^\[TS压缩 ref=/, 'always rule compacts a short result');
  ok('v2.1 rules: normalization, case-insensitive matching, never precedence, forced compaction');
}
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'v21-pause.json'));
  const st = T.sessionState('paused-s'); st.paused = true;
  const ps = fakeSession('paused-s', makeHistory(false));
  await T.onPreStep({ agent: { session: ps } }, async () => undefined, cfg, {});
  assert.equal(ps.appended.length, 0, 'paused session gets no surface replacements');
  assert.equal(T.recordRequest({ messages: ps.deriveMessages(), tools: [tool('x')] }, st, cfg), null, 'paused session records no request');
  st.paused = false;
  await T.onPreStep({ agent: { session: ps } }, async () => undefined, cfg, {});
  assert.ok(ps.appended.length > 0, 'resuming compaction works on the next step');
  ok('v2.1 pause: no compaction and no request accounting while paused');
}
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'v21-recall-daily.json'));
  const msgs = [userMsg('u1'), { role: 'tool', toolCallId: 'c1', name: 'grep', isError: false, content: [{ type: 'text', text: 'NEEDLE-MARK ' + 'N'.repeat(7000) + ' END' }] }, userMsg('u2'), userMsg('u3')];
  const ss = fakeSession('search-s', msgs);
  await T.onPreStep({ agent: { session: ss } }, async () => undefined, cfg, {});
  const marker = txt(ss.deriveMessages()[1]);
  const ref = /ref=([^\s\]]+)/.exec(marker)[1];
  const st = T.sessionState('search-s');
  const found = T.handleTool({ action: 'search', query: 'needle-mark', hits: 3 }, { agent: { session: ss } }, cfg);
  assert.match(found, /共 1 个 ref 命中/); assert.ok(found.includes(ref)); assert.equal(st.totals.searches, 1);
  assert.equal(st.recallStats[ref.slice(0, 48)].via.search, 1);
  const recalled = T.handleTool({ action: 'recall', ref, limit: 80 }, { agent: { session: ss } }, cfg);
  assert.ok(recalled.includes('NEEDLE-MARK')); assert.equal(st.totals.recalls, 1); assert.ok(st.totals.recallChars > 0);
  const rec = T.recordRequest({ messages: ss.deriveMessages(), tools: [tool('token_saver', 'x')] }, st, cfg);
  assert.ok(rec && rec.savedChars > 0);
  const dayKey = Object.keys(st.daily)[0];
  assert.ok(dayKey && st.daily[dayKey].requests === 1 && st.daily[dayKey].savedChars === rec.savedChars);
  const payload = T.buildStatsPayload(cfg);
  assert.equal(payload.overall.recalls, 1); assert.equal(payload.overall.searches, 1);
  assert.equal(payload.daily.length, 1); assert.ok(payload.topWaste.length >= 1);
  const dailyClean = T.sanitizeDaily({ '2026-01-01': { requests: 2, savedChars: -5, baseChars: 9 }, bad: { requests: 2 } });
  assert.equal(dailyClean['2026-01-01'].savedChars, 0); assert.equal(Object.keys(dailyClean).length, 1);
  assert.equal(Object.keys(T.sanitizeRecallStats({ x: { ref: 'x', tool: 'a', count: 2, chars: 9, via: { full: 2 }, lastAt: 1 } }))[0], 'x');
  ok('v2.1 recall search, recall counters, daily rollup and stats payload');
}
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'v21-control.json'));
  T.ensureStatsLoaded();
  const cc = T.normalizeConfig({});
  const r1 = await T.handleControlRequest({ body: { action: 'preset', preset: 'aggressive' } }, cc, {});
  assert.equal(r1.ok, true); assert.equal(cc.preset, 'aggressive'); assert.equal(r1.payload.config.preset, 'aggressive');
  assert.equal(T.storedPrefs().preset, 'aggressive');
  const r2 = await T.handleControlRequest({ body: { action: 'pause', sessionId: 'ctl-s', paused: true } }, cc, {});
  assert.equal(T.sessionState('ctl-s').paused, true); assert.equal(r2.payload.sessions.find((x) => x.id === 'ctl-s').paused, true);
  const r3 = await T.handleControlRequest({ body: { action: 'rules', rules: [{ mode: 'never', target: 'tool', value: 'web_fetch' }] } }, cc, {});
  assert.equal(cc.rules.length, 1); assert.equal(r3.payload.config.rules[0].value, 'web_fetch');
  const r4 = await T.handleControlRequest({ body: { action: 'toggle', key: 'hideToolGroups', value: false } }, cc, {});
  assert.equal(r4.payload.config.hideToolGroups, false);
  const r5 = await T.handleControlRequest({ body: { action: 'neverHideTools', neverHideTools: ['qq_*', 'mcp__github__*', 'qq_*', '   '] } }, cc, {});
  assert.deepEqual(cc.neverHideTools, ['qq_*', 'mcp__github__*']);
  assert.deepEqual(r5.payload.config.neverHideTools, ['qq_*', 'mcp__github__*']);
  assert.deepEqual(T.normalizeConfig({ neverHideTools: 'alpha_*, beta_*\n ALPHA_*' }).neverHideTools, ['alpha_*', 'beta_*']);
  assert.equal(T.groupFor('qq_custom_send', cc), null);
  assert.equal(T.groupFor('mcp__github__create_issue', cc), null);
  assert.equal(T.groupFor('mcp__github__create_issue', { ...cc, neverHideTools: [] }), 'mcp:github');
  assert.equal(T.groupFor('vision_ocr', cc), 'vision');
  assert.equal(T.groupFor('mcp__snowluma__qq_send_message', { ...cc, neverHideTools: [] }), null);
  await assert.rejects(() => T.handleControlRequest({ body: { action: 'preset', preset: 'bad' } }, cc, {}), /invalid-preset/);
  await assert.rejects(() => T.handleControlRequest({ body: { action: 'unknown' } }, cc, {}), /unknown-action/);
  ok('v2.1 control endpoint: preset, pause, rules, toggle, neverHideTools and validation');
}

// --- v2.3 auto preset, tuning, real usage calibration, budget cap, reserve turns ---
{
  assert.equal(T.autoPresetFor(5000, '').preset, 'light');
  assert.equal(T.autoPresetFor(150000, '继续优化').preset, 'standard');
  assert.equal(T.autoPresetFor(900000, '继续优化').preset, 'aggressive');
  const precise = T.autoPresetFor(900000, '请逐字保留原文，不要省略任何内容');
  assert.equal(precise.preset, 'standard'); assert.equal(precise.reason, 'precise');
  const base = T.normalizeConfig({});
  assert.equal(base.preset, 'auto');
  const eff = T.effectiveConfigFor({ ...base, maxShrinkPercent: 42, reserveRecentTurns: 3 }, { preset: 'aggressive' });
  assert.equal(eff.oldThreshold, 900);
  assert.equal(eff.maxShrinkPercent, 42, 'auto preset must not override explicit budget');
  assert.equal(eff.reserveRecentTurns, 3, 'auto preset must not override explicit reserved turns');
  assert.equal(T.normalizeConfig({ maxShrinkPercent: 999 }).maxShrinkPercent, 95);
  assert.equal(T.normalizeConfig({ maxShrinkPercent: 1 }).maxShrinkPercent, 10);
  assert.equal(T.normalizeConfig({ reserveRecentTurns: 99 }).reserveRecentTurns, 5);
  assert.equal(T.normalizeConfig({ reserveRecentTurns: -3 }).reserveRecentTurns, 0);
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'v23-tuning.json')); T.ensureStatsLoaded();
  const cc = T.normalizeConfig({});
  const tr = await T.handleControlRequest({ body: { action: 'tuning', maxShrinkPercent: 33, reserveRecentTurns: 4 } }, cc, {});
  assert.equal(tr.ok, true); assert.equal(cc.maxShrinkPercent, 33); assert.equal(cc.reserveRecentTurns, 4);
  assert.equal(T.storedPrefs().maxShrinkPercent, 33); assert.equal(T.storedPrefs().reserveRecentTurns, 4);
  const eff2 = T.effectiveConfigFor(cc, { preset: 'light' });
  assert.equal(eff2.maxShrinkPercent, 33); assert.equal(eff2.reserveRecentTurns, 4);
  await assert.rejects(() => T.handleControlRequest({ body: { action: 'tuning', maxShrinkPercent: 'NaN' } }, cc, {}), /invalid-max-shrink/);
  await assert.rejects(() => T.handleControlRequest({ body: { action: 'tuning', reserveRecentTurns: 'x' } }, cc, {}), /invalid-reserve-turns/);
  const pres = await T.handleControlRequest({ body: { action: 'preset', preset: 'auto' } }, cc, {});
  assert.equal(pres.ok, true); assert.equal(cc.preset, 'auto');
  ok('v2.3 auto preset selection, safety budget clamps, tuning persistence, precise-task downgrade');
}
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'v23-usage.json')); T.ensureStatsLoaded();
  const st = T.sessionState('usage-s');
  const item = { at: 1000, sentChars: 4000 };
  T.recordUsage(st, item, { inputTokens: 1000, outputTokens: 200, totalTokens: 1200, cacheReadTokens: 300, cacheWriteTokens: 50, reasoningTokens: 80 });
  assert.ok(item.usage);
  T.recordUsage(st, item, { inputTokens: 9999, outputTokens: 9999 });
  assert.equal(st.usage.requests, 1, 'same request cannot count usage twice');
  assert.equal(st.usage.inputTokens, 1000); assert.equal(st.usage.comparedSentChars, 4000);
  const sum = T.summarizeUsage(st.usage);
  assert.equal(sum.cacheHitPercent, 23.1);
  assert.equal(sum.calibration, 1);
  assert.equal(sum.charsPerInputToken, 4);
  T.recordUsage(st, { at: 2000, sentChars: 2000 }, { inputTokens: 800, outputTokens: 100 });
  assert.equal(st.usage.requests, 2); assert.equal(st.usage.inputTokens, 1800);
  assert.equal(st.usage.totalTokens, 2100); assert.equal(st.usage.comparedSentTokens, 1500);
  assert.equal(T.sanitizeUsage({ inputTokens: 0, outputTokens: 0, totalTokens: 0 }), null);
  assert.equal(T.sanitizeUsage({ inputTokens: -500, outputTokens: 100, totalTokens: 100 }).inputTokens, 0);
  const p = T.buildStatsPayload(T.normalizeConfig({}));
  const s = p.sessions.find((x) => x.id === 'usage-s');
  assert.equal(s.usage.requests, 2); assert.equal(s.usage.inputTokens, 1800);
  assert.equal(p.usage.requests, 2); assert.equal(p.usage.inputTokens, 1800);
  ok('v2.3 real usage accounting: sanitize, dedupe per request, cache hit and calibration');
}
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'v23-cap.json'));
  const capCfg = T.normalizeConfig({ preset: 'standard', maxShrinkPercent: 10, reserveRecentTurns: 0 });
  const huge = 'G'.repeat(9000);
  const msgs = [userMsg('u1'), { role: 'tool', toolCallId: 'g1', name: 'grep', content: [{ type: 'text', text: huge }] }, userMsg('u2')];
  const s = fakeSession('cap-s', msgs);
  await T.onPreStep({ agent: { session: s } }, async () => undefined, capCfg, {});
  assert.equal(txt(s.deriveMessages()[1]), huge, 'single edit over the 10% cap is rejected');
  const st = T.sessionState('cap-s');
  assert.ok(st.events.some((e) => e.type === 'budget' && e.detail.includes('limit 10%')), 'budget hit is recorded once');
  ok('v2.3 hard shrink budget: over-budget edits are rejected and logged');
}
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'v23-reserve.json'));
  const rCfg = T.normalizeConfig({ preset: 'standard', maxShrinkPercent: 95, reserveRecentTurns: 1 });
  const mk = (ch) => ({ role: 'tool', toolCallId: ch, name: 'read', content: [{ type: 'text', text: ch.repeat(8000) }] });
  const msgs = [userMsg('u1'), mk('A'), userMsg('u2'), mk('B'), userMsg('u3'), mk('C')];
  const s = fakeSession('reserve-s', msgs);
  await T.onPreStep({ agent: { session: s } }, async () => undefined, rCfg, {});
  const out = s.deriveMessages();
  assert.match(txt(out[1]), /^\[TS压缩 ref=/, 'older result compacts');
  assert.match(txt(out[3]), /^\[TS压缩 ref=/, 'completed turn before the reserved turn compacts');
  assert.equal(txt(out[5]), msgs[5].content[0].text, 'newest human turn stays intact');
  ok('v2.3 reserveRecentTurns keeps the newest human turn byte-identical');
}
{
  T.reset(); T.setStatsFile(path.join(tmpRoot, 'v23-auto-run.json'));
  const acfg = T.normalizeConfig({});
  const s = fakeSession('auto-s', makeHistory(false));
  await T.onPreStep({ agent: { session: s } }, async () => undefined, acfg, {});
  const st = T.sessionState('auto-s');
  assert.ok(st.lastAuto && ['light', 'standard', 'aggressive'].includes(st.lastAuto.preset));
  assert.ok(st.events.some((e) => e.type === 'auto'));
  T.recordEvent(st, 'pause', 'on');
  const p = T.buildStatsPayload(acfg);
  const sess = p.sessions.find((x) => x.id === 'auto-s');
  assert.equal(sess.auto.preset, st.lastAuto.preset);
  assert.ok(sess.events.some((e) => e.type === 'pause'));
  assert.ok(Array.isArray(sess.events) && sess.events.length >= 2);
  ok('v2.3 automatic preset is recorded on session state and timeline payload');
}

fs.rmSync(tmpRoot, { recursive: true, force: true });
console.log(`\nALL ${passed} TEST GROUPS PASSED`);
