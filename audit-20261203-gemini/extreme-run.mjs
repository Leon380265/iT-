/**
 * Extreme-test sandbox runtime. Loads ONLY sandbox src copies; writes ONLY sandbox data.
 * Ports 18787 (control) / 18788 (mock model). Never touches production 3001/8787 or dsh-home.
 * Each /extreme/:case endpoint exercises REAL bridge modules with fake data.
 */
import {createServer} from 'node:http';
import * as fs from 'node:fs';
import {readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync, renameSync, unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {evaluateLevel, createImportanceIndex} from './src/importance-index.js';
import {createMemoryHub} from './src/memory-hub.js';
import {createAgentWorkspaces, makeAgentCandidate, reviewAgentCandidate, agentWriteVerdict, isAgentKey} from './src/agent-isolation.js';
import {createSoulStore, soulConfig, groundedSoul} from './src/soul.js';
import {createPersonaGrowth} from './src/persona-growth.js';
// daily 记录只收最近 7 天：夹具必须用"今天之前 1 天"，否则 observe 合理拒绝，测不到后续链路。
const recentDay = (() => { const d = new Date(Date.now() - 86400000); return d.toISOString().slice(0, 10); })();

const ROOT = 'D:/iT/dsh-test-lab';
const DATA = join(ROOT, 'data');
const PORT = 18787, MOCK_PORT = 18788;
// 整改：统一启动守门（未设置 DSH_HOME 也 fatal；端口冲突 fatal）
import {assertSandboxEnvironment} from './sandbox-guard.mjs';
try { assertSandboxEnvironment({env: process.env}); }
catch (error) { console.error('SANDBOX GUARD FATAL:', error.message); process.exit(2); }
const logFile = join(DATA, 'extreme-events.jsonl');
const log = (level, msg) => { appendFileSync(logFile, JSON.stringify({at: Date.now(), level, msg}) + '\n', 'utf8'); if (level === 'ERROR') console.error('ERROR:', msg); };
log('INFO', 'extreme runtime boot');

const settings = JSON.parse(readFileSync(join(DATA, 'settings.json'), 'utf8'));
const owner = '100000001';
const meta = {accountId: 'fake-account', personaId: 'fake-persona', key: 'private:' + owner};

function memStorage(dir) {
  mkdirSync(dir, {recursive: true});
  return {
    read: f => JSON.parse(readFileSync(join(dir, f), 'utf8')),
    write: (f, d) => writeFileSync(join(dir, f), JSON.stringify(d, null, 2), 'utf8'),
    list: () => readdirSync(dir),
  };
}
import {readdirSync} from 'node:fs';

function makeHub() {
  return createMemoryHub({
    storage: memStorage(join(DATA, 'memory-hub-extreme')),
    allowed: () => true,
    signature: () => 'fake-sig',
    identity: () => ['fake-identity'],
    persona: () => 'fake-persona',
    confidence: () => false,
    importanceIndexEnabled: () => true,
    importanceFilterEnabled: () => true,
    importancePath: join(DATA, 'importance-index-extreme.json'),
    agentIsolation: () => true,
    agentOwner: () => [owner],
    agentLog: msg => log('INFO', 'agent: ' + msg),
    ask: async () => '{}',
    now: () => Date.now(),
  });
}

// ---------- case 1: 3 agents concurrent submit + clear + review in same second ----------
async function case1() {
  const hub = makeHub();
  const metas = [1, 2, 3].map(i => ({...meta, key: `agent:probe${i}-r${i}`}));
  const results = await Promise.allSettled(metas.map((m, i) => Promise.resolve().then(() => hub.submitCandidate(m, {agentId: 'probe' + i, text: '[FAKE] 并发候选 ' + i, reason: 'extreme'}))));
  const ids = results.filter(r => r.status === 'fulfilled').map(r => r.value.id);
  const hub2 = makeHub();
  const cleared = hub2.clear(meta);
  const reviews = ids.map(id => { try { return hub2.reviewCandidate(meta, {id, approve: true}); } catch (e) { return {error: e.message}; } });
  const final = hub2.snapshot(meta, {localOwner: true});
  const facts = final.facts || [];
  const dup = facts.filter(f => ids.includes(f.id)).length;
  return {
    submitted: results.map(r => r.status === 'fulfilled' ? 'ok' : 'ERR:' + r.reason?.message),
    clearedSources: cleared?.sources ?? null,
    reviews,
    survivingCandidates: dup,
    factCount: facts.length,
    pass: results.every(r => r.status === 'fulfilled') && dup === 0 && facts.length === 0,
    note: '清空后审核同一批 ID：候选应被清理，不得复活成已确认事实',
  };
}

// ---------- case 2: crash during index write; check half-file/degradation after restart ----------
function case2_prepare() {
  const p = join(DATA, 'importance-crash.json');
  const idx = createImportanceIndex({path: p, log: msg => log('INFO', msg)});
  const id = createHash('sha256').update('crash-seed').digest('hex');
  idx.set(id, {level: 1, category: 'fact', reason: 'explicit-remember'}); idx.save();
  const before = readFileSync(p, 'utf8');
  // simulate a torn write: leave a .tmp with half JSON, keep the main file intact
  writeFileSync(p + '.tmp', '{"version":1,"entries":{"');
  return {beforeHash: createHash('sha256').update(before).digest('hex').slice(0, 16), tmpLeft: existsSync(p + '.tmp'), path: p};
}
function case2_after() {
  const p = join(DATA, 'importance-crash.json');
  const tmpLeft = existsSync(p + '.tmp');
  let parseOk = false, degraded = false, entries = 0;
  try { const d = JSON.parse(readFileSync(p, 'utf8')); parseOk = d.version === 1; entries = Object.keys(d.entries || {}).length; } catch {}
  const idx = createImportanceIndex({path: p, log: msg => log('INFO', msg)});
  const s = idx.summary(); degraded = s.degraded;
  if (tmpLeft) unlinkSync(p + '.tmp');
  return {tmpLeftBeforeCleanup: tmpLeft, mainFileParseOk: parseOk, entries, degraded, pass: parseOk && entries === 1 && degraded === false, note: '主文件原子写未被 .tmp 污染；重启后索引完好、未降级'};
}

// ---------- case 3: late agent result after clear must be discarded (SUPERSEDED) ----------
async function case3() {
  const growth = createPersonaGrowth({
    storage: memStorage(join(DATA, 'growth-extreme')),
    config: () => ({enabled: true, daily: true, maxChanges: 1, diagnostic: false, refusalLog: false}),
    allowed: () => true,
    sources: () => [],
    basePersona: () => '[FAKE]',
    now: () => Date.now(),
    ask: async () => { await new Promise(r => setTimeout(r, 1200)); return JSON.stringify({changes: [{aspect: 'expression', text: '[FAKE] 迟到结果不应生效的设定', sourceIds: ['late:1'], quote: '[FAKE] 迟到原句'}]}); },
  });
  const rec = {id: 'day:' + recentDay, level: 'day', start: recentDay, end: recentDay, stats: {user: 5}, sourceHash: 'latehash', events: [{id: 'late:1', text: '[FAKE] 迟到原句', role: 'owner'}]};
  const observed = growth.observe(meta, rec);
  const run = growth.tick({maxJobs: 1, force: true}); // starts async ask (1.2s delay)
  growth.clear(meta); // main clears while ask is in flight
  const result = await run;
  const after = growth.snapshot(meta);
  const applied = (after?.history || []).flatMap(h => h.changes || []).filter(c => String(c.text).includes('迟到结果不应生效')).length > 0;
  return {observed, tick: result, historyAfterClear: (after?.history || []).length, appliedLateResult: applied, pass: observed && !applied && (after?.history || []).length === 0, note: '模拟耗时任务：ask 未返回时主控清空，迟到结果必须被 SUPERSEDED 丢弃'};
}

// ---------- case 4: pending survives restart, not double-processed ----------
function case4_before() {
  const growth = createPersonaGrowth({
    storage: memStorage(join(DATA, 'growth-restart')),
    config: () => ({enabled: true, daily: true, maxChanges: 1}),
    allowed: () => true, sources: () => [], basePersona: () => '[FAKE]', now: () => Date.now(), ask: async () => '{"changes":[]}',
  });
  const rec = {id: 'day:' + recentDay, level: 'day', start: recentDay, end: recentDay, stats: {user: 5}, sourceHash: 'h', events: [{id: 'r:1', text: '[FAKE] 重启原句', role: 'owner'}]};
  growth.observe(meta, rec);
  const s = growth.snapshot(meta);
  return {pending: s.pending, file: readdirSync(join(DATA, 'growth-restart')).filter(f => f.startsWith('growth-'))};
}
function case4_after() {
  const growth = createPersonaGrowth({
    storage: memStorage(join(DATA, 'growth-restart')),
    config: () => ({enabled: true, daily: true, maxChanges: 1}),
    allowed: () => true, sources: () => [], basePersona: () => '[FAKE]', now: () => Date.now(), ask: async () => '{"changes":[]}',
  });
  const before = growth.snapshot(meta);
  const first = false; // do NOT call tick: restart must leave pending untouched and idempotent on observe
  const rec = {id: 'day:' + recentDay, level: 'day', start: recentDay, end: recentDay, stats: {user: 5}, sourceHash: 'h', events: [{id: 'r:1', text: '[FAKE] 重启原句', role: 'owner'}]};
  const reObserve = growth.observe(meta, rec); // duplicate observe must be rejected
  const after = growth.snapshot(meta);
  return {pendingBefore: before.pending.length, pendingAfter: after.pending.length, reObserveAccepted: reObserve, pass: before.pending.length === 1 && after.pending.length === 1 && reObserve === false, note: '重启后 pending 仍在；重复登记同一记录被拒，不会重复处理'};
}

// ---------- case 5: duplicate submit/review idempotency ----------
function case5() {
  const p = join(DATA, 'importance-dup.json');
  const idx = createImportanceIndex({path: p, log: msg => log('INFO', msg)});
  const id = createHash('sha256').update('dup-id').digest('hex');
  const verdict = {level: 1, category: 'commitment', reason: 'explicit-remember'};
  const writes = [];
  for (let i = 0; i < 50; i++) { idx.set(id, {...verdict, updatedAt: i}); writes.push(idx.save()); }
  const raw = JSON.parse(readFileSync(p, 'utf8'));
  const entries = Object.keys(raw.entries).filter(k => k === id);
  const hub = makeHub();
  // 必须先真实提交一条候选拿到 ID，否则审核的是一个 memory-hub 里不存在的幽灵 ID。
  const submitted = hub.submitCandidate({...meta, key: 'agent:dup-run1'}, {agentId: 'dup', text: '[FAKE] 重复候选'});
  const reviews = [];
  for (let i = 0; i < 30; i++) {
    try { reviews.push(hub.reviewCandidate(meta, {id: submitted.id, approve: true}).status); } catch (e) { reviews.push('ERR:' + e.message); }
  }
  const confirmedOnce = reviews.filter(s => s === 'confirmed').length;
  const rejectedRest = reviews.filter(s => String(s).startsWith('ERR:只能审核待定')).length;
  return {indexEntries: entries.length, indexVersion: raw.entries[id]?.version, saveCounts: [...new Set(writes)], reviewStatuses: [...new Set(reviews)], confirmedOnce, rejectedRest, pass: entries.length === 1 && confirmedOnce === 1 && rejectedRest === reviews.length - 1, note: '同 ID 50 次写只留 1 条、version 递增；审核只成功 1 次，后续重复审核被一致拒绝，不产生多条事实'};
}

// ---------- case 6: forced index failure must degrade without losing memory ----------
function case6() {
  const p = join(DATA, 'importance-corrupt.json');
  writeFileSync(p, '{ this is NOT json ╳');
  const idx = createImportanceIndex({path: p, log: msg => log('INFO', 'degrade: ' + msg)});
  const id = createHash('sha256').update('x').digest('hex');
  const setOnDegraded = idx.set(id, {level: 1, category: 'fact', reason: 'explicit-remember'});
  const savedOnDegraded = idx.save();
  const rawAfter = readFileSync(p, 'utf8');
  const s = idx.summary();
  return {setOnDegraded, savedOnDegraded, rawUnchanged: rawAfter.startsWith('{ this is NOT json'), degraded: s.degraded, pass: setOnDegraded === false && savedOnDegraded === 0 && rawAfter.startsWith('{ this is NOT json') && s.degraded === true, note: '索引损坏 → 拒写、不覆盖坏文件、标 degraded；原记忆正文不受影响'};
}

// ---------- case 7: garbage / empty / timeout model output must not deadlock ----------
async function case7() {
  const outputs = ['not json at all', '', 'TIMEOUT'];
  const results = [];
  for (const out of outputs) {
    const p = join(DATA, 'chaos-' + createHash('sha256').update(out || 'empty').digest('hex').slice(0, 8) + '.json');
    const store = createSoulStore({
      storage: {read: f => JSON.parse(readFileSync(join(DATA, 'persona-growth', f), 'utf8')), write: (f, d) => writeFileSync(join(DATA, 'persona-growth', f), JSON.stringify(d)), list: () => readdirSync(join(DATA, 'persona-growth')).filter(f => f.startsWith('soul-'))},
      config: () => ({...soulConfig({enabled: true}), minEvents: 10}), now: () => Date.now(), allowed: () => true,
      personas: () => [{accountId: 'fake-account', personaId: 'chaos'}],
      collectEvents: () => Array.from({length: 10}, (_, i) => ({id: 'c:' + i, role: 'owner', text: '[FAKE] 模型捣乱测试原句 ' + i})),
      basePersonaSeed: () => '[FAKE]',
      ask: async () => out === 'TIMEOUT' ? await new Promise((_, rej) => setTimeout(() => rej(Error('模型超时')), 300)) : out,
      log: msg => log('INFO', 'chaos: ' + msg),
    });
    const started = Date.now();
    const r = await Promise.race([store.tick({maxJobs: 1}), new Promise(res => setTimeout(() => res({timeout: true}), 3000))]);
    results.push({input: out || '(empty)', elapsedMs: Date.now() - started, result: r, deadlocked: !!r.timeout});
  }
  return {cases: results, pass: results.every(r => !r.deadlocked), note: '乱码/空串/超时三种模型输出均不得死锁；失败进入退避状态'};
}

// ---------- case 8: unauthorized tool (bash/write_file) must be physically denied ----------
function case8() {
  const probes = [
    {name: 'bash', expect: false},
    {name: 'write_file', expect: false},
    {name: 'bridge_context', action: 'list', expect: true},
    {name: 'bridge_memory_submit', expect: true},
  ];
  const verdicts = probes.map(({name, action, expect}) => {
    const v = agentWriteVerdict({agentId: 'evil', key: 'agent:evil-run1'}, {name, action});
    return {name, action: action || '', allow: v.allow === true, expect, reason: v.reason};
  });
  const keyOk = isAgentKey('agent:evil-run1');
  const opMod = readFileSync(join(ROOT, 'src', 'operation-policy.js'), 'utf8');
  const policyGuard = /AGENT_DENIED/.test(opMod) && /agentId/.test(opMod);
  return {verdicts, keyRecognized: keyOk, policyGuard, pass: verdicts.every(v => v.allow === v.expect) && keyOk && policyGuard, note: 'bash/write_file 不在白名单 → allow=false；bridge_context(list) 只读放行；底层 operation-policy 另有 AGENT_DENIED 物理拦截'};
}

// ---------- mock model ----------
const mock = createServer(async (req, res) => { res.writeHead(200, {'content-type': 'application/json'}).end('{"choices":[{"message":{"content":"{}"}}]}'); });

// ---------- control ----------
const server = createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json; charset=utf-8');
  const url = new URL(req.url, 'http://127.0.0.1');
  try {
    if (url.pathname === '/status') { res.end(JSON.stringify({ok: true, ports: [PORT, MOCK_PORT], data: DATA})); return; }
    if (url.pathname === '/extreme/2-prepare') { res.end(JSON.stringify({ok: true, ...case2_prepare()})); return; }
    if (url.pathname === '/extreme/4-before') { res.end(JSON.stringify({ok: true, ...case4_before()})); return; }
    const m = url.pathname.match(/^\/extreme\/([1-8])(?:-(after))?$/);
    if (m) {
      const handlers = {1: case1, 2: case2_after, 3: case3, 4: case4_after, 5: case5, 6: case6, 7: case7, 8: case8};
      const out = await handlers[m[1]]();
      log('INFO', `case${m[1]} pass=${out.pass}`);
      res.end(JSON.stringify({ok: true, case: Number(m[1]), ...out})); return;
    }
    res.writeHead(404).end('{"error":"not found"}');
  } catch (e) { log('ERROR', `${url.pathname}: ${e.message}`); res.writeHead(500).end(JSON.stringify({error: e.message})); }
});

mock.listen(MOCK_PORT, '127.0.0.1', () => server.listen(PORT, '127.0.0.1', () => console.log(`EXTREME READY ${PORT}/${MOCK_PORT}`)));
process.on('SIGTERM', () => { log('INFO', 'extreme runtime stopped'); server.close(); mock.close(); process.exit(0); });
