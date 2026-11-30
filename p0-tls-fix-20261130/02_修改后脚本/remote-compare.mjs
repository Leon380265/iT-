import fs from 'node:fs';
import https from 'node:https';

if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
  console.error('TLS_PREFLIGHT_FAIL: NODE_TLS_REJECT_UNAUTHORIZED=0 is forbidden');
  process.exit(1);
}
const ROOT = 'D:\\iT\\p0-review-supplement-20261130';
const token = process.env.GH_TOKEN || '';
if (!token) { console.log('NO_TOKEN'); process.exit(1); }
const repo = 'Leon380265/iT-';
const branch = 'main';
const manifest = JSON.parse(fs.readFileSync(ROOT + '\\99_工具与机读\\文件指纹清单.json', 'utf8'));

function api(path) {
  return new Promise((resolve) => {
    const enc = path.split('/').map(encodeURIComponent).join('/');
    const req = https.request({ hostname: 'api.github.com', path: '/repos/' + repo + '/contents/' + enc + '?ref=' + branch, method: 'GET',
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'p0-supplement', 'X-GitHub-Api-Version': '2022-11-28' } }, (res) => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', e => resolve({ status: 'ERR', body: String(e.message) }));
    req.end();
  });
}

const results = [];
const queue = manifest.items.filter(x => x.repo && x.exists && !x.isDir);
let cursor = 0;
async function worker() {
  while (cursor < queue.length) {
    const it = queue[cursor++];
    let r = await api(it.repo);
    if (r.status === 'ERR' || r.status === 403) { await new Promise(x => setTimeout(x, 2000)); r = await api(it.repo); }
    let status = 'ABSENT', remoteSha = null, remoteSize = null;
    if (r.status === 200) {
      const j = JSON.parse(r.body);
      remoteSha = j.sha; remoteSize = j.size;
      status = (j.size === it.bytes && j.sha === it.gitBlobSha) ? 'MATCH' : 'MISMATCH';
    } else if (r.status === 404) status = 'ABSENT';
    else status = 'HTTP_' + r.status;
    results.push({ id: it.id, repo: it.repo, localBytes: it.bytes, localGitBlob: it.gitBlobSha, remoteSha, remoteSize, status });
    if (status === 'MISMATCH') console.log('MISMATCH ' + it.id + ' ' + it.repo + ' local=' + it.bytes + '/' + it.gitBlobSha + ' remote=' + remoteSize + '/' + remoteSha);
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
const summary = {};
for (const r of results) summary[r.status] = (summary[r.status] || 0) + 1;
results.sort((a, b) => a.id.localeCompare(b.id));
fs.writeFileSync(ROOT + '\\99_工具与机读\\远端比对结果.json', JSON.stringify({ checkedAt: new Date().toISOString(), branch, summary, results }, null, 2), 'utf8');
console.log('checked=' + results.length + ' summary=' + JSON.stringify(summary));
