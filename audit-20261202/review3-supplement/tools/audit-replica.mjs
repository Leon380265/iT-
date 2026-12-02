#!/usr/bin/env node
/**
 * audit-replica.mjs —— P7 外部独立审计副本原型（仅沙箱/离线验证，不接生产）
 *
 * 目标：生产 journal 与外部副本分离；任意 journal 变更后镜像到外部副本；
 *       本地与外部逐文件 SHA256、记录数、记录哈希链比对；副本不可用/缺失时 fail-closed。
 *
 * 子命令：
 *   init   --journal-dir <dir> --replica-dir <dir>
 *   mirror --journal-dir <dir> --replica-dir <dir>
 *   append --journal-dir <dir> --replica-dir <dir> --record '<json>'
 *   verify --journal-dir <dir> --replica-dir <dir> [--json]
 *   status --journal-dir <dir> --replica-dir <dir>
 *
 * 退出码：
 *   0  一致/成功
 *   2  不一致（审计告警）
 *   3  参数/本地 journal 不可读
 *   70 外部副本不可用（fail-closed，调用方必须停机，禁止降级放行）
 *
 * 设计边界：
 *   - 本原型不修改任何生产文件；--journal-dir 由调用方显式传入。
 *   - 外部副本目录应位于另一物理介质/受控网络位置，ACL 只允许审计账户写。
 *   - manifest 是“快速索引”，不是信任根；强对抗场景需要 WORM/只追加存储或远程审计端。
 */
import {readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, renameSync, unlinkSync} from 'node:fs';
import {join, basename, resolve} from 'node:path';
import {createHash} from 'node:crypto';

const args = process.argv.slice(2);
const cmd = args[0];
const get = (n, d = null) => {
  const i = args.indexOf('--' + n);
  if (i >= 0 && args[i + 1] && !args[i + 1].startsWith('--')) return args[i + 1];
  return args.includes('--' + n) ? true : d;
};
const J = get('journal-dir');
const R = get('replica-dir');
const JSON_OUT = args.includes('--json');
const ALERT = get('alert-file') || null;
const fail = (code, payload) => {
  console.log(JSON.stringify({ok: false, code, ...payload}, null, 2));
  process.exit(code);
};
const shaBuf = (b) => createHash('sha256').update(b).digest('hex');
const shaFile = (p) => shaBuf(readFileSync(p));
const nowIso = () => new Date().toISOString();
const safeMkdir = (p) => { if (!existsSync(p)) mkdirSync(p, {recursive: true}); };

function die(code, reason, extra = {}) { fail(code, {reason, failClosed: code === 70, ...extra}); }

