#!/usr/bin/env node
// 生产装配器 install-artifact.mjs —— 任何「把产物装进生产」的替换都必须走这里。
// 默认 dry-run（只读校验 + 打印计划）；加 --apply 才真正写入，并强制留审计日志。
// 不修改被生产代码读取的仓库源码，只做文件级装配 + 留痕。
//
// 用法示例：
//   node install-artifact.mjs --src <源文件> --dst <目标> --actor <执行人> --reason "为什么装" --expect-sha256 <源预期哈希>
//   node install-artifact.mjs ... --apply
//   node install-artifact.mjs ... --apply --json-meta        # JSON 数据文件：注入 installedBy/installedAt
//   node install-artifact.mjs ... --apply --preserve-mtime   # 罕见：需要保留源 mtime 时显式声明
//
// 退出码：0 成功 / 2 参数或校验失败 / 3 装配后校验不一致

import {readFileSync, writeFileSync, renameSync, existsSync, mkdirSync, statSync, copyFileSync, appendFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join, dirname, basename} from 'node:path';
import {hostname, userInfo} from 'node:os';

const args = process.argv.slice(2);
const get = (name, dflt = null) => {
  const i = args.indexOf('--' + name);
  if (i >= 0 && args[i + 1] && !args[i + 1].startsWith('--')) return args[i + 1];
  return args.includes('--' + name) ? true : dflt;
};
const has = (name) => args.includes('--' + name);

const SRC = get('src');
const DST = get('dst');
const ACTOR = get('actor') || 'unknown';
const REASON = get('reason') || '';
const EXPECT = get('expect-sha256');
const APPLY = has('apply');
const JSON_META = has('json-meta');
const PRESERVE_MTIME = has('preserve-mtime');
const TAG = get('tag') || new Date().toISOString().slice(0, 10).replace(/-/g, '');
const JOURNAL_DIR = get('journal-dir') || 'D:/iT/dsh-home/im-bridge/install-journal';
const BACKUP_DIR = get('backup-dir') || null; // 默认 <dst>.bak-<tag> 同目录

const die = (msg, code = 2) => { console.error('✗ ' + msg); process.exit(code); };
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

if (!SRC || !DST) die('必须提供 --src 与 --dst');
if (!existsSync(SRC)) die('源文件不存在：' + SRC);
if (!REASON) die('必须提供 --reason（为什么装，将写入审计日志）');
if (!ACTOR || ACTOR === 'unknown') die('必须提供 --actor（谁装的，将写入审计日志）');

const now = Date.now();
const at = new Date(now).toISOString();
const srcSha = sha(SRC);
const srcStat = statSync(SRC);

if (EXPECT && srcSha !== String(EXPECT).toLowerCase()) {
  die(`源文件哈希不符：期望 ${EXPECT}，实际 ${srcSha}`);
}

const dstExists = existsSync(DST);
const dstShaBefore = dstExists ? sha(DST) : null;
const dstStatBefore = dstExists ? statSync(DST) : null;
const backupPath = dstExists ? (BACKUP_DIR ? join(BACKUP_DIR, basename(DST) + '.bak-' + TAG) : DST + '.bak-' + TAG) : null;

const plan = {
  actor: ACTOR, host: hostname(), osUser: (userInfo() || {}).username || '',
  at, dryRun: !APPLY, reason: REASON,
  src: SRC, srcSha256: srcSha, srcBytes: srcStat.size, srcMtime: srcStat.mtime.toISOString(),
  dst: DST, dstExists, dstSha256Before: dstShaBefore, dstMtimeBefore: dstStatBefore?.mtime.toISOString() || null,
  backup: backupPath, jsonMeta: JSON_META, preserveMtime: PRESERVE_MTIME,
};

console.log('=== 装配计划 ===');
console.log(JSON.stringify(plan, null, 2));
if (dstExists && dstShaBefore === srcSha) {
  console.log('\n⚠ 目标与源哈希相同，装配无意义；如仍要执行请自行确认后加 --force-same');
  if (!has('force-same')) process.exit(0);
}

if (!APPLY) {
  console.log('\n(dry-run) 未写入任何文件。确认无误后加 --apply 执行。');
  process.exit(0);
}

// ---- 1. 备份现有目标（不覆盖已有同名备份）----
if (dstExists) {
  if (existsSync(backupPath)) die('备份已存在，拒绝覆盖：' + backupPath);
  mkdirSync(dirname(backupPath), {recursive: true});
  const tmp = backupPath + '.tmp';
  copyFileSync(DST, tmp);
  renameSync(tmp, backupPath);
  if (sha(backupPath) !== dstShaBefore) die('备份校验失败：' + backupPath, 3);
  console.log('✓ 已备份 → ' + backupPath);
}

// ---- 2. JSON 元数据注入（可选，原子写）----
let metaDoc = null;
if (JSON_META) {
  try {
    metaDoc = JSON.parse(readFileSync(SRC, 'utf8'));
  } catch { die('--json-meta 但源不是合法 JSON'); }
}

// ---- 3. 原子装配（临时文件 → rename），默认不保留源 mtime ----
mkdirSync(dirname(DST), {recursive: true});
const staging = DST + '.staging-' + tag();
let payload;
if (JSON_META) {
  metaDoc.installedBy = ACTOR;
  metaDoc.installedAt = at;
  metaDoc.installedFrom = basename(SRC);
  metaDoc.installedSrcSha256 = srcSha;
  payload = JSON.stringify(metaDoc);
} else {
  payload = readFileSync(SRC);
}
writeFileSync(staging, payload);
if (PRESERVE_MTIME) {
  const {utimesSync} = await import('node:fs');
  utimesSync(staging, srcStat.atime, srcStat.mtime);
}
renameSync(staging, DST);

// ---- 4. 装配后校验 ----
const dstShaAfter = sha(DST);
const expectAfter = JSON_META
  ? createHash('sha256').update(payload).digest('hex')
  : srcSha;
if (dstShaAfter !== expectAfter) die('装配后哈希不一致：' + dstShaAfter, 3);
console.log('✓ 装配完成，目标哈希 ' + dstShaAfter);

// ---- 5. sidecar 溯源（即使运行时重写 JSON 丢字段，这里仍留证）----
const sidecar = DST + '.install.json';
writeFileSync(sidecar, JSON.stringify({
  ...plan, dstSha256After: dstShaAfter, appliedAt: at, status: 'completed', verified: true,
}, null, 2));

// ---- 6. 强制审计日志（JSONL，append）----
mkdirSync(JOURNAL_DIR, {recursive: true});
const journalFile = join(JOURNAL_DIR, `install-${new Date(now).toISOString().slice(0, 10)}.jsonl`);
appendFileSync(journalFile, JSON.stringify({
  kind: 'install', id: 'install-' + tag(), at: now,
  actor: ACTOR, host: hostname(), reason: REASON,
  action: 'artifact-install',
  target: {src: SRC, dst: DST, backup: backupPath},
  srcSha256: srcSha, dstSha256Before: dstShaBefore, dstSha256After: dstShaAfter,
  bytes: Buffer.byteLength(payload), jsonMeta: JSON_META, status: 'completed', verified: true,
  recordedAt: Date.now(),
}) + '\n');
console.log('✓ 审计日志 → ' + journalFile);
console.log('✓ 溯源 sidecar → ' + sidecar);

function tag() {
  return new Date(now).toISOString().replace(/[-:TZ.]/g, '').slice(0, 14) + '-' + Math.random().toString(36).slice(2, 6);
}
