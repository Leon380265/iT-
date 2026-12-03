/**
 * Gemini 补证：旧 soul 已存在时，新提炼是否能强行覆盖。
 * 只跑沙盒临时目录，不碰生产 D:\iT\dsh-im-bridge。
 *
 * 覆盖四条真实路径：
 * 1) 新结果证据核实失败 → 旧 text 必须保留，只落 failed 状态；
 * 2) 旧文件身份与当前 persona 不一致 → fail-closed 抛错，旧文件字节不变；
 * 3) 提炼期间旧状态被更新 → epoch 不一致，迟到结果按 SUPERSEDED 丢弃；
 * 4) 同一人格、epoch 未变、证据核实通过 → 允许正常更新（这是设计行为，不是“强覆盖”）。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import {createHash} from 'node:crypto';
import {createSoulStore} from './src/soul.js';

const DATA = 'D:/iT/dsh-test-lab/data/soul-overwrite-test';
const meta = {accountId: 'acct', personaId: 'p1', personaName: 'P1'};
const otherMeta = {accountId: 'acct', personaId: 'p2', personaName: 'P2'};
const fileOf = m => 'soul-' + createHash('sha256').update(JSON.stringify([m.accountId || '', m.personaId])).digest('hex') + '.json';
const pathOf = m => DATA + '/' + fileOf(m);
const sha = p => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const oldText = '旧的自述：我一直记得主人说过，长期陪伴比一时热闹更重要。';
const eventText = '主人原话：我希望你记住，长期陪伴比一时热闹更重要，不要为了讨好而编造。';
const events = [{id: 'evt-1', at: Date.now() - 1000, speaker: 'owner', text: eventText, role: 'owner'}];

function setup() {
  fs.rmSync(DATA, {recursive: true, force: true});
  fs.mkdirSync(DATA, {recursive: true});
  const storage = {
    read: f => JSON.parse(fs.readFileSync(DATA + '/' + f, 'utf8')),
    write: (f, d) => fs.writeFileSync(DATA + '/' + f, JSON.stringify(d, null, 2)),
    list: () => fs.readdirSync(DATA),
  };
  fs.writeFileSync(pathOf(meta), JSON.stringify({
    version: 1, level: 'soul', meta: {accountId: meta.accountId, personaId: meta.personaId},
    text: oldText, evidence: [{quote: '长期陪伴比一时热闹更重要', sourceIds: ['evt-1']}],
    updatedAt: 1, lastAt: 1, lastFullAt: 1, status: null,
  }, null, 2));
  return storage;
}
function makeStore(storage, ask) {
  return createSoulStore({
    storage,
    now: () => Date.now(),
    config: () => ({enabled: true, fullDays: 30, minEvents: 40, maxEvents: 80, maxText: 800, maxAttempts: 3}),
    allowed: () => true,
    personas: () => [meta],
    collectEvents: () => events,
    basePersonaSeed: () => '基础人格',
    ask,
    log: () => {},
  });
}
const validJson = JSON.stringify({
  changed: true,
  text: '新的自述：我会记住主人真正说过的话，把长期陪伴放在第一位，不靠编造来讨好。',
  evidence: [{quote: eventText, sourceIds: ['evt-1']}],
});

test('CASE-1 新结果证据核实失败：旧 text 保留，不被覆盖', async () => {
  const storage = setup();
  const before = sha(pathOf(meta));
  const store = makeStore(storage, async () => JSON.stringify({
    changed: true,
    text: '伪造的自述：我保证永远不离开，主人每句话我都记得。',
    evidence: [{quote: '主人从来没说过的原句', sourceIds: ['evt-does-not-exist']}],
  }));
  await store.tick({force: true});
  const after = JSON.parse(fs.readFileSync(pathOf(meta), 'utf8'));
  assert.equal(after.text, oldText, '证据失败时旧 text 必须原样保留');
  assert.equal(after.status?.state, 'failed', '必须落 failed 状态');
  assert.notEqual(sha(pathOf(meta)), before, '状态更新可以写，但正文不变');
});

test('CASE-2 旧文件身份不匹配：fail-closed 抛错，旧文件字节不变', async () => {
  const storage = setup();
  // 在 p1 的文件名位置放一份 p2 的内容，模拟文件被错拷/错命名。
  fs.writeFileSync(pathOf(meta), JSON.stringify({
    version: 1, level: 'soul', meta: {accountId: 'acct', personaId: 'p2'},
    text: '这是另一个人格的自述，不能被 p1 覆盖。', evidence: [],
  }, null, 2));
  const before = sha(pathOf(meta));
  const store = makeStore(storage, async () => validJson);
  await assert.rejects(() => store.tick({force: true}), /身份不匹配/);
  assert.equal(sha(pathOf(meta)), before, '身份不匹配时旧文件必须逐字节不变');
});

test('CASE-3 提炼期间状态被更新：迟到结果按 SUPERSEDED 丢弃', async () => {
  const storage = setup();
  let release;
  let started;
  const askStarted = new Promise(resolve => { started = resolve; });
  const store = makeStore(storage, () => {
    started();
    return new Promise(resolve => { release = resolve; });
  });
  const tickPromise = store.tick({force: true});
  await askStarted;
  // 模拟主控在模型返回前做了新决策/重置，epoch 已变化。
  store.reset(meta);
  release(validJson);
  await tickPromise;
  const after = JSON.parse(fs.readFileSync(pathOf(meta), 'utf8'));
  assert.equal(after.text, '', '迟到结果不得覆盖 reset 后的状态');
  assert.equal(after.status, null, '迟到结果不得写 completed');
});

test('CASE-4 同一人格、epoch 未变、证据通过：允许正常更新', async () => {
  const storage = setup();
  const store = makeStore(storage, async () => validJson);
  await store.tick({force: true});
  const after = JSON.parse(fs.readFileSync(pathOf(meta), 'utf8'));
  assert.equal(after.text, '新的自述：我会记住主人真正说过的话，把长期陪伴放在第一位，不靠编造来讨好。');
  assert.equal(after.status?.state, 'completed');
  assert.equal(after.status?.changed, true);
});
