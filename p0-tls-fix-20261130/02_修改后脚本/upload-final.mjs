import fs from 'node:fs';
import https from 'node:https';
import crypto from 'node:crypto';
if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
  console.error('TLS_PREFLIGHT_FAIL: NODE_TLS_REJECT_UNAUTHORIZED=0 is forbidden');
  process.exit(1);
}
const token = process.env.GH_TOKEN || '';
if (!token) {
  console.error('NO_TOKEN');
  process.exit(1);
}
const repo = 'Leon380265/iT-', branch = 'main';
const ROOT = 'D:\\iT\\p0-review-supplement-20261130';
const files = [
  { local: ROOT + '\\99_工具与机读\\上传回读结果.json', repoPath: 'p0-review-supplement-20261130/99_工具与机读/上传回读结果.json' },
  { local: ROOT + '\\99_工具与机读\\verify.mjs', repoPath: 'p0-review-supplement-20261130/99_工具与机读/verify.mjs' }
];
const gitBlob = b => crypto.createHash('sha1').update(Buffer.concat([Buffer.from('blob ' + b.length + '\0'), b])).digest('hex');
function api(method, p, body) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const req = https.request({ hostname: 'api.github.com', path: p, method, headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'p0-supplement', 'X-GitHub-Api-Version': '2022-11-28', ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}) } }, (res) => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', e => resolve({ status: 'ERR', body: String(e.message) }));
    if (data) req.write(data); req.end();
  });
}
for (const f of files) {
  const buf = fs.readFileSync(f.local);
  const p = '/repos/' + repo + '/contents/' + f.repoPath.split('/').map(encodeURIComponent).join('/') + '?ref=' + branch;
  const g = await api('GET', p);
  let sha = null;
  if (g.status === 200) { try { sha = JSON.parse(g.body).sha; } catch {} }
  if (sha === gitBlob(buf)) { console.log('SKIP ' + f.repoPath); continue; }
  const put = await api('PUT', '/repos/' + repo + '/contents/' + f.repoPath.split('/').map(encodeURIComponent).join('/'), { message: 'P0 复核资料补齐：' + f.repoPath, content: buf.toString('base64'), branch, ...(sha ? { sha } : {}) });
  console.log('PUT ' + f.repoPath + ' status=' + put.status);
  const back = await api('GET', p);
  let equal = false;
  if (back.status === 200) equal = Buffer.from((JSON.parse(back.body).content || '').replace(/\s/g, ''), 'base64').equals(buf);
  console.log('  API back equal=' + equal);
}
