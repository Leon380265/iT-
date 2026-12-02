#!/usr/bin/env node
/**
 * install-artifact.mjs v2 — 生产装配器（审计版）
 * 相对 v1 的变更：
 *  1) --apply 强制 --change-id + --approval（审批文件），杜绝随手一拷；
 *  2) 装配前先写 journal pending（预检），写不进直接终止，不碰生产；
 *  3) 备份后校验备份哈希；装配后校验目标哈希，不一致留 .failed 现场并退出 3；
 *  4) staging 与目标同目录（同卷），fsync 后 rename，rename 对 EPERM/EBUSY 重试；
 *  5) 同一 changeId 已完成过 → 拒绝重放（退出 5）；
 *  6) 目标与源同哈希 → 默认 no-op 退出 0（不写 journal、不留备份）。
 * 退出码：0 成功/no-op；2 参数或审批失败；3 备份/哈希/替换失败；4 journal 不可写；5 重放
 * 测试钩子：INSTALL_ARTIFACT_TEST_CORRUPT=1 → 替换前篡改一字节，模拟「写完才发现内容不对」
 */

import {readFileSync, writeFileSync, renameSync, existsSync, mkdirSync, statSync, copyFileSync, appendFileSync, openSync, writeSync, fsyncSync, closeSync, readdirSync, unlinkSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join, dirname, basename} from 'node:path';
import {hostname, userInfo} from 'node:os';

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
const EXPECT = get('expect-sha256');
const APPLY = has('apply');
const JSON_META = has('json-meta');
const PRESERVE_MTIME = has('preserve-mtime');
const FORCE_SAME = has('force-same');
const RUN_TAG = get('tag') || ('run-' + ts());
const JOURNAL_DIR = get('journal-dir') || 'D:/iT/dsh-home/im-bridge/install-journal';
const BACKUP_DIR = get('backup-dir') || null;

const now = Date.now();
const at = new Date(now).toISOString();
const die = (msg, code) => { console.error('✗ ' + msg); process.exit(code); };
const shaFile = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const shaBuf = (b) => createHash('sha256').update(b).digest('hex');
const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+$/g, '').toLowerCase();

if (!SRC || !DST) die('必须提供 --src 与 --dst', 2);
if (!ACTOR) die('必须提供 --actor', 2);
if (!REASON) die('必须提供 --reason', 2);
if (!existsSync(SRC)) die('源文件不存在：' + SRC, 2);

const srcSha = shaFile(SRC);
const srcStat = statSync(SRC);
if (EXPECT && srcSha !== String(EXPECT).toLowerCase()) die(`源哈希不符：期望 ${EXPECT} / 实际 ${srcSha}`, 2);

const dstExists = existsSync(DST);
let dstShaBefore = null;
if (dstExists) {
  try { dstShaBefore = shaFile(DST); }
  catch (e) { die('目标文件被占用/不可读，已终止，生产文件未动：' + String((e && e.code) || e), 3); }
}
const backupPath = dstExists ? (BACKUP_DIR ? join(BACKUP_DIR, basename(DST) + '.bak-' + RUN_TAG) : DST + '.bak-' + RUN_TAG) : null;

if (dstExists && dstShaBefore === srcSha && !FORCE_SAME) {
  console.log(JSON.stringify({result: 'no-op', reason: '目标与源哈希相同，无需装配', dst: DST, sha256: srcSha}, null, 2));
  process.exit(0);
}

const plan = {
  version: 2, dryRun: !APPLY, at, actor: ACTOR, host: hostname(), osUser: (userInfo() || {}).username || '',
  reason: REASON, changeId: CHANGE_ID || null, approvalFile: APPROVAL || null,
  src: SRC, srcSha256: srcSha, srcBytes: srcStat.size, srcMtime: srcStat.mtime.toISOString(),
  dst: DST, dstExists, dstSha256Before: dstShaBefore, backup: backupPath,
  jsonMeta: JSON_META, preserveMtime: PRESERVE_MTIME, journalDir: JOURNAL_DIR,
};
if (!APPLY) {
  console.log('=== 装配计划（dry-run） ===');
  console.log(JSON.stringify(plan, null, 2));
  console.log('\n--apply 时必须同时提供 --change-id 与 --approval（审批文件）。');
  process.exit(0);
}

