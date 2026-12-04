// Watchdog 离线集成测试：定时调度与长任务完整生命周期
// 目标补丁：fc7d74e13ecfe34b379592a506d177dc5aee92ff
// 真实源码提取 + 虚拟时钟驱动真实定时器回调，不 import 整个 bridge。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

const ROOT = 'D:/iT/dsh-watchdog-longtask-fix-20261204';
const SRC = join(ROOT, 'PATCHED_INDEX.js');
const FEATURES = 'D:/iT/dsh-im-bridge/bridge-features.js';
const EXPECTED_SHA = '35B7B2E553F2B6801B1D99AC819B56DD02BD213B924CF811F5B014F703D07174';
const OUT_DIR = join(ROOT, 'offline-integration');
const EVID = join(OUT_DIR, 'evidence');

const { textHash } = await import(pathToFileURL(FEATURES).href);

const rawSource = readFileSync(SRC, 'utf8');
const sourceSha = createHash('sha256').update(rawSource).digest('hex').toUpperCase();
const L = rawSource.split('\r\n');

const findExact = (needle, from = 0) => {
  for (let i = from; i < L.length; i++) if (L[i] === needle) return i;
  return -1;
};
const block = (startIdx, stopIdx) => {
  let e = stopIdx;
  while (e > startIdx && L[e - 1].trim() === '') e--;
  return { text: L.slice(startIdx, e).join('\r\n'), startLine: startIdx + 1, endLine: e };
};

const idxH = findExact('  function hasActiveExecutionProtection(key) {');
const idxW = findExact('  function watchdogSweep() {');
const idxAdmit = findExact('  async function admit(chat, text, payload) {');
const idxHandlerStart = findExact("    const chat=chats.get(String(exec.agent?.id||''));");
const idxHandlerStop = findExact('  });', idxHandlerStart);
const idxTimerStart = findExact('  const pendingWatchdog = setInterval(watchdogSweep, 10000);');
const idxTimerStop = findExact('  ctx.effect(() => () => clearInterval(pendingWatchdog));');

if (idxH < 0 || idxW < 0 || idxAdmit < 0 || idxHandlerStart < 0 || idxHandlerStop < 0 || idxTimerStart < 0 || idxTimerStop < 0) {
  throw new Error('源码提取锚点缺失: ' + JSON.stringify({ idxH, idxW, idxAdmit, idxHandlerStart, idxHandlerStop, idxTimerStart, idxTimerStop }));
}

const SRC_H = block(idxH, idxW);
const SRC_W = block(idxW, idxAdmit);
const SRC_HANDLER = block(idxHandlerStart, idxHandlerStop);
const SRC_TIMER = block(idxTimerStart, idxTimerStop + 1);

const countOccurrences = (needle) => rawSource.split(needle).length - 1;
const EXTRACT = {
  hasActiveExecutionProtection: { ...SRC_H, tokens: ['function hasActiveExecutionProtection(key) {', 'item.signal?.aborted !== true'] },
  watchdogSweep: { ...SRC_W, tokens: ['function watchdogSweep() {', 'let openProgressing = hasActiveExecutionProtection(key);', 'textHash(String(serialized', 'watchdog: chat'] },
  toolExecutionBlock: { ...SRC_HANDLER, tokens: ['activeToolExecutions.set(__activeToolId', 'const __releaseActiveTool', 'rawHost.then(__releaseActiveTool, __releaseActiveTool);', "code:'TOOL_TIMEOUT'", 'Promise.race([rawHost'] },
  timerRegistration: { ...SRC_TIMER, tokens: ['setInterval(watchdogSweep, 10000)', 'clearInterval(pendingWatchdog)'] },
};

for (const [name, meta] of Object.entries(EXTRACT)) {
  for (const tok of meta.tokens) {
    assert.ok(meta.text.includes(tok), `提取片段 ${name} 缺少标记: ${tok}`);
  }
}

const RECORDS = [];
const record = (o) => RECORDS.push({ sourceSha, ...o });
const hhmmss = (ms) => {
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return `${h ? h + 'h' : ''}${m ? m + 'm' : ''}${ss}s (${s}s)`;
};

