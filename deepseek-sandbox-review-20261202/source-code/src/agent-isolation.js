/**
 * 子 Agent 隔离底层：短期工作区、长期记忆候选、审核、工具层硬拦截。
 * 设计要点：
 *  - 纯逻辑 + 依赖注入（fs / now），可离线单测，不碰 DSH、不调模型。
 *  - agent key 用独立命名空间 agent:<id>-<runId>，与 private:/group: 完全隔离。
 *  - agent:<id> 永不直接写 memory-hub 原文，只能提交 pending 候选，主控审核后转正。
 *  - 默认关闭：调用方（index.js）用 settings.agentIsolation.enabled 控制是否接线。
 */
import {randomUUID} from 'node:crypto';

export const AGENT_KEY_RE = /^agent:([a-z0-9_-]{1,40})-([a-z0-9]{1,24})$/i;
export function parseAgentKey(key) {
  const m = AGENT_KEY_RE.exec(String(key || ''));
  return m ? {agentId: m[1], runId: m[2], key: String(key)} : null;
}
export function isAgentKey(key) { return !!parseAgentKey(key); }

/** 工具层白名单：子 Agent 仅可调用的纯读工具 + 提交接口。
 * organ_memory_v2_recall/_detail 读取时会写 hits 命中状态，属写副作用，移出白名单直接拦截。 */
export const AGENT_ALLOW_TOOLS = new Set([
  'bridge_context',
  'bridge_memory_submit', 'bridge_memory_candidates',
]);
/** 子 Agent 各工具允许的动作白名单（空数组 = 只读工具，不要求动作）。 */
export const AGENT_TOOL_ACTIONS = {
  bridge_context: ['list', 'get'],
  bridge_memory_candidates: ['list'],
  bridge_memory_submit: [],
};

const normAction = (s) => String(s ?? '').trim().normalize('NFKC').toLowerCase();

/**
 * 工具层硬拦截判定（供 operation-policy.check() 调用）。
 * 会话白名单优先：meta.chatKey 已在主控会话登记表中即放行；否则一律按子 Agent 拦截。
 * 动作参数先 trim + NFKC 规范化再比对。返回 {allow:boolean, reason:string}。
 */
export function agentWriteVerdict(meta = {}, args = {}, {isMainSession} = {}) {
  const chatKey = String(meta.chatKey || meta.chat || '');
  if (typeof isMainSession === 'function' && isMainSession(chatKey)) return {allow: true, reason: 'main-session'};
  const name = String(args.toolName || args.name || '').trim().normalize('NFKC');
  const action = normAction(args.action);
  // 提交候选专用通道。
  if (name === 'bridge_memory_submit') return {allow: true, reason: 'submit-channel'};
  if (!AGENT_ALLOW_TOOLS.has(name)) return {allow: false, reason: 'agent-tool-not-allowlisted: ' + name};
  const allowActions = AGENT_TOOL_ACTIONS[name];
  if (Array.isArray(allowActions) && allowActions.length && !allowActions.includes(action)) return {allow: false, reason: 'agent-action-not-allowlisted: ' + name + ':' + action};
  // outfit 分支会落盘更新共享服装状态（写副作用），子 Agent 禁止读取该 topic。
  if (name === 'bridge_context' && Array.isArray(args.topics) && args.topics.map(t => normAction(t)).includes('outfit')) return {allow: false, reason: 'agent-outfit-write-denied'};
  return {allow: true, reason: 'agent-read-allowed'};
}

/**
 * 短期工作区：每个 agent:<id>-<runId> 独立目录，不进 memory-hub。
 * 30 分钟无活动即过期；release 立即移除登记（不删磁盘文件，留审计）。
 */
