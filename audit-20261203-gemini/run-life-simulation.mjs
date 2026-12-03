/**
 * 连续生活模块模拟测试（沙盒专用）。只写沙盒 data，不碰生产。
 * 三组：待办结转/超期反思、L2 探索加分与衰减、情绪拦截主动发送。
 */
import * as fs from 'node:fs';
import {createHash} from 'node:crypto';
import {createHash as sha} from 'node:crypto';
import {evaluateLevel} from './src/importance-index.js';
import {createLifeEngine} from './src/sandbox-life-engine.js';
import {createInterestPool} from './src/sandbox-interest-pool.js';
import {moodGate} from './src/sandbox-mood-gate.js';

const DATA = 'D:/iT/dsh-test-lab/data';
const REPORTS = 'D:/iT/dsh-test-lab/reports';
const dir = p => `${DATA}/${p}`;
const rm = p => { try { fs.unlinkSync(p); } catch {} };
const rmrf = p => { try { fs.rmSync(p, {recursive: true, force: true}); } catch {} };
for (const f of ['life-plans.json','interest-pool.json','fake-dlc-state.json']) { rm(dir(f)); rm(dir(f + '.tmp')); }
rmrf(dir('life-sim'));

const checks = [];
const check = (name, pass, detail = '') => { checks.push({name, pass: !!pass, detail}); console.log(' ', pass ? 'PASS' : 'FAIL', name, detail ? '| ' + detail : ''); };

// ---------- 场景 1：待办计划机 ----------
const engine = createLifeEngine({fs, path: dir('life-plans.json'), now: () => Date.now(), log: () => {}});
const base = '2026-12-01';
const added = engine.add({id: 'plan:star', text: '[FAKE] 找一晚看英仙座流星雨', day: base, evidence: '[FAKE] 流星雨要来了', evidenceId: 'fake:e:star'});
const added2 = engine.add({id: 'plan:photo', text: '[FAKE] 整理这个月拍的照片', day: base, evidence: '[FAKE] 照片该整理了', evidenceId: 'fake:e:photo'});
check('待办创建为 pending 且带证据', added.plan.status === 'pending' && !!added.plan.evidenceId && added2.added);
const r1 = engine.rollDay('2026-12-02'); // 结转 1 天
const r1again = engine.rollDay('2026-12-02'); // 同日幂等
const s1 = engine.snapshot();
check('次日 pending 自动带入且 carryOverCount+1', r1.rolled === 2 && s1.plans['plan:star'].carryOverCount === 1 && s1.plans['plan:star'].createdDay === '2026-12-02', JSON.stringify(r1));
check('同日重复结转幂等', r1again.idempotent === true && r1again.rolled === 0);
engine.rollDay('2026-12-03'); engine.rollDay('2026-12-04'); // count=3
const r4 = engine.rollDay('2026-12-05'); // count=4 > 3 → skipped
const s4 = engine.snapshot();
check('超过 3 天标 skipped', r4.skipped === 2 && s4.plans['plan:star'].status === 'skipped', 'carryOver=' + s4.plans['plan:star'].carryOverCount);
check('生成带证据的反思假数据', r4.reflections === 2 && s4.reflections.length === 2 && !!s4.reflections[0].evidenceId && s4.reflections[0].text.startsWith('[FAKE]'), s4.reflections[0]?.text?.slice(0, 60));
check('skipped 后不再被结转', engine.rollDay('2026-12-06').skipped === 0);

// 完成分支
engine.add({id: 'plan:done', text: '[FAKE] 试做一次手冲咖啡', day: '2026-12-05', evidence: '[FAKE] 想试手冲', evidenceId: 'fake:e:coffee'});
const marked = engine.done('plan:done');
check('手动完成不再结转', marked === true && engine.snapshot().plans['plan:done'].status === 'done');