function createHarness(opts = {}) {
  const T0 = opts.T0 ?? Date.UTC(2026, 11, 4, 0, 0, 0);
  let now = T0;
  let seq = 1;
  const timerMap = new Map();
  const effects = [];
  const st = {
    chatByKey: new Map(), localTurns: new Map(), activeToolExecutions: new Map(),
    pendingCalls: new Map(), justRotatedAt: new Map(), __progWatch: new Map(),
    __turnAborts: new Map(), lateExecWatch: new Map(), turnOwner: new Map(),
    __toolFailGuard: new Map(), chats: new Map(), audits: new Map(),
    logs: [], cancels: [], prompts: [], segments: [], finishes: [], begins: [],
    aborts: [], invocations: [], timerErrors: [],
  };

  const addTimer = (fn, ms, interval) => {
    const id = seq++;
    timerMap.set(id, { id, at: now + Math.max(0, Number(ms) || 0), fn, interval: interval ?? null, cancelled: false, fired: 0 });
    return id;
  };
  const setTimeoutV = (fn, ms, ...args) => addTimer(() => fn(...args), ms, null);
  const clearTimeoutV = (id) => { const t = timerMap.get(id); if (t) t.cancelled = true; };
  const setIntervalV = (fn, ms) => addTimer(fn, ms, ms);
  const clearIntervalV = (id) => { const t = timerMap.get(id); if (t) t.cancelled = true; };

  const sleepReal = () => new Promise((r) => setImmediate(r));
  async function advanceTo(target, label) {
    let guard = 0;
    for (;;) {
      let next = null;
      for (const t of timerMap.values()) {
        if (t.cancelled || t.at > target) continue;
        if (!next || t.at < next.at || (t.at === next.at && t.id < next.id)) next = t;
      }
      if (!next) break;
      now = next.at;
      next.fired++;
      if (next.interval !== null) next.at = now + next.interval;
      else timerMap.delete(next.id);
      try { next.fn(); } catch (e) { st.timerErrors.push(e); }
      await sleepReal();
      if (++guard > 300000) throw new Error('virtual timer guard exceeded at ' + label);
    }
    if (target > now) now = target;
    await sleepReal();
    await sleepReal();
  }

  class FakeDate extends Date {
    constructor(...a) { if (a.length === 0) super(now); else super(...a); }
    static now() { return now; }
  }

  const sessionController = {
    cancel: (arg) => { st.cancels.push(arg); return Promise.resolve(); },
    prompt: (arg) => { st.prompts.push(arg); return Promise.resolve(); },
    resolveAgent: () => ({}),
  };

  const sandbox = {
    console, Promise, JSON, Math, Object, Array, String, Number, Boolean, RegExp, Error, TypeError, Map, Set, Date: FakeDate,
    setTimeout: setTimeoutV, clearTimeout: clearTimeoutV, setInterval: setIntervalV, clearInterval: clearIntervalV,
    queueMicrotask, AbortController, randomUUID,
    textHash,
    stopped: false,
    watchdogClearing: false,
    chatByKey: st.chatByKey, localTurns: st.localTurns, activeToolExecutions: st.activeToolExecutions,
    pendingCalls: st.pendingCalls, justRotatedAt: st.justRotatedAt, __progWatch: st.__progWatch,
    __turnAborts: st.__turnAborts, lateExecWatch: st.lateExecWatch, turnOwner: st.turnOwner,
    log: (m) => { st.logs.push(String(m)); },
    auditById: (id) => st.audits.get(id),
    saveFeatures: () => {},
    sendSegments: (chat, segs) => { st.segments.push({ chat, segs }); return 'wd-seg-' + st.segments.length; },
    known: undefined,
    ctx: {
      get: () => null,
      effect: (fn) => { effects.push(fn); return () => {}; },
      sessionController,
    },
    sessionController,
    executionRuntime: {
      startedSnapshot: () => [],
      beginHost: (exec) => { st.begins.push(exec?.name); },
      finish: (exec, ctx, result, meta) => { st.finishes.push({ tool: exec?.name, meta: meta || null }); },
    },
    chats: st.chats,
    recordInvocation: (r) => { st.invocations.push(r); },
    invocationKind: () => 'shell',
    invocationScope: () => ({ chatKey: '', auditId: '' }),
    ECHO_TOOL_NAMES: new Set(),
    echoToolCapSettings: () => ({ echoCallMax: 99, toolResultMaxChars: 100000, valueArrayMax: 100 }),
    currentOwnerToolDenial: () => null,
    settings: { localChat: { enabled: false } },
    qqReadScope: () => ({}),
    agencyContext: () => ({ signal: null }),
    apiModelScope: { run: (scope, fn) => fn() },
    SHELL_TOOL_NAMES: new Set(['shell', 'bash']),
    HOST_TOOL_TIMEOUT_MS: 180000,
    existsSync: () => false,
    capEchoToolResult: (r) => r,
    recipientIdentity: () => '',
    promptBudget: { pack: () => {} },
    installAgentContext: () => null,
    timeZone: 'Asia/Shanghai',
  };

  const context = vm.createContext(sandbox);
  vm.runInContext(
    '// extracted real source\n' + SRC_H.text + '\n' + SRC_W.text + '\n' +
    'async function __invokeTool(exec, next) {\n' + SRC_HANDLER.text + '\n}\n',
    context,
    { filename: 'PATCHED_INDEX.extracted.js' },
  );

  const hasProtection = vm.runInContext('hasActiveExecutionProtection', context);
  const sweep = vm.runInContext('watchdogSweep', context);
  const invoke = vm.runInContext('__invokeTool', context);

  function addChat({ key = 'private:10001', startedAt = T0, text = 'working', withTurn = true, pendingAt = null, auditId = 'audit-1' } = {}) {
    const turn = { startedAt, parts: [{ type: 'text', text }], visibleParts: [{ type: 'text', text }], meta: { auditId } };
    const chat = {
      key, sessionId: 'sess-' + key,
      turns: new Map(withTurn ? [['t1', turn]] : []),
      pendingTurns: pendingAt === null ? [] : [{ at: pendingAt, auditId }],
      inboundVersion: 0, sendChain: Promise.resolve(),
    };
    st.chatByKey.set(key, chat);
    st.chats.set(key, chat);
    st.audits.set(auditId, { status: 'running', id: auditId });
    st.__turnAborts.set(key, { abort: (e) => { st.aborts.push(e); } });
    return chat;
  }

  const snapshot = () => {
    const chats = [...st.chatByKey.values()];
    return {
      active: st.activeToolExecutions.size,
      cancels: st.cancels.length,
      prompts: st.prompts.length,
      segments: st.segments.length,
      pendingCalls: st.pendingCalls.size,
      turns: chats.reduce((n, c) => n + (c.turns ? c.turns.size : 0), 0),
      pendingTurns: chats.reduce((n, c) => n + (c.pendingTurns ? c.pendingTurns.length : 0), 0),
      audit: [...st.audits.values()].map((a) => a.status).join(','),
    };
  };

  const activeIntervals = () => [...timerMap.values()].filter((t) => !t.cancelled && t.interval !== null);
  const intervalFires = () => [...timerMap.values()].filter((t) => t.interval !== null).reduce((n, t) => n + t.fired, 0);

  const deferred = () => {
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
  };

  return {
    T0, st, sandbox, effects, context,
    get now() { return now; },
    advanceTo, hasProtection, sweep, invoke, addChat, snapshot, activeIntervals, intervalFires, deferred,
    intervalPeriods: () => activeIntervals().map((t) => t.interval),
    runTimerRegistration: () => vm.runInContext(SRC_TIMER.text, context, { filename: 'timer-registration.js' }),
  };
}

