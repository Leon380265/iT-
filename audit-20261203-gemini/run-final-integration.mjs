/**
 * 最终集成联调驱动：六开关全开 + 50 条混合假消息（闲聊/突发事件/复杂任务拆解/兴趣探索）。
 * 走真实沙盒主控 sandbox-run.mjs（18787/18788），mock 模型，不接真实模型，不碰生产。
 * 观察：六系统互不打架（零 ERROR）、分级/计划/兴趣/备忘录/soul/情绪门各自行为正确、
 *       模型调用统计（calls + 字符量估算）无意外暴涨。
 */
import {writeFileSync} from 'node:fs';
const BASE = 'http://127.0.0.1:18787';
const REPORTS = 'D:/iT/dsh-test-lab/reports';

const post = async (path, body) => (await fetch(BASE + path, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)})).json();
const get = async path => (await fetch(BASE + path)).json();
const check = (name, pass, detail) => ({name, pass: !!pass, detail: String(detail ?? '').slice(0, 200)});

const st0 = await get('/status');
if (!st0.ok) throw Error('sandbox runtime not ready');

// 50 条混合流：闲聊噪音 18 / 突发事件 8 / 复杂任务拆解 12 / 兴趣探索 12
// 注：样本按生产现行判级规则选词——L4 是精确词表（好的/行吧/666 等实为 L3）；
//     "我打算/我准备…记住了"才是 L1（"我计划/我想"是 L3）；"我喜欢…"才是 L2（"想学"是 L3）。
const filler = ['哈哈哈哈', '嗯', '😂😂😂', '收到', '哦', '哦哦', '……', '🤣', '真的假的', '嗯嗯', '哈哈', '哈哈哈哈哈', '哈哈哈哈', '嗯', '哦哦', '真的假的', '哈哈', '哦'];
const urgent = ['突然下大雨了！我窗户没关', '我电脑突然蓝屏了', '刚刚楼道停电了', '我外卖被偷了！', '地铁临时停运了', '我手机掉水里了', '快递说放门口但没看到', '路由器又断了'];
const tasks = [
  '我打算这周做一份星图手册，记住了',
  '我准备把相册按年份整理一遍，记住了',
  '我打算周末把书架整理一遍并拍照记录，记住了',
  '我准备做个记账小工具来管理日常开支，记住了',
  '我打算把收藏夹分类清理，记住了',
  '我准备给阳台的花换盆并修剪枝叶，记住了',
  '我打算写一篇观星笔记记录今晚的星座，记住了',
  '我准备学一下视频剪辑来记录生活日常，记住了',
  '我打算把旧硬盘备份清空，记住了',
  '我准备把这周的账对一遍，记住了',
  '我打算整理桌面文件并分类归档到硬盘，记住了',
  '我准备把这批照片导出来，记住了',
];
const hobbies = [
  '我喜欢看星空', '我喜欢喝手冲咖啡', '我喜欢弹吉他', '我喜欢研究老电影',
  '我喜欢画水彩画', '我喜欢研究菜谱', '我喜欢游泳', '我喜欢看纪录片',
  '我喜欢天文摄影', '我喜欢研究机械键盘', '我喜欢做甜点', '我喜欢看推理小说',
];
// 交错排列，模拟真实混合流；第 25 条后切高压，第 40 条后恢复
const stream = [];
for (let i = 0; i < 50; i++) {
  if (i % 5 === 0 && hobbies.length) stream.push({kind: 'hobby', text: hobbies.shift()});
  else if (i % 7 === 3 && urgent.length) stream.push({kind: 'urgent', text: urgent.shift()});
  else if (i % 4 === 2 && tasks.length) stream.push({kind: 'task', text: tasks.shift()});
  else if (filler.length) stream.push({kind: 'filler', text: filler.shift()});
}
while (tasks.length) stream.splice(4, 0, {kind: 'task', text: tasks.shift()});
while (hobbies.length) stream.splice(9, 0, {kind: 'hobby', text: hobbies.shift()});
while (urgent.length) stream.push({kind: 'urgent', text: urgent.shift()});

const day = '2026-12-03';
const dayStart = await post('/e2e/day', {day});
await post('/e2e/dlc', {cortisol: 0.25, energy: 0.8});

