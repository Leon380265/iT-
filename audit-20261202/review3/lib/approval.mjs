// lib/approval.mjs —— 审批签名与校验（Ed25519）
// 设计要点：
//  1) 审批不是「自报字段」，而是用私钥对固定 payload 签名；校验只用信任库里的公钥。
//  2) 签名 payload 严格绑定 changeId / dst / srcSha256 / reason，另含 approvedBy/keyId/issuedAt/expiresAt/nonce。
//  3) 信任库之外、签名不符、字段不符、过期、未到生效时间，一律 fail-closed（返回 code 2）。
import {readFileSync} from 'node:fs';
import crypto from 'node:crypto';

export const APPROVAL_VERSION = 3;

export function canonical(obj) {
  if (obj === null || typeof obj !== 'object') return JSON.stringify(obj);
  if (Array.isArray(obj)) return '[' + obj.map(canonical).join(',') + ']';
  const keys = Object.keys(obj).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonical(obj[k])).join(',') + '}';
}

export function normPath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/\/+$/g, '').toLowerCase();
}

export function loadTrustStore(path) {
  const doc = JSON.parse(readFileSync(path, 'utf8'));
  if (!doc || !Array.isArray(doc.keys) || doc.keys.length === 0) throw new Error('信任库为空或格式错误');
  return doc;
}

export function signPayload(payload, privateKeyPem) {
  const key = crypto.createPrivateKey(privateKeyPem);
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('私钥必须是 ed25519');
  const data = Buffer.from(canonical(payload), 'utf8');
  return crypto.sign(null, data, key).toString('base64');
}

export function verifySignature(payload, sigB64, publicKeyPem) {
  const key = crypto.createPublicKey(publicKeyPem);
  if (key.asymmetricKeyType !== 'ed25519') throw new Error('公钥必须是 ed25519');
  const data = Buffer.from(canonical(payload), 'utf8');
  return crypto.verify(null, data, key, Buffer.from(sigB64, 'base64'));
}

/**
 * @returns {{ok:boolean, code:number, reason:string, payload?:object, keyId?:string}}
 */
export function verifyApproval(opts) {
  const {approvalPath, trustStorePath, changeId, dst, srcSha256, reason, now = Date.now(), allowRecovery = false} = opts;
  let env;
  try { env = JSON.parse(readFileSync(approvalPath, 'utf8')); }
  catch (e) { return {ok: false, code: 2, reason: '审批文件不可读或不是合法 JSON: ' + e.message}; }
  if (!env || !env.payload || typeof env.sig !== 'string') return {ok: false, code: 2, reason: '审批文件结构非法（缺少 payload/sig）'};
  const p = env.payload;
  for (const f of ['approvalId', 'changeId', 'dst', 'srcSha256', 'reason', 'approvedBy', 'keyId', 'issuedAt', 'expiresAt', 'nonce']) {
    if (typeof p[f] !== 'string' || !p[f].trim()) return {ok: false, code: 2, reason: '审批 payload 缺少字段 ' + f};
  }
  if (p.version !== APPROVAL_VERSION) return {ok: false, code: 2, reason: `审批版本不支持：${p.version}（要求 ${APPROVAL_VERSION}）`};

  let store;
  try { store = loadTrustStore(trustStorePath); }
  catch (e) { return {ok: false, code: 2, reason: '信任库不可用（fail-closed）: ' + e.message}; }
  const k = store.keys.find((x) => x.keyId === p.keyId);
  if (!k) return {ok: false, code: 2, reason: '签名密钥不在信任库：' + p.keyId};
  const t = now;
  if (k.validFrom && t < Date.parse(k.validFrom)) return {ok: false, code: 2, reason: '签名密钥尚未生效'};
  if (k.validTo && t > Date.parse(k.validTo)) return {ok: false, code: 2, reason: '签名密钥已过期'};

  let sigOk = false;
  try { sigOk = verifySignature(p, env.sig, k.publicKeyPem); }
  catch (e) { return {ok: false, code: 2, reason: '签名校验异常: ' + e.message}; }
  if (!sigOk) return {ok: false, code: 2, reason: '签名与信任库公钥不匹配（伪造或被篡改）'};

  if (p.approvedBy !== k.subject) return {ok: false, code: 2, reason: `审批人 ${p.approvedBy} 与密钥主体 ${k.subject} 不一致`};
  if (normPath(p.dst) !== normPath(dst)) return {ok: false, code: 2, reason: '审批 dst 与实际目标不一致'};
  if (String(p.changeId) !== String(changeId)) return {ok: false, code: 2, reason: '审批 changeId 与实际不一致'};
  if (String(p.srcSha256).toLowerCase() !== String(srcSha256).toLowerCase()) return {ok: false, code: 2, reason: '审批 srcSha256 与实际源不一致'};
  if (p.reason !== reason) return {ok: false, code: 2, reason: '审批 reason 与实际 reason 不一致（内容未绑定）'};

  const exp = Date.parse(p.expiresAt);
  const iss = Date.parse(p.issuedAt);
  if (!Number.isFinite(exp) || !Number.isFinite(iss)) return {ok: false, code: 2, reason: '审批时间字段非法'};
  if (t > exp) return {ok: false, code: 2, reason: '审批已过期：' + p.expiresAt};
  if (iss > t + 5 * 60 * 1000) return {ok: false, code: 2, reason: '审批签发时间在未来（时钟或伪造嫌疑）'};
  if (exp <= iss) return {ok: false, code: 2, reason: '审批 expiresAt 必须晚于 issuedAt'};

  const prefixes = k.allowedDstPrefixes || [];
  if (prefixes.length && !prefixes.some((pre) => normPath(dst).startsWith(normPath(pre)))) {
    return {ok: false, code: 2, reason: '目标路径不在该密钥允许的 dst 前缀内'};
  }
  const rec = p.recovery === true;
  if (rec && !allowRecovery) return {ok: false, code: 2, reason: '该审批是「恢复」用途，必须配合 --recover 使用'};
  return {ok: true, code: 0, reason: 'ok', payload: p, keyId: p.keyId};
}
