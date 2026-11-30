import fs from 'node:fs';
import path from 'node:path';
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
const repo = 'Leon380265/iT-';
const branch = 'main';
const ROOT = 'D:\\iT\\p0-review-supplement-20261130';
const PACK = 'p0-review-supplement-20261130';

function walk(d, base, acc) {
  for (const n of fs.readdirSync(d)) {
    const p = path.join(d, n), s = fs.statSync(p);
    if (s.isDirectory()) walk(p, base, acc); else acc.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return acc;
}
const skipPrefix = ['99_工具与机读/docs-src/', '99_工具与机读/table-'];
const skipExact = new Set(['99_工具与机读/assemble.mjs', '99_工具与机读/gen-tables.mjs', '99_工具与机读/build-baseline.mjs', '99_工具与机读/patch-status.mjs', '99_工具与机读/upload.mjs', '99_工具与机读/verify.mjs', '99_工具与机读/上传结果.json', '99_工具与机读/上传回读结果.json']);
const list = walk(ROOT, ROOT, []).filter(rel => !skipPrefix.some(p => rel.startsWith(p)) && !skipExact.has(rel));
const keep99 = ['99_工具与机读/文件指纹清单.json', '99_工具与机读/远端比对结果.json', '99_工具与机读/安全扫描结果.json', '99_工具与机读/build-manifest.mjs', '99_工具与机读/remote-compare.mjs', '99_工具与机读/security-scan.mjs'];
const finalList = list.filter(rel => !rel.startsWith('99_工具与机读/') || keep99.includes(rel));
const extra = [
  { local: 'D:\\iT\\group-msg-r1-stage2-exec-20261130\\baseline-snapshot.mjs', repoPath: 'group-msg-r1-stage2-exec-20261130/baseline-snapshot.mjs' },
  { local: 'D:\\iT\\group-msg-r1-stage2-exec-20261130\\post-test-audit.mjs', repoPath: 'group-msg-r1-stage2-exec-20261130/post-test-audit.mjs' }
];
const items = finalList.map(rel => ({ local: path.join(ROOT, rel.split('/').join(path.sep)), repoPath: PACK + '/' + rel })).concat(extra);
if (!items.some(x => x.repoPath === PACK + '/08_上传回读验证记录.md') && fs.existsSync(ROOT + '\\08_上传回读验证记录.md')) items.push({ local: ROOT + '\\08_上传回读验证记录.md', repoPath: PACK + '/08_上传回读验证记录.md' });

const sha256 = b => crypto.createHash('sha256').update(b).digest('hex').toUpperCase();
const md5 = b => crypto.createHash('md5').update(b).digest('hex').toUpperCase();
const gitBlob = b => crypto.createHash('sha1').update(Buffer.concat([Buffer.from('blob ' + b.length + '\0'), b])).digest('hex');

function api(p) {
  return new Promise((resolve) => {
    const req = https.request({ hostname: 'api.github.com', path: p, method: 'GET',
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github.raw', 'User-Agent': 'p0-supplement', 'X-GitHub-Api-Version': '2022-11-28' } }, (res) => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, buf: Buffer.concat(chunks) }));
    });
    req.on('error', e => resolve({ status: 'ERR', buf: Buffer.from(String(e.message)) }));
    req.end();
  });
}
function getRaw(repoPath, bust) {
  return new Promise((resolve) => {
    const enc = repoPath.split('/').map(encodeURIComponent).join('/');
    const u = 'https://raw.githubusercontent.com/' + repo + '/' + branch + '/' + enc + (bust ? '?t=' + Date.now() + Math.random().toString(16).slice(2) : '');
    https.get(u, { headers: { 'User-Agent': 'p0-supplement', 'Cache-Control': 'no-cache' } }, (res) => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, buf: Buffer.concat(chunks) }));
    }).on('error', e => resolve({ status: 'ERR', buf: Buffer.from(String(e.message)) }));
  });
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

const results = [];
for (const it of items) {
  const local = fs.readFileSync(it.local);
  const apiPath = '/repos/' + repo + '/contents/' + it.repoPath.split('/').map(encodeURIComponent).join('/') + '?ref=' + branch;
  let a = await api(apiPath);
  let apiEqual = a.status === 200 && a.buf.equals(local);
  let apiStatus = a.status;
  let raw = await getRaw(it.repoPath, false);
  let rawEqual = raw.status === 200 && raw.buf.equals(local);
  let rawBust = null, rawBustEqual = null, rawStatus = raw.status;
  if (!rawEqual) {
    rawBust = await getRaw(it.repoPath, true);
    rawBustEqual = rawBust.status === 200 && rawBust.buf.equals(local);
    if (!rawBustEqual) { await sleep(3000); const again = await getRaw(it.repoPath, true); rawBustEqual = again.status === 200 && again.buf.equals(local); rawBust = again; }
  }
  results.push({ repoPath: it.repoPath, local: it.local, bytes: local.length, md5: md5(local), sha256: sha256(local), gitBlob: gitBlob(local),
    apiStatus, apiEqual, rawStatus, rawEqual, rawBustEqual, final: (apiEqual && (rawEqual || rawBustEqual)) });
  console.log((apiEqual && (rawEqual || rawBustEqual) ? 'OK ' : 'BAD ') + it.repoPath + ' api=' + apiEqual + ' raw=' + rawEqual + ' bust=' + rawBustEqual);
}

const ok = results.filter(r => r.final).length;
fs.writeFileSync(ROOT + '\\99_工具与机读\\上传回读结果.json', JSON.stringify({ verifiedAt: new Date().toISOString(), repo, branch, total: results.length, ok, results }, null, 2), 'utf8');
console.log('VERIFY ' + ok + '/' + results.length);
