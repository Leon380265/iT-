#!/usr/bin/env node
/**
 * install-artifact.mjs v3 —— 生产装配器（签名审批 + 审计失败关闭）
 * 相对 v2 的变更：
 *  1) 审批升级为 Ed25519 签名：不再信任审批 JSON 的自报字段，只用信任库公钥验签，
 *     且签名内容严格绑定 changeId / dst / srcSha256 / reason / approvedBy / 有效期 / nonce；
 *  2) 审批防重放：journal 里同 changeId 已完成 → 5；审批台账（approval-ledger.jsonl）里
 *     approvalId 已用过 → 5；台账/日志读不出来或 JSONL 损坏 → 7（fail-closed，绝不默认放行）；
 *  3) completed 写失败不再返回 0：写 `.audit-incomplete-<tag>.json`、提示「审计未完成」、退出 6；
 *  4) 台账写入失败同样退出 6（否则审计链断，重放可乘）；
 *  5) 新增 --recover：用于「pending 但无 completed」的不确定状态，需 recovery 用途的签名审批，只补记不写生产。
 * 退出码：0 成功/no-op；2 参数或审批不合格；3 备份/哈希/替换失败；4 pending 日志不可写；
 *         5 重放/无需恢复；6 生产已替换但审计未完成；7 日志状态不确定或损坏（拒绝执行）
 * 测试钩子：INSTALL_ARTIFACT_TEST_CORRUPT=1            → 替换前篡改一字节
 *           INSTALL_ARTIFACT_TEST_FAIL_COMPLETED=1    → 强制 completed 写失败
 *           INSTALL_ARTIFACT_TEST_FAIL_LEDGER=1       → 强制台账写失败
 */
import {readFileSync, writeFileSync, renameSync, existsSync, mkdirSync, statSync, copyFileSync, appendFileSync, openSync, writeSync, fsyncSync, closeSync, readdirSync, unlinkSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join, dirname, basename} from 'node:path';
import {hostname, userInfo} from 'node:os';
import {verifyApproval} from '../lib/approval.mjs';

const args = process.argv.slice(2);
const get = (n, d = null) => {
  const i = args.indexOf('--' + n);
  if (i >= 0 && args[i + 1] && !args[i + 1].startsWith('--')) return args[i + 1];
  return args.includes('--' + n) ? true : d;
};
const has = (n) => args.includes('--' + n);

const SRC = get('src');
const DST = get('dst');
const ACTOR = get('actor');
const REASON = get('reason');
const CHANGE_ID = get('change-id');
const APPROVAL = get('approval');
const TRUST = get('trust-store') || 'D:/iT/audit-archive-20261202/keys/trusted-approvers.json';
const EXPECT = get('expect-sha256');
const APPLY = has('apply');
const RECOVER = has('recover');
const JSON_META = has('json-meta');
const PRESERVE_MTIME = has('preserve-mtime');
const FORCE_SAME = has('force-same');
const RUN_TAG = get('tag') || ('run-' + ts());
const JOURNAL_DIR = get('journal-dir') || 'D:/iT/dsh-home/im-bridge/install-journal';
const BACKUP_DIR = get('backup-dir') || null;
const LEDGER = join(JOURNAL_DIR, 'approval-ledger.jsonl');

const now = Date.now();
const at = new Date(now).toISOString();
const die = (msg, code) => { console.error('✗ ' + msg); process.exit(code); };
const shaFile = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const shaBuf = (b) => createHash('sha256').update(b).digest('hex');

if (!SRC || !DST) die('必须提供 --src 与 --dst', 2);
if (!ACTOR) die('必须提供 --actor', 2);
if (!REASON) die('必须提供 --reason', 2);
if (!existsSync(SRC)) die('源文件不存在：' + SRC, 2);
if (!CHANGE_ID) die('必须提供 --change-id（审批绑定键）', 2);
if (existsSync(JOURNAL_DIR) && !statSync(JOURNAL_DIR).isDirectory()) die('journal 路径被一个非目录文件占用，拒绝执行：' + JOURNAL_DIR, 4);
if (!APPROVAL) die('必须提供 --approval（签名审批文件）', 2);
if (!existsSync(APPROVAL)) die('审批文件不存在：' + APPROVAL, 2);