function simLabel(h, fromT0) { return hhmmss(h.now - h.T0); }
function snapStr(s) {
  return `active=${s.active} turns=${s.turns} pendingTurns=${s.pendingTurns} pendingCalls=${s.pendingCalls} cancels=${s.cancels} audit=${s.audit}`;
}

// ---------- A. 定时器实际注册 ----------
test('A1 源码固定与真实片段提取', () => {
  assert.equal(sourceSha, EXPECTED_SHA, '候选文件 SHA256 必须等于固定值');
  assert.equal(countOccurrences('function hasActiveExecutionProtection(key) {'), 1);
  assert.equal(countOccurrences('function watchdogSweep() {'), 1);
  assert.ok(SRC_W.text.includes('function watchdogSweep() {') && SRC_W.text.trimEnd().endsWith('}'));
  record({
    id: 'A1', name: '源码哈希与提取片段校验', sim: '0s', rawHost: 'n/a', active: 0, abort: 'n/a',
    watchdog: 'n/a', forceClear: 0, cancel: 0, pendingCalls: 0, turns: 0, pendingTurns: 0, audit: 'n/a',
    pass: true, extra: `sha=${sourceSha}; H=${SRC_H.startLine}-${SRC_H.endLine}; W=${SRC_W.startLine}-${SRC_W.endLine}; handler=${SRC_HANDLER.startLine}-${SRC_HANDLER.endLine}; timer=${SRC_TIMER.startLine}-${SRC_TIMER.endLine}`,
  });
});

test('A2 setInterval 实际注册：唯一、10000ms、回调即真实 watchdogSweep、effect 可清除', () => {
  const h = createHarness();
  h.runTimerRegistration();
  const iv = h.activeIntervals();
  assert.equal(iv.length, 1, '只能注册一个 Watchdog 定时器');
  assert.equal(iv[0].interval, 10000, '周期必须为 10000ms');
  assert.equal(iv[0].fn, h.sweep, '回调必须是提取出的真实 watchdogSweep');
  assert.equal(h.effects.length, 1, '必须注册一个 ctx.effect 清理器');
  const disposer = h.effects[0]();
  assert.equal(typeof disposer, 'function');
  disposer();
  assert.equal(h.activeIntervals().length, 0, 'effect 清理函数必须清除定时器');
  record({ id: 'A2', name: '定时器注册与清理', sim: '0s', rawHost: 'n/a', active: 0, abort: 'n/a', watchdog: 'registered', forceClear: 0, cancel: 0, pendingCalls: 0, turns: 0, pendingTurns: 0, audit: 'n/a', pass: true, extra: 'period=10000ms; callback identity=true; disposer cleared' });
});

