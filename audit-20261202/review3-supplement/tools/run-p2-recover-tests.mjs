#!/usr/bin/env node
/**
 * run-p2-recover-tests.mjs —— P2「rename 后断电 / 哈希不一致」专项验证
 * 仅在 .p2-tests 沙箱运行，不碰生产 D:\iT\dsh-home。
 *
 * 关键命题：
 *   A. v3 内置 --recover 只补记，不写/不 rename DST；
 *   B. 生产被二次篡改（哈希不一致）后，内置 --recover 不会覆盖它；
 *   C. 独立的 recover-v3.mjs 能在补记前识别 HASH_CONFLICT，退 7，并保持 DST 原样；
 *   D. 目标仍为 before 哈希（rename 未发生）时，recover-v3 判定 NOT_APPLIED，安全补记且不覆盖；
 *   E. 目标等于预期 after 哈希时，recover-v3 判定 APPLIED_VERIFIED，安全补记且不覆盖。
 */
import {spawnSync} from 'node:child_process';
import {readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, readdirSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash, generateKeyPairSync} from 'node:crypto';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const INST = join(HERE, 'install-artifact-v3.mjs');
const ISSUE = join(HERE, 'issue-approval.mjs');
const RECOVER = join(HERE, 'recover-v3.mjs');
const TRUST = join(HERE, 'trusted-approvers-test.json');
const KEY = join(HERE, 'test-ed25519.pem');
const ROOT = join(HERE, '.p2-tests');
const results = [];

