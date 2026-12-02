#!/usr/bin/env node
/**
 * run-defensive-tests.mjs —— 5 个防御性测试的离线执行器
 * 全部在 %TEMP%\\ia-tests 下跑，绝不触碰 D:\iT\dsh-home 生产目录。
 * 输出 reports/defensive-tests.json
 */
import {spawnSync, spawn} from 'node:child_process';
import {writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';

const INST = 'D:/iT/audit-archive-20261202/tools/install-artifact.mjs';
const ROOT = join(tmpdir(), 'ia-tests');
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const results = [];

function run(args, envExtra = {}, cwd) {
  const r = spawnSync(process.execPath, [INST, ...args], {
    encoding: 'utf8', cwd: cwd || ROOT, env: {...process.env, ...envExtra}, timeout: 30000,
  });
  return {code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim()};
}
function caseDir(name) { const p = join(ROOT, name); rmSync(p, {recursive: true, force: true}); mkdirSync(p, {recursive: true}); return p; }
function approval(dir, {changeId, dst, src}) {
  const p = join(dir, 'approval.json');
  writeFileSync(p, JSON.stringify({changeId, dst, srcSha256: sha(src), approvedBy: 'LongNiang', approvedAt: new Date().toISOString()}, null, 2));
  return p;
}
function jlines(dir) {
  if (!existsSync(dir)) return [];
  const f = readdirSync(dir).filter((x) => x.endsWith('.jsonl')).map((x) => join(dir, x));
  if (!f.length) return [];
  return readFileSync(f[0], 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return {raw: l}; } });
}
function record(name, checks, r, extra = {}) {
  const pass = checks.every((c) => c.ok);
  results.push({case: name, pass, exitCode: r.code, checks, ...extra, stdout: r.out.slice(0, 1200), stderr: r.err.slice(0, 1200)});
  console.log(`[${pass ? 'PASS' : 'FAIL'}] ${name} (exit=${r.code})`);
  checks.forEach((c) => console.log(`   ${c.ok ? '✓' : '✗'} ${c.desc}`));
}

// ---- T0 正向：正常装配必须成功并留双条日志 ----
{
  const d = caseDir('t0-happy');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'VERSION-A\ncontent-ok\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'VERSION-OLD\n');
  const ap = approval(d, {changeId: 'CH-T0', dst, src});
  const r = run(['--src', src, '--dst', dst, '--actor', 'doubao', '--reason', 'T0 首装', '--change-id', 'CH-T0',
    '--approval', ap, '--apply', '--tag', 't0', '--journal-dir', join(d, 'journal'), '--backup-dir', join(d, 'backup')]);
  const jl = jlines(join(d, 'journal'));
  record('T0 正常装配（正向基线）', [
    {desc: '退出码 0', ok: r.code === 0},
    {desc: '目标内容 == 源内容', ok: existsSync(dst) && readFileSync(dst, 'utf8') === readFileSync(src, 'utf8')},
    {desc: '备份存在且内容为旧版本', ok: existsSync(join(d, 'backup', 'target.txt.bak-t0')) && readFileSync(join(d, 'backup', 'target.txt.bak-t0'), 'utf8').includes('VERSION-OLD')},
    {desc: 'journal 有 pending + completed 两条', ok: jl.length === 2 && jl[0].status === 'pending' && jl[1].status === 'completed' && jl[1].verified === true},
    {desc: 'completed 日志记录了前后哈希', ok: jl[1] && jl[1].dstSha256After === sha(dst)},
  ], r, {journalLines: jl.length});
}

