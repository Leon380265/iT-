import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA = 'D:\\iT\\dsh-home\\im-bridge';
const OUT = 'D:\\iT\\group-msg-r1-stage2-exec-20261130';
const hash = b => ({ md5: crypto.createHash('md5').update(b).digest('hex').toUpperCase(), sha256: crypto.createHash('sha256').update(b).digest('hex').toUpperCase() });

function fileFinger(rel) {
  const p = path.join(DATA, rel);
  if (!fs.existsSync(p)) return { exists: false };
  const st = fs.statSync(p);
  const buf = fs.readFileSync(p);
  const h = hash(buf);
  return { exists: true, rel, bytes: st.size, mtime: st.mtime.toISOString(), md5: h.md5, sha256: h.sha256 };
}

const snapshot = { capturedAt: new Date().toISOString(), phase: 'before', dataDir: DATA, files: {}, dirs: {}, features: {}, memoryHub: {} };

// 顶层关键状态/日志文件
const topFiles = ['features.json','state.json','bridge.log','memories.json','messages.json','friends.json','settings.json','life-execution.json','usage.json','expression-learning.json','website-reading.json','qzone-social.json','friends.json','qq-media-refs.json','phone-endpoint.json'];
for (const f of topFiles) snapshot.files[f] = fileFinger(f);

// 记忆/人格/学习目录全量指纹
function snapDir(dir) {
  const full = path.join(DATA, dir);
  const res = { exists: fs.existsSync(full), files: {}, totalBytes: 0, count: 0 };
  if (!res.exists) return res;
  for (const name of fs.readdirSync(full)) {
    const p = path.join(full, name);
    if (!fs.statSync(p).isFile()) continue;
    const buf = fs.readFileSync(p);
    const h = hash(buf);
    res.files[name] = { bytes: buf.length, mtime: fs.statSync(p).mtime.toISOString(), md5: h.md5, sha256: h.sha256 };
    res.totalBytes += buf.length; res.count++;
  }
  return res;
}
for (const d of ['learning-memory','persona-growth','calendar-memory']) snapshot.dirs[d] = snapDir(d);

// memory-hub：主 JSON 详记 + source-* 片段只记计数/总字节
const hubDir = path.join(DATA, 'memory-hub');
const hub = { mains: {}, sources: { count: 0, totalBytes: 0 } };
for (const name of fs.readdirSync(hubDir)) {
  const p = path.join(hubDir, name);
  if (!fs.statSync(p).isFile()) continue;
  const buf = fs.readFileSync(p);
  if (name.startsWith('source-')) { hub.sources.count++; hub.sources.totalBytes += buf.length; continue; }
  let parsed = null;
  try { parsed = JSON.parse(buf.toString('utf8')); } catch {}
  const h = hash(buf);
  hub.mains[name] = {
    bytes: buf.length, md5: h.md5, sha256: h.sha256, mtime: fs.statSync(p).mtime.toISOString(),
    key: parsed?.meta?.key ?? null,
    factsItems: Array.isArray(parsed?.facts?.items) ? parsed.facts.items.length : null,
    viewsKeys: parsed?.views ? Object.keys(parsed.views).length : null,
    sourceVersion: parsed?.sourceVersion ?? null,
    lastRecall: parsed?.lastRecall ?? null,
  };
}
snapshot.memoryHub = hub;

// features.json 摘要（只读）
try {
  const f = JSON.parse(fs.readFileSync(path.join(DATA, 'features.json'), 'utf8'));
  const tail = (arr, n) => (Array.isArray(arr) ? arr.slice(-n) : []).map(j => ({
    id: j.id, chat: j.chat, accountId: j.accountId, status: j.status, kind: j.kind,
    messageId: j.messageId, deliveryKey: j.deliveryKey,
    segments: Array.isArray(j.segments) ? j.segments.map(s => s.type === 'text' ? { type: 'text', text: String(s.data?.text ?? '').slice(0, 300) } : { type: s.type }) : null,
    createdAt: j.createdAt, sentAt: j.sentAt, endedAt: j.endedAt,
  }));
  snapshot.features = {
    outboxCount: (f.outbox || []).length,
    inboxCount: (f.inbox || []).length,
    auditsCount: (f.audits || []).length,
    invocationsCount: (f.invocations || []).length,
    mediaTasksOpen: (f.mediaTasks || []).filter(t => !['completed','cancelled','failed'].includes(t.status)).length,
    modelRoutes: f.modelRoutes || null,
    outboxTail: tail(f.outbox, 5),
    auditsTail: tail(f.audits, 5).map(a => ({ ...a, answer: (f.audits.find(x => x.id === a.id)?.answer ?? '')?.slice(0, 300), status: a.status })),
    inboxTail: tail(f.inbox, 3),
  };
} catch (e) { snapshot.features = { error: String(e.message) }; }

// bridge.log 行数/字节/尾部时间戳
const logP = path.join(DATA, 'bridge.log');
if (fs.existsSync(logP)) {
  const buf = fs.readFileSync(logP);
  const text = buf.toString('utf8');
  const lines = text.split(/\r?\n/);
  snapshot.log = { bytes: buf.length, lines: lines.length, lastLines: lines.slice(-3).map(l => l.slice(0, 300)) };
}

fs.writeFileSync(path.join(OUT, 'baseline.json'), JSON.stringify(snapshot, null, 2), 'utf8');
console.log('baseline written', snapshot.log?.lines, 'lines; outbox', snapshot.features.outboxCount, 'audits', snapshot.features.auditsCount, 'invocations', snapshot.features.invocationsCount);