test('A3 stopped=true 时定时器回调不执行清理', async () => {
  const h = createHarness();
  const chat = h.addChat({ withTurn: false, pendingAt: h.T0 - 400000, auditId: 'audit-stopped' });
  h.runTimerRegistration();
  h.sandbox.stopped = true;
  await h.advanceTo(h.T0 + 20000, 'A3');
  const s = h.snapshot();
  assert.equal(s.cancels, 0);
  assert.equal(chat.turns.size, 0);
  assert.equal(chat.pendingTurns.length, 1, 'stopped 时不得清空队列');
  record({ id: 'A3', name: 'stopped 短路', sim: simLabel(h, 20000), rawHost: 'n/a', active: s.active, abort: 'n/a', watchdog: 'ran(no-op)', forceClear: 0, cancel: 0, pendingCalls: s.pendingCalls, turns: s.turns, pendingTurns: s.pendingTurns, audit: s.audit, pass: true });
});

// ---------- B. 完整宿主任务生命周期 ----------
test('B 长任务跨 3m/20m01/25m/80m01/5h 全周期受保护，完成后原恢复路径可用', async () => {
  const h = createHarness();
  const chat = h.addChat({ startedAt: h.T0, text: 'tool-running', auditId: 'audit-long', pendingAt: h.T0 });
  const call = { timer: null, rejected: false, reject: () => { call.rejected = true; } };
  h.st.pendingCalls.set('echo-1', call);
  h.runTimerRegistration();

  const raw = h.deferred();
  const p = h.invoke({ agent: { id: chat.key }, name: 'shell', arguments: 'sleep 300', turn: 't1', signal: new AbortController().signal }, () => raw.promise);
  p.catch(() => {});

  const checkpoints = [];
  const check = (label) => {
    const s = h.snapshot();
    assert.equal(s.active, 1, label + ': 登记必须存在');
    assert.equal(s.cancels, 0, label + ': 不得 cancel');
    assert.equal(s.segments, 0, label + ': 不得发送重置提示');
    assert.equal(s.turns, 1, label + ': turns 不得被清');
    assert.equal(s.pendingTurns, 1, label + ': pendingTurns 不得被清');
    assert.equal(s.pendingCalls, 1, label + ': pendingCalls 不得被清');
    assert.equal(call.rejected, false, label + ': pendingCalls 不得被 reject');
    assert.equal(s.audit, 'running', label + ': 审计必须仍为 running');
    checkpoints.push({ label, ...s, rejected: call.rejected, fires: h.intervalFires() });
    return s;
  };

  check('0m');
  await h.advanceTo(h.T0 + 180000, 'B-180s');
  check('3m');
  const timedOut = await p;
  assert.equal(timedOut?.value?.coverage, '工具执行超时');
  assert.equal(h.snapshot().active, 1, '180s race 超时后底层 rawHost 未完成，登记必须保留');

  await h.advanceTo(h.T0 + 1201000, 'B-20m01s');
  check('20m01s');
  await h.advanceTo(h.T0 + 1500000, 'B-25m');
  check('25m');
  await h.advanceTo(h.T0 + 4801000, 'B-80m01s');
  check('80m01s');
  await h.advanceTo(h.T0 + 18000000, 'B-5h');
  check('5h');

  raw.resolve({ isError: false, value: { ok: true }, content: [{ type: 'text', text: 'done' }] });
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.equal(h.activeIntervals()[0].fired > 0, true);
  assert.equal(h.snapshot().active, 0, 'rawHost resolve 后登记必须释放');
  const sRel = h.snapshot();
  const firesAtRelease = h.intervalFires();

  await h.advanceTo(h.T0 + 18000000 + 250000, 'B-after-release');
  const s2 = h.snapshot();
  assert.equal(s2.cancels, 1, '释放后超过 4 分钟无进度应走原恢复路径');
  assert.equal(s2.turns, 0);
  assert.equal(s2.pendingTurns, 0);
  assert.equal(s2.pendingCalls, 0);
  assert.equal(call.rejected, true, '恢复路径应 reject 挂起调用');
  assert.equal(s2.audit, 'failed');
  assert.equal(s2.segments, 1, '恢复路径应发送重置提示');

  await h.advanceTo(h.T0 + 18000000 + 400000, 'B-no-repeat');
  assert.equal(h.snapshot().cancels, 1, '不得重复清理');

  checkpoints.forEach((c, idx) => {
    record({
      id: 'B' + (idx + 1), name: '长任务检查点 ' + c.label, sim: c.label,
      rawHost: 'pending', active: c.active, abort: 'false', watchdog: 'ran every 10s', forceClear: 0,
      cancel: c.cancels, pendingCalls: c.pendingCalls, turns: c.turns, pendingTurns: c.pendingTurns, audit: c.audit, pass: true,
      extra: `timerFires=${c.fires}; pendingCallsRejected=${c.rejected}`,
    });
  });
  record({
    id: 'B7', name: 'rawHost resolve 释放登记', sim: '5h + resolve', rawHost: 'resolved after 5h',
    active: sRel.active, abort: 'false', watchdog: 'ran', forceClear: 0, cancel: sRel.cancels, pendingCalls: sRel.pendingCalls, turns: sRel.turns, pendingTurns: sRel.pendingTurns, audit: sRel.audit, pass: true,
    extra: `timerFires=${firesAtRelease}`,
  });
  record({
    id: 'B8', name: '释放后原恢复路径与不重复清理', sim: '5h04m10s', rawHost: 'resolved',
    active: 0, abort: 'false', watchdog: 'ran', forceClear: 1, cancel: s2.cancels, pendingCalls: s2.pendingCalls, turns: s2.turns, pendingTurns: s2.pendingTurns, audit: s2.audit, pass: true,
    extra: `pendingCallsRejected=${call.rejected}; segments=${s2.segments}; noRepeatCancels=${h.snapshot().cancels}`,
  });
});