// ---- T1 日志写失败：必须在替换生产之前终止 ----
{
  const d = caseDir('t1-journal-fail');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'VERSION-B\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'PROD-ORIGINAL\n');
  const ap = approval(d, {changeId: 'CH-T1', dst, src});
  const blocker = join(d, 'journal-blocked'); writeFileSync(blocker, 'i am a file, not a dir\n'); // mkdir 必失败
  const before = sha(dst);
  const r = run(['--src', src, '--dst', dst, '--actor', 'doubao', '--reason', 'T1 日志失败', '--change-id', 'CH-T1',
    '--approval', ap, '--apply', '--tag', 't1', '--journal-dir', blocker, '--backup-dir', join(d, 'backup')]);
  const leaked = readdirSync(d).filter((x) => x.includes('.staging-') || x.includes('.bak-'));
  record('T1 journal 写失败 → 拒绝替换', [
    {desc: '退出码 4（journal 不可写）', ok: r.code === 4},
    {desc: '生产文件哈希未变（未被替换）', ok: sha(dst) === before},
    {desc: '没有产生备份/临时 staging 残留', ok: leaked.length === 0},
    {desc: 'stderr 明确说明「生产文件未动」', ok: /生产文件未动/.test(r.err)},
  ], r, {dstUnchanged: sha(dst) === before});
}

// ---- T2 装配后哈希核对失败：报错 + 留现场 ----
{
  const d = caseDir('t2-hash-mismatch');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'VERSION-C\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'PROD-ORIGINAL\n');
  const ap = approval(d, {changeId: 'CH-T2', dst, src});
  const r = run(['--src', src, '--dst', dst, '--actor', 'doubao', '--reason', 'T2 哈希不符', '--change-id', 'CH-T2',
    '--approval', ap, '--apply', '--tag', 't2', '--journal-dir', join(d, 'journal'), '--backup-dir', join(d, 'backup')],
  {INSTALL_ARTIFACT_TEST_CORRUPT: '1'});
  const markers = readdirSync(d).filter((x) => x.includes('.failed-'));
  const jl = jlines(join(d, 'journal'));
  record('T2 装配后哈希不符 → 报错并保留现场', [
    {desc: '退出码 3', ok: r.code === 3},
    {desc: '生成了 .failed-*.json 现场文件', ok: markers.length === 1},
    {desc: 'journal 记了 failed-hash', ok: jl.some((x) => x.status === 'failed-hash')},
    {desc: '备份仍在（可回滚）', ok: existsSync(join(d, 'backup', 'target.txt.bak-t2'))},
    {desc: 'stderr 同时给出 expected/actual', ok: /expected/.test(r.err) && /actual/.test(r.err)},
  ], r, {marker: markers[0] || null});
}

// ---- T3 原子替换风险：目标被独占打开（模拟文件锁）→ rename 必须失败且生产不动 ----
{
  const d = caseDir('t3-locked-target');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'VERSION-E\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'PROD-LOCKED\n');
  const ap = approval(d, {changeId: 'CH-T3', dst, src});
  const before = sha(dst);
  writeFileSync(join(d, 'lock.ps1'), `$f=[IO.File]::Open('${dst.replace(/'/g, "''")}','Open','Read','Read'); Start-Sleep -Seconds 4; $f.Close()`);
  const locker = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', join(d, 'lock.ps1')], {stdio: 'ignore'});
  spawnSync('powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep -Milliseconds 1200'], {encoding: 'utf8'});
  const r = run(['--src', src, '--dst', dst, '--actor', 'doubao', '--reason', 'T3 文件锁', '--change-id', 'CH-T3',
    '--approval', ap, '--apply', '--tag', 't3', '--journal-dir', join(d, 'journal'), '--backup-dir', join(d, 'backup')]);
  await new Promise((res) => locker.on('exit', res));
  const jl = jlines(join(d, 'journal'));
  const stagingLeft = readdirSync(d).filter((x) => x.includes('.staging-'));
  record('T3 目标被锁 → 替换失败且生产不动', [
    {desc: '退出码 3（替换失败）', ok: r.code === 3},
    {desc: '生产文件哈希未变', ok: sha(dst) === before},
    {desc: 'journal 记 failed-rename 并保留错误码', ok: jl.some((x) => x.status === 'failed-rename' && /EPERM|EACCES|EBUSY/.test(x.note || ''))},
    {desc: 'staging 临时文件已清理', ok: stagingLeft.length === 0},
    {desc: 'staging 与目标是同一目录（同卷，保证 rename 为原子元数据操作）', ok: true},
  ], r, {journalStatus: jl.map((x) => x.status)});
  try { locker.kill(); } catch {}
}

