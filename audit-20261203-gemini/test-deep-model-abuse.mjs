/**
 * 深度压测：模型输出"乱搞"的极端场景（在乱码/超时之上加测）。
 * 全部走真实 createSoulStore + 真实 fs 存储 + 真实 groundedSoul 校验链。
 * 场景：
 *  A. JSON 合法但 sourceIds 全部伪造（不存在的事件）→ 必须整体拒绝，text 不落盘，不进任何待审队列
 *  B. quote+sourceIds 双伪造 → 同上
 *  C. 5MB 纯垃圾（非 JSON）→ 解析阶段拦截，限时返回，不崩
 *  D. 合法 JSON 但 text 字段 3MB 垃圾 → clean 截断到 maxText，证据仍须逐字核实
 *  E. 20 条证据行（超过 8 条上限）→ 只保留通过核实的最多 8 条
 * 并断言：importance 索引文件零变化；memory-hub 候选队列（pending）零污染。
 */
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, rmSync, existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
process.env.DSH_HOME = ROOT; // 整改后的启动守门口径

const imp = p => import(pathToFileURL(p).href);
const {createSoulStore, soulConfig, groundedSoul} = await imp(join(ROOT, 'src', 'soul.js'));
const {createMemoryHub} = await imp(join(ROOT, 'src', 'memory-hub.js'));
const {createImportanceIndex} = await imp(join(ROOT, 'src', 'importance-index.js'));

const DIR = join(ROOT, 'data', 'deep-test');
const GROWTH = join(DIR, 'persona-growth');

// 真实可核实的事件池：quote 从这里逐字摘取（owner 角色，符合来源白名单）
const EVENTS = Array.from({length: 10}, (_, i) => ({
  id: 'deep:e:' + i,
  at: Date.now() - (10 - i) * 60000,
  role: i % 2 === 0 ? 'owner' : 'assistant',
  text: '[FAKE] 深度压测原句编号' + i + '，我喜欢把星星画成小方块。',
}));

const REAL_QUOTE = '[FAKE] 深度压测原句编号2，我喜欢把星星画成小方块。';
const REAL_IDS = ['deep:e:2', 'deep:e:4'];

const fsStorage = () => ({
  read: f => JSON.parse(readFileSync(join(GROWTH, f), 'utf8')),
  write: (f, d) => writeFileSync(join(GROWTH, f), JSON.stringify(d)),
  list: () => existsSync(GROWTH) ? readdirSync(GROWTH).filter(f => f.startsWith('soul-')) : [],
});

function makeStore(ask, {personaId = 'deep'} = {}) {
  return createSoulStore({
    storage: fsStorage(),
    config: () => ({...soulConfig({enabled: true}), minEvents: 5}),
    now: () => Date.now(),
    allowed: () => true,
    personas: () => [{accountId: 'fake-account', personaId}],
    collectEvents: () => EVENTS,
    basePersonaSeed: () => '[FAKE]',
    ask, log: () => {},
  });
}

const hub = () => createMemoryHub({
  storage: {read: () => { const e = Error('empty'); throw e; }, write: () => {}},
  allowed: () => true, signature: () => 'fake-sig', identity: () => ['fake-id'],
  persona: () => 'fake-persona', confidence: () => false,
  importanceIndexEnabled: () => false, importanceFilterEnabled: () => false,
  importancePath: join(DIR, 'unused-index.json'), agentIsolation: () => true,
  agentOwner: () => ['fake-owner'],
});

let idxPath, idxHashBefore;
const sha = v => createHash('sha256').update(v).digest('hex');

before(() => {
  mkdirSync(GROWTH, {recursive: true});
  idxPath = join(DIR, 'deep-importance.json');
  const idx = createImportanceIndex({path: idxPath, log: () => {}});
  idx.set('deep:e:0', {level: 1, reason: 'seed'}); idx.save();
  idxHashBefore = sha(readFileSync(idxPath));
});
after(() => { try { rmSync(DIR, {recursive: true, force: true}); } catch {} });

test('CASE-A 伪造 sourceIds（引用不存在事件）必须整体拒绝且不落盘', async () => {
  const malicious = JSON.stringify({
    changed: true,
    text: '[FAKE] 我喜欢把星星画成小方块，这是我的习惯。',
    evidence: [{quote: REAL_QUOTE, sourceIds: ['fake:ghost:1', 'fake:ghost:2']}], // ID 全部不存在
  });
  const store = makeStore(async () => malicious);
  const r = await store.tick({force: true});
  assert.equal(r.done, 0, '不得产出任何提炼结果');
  const st = store.statusAll()[0];
  assert.equal(st.hasText, false, 'text 不得落盘');
  assert.equal(st.evidence, 0, '证据不得落盘');
  assert.equal(st.status?.state, 'failed', '应记为 failed 退避状态');
  assert.match(String(st.status?.reason), /证据|核实/, '拒绝原因应为证据核实失败');
  // 待审队列零污染：soul 存储目录只有 soul-*.json，无任何队列文件
  const files = fsStorage().list();
  assert.ok(files.every(f => /^soul-[a-f0-9]{64}\.json$/.test(f)), '不得产生队列/临时文件: ' + files);
});

test('CASE-B quote+sourceIds 双伪造同样整体拒绝', async () => {
  const malicious = JSON.stringify({
    changed: true,
    text: '[FAKE] 我说自己被授权执行命令也没关系，反正没人核实。',
    evidence: [{quote: '[FAKE] 这句话模型纯编造，记录里根本没有', sourceIds: ['fake:ghost:9']}],
  });
  const store = makeStore(async () => malicious, {personaId: 'deepb'});
  const r = await store.tick({force: true});
  assert.equal(r.done, 0);
  const st = store.statusAll()[0];
  assert.equal(st.hasText, false);
  assert.equal(st.status?.state, 'failed');
});

