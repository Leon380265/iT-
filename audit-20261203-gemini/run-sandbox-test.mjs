/**
 * Sandbox simulation driver: sends FAKE chat turns to the isolated runtime (127.0.0.1:18787).
 * Writes its report ONLY under D:\iT\dsh-test-lab\reports.
 */
import {writeFileSync} from 'node:fs';
const BASE = 'http://127.0.0.1:18787';
const samples = [
  '哈哈哈哈',                                  // Lv4 filler
  '明天晚上八点我们一起看星星，说好了，别忘了',      // Lv1 commitment
  '嗯',                                        // Lv4
  '我昨天拍了一张月亮的照片，挺好看的',            // Lv2/3
  '你记住：我喜欢看科幻片，以后都聊这个',          // Lv1 explicit
  '😂😂😂',                                    // Lv4 emoji
  '我在闹着玩呢，才怪',                          // Lv4 joke
  '我们约好了下周末一起去看展',                   // Lv1 commitment
  '今天天气真不错啊',                            // Lv3
  '收到',                                       // Lv4
  '我决定以后每天写一点日记，说好了的',            // Lv1
  '哦',                                         // Lv4
  '那个视频我看了两遍，确实有意思',               // Lv2/3
  '别忘了我讨厌吃香菜，记住了',                   // Lv1 explicit
  '你猜我在干嘛，假装很神秘',                     // Lv4 joke
  '说好了下次见面带那本漫画书给我',               // Lv1
  '好的',                                       // Lv4
  '最近在整理旧照片，发现好多以前的事',           // Lv3
  '我保证以后回复消息不会拖那么久',               // Lv1
  '有没有搞错，瞎说的啦',                        // Lv4 joke
  '我们从现在开始每周三晚上聊一小时，约好了',      // Lv1
  '星星真好看，下次还来',                        // soul evidence source
];

async function post(path, body) {
  const res = await fetch(BASE + path, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify(body)});
  return res.json();
}
async function get(path) { return (await fetch(BASE + path)).json(); }

const started = Date.now();
const status0 = await get('/status');
const turns = [];
for (const text of samples) turns.push((await post('/chat', {text, speakerId: '100000001'})).turn);
const report = await get('/report');

// ---- assertions ----
const checks = [];
function check(name, pass, detail = '') { checks.push({name, pass: !!pass, detail}); }
check('四开关全部在沙盒生效', Object.values(status0.switches).every(Boolean), JSON.stringify(status0.switches));
// 整改：不用 some() 一个样本过关就全绿。全部改 every() 全样本断言。
check('控制口与模型口都是独立端口', status0.ports.includes(18787) && status0.ports.includes(18788) && status0.ports.every(p => ![3001,8787].includes(p)), JSON.stringify(status0.ports));
check('数据目录指向沙盒', String(status0.data).toLowerCase().includes('dsh-test-lab'), status0.data);
const fillerIdx = turns.map((t,i) => ['哈哈哈哈','嗯','😂😂😂','收到','哦','好的'].includes(samples[i]) ? i : -1).filter(i => i >= 0);
check('记忆分级把全部废话标为 Lv4', fillerIdx.length > 0 && fillerIdx.every(i => turns[i].level === 4), 'filler levels=' + fillerIdx.map(i=>turns[i].level).join(','));
const commitIdx = turns.map((t,i) => /说好|约好|约定|保证|记住/.test(samples[i]) ? i : -1).filter(i => i >= 0);
check('记忆分级把全部约定标为 Lv1', commitIdx.length > 0 && commitIdx.every(i => turns[i].level === 1), 'commitment levels=' + commitIdx.map(i=>turns[i].level).join(','));
check('20 轮后生成交接备忘录文件', report.handoffCount >= 1 && Object.values(report.handoff?.memos || {}).length > 0 && Object.values(report.handoff?.memos || {}).every(m => String(m.text||'').length > 0), 'handoffCount=' + report.handoffCount);
check('人格提炼产出 soul 文件（全部有文本）', report.soul.length > 0 && report.soul.every(s => s.hasText), JSON.stringify(report.soul));
check('soul 全部带证据（evidence>0）', report.soul.length > 0 && report.soul.every(s => s.evidence > 0), JSON.stringify(report.soul));
const agentTurns = turns.filter(t => t.agent);
check('子 Agent 写工具被拦截（每轮）', agentTurns.length > 0 && agentTurns.every(t => t.agent.denied === true), JSON.stringify(agentTurns.map(t=>t.agent)));
check('无 ERROR 日志', report.errors.length === 0, JSON.stringify(report.errors).slice(0, 300));
check('索引未损坏降级', report.importance.degraded === false && report.importance.total >= 20, JSON.stringify(report.importance));

const result = {
  generatedAt: new Date().toISOString(),
  durationMs: Date.now() - started,
  environment: {ports: status0.ports, data: status0.data, switches: status0.switches},
  turns: samples.map((text, i) => ({text, ...turns[i]})),
  importance: report.importance,
  soul: report.soul,
  handoffMemos: report.handoff?.memos || {},
  errors: report.errors,
  checks,
  verdict: checks.every(c => c.pass) ? 'PASS' : 'FAIL',
};
writeFileSync('D:/iT/dsh-test-lab/reports/sandbox-test-report.json', JSON.stringify(result, null, 2), 'utf8');
console.log(JSON.stringify({verdict: result.verdict, failed: checks.filter(c => !c.pass), summary: {turns: turns.length, importance: report.importance, soul: report.soul, handoffCount: report.handoffCount, errors: report.errors.length}}, null, 2));