function sha(p) { return createHash('sha256').update(readFileSync(p)).digest('hex'); }
function run(script, args, env = {}) {
  const r = spawnSync(process.execPath, [script, ...args], {encoding: 'utf8', timeout: 60000, env: {...process.env, ...env}});
  return {code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim()};
}
function install(s, changeId, approval, reason, env = {}, extra = []) {
  return run(INST, ['--src', s.src, '--dst', s.dst, '--actor', 'doubao', '--reason', reason, '--change-id', changeId, '--approval', approval, '--trust-store', TRUST, '--journal-dir', s.journal, '--backup-dir', s.backup, '--tag', changeId.toLowerCase(), '--apply', ...extra], env);
}
function issue(s, changeId, reason, recovery = false) {
  const out = join(s.dir, `approval-${changeId}${recovery ? '-recover' : ''}.json`);
  const args = ['--key', KEY, '--key-id', 'test-2026-12', '--change-id', changeId, '--dst', s.dst, '--src', s.src, '--reason', reason, '--approved-by', 'Tester', '--out', out];
  if (recovery) args.push('--recovery');
  const r = run(ISSUE, args);
  if (r.code !== 0) throw new Error('issue failed: ' + r.err + r.out);
  return out;
}
function caseDir(name) { const d = join(ROOT, name); rmSync(d, {recursive: true, force: true}); mkdirSync(d, {recursive: true}); return d; }
function setup(name, tag) {
  const dir = caseDir(name);
  const src = join(dir, 'src.txt'); const dst = join(dir, 'dst.txt');
  writeFileSync(src, `NEW-${tag}-` + 'B'.repeat(40), 'utf8');
  writeFileSync(dst, `OLD-${tag}-` + 'A'.repeat(40), 'utf8');
  return {dir, src, dst, journal: join(dir, 'journal'), backup: join(dir, 'backup')};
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
function record(name, checks, extra = {}) {
  const pass = checks.every((c) => c.ok);
  results.push({case: name, pass, checks, ...extra});
  console.log(`[${pass ? 'PASS' : 'FAIL'}] ${name}`);
  checks.forEach((c) => console.log(`   ${c.ok ? '✓' : '✗'} ${c.desc}`));
}

mkdirSync(ROOT, {recursive: true});
if (!existsSync(KEY) || !existsSync(TRUST)) {
  const {publicKey, privateKey} = generateKeyPairSync('ed25519');
  writeFileSync(KEY, privateKey.export({type: 'pkcs8', format: 'pem'}), 'utf8');
  writeFileSync(TRUST, JSON.stringify({version: 3, keys: [{keyId: 'test-2026-12', subject: 'Tester', publicKeyPem: publicKey.export({type: 'spki', format: 'pem'}), validFrom: '2026-12-01T00:00:00.000Z', validTo: '2027-12-31T23:59:59.000Z', allowedDstPrefixes: []}]}, null, 2) + '\n', 'utf8');
}

// A/B/C：rename 后 completed 失败 → 生产变成 NEW；再被篡改为 ATTACK；内置 recover 不覆盖；独立 recover 检测冲突
{
  const s = setup('a-hash-mismatch-after-recover', 'P2A'); const cid = 'P2-A';
  const installReason = 'P2 安装'; const recoverReason = 'P2 恢复';
  const ap = issue(s, cid, installReason);
  const apRec = issue(s, cid, recoverReason, true);
  const apRec2 = issue(s, cid, recoverReason, true);
  const before = sha(s.dst);
  const r = install(s, cid, ap, installReason, {INSTALL_ARTIFACT_TEST_FAIL_COMPLETED: '1'});
  const afterInstall = sha(s.dst);
  const marker = readdirSync(s.dir).filter((f) => f.startsWith('dst.txt.audit-incomplete-'));
  // 模拟断电后生产被二次篡改
  writeFileSync(s.dst, 'ATTACKER-CONTENT-' + 'X'.repeat(40), 'utf8');
  const tampered = sha(s.dst);
  const recBuiltin = run(INST, ['--src', s.src, '--dst', s.dst, '--actor', 'doubao', '--reason', recoverReason, '--change-id', cid, '--approval', apRec, '--trust-store', TRUST, '--journal-dir', s.journal, '--backup-dir', s.backup, '--tag', 'p2a-recover', '--recover']);
  const afterBuiltin = sha(s.dst);
  const recVerify = run(RECOVER, ['--change-id', cid, '--src', s.src, '--dst', s.dst, '--reason', recoverReason, '--approval', apRec2, '--trust-store', TRUST, '--journal-dir', s.journal, '--actor', 'doubao']);
  const afterVerify = sha(s.dst);
  let doc = {}; try { doc = JSON.parse(recVerify.out); } catch {}
  record('P2-A 哈希不一致：内置 recover 不覆盖 + 独立 recover 识别冲突', [
    {desc: '装配 completed 失败退 6', ok: r.code === 6},
    {desc: '安装后 DST 已变为源内容', ok: afterInstall === sha(s.src)},
    {desc: '生成 audit-incomplete 标记', ok: marker.length === 1},
    {desc: '篡改后 DST 哈希为攻击者内容', ok: tampered !== afterInstall},
    {desc: '内置 --recover 退 0（只补记）', ok: recBuiltin.code === 0},
    {desc: '内置 --recover 后 DST 未被覆盖（仍是篡改哈希）', ok: afterBuiltin === tampered},
    {desc: '独立 recover-v3 退 7（HASH_CONFLICT）', ok: recVerify.code === 7},
    {desc: '独立 recover-v3 报告 state=HASH_CONFLICT', ok: doc.state === 'HASH_CONFLICT'},
    {desc: '独立 recover-v3 后 DST 仍未被覆盖', ok: afterVerify === tampered},
    {desc: '独立 recover-v3 写明 actionTaken=NONE', ok: /NONE/.test(doc.actionTaken || '')},
  ], {before, afterInstall, tampered, afterBuiltin, afterVerify, builtinCode: recBuiltin.code, verifyCode: recVerify.code, verifyDoc: doc});
}

// D：rename 前断电 → DST 仍是 OLD；独立 recover 判定 NOT_APPLIED，安全补记，不覆盖
{
  const s = setup('d-not-applied', 'P2D'); const cid = 'P2-D';
  const installReason = 'P2 安装'; const recoverReason = 'P2 恢复';
  const ap = issue(s, cid, installReason);
  const apRec = issue(s, cid, recoverReason, true);
  const before = sha(s.dst);
  const r = install(s, cid, ap, installReason, {INSTALL_ARTIFACT_TEST_CRASH_BEFORE_RENAME: '1'});
  const rec = run(RECOVER, ['--change-id', cid, '--src', s.src, '--dst', s.dst, '--reason', recoverReason, '--approval', apRec, '--trust-store', TRUST, '--journal-dir', s.journal, '--actor', 'doubao', '--apply']);
  const after = sha(s.dst);
  let doc = {}; try { doc = JSON.parse(rec.out); } catch {}
  record('P2-D rename 未发生：判定 NOT_APPLIED 且不覆盖', [
    {desc: '模拟断电退 137', ok: r.code === 137},
    {desc: 'DST 仍为 before 哈希', ok: after === before},
    {desc: '独立 recover --apply 退 0', ok: rec.code === 0},
    {desc: 'state=NOT_APPLIED', ok: doc.state === 'NOT_APPLIED'},
    {desc: '补记后 DST 仍未变', ok: sha(s.dst) === before},
    {desc: 'journal 有 recovered', ok: entries(s).some((x) => x.changeId === cid && x.status === 'recovered')},
  ], {before, after, code: rec.code, doc});
}

// E：completed 失败但 DST 就是预期 NEW；独立 recover 判定 APPLIED_VERIFIED，安全补记，不覆盖
{
  const s = setup('e-applied-verified', 'P2E'); const cid = 'P2-E';
  const installReason = 'P2 安装'; const recoverReason = 'P2 恢复';
  const ap = issue(s, cid, installReason);
  const apRec = issue(s, cid, recoverReason, true);
  const r = install(s, cid, ap, installReason, {INSTALL_ARTIFACT_TEST_FAIL_COMPLETED: '1'});
  const afterInstall = sha(s.dst);
  const rec = run(RECOVER, ['--change-id', cid, '--src', s.src, '--dst', s.dst, '--reason', recoverReason, '--approval', apRec, '--trust-store', TRUST, '--journal-dir', s.journal, '--actor', 'doubao', '--apply']);
  const after = sha(s.dst);
  let doc = {}; try { doc = JSON.parse(rec.out); } catch {}
  record('P2-E 目标等于预期 after：判定 APPLIED_VERIFIED 且不覆盖', [
    {desc: '装配 completed 失败退 6', ok: r.code === 6},
    {desc: 'DST 等于 src 哈希', ok: afterInstall === sha(s.src)},
    {desc: '独立 recover --apply 退 0', ok: rec.code === 0},
    {desc: 'state=APPLIED_VERIFIED', ok: doc.state === 'APPLIED_VERIFIED'},
    {desc: '补记后 DST 未变', ok: after === afterInstall},
    {desc: 'journal 有 recovered 且 verified=true', ok: entries(s).some((x) => x.changeId === cid && x.status === 'recovered' && x.verified === true)},
  ], {afterInstall, after, code: rec.code, doc});
}

// F：目标缺失 → fail-closed，不重建
{
  const s = setup('f-target-missing', 'P2F'); const cid = 'P2-F';
  const installReason = 'P2 安装'; const recoverReason = 'P2 恢复';
  const ap = issue(s, cid, installReason);
  const apRec = issue(s, cid, recoverReason, true);
  const r = install(s, cid, ap, installReason, {INSTALL_ARTIFACT_TEST_FAIL_COMPLETED: '1'});
  rmSync(s.dst, {force: true});
  const rec = run(RECOVER, ['--change-id', cid, '--src', s.src, '--dst', s.dst, '--reason', recoverReason, '--approval', apRec, '--trust-store', TRUST, '--journal-dir', s.journal, '--actor', 'doubao', '--apply']);
  let doc = {}; try { doc = JSON.parse(rec.out); } catch {}
  record('P2-F 目标缺失：fail-closed，不重建', [
    {desc: '装配 completed 失败退 6', ok: r.code === 6},
    {desc: '独立 recover 退 7', ok: rec.code === 7},
    {desc: 'state=TARGET_MISSING', ok: doc.state === 'TARGET_MISSING'},
    {desc: 'DST 仍不存在（未重建）', ok: !existsSync(s.dst)},
  ], {code: rec.code, doc});
}

const passed = results.filter((r) => r.pass).length;
const report = {generatedAt: new Date().toISOString(), total: results.length, passed, failed: results.length - passed, results};
writeFileSync(join(HERE, 'p2-recover-tests.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
console.log(`\n合计 ${results.length} 组，通过 ${passed}，失败 ${results.length - passed}`);
process.exit(passed === results.length ? 0 : 1);