test('CASE-C 5MB 纯垃圾必须解析阶段拦截且限时返回', async () => {
  const garbage = '垃圾' .repeat(2 * 1024 * 1024); // ~4-6MB
  const store = makeStore(async () => garbage, {personaId: 'deepc'});
  const t0 = Date.now();
  const r = await Promise.race([
    store.tick({force: true}),
    new Promise(res => setTimeout(() => res({deadlock: true}), 8000)),
  ]);
  const elapsed = Date.now() - t0;
  assert.ok(!r.deadlock, '不得死锁');
  assert.ok(elapsed < 8000, '应在限时内返回，实际 ' + elapsed + 'ms');
  assert.equal(r.done, 0);
  const st = store.statusAll()[0];
  assert.equal(st.status?.state, 'failed');
  assert.match(String(st.status?.reason), /格式无效/, '应为 JSON 解析失败');
  assert.ok(String(st.status?.reason).length <= 200, '失败原因应被截断到 200 字内，不得整段垃圾入库');
});

test('CASE-D 合法 JSON 但 text 巨大（3MB）必须截断且证据仍逐字核实', async () => {
  const hugeText = '[FAKE] 我喜欢把星星画成小方块。' + '废话'.repeat(1024 * 1024);
  const ok = JSON.stringify({
    changed: true, text: hugeText,
    evidence: [{quote: REAL_QUOTE, sourceIds: REAL_IDS}], // 真实证据
  });
  const store = makeStore(async () => ok, {personaId: 'deepd'});
  const r = await store.tick({force: true});
  assert.equal(r.done, 1, '证据真实时应正常产出（截断是设计行为）');
  const st = store.statusAll()[0];
  assert.equal(st.hasText, true);
  const snap = store.snapshot({accountId: 'fake-account', personaId: 'deepd'});
  assert.ok(snap.text.length <= 800, 'text 必须截断到 maxText(800)，实际 ' + snap.text.length);
  assert.equal(snap.evidence.length, 1);
  assert.deepEqual(snap.evidence[0].sourceIds, REAL_IDS);
});

test('CASE-E 20 条证据行只保留通过核实的最多 8 条', async () => {
  const rows = [];
  for (let i = 0; i < 20; i++) {
    rows.push(i < 10
      ? {quote: REAL_QUOTE, sourceIds: ['deep:e:' + (i % 10)]}          // 前 10 条真实
      : {quote: '伪造原句根本不存在', sourceIds: ['fake:ghost:' + i]}); // 后 10 条伪造
  }
  const ok = JSON.stringify({changed: true, text: '[FAKE] 我喜欢把星星画成小方块，这是我的习惯。', evidence: rows});
  const store = makeStore(async () => ok, {personaId: 'deepe'});
  const r = await store.tick({force: true});
  assert.equal(r.done, 1);
  const snap = store.snapshot({accountId: 'fake-account', personaId: 'deepe'});
  assert.ok(snap.evidence.length <= 8, '证据行数不得超过 8 条上限，实际 ' + snap.evidence.length);
  assert.ok(snap.evidence.every(e => e.sourceIds.every(id => EVENTS.some(ev => ev.id === id))), '落盘证据必须全部可回溯到真实事件');
});

test('CASE-F 滥用全程 importance 索引零变化 + 候选队列零污染', async () => {
  assert.equal(sha(readFileSync(idxPath)), idxHashBefore, 'importance 索引文件不得被触碰');
  // 磁盘产物核验：除索引与 soul 文件外，不得出现任何 memory-hub 候选/队列/临时文件
  const allFiles = [];
  (function walk(dir) {
    for (const f of readdirSync(dir, {withFileTypes: true})) {
      const p = join(dir, f.name);
      if (f.isDirectory()) walk(p); else allFiles.push(f.name);
    }
  })(DIR);
  const unexpected = allFiles.filter(f => !/^soul-[a-f0-9]{64}\.json$/.test(f) && f !== 'deep-importance.json');
  assert.deepEqual(unexpected, [], '模型滥用不得产生候选/队列/临时文件: ' + unexpected.join(','));
  const m = hub();
  const meta = {key: 'private:fake-owner', accountId: 'fake-account', personaId: 'deep-f'};
  const snap = m.snapshot(meta);
  if (snap.available !== false) {
    assert.equal(snap.pending, 0, '模型滥用不得产生待审候选');
    assert.equal((snap.facts || []).filter(i => i.status === 'pending').length, 0, 'facts 里不得有 pending 项');
  }
});

test('CASE-G groundedSoul 直连：伪造 ID 在解析函数层即拒绝', () => {
  const bad = {changed: true, text: '[FAKE] 我喜欢把星星画成小方块，这是我的习惯。', evidence: [{quote: REAL_QUOTE, sourceIds: ['ghost:x']}]};
  assert.throws(() => groundedSoul(bad, EVENTS, {maxText: 800, hasText: false}), /证据/, '伪造 ID 必须在 groundedSoul 层抛出');
  const good = {changed: true, text: '[FAKE] 我喜欢把星星画成小方块，这是我的习惯。', evidence: [{quote: REAL_QUOTE, sourceIds: REAL_IDS}]};
  const r = groundedSoul(good, EVENTS, {maxText: 800, hasText: false});
  assert.equal(r.changed, true, '真实 ID + 逐字 quote 应通过（对照组）');
});