const srcSha = shaFile(SRC);
const srcStat = statSync(SRC);
if (EXPECT && srcSha !== String(EXPECT).toLowerCase()) die(`源哈希不符：期望 ${EXPECT} / 实际 ${srcSha}`, 2);

const dstExists = existsSync(DST);
let dstShaBefore = null;
if (dstExists) {
  try { dstShaBefore = shaFile(DST); }
  catch (e) { die('目标文件被占用/不可读，已终止，生产文件未动：' + String((e && e.code) || e), 3); }
}

// 审批验签（在任何写操作之前）
const ver = verifyApproval({approvalPath: APPROVAL, trustStorePath: TRUST, changeId: CHANGE_ID, dst: DST, srcSha256: srcSha, reason: REASON, now, allowRecovery: RECOVER});
if (!ver.ok) die('审批不通过（' + ver.reason + '）', ver.code || 2);
const approval = ver.payload;

// 日志与台账完整性（fail-closed）
let entries;
try { entries = readAll(JOURNAL_DIR); }
catch (e) { die('装配日志/台账损坏，拒绝执行（fail-closed）：' + e.message, 7); }

if (RECOVER) {
  const done = entries.some((x) => x.changeId === CHANGE_ID && x.status === 'completed');
  if (done) die('该 changeId 已有 completed 记录，无需恢复', 5);
  const pend = entries.filter((x) => x.changeId === CHANGE_ID && x.status === 'pending').pop();
  if (!pend) die('该 changeId 没有 pending 记录，无可恢复', 5);
  try {
    appendJournal(JOURNAL_DIR, {kind: 'recover', changeId: CHANGE_ID, approvalId: approval.approvalId, actor: ACTOR, host: hostname(), reason: 'recover: ' + REASON, recoveredFrom: pend.id, at: new Date().toISOString(), status: 'recovered', verified: false, note: 'pending 未完成，人工确认后补记'});
    appendLedger(LEDGER, {approvalId: approval.approvalId, changeId: CHANGE_ID, usedAt: new Date().toISOString(), mode: 'recover'});
  } catch (e) { die('恢复补记失败：' + e.message, 6); }
  console.log(JSON.stringify({result: 'recovered', changeId: CHANGE_ID, approvalId: approval.approvalId}, null, 2));
  process.exit(0);
}

if (entries.some((x) => x.changeId === CHANGE_ID && x.status === 'completed')) die(`changeId 已执行过，拒绝重放：${CHANGE_ID}`, 5);
if (entries.some((x) => x.approvalId === approval.approvalId && (x.status === 'completed' || x.status === 'ledger-used' || x.status === 'recovered'))) die('该审批已使用过，拒绝重放：' + approval.approvalId, 5);
if (entries.some((x) => x.approvalId === approval.approvalId && x.status === 'pending')) die('该审批已有 pending 记录，状态不确定，请用 --recover 收尾后再重试', 7);
const uncertain = entries.filter((x) => x.changeId === CHANGE_ID && x.status === 'pending' && !entries.some((y) => y.changeId === CHANGE_ID && ['completed', 'recovered'].includes(y.status)));
if (uncertain.length) die('该 changeId 存在未收尾的 pending（疑似断电/中断），拒绝执行；请先 --recover', 7);
// staging 残留 fail-closed：上次中断留下的半成品必须人工确认清理，不能悄悄覆盖
try {
  const left = readdirSync(dirname(DST)).filter((f) => f.startsWith(basename(DST) + '.staging-'));
  if (left.length) die('检测到 staging 残留，拒绝装配（请人工确认并清理）：' + left.join(', '), 7);
} catch (e) {
  if (String(e && e.code) === 'ENOENT') { /* 目标目录尚未创建，无残留 */ }
  else if (!String(e && e.message).startsWith('检测到')) die('staging 残留检查失败（fail-closed）：' + String((e && e.message) || e), 7);
}

