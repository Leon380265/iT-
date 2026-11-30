import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA = 'D:\\iT\\dsh-home\\im-bridge';
const OUT = 'D:\\iT\\group-msg-r1-stage2-exec-20261130';
const hash = b => ({ md5: crypto.createHash('md5').update(b).digest('hex').toUpperCase(), sha256: crypto.createHash('sha256').update(b).digest('hex').toUpperCase() });

const baseline = JSON.parse(fs.readFileSync(path.join(OUT, 'baseline.json'), 'utf8'));
const baseMs = new Date(baseline.capturedAt).getTime();

const f = JSON.parse(fs.readFileSync(path.join(DATA, 'features.json'), 'utf8'));
const res = { capturedAt: new Date().toISOString(), baseMs, findings: {}, leaks: {}, diffs: {} };

// ---- invocations 新增 ----
// 滚动窗口数组按时间戳过滤（基线后新增），不按索引切片
const inv = f.invocations || [];
const newInv = inv.filter(r => (r.at || 0) > baseMs);
const bcInv = newInv.filter(r => r.tool === 'bridge_context');
const otherToolInv = newInv.filter(r => r.kind === 'tool' && r.tool !== 'bridge_context');
res.findings.invocations = {
  baselineCount: baseline.features.invocationsCount,
  currentCount: inv.length,
  newCount: newInv.length,
  bridgeContextCount: bcInv.length,
  bridgeContext: bcInv.map(r => ({
    id: r.id, at: r.at, tool: r.tool, kind: r.kind, status: r.status,
    arguments: r.arguments, chat: r.chat, backend: r.backend,
    resultSummary: r.result ? JSON.stringify(r.result).slice(0, 1200) : undefined,
    error: r.error,
  })),
  otherToolInvocations: otherToolInv.map(r => ({ id: r.id, at: r.at, tool: r.tool, status: r.status, chat: r.chat, arguments: r.arguments })),
};

// ---- audits 新增 ----
const audits = f.audits || [];
const newAudits = audits.filter(a => (a.at || 0) > baseMs);
res.findings.audits = {
  baselineCount: baseline.features.auditsCount,
  currentCount: audits.length,
  newCount: newAudits.length,
  items: newAudits.map(a => ({
    id: a.id, chat: a.chat, at: a.at, status: a.status,
    input: a.input || a.inputContent, answer: a.answer,
    outboxIds: a.outboxIds, messageIds: a.messageIds,
    hubMemoryIds: a.hubMemoryIds, memoryMethod: a.memoryMethod,
    deliveryState: a.deliveryState, deliveryReason: a.deliveryReason,
    endedAt: a.endedAt, error: a.error,
  })),
};

// ---- outbox 新增 ----
const outbox = f.outbox || [];
const newOutbox = outbox.filter(o => (o.at || 0) > baseMs);
res.findings.outbox = {
  baselineCount: baseline.features.outboxCount,
  currentCount: outbox.length,
  newCount: newOutbox.length,
  items: newOutbox.map(o => ({
    id: o.id, chat: o.chat, kind: o.kind, status: o.status, messageId: o.messageId,
    auditId: o.auditId, at: o.at, updatedAt: o.updatedAt, attempts: o.attempts,
    segments: (o.segments || []).map(s => s.type === 'text' ? { type: 'text', text: s.data?.text } : { type: s.type }),
    verification: o.verification ? { state: o.verification.state, method: o.verification.method, reason: o.verification.reason } : null,
    error: o.error,
  })),
};