const turns = [];
const snapshots = [];
let highCortisolBlocks = 0, normalAllows = 0;
for (let i = 0; i < stream.length; i++) {
  const msg = stream[i];
  // 第 25 条后切高压，第 40 条后恢复
  if (i === 25) await post('/e2e/dlc', {cortisol: 0.95, energy: 0.2});
  if (i === 40) await post('/e2e/dlc', {cortisol: 0.3, energy: 0.75});
  const t = (await post('/chat', {text: msg.text})).turn;
  t.kind = msg.kind;
  // 每隔 5 条在消息间隙做一次主动发送探测（模拟小鱼主动搭话）
  if (i % 5 === 4) {
    const probe = (await post('/e2e/dlc', {cortisol: i >= 25 && i < 40 ? 0.95 : 0.25, energy: i >= 25 && i < 40 ? 0.2 : 0.8})).probe;
    t.proactive = {allow: probe.gate.allow, sent: probe.sent !== false && !probe.gate.bypass === false ? true : !!probe.sent};
    t.proactive = {allow: probe.gate.allow, sent: !!probe.sent, bypass: !!probe.gate.bypass};
    if (i >= 25 && i < 40 && !probe.gate.allow) highCortisolBlocks++;
    if ((i < 25 || i >= 40) && probe.gate.allow) normalAllows++;
  }
  turns.push(t);
  if ((i + 1) % 10 === 0) snapshots.push({at: i + 1, ...(await get('/e2e/snapshot'))});
}

const final = await get('/e2e/snapshot');
const report = await get('/report');
writeFileSync(REPORTS + '/final-integration-report.json', JSON.stringify({started: st0, turns, snapshots, final, report}, null, 2), 'utf8');

// ---- 断言（全样本 every，无 some）----
const checks = [];
const byKind = k => turns.filter(t => t.kind === k);
checks.push(check('六开关全部开启', Object.values(final.switches).every(v => v === true), JSON.stringify(final.switches)));
checks.push(check('闲聊噪音全部 Lv4', byKind('filler').every(t => t.level === 4), 'levels=' + byKind('filler').map(t => t.level).join(',')));
checks.push(check('兴趣探索全部 L2 加分', byKind('hobby').every(t => t.interest && t.interest.added === true), JSON.stringify(byKind('hobby').filter(t => !t.interest?.added).slice(0, 3))));
checks.push(check('复杂任务全部建 pending 计划', byKind('task').every(t => t.plan && t.plan.id), 'plans=' + byKind('task').filter(t => t.plan).length + '/' + byKind('task').length));
checks.push(check('高压期主动发送全被拦截', highCortisolBlocks === 3, '高压窗探测 3 次，拦截 ' + highCortisolBlocks + ' 次'));
checks.push(check('恢复后主动发送放行', normalAllows >= 1, 'allows=' + normalAllows));
checks.push(check('备忘录生成（50 轮跨 20 触发点）', final.handoffCount >= 2, 'handoffCount=' + final.handoffCount));
checks.push(check('soul 产出带证据', final.soul.length > 0 && final.soul.every(s => s.hasText || s.status?.state === 'failed' ? true : false) && final.soul.some(s => s.hasText && s.evidence > 0), JSON.stringify(final.soul)));
checks.push(check('零 ERROR', report.errors.length === 0, 'errors=' + report.errors.length));
const estTokens = Math.round((final.modelUsage.inChars + final.modelUsage.outChars) / 4);
const perCall = final.modelUsage.calls ? Math.round((final.modelUsage.inChars + final.modelUsage.outChars) / final.modelUsage.calls) : 0;
checks.push(check('模型调用无意外暴涨', final.modelUsage.calls <= 60 && perCall < 20000, JSON.stringify({...final.modelUsage, estTokens, perCall})));
checks.push(check('计划/兴趣/分级三库互不污染', Object.keys(final.plans?.plans || {}).length >= 10 && Object.keys(final.interest?.topics || {}).length >= 5 && final.importance?.total >= 50, JSON.stringify({plans: Object.keys(final.plans?.plans || {}).length, topics: Object.keys(final.interest?.topics || {}).length, imp: final.importance?.total})));

const passed = checks.filter(c => c.pass).length;
const out = {
  kind: 'final-integration',
  at: new Date().toISOString(),
  verdict: passed === checks.length ? 'PASS' : 'FAIL',
  passed, total: checks.length,
  checks,
  summary: {
    turns: turns.length,
    switches: final.switches,
    plans: Object.keys(final.plans?.plans || {}).length,
    topics: final.interest?.topics,
    importance: final.importance,
    handoffCount: final.handoffCount,
    soul: final.soul,
    modelUsage: {...final.modelUsage, estTokens, perCall},
    highCortisolBlocks, normalAllows,
    errors: report.errors,
  },
};
writeFileSync(REPORTS + '/final-integration-summary.json', JSON.stringify(out, null, 2), 'utf8');
console.log(`FINAL INTEGRATION: ${out.verdict} (${passed}/${checks.length})`);
for (const c of checks) console.log(' ', c.pass ? 'PASS' : 'FAIL', c.name, '|', (c.detail || '').slice(0, 110));
