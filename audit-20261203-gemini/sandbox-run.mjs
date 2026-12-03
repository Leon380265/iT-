/**
 * Isolated sandbox runtime for the DSH bridge functions (NOT the production Electron instance).
 * - Loads code ONLY from D:\iT\dsh-test-lab\src (synced copies).
 * - Reads/writes ONLY D:\iT\dsh-test-lab\data (fake data).
 * - Own ports: 18787 control API, 18788 mock model. Never connects to production 3001/8787.
 * - Refuses to start if DSH_HOME points anywhere but the sandbox.
 */
import {createServer} from 'node:http';
import * as fs from 'node:fs';
import {readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {evaluateLevel, createImportanceIndex} from './src/importance-index.js';
import {createHandoffMemoStore, shouldTriggerHandoffMemo, memoToHandoff, buildHandoffInput} from './src/handoff-memo.js';
import {createSoulStore, soulConfig} from './src/soul.js';
import {agentWriteVerdict, makeAgentCandidate, reviewAgentCandidate, isAgentKey} from './src/agent-isolation.js';
// 连续生活三模块（沙盒专属，生产零引用）——端到端联调接入
import {createLifeEngine} from './src/sandbox-life-engine.js';
import {createInterestPool} from './src/sandbox-interest-pool.js';
import {moodGate} from './src/sandbox-mood-gate.js';

const ROOT = 'D:/iT/dsh-test-lab';
const DATA = join(ROOT, 'data');
const PORT = 18787, MOCK_PORT = 18788;
const PROD_PORTS = new Set([3001, 8787]);

// ---- 整改：统一启动守门，DSH_HOME 必须精确匹配沙盒（未设置也 fatal），端口冲突 fatal ----
import {assertSandboxEnvironment} from './sandbox-guard.mjs';
let guardResult;
try { guardResult = assertSandboxEnvironment({env: process.env}); }
catch (error) { console.error('SANDBOX GUARD FATAL:', error.message); process.exit(2); }
logGuardPass();
function logGuardPass(){ try { appendFileSync(join(DATA, 'guard-events.jsonl'), JSON.stringify({at: Date.now(), level: 'GUARD_PASS', ...guardResult}) + '\n', 'utf8'); } catch {} }

const settings = JSON.parse(readFileSync(join(DATA, 'settings.json'), 'utf8'));
const switches = {
  importanceIndex: settings.memory?.importanceIndex === true,
  importanceFilter: settings.memory?.importanceFilter === true,
  handoffMemo: settings.handoffMemo?.enabled === true,
  soulDistill: settings.soulDistill?.enabled === true,
  agentIsolation: settings.agentIsolation?.enabled === true,
  moodGate: settings.moodGate?.enabled === true,
};

// ---- 模型调用统计（mock 无真实 token，按字符量估算，用于发现"意外 Token 消耗"）----
const modelUsage = {calls: 0, inChars: 0, outChars: 0, byKind: {soul: 0, handoff: 0, mock: 0}};
function countUsage(kind, inChars, outChars) {
  modelUsage.calls++; modelUsage.inChars += inChars; modelUsage.outChars += outChars; modelUsage.byKind[kind]++;
}
const eventsFile = join(DATA, 'sandbox-events.jsonl');
const log = (level, message) => {
  const row = JSON.stringify({at: Date.now(), level, message}) + '\n';
  appendFileSync(eventsFile, row, 'utf8');
  if (level === 'ERROR') console.error('ERROR:', message);
};
log('INFO', `sandbox runtime starting ports=${PORT}/${MOCK_PORT} data=${DATA}`);
log('INFO', 'switches ' + JSON.stringify(switches));

// ---- 连续生活三模块（端到端联调）----
const life = createLifeEngine({fs, path: join(DATA, 'life-plans.json'), now: () => Date.now(), log: msg => log('INFO', 'life: ' + msg)});
const interest = createInterestPool({fs, path: join(DATA, 'interest-pool.json'), now: () => Date.now(), halfLifeDays: 30, log: msg => log('INFO', 'interest: ' + msg)});
const gate = moodGate({cortisolHigh: 0.8, energyLow: 0.3});
const dlcFile = join(DATA, 'fake-dlc-state.json');
function readDlc(){ try { return JSON.parse(readFileSync(dlcFile, 'utf8')); } catch { return {cortisol: 0.2, energy: 0.8, note: '[FAKE] default'}; } }
function writeDlc(state){ writeFileSync(dlcFile, JSON.stringify({version: 1, note: '[FAKE] DLC state for e2e', ...state}, null, 2), 'utf8'); }
let e2eDay = '';
function startDay(day){
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error('日期无效');
  if (e2eDay === day) return {idempotent: true};
  // 任务书：每天的假数据生成前，必须先经过 life-engine 结转
  const roll = life.rollDay(day);
  const decay = interest.decay(Date.parse(day + 'T00:00:00Z'));
  e2eDay = day;
  log('INFO', `day ${day} start: roll=${JSON.stringify(roll)} decay=${JSON.stringify(decay)}`);
  return {day, roll, decay, idempotent: false};
}
/** 主动发送统一入口：发送前必须经过 mood gate（开关关时直通并记录 bypass）；拦截时 send 不被调用。 */
function proactiveSend(text, context = {kind: 'proactive'}){
  if (!switches.moodGate) {
    log('INFO', 'proactive gate: bypass (switch off)');
    return {gate: {allow: true, bypass: true, reason: 'moodGate switch off'}, sent: {text, at: Date.now()}};
  }
  const d = readDlc();
  const result = gate.attemptSend({dlc: d, context, send: () => ({text, at: Date.now()})});
  log('INFO', 'proactive gate: ' + JSON.stringify({allow: result.gate.allow, reason: result.gate.reason, cortisol: result.gate.cortisol, energy: result.gate.energy, sent: result.sent}));
  return result;
}

// ---- mock model (no real key, no external call) ----
const mockLines = [];
const mockServer = createServer(async (req, res) => {
  if (req.method !== 'POST') { res.writeHead(405).end(); return; }
  let body = '';
  for await (const chunk of req) body += chunk;
  try {
    const payload = JSON.parse(body);
    let reply = '{}';
    if (String(payload.system || '').includes('人格自述提炼')) {
      const evidence = mockLines.slice(-4).map(line => ({quote: line.text.slice(0, 16), sourceIds: [line.id]}));
      reply = JSON.stringify({changed: true, text: '[FAKE] 我说话直来直去，喜欢把看到的东西认真记下来。' + mockLines.slice(-4).map(l => l.text.slice(0, 10)).join('，') + '。', evidence});
    } else if (String(payload.system || '').includes('交接备忘录')) {
      reply = JSON.stringify({memo: '[FAKE] 上一局聊了假想的天文节目和摄影，对方便携提到了下次要一起看星星；下一局可以自然接话，记不清的细节直说。'});
    }
    log('INFO', 'mock-model reply ' + String(reply).slice(0, 120));
    res.writeHead(200, {'content-type': 'application/json'}).end(JSON.stringify({choices: [{message: {content: reply}}]}));
  } catch (error) { log('ERROR', 'mock model: ' + error.message); res.writeHead(400).end(); }
});

// ---- sandbox stores ----
const importance = createImportanceIndex({path: join(DATA, 'importance-index.json'), log: msg => log('INFO', msg)});
const handoff = createHandoffMemoStore({fs, path: join(DATA, 'handoff-memo.json'), log: msg => log('INFO', msg)});
const messagesFile = join(DATA, 'fake-messages.jsonl');
function appendChat(line) { appendFileSync(messagesFile, JSON.stringify(line) + '\n', 'utf8'); mockLines.push(line); }
const soul = createSoulStore({
  storage: {
    read: f => JSON.parse(readFileSync(join(DATA, 'persona-growth', f), 'utf8')),
    write: (f, d) => writeFileSync(join(DATA, 'persona-growth', f), JSON.stringify(d, null, 2), 'utf8'),
    list: () => existsSync(join(DATA, 'persona-growth')) ? readdirSync(join(DATA, 'persona-growth')) : [],
  },
  config: () => ({...soulConfig(settings.soulDistill), minEvents: 10}),
  now: () => Date.now(),
  allowed: () => true,
  personas: () => [{accountId: 'fake-account', personaId: 'fake-persona'}],
  collectEvents: () => mockLines.slice(-80),
  basePersonaSeed: () => '[SANDBOX_FAKE_PERSONA]',
  ask: async (system, input) => {
    const res = await fetch(`http://127.0.0.1:${MOCK_PORT}/v1/chat`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({system, input})});
    const doc = await res.json();
    const out = doc.choices?.[0]?.message?.content || '{}';
    countUsage('soul', String(system).length + String(input).length, String(out).length);
    return out;
  },
  log: msg => log('INFO', 'soul: ' + msg),
});
function listGrowthFiles(dir) { try { return readdirSync(dir); } catch { return []; } }

