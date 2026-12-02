#!/usr/bin/env node
/**
 * recover-v3.mjs —— P2 恢复验证器（独立于 v3 内置 --recover，不修改 v3 安装器）
 *
 * 作用：
 *   1) 先用签名审批 + journal 现状判定恢复是否安全；
 *   2) 计算生产目标当前哈希，和历史 pending 记录比对；
 *   3) 哈希不一致/目标缺失/无法判定 → 退 7（fail-closed），只写 journal 目录下的冲突报告，
 *      **绝不写、绝不 rename、绝不覆盖 DST**；
 *   4) 只有“目标未替换（仍为 before 哈希）”或“目标已是预期 after 哈希”才允许收尾；
 *   5) --apply 时才追加 recovered/ledger（verified=true），补记前后都不碰 DST。
 *
 * 用法：
 *   node recover-v3.mjs --change-id CH --src SRC --dst DST --reason "恢复原因" \
 *     --approval AP.json --trust-store trust.json --journal-dir DIR --actor doubao \
 *     [--expected-sha256 H] [--apply]
 *
 * 退出码：
 *   0 安全（dry-run 或已补记）；2 审批不合格；5 无 pending/已完成；7 哈希冲突/状态不确定；3 参数/工具错误。
 */
import {readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, statSync, appendFileSync} from 'node:fs';
import {join, dirname, basename} from 'node:path';
import {createHash} from 'node:crypto';
import {verifyApproval} from '../lib/approval.mjs';

const args = process.argv.slice(2);
const get = (n, d = null) => {
  const i = args.indexOf('--' + n);
  if (i >= 0 && args[i + 1] && !args[i + 1].startsWith('--')) return args[i + 1];
  return args.includes('--' + n) ? true : d;
};
const need = (n) => { const v = get(n); if (!v) { console.error('缺少 --' + n); process.exit(3); } return v; };
const CHANGE_ID = need('change-id');
const SRC = need('src');
const DST = need('dst');
const REASON = need('reason');
const APPROVAL = need('approval');
const TRUST = need('trust-store');
const JOURNAL_DIR = need('journal-dir');
const ACTOR = get('actor', 'doubao');
const EXPECTED = get('expected-sha256');
const APPLY = args.includes('--apply');

const shaFile = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const nowIso = () => new Date().toISOString();
const jsonOut = (code, obj) => { console.log(JSON.stringify(obj, null, 2)); process.exit(code); };

if (!existsSync(SRC)) jsonOut(3, {ok: false, code: 3, reason: '源文件不存在：' + SRC});
if (!existsSync(JOURNAL_DIR) || !statSync(JOURNAL_DIR).isDirectory()) jsonOut(5, {ok: false, code: 5, reason: 'journal 目录不存在：' + JOURNAL_DIR});
if (!existsSync(APPROVAL)) jsonOut(2, {ok: false, code: 2, reason: '审批文件不存在：' + APPROVAL});

const srcSha = shaFile(SRC);
const ver = verifyApproval({approvalPath: APPROVAL, trustStorePath: TRUST, changeId: CHANGE_ID, dst: DST, srcSha256: srcSha, reason: REASON, now: Date.now(), allowRecovery: true});
if (!ver.ok) jsonOut(ver.code || 2, {ok: false, code: ver.code || 2, reason: '审批不通过：' + ver.reason});

function parseJsonl(file) {
  const out = [];
  for (const [i, line] of readFileSync(file, 'utf8').split('\n').entries()) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); }
    catch (e) { throw new Error(`${file}:${i + 1} JSONL 损坏（${e.message}）`); }
  }
  return out;
}
function readAll(dir) {
  const entries = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) {
    const file = join(dir, f);
    for (const r of parseJsonl(file)) {
      if (f === 'approval-ledger.jsonl') continue;
      entries.push(r);
    }
  }
  return entries;
}

let entries;
try { entries = readAll(JOURNAL_DIR); }
catch (e) { jsonOut(7, {ok: false, code: 7, reason: 'journal 损坏，拒绝恢复（fail-closed）：' + e.message}); }

const done = entries.find((x) => x.changeId === CHANGE_ID && x.status === 'completed');
if (done) jsonOut(5, {ok: false, code: 5, reason: '该 changeId 已有 completed 记录，无需恢复', completed: done.id});
const pending = entries.filter((x) => x.changeId === CHANGE_ID && x.status === 'pending').pop();
if (!pending) jsonOut(5, {ok: false, code: 5, reason: '该 changeId 没有 pending 记录，无可恢复'});
if (pending.target && pending.target.dst && String(pending.target.dst).replace(/\\/g, '/').toLowerCase() !== String(DST).replace(/\\/g, '/').toLowerCase()) {
  jsonOut(7, {ok: false, code: 7, reason: 'pending 记录的 dst 与本次 --dst 不一致，拒绝恢复', pendingDst: pending.target.dst, dst: DST});
}

const dstExists = existsSync(DST);
const currentSha = dstExists ? shaFile(DST) : null;
const beforeSha = pending.dstSha256Before || null;
let expectedSha = EXPECTED || null;
if (!expectedSha) {
  if (pending.jsonMeta === true) {
    jsonOut(7, {
      ok: false, code: 7, reason: 'pending 是 --json-meta 装配，安装器未在 pending 中记录 after 哈希；必须显式提供 --expected-sha256，否则无法安全判定',
      state: 'JSON_META_EXPECTED_UNKNOWN', currentSha256: currentSha, beforeSha256: beforeSha, dstExists,
    });
  }
  expectedSha = srcSha;
}

