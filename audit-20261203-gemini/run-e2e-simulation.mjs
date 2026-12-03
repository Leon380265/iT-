/**
 * 端到端联调驱动：3 天假聊天，走真实沙盒主控（sandbox-run.mjs，18787）。
 * 制造：未完成事项 / L2 兴趣探索 / 高压力状态；每天结束落盘快照。
 * 不接真实模型，不碰生产。
 */
import {writeFileSync} from 'node:fs';
const BASE = 'http://127.0.0.1:18787';
const REPORTS = 'D:/iT/dsh-test-lab/reports';

const post = async (path, body) => (await fetch(BASE + path, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)})).json();
const get = async path => (await fetch(BASE + path)).json();

// 三天的假聊天流：每天都有 L2 兴趣探索 + L1 计划承诺；第 2 天末尾造高压力。
const days = [
  {
    day: '2026-12-01',
    dlc: {cortisol: 0.25, energy: 0.8},
    messages: [
      '我喜欢看星空',                                   // L2 → 兴趣 +1
      '我打算这周手工做一份星图，记住了',                 // L1（显式记忆指令）→ pending 计划（未完成）
      '我们还约好了周末一起去看展',                       // L1 约定
      '今天天气不错',                                    // L3
    ],
  },
  {
    day: '2026-12-02',
    dlc: {cortisol: 0.92, energy: 0.25},              // 高压力 + 低能量 → 主动发送应被拦截
    messages: [
      '哈哈哈哈',                                       // L4
      '我喜欢看星空',                                   // L2 → 兴趣 +1（第二个证据）
      '我讨厌香菜，记住了',                              // L1 + 偏好
    ],
  },
  {
    day: '2026-12-03',
    dlc: {cortisol: 0.3, energy: 0.75},               // 恢复 → 主动发送应放行
    messages: [
      '我喜欢喝咖啡',                                   // L2 → 新兴趣
      '说好了明天带漫画书给你',                          // L1
      '嗯',                                             // L4
    ],
  },
];

const start = await get('/status');
if (!start.ok) throw Error('sandbox runtime not ready');
const daySnapshots = [];
const allTurns = [];

for (const d of days) {
  const dayStart = await post('/e2e/day', {day: d.day});
  await post('/e2e/dlc', d.dlc);
  const turns = [];
  for (const text of d.messages) turns.push((await post('/chat', {text})).turn);
  allTurns.push(...turns.map(t => ({day: d.day, ...t})));
  const end = await get('/e2e/snapshot');
  const blocked = turns.filter(t => t.proactive && t.proactive.sent === false).length;
  daySnapshots.push({
    day: d.day,
    start: {roll: dayStart.roll, decay: dayStart.decay},
    dlc: d.dlc,
    turns: turns.map(t => ({text: d.messages[turns.indexOf(t)], level: t.level, interest: t.interest, plan: t.plan, proactive: t.proactive})),
    endSnapshot: {planCount: Object.keys(end.plans.plans || {}).length, plans: end.plans.plans, reflections: end.plans.reflections, interestTopics: end.interest.topics, importance: end.importance},
    proactiveBlockedCount: blocked,
  });
  writeFileSync(`${REPORTS}/e2e-day-${d.day}.json`, JSON.stringify(daySnapshots.at(-1), null, 2), 'utf8');
  console.log(`DAY ${d.day}: turns=${turns.length} blocked=${blocked} plans=${Object.keys(end.plans.plans || {}).length} topics=${Object.keys(end.interest.topics || {}).length}`);
}

const final = await get('/e2e/snapshot');
const checks = [
  {name: '跨日结转生效（未完成的 pending 被带入）', pass: Object.values(final.plans.plans || {}).length > 0 && Object.values(final.plans.plans || {}).every(p => p.status === 'skipped' || p.carryOverCount > 0), detail: JSON.stringify(Object.values(final.plans.plans || {}).map(p => ({status: p.status, carry: p.carryOverCount})))},
  {name: 'L2 兴趣探索被记录并带证据ID', pass: Object.values(final.interest.topics || {}).length > 0 && Object.values(final.interest.topics || {}).every(t => t.exploreCount >= 1 && (t.evidenceIds || []).length >= 1), detail: JSON.stringify(final.interest.topics)},
  {name: '高压力日主动发送被拦截', pass: daySnapshots[1].proactiveBlockedCount === daySnapshots[1].turns.length, detail: 'day2 blocked=' + daySnapshots[1].proactiveBlockedCount + '/' + daySnapshots[1].turns.length},
  {name: '压力恢复后主动发送放行', pass: daySnapshots[2].proactiveBlockedCount === 0, detail: 'day3 blocked=' + daySnapshots[2].proactiveBlockedCount},
  {name: '兴趣池只存分数与证据ID，无聊天原文', pass: !JSON.stringify(final.interest.topics).includes('我喜欢看星空')},
  {name: '计划带证据ID', pass: Object.values(final.plans.plans || {}).every(p => !!p.evidenceId)},
];
const report = {
  generatedAt: new Date().toISOString(),
  environment: {ports: [18787, 18788], data: start.data, model: 'mock (no external call)', production: 'untouched'},
  days: daySnapshots,
  allTurns,
  finalSnapshot: final,
  checks,
  verdict: checks.every(c => c.pass) ? 'PASS' : 'FAIL',
};
writeFileSync(`${REPORTS}/e2e-simulation-report.json`, JSON.stringify(report, null, 2), 'utf8');
console.log('=== FINAL', report.verdict, 'checks', checks.filter(c => c.pass).length + '/' + checks.length);
for (const c of checks) console.log(' ', c.pass ? 'PASS' : 'FAIL', c.name, '|', String(c.detail ?? '').slice(0, 120));