function assertDirs() {
  if (!J || !R) die(3, '必须提供 --journal-dir 与 --replica-dir');
  if (!existsSync(J) || !statSync(J).isDirectory()) die(3, 'journal-dir 不存在或不是目录', {journalDir: J});
  if (resolve(J) === resolve(R)) die(3, 'journal-dir 与 replica-dir 不能相同（必须物理/目录分离）');
}
function assertReplica() {
  if (!R || !existsSync(R) || !statSync(R).isDirectory()) die(70, '外部副本不可用（目录缺失）', {replicaDir: R});
  const mf = join(R, 'manifest.json');
  if (!existsSync(mf)) die(70, '外部副本不可用（manifest 缺失）', {manifest: mf});
  try {
    const m = JSON.parse(readFileSync(mf, 'utf8'));
    if (!m || m.version !== 1 || !m.files || typeof m.files !== 'object') throw new Error('manifest 结构非法');
    return m;
  } catch (e) {
    die(70, '外部副本不可用（manifest 不可读/损坏）: ' + e.message, {manifest: mf});
  }
}
function journalFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.jsonl') && statSync(join(dir, f)).isFile()).sort();
}
function fileMeta(file) {
  const buf = readFileSync(file);
  const lines = buf.toString('utf8').split('\n').filter((l) => l.trim() !== '');
  let chain = 'GENESIS';
  for (const line of lines) {
    // 记录哈希链：prevHash + '\n' + 原始行。用于发现回滚/删行/插行，而不只比整文件哈希。
    chain = shaBuf(Buffer.from(chain + '\n' + line, 'utf8'));
  }
  return {bytes: buf.length, sha256: shaBuf(buf), recordCount: lines.length, lastRecordHash: chain};
}
function buildManifest() {
  const files = {};
  for (const f of journalFiles(J)) files[f] = fileMeta(join(J, f));
  return {
    version: 1,
    createdAt: nowIso(),
    updatedAt: nowIso(),
    sourceJournalDir: J,
    replicaDir: R,
    files,
    manifestSha256: '', // 由写盘前填充（自哈希不能作为信任根，仅做完整性索引）
  };
}
function writeJsonAtomic(path, obj) {
  safeMkdir(join(path, '..'));
  const tmp = path + '.tmp-' + process.pid + '-' + Math.random().toString(36).slice(2, 8);
  const text = JSON.stringify(obj, null, 2) + '\n';
  writeFileSync(tmp, text, 'utf8');
  renameSync(tmp, path);
}
function writeManifest(prevCreatedAt = null) {
  const m = buildManifest();
  if (prevCreatedAt) m.createdAt = prevCreatedAt;
  m.manifestSha256 = shaBuf(Buffer.from(JSON.stringify({...m, manifestSha256: ''}), 'utf8'));
  writeJsonAtomic(join(R, 'manifest.json'), m);
  // 独立锚点文件：只存 manifest 摘要，供快速发现 manifest 被整体替换；不是绝对信任根。
  writeJsonAtomic(join(R, 'manifest.anchor.json'), {version: 1, manifestSha256: m.manifestSha256, at: nowIso()});
  return m;
}
function copyOne(file, dest) {
  const buf = readFileSync(file);
  const tmp = dest + '.tmp-' + process.pid;
  writeFileSync(tmp, buf);
  renameSync(tmp, dest);
}
function mirrorToReplica(manifest) {
  safeMkdir(R);
  safeMkdir(join(R, 'journal'));
  const srcFiles = journalFiles(J);
  const dstFiles = journalFiles(join(R, 'journal'));
  // 外部有、本地没有 → 不自动删外部，交给 verify 报警；这里只补/更新本地存在的文件。
  for (const f of srcFiles) copyOne(join(J, f), join(R, 'journal', f));
  // 本地没有、外部也没有 manifest 记录的文件不处理；本地被删的由 verify 发现。
  const created = manifest ? manifest.createdAt : null;
  return writeManifest(created);
}
function verifyNow() {
  assertDirs();
  const m = assertReplica();
  const reasons = [];
  const localFiles = journalFiles(J);
  const replicaFiles = journalFiles(join(R, 'journal'));
  const manifestFiles = Object.keys(m.files || {});
  const union = [...new Set([...localFiles, ...replicaFiles, ...manifestFiles])].sort();
  const details = [];

  for (const f of union) {
    const lp = join(J, f);
    const rp = join(R, 'journal', f);
    const localExists = existsSync(lp);
    const replicaExists = existsSync(rp);
    const manifestEntry = m.files[f] || null;
    const item = {file: f, localExists, replicaExists, manifestEntry};
    if (!localExists) reasons.push({code: 'LOCAL_FILE_MISSING', file: f});
    if (!replicaExists) reasons.push({code: 'REPLICA_FILE_MISSING', file: f});
    if (!manifestEntry) reasons.push({code: 'MANIFEST_ENTRY_MISSING', file: f});
    if (localExists && replicaExists) {
      const lm = fileMeta(lp);
      const rm = fileMeta(rp);
      item.local = lm; item.replica = rm;
      if (lm.sha256 !== rm.sha256) reasons.push({code: 'FILE_SHA_MISMATCH', file: f, local: lm.sha256, replica: rm.sha256});
      if (lm.recordCount !== rm.recordCount) reasons.push({code: 'RECORD_COUNT_MISMATCH', file: f, local: lm.recordCount, replica: rm.recordCount});
      if (lm.lastRecordHash !== rm.lastRecordHash) reasons.push({code: 'RECORD_CHAIN_MISMATCH', file: f, local: lm.lastRecordHash, replica: rm.lastRecordHash});
      if (manifestEntry) {
        if (manifestEntry.sha256 !== lm.sha256) reasons.push({code: 'MANIFEST_SHA_MISMATCH', file: f});
        if (manifestEntry.recordCount !== lm.recordCount) reasons.push({code: 'MANIFEST_COUNT_MISMATCH', file: f});
        if (manifestEntry.lastRecordHash !== lm.lastRecordHash) reasons.push({code: 'MANIFEST_CHAIN_MISMATCH', file: f});
      }
    } else if (manifestEntry) {
      // 一端缺失，manifest 仍记录 → 明确为删除/丢失告警。
      item.manifestBytes = manifestEntry.bytes;
    }
    details.push(item);
  }

  const anchorPath = join(R, 'manifest.anchor.json');
  if (existsSync(anchorPath)) {
    try {
      const anchor = JSON.parse(readFileSync(anchorPath, 'utf8'));
      if (anchor.manifestSha256 && anchor.manifestSha256 !== m.manifestSha256) {
        reasons.push({code: 'MANIFEST_ANCHOR_MISMATCH'});
      }
    } catch (e) {
      reasons.push({code: 'MANIFEST_ANCHOR_UNREADABLE', error: e.message});
    }
  } else {
    reasons.push({code: 'MANIFEST_ANCHOR_MISSING'});
  }

  const ok = reasons.length === 0;
  const result = {ok, checkedAt: nowIso(), journalDir: J, replicaDir: R, files: details, reasons};
  if (!ok && ALERT) {
    const line = JSON.stringify(result) + '\n';
    try { writeFileSync(ALERT, line, {encoding: 'utf8', flag: 'a'}); } catch {}
  }
  console.log(JSON.stringify(result, null, 2));
  process.exit(ok ? 0 : 2);
}