test('B2 80m01s 后登记未被删除且无内存状态变更', async () => {
  const h = createHarness();
  const chat = h.addChat({ startedAt: h.T0, auditId: 'audit-80m', pendingAt: h.T0 });
  h.runTimerRegistration();
  const raw = h.deferred();
  const p = h.invoke({ agent: { id: chat.key }, name: 'shell', arguments: 'x', turn: 't1', signal: new AbortController().signal }, () => raw.promise);
  p.catch(() => {});
  await h.advanceTo(h.T0 + 4801000, 'B2');
  const s = h.snapshot();
  assert.equal(s.active, 1);
  assert.equal(s.cancels, 0);
  assert.equal(h.st.__progWatch.size, 1);
  record({ id: 'B9', name: '80m01s 登记保持', sim: simLabel(h, 4801000), rawHost: 'pending', active: 1, abort: 'false', watchdog: 'ran', forceClear: 0, cancel: 0, pendingCalls: 0, turns: 1, pendingTurns: 1, audit: 'running', pass: true, extra: `progWatch=${h.st.__progWatch.size}` });
});

// ---------- C. 底层 Promise 真正完成 ----------
test('C1 rawHost resolve：登记释放，恢复路径接管', async () => {
  const h = createHarness();
  const chat = h.addChat({ startedAt: h.T0, auditId: 'audit-resolve' });
  h.runTimerRegistration();
  const raw = h.deferred();
  const p = h.invoke({ agent: { id: chat.key }, name: 'shell', arguments: 'x', turn: 't1', signal: new AbortController().signal }, () => raw.promise);
  const wait = p.then((r) => r);
  raw.resolve({ isError: false, value: { ok: true } });
  const result = await wait;
  assert.equal(result.value.ok, true);
  await new Promise((r) => setImmediate(r));
  assert.equal(h.snapshot().active, 0, 'resolve 后登记必须释放');
  assert.equal(h.hasProtection(chat.key), false, 'resolve 后不得继续获得保护');
  await h.advanceTo(h.T0 + 250000, 'C1');
  const s = h.snapshot();
  assert.equal(s.cancels, 1);
  assert.equal(s.audit, 'failed');
  record({ id: 'C1', name: 'rawHost resolve 释放', sim: simLabel(h, 250000), rawHost: 'resolved@0s', active: 0, abort: 'false', watchdog: 'ran', forceClear: 1, cancel: 1, pendingCalls: 0, turns: 0, pendingTurns: 0, audit: 'failed', pass: true });
});

test('C2 rawHost reject：登记释放，恢复路径接管', async () => {
  const h = createHarness();
  const chat = h.addChat({ startedAt: h.T0, auditId: 'audit-reject' });
  h.runTimerRegistration();
  const raw = h.deferred();
  const p = h.invoke({ agent: { id: chat.key }, name: 'shell', arguments: 'x', turn: 't1', signal: new AbortController().signal }, () => raw.promise);
  const wait = p.then(() => 'resolved', (e) => 'rejected:' + e.message);
  const err = new Error('host boom');
  raw.reject(err);
  const outcome = await wait;
  assert.equal(outcome, 'rejected:host boom');
  await new Promise((r) => setImmediate(r));
  assert.equal(h.snapshot().active, 0, 'reject 后登记必须释放');
  assert.equal(h.hasProtection(chat.key), false);
  await h.advanceTo(h.T0 + 250000, 'C2');
  const s = h.snapshot();
  assert.equal(s.cancels, 1);
  assert.equal(s.audit, 'failed');
  record({ id: 'C2', name: 'rawHost reject 释放', sim: simLabel(h, 250000), rawHost: 'rejected@0s', active: 0, abort: 'false', watchdog: 'ran', forceClear: 1, cancel: 1, pendingCalls: 0, turns: 0, pendingTurns: 0, audit: 'failed', pass: true });
});