let state;
let safe = false;
if (!dstExists) {
  state = 'TARGET_MISSING';
} else if (beforeSha && currentSha === beforeSha) {
  state = 'NOT_APPLIED';
  safe = true; // rename 未发生或原文件仍完好；只补记，不覆盖
} else if (currentSha === expectedSha) {
  state = 'APPLIED_VERIFIED';
  safe = true; // rename 已发生且哈希与预期一致；只补记
} else {
  state = 'HASH_CONFLICT';
}

const incompleteMarkers = dstExists ? readdirSync(dirname(DST)).filter((f) => f.startsWith(basename(DST) + '.audit-incomplete-')) : [];
const conflict = {
  ok: false,
  code: 7,
  changeId: CHANGE_ID,
  state,
  reason: state === 'TARGET_MISSING' ? '目标文件缺失：无法证明 rename 已发生，拒绝自动重建/覆盖' :
          state === 'HASH_CONFLICT' ? '当前生产哈希既不是 before 也不是预期 after：可能被二次篡改，拒绝恢复' :
          state === 'JSON_META_EXPECTED_UNKNOWN' ? '缺少 json-meta 的 after 哈希，无法判定' : '检查未通过',
  dst: DST,
  dstExists,
  currentSha256: currentSha,
  beforeSha256: beforeSha,
  expectedSha256: expectedSha,
  srcSha256: srcSha,
  pendingId: pending.id,
  pendingAt: pending.at,
  incompleteMarkers,
  checkedAt: nowIso(),
  actionTaken: 'NONE (recover-v3 不写 DST)',
};
if (!safe) {
  const conflictDir = join(JOURNAL_DIR, 'recovery-conflicts');
  try {
    mkdirSync(conflictDir, {recursive: true});
    const p = join(conflictDir, `${CHANGE_ID.replace(/[^A-Za-z0-9._-]/g, '_')}-${Date.now()}.json`);
    writeFileSync(p, JSON.stringify(conflict, null, 2) + '\n', 'utf8');
    conflict.conflictReport = p;
  } catch (e) {
    conflict.conflictReportError = String(e.message || e);
  }
  jsonOut(7, conflict);
}

const base = {
  ok: true,
  code: 0,
  changeId: CHANGE_ID,
  state,
  dst: DST,
  currentSha256: currentSha,
  beforeSha256: beforeSha,
  expectedSha256: expectedSha,
  pendingId: pending.id,
  incompleteMarkers,
  actionTaken: APPLY ? 'APPEND_RECOVERY_VERIFIED_ONLY' : 'NONE (dry-run)',
  checkedAt: nowIso(),
};
if (!APPLY) jsonOut(0, {...base, note: '判定安全；未加 --apply，未补记'});

// 补记前检查审批台账，防止同一恢复审批重复使用；随后只追加 journal/ledger，绝不写 DST。
const ledgerPath = join(JOURNAL_DIR, 'approval-ledger.jsonl');
if (existsSync(ledgerPath)) {
  try {
    for (const [i, line] of readFileSync(ledgerPath, 'utf8').split('\n').entries()) {
      if (!line.trim()) continue;
      const row = JSON.parse(line);
      if (row && row.approvalId === ver.payload.approvalId) {
        jsonOut(5, {...base, ok: false, code: 5, reason: '该恢复审批已在台账使用过，拒绝重放', approvalId: ver.payload.approvalId});
      }
    }
  } catch (e) {
    jsonOut(7, {...base, ok: false, code: 7, reason: '审批台账不可读/损坏，拒绝恢复（fail-closed）：' + e.message});
  }
}

const journalFile = join(JOURNAL_DIR, `install-${new Date().toISOString().slice(0, 10)}.jsonl`);
const record = {
  kind: 'recover',
  changeId: CHANGE_ID,
  approvalId: ver.payload.approvalId,
  actor: ACTOR,
  host: (process.env.COMPUTERNAME || 'unknown'),
  reason: 'recover-verified: ' + REASON,
  recoveredFrom: pending.id,
  at: nowIso(),
  status: 'recovered',
  verified: true,
  recoveryState: state,
  dstSha256AtRecovery: currentSha,
  beforeSha256: beforeSha,
  expectedSha256: expectedSha,
  actionTaken: 'APPEND_RECOVERY_VERIFIED_ONLY',
  note: '独立 recover-v3 先做哈希判定，只补记不写 DST',
};
try { appendFileSync(journalFile, JSON.stringify(record) + '\n', 'utf8'); }
catch (e) { jsonOut(6, {...base, ok: false, code: 6, reason: '恢复 journal 写入失败（审计未完成）：' + e.message}); }
try { appendFileSync(ledgerPath, JSON.stringify({approvalId: ver.payload.approvalId, changeId: CHANGE_ID, usedAt: nowIso(), mode: 'recover-verified', recoveryState: state, dstSha256AtRecovery: currentSha}) + '\n', 'utf8'); }
catch (e) {
  jsonOut(6, {...base, ok: false, code: 6, reason: '恢复台账写入失败（审计未完成，journal 已记 recovered）：' + e.message, journalRecord: record});
}
const afterExists = existsSync(DST);
const afterSha = afterExists ? shaFile(DST) : null;
const untouched = afterSha === currentSha;
jsonOut(untouched ? 0 : 7, {
  ...base,
  actionTaken: 'APPEND_RECOVERY_VERIFIED_ONLY',
  journalRecord: record,
  postRecover: {dstExists: afterExists, dstSha256: afterSha, untouched},
  note: untouched ? '补记完成；DST 未被写入' : '补记后 DST 哈希发生变化，立即告警',
});