if (dstExists && dstShaBefore === srcSha && !FORCE_SAME) {
  console.log(JSON.stringify({result: 'no-op', reason: '目标与源哈希相同，无需装配', dst: DST, sha256: srcSha}, null, 2));
  process.exit(0);
}

const backupPath = dstExists ? (BACKUP_DIR ? join(BACKUP_DIR, basename(DST) + '.bak-' + RUN_TAG) : DST + '.bak-' + RUN_TAG) : null;
const plan = {
  version: 3, dryRun: !APPLY, at, actor: ACTOR, host: hostname(), osUser: (userInfo() || {}).username || '',
  reason: REASON, changeId: CHANGE_ID, approvalId: approval.approvalId, approvedBy: approval.approvedBy, approvedAt: approval.issuedAt,
  keyId: approval.keyId, expiresAt: approval.expiresAt,
  src: SRC, srcSha256: srcSha, srcBytes: srcStat.size, dst: DST, dstExists, dstSha256Before: dstShaBefore, backup: backupPath,
  jsonMeta: JSON_META, journalDir: JOURNAL_DIR,
};
if (!APPLY) {
  console.log('=== 装配计划（dry-run，审批已验签通过） ===');
  console.log(JSON.stringify(plan, null, 2));
  process.exit(0);
}

// pending 预检：写不进就拒绝装配
try { mkdirSync(JOURNAL_DIR, {recursive: true}); }
catch (e) { die('journal 目录不可用，已终止，生产文件未动：' + String((e && e.code) || e), 4); }
const jbase = {
  kind: 'install', changeId: CHANGE_ID, approvalId: approval.approvalId, actor: ACTOR, host: hostname(), osUser: plan.osUser,
  reason: REASON, approvedBy: approval.approvedBy, approvedAt: approval.issuedAt, keyId: approval.keyId,
  target: {src: SRC, dst: DST, backup: backupPath}, srcSha256: srcSha, dstSha256Before: dstShaBefore, bytes: srcStat.size,
  jsonMeta: JSON_META, at: now, recordedAt: Date.now(),
};
try { appendJournal(JOURNAL_DIR, {...jbase, id: jetId(), status: 'pending', verified: false, phase: 'preflight'}); }
catch (e) { die('journal 预检写入失败，已终止，生产文件未动：' + String((e && e.message) || e), 4); }

// 审批原件归档：探针需要它来区分「合法装配」与「非法篡改」
try {
  const adir = join(JOURNAL_DIR, 'approvals');
  mkdirSync(adir, {recursive: true});
  const apCopy = join(adir, approval.approvalId + '.json');
  if (!existsSync(apCopy)) copyFileSync(APPROVAL, apCopy);
} catch (e) {
  die('审批原件归档失败，已终止，生产文件未动（审计链必须先于替换）：' + String((e && e.message) || e), 4);
}

if (dstExists) {
  if (existsSync(backupPath)) die('备份已存在，拒绝覆盖：' + backupPath, 3);
  try {
    mkdirSync(dirname(backupPath), {recursive: true});
    copyFileSync(DST, backupPath);
    if (shaFile(backupPath) !== dstShaBefore) die('备份哈希与备份前不一致：' + backupPath, 3);
  } catch (e) {
    appendJournal(JOURNAL_DIR, {...jbase, id: jetId(), status: 'failed-backup', verified: false, phase: 'failed', note: String((e && e.message) || e)});
    die('备份失败，生产文件未动：' + String((e && e.message) || e), 3);
  }
  console.log('✓ 已备份 → ' + backupPath);
}
// 测试钩子 + 替换前复检：备份在装配窗口内被替换/篡改必须拒绝，不能等到事后
if (process.env.INSTALL_ARTIFACT_TEST_TAMPER_BACKUP === '1' && backupPath) writeFileSync(backupPath, 'tampered-by-test');
if (backupPath) {
  let recheck = null;
  try { recheck = shaFile(backupPath); } catch (e) {
    appendJournal(JOURNAL_DIR, {...jbase, id: jetId(), status: 'failed-backup', verified: false, phase: 'failed', note: '备份替换前不可读: ' + String((e && e.message) || e)});
    die('备份在替换前不可读，生产文件未动：' + backupPath, 3);
  }
  if (recheck !== dstShaBefore) {
    appendJournal(JOURNAL_DIR, {...jbase, id: jetId(), status: 'failed-backup', verified: false, phase: 'failed', note: '备份在替换前被替换/篡改'});
    die('备份在替换前被替换/篡改，拒绝装配，生产文件未动：' + backupPath, 3);
  }
}

