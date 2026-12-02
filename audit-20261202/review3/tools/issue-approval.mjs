#!/usr/bin/env node
// issue-approval.mjs —— 用私钥签发审批（离线）
// 用法：
//   node issue-approval.mjs --key keys/longniang-ed25519.pem --key-id longniang-2026-12 \
//     --change-id CH-X --dst D:/... --src D:/... --reason "原因" --approved-by LongNiang \
//     [--ttl-minutes 60] [--recovery] --out approvals/CH-X.json
// 说明：签发只做「把字段 + 签名」落盘，不校验目标是否存在；校验在装配器侧进行。
import {readFileSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
import {dirname} from 'node:path';
import crypto from 'node:crypto';
import {canonical, signPayload, APPROVAL_VERSION} from '../lib/approval.mjs';

const args = process.argv.slice(2);
const get = (n, d = null) => {
  const i = args.indexOf('--' + n);
  if (i >= 0 && args[i + 1] && !args[i + 1].startsWith('--')) return args[i + 1];
  return args.includes('--' + n) ? true : d;
};
const need = (n) => { const v = get(n); if (!v) { console.error('缺少 --' + n); process.exit(2); } return v; };

const keyPath = need('key');
const keyId = need('key-id');
const changeId = need('change-id');
const dst = need('dst');
const srcPath = need('src');
const reason = need('reason');
const approvedBy = need('approved-by');
const ttlMin = Number(get('ttl-minutes', '60'));
const recovery = args.includes('--recovery');
const out = need('out');

const srcBuf = readFileSync(srcPath);
const srcSha256 = crypto.createHash('sha256').update(srcBuf).digest('hex');
const now = Date.now();
const payload = {
  version: APPROVAL_VERSION,
  approvalId: 'AP-' + new Date(now).toISOString().replace(/[-:TZ.]/g, '').slice(0, 14) + '-' + crypto.randomBytes(4).toString('hex'),
  changeId,
  dst: dst.replace(/\\/g, '/'),
  srcSha256,
  reason,
  approvedBy,
  keyId,
  issuedAt: new Date(now).toISOString(),
  expiresAt: new Date(now + ttlMin * 60 * 1000).toISOString(),
  nonce: crypto.randomBytes(16).toString('hex'),
  recovery,
};
const sig = signPayload(payload, readFileSync(keyPath, 'utf8'));
mkdirSync(dirname(out), {recursive: true});
writeFileSync(out, JSON.stringify({payload, sig}, null, 2), 'utf8');
console.log(JSON.stringify({ok: true, out, approvalId: payload.approvalId, srcSha256, expiresAt: payload.expiresAt}, null, 2));
if (!existsSync(out)) process.exit(3);