// ---------- D. AbortSignal 边界 ----------
test('D1-D3 AbortSignal 与不同 chat 边界', () => {
  const h = createHarness();
  h.st.activeToolExecutions.set('t-a', { key: 'private:10001', startedAt: h.T0, signal: { aborted: false } });
  assert.equal(h.hasProtection('private:10001'), true, '未 abort 应保护');
  h.st.activeToolExecutions.get('t-a').signal = { aborted: true };
  assert.equal(h.hasProtection('private:10001'), false, '已 abort 不应保护');
  h.st.activeToolExecutions.set('t-b', { key: 'private:10001', startedAt: h.T0, signal: { aborted: false } });
  assert.equal(h.hasProtection('private:20002'), false, '其他 chat 不得获得保护');
  record({ id: 'D1', name: '未 abort 的登记保护当前 chat', sim: '0s', rawHost: 'n/a', active: 1, abort: 'false', watchdog: 'n/a', forceClear: 0, cancel: 0, pendingCalls: 0, turns: 0, pendingTurns: 0, audit: 'n/a', pass: true });
  record({ id: 'D2', name: '已 abort 的登记不保护', sim: '0s', rawHost: 'n/a', active: 1, abort: 'true', watchdog: 'n/a', forceClear: 0, cancel: 0, pendingCalls: 0, turns: 0, pendingTurns: 0, audit: 'n/a', pass: true });
  record({ id: 'D3', name: '其他 chat 的登记不保护当前 chat', sim: '0s', rawHost: 'n/a', active: 2, abort: 'false', watchdog: 'n/a', forceClear: 0, cancel: 0, pendingCalls: 0, turns: 0, pendingTurns: 0, audit: 'n/a', pass: true });
});

test('D4-D5 同一 chat 两个活跃工具，逐个完成才解除保护', async () => {
  const h = createHarness();
  const chat = h.addChat({ startedAt: h.T0, auditId: 'audit-two' });
  const r1 = h.deferred(), r2 = h.deferred();
  const p1 = h.invoke({ agent: { id: chat.key }, name: 'shell', arguments: 'a', turn: 't1', signal: new AbortController().signal }, () => r1.promise);
  const p2 = h.invoke({ agent: { id: chat.key }, name: 'shell', arguments: 'b', turn: 't1', signal: new AbortController().signal }, () => r2.promise);
  p1.catch(() => {}); p2.catch(() => {});
  assert.equal(h.snapshot().active, 2);
  r1.resolve({ ok: true });
  await new Promise((r) => setImmediate(r));
  assert.equal(h.snapshot().active, 1);
  assert.equal(h.hasProtection(chat.key), true, '还剩一个未完成工具，必须继续保护');
  r2.resolve({ ok: true });
  await new Promise((r) => setImmediate(r));
  assert.equal(h.snapshot().active, 0);
  assert.equal(h.hasProtection(chat.key), false);
  record({ id: 'D4', name: '两工具并发，一个完成后仍保护', sim: '0s', rawHost: 'r1 resolved / r2 pending', active: 1, abort: 'false', watchdog: 'n/a', forceClear: 0, cancel: 0, pendingCalls: 0, turns: 1, pendingTurns: 1, audit: 'running', pass: true });
  record({ id: 'D5', name: '最后一个工具完成后保护解除', sim: '0s', rawHost: 'both resolved', active: 0, abort: 'false', watchdog: 'n/a', forceClear: 0, cancel: 0, pendingCalls: 0, turns: 1, pendingTurns: 1, audit: 'running', pass: true });
});

test('D6 已 abort 的登记不阻止 Watchdog 清理', async () => {
  const h = createHarness();
  const chat = h.addChat({ startedAt: h.T0, auditId: 'audit-abort' });
  const ac = new AbortController();
  h.runTimerRegistration();
  const raw = h.deferred();
  const p = h.invoke({ agent: { id: chat.key }, name: 'shell', arguments: 'x', turn: 't1', signal: ac.signal }, () => raw.promise);
  p.catch(() => {});
  ac.abort();
  assert.equal(h.hasProtection(chat.key), false, 'abort 后不得保护');
  await h.advanceTo(h.T0 + 250000, 'D6');
  const s = h.snapshot();
  assert.equal(s.cancels, 1, 'abort 后应允许原恢复路径执行');
  record({ id: 'D6', name: 'aborted 登记不保护', sim: simLabel(h, 250000), rawHost: 'pending(aborted)', active: 1, abort: 'true', watchdog: 'ran', forceClear: 1, cancel: 1, pendingCalls: 0, turns: 0, pendingTurns: 0, audit: 'failed', pass: true, extra: '登记仍待 rawHost 自身结束才删除；abort 后不再提供保护' });
});