// ---- turn state ----
let turns = 0, rotateBase = 0, handoffCount = 0, lastErrors = 0;
const observations = [];

async function handleChat(text, speakerId = '100000001') {
  turns++;
  const id = createHash('sha256').update('fake:' + turns).digest('hex');
  // 生产最新版 groundedSoul 只允许 assistant/owner 来源做人格证据（防群友污染），
  // 假数据必须标注 role='owner'（号主私聊），否则被合理拒绝——这正是我们要验证的安全规则。
  const line = {id: 'fake:e:' + turns, at: Date.now(), speakerId, role: 'owner', text: String(text).slice(0, 300)};
  appendChat(line);
  let verdict = null;
  if (switches.importanceIndex || switches.importanceFilter) {
    verdict = evaluateLevel(text, {role: 'user'});
    importance.set(id, verdict);
    importance.save();
  }
  // 兴趣池：真实 L2 判定驱动的探索加分（L4 噪音不加分），evidenceId 指向本次记忆条目
  let interestResult = null;
  if (verdict && /喜欢|讨厌|感兴趣|研究|想学/.test(text)) {
    const topic = text.match(/(?:喜欢|讨厌|想学|研究)([\u4e00-\u9fa5]{2,8})/)?.[1] || '综合话题';
    interestResult = interest.explore({topic, level: verdict.level, evidenceId: 'imp:' + id.slice(0, 12), at: Date.now()});
    log('INFO', 'e2e explore: ' + JSON.stringify(interestResult));
  }
  // 待办生成：用户明确说"要做/想做/打算"且判级 L1（承诺）时登记 pending（带证据）
  let planResult = null;
  if (verdict?.level === 1 && /要做|想做|打算|准备|计划/.test(text) && e2eDay) {
    planResult = life.add({id: 'plan:' + id.slice(0, 12), text: '[FAKE] ' + text.slice(0, 60), day: e2eDay, evidence: text.slice(0, 60), evidenceId: id.slice(0, 12)});
    log('INFO', 'e2e plan added: ' + JSON.stringify(planResult));
  }
  // 主动互动：发送前必须经过 mood gate
  const proactive = proactiveSend('[FAKE] 主动搭话：' + text.slice(0, 20));
  // handoff memo: trigger at 20 turns since rotateBase (sandbox simulation of background generation)
  let handoffMade = false;
  if (switches.handoffMemo && shouldTriggerHandoffMemo({turns, rotateBase, triggerTurns: 20})) {
    const handoffInput = buildHandoffInput({recentLines: mockLines.slice(-6).map(l => l.text), personaName: 'FAKE'});
    const res = await fetch(`http://127.0.0.1:${MOCK_PORT}/v1/chat`, {method: 'POST', headers: {'content-type': 'application/json'}, body: JSON.stringify({system: '【跨会话交接备忘录】', input: handoffInput})});
    const doc = await res.json().catch(() => ({}));
    countUsage('handoff', String(handoffInput).length, String(doc.choices?.[0]?.message?.content || '').length);
    let memo = '';
    try { memo = JSON.parse(doc.choices?.[0]?.message?.content || '{}').memo || ''; } catch {}
    if (memo) {
      const meta = {accountId: 'fake-account', personaId: 'fake-persona', key: 'private:' + speakerId};
      handoff.put(meta, memo, {turns});
      handoffCount++; handoffMade = true;
      log('INFO', 'handoff memo generated at turn ' + turns + ': ' + memoToHandoff(memo).slice(0, 80));
    }
  }
  // soul distill: every turn gives enough fake evidence (minEvents=10 in sandbox)
  let soulResult = null;
  if (switches.soulDistill) { soulResult = await soul.tick({maxJobs: 1}); }
  // agent isolation: probe a write attempt and a candidate review
  let agentResult = null;
  if (switches.agentIsolation) {
    // bridge_memory_submit 是设计上允许子 Agent 走的提交通道；真正的拦截对象是
    // 不在白名单的写工具（如 bridge_memory_review），以及 owner 动作。
    const deniedProbe = agentWriteVerdict({agentId: 'probe'}, {name: 'bridge_memory_review'});
    const allowedProbe = agentWriteVerdict({agentId: 'probe'}, {name: 'bridge_memory_submit'});
    agentResult = {
      denied: deniedProbe?.allow === false,
      submitChannelAllowed: allowedProbe?.allow === true,
      isAgentKey: isAgentKey('agent:probe-run1'),
    };
  }
  observations.push({turns, level: verdict?.level ?? null, reason: verdict?.reason ?? null, handoffMade, soulDone: soulResult?.done ?? null, agent: agentResult,
    interest: interestResult ? {topic: interestResult.topic, added: interestResult.added, score: interestResult.score ?? null} : null,
    plan: planResult ? {id: planResult.id, added: planResult.added} : null,
    proactive: {sent: proactive.sent, reason: proactive.gate.reason, cortisol: proactive.gate.cortisol, energy: proactive.gate.energy}});
  return observations.at(-1);
}