export function createAgentWorkspaces({fs, root, now = () => Date.now(), ttlMs = 30 * 60 * 1000, log = () => {}} = {}) {
  if (!fs || typeof fs.mkdirSync !== 'function') throw Error('agent workspaces 需要注入 fs（含 mkdirSync/appendFileSync）');
  const F = fs;
  const live = new Map(); // key -> {agentId, runId, dir, workFile, lastAt, createdAt}
  const dirFor = (key) => {
    const p = parseAgentKey(key); if (!p) return null;
    return {dir: root + '/' + 'agent-' + p.agentId + '-' + p.runId, ...p};
  };
  function acquire(key) {
    const info = dirFor(key); if (!info) throw Error('无效的子 Agent 标识');
    const t = now(); let rec = live.get(key);
    if (rec && t - rec.lastAt > ttlMs) { live.delete(key); rec = null; log('agent workspace expired: ' + key); }
    if (!rec) {
      F.mkdirSync(info.dir, {recursive: true});
      rec = {agentId: info.agentId, runId: info.runId, dir: info.dir, workFile: info.dir + '/work-memory.jsonl', lastAt: t, createdAt: t};
      live.set(key, rec); log('agent workspace acquired: ' + key);
    } else rec.lastAt = t;
    return {...rec};
  }
  function touch(key) { const rec = live.get(key); if (rec) rec.lastAt = now(); return !!rec; }
  function release(key) { const had = live.delete(key); if (had) log('agent workspace released: ' + key); return had; }
  function sweep() { const t = now(); let n = 0; for (const [key, rec] of live) if (t - rec.lastAt > ttlMs) { live.delete(key); n++; log('agent workspace swept: ' + key); } return n; }
  function active() { return [...live.entries()].map(([key, rec]) => ({key, ...rec})); }
  function appendWork(key, entry) {
    const rec = live.get(key); if (!rec) return false;
    F.appendFileSync(rec.workFile, JSON.stringify({at: now(), ...entry}) + '\n'); rec.lastAt = now(); return true;
  }
  return {acquire, touch, release, sweep, active, appendWork, dirFor, live};
}

/** 子 Agent 提交的候选：强制 pending + confirmed:false + source.type='agent'。 */
export function makeAgentCandidate({agentId, text, reason = '', now = () => Date.now(), id} = {}) {
  const aid = String(agentId || '');
  if (!aid) throw Error('缺少 agentId，不能提交记忆候选');
  const body = String(text || '').trim().slice(0, 1000);
  if (body.length < 2) throw Error('候选内容为空');
  const t = now();
  return {
    id: id || randomUUID(), kind: 'pending', proposedKind: 'fact',
    text: body, confirmed: false, pinned: false,
    source: {type: 'agent', agentId: aid, observedAt: t},
    reviewReason: String(reason || '').slice(0, 180),
    createdAt: t, updatedAt: t,
  };
}

/**
 * 安全底线：候选内容命中这些语义时不能由主控自动转正，必须号主本人确认。
 * 覆盖"改核心权限 / 真实副作用"两类：权限、授权、白名单、号主、支付/发送、配置与文件操作、凭据。
 */
export const REVIEW_SAFETY_RE = /权限|授权|白名单|号主|owner|管理员|增删|拉黑|转账|付款|支付|发送给|删除|清空|覆盖|系统提示|settings|配置|密钥|密码|secret|token|api[_\s-]?key|D:\\|C:\\/i;

/**
 * 主控审核（审核权归小鱼主控，不再限定号主）：
 *  - 主控 = 任何非子 Agent 的正常会话；子 Agent（agent: 前缀 / 带 agentId）不能自审。
 *  - approve=true 且不触碰安全底线 → confirmed:true + source.type='agent-approved' + approvedBy='main'
 *  - approve=true 但触碰安全底线 → 保持 pending，标 reviewReason，返回 needsOwner:true（等号主确认）
 *  - approve=false → item 置 null（调用方移除）
 * 返回 {item, needsOwner}：item 为 null 表示拒绝；needsOwner=true 表示待号主确认。
 */
export function reviewAgentCandidate({item, approve, meta, ownerIds = [], note = '', now = () => Date.now()} = {}) {
  const key = String(meta?.key || '');
  if (isAgentKey(key) || meta?.agentId) throw Error('子 Agent 不能审核自己的记忆候选，只有主控（小鱼）可以审');
  if (!item || item.kind !== 'pending' || item.source?.type !== 'agent') throw Error('只能审核待定的 agent 候选');
  if (approve !== true) return {item: null, needsOwner: false};
  // 号主私聊本身就是"号主在场确认"的场域；其他会话（群聊、非号主私聊）触碰底线才转人工。
  const isOwnerPrivate = /^private:\d{5,20}$/.test(key) && ownerIds.map(String).includes(key.slice(8));
  if (!isOwnerPrivate && REVIEW_SAFETY_RE.test(String(item.text || ''))) {
    return {
      item: {...item, reviewReason: '触碰安全底线（权限/发送/配置等），需号主私聊确认后才能转正', updatedAt: now()},
      needsOwner: true,
    };
  }
  const t = now();
  return {
    item: {...item, kind: item.proposedKind === 'preference' ? 'preference' : 'fact', confirmed: true,
      source: {...item.source, type: 'agent-approved', approvedBy: 'main'}, reviewReason: '', updatedAt: t},
    needsOwner: false,
  };
}