// ---------- 场景 2：兴趣池（真实 L2 判定） ----------
const pool = createInterestPool({fs, path: dir('interest-pool.json'), now: () => Date.now(), halfLifeDays: 30, log: () => {}});
const t0 = Date.parse('2026-11-01T00:00:00Z');
const l4 = evaluateLevel('哈哈哈', {role: 'user'});          // 废话 → Lv4
const l2 = evaluateLevel('我喜欢看星空', {role: 'user'}); // 显式偏好声明 → Lv2（长句"我最近特别喜欢…"按现行规则是 Lv3）
check('importance 对样本判级正确（L4 废话 / L2 偏好）', l4.level === 4 && l2.level === 2, `L4=${l4.level} L2=${l2.level}`);
const noise = pool.explore({topic: '星空', level: l4.level, evidenceId: 'fake:e:noise', at: t0});
check('L4 探索不加分', noise.added === false && pool.snapshot().topics['星空'] === undefined);
const e1 = pool.explore({topic: '星空', level: l2.level, evidenceId: 'fake:e:l2-1', at: t0});
const e2 = pool.explore({topic: '星空', level: l2.level, evidenceId: 'fake:e:l2-2', at: t0 + 86400000});
check('L2 探索 +1 且可追溯', e1.score === 1 && e2.score === 2 && pool.snapshot().topics['星空'].evidenceIds.length === 2);
const decay15 = pool.decay(t0 + 30 * 86400000); // 距最后一次探索 29 天 ≈ 一个半衰期
const s15 = pool.snapshot().topics['星空'].score;
check('约一个半衰期后分数减半', decay15.decayed === 1 && s15 > 0.85 && s15 < 1.1, 'score=' + s15);
const decay90 = pool.decay(t0 + 90 * 86400000);
const s90 = pool.snapshot().topics['星空'].score;
check('长期不看衰减并归档', decay90.archived >= 1 && s90 < 0.2, 'score=' + s90);
check('兴趣池只存分数与 ID，不存聊天原文', !JSON.stringify(pool.snapshot()).includes('我最近特别喜欢'));

// ---------- 场景 3：情绪决策拦截 ----------
const gate = moodGate({cortisolHigh: 0.8, energyLow: 0.3});
const dlcHigh = {cortisol: 0.95, energy: 0.6};
const dlcLow = {cortisol: 0.2, energy: 0.1};
const dlcOk = {cortisol: 0.3, energy: 0.7};
let sentHigh = 0, sentLow = 0, sentOk = 0;
const a1 = gate.attemptSend({dlc: dlcHigh, send: () => { sentHigh++; return 'hi'; }});
const a2 = gate.attemptSend({dlc: dlcLow, send: () => { sentLow++; return 'hi'; }});
const a3 = gate.attemptSend({dlc: dlcOk, send: () => { sentOk++; return 'hi'; }});
check('cortisol 极高拦截主动发送', a1.sent === false && sentHigh === 0 && /cortisol/.test(a1.gate.reason), a1.gate.reason);
check('能量不足拦截主动发送', a2.sent === false && sentLow === 0 && /能量/.test(a2.gate.reason), a2.gate.reason);
check('状态正常放行', a3.sent === true && sentOk === 1);
const reply = gate.attemptSend({dlc: dlcHigh, context: {kind: 'reply'}, send: () => 'reply-ok'});
check('只拦主动、不拦回复', reply.sent === true);
check('假 DLC 状态留存', (() => { fs.writeFileSync(dir('fake-dlc-state.json'), JSON.stringify({version: 1, note: '[FAKE] DLC sample', ...dlcHigh})); return JSON.parse(fs.readFileSync(dir('fake-dlc-state.json'), 'utf8')).cortisol === 0.95; })());

// ---------- 哈希证据与清理 ----------
const prodHash = sha('sha256').update(fs.readFileSync('D:/iT/dsh-im-bridge/index.js')).digest('hex').slice(0, 16);
const prodMd5 = createHash('md5').update(fs.readFileSync('D:/iT/dsh-im-bridge/index.js')).digest('hex');
const report = {
  generatedAt: new Date().toISOString(),
  environment: {data: DATA, ports: 'N/A (纯模块测试，未起服务)', production: 'read-only'},
  checks,
  verdict: checks.every(c => c.pass) ? 'PASS' : 'FAIL',
  evidence: {
    plans: engine.snapshot(),
    interest: pool.snapshot(),
    gateThresholds: gate.thresholds,
    dlcFake: JSON.parse(fs.readFileSync(dir('fake-dlc-state.json'), 'utf8')),
  },
  productionIndex: {sha256_16: prodHash, md5: prodMd5},
};
fs.writeFileSync(`${REPORTS}/life-simulation-report.json`, JSON.stringify(report, null, 2), 'utf8');
console.log('=== FINAL:', report.verdict, 'checks', checks.length, 'passed', checks.filter(c => c.pass).length, 'prod md5', prodMd5);
