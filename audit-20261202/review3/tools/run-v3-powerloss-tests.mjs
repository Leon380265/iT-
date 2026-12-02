#!/usr/bin/env node
/**
 * run-v3-powerloss-tests.mjs —— 龙娘点名的 8 种断电/异常状态离线测试
 * 沙箱：D:\iT\audit-archive-20261202\.v3-powerloss\<case>
 * 不触碰生产；只操作沙箱内的 src/dst/journal/backup。
 */
import {spawnSync} from 'node:child_process';
import {readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, readdirSync, appendFileSync, unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

const R = 'D:/iT/audit-archive-20261202';
const INST = R + '/tools/install-artifact-v3.mjs';
const ISSUE = R + '/tools/issue-approval.mjs';
const KEY = R + '/keys/longniang-ed25519.pem';
const TRUST = R + '/keys/trusted-approvers.json';
const ROOT = R + '/.v3-powerloss';
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

function psRun(args, env = {}) {
  const r = spawnSync(process.execPath, [INST, ...args], {encoding: 'utf8', env: {...process.env, ...env}, timeout: 60000});
  return {code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim()};
}
function issue(dir, changeId, dst, src, reason, recovery = false) {
  const out = join(dir, `approval-${changeId}${recovery ? '-recover' : ''}.json`);
  const args = ['--key', KEY, '--key-id', 'longniang-2026-12', '--change-id', changeId, '--dst', dst, '--src', src, '--reason', reason, '--approved-by', 'LongNiang', '--out', out];
  if (recovery) args.push('--recovery');
  const r = spawnSync(process.execPath, [ISSUE, ...args], {encoding: 'utf8', timeout: 30000});
  if (r.status !== 0) throw new Error('issue failed: ' + (r.stderr || r.stdout));
  return out;
}
function caseDir(name) { const d = join(ROOT, name); rmSync(d, {recursive: true, force: true}); mkdirSync(d, {recursive: true}); return d; }
function setup(d, tag) {
  const src = join(d, 'src.txt'); const dst = join(d, 'dst.txt');
  writeFileSync(src, `NEW-${tag}-` + 'B'.repeat(40), 'utf8');
  writeFileSync(dst, `OLD-${tag}-` + 'A'.repeat(40), 'utf8');
  return {src, dst, journal: join(d, 'journal'), backup: join(d, 'backup')};
}
function runInstall(d, s, changeId, approval, extra = [], env = {}) {
  return psRun(['--src', s.src, '--dst', s.dst, '--actor', 'doubao', '--reason', '断电场景测试', '--change-id', changeId, '--approval', approval, '--trust-store', TRUST, '--journal-dir', s.journal, '--backup-dir', s.backup, '--tag', changeId.toLowerCase(), '--apply', ...extra], env);
}
function entries(s) {
  if (!existsSync(s.journal)) return [];
  const out = [];
  for (const f of readdirSync(s.journal).filter((x) => x.endsWith('.jsonl'))) {
    for (const line of readFileSync(join(s.journal, f), 'utf8').split('\n')) {
      if (line.trim()) { try { out.push(JSON.parse(line)); } catch { out.push({__bad: line}); } }
    }
  }
  return out;
}
const results = [];
function record(name, checks, extra = {}) {
  const pass = checks.every((c) => c.ok);
  results.push({case: name, pass, checks, ...extra});
  console.log(`[${pass ? 'PASS' : 'FAIL'}] ${name}`);
  checks.forEach((c) => console.log(`   ${c.ok ? '✓' : '✗'} ${c.desc}`));
}

// P1 rename 前断电
{
  const d = caseDir('p1-before-rename'); const s = setup(d, 'p1'); const cid = 'PL-P1';
  const ap = issue(d, cid, s.dst, s.src, '断电场景测试');
  const before = sha(s.dst);
  const r = runInstall(d, s, cid, ap, [], {INSTALL_ARTIFACT_TEST_CRASH_BEFORE_RENAME: '1'});
  const es = entries(s);
  const staging = readdirSync(d).filter((f) => f.startsWith('dst.txt.staging-'));
  const replay = runInstall(d, s, cid, ap);
  const rap = issue(d, cid, s.dst, s.src, '断电恢复', true);
  const rec = psRun(['--src', s.src, '--dst', s.dst, '--actor', 'doubao', '--reason', '断电恢复', '--change-id', cid, '--approval', rap, '--trust-store', TRUST, '--journal-dir', s.journal, '--backup-dir', s.backup, '--tag', 'p1r', '--recover']);
  record('P1 rename 前断电（staging 已落盘、生产未替换）', [
    {desc: '模拟断电退出 137', ok: r.code === 137},
    {desc: '生产文件未变', ok: sha(s.dst) === before},
    {desc: 'staging 残留存在', ok: staging.length === 1},
    {desc: 'journal 有 pending', ok: es.some((x) => x.changeId === cid && x.status === 'pending')},
    {desc: '原审批重跑退 7', ok: replay.code === 7},
    {desc: '--recover 收尾退 0', ok: rec.code === 0},
    {desc: 'journal 有 recovered', ok: entries(s).some((x) => x.changeId === cid && x.status === 'recovered')},
  ], {staging, replayCode: replay.code, recoverCode: rec.code});
}

// P2 rename 后未写 completed
{
  const d = caseDir('p2-after-rename'); const s = setup(d, 'p2'); const cid = 'PL-P2';
  const ap = issue(d, cid, s.dst, s.src, '断电场景测试');
  const after = sha(s.src);
  const r = runInstall(d, s, cid, ap, [], {INSTALL_ARTIFACT_TEST_FAIL_COMPLETED: '1'});
  const marker = readdirSync(d).filter((f) => f.startsWith('dst.txt.audit-incomplete-'));
  const es = entries(s);
  const replay = runInstall(d, s, cid, ap);
  const rap = issue(d, cid, s.dst, s.src, '断电恢复', true);
  const rec = psRun(['--src', s.src, '--dst', s.dst, '--actor', 'doubao', '--reason', '断电恢复', '--change-id', cid, '--approval', rap, '--trust-store', TRUST, '--journal-dir', s.journal, '--backup-dir', s.backup, '--tag', 'p2r', '--recover']);
  record('P2 rename 后未写 completed（审计未完成）', [
    {desc: '退出 6', ok: r.code === 6},
    {desc: '报错含「审计未完成」', ok: /审计未完成/.test(r.err)},
    {desc: '生产已替换为源内容', ok: sha(s.dst) === after},
    {desc: '生成 audit-incomplete 标记', ok: marker.length === 1},
    {desc: 'journal 仍只有 pending', ok: es.some((x) => x.status === 'pending') && !es.some((x) => x.status === 'completed')},
    {desc: '同 changeId 重跑退 7', ok: replay.code === 7},
    {desc: '--recover 退 0（只补记，不回滚）', ok: rec.code === 0},
    {desc: '恢复后生产仍为新内容（如实暴露缺口）', ok: sha(s.dst) === after},
  ], {marker, replayCode: replay.code, recoverCode: rec.code});
}

// P3 pending 损坏
{
  const d = caseDir('p3-pending-corrupt'); const s = setup(d, 'p3'); const cid = 'PL-P3';
  const ap = issue(d, cid, s.dst, s.src, '断电场景测试');
  runInstall(d, s, cid, ap);
  const jf = join(s.journal, readdirSync(s.journal).find((f) => f.startsWith('install-')));
  appendFileSync(jf, '{"kind":"install","status":"pending"', 'utf8'); // 半行
  const ap2 = issue(d, 'PL-P3B', s.dst, s.src, '断电场景测试');
  const r = runInstall(d, s, 'PL-P3B', ap2);
  const dry = runInstall(d, s, 'PL-P3B', ap2, ['--dry-run']);
  record('P3 pending/journal 半行损坏', [
    {desc: '新装配退 7', ok: r.code === 7},
    {desc: '报错含 fail-closed/损坏', ok: /损坏|fail-closed/.test(r.err)},
    {desc: 'dry-run 也退 7', ok: dry.code === 7},
  ], {code: r.code, dry: dry.code, err: r.err.slice(0, 300), dryErr: dry.err.slice(0, 300)});
}

// P4 completed 存在但哈希不符
{
  const d = caseDir('p4-completed-hash-mismatch'); const s = setup(d, 'p4'); const cid = 'PL-P4';
  const ap = issue(d, cid, s.dst, s.src, '断电场景测试');
  const r0 = runInstall(d, s, cid, ap);
  const jf = join(s.journal, readdirSync(s.journal).find((f) => f.startsWith('install-')));
  const text = readFileSync(jf, 'utf8').split('\n').map((line) => {
    if (!line.trim()) return line;
    const o = JSON.parse(line);
    if (o.status === 'completed') o.dstSha256After = 'deadbeef'.repeat(8);
    return JSON.stringify(o);
  }).join('\n');
  writeFileSync(jf, text, 'utf8');
  const cur = sha(s.dst);
  const chk = spawnSync(process.execPath, [R + '/tools/probe-approval-check.mjs', '--journal-dir', s.journal, '--trust-store', TRUST, '--dst', s.dst, '--current-sha', cur, '--baseline-file', join(d, 'baseline.json')], {encoding: 'utf8'});
  const doc = JSON.parse(chk.stdout);
  record('P4 completed 存在但 dst 哈希不符', [
    {desc: '装配本身已成功（对照组）', ok: r0.code === 0},
    {desc: '探针判定 unauthorized（不认假 completed）', ok: doc.state === 'unauthorized' && doc.authorized === false},
    {desc: 'v3 重放仍退 5（completed 存在）', ok: runInstall(d, s, cid, ap).code === 5},
  ], {state: doc.state, details: doc.details});
}

// P5 备份被替换
{
  const d = caseDir('p5-backup-tampered'); const s = setup(d, 'p5'); const cid = 'PL-P5';
  const ap = issue(d, cid, s.dst, s.src, '断电场景测试');
  const before = sha(s.dst);
  const r = runInstall(d, s, cid, ap, [], {INSTALL_ARTIFACT_TEST_TAMPER_BACKUP: '1'});
  record('P5 备份在替换前被替换/篡改', [
    {desc: '退出 3', ok: r.code === 3},
    {desc: '报错含「备份」与「篡改/替换」', ok: /备份/.test(r.err) && /篡改|替换/.test(r.err)},
    {desc: '生产文件未变', ok: sha(s.dst) === before},
    {desc: 'journal 有 failed-backup', ok: entries(s).some((x) => x.status === 'failed-backup')},
  ], {code: r.code});
}

// P6 staging 残留
{
  const d = caseDir('p6-staging-leftover'); const s = setup(d, 'p6'); const cid = 'PL-P6';
  const ap = issue(d, cid, s.dst, s.src, '断电场景测试');
  writeFileSync(join(d, 'dst.txt.staging-leftover'), 'junk', 'utf8');
  const r = runInstall(d, s, cid, ap);
  unlinkSync(join(d, 'dst.txt.staging-leftover'));
  const r2 = runInstall(d, s, cid, ap);
  record('P6 staging 残留', [
    {desc: '有残留时退 7', ok: r.code === 7},
    {desc: '报错含 staging 残留', ok: /staging 残留/.test(r.err)},
    {desc: '清理后同审批退 0', ok: r2.code === 0},
  ], {blocked: r.code, afterClean: r2.code});
}

// P7 日志被删
{
  const d = caseDir('p7-journal-deleted'); const s = setup(d, 'p7'); const cid = 'PL-P7';
  const ap = issue(d, cid, s.dst, s.src, '断电场景测试');
  runInstall(d, s, cid, ap);
  const jf = readdirSync(s.journal).find((f) => f.startsWith('install-'));
  rmSync(join(s.journal, jf), {force: true});
  const rLedger = runInstall(d, s, cid, ap);
  rmSync(join(s.journal, 'approval-ledger.jsonl'), {force: true});
  const rNoLedger = runInstall(d, s, cid, ap);
  record('P7 日志被删（区分「仅日志」与「日志+台账」）', [
    {desc: '仅删 journal、台账仍在 → 退 5（台账兜底）', ok: rLedger.code === 5},
    {desc: '日志+台账全删 → 退 0（重放窗口，如实暴露）', ok: rNoLedger.code === 0},
  ], {ledgerOnly: rLedger.code, bothDeleted: rNoLedger.code});
}

// P8 审批重复
{
  const d = caseDir('p8-approval-reuse'); const s = setup(d, 'p8'); const cid = 'PL-P8';
  const ap = issue(d, cid, s.dst, s.src, '断电场景测试');
  const r1 = runInstall(d, s, cid, ap);
  const r2 = runInstall(d, s, cid, ap);
  record('P8 同一审批重复使用', [
    {desc: '首次装配退 0', ok: r1.code === 0},
    {desc: '二次重放退 5', ok: r2.code === 5},
    {desc: '报错含「已使用过/重放」', ok: /已使用过|重放/.test(r2.err)},
  ], {first: r1.code, second: r2.code});
}

const passed = results.filter((r) => r.pass).length;
writeFileSync(R + '/reports/v3-powerloss-tests.json', JSON.stringify({generatedAt: new Date().toISOString(), total: results.length, passed, failed: results.length - passed, results}, null, 2), 'utf8');
console.log(`\n合计 ${results.length} 组，通过 ${passed}，失败 ${results.length - passed}`);
process.exit(passed === results.length ? 0 : 1);