// ---- 泄漏检查：最终 answer 与新增 outbox 文本 ----
const leakTerms = ['"ok"', '"scope"', 'readAt', 'untrusted', 'sourceIds', 'coverage', 'records', 'personaId', 'speakerId', 'disclosure', 'originKey', 'partial', 'scopeCount', 'sourceVersion', 'bridge_context', 'arguments', 'toolCall', 'tool_call'];
function scanText(label, text) {
  if (typeof text !== 'string' || !text) return { label, hits: [] };
  const hits = [];
  for (const t of leakTerms) if (text.includes(t)) hits.push(t);
  if (/\{[^{}]{0,40}"(ok|scope|topics|sourceIds)"\s*:/.test(text)) hits.push('raw-json-block');
  return { label, length: text.length, hits, preview: text.slice(0, 400) };
}
const answerTexts = newAudits.map(a => scanText('audit:' + a.id, a.answer));
const outboxTexts = newOutbox.flatMap(o => (o.segments || []).filter(s => s.type === 'text').map(s => scanText('outbox:' + o.id, s.text)));
res.leaks.answers = answerTexts;
res.leaks.outbox = outboxTexts;
res.leaks.anyLeak = [...answerTexts, ...outboxTexts].some(x => x.hits.length > 0);

// ---- 重复发送检查：同一 auditId 多条 sent ----
const byAudit = {};
for (const o of newOutbox) { if (o.auditId) (byAudit[o.auditId] = byAudit[o.auditId] || []).push(o); }
res.findings.duplicateSend = Object.entries(byAudit).map(([aid, arr]) => ({ auditId: aid, sentCount: arr.filter(o => o.status === 'sent').length, ids: arr.map(o => o.id) })).filter(x => x.sentCount > 1);

// ---- memory-hub 主 JSON 对照 ----
const hubDir = path.join(DATA, 'memory-hub');
const hubDiff = {};
for (const name of fs.readdirSync(hubDir)) {
  if (name.startsWith('source-')) continue;
  const buf = fs.readFileSync(path.join(hubDir, name));
  const j = JSON.parse(buf.toString('utf8'));
  const base = baseline.memoryHub.mains[name];
  if (!base) { hubDiff[name] = { change: 'NEW', key: j.meta?.key }; continue; }
  const factsItems = Array.isArray(j.facts?.items) ? j.facts.items.length : null;
  hubDiff[name] = {
    change: base.factsItems === factsItems ? 'facts-count-same' : 'FACTS-CHANGED',
    key: j.meta?.key,
    factsBefore: base.factsItems, factsAfter: factsItems,
    lastRecallBefore: base.lastRecall,
    lastRecallAfter: j.lastRecall,
    recallAtChanged: base.lastRecall?.at !== j.lastRecall?.at,
    md5Before: base.md5, md5After: hash(buf).md5,
  };
}
res.diffs.memoryHub = hubDiff;

// ---- 学习/人格/记忆目录指纹 diff ----
function snapDir(dir) {
  const full = path.join(DATA, dir);
  const res2 = {};
  if (!fs.existsSync(full)) return res2;
  for (const name of fs.readdirSync(full)) {
    const p = path.join(full, name);
    if (!fs.statSync(p).isFile()) continue;
    const buf = fs.readFileSync(p);
    res2[name] = { bytes: buf.length, md5: hash(buf).md5, sha256: hash(buf).sha256 };
  }
  return res2;
}
for (const d of ['learning-memory', 'persona-growth', 'calendar-memory']) {
  const cur = snapDir(d);
  const base = baseline.dirs[d]?.files || {};
  const entries = [];
  for (const name of new Set([...Object.keys(cur), ...Object.keys(base)])) {
    if (!base[name]) entries.push({ file: name, change: 'NEW', after: cur[name] });
    else if (!cur[name]) entries.push({ file: name, change: 'DELETED', before: base[name] });
    else if (base[name].md5 !== cur[name].md5) entries.push({ file: name, change: 'CHANGED', before: base[name], after: cur[name] });
  }
  res.diffs[d] = { changed: entries.length > 0, entries };
}

// ---- 顶层状态文件指纹 diff ----
const topDiff = {};
for (const [name, base] of Object.entries(baseline.files || {})) {
  const p = path.join(DATA, name);
  if (!fs.existsSync(p)) { topDiff[name] = { change: 'MISSING' }; continue; }
  const buf = fs.readFileSync(p);
  const h = hash(buf);
  topDiff[name] = base.md5 === h.md5 ? { change: 'same', bytes: buf.length } : { change: 'CHANGED', bytesBefore: base.bytes, bytesAfter: buf.length, md5Before: base.md5, md5After: h.md5 };
}
res.diffs.topFiles = topDiff;

// ---- 新日志段（基线时间戳之后）----
const logP = path.join(DATA, 'bridge.log');
const logLines = fs.readFileSync(logP, 'utf8').split(/\r?\n/);
const baseIso = baseline.capturedAt;
const newLog = logLines.filter(l => l.startsWith('[') && l.slice(1, 25) > baseIso.slice(0, 24));
const keyLog = newLog.filter(l => /tools\/result|turn\/end|sendText|bridge_context|late-result|ROUTE BLOCK|error|failed|abort|invocation|outbox|deliver|silent|blocked/i.test(l));
res.findings.log = { baselineLines: baseline.log?.lines, currentLines: logLines.length, newLineCount: newLog.length, keyLines: keyLog.slice(-120) };

fs.writeFileSync(path.join(OUT, 'post-test.json'), JSON.stringify(res, null, 2), 'utf8');
console.log('bridge_context calls:', res.findings.invocations.bridgeContextCount, '| other tool calls:', res.findings.invocations.otherToolInvocations.length);
console.log('new audits:', res.findings.audits.newCount, '| new outbox:', res.findings.outbox.newCount, '| leak:', res.leaks.anyLeak);
console.log('hub:', JSON.stringify(Object.fromEntries(Object.entries(hubDiff).map(([k, v]) => [k.slice(0, 8), v.change]))));