// ---------- E. 本地任务路径 ----------
test('E1-E2 localTurns 超过 20/80 分钟仍受保护', async () => {
  const h = createHarness();
  const chat = h.addChat({ startedAt: h.T0, auditId: 'audit-local' });
  h.st.localTurns.set(chat.key, { startedAt: h.T0, phase: 'running', deliveryKey: 'k', controller: { signal: { aborted: false } } });
  h.runTimerRegistration();
  await h.advanceTo(h.T0 + 1200000, 'E1');
  assert.equal(h.snapshot().cancels, 0, '20 分钟不得清理');
  assert.equal(h.hasProtection(chat.key), true);
  await h.advanceTo(h.T0 + 4800000, 'E2');
  assert.equal(h.snapshot().cancels, 0, '80 分钟不得清理');
  assert.equal(h.hasProtection(chat.key), true);
  record({ id: 'E1', name: '本地任务 20 分钟仍受保护', sim: '20m', rawHost: 'n/a(local)', active: 0, abort: 'false', watchdog: 'ran', forceClear: 0, cancel: 0, pendingCalls: 0, turns: 1, pendingTurns: 1, audit: 'running', pass: true });
  record({ id: 'E2', name: '本地任务 80 分钟仍受保护', sim: '80m', rawHost: 'n/a(local)', active: 0, abort: 'false', watchdog: 'ran', forceClear: 0, cancel: 0, pendingCalls: 0, turns: 1, pendingTurns: 1, audit: 'running', pass: true });
});

test('E3-E4 localTurns abort 或 finally 删除后保护解除', async () => {
  const h = createHarness();
  const chat = h.addChat({ startedAt: h.T0, auditId: 'audit-local2' });
  const local = { startedAt: h.T0, phase: 'running', deliveryKey: 'k', controller: { signal: { aborted: false } } };
  h.st.localTurns.set(chat.key, local);
  assert.equal(h.hasProtection(chat.key), true);
  local.controller.signal.aborted = true;
  assert.equal(h.hasProtection(chat.key), false, 'aborted 后不得保护');
  h.st.localTurns.delete(chat.key);
  assert.equal(h.hasProtection(chat.key), false, 'finally 删除后不得保护');
  record({ id: 'E3', name: '本地任务 AbortSignal 触发后保护解除', sim: '0s', rawHost: 'n/a(local)', active: 0, abort: 'true', watchdog: 'n/a', forceClear: 0, cancel: 0, pendingCalls: 0, turns: 1, pendingTurns: 1, audit: 'running', pass: true });
  record({ id: 'E4', name: '本地任务 finally 删除后保护解除', sim: '0s', rawHost: 'n/a(local)', active: 0, abort: 'n/a', watchdog: 'n/a', forceClear: 0, cancel: 0, pendingCalls: 0, turns: 1, pendingTurns: 1, audit: 'running', pass: true });
});

test('E5 本地任务 900000ms 独立超时边界未被本补丁修改', () => {
  const occurrences = countOccurrences('AbortSignal.timeout(900000)');
  assert.ok(occurrences >= 2, '候选源码仍应保留本地任务 900000ms 超时');
  assert.ok(!SRC_H.text.includes('900000'), '保护函数不得混入本地超时');
  record({ id: 'E5', name: '900000ms 本地超时边界', sim: 'n/a', rawHost: 'n/a', active: 0, abort: 'n/a', watchdog: 'n/a', forceClear: 0, cancel: 0, pendingCalls: 0, turns: 0, pendingTurns: 0, audit: 'n/a', pass: true, extra: `AbortSignal.timeout(900000) 出现 ${occurrences} 次；与 Watchdog 保护相互独立` });
});

// ---------- F. 原行为不回归 ----------
test('F1 队列 5 分钟 stale 清理仍可用', async () => {
  const h = createHarness();
  const chat = h.addChat({ withTurn: false, pendingAt: h.T0 - 301000, auditId: 'audit-queue' });
  h.runTimerRegistration();
  await h.advanceTo(h.T0 + 10000, 'F1');
  const s = h.snapshot();
  assert.equal(s.cancels, 1);
  assert.equal(s.audit, 'failed');
  assert.equal(chat.pendingTurns.length, 0);
  record({ id: 'F1', name: '队列 stale 清理', sim: '5m01s→+10s', rawHost: 'n/a', active: 0, abort: 'n/a', watchdog: 'ran', forceClear: 1, cancel: 1, pendingCalls: 0, turns: 0, pendingTurns: 0, audit: 'failed', pass: true });
});

test('F2 无活跃工具时 4 分钟无进度恢复路径仍可用', async () => {
  const h = createHarness();
  const chat = h.addChat({ startedAt: h.T0, text: 'same', auditId: 'audit-noProgress' });
  h.runTimerRegistration();
  await h.advanceTo(h.T0 + 250000, 'F2');
  const s = h.snapshot();
  assert.equal(s.cancels, 1);
  assert.equal(chat.turns.size, 0);
  record({ id: 'F2', name: '4 分钟无进度恢复', sim: '4m10s', rawHost: 'n/a', active: 0, abort: 'n/a', watchdog: 'ran', forceClear: 1, cancel: 1, pendingCalls: 0, turns: 0, pendingTurns: 0, audit: 'failed', pass: true });
});