let payload;
if (JSON_META) {
  let doc;
  try { doc = JSON.parse(readFileSync(SRC, 'utf8')); } catch { die('--json-meta 但源不是合法 JSON', 2); }
  Object.assign(doc, {installedBy: ACTOR, installedAt: at, installedFrom: basename(SRC), installedSrcSha256: srcSha, installedChangeId: CHANGE_ID, installedApprovalId: approval.approvalId});
  payload = Buffer.from(JSON.stringify(doc), 'utf8');
} else payload = readFileSync(SRC);
const expectedAfter = shaBuf(payload);

const staging = DST + '.staging-' + RUN_TAG;
try {
  mkdirSync(dirname(DST), {recursive: true});
  const fd = openSync(staging, 'w');
  writeSync(fd, payload);
  if (PRESERVE_MTIME) { const {utimesSync} = await import('node:fs'); utimesSync(staging, srcStat.atime, srcStat.mtime); }
  fsyncSync(fd);
  closeSync(fd);
} catch (e) {
  try { unlinkSync(staging); } catch {}
  appendJournal(JOURNAL_DIR, {...jbase, id: jetId(), status: 'failed-stage', verified: false, phase: 'failed', note: String((e && e.message) || e)});
  die('staging 写入失败，生产文件未动：' + String((e && e.message) || e), 3);
}
if (process.env.INSTALL_ARTIFACT_TEST_CORRUPT === '1') {
  const buf = readFileSync(staging);
  buf[buf.length - 1] = buf[buf.length - 1] ^ 0x01;
  writeFileSync(staging, buf);
}

if (process.env.INSTALL_ARTIFACT_TEST_CRASH_BEFORE_RENAME === '1') {
  console.error('✗ 测试钩子：rename 前模拟断电（staging 已落盘，生产未替换）');
  process.exit(137);
}
let renamed = false;
for (let attempt = 1; attempt <= 3 && !renamed; attempt++) {
  try { renameSync(staging, DST); renamed = true; }
  catch (e) {
    const transient = ['EPERM', 'EACCES', 'EBUSY'].includes(e && e.code);
    if (!transient || attempt === 3) {
      try { unlinkSync(staging); } catch {}
      appendJournal(JOURNAL_DIR, {...jbase, id: jetId(), status: 'failed-rename', verified: false, phase: 'failed', note: `rename 失败（${e && e.code}）`});
      die(`替换失败（${e && e.code}），生产文件保持原样，备份保留：${backupPath || '无'}`, 3);
    }
    await new Promise((r) => setTimeout(r, 120 * attempt));
  }
}
console.log('✓ 已原子替换 → ' + DST);

const dstShaAfter = shaFile(DST);
if (dstShaAfter !== expectedAfter) {
  const marker = DST + '.failed-' + RUN_TAG + '.json';
  try { writeFileSync(marker, JSON.stringify({...plan, expectedAfter, actualAfter: dstShaAfter, backupPath}, null, 2)); } catch {}
  appendJournal(JOURNAL_DIR, {...jbase, id: jetId(), status: 'failed-hash', verified: false, phase: 'failed', note: `expected=${expectedAfter} actual=${dstShaAfter}`});
  die(`装配后哈希不一致：expected ${expectedAfter} / actual ${dstShaAfter}。现场：${marker}；备份 ${backupPath || '无'}`, 3);
}