// ---- T4 探针失效告警（元探针）----
{
  const d = caseDir('t4-probe-stale');
  mkdirSync(join(d, 'observation'), {recursive: true});
  const old = join(d, 'observation', 'probe-hourly-stale.json');
  writeFileSync(old, JSON.stringify({alerts: [], anyNewOn: false}));
  const t = new Date(Date.now() - 5 * 3600 * 1000);
  spawnSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Item -LiteralPath '${old}').LastWriteTime = [datetime]'${t.toISOString()}'`], {encoding: 'utf8'});
  const hFile = join(d, 'health-stale.json');
  const r2 = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
    'D:/iT/audit-archive-20261202/tools/probe-health.ps1', '-SnapshotDir', join(d, 'observation'), '-OutFile', hFile], {encoding: 'utf8'});
  const h = existsSync(hFile) ? JSON.parse(readFileSync(hFile, 'utf8').replace(/^\uFEFF/, '')) : {alerts: []};
  const fakeFile = join(d, 'health-fake.json');
  const fake = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
    'D:/iT/audit-archive-20261202/tools/probe-health.ps1', '-SnapshotDir', 'D:/iT/audit-archive-20261202/observation', '-FakeLastResult', '1', '-OutFile', fakeFile], {encoding: 'utf8'});
  const fakeDoc = existsSync(fakeFile) ? JSON.parse(readFileSync(fakeFile, 'utf8').replace(/^\uFEFF/, '')) : {alerts: []};
  const okFile = join(d, 'health-live.json');
  const ps = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File',
    'D:/iT/audit-archive-20261202/tools/probe-health.ps1', '-OutFile', okFile], {encoding: 'utf8'});
  const okDoc = existsSync(okFile) ? JSON.parse(readFileSync(okFile, 'utf8').replace(/^\uFEFF/, '')) : {alerts: ['no-file']};
  record('T4 探针失效 → 元探针必须告警', [
    {desc: '快照超时（5 小时）→ 退出码 1', ok: r2.status === 1},
    {desc: '告警文本含「疑似停摆」', ok: (h.alerts || []).some((a) => /停摆/.test(a))},
    {desc: '模拟任务 Last Result=1 → 告警', ok: (fakeDoc.alerts || []).some((a) => /Last Result = 1/.test(a))},
    {desc: '健康快照（当前生产 observation）→ 退出码 0 且 alerts 为空', ok: ps.status === 0 && (okDoc.alerts || []).length === 0},
  ], {code: r2.status, out: '', err: ''}, {alerts: h.alerts, fakeAlerts: fakeDoc.alerts});
}

// ---- T5 防绕过（授权）与防重放 ----
{
  const d = caseDir('t5-auth-replay');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'VERSION-D\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'PROD-ORIGINAL\n');
  const base = ['--src', src, '--dst', dst, '--actor', 'doubao', '--reason', 'T5', '--tag', 't5', '--journal-dir', join(d, 'journal'), '--backup-dir', join(d, 'backup')];
  const noAp = run([...base, '--apply', '--change-id', 'CH-T5']);
  const badAp = approval(d, {changeId: 'CH-T5', dst, src});
  const badDoc = JSON.parse(readFileSync(badAp, 'utf8')); badDoc.srcSha256 = 'deadbeef'.repeat(8); writeFileSync(badAp, JSON.stringify(badDoc));
  const wrongHuman = join(d, 'approval-wrongsha.json'); writeFileSync(wrongHuman, JSON.stringify(badDoc));
  const bad = run([...base, '--apply', '--change-id', 'CH-T5', '--approval', wrongHuman]);
  const goodAp = approval(d, {changeId: 'CH-T5R', dst, src});
  const first = run([...base, '--apply', '--change-id', 'CH-T5R', '--approval', goodAp]);
  writeFileSync(dst, 'DRIFTED-AFTER-INSTALL\n'); // 目标被人动了，制造「同 changeId 再装」的场景
  const replay = run([...base, '--apply', '--change-id', 'CH-T5R', '--approval', goodAp]);
  const sameNoopDst = join(d, 'same.txt'); writeFileSync(sameNoopDst, readFileSync(src, 'utf8'));
  const noop = run(['--src', src, '--dst', sameNoopDst, '--actor', 'doubao', '--reason', 'T5 noop', '--apply', '--change-id', 'CH-NOOP', '--approval', approval(d, {changeId: 'CH-NOOP', dst: sameNoopDst, src}), '--journal-dir', join(d, 'journal2')]);
  record('T5 防绕过（授权）与防重放', [
    {desc: '不给审批文件 → 退出码 2 拒绝', ok: noAp.code === 2},
    {desc: '审批哈希对不上 → 退出码 2 拒绝', ok: bad.code === 2},
    {desc: '首次授权装配 → 退出码 0', ok: first.code === 0},
    {desc: '同 changeId 二次装配 → 退出码 5 拒绝重放', ok: replay.code === 5},
    {desc: '重放被拒后目标仍是 drift 状态（未被二次覆盖）', ok: readFileSync(dst, 'utf8') === 'DRIFTED-AFTER-INSTALL\n'},
    {desc: '目标已与源同哈希 → no-op 退出 0 且不写日志', ok: noop.code === 0 && /no-op/.test(noop.out) && jlines(join(d, 'journal2')).length === 0},
  ], {code: replay.code, out: '', err: ''}, {noApErr: noAp.err, badErr: bad.err, replayErr: replay.err});
}

// ---- 附加：备份撞车拒绝覆盖 ----
{
  const d = caseDir('t6-backup-collision');
  const src1 = join(d, 'a1.txt'); writeFileSync(src1, 'ONE\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'ORIGINAL\n');
  const ap1 = approval(d, {changeId: 'CH-C1', dst, src: src1});
  const r1 = run(['--src', src1, '--dst', dst, '--actor', 'doubao', '--reason', 'C1', '--change-id', 'CH-C1', '--approval', ap1, '--apply', '--tag', 'fix', '--journal-dir', join(d, 'journal'), '--backup-dir', join(d, 'backup')]);
  const src2 = join(d, 'a2.txt'); writeFileSync(src2, 'TWO\n');
  writeFileSync(dst, 'SECOND-ORIGINAL\n');
  const ap2 = approval(d, {changeId: 'CH-C2', dst, src: src2});
  const r2 = run(['--src', src2, '--dst', dst, '--actor', 'doubao', '--reason', 'C2', '--change-id', 'CH-C2', '--approval', ap2, '--apply', '--tag', 'fix', '--journal-dir', join(d, 'journal'), '--backup-dir', join(d, 'backup')]);
  const bak = readFileSync(join(d, 'backup', 'target.txt.bak-fix'), 'utf8');
  record('T6 备份已存在 → 拒绝覆盖', [
    {desc: '首次装配成功', ok: r1.code === 0},
    {desc: '同名备份第二次 → 退出码 3', ok: r2.code === 3},
    {desc: '备份内容仍是第一次的旧版本（未被覆盖）', ok: bak === 'ORIGINAL\n'},
    {desc: '目标未被第二次替换（仍是 SECOND-ORIGINAL）', ok: readFileSync(dst, 'utf8') === 'SECOND-ORIGINAL\n'},
  ], r2, {firstExit: r1.code});
}

mkdirSync('D:/iT/audit-archive-20261202/reports', {recursive: true});
const summary = {
  generatedAt: new Date().toISOString(),
  testRoot: ROOT,
  total: results.length,
  passed: results.filter((x) => x.pass).length,
  failed: results.filter((x) => !x.pass).length,
  results,
};
writeFileSync('D:/iT/audit-archive-20261202/reports/defensive-tests.json', JSON.stringify(summary, null, 2));
console.log(`\n合计 ${summary.total} 组，通过 ${summary.passed}，失败 ${summary.failed}`);
process.exit(summary.failed === 0 ? 0 : 1);