if (!cmd || ['help', '--help'].includes(cmd)) {
  console.log('用法: audit-replica.mjs init|mirror|append|verify|status --journal-dir DIR --replica-dir DIR');
  process.exit(0);
}

if (cmd === 'init') {
  assertDirs();
  if (existsSync(R) && readdirSync(R).length > 0) die(3, 'replica-dir 已存在且非空，拒绝初始化覆盖');
  safeMkdir(R); safeMkdir(join(R, 'journal'));
  const m = mirrorToReplica(null);
  console.log(JSON.stringify({ok: true, action: 'init', files: Object.keys(m.files), manifestSha256: m.manifestSha256}, null, 2));
  process.exit(0);
}

if (cmd === 'mirror') {
  assertDirs();
  const m = assertReplica();
  const next = mirrorToReplica(m);
  console.log(JSON.stringify({ok: true, action: 'mirror', files: Object.keys(next.files), manifestSha256: next.manifestSha256}, null, 2));
  process.exit(0);
}

if (cmd === 'append') {
  assertDirs();
  assertReplica();
  const record = get('record');
  if (!record) die(3, 'append 需要 --record <JSON>');
  let line;
  try { line = JSON.stringify(JSON.parse(record)); } catch (e) { die(3, '--record 不是合法 JSON: ' + e.message); }
  // fail-closed：外部副本写入失败 → 本地也不追加，调用方必须停机。
  const targetFile = get('file') || (`install-${new Date().toISOString().slice(0, 10)}.jsonl`);
  const localPath = join(J, targetFile);
  const replicaPath = join(R, 'journal', targetFile);
  try {
    writeFileSync(replicaPath, line + '\n', {encoding: 'utf8', flag: 'a'});
  } catch (e) {
    die(70, '外部副本追加失败，拒绝本地追加（fail-closed）: ' + e.message, {file: targetFile});
  }
  try {
    writeFileSync(localPath, line + '\n', {encoding: 'utf8', flag: 'a'});
  } catch (e) {
    // 本地失败：外部已有一条“孤儿记录”，保留为证据，调用方必须停机人工核对。
    die(3, '外部已追加但本地追加失败，状态不确定，必须人工核对: ' + e.message, {file: targetFile, orphanReplicaRecord: true});
  }
  const m = mirrorToReplica(assertReplica());
  console.log(JSON.stringify({ok: true, action: 'append', file: targetFile, recordCount: m.files[targetFile]?.recordCount, lastRecordHash: m.files[targetFile]?.lastRecordHash}, null, 2));
  process.exit(0);
}

if (cmd === 'verify') {
  verifyNow();
}

if (cmd === 'status') {
  assertDirs();
  const m = assertReplica();
  console.log(JSON.stringify({ok: true, journalDir: J, replicaDir: R, manifest: m}, null, 2));
  process.exit(0);
}

die(3, '未知子命令: ' + cmd);
