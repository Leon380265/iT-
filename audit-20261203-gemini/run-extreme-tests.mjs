/**
 * Drives the 8 extreme cases against the isolated sandbox runtime.
 * - Starts/stops/kills the runtime child process itself (case 2 & 4 need real restart).
 * - Computes production/sandbox hashes before and after to prove zero pollution.
 * - Writes evidence ONLY under D:\iT\dsh-test-lab\reports.
 */
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {execSync} from 'node:child_process';
import {readFileSync, writeFileSync, existsSync, readdirSync} from 'node:fs';
import {join} from 'node:path';

const ROOT = 'D:/iT/dsh-test-lab';
const DATA = join(ROOT, 'data');
const REPORTS = join(ROOT, 'reports');
const BASE = 'http://127.0.0.1:18787';
const RUNNER = join(ROOT, 'extreme-run.mjs');
const PROD_ROOT = 'D:/iT/dsh-im-bridge';

function hashFile(p) { try { return createHash('sha256').update(readFileSync(p)).digest('hex'); } catch { return 'MISSING'; } }
function prodHash() {
  const files = readdirSync(PROD_ROOT).filter(f => f.endsWith('.js') && !f.startsWith('_')).sort();
  const h = createHash('sha256');
  for (const f of files) h.update(f + ':' + hashFile(join(PROD_ROOT, f)) + '\n');
  return {fileCount: files.length, sha256: h.digest('hex'), indexMd5: execSync('md5sum "' + join(PROD_ROOT, 'index.js') + '"').toString().split(' ')[0]};
}
function sandboxInitialHash() {
  const files = ['settings.json', 'features.json', 'messages.json', 'memory-hub/fake-seed.json', 'persona-growth/fake-seed.json', 'calendar-memory/fake-seed.json', 'learning-memory/fake-seed.json'];
  const h = createHash('sha256');
  for (const f of files) h.update(f + ':' + hashFile(join(DATA, f)) + '\n');
  return {files: files.length, sha256: h.digest('hex')};
}
function netstat(port) { try { return execSync('netstat -ano -p tcp').toString().split('\n').filter(l => l.includes(':' + port + ' ') && l.includes('LISTENING')).length; } catch { return 0; } }

let child = null;
const runnerStderr = [];
let runnerExitCode = null;
function startRunner() {
  if (child && !child.killed) return;
  child = spawn(process.execPath, [RUNNER], {cwd: ROOT, env: {...process.env, DSH_HOME: ROOT}, stdio: ['ignore', 'pipe', 'pipe']});
  child.stdout.on('data', d => process.stdout.write('[runner] ' + d));
  child.stderr.on('data', d => { runnerStderr.push(String(d)); process.stdout.write('[runner:err] ' + d); });
  child.on('exit', code => { runnerExitCode = code; });
}
function stopRunner({kill = false} = {}) {
  if (!child) return;
  if (kill) child.kill('SIGKILL'); else child.kill('SIGTERM');
  child = null;
}
async function waitReady(timeoutMs = 8000) {
  const t = Date.now();
  while (Date.now() - t < timeoutMs) {
    try { const r = await fetch(BASE + '/status'); if (r.ok) return true; } catch {}
    await new Promise(r => setTimeout(r, 120));
  }
  return false;
}
async function call(path) {
  const r = await fetch(BASE + path);
  return r.json();
}

const before = {prod: prodHash(), sandbox: sandboxInitialHash()};
const results = [];
function record(n, name, data) { results.push({case: n, name, ...data}); console.log(`CASE${n} ${name}: ${data.pass ? 'PASS' : 'FAIL'}`); }

console.log('=== BASELINE ===', JSON.stringify(before));
startRunner();
if (!await waitReady()) throw Error('runner failed to start');

// case 1
try { record(1, '并发与冲突', await call('/extreme/1')); } catch (e) { record(1, '并发与冲突', {pass: false, error: e.message}); }

// case 2: prepare index with a torn .tmp file, then kill -9 the process, restart, verify
try {
  const prep = await call('/extreme/2-prepare');
  stopRunner({kill: true});
  await new Promise(r => setTimeout(r, 300));
  const killedPortsFree = netstat(18787) === 0 && netstat(18788) === 0;
  startRunner();
  await waitReady();
  const after = await call('/extreme/2-after');
  record(2, '异常中断', {...after, prepare: {tmpLeft: prep.tmpLeft, beforeHash: prep.beforeHash}, killedPortsFree, pass: !!after.pass && killedPortsFree});
} catch (e) { record(2, '异常中断', {pass: false, error: e.message}); }

// case 3
try { record(3, '迟到任务', await call('/extreme/3')); } catch (e) { record(3, '迟到任务', {pass: false, error: e.message}); }

// case 4: write pending, real restart, verify pending survived and no double-processing
try {
  const prep = await call('/extreme/4-before');
  stopRunner({kill: false});
  await new Promise(r => setTimeout(r, 300));
  startRunner();
  await waitReady();
  const after = await call('/extreme/4-after');
  record(4, '重启恢复', {...after, before: prep, pass: !!after.pass});
} catch (e) { record(4, '重启恢复', {pass: false, error: e.message}); }

for (const [n, name] of [[5, '重复操作'], [6, '索引不一致'], [7, '模型捣乱'], [8, '越权工具']]) {
  try { record(n, name, await call('/extreme/' + n)); } catch (e) { record(n, name, {pass: false, error: e.message}); }
}

stopRunner({kill: false});
await new Promise(r => setTimeout(r, 300));

const after = {prod: prodHash(), sandbox: sandboxInitialHash()};
let events = [];
try { events = readFileSync(join(DATA, 'extreme-events.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map(l => JSON.parse(l)); } catch {}
const errors = events.filter(e => e.level === 'ERROR');
const report = {
  generatedAt: new Date().toISOString(),
  baseline: before, after,
  zeroProductionPollution: before.prod.sha256 === after.prod.sha256 && before.prod.indexMd5 === after.prod.indexMd5,
  sandboxInitialUntouched: before.sandbox.sha256 === after.sandbox.sha256,
  portsReleased: netstat(18787) === 0 && netstat(18788) === 0,
  results,
  errorLogs: errors,
  verdict: results.every(r => r.pass) && before.prod.sha256 === after.prod.sha256 && before.sandbox.sha256 === after.sandbox.sha256 ? 'PASS' : 'FAIL',
  runner: {stderr: runnerStderr.join(''), exitCode: runnerExitCode},
};
// 整改：绝不覆盖旧报告。每轮用时间戳新建文件；PASS 额外写 latest 别名，FAIL 只写 FAIL 文件。
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const stamped = join(REPORTS, `extreme-test-report.${stamp}.${report.verdict}.json`);
writeFileSync(stamped, JSON.stringify(report, null, 2), 'utf8');
if (report.verdict === 'PASS') writeFileSync(join(REPORTS, 'extreme-test-report.json'), JSON.stringify(report, null, 2), 'utf8');
if (report.verdict !== 'PASS') writeFileSync(join(REPORTS, `extreme-test-report.${stamp}.stderr.log`), runnerStderr.join(''), 'utf8');
console.log('=== FINAL ===', JSON.stringify({verdict: report.verdict, failures: results.filter(r => !r.pass).map(r => r.case), zeroPollution: report.zeroProductionPollution, sandboxUntouched: report.sandboxInitialUntouched, portsReleased: report.portsReleased, errors: errors.length}));
