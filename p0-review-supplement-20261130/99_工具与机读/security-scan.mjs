import fs from 'node:fs';
import path from 'node:path';

const ROOT = 'D:\\iT\\p0-review-supplement-20261130';
const targets = [];
function walk(d) { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); const s = fs.statSync(p); if (s.isDirectory()) walk(p); else targets.push(p); } }
walk(ROOT);

const rules = [
  { id: 'openai_sk', re: /\bsk-[A-Za-z0-9]{16,}\b/g, level: 'SECRET' },
  { id: 'gh_pat', re: /\b(ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{30,})\b/g, level: 'SECRET' },
  { id: 'aws_ak', re: /\bAKIA[0-9A-Z]{16}\b/g, level: 'SECRET' },
  { id: 'bearer_long', re: /Bearer\s+[A-Za-z0-9\-\._~]{24,}/g, level: 'SECRET' },
  { id: 'assign_secret', re: /(api[_-]?key|apikey|secret|password|passwd|access[_-]?token|auth[_-]?token)\s*[:=]\s*['"][^'"\s]{12,}['"]/gi, level: 'SECRET' },
  { id: 'qq_number', re: /\b(3042249573|2802653820)\b/g, level: 'PII' },
  { id: 'phone_cn', re: /\b1[3-9]\d{9}\b/g, level: 'PII' },
  { id: 'id_card', re: /\b\d{17}[\dXx]\b/g, level: 'PII' },
  { id: 'private_key_block', re: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/g, level: 'SECRET' },
  { id: 'chat_marker', re: /(内心OS|主人|号主|QQ私聊|private:\d{6,})/g, level: 'CHAT' }
];

const rows = [];
for (const t of targets) {
  const rel = path.relative(ROOT, t).split(path.sep).join('/');
  if (rel.startsWith('99_工具与机读')) continue;
  const buf = fs.readFileSync(t);
  if (buf.length > 2 * 1024 * 1024) { rows.push({ rel, bytes: buf.length, skipped: 'TOO_LARGE' }); continue; }
  const txt = buf.toString('utf8');
  const hits = [];
  for (const r of rules) {
    const m = txt.match(r.re);
    if (m && m.length) hits.push({ rule: r.id, level: r.level, count: m.length, sample: m[0].slice(0, 12) + (m[0].length > 12 ? '…' : '') });
  }
  rows.push({ rel, bytes: buf.length, hits });
}

const summary = { SECRET: [], PII: [], CHAT: [] };
for (const r of rows) for (const h of r.hits || []) summary[h.level].push({ rel: r.rel, rule: h.rule, count: h.count });

fs.writeFileSync(ROOT + '\\99_工具与机读\\安全扫描结果.json', JSON.stringify({ scannedAt: new Date().toISOString(), totalFiles: rows.length, summary, rows }, null, 2), 'utf8');
console.log('scanned=' + rows.length);
for (const k of Object.keys(summary)) console.log(k + '=' + summary[k].length);
console.log('SECRET files: ' + [...new Set(summary.SECRET.map(x => x.rel))].join(' | '));
console.log('PII files: ' + [...new Set(summary.PII.map(x => x.rel))].join(' | '));
console.log('CHAT files: ' + [...new Set(summary.CHAT.map(x => x.rel))].join(' | '));
