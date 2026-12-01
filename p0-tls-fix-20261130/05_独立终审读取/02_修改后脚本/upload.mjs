import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import crypto from 'node:crypto';

if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
  console.error('TLS_PREFLIGHT_FAIL: NODE_TLS_REJECT_UNAUTHORIZED=0 is forbidden');
  process.exit(1);
}
const token = process.env.GH_TOKEN || '';
if (!token) { console.log('NO_TOKEN'); process.exit(1); }
const repo = 'Leon380265/iT-';
const branch = 'main';
const ROOT = 'D:\\iT\\p0-review-supplement-20261130';
const PACK = 'p0-review-supplement-20261130';

function walk(d, base, acc) {
  for (const n of fs.readdirSync(d)) {
    const p = path.join(d, n); const s = fs.statSync(p);
    if (s.isDirectory()) walk(p, base, acc); else acc.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return acc;
}

const skipPrefix = ['99_工具与机读/docs-src/', '99_工具与机读/table-'];
const skipExact = new Set(['99_工具与机读/assemble.mjs', '99_工具与机读/gen-tables.mjs', '99_工具与机读/build-baseline.mjs']);
const list = walk(ROOT, ROOT, []).filter(rel => !skipPrefix.some(p => rel.startsWith(p)) && !skipExact.has(rel));
// 只保留 99 目录中的核验类文件
const keep99 = ['99_工具与机读/文件指纹清单.json', '99_工具与机读/远端比对结果.json', '99_工具与机读/安全扫描结果.json', '99_工具与机读/build-manifest.mjs', '99_工具与机读/remote-compare.mjs', '99_工具与机读/security-scan.mjs'];
const finalList = list.filter(rel => !rel.startsWith('99_工具与机读/') || keep99.includes(rel));

const extra = [
  { local: 'D:\\iT\\group-msg-r1-stage2-exec-20261130\\baseline-snapshot.mjs', repoPath: 'group-msg-r1-stage2-exec-20261130/baseline-snapshot.mjs' },
  { local: 'D:\\iT\\group-msg-r1-stage2-exec-20261130\\post-test-audit.mjs', repoPath: 'group-msg-r1-stage2-exec-20261130/post-test-audit.mjs' }
];

const items = finalList.map(rel => ({ local: path.join(ROOT, rel.split('/').join(path.sep)), repoPath: PACK + '/' + rel })).concat(extra);

function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex').toUpperCase(); }
function md5(buf) { return crypto.createHash('md5').update(buf).digest('hex').toUpperCase(); }
function gitBlob(buf) { return crypto.createHash('sha1').update(Buffer.concat([Buffer.from('blob ' + buf.length + '\0'), buf])).digest('hex'); }

function api(method, p, body) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const req = https.request({ hostname: 'api.github.com', path: p, method,
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'p0-supplement', 'X-GitHub-Api-Version': '2022-11-28',
        ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}) } }, (res) => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', e => resolve({ status: 'ERR', body: String(e.message) }));
    if (data) req.write(data); req.end();
  });
}
function rawGet(repoPath) {
  return new Promise((resolve) => {
    const enc = repoPath.split('/').map(encodeURIComponent).join('/');
    https.get('https://raw.githubusercontent.com/' + repo + '/' + branch + '/' + enc, { headers: { 'User-Agent': 'p0-supplement' } }, (res) => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, buf: Buffer.concat(chunks) }));
    }).on('error', e => resolve({ status: 'ERR', buf: Buffer.from(String(e.message)) }));
  });
}

const results = [];
for (const it of items) {
  const buf = fs.readFileSync(it.local);
  const apiPath = '/repos/' + repo + '/contents/' + it.repoPath.split('/').map(encodeURIComponent).join('/');
  let r = await api('GET', apiPath + '?ref=' + branch);
  let existing = null;
  if (r.status === 200) { try { existing = JSON.parse(r.body).sha; } catch {} }
  if (existing && existing === gitBlob(buf)) {
    results.push({ repoPath: it.repoPath, local: it.local, bytes: buf.length, md5: md5(buf), sha256: sha256(buf), gitBlob: gitBlob(buf), action: 'SKIP_IDENTICAL', blob: existing, apiEqual: true, rawEqual: null });
    console.log('SKIP(identical) ' + it.repoPath);
    continue;
  }
  const put = await api('PUT', apiPath, { message: 'P0 复核资料补齐：' + it.repoPath, content: buf.toString('base64'), branch, ...(existing ? { sha: existing } : {}) });
  if (put.status < 200 || put.status >= 300) {
    console.log('PUT_FAIL ' + it.repoPath + ' status=' + put.status + ' body=' + put.body.slice(0, 300));
    results.push({ repoPath: it.repoPath, local: it.local, bytes: buf.length, action: 'PUT_FAIL', status: put.status, error: put.body.slice(0, 300) });
    continue;
  }
  const pj = JSON.parse(put.body);
  const blobSha = pj.content?.sha || '';
  const commit = pj.commit?.sha || '';
  let apiEqual = false, apiSize = 0;
  const back = await api('GET', apiPath + '?ref=' + branch);
  if (back.status === 200) { const bj = JSON.parse(back.body); apiSize = bj.size; apiEqual = Buffer.from((bj.content || '').replace(/\s/g, ''), 'base64').equals(buf); }
  let raw = { status: 0, buf: Buffer.alloc(0) }, rawEqual = false;
  for (let i = 1; i <= 5 && !rawEqual; i++) { raw = await rawGet(it.repoPath); rawEqual = raw.buf.equals(buf); if (!rawEqual && i < 5) await new Promise(x => setTimeout(x, 10000)); }
  results.push({ repoPath: it.repoPath, local: it.local, bytes: buf.length, md5: md5(buf), sha256: sha256(buf), gitBlob: gitBlob(buf), action: 'UPLOAD', blob: blobSha, commit, apiSize, apiEqual, rawStatus: raw.status, rawBytes: raw.buf.length, rawEqual });
  console.log('UP ' + it.repoPath + ' bytes=' + buf.length + ' blob=' + blobSha.slice(0, 8) + ' apiEqual=' + apiEqual + ' rawEqual=' + rawEqual);
}

fs.writeFileSync(ROOT + '\\99_工具与机读\\上传结果.json', JSON.stringify({ uploadedAt: new Date().toISOString(), total: results.length, results }, null, 2), 'utf8');
const ok = results.filter(r => r.action === 'SKIP_IDENTICAL' || (r.action === 'UPLOAD' && r.apiEqual && r.rawEqual)).length;
console.log('SUMMARY ok=' + ok + '/' + results.length);