if (!CHANGE_ID) die('--apply 必须提供 --change-id', 2);
if (!APPROVAL) die('--apply 必须提供 --approval', 2);
if (!existsSync(APPROVAL)) die('审批文件不存在：' + APPROVAL, 2);
let approval;
try { approval = JSON.parse(readFileSync(APPROVAL, 'utf8')); } catch { die('审批文件不是合法 JSON', 2); }
if (norm(approval.dst) !== norm(DST)) die('审批文件的 dst 与实际目标不一致', 2);
if (String(approval.changeId) !== String(CHANGE_ID)) die('审批文件的 changeId 与实际不一致', 2);
if (String(approval.srcSha256).toLowerCase() !== srcSha) die('审批文件的 srcSha256 与实际不一致', 2);
if (!approval.approvedBy || !approval.approvedAt) die('审批文件缺少 approvedBy / approvedAt', 2);
plan.approvedBy = approval.approvedBy;
plan.approvedAt = approval.approvedAt;

try { mkdirSync(JOURNAL_DIR, {recursive: true}); }
catch (e) { die('journal 目录不可用，已终止，生产文件未动：' + String((e && e.code) || e), 4); }
const dup = findInJournal(JOURNAL_DIR, CHANGE_ID, 'completed');
if (dup) die(`changeId 已执行过，拒绝重放：${CHANGE_ID}（见 ${dup}）`, 5);

const jbase = {
  kind: 'install', changeId: CHANGE_ID, actor: ACTOR, host: hostname(), osUser: plan.osUser,
  reason: REASON, approvedBy: approval.approvedBy, approvedAt: approval.approvedAt,
  target: {src: SRC, dst: DST, backup: backupPath},
  srcSha256: srcSha, dstSha256Before: dstShaBefore, bytes: srcStat.size,
  jsonMeta: JSON_META, at: now, recordedAt: Date.now(),
};
try {
  appendJournal(JOURNAL_DIR, {...jbase, id: jetId(), status: 'pending', verified: false, phase: 'preflight'});
} catch (e) {
  die('journal 预检写入失败，已终止，生产文件未动：' + String((e && e.message) || e), 4);
}

if (dstExists) {
  if (existsSync(backupPath)) {
    markFailed(JOURNAL_DIR, jbase, 'failed-backup', '备份文件已存在，拒绝覆盖');
    die('备份已存在，拒绝覆盖：' + backupPath, 3);
  }
  try {
    ensureDir(dirname(backupPath), 3);
    copyFileSync(DST, backupPath);
    if (shaFile(backupPath) !== dstShaBefore) {
      markFailed(JOURNAL_DIR, jbase, 'failed-backup', '备份哈希与备份前不一致');
      die('备份校验失败：' + backupPath, 3);
    }
  } catch (e) {
    die('备份失败，生产文件未动：' + String((e && e.message) || e), 3);
  }
  console.log('✓ 已备份 → ' + backupPath);
}

let payload;
if (JSON_META) {
  let doc;
  try { doc = JSON.parse(readFileSync(SRC, 'utf8')); } catch { die('--json-meta 但源不是合法 JSON', 2); }
  Object.assign(doc, {installedBy: ACTOR, installedAt: at, installedFrom: basename(SRC), installedSrcSha256: srcSha, installedChangeId: CHANGE_ID});
  payload = Buffer.from(JSON.stringify(doc), 'utf8');
} else {
  payload = readFileSync(SRC);
}
const expectedAfter = shaBuf(payload);
const staging = DST + '.staging-' + RUN_TAG;
try {
  ensureDir(dirname(DST), 3);
  const fd = openSync(staging, 'w');
  writeSync(fd, payload);
  if (PRESERVE_MTIME) { const {utimesSync} = await import('node:fs'); utimesSync(staging, srcStat.atime, srcStat.mtime); }
  fsyncSync(fd);
  closeSync(fd);
} catch (e) {
  try { unlinkSync(staging); } catch {}
  markFailed(JOURNAL_DIR, jbase, 'failed-stage', 'staging 写入失败');
  die('staging 写入失败，生产文件未动：' + String((e && e.message) || e), 3);
}

