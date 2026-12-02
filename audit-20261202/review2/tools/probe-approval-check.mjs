#!/usr/bin/env node
/**
 * probe-approval-check.mjs —— 探针的「合法性判定器」
 * 作用：给定生产目标路径与当前哈希，判断这次变化是否有「可验证的合法装配记录」。
 * 判定链（任一步失败即 fail-closed，不给「授权」结论）：
 *   1) 读全部 install-*.jsonl；任何一行 JSON 损坏 → state=corrupt
 *   2) 找该 dst 的最新 completed 记录，且 dstSha256After === 当前哈希
 *   3) 读 journal/approvals/<approvalId>.json，用信任库公钥验签
 *   4) 审批绑定字段必须与 journal 行一致（changeId/dst/srcSha256/reason）
 *   5) 审批在「装配发生时」必须未过期
 * 输出 JSON：{state:'authorized'|'unauthorized'|'corrupt'|'no-change-record', authorized, baselineConfirmed, ...}
 */
import {readFileSync, readdirSync, existsSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {verifyApproval} from '../lib/approval.mjs';

const args = process.argv.slice(2);
const get = (n, d = null) => {
  const i = args.indexOf('--' + n);
  if (i >= 0 && args[i + 1] && !args[i + 1].startsWith('--')) return args[i + 1];
  return d;
};
const JOURNAL = get('journal-dir');
const TRUST = get('trust-store');
const DST = get('dst');
const CURRENT = (get('current-sha') || '').toLowerCase();
const BASELINE = get('baseline-file');

const out = {checkedAt: new Date().toISOString(), state: 'unauthorized', authorized: false, baselineConfirmed: false, details: {}};
try {
  if (!JOURNAL || !existsSync(JOURNAL)) {
    out.state = 'no-change-record';
    console.log(JSON.stringify(out));
    process.exit(0);
  }
  const entries = [];
  for (const f of readdirSync(JOURNAL).filter((x) => x.startsWith('install-') && x.endsWith('.jsonl'))) {
    const lines = readFileSync(join(JOURNAL, f), 'utf8').split('\n');
    lines.forEach((l, i) => {
      if (!l.trim()) return;
      try { entries.push(JSON.parse(l)); }
      catch (e) { throw new Error(`${f}:${i + 1} ${e.message}`); }
    });
  }
  const completed = entries.filter((x) => x.status === 'completed' && x.target && String(x.target.dst).replace(/\\/g, '/').toLowerCase() === String(DST).replace(/\\/g, '/').toLowerCase());
  if (!completed.length) { out.state = 'no-change-record'; console.log(JSON.stringify(out)); process.exit(0); }
  const rec = completed[completed.length - 1];
  out.details.journalId = rec.id;
  out.details.approvalId = rec.approvalId;
  out.details.appliedAt = rec.appliedAt;
  out.details.dstSha256After = rec.dstSha256After;
  if ((rec.dstSha256After || '').toLowerCase() !== CURRENT) {
    out.state = 'unauthorized';
    out.details.reason = 'journal 记录的装配后哈希与当前文件哈希不一致（可能被二次篡改）';
    console.log(JSON.stringify(out)); process.exit(0);
  }
  const apFile = join(JOURNAL, 'approvals', String(rec.approvalId) + '.json');
  if (!existsSync(apFile)) {
    out.state = 'unauthorized';
    out.details.reason = '缺少审批原件归档：' + apFile;
    console.log(JSON.stringify(out)); process.exit(0);
  }
  const at = Date.parse(rec.appliedAt || rec.at || 0) || Date.now();
  const ver = verifyApproval({approvalPath: apFile, trustStorePath: TRUST, changeId: rec.changeId, dst: rec.target.dst, srcSha256: rec.srcSha256, reason: rec.reason, now: at});
  if (!ver.ok) {
    out.state = 'unauthorized';
    out.details.reason = '审批验签失败：' + ver.reason;
    console.log(JSON.stringify(out)); process.exit(0);
  }
  out.state = 'authorized';
  out.authorized = true;
  out.details.approvedBy = ver.payload.approvedBy;
  out.details.expiresAt = ver.payload.expiresAt;
  out.details.nonce = ver.payload.nonce;

  let base = null;
  if (BASELINE && existsSync(BASELINE)) {
    try { base = JSON.parse(readFileSync(BASELINE, 'utf8')); } catch { base = null; }
  }
  if (base && (base.sha256 || '').toLowerCase() === CURRENT) out.baselineConfirmed = true;
  out.details.baseline = base ? {sha256: base.sha256, confirmedBy: base.confirmedBy, confirmedAt: base.confirmedAt} : null;
} catch (e) {
  out.state = 'corrupt';
  out.authorized = false;
  out.details.reason = String((e && e.message) || e);
}
console.log(JSON.stringify(out));
process.exit(0);