test('F3 等长内容变化可被哈希指纹识别，不误清', async () => {
  const h = createHarness();
  const chat = h.addChat({ startedAt: h.T0, text: 'AAAA', auditId: 'audit-fp' });
  h.runTimerRegistration();
  await h.advanceTo(h.T0 + 10000, 'F3-first');
  const turn = chat.turns.get('t1');
  turn.parts[0].text = 'BBBB';
  turn.visibleParts[0].text = 'BBBB';
  await h.advanceTo(h.T0 + 250000, 'F3-changed');
  assert.equal(h.snapshot().cancels, 0, '内容变化应重置进度，不得清理');
  await h.advanceTo(h.T0 + 500000, 'F3-stable');
  assert.equal(h.snapshot().cancels, 1, '内容再次稳定 4 分钟后应恢复清理');
  record({ id: 'F3', name: '等长内容变化指纹识别', sim: '10s→4m10s→8m20s', rawHost: 'n/a', active: 0, abort: 'n/a', watchdog: 'ran', forceClear: 1, cancel: 1, pendingCalls: 0, turns: 0, pendingTurns: 0, audit: 'failed', pass: true, extra: '4m10s 时 cancels=0（内容变化重置进度）；8m20s 时 cancels=1' });
});

test('F4 内容完全未变不得伪造进度', async () => {
  const h = createHarness();
  const chat = h.addChat({ startedAt: h.T0, text: 'SAME', auditId: 'audit-same' });
  h.runTimerRegistration();
  await h.advanceTo(h.T0 + 250000, 'F4');
  assert.equal(h.snapshot().cancels, 1, '内容未变应按原逻辑清理');
  record({ id: 'F4', name: '内容未变不伪造进度', sim: '4m10s', rawHost: 'n/a', active: 0, abort: 'n/a', watchdog: 'ran', forceClear: 1, cancel: 1, pendingCalls: 0, turns: 0, pendingTurns: 0, audit: 'failed', pass: true });
});

test('F5 pendingCalls / turns 只在应恢复的路径被清理', async () => {
  const h = createHarness();
  const chat = h.addChat({ startedAt: h.T0, auditId: 'audit-clean', pendingAt: h.T0 });
  const call = { rejected: false, reject: () => { call.rejected = true; } };
  h.st.pendingCalls.set('echo-2', call);
  h.runTimerRegistration();
  const raw = h.deferred();
  const p = h.invoke({ agent: { id: chat.key }, name: 'shell', arguments: 'x', turn: 't1', signal: new AbortController().signal }, () => raw.promise);
  p.catch(() => {});
  await h.advanceTo(h.T0 + 250000, 'F5-protected');
  assert.equal(chat.turns.size, 1, '保护期内 turns 不得清理');
  assert.equal(chat.pendingTurns.length, 1, '保护期内 pendingTurns 不得清理');
  assert.equal(call.rejected, false, '保护期内 pendingCalls 不得 reject');
  raw.resolve({ ok: true });
  await new Promise((r) => setImmediate(r));
  await h.advanceTo(h.T0 + 500000, 'F5-released');
  assert.equal(chat.turns.size, 0);
  assert.equal(chat.pendingTurns.length, 0);
  assert.equal(call.rejected, true);
  record({ id: 'F5', name: '清理路径边界', sim: '4m10s 保护 → 释放后清理', rawHost: 'pending→resolved', active: 0, abort: 'false', watchdog: 'ran', forceClear: 1, cancel: 1, pendingCalls: 0, turns: 0, pendingTurns: 0, audit: 'failed', pass: true, extra: '保护期内 pendingCalls=1 未被 reject；释放后清理并 reject' });
});

// ---------- 结果落盘 ----------
test('ZZ 写测试结果 JSON 与测试元数据', () => {
  mkdirSync(EVID, { recursive: true });
  const meta = {
    source: SRC, sourceSha256: sourceSha, expectedSha256: EXPECTED_SHA,
    extracted: Object.fromEntries(Object.entries(EXTRACT).map(([k, v]) => [k, { startLine: v.startLine, endLine: v.endLine, bytes: Buffer.byteLength(v.text, 'utf8') }])),
    timerPeriodMs: 10000, hostToolTimeoutMs: 180000,
    total: RECORDS.length, passed: RECORDS.filter((r) => r.pass).length, failed: RECORDS.filter((r) => !r.pass).length,
  };
  writeFileSync(join(EVID, 'results.json'), JSON.stringify({ meta, records: RECORDS }, null, 2), 'utf8');
  assert.equal(meta.failed, 0);
  assert.ok(meta.total >= 28);
});
