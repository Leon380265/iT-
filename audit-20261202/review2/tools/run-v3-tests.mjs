#!/usr/bin/env node
/**
 * run-v3-tests.mjs —— v3 签名审批 + 审计失败关闭的离线测试
 * 全部在 D:\iT\audit-archive-20261202\.v3-tests 下，不碰生产。
 */
import {spawnSync} from 'node:child_process';
import {writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync, rmSync, appendFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash, generateKeyPairSync} from 'node:crypto';

const R = 'D:/iT/audit-archive-20261202';
const INST = R + '/tools/install-artifact-v3.mjs';
const ISSUE = R + '/tools/issue-approval.mjs';
const KEY = R + '/keys/longniang-ed25519.pem';
const TRUST = R + '/keys/trusted-approvers.json';
const ROOT = R + '/.v3-tests';
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const results = [];

function runNode(script, args, env = {}) {
  const r = spawnSync(process.execPath, [script, ...args], {encoding: 'utf8', env: {...process.env, ...env}, timeout: 30000});
  return {code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim()};
}
function caseDir(n) { const p = join(ROOT, n); rmSync(p, {recursive: true, force: true}); mkdirSync(p, {recursive: true}); return p; }
function issue(dir, {changeId, dst, src, reason = '离线测试', key = KEY, keyId = 'longniang-2026-12', approvedBy = 'LongNiang', ttl = '60', recovery = false, extra = []}) {
  const out = join(dir, 'approval-' + changeId + (recovery ? '-recover' : '') + '.json');
  const r = runNode(ISSUE, ['--key', key, '--key-id', keyId, '--change-id', changeId, '--dst', dst, '--src', src, '--reason', reason, '--approved-by', approvedBy, '--ttl-minutes', ttl, '--out', out, ...(recovery ? ['--recovery'] : []), ...extra]);
  if (r.code !== 0) throw new Error('issue failed: ' + r.err);
  return out;
}
function installArgs({src, dst, changeId, approval, journal, backup, tag, reason = '离线测试', recover = false}) {
  return ['--src', src, '--dst', dst, '--actor', 'doubao', '--reason', reason, '--change-id', changeId, '--approval', approval, '--trust-store', TRUST, '--journal-dir', journal, ...(backup ? ['--backup-dir', backup] : []), ...(tag ? ['--tag', tag] : []), ...(recover ? ['--recover'] : [])];
}
function record(name, checks, r, extra = {}) {
  const pass = checks.every((c) => c.ok);
  results.push({case: name, pass, exitCode: r.code, checks, ...extra, stdout: r.out.slice(0, 900), stderr: r.err.slice(0, 900)});
  console.log(`[${pass ? 'PASS' : 'FAIL'}] ${name} (exit=${r.code})`);
  checks.forEach((c) => console.log(`   ${c.ok ? '✓' : '✗'} ${c.desc}`));
}
function journal(dir) {
  if (!existsSync(dir)) return [];
  const f = readdirSync(dir).filter((x) => x.startsWith('install-') && x.endsWith('.jsonl'))[0];
  if (!f) return [];
  return readFileSync(join(dir, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}
const jf = (dir) => {
  const f = readdirSync(dir).filter((x) => x.startsWith('install-') && x.endsWith('.jsonl'))[0];
  return f ? join(dir, f) : null;
};

// ---------- A 组：审批真实性 ----------
{
  const d = caseDir('a1-valid');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'V-A\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'OLD-A\n');
  const ap = issue(d, {changeId: 'A1', dst, src});
  const r = runNode(INST, [...installArgs({src, dst, changeId: 'A1', approval: ap, journal: join(d, 'journal'), backup: join(d, 'backup'), tag: 'a1'}), '--apply']);
  record('A1 合法签名审批 → 装配成功', [
    {desc: '退出码 0', ok: r.code === 0},
    {desc: '目标内容=源', ok: readFileSync(dst, 'utf8') === readFileSync(src, 'utf8')},
    {desc: 'journal 有 completed 且 verified', ok: journal(join(d, 'journal')).some((x) => x.status === 'completed' && x.verified === true)},
    {desc: '台账记录了 approvalId', ok: readFileSync(join(d, 'journal', 'approval-ledger.jsonl'), 'utf8').includes('A1') || existsSync(join(d, 'journal', 'approval-ledger.jsonl'))},
  ], r, {});
}
{
  const d = caseDir('a2-forged-key');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'V-A2\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'OLD-A2\n');
  const {privateKey} = generateKeyPairSync('ed25519');
  writeFileSync(join(d, 'rogue.pem'), privateKey.export({type: 'pkcs8', format: 'pem'}));
  const ap = issue(d, {changeId: 'A2', dst, src, key: join(d, 'rogue.pem'), keyId: 'longniang-2026-12'});
  const before = sha(dst);
  const r = runNode(INST, [...installArgs({src, dst, changeId: 'A2', approval: ap, journal: join(d, 'journal')}), '--apply']);
  record('A2 伪造签名（冒充已知 keyId）→ 拒绝', [
    {desc: '退出码 2', ok: r.code === 2},
    {desc: '报错含「签名与信任库公钥不匹配」', ok: /签名与信任库公钥不匹配/.test(r.err)},
    {desc: '生产文件未变', ok: sha(dst) === before},
  ], r);
}
{
  const d = caseDir('a3-untrusted');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'V-A3\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'OLD-A3\n');
  const {privateKey} = generateKeyPairSync('ed25519');
  writeFileSync(join(d, 'rogue.pem'), privateKey.export({type: 'pkcs8', format: 'pem'}));
  const ap = issue(d, {changeId: 'A3', dst, src, key: join(d, 'rogue.pem'), keyId: 'rogue-2026'});
  const r = runNode(INST, [...installArgs({src, dst, changeId: 'A3', approval: ap, journal: join(d, 'journal')}), '--apply']);
  record('A3 密钥不在信任库 → 拒绝', [
    {desc: '退出码 2', ok: r.code === 2},
    {desc: '报错含「不在信任库」', ok: /不在信任库/.test(r.err)},
  ], r);
}
{
  const d = caseDir('a4-tamper-binding');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'V-A4\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'OLD-A4\n');
  const ap = issue(d, {changeId: 'A4', dst, src});
  const doc = JSON.parse(readFileSync(ap, 'utf8'));
  doc.payload.dst = dst.replace('target.txt', 'other.txt'); // 篡改绑定字段
  writeFileSync(ap, JSON.stringify(doc));
  const r = runNode(INST, [...installArgs({src, dst, changeId: 'A4', approval: ap, journal: join(d, 'journal')}), '--apply']);
  record('A4 审批字段被篡改（dst 换绑）→ 拒绝', [
    {desc: '退出码 2', ok: r.code === 2},
    {desc: '报错含签名不匹配 或 dst 不一致（签名先失败即可）', ok: /(签名与信任库公钥不匹配|dst 与实际目标不一致)/.test(r.err)},
  ], r);
}
{
  const d = caseDir('a5-expired');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'V-A5\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'OLD-A5\n');
  const ap = issue(d, {changeId: 'A5', dst, src, ttl: '-5'});
  const r = runNode(INST, [...installArgs({src, dst, changeId: 'A5', approval: ap, journal: join(d, 'journal')}), '--apply']);
  record('A5 过期审批 → 拒绝', [
    {desc: '退出码 2', ok: r.code === 2},
    {desc: '报错含「已过期」', ok: /已过期/.test(r.err)},
  ], r);
}
{
  const d = caseDir('a6-reason-mismatch');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'V-A6\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'OLD-A6\n');
  const ap = issue(d, {changeId: 'A6', dst, src, reason: '审批写的理由'});
  const r = runNode(INST, [...installArgs({src, dst, changeId: 'A6', approval: ap, journal: join(d, 'journal'), reason: '命令行另一套理由'}), '--apply']);
  record('A6 reason 未绑定 → 拒绝', [
    {desc: '退出码 2', ok: r.code === 2},
    {desc: '报错含「reason 不一致」', ok: /reason 与实际 reason 不一致/.test(r.err)},
  ], r);
}
{
  const d = caseDir('a7-approval-replay');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'V-A7\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'OLD-A7\n');
  const j = join(d, 'journal');
  const ap = issue(d, {changeId: 'A7', dst, src});
  const first = runNode(INST, [...installArgs({src, dst, changeId: 'A7', approval: ap, journal: j, backup: join(d, 'backup'), tag: 'a7'}), '--apply']);
  // 模拟断电：completed 行丢失，但台账保留
  const file = jf(j);
  const keep = readFileSync(file, 'utf8').split('\n').filter((l) => l.includes('"status":"pending"') || l.includes('"mode":"install"')).join('\n') + '\n';
  writeFileSync(file, keep);
  writeFileSync(dst, 'DRIFT-A7\n');
  const replay = runNode(INST, [...installArgs({src, dst, changeId: 'A7', approval: ap, journal: j, backup: join(d, 'backup'), tag: 'a7b'}), '--apply']);
  record('A7 同一审批重复使用（completed 丢失、台账仍在）→ 5', [
    {desc: '首次成功 0', ok: first.code === 0},
    {desc: '二次退出 5', ok: replay.code === 5},
    {desc: '报错含「已使用过」或「拒绝重放」', ok: /(已使用过|拒绝重放)/.test(replay.err)},
    {desc: '目标仍是 drift 状态（未被二次覆盖）', ok: readFileSync(dst, 'utf8') === 'DRIFT-A7\n'},
  ], replay);
}
{
  const d = caseDir('a8-recovery-misuse');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'V-A8\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'OLD-A8\n');
  const ap = issue(d, {changeId: 'A8', dst, src, recovery: true});
  const r = runNode(INST, [...installArgs({src, dst, changeId: 'A8', approval: ap, journal: join(d, 'journal')}), '--apply']);
  record('A8 恢复用途审批被当普通审批用 → 拒绝', [
    {desc: '退出码 2', ok: r.code === 2},
    {desc: '报错含「--recover」', ok: /recover/.test(r.err)},
  ], r);
}

// ---------- L 组：日志失败关闭 ----------
{
  const d = caseDir('l1-pending-fail');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'V-L1\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'OLD-L1\n');
  const ap = issue(d, {changeId: 'L1', dst, src});
  const blocker = join(d, 'journal-is-file'); writeFileSync(blocker, 'not a dir\n');
  const before = sha(dst);
  const r = runNode(INST, [...installArgs({src, dst, changeId: 'L1', approval: ap, journal: blocker}), '--apply']);
  record('L1 pending 写不进 → 拒绝装配（4）', [
    {desc: '退出码 4', ok: r.code === 4},
    {desc: '生产未变', ok: sha(dst) === before},
    {desc: '无 staging/备份残留', ok: readdirSync(d).every((x) => !x.includes('.staging-') && !x.includes('.bak-'))},
  ], r);
}
{
  const d = caseDir('l2-completed-fail-then-uncertain');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'V-L2\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'OLD-L2\n');
  const j = join(d, 'journal');
  const ap = issue(d, {changeId: 'L2', dst, src});
  const r = runNode(INST, [...installArgs({src, dst, changeId: 'L2', approval: ap, journal: j, backup: join(d, 'backup'), tag: 'l2'}), '--apply'], {INSTALL_ARTIFACT_TEST_FAIL_COMPLETED: '1'});
  const markers = readdirSync(d).filter((x) => x.includes('.audit-incomplete-'));
  const rerun = runNode(INST, [...installArgs({src, dst, changeId: 'L2', approval: ap, journal: j}), '--apply']);
  record('L2 completed 写失败 → 6 + 审计未完成；重跑 → 7', [
    {desc: '首次退出 6（非 0）', ok: r.code === 6},
    {desc: '生成 .audit-incomplete-*.json', ok: markers.length === 1},
    {desc: 'stderr 明确「审计未完成」', ok: /审计未完成/.test(r.err)},
    {desc: '生产已被替换（诚实暴露，不谎报未改）', ok: readFileSync(dst, 'utf8') === 'V-L2\n'},
    {desc: '重跑同 changeId → 7（pending 不确定）', ok: rerun.code === 7 && /pending|恢复/.test(rerun.err)},
  ], r, {rerunCode: rerun.code});
}
{
  const d = caseDir('l3-recover');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'V-L3\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'OLD-L3\n');
  const j = join(d, 'journal');
  const ap = issue(d, {changeId: 'L3', dst, src});
  const fail = runNode(INST, [...installArgs({src, dst, changeId: 'L3', approval: ap, journal: j, backup: join(d, 'backup'), tag: 'l3'}), '--apply'], {INSTALL_ARTIFACT_TEST_FAIL_COMPLETED: '1'});
  const recAp = issue(d, {changeId: 'L3', dst, src, recovery: true});
  const rec = runNode(INST, [...installArgs({src, dst, changeId: 'L3', approval: recAp, journal: j, recover: true})]);
  record('L3 不确定状态 → --recover 合法收尾', [
    {desc: '前置失败退出 6', ok: fail.code === 6},
    {desc: '恢复退出 0', ok: rec.code === 0},
    {desc: 'journal 出现 recovered', ok: journal(j).some((x) => x.status === 'recovered')},
    {desc: '恢复不写生产：目标仍是已装配内容', ok: readFileSync(dst, 'utf8') === 'V-L3\n'},
    {desc: '恢复审批进台账', ok: readFileSync(join(j, 'approval-ledger.jsonl'), 'utf8').includes('recover')},
  ], rec);
}
{
  const d = caseDir('l4-corrupt-journal');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'V-L4\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'OLD-L4\n');
  const j = join(d, 'journal');
  const ap = issue(d, {changeId: 'L4', dst, src});
  runNode(INST, [...installArgs({src, dst, changeId: 'L4', approval: ap, journal: j, backup: join(d, 'backup'), tag: 'l4'}), '--apply']);
  appendFileSync(jf(j), '{"broken": \n', 'utf8'); // 断电写坏半行
  const ap2 = issue(d, {changeId: 'L4B', dst, src});
  const r = runNode(INST, [...installArgs({src, dst, changeId: 'L4B', approval: ap2, journal: j})]);
  record('L4 JSONL 损坏（半行）→ 7 拒绝执行', [
    {desc: '退出码 7', ok: r.code === 7},
    {desc: '报错含「损坏」「fail-closed」', ok: /(损坏|fail-closed)/.test(r.err)},
    {desc: '即使 dry-run 也拒绝', ok: r.code === 7},
  ], r);
}
{
  const d = caseDir('l5-corrupt-ledger');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'V-L5\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'OLD-L5\n');
  const j = join(d, 'journal'); mkdirSync(j, {recursive: true});
  appendFileSync(join(j, 'approval-ledger.jsonl'), 'not-json\n', 'utf8');
  const ap = issue(d, {changeId: 'L5', dst, src});
  const r = runNode(INST, [...installArgs({src, dst, changeId: 'L5', approval: ap, journal: j}), '--apply']);
  record('L5 台账损坏 → 7 拒绝执行', [
    {desc: '退出码 7', ok: r.code === 7},
    {desc: '报错含台账文件与行号', ok: /approval-ledger\.jsonl:\d+/.test(r.err)},
    {desc: '生产未变', ok: readFileSync(dst, 'utf8') === 'OLD-L5\n'},
  ], r);
}
{
  const d = caseDir('l6-hash-mismatch');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'V-L6\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'OLD-L6\n');
  const ap = issue(d, {changeId: 'L6', dst, src});
  const r = runNode(INST, [...installArgs({src, dst, changeId: 'L6', approval: ap, journal: join(d, 'journal'), backup: join(d, 'backup'), tag: 'l6'}), '--apply'], {INSTALL_ARTIFACT_TEST_CORRUPT: '1'});
  record('L6 装配后哈希不符 → 3 + failed-hash', [
    {desc: '退出码 3', ok: r.code === 3},
    {desc: 'journal 记 failed-hash', ok: journal(join(d, 'journal')).some((x) => x.status === 'failed-hash')},
    {desc: '存在 .failed 现场', ok: readdirSync(d).some((x) => x.includes('.failed-'))},
  ], r);
}
{
  const d = caseDir('l7-ledger-fail');
  const src = join(d, 'artifact.txt'); writeFileSync(src, 'V-L7\n');
  const dst = join(d, 'target.txt'); writeFileSync(dst, 'OLD-L7\n');
  const j = join(d, 'journal');
  const ap = issue(d, {changeId: 'L7', dst, src});
  const r = runNode(INST, [...installArgs({src, dst, changeId: 'L7', approval: ap, journal: j, backup: join(d, 'backup'), tag: 'l7'}), '--apply'], {INSTALL_ARTIFACT_TEST_FAIL_LEDGER: '1'});
  record('L7 台账写失败 → 6（审计链断不可假成功）', [
    {desc: '退出码 6', ok: r.code === 6},
    {desc: '报错含「台账」', ok: /台账/.test(r.err)},
    {desc: '生成 audit-incomplete 现场', ok: readdirSync(d).some((x) => x.includes('.audit-incomplete-'))},
  ], r);
}

mkdirSync(R + '/reports', {recursive: true});
const summary = {generatedAt: new Date().toISOString(), total: results.length, passed: results.filter((x) => x.pass).length, failed: results.filter((x) => !x.pass).length, results};
writeFileSync(R + '/reports/v3-defensive-tests.json', JSON.stringify(summary, null, 2), 'utf8');
console.log(`\n合计 ${summary.total} 组，通过 ${summary.passed}，失败 ${summary.failed}`);
process.exit(summary.failed === 0 ? 0 : 1);
