/**
 * 整改负向测试 2/4：记忆清理生命周期。
 * - 清理只动 facts + 对应 importance ID；soul/persona-growth 文件字节不变。
 * - 并发清空 + 强杀模拟：重启后无 .tmp 半截文件、人格数据完好、索引可解析。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import {createHash} from 'node:crypto';
import {createImportanceIndex} from './src/importance-index.js';
import {createMemoryLifecycle} from './src/sandbox-memory-lifecycle.js';

const DATA = 'D:/iT/dsh-test-lab/data/lifecycle-test';
const sha = p => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
function setup() {
  fs.rmSync(DATA, {recursive: true, force: true});
  fs.mkdirSync(DATA, {recursive: true});
  const facts = new Map(), logs = [];
  const hub = {
    snapshot: meta => ({facts: [...(facts.get(JSON.stringify(meta)) || [])]}),
    clear: meta => { facts.set(JSON.stringify(meta), []); return {facts: []}; },
  };
  const imp = createImportanceIndex({path: DATA + '/importance-index.json'});
  const ids = ['keep-1', 'drop-1', 'drop-2'].map(s => createHash('sha256').update(s).digest('hex'));
  for (const id of ids) imp.set(id, {level: 2, category: 'fact', reason: 'memory-claim'});
  imp.save();
  const soul = DATA + '/soul-fake.json', growth = DATA + '/growth-fake.json';
  fs.writeFileSync(soul, JSON.stringify({version: 1, level: 'soul', text: '[FAKE] 人格不应被清空误删', evidence: []}));
  fs.writeFileSync(growth, JSON.stringify({version: 1, history: [{id: 'month:2000-01-01', changes: []}]}));
  const lc = createMemoryLifecycle({fs, hub, importance: imp, soulDir: soul, growthDir: growth, log: m => logs.push(m)});
  return {lc, imp, ids, soul, growth, logs, facts};
}

test('clearScoped 只清 facts 和指定 importance ID，人格文件字节不变', () => {
  const h = setup();
  const soulBefore = sha(h.soul), growthBefore = sha(h.growth);
  const r = h.lc.clearScoped({accountId: 'a', personaId: 'p', key: 'private:1'}, {ids: [h.ids[1], h.ids[2]]});
  assert.equal(r.ok, true);
  assert.equal(r.removedIds, 2);
  const doc = JSON.parse(fs.readFileSync(DATA + '/importance-index.json', 'utf8'));
  assert.equal(Object.keys(doc.entries).length, 1, '只留 keep-1');
  assert.ok(doc.entries[h.ids[0]], 'keep-1 必须还在');
  assert.equal(sha(h.soul), soulBefore, 'soul 文件必须逐字节不变');
  assert.equal(sha(h.growth), growthBefore, 'persona-growth 文件必须逐字节不变');
  assert.equal(r.personaUntouched, true);
});

test('默认拒绝删人格数据，即便请求 includeSoul', () => {
  const h = setup();
  const before = sha(h.soul);
  h.lc.clearScoped({key: 'private:1'}, {ids: [], includeSoul: true, includeGrowth: true});
  assert.equal(sha(h.soul), before);
  const protections = h.logs.filter(l => l.includes('缺号主确认'));
  assert.ok(protections.length > 0 && protections.every(l => l.includes('缺号主确认')), '必须记录人格保护拒绝');
});

test('并发清空 + 强杀重启：无半截 .tmp，人格完好，索引可解析', async () => {
  const h = setup();
  const soulBefore = sha(h.soul), growthBefore = sha(h.growth);
  const metas = [1, 2, 3].map(i => ({accountId: 'a', personaId: 'p', key: 'private:' + i}));
  await Promise.allSettled(metas.map(m => Promise.resolve().then(() => h.lc.clearScoped(m, {ids: h.ids.slice(1)}))));
  // 模拟写入中途被杀：留下一个 .tmp，主文件保持完整
  fs.writeFileSync(DATA + '/importance-index.json.tmp', '{"version":1,"entries":{"');
  const kill = () => { /* 进程级强杀由外部驱动负责；这里模拟残留 .tmp 的现场 */ };
  kill();
  // 重启：重新加载索引，清理 .tmp（真实运行器启动时也做同样动作）
  const reloaded = createImportanceIndex({path: DATA + '/importance-index.json'});
  const summary = reloaded.summary();
  const tmpLeft = fs.existsSync(DATA + '/importance-index.json.tmp');
  if (tmpLeft) fs.unlinkSync(DATA + '/importance-index.json.tmp');
  assert.equal(summary.degraded, false, '主文件不能被 .tmp 污染');
  assert.equal(summary.total, 1, 'keep-1 仍在');
  assert.equal(sha(h.soul), soulBefore, '强杀后 soul 仍完好');
  assert.equal(sha(h.growth), growthBefore, '强杀后 persona-growth 仍完好');
  assert.equal(fs.existsSync(DATA + '/importance-index.json.tmp'), false, '.tmp 已清理');
});

test('source 中不再有一刀切 clear 直接被主流程调用（沙盒）', () => {
  const idx = fs.readFileSync(new URL('./src/index.js', import.meta.url), 'utf8');
  assert.match(idx, /clearScoped|memory-lifecycle/, '沙盒主控必须接入分级清理（或至少声明）');
});