function e2eSnapshot(){
  return {
    day: e2eDay,
    dlc: readDlc(),
    plans: life.snapshot(),
    interest: interest.snapshot(),
    importance: importance.summary(),
    turns,
    switches,
    modelUsage,
    soul: soul.statusAll(),
    handoffCount,
    observations: observations.slice(-40),
  };
}

// ---- control API ----
const control = createServer(async (req, res) => {
  res.setHeader('content-type', 'application/json; charset=utf-8');
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/status' && req.method === 'GET') {
      res.end(JSON.stringify({ok: true, ports: [PORT, MOCK_PORT], data: DATA, switches, turns, handoffCount, importance: importance.summary(), soul: soul.statusAll(), e2eDay}, null, 2));
      return;
    }
    // ---- 端到端联调端点 ----
    if (url.pathname === '/e2e/day' && req.method === 'POST') {
      let body = ''; for await (const c of req) body += c;
      const {day} = JSON.parse(body || '{}');
      const result = startDay(day);
      res.end(JSON.stringify({ok: true, ...result, snapshot: e2eSnapshot()}, null, 2)); return;
    }
    if (url.pathname === '/e2e/dlc' && req.method === 'POST') {
      let body = ''; for await (const c of req) body += c;
      const state = JSON.parse(body || '{}');
      writeDlc(state);
      log('INFO', 'e2e dlc updated: ' + JSON.stringify(state));
      res.end(JSON.stringify({ok: true, dlc: readDlc(), probe: proactiveSend('[FAKE] DLC 变更后主动探测')}, null, 2)); return;
    }
    if (url.pathname === '/e2e/snapshot' && req.method === 'GET') {
      res.end(JSON.stringify({ok: true, ...e2eSnapshot()}, null, 2)); return;
    }
    if (url.pathname === '/chat' && req.method === 'POST') {
      let body = ''; for await (const c of req) body += c;
      const {text, speakerId} = JSON.parse(body || '{}');
      if (!text) { res.writeHead(400).end(JSON.stringify({error: 'text required'})); return; }
      res.end(JSON.stringify({ok: true, turn: await handleChat(text, speakerId)}));
      return;
    }
    if (url.pathname === '/report' && req.method === 'GET') {
      const errs = readFileSync(eventsFile, 'utf8').trim().split('\n').filter(l => l.includes('"ERROR"')).map(l => JSON.parse(l));
      res.end(JSON.stringify({ok: true, turns, handoffCount, observations, importance: importance.summary(), soul: soul.statusAll(), handoff: handoff.loadAll(), errors: errs}, null, 2));
      return;
    }
    res.writeHead(404).end(JSON.stringify({error: 'not found'}));
  } catch (error) { log('ERROR', 'control: ' + error.message); res.writeHead(500).end(JSON.stringify({error: error.message})); }
});

mockServer.listen(MOCK_PORT, '127.0.0.1', () => {
  control.listen(PORT, '127.0.0.1', () => {
    console.log(`SANDBOX READY control=127.0.0.1:${PORT} mock=127.0.0.1:${MOCK_PORT}`);
    console.log('data=' + DATA + ' (no production paths)');
  });
});
process.on('SIGTERM', () => { log('INFO', 'sandbox stopped'); mockServer.close(); control.close(); process.exit(0); });