if (process.env.INSTALL_ARTIFACT_TEST_CORRUPT === '1') {
  const buf = readFileSync(staging);
  buf[buf.length - 1] = buf[buf.length - 1] ^ 0x01;
  writeFileSync(staging, buf);
}

let renamed = false;
for (let attempt = 1; attempt <= 3 && !renamed; attempt++) {
  try { renameSync(staging, DST); renamed = true; }
  catch (e) {
    const transient = ['EPERM', 'EACCES', 'EBUSY'].includes(e && e.code);
    if (!transient || attempt === 3) {
      try { unlinkSync(staging); } catch {}
      markFailed(JOURNAL_DIR, jbase, 'failed-rename', `rename 失败（${e && e.code}）`);
      die(`替换失败（${e && e.code}），生产文件保持原样，备份保留：${backupPath || '无'}`, 3);
    }
    await new Promise((r) => setTimeout(r, 120 * attempt));
  }
}
console.log('✓ 已原子替换 → ' + DST);

const dstShaAfter = shaFile(DST);
if (dstShaAfter !== expectedAfter) {
  const marker = DST + '.failed-' + RUN_TAG + '.json';
  try { writeFileSync(marker, JSON.stringify({...plan, expectedAfter, actualAfter: dstShaAfter, backupPath, at}, null, 2)); } catch {}
  markFailed(JOURNAL_DIR, jbase, 'failed-hash', `装配后哈希不一致 expected=${expectedAfter} actual=${dstShaAfter}`);
  die(`装配后哈希不一致：expected ${expectedAfter} / actual ${dstShaAfter}。现场：${marker}；备份 ${backupPath || '无'}`, 3);
}

const jdone = {...jbase, id: jetId(), status: 'completed', verified: true, phase: 'completed', dstSha256After: dstShaAfter, appliedAt: new Date().toISOString()};
try { appendJournal(JOURNAL_DIR, jdone); } catch (e) { console.error('⚠ 完成日志写入失败（生产已替换，请人工补记）：' + String((e && e.message) || e)); }

const sidecar = DST + '.install.json';
try { writeFileSync(sidecar, JSON.stringify({...plan, dstSha256After: dstShaAfter, appliedAt: at, status: 'completed', verified: true}, null, 2)); }
catch (e) { console.error('⚠ sidecar 写入失败：' + String((e && e.message) || e)); }

console.log(JSON.stringify({result: 'ok', changeId: CHANGE_ID, dst: DST, dstSha256After: dstShaAfter, backup: backupPath, journalDir: JOURNAL_DIR}, null, 2));
process.exit(0);

/* helpers */
function ts() { return new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14); }
function jetId() { return 'install-' + ts() + '-' + Math.random().toString(36).slice(2, 7); }
function ensureDir(p, code) { try { mkdirSync(p, {recursive: true}); } catch (e) { die(`目录不可用 ${p}：${e && e.code}`, code); } }
function journalFile(dir) { return join(dir, `install-${new Date().toISOString().slice(0, 10)}.jsonl`); }
function appendJournal(dir, obj) { appendFileSync(journalFile(dir), JSON.stringify(obj) + '\n', 'utf8'); }
function markFailed(dir, base, status, note) { try { appendJournal(dir, {...base, id: jetId(), status, verified: false, phase: 'failed', note}); } catch {} }
function findInJournal(dir, changeId, status) {
  try {
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) {
      for (const l of readFileSync(join(dir, f), 'utf8').split('\n').filter(Boolean)) {
        try { const o = JSON.parse(l); if (o.changeId === changeId && o.status === status) return join(dir, f); } catch {}
      }
    }
  } catch {}
  return null;
}