// completed：失败即「审计未完成」，退出 6，绝不返回 0
const incomplete = (why) => {
  const marker = DST + '.audit-incomplete-' + RUN_TAG + '.json';
  try {
    writeFileSync(marker, JSON.stringify({...plan, dstSha256After: dstShaAfter, backupPath, why, at: at, instruction: '生产已替换但审计未完成：核对 backupPath，人工补记后再恢复装配流程'}, null, 2));
  } catch {}
  console.error('✗ 审计未完成：' + why + '。生产已被替换，现场：' + marker + '；备份：' + (backupPath || '无'));
  process.exit(6);
};
try {
  if (process.env.INSTALL_ARTIFACT_TEST_FAIL_COMPLETED === '1') throw new Error('测试钩子：completed 写失败');
  appendJournal(JOURNAL_DIR, {...jbase, id: jetId(), status: 'completed', verified: true, phase: 'completed', dstSha256After: dstShaAfter, appliedAt: new Date().toISOString()});
} catch (e) { incomplete('completed 日志写入失败（' + e.message + '）'); }

// 台账：记录审批已使用；失败同样视为审计未完成
try {
  if (process.env.INSTALL_ARTIFACT_TEST_FAIL_LEDGER === '1') throw new Error('测试钩子：台账写失败');
  appendLedger(LEDGER, {approvalId: approval.approvalId, changeId: CHANGE_ID, usedAt: new Date().toISOString(), mode: 'install', dstSha256After: dstShaAfter});
} catch (e) { incomplete('审批台账写入失败（' + e.message + '），该审批可能被重复使用'); }

const sidecar = DST + '.install.json';
try { writeFileSync(sidecar, JSON.stringify({...plan, dstSha256After: dstShaAfter, approvalId: approval.approvalId, status: 'completed', verified: true}, null, 2)); }
catch (e) { console.error('⚠ sidecar 写入失败（不影响审计链）：' + e.message); }

console.log(JSON.stringify({result: 'ok', changeId: CHANGE_ID, approvalId: approval.approvalId, dst: DST, dstSha256After: dstShaAfter, backup: backupPath, journalDir: JOURNAL_DIR}, null, 2));
process.exit(0);

/* ---------- helpers ---------- */
function ts() { return new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14); }
function jetId() { return 'install-' + ts() + '-' + Math.random().toString(36).slice(2, 7); }
function journalFile(dir) { return join(dir, `install-${new Date().toISOString().slice(0, 10)}.jsonl`); }
function appendJournal(dir, obj) { appendFileSync(journalFile(dir), JSON.stringify(obj) + '\n', 'utf8'); }
function appendLedger(file, obj) { appendFileSync(file, JSON.stringify(obj) + '\n', 'utf8'); }

function parseJsonl(file) {
  const out = [];
  const text = readFileSync(file, 'utf8');
  const lines = text.split('\n');
  lines.forEach((l, i) => {
    if (!l.trim()) return;
    try { out.push(JSON.parse(l)); }
    catch (e) { throw new Error(`${file}:${i + 1} JSONL 损坏（${e.message}）`); }
  });
  return out;
}
function readAll(dir) {
  const entries = [];
  if (!existsSync(dir)) return entries;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) {
    const file = join(dir, f);
    const rows = parseJsonl(file);
    for (const r of rows) {
      if (f === 'approval-ledger.jsonl') {
        if (!r || typeof r.approvalId !== 'string') throw new Error(`${file} 台账行缺少 approvalId`);
        entries.push({...r, status: 'ledger-used'});
        continue;
      }
      if (!r || typeof r.status !== 'string') throw new Error(`${file} 存在缺少 status 的记录`);
      entries.push(r);
    }
  }
  return entries;
}
