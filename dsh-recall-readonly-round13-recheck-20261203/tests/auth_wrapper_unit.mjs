import fs from 'node:fs';
import crypto from 'node:crypto';

const candidate = 'D:/iT/dsh-recall-readonly-round9-patch-20261203/index.js';
const source = fs.readFileSync(candidate, 'utf8');
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(candidate)).digest('hex').toUpperCase();

const marker = 'function rejectFeatureRequest(req, res) {';
const start = source.indexOf(marker);
if (start < 0) throw new Error('rejectFeatureRequest not found');
let depth = 0, quote = '', lineComment = false, blockComment = false, end = -1;
for (let i = source.indexOf('{', start); i < source.length; i++) {
  const ch = source[i], next = source[i + 1];
  if (lineComment) { if (ch === '\n') lineComment = false; continue; }
  if (blockComment) { if (ch === '*' && next === '/') { blockComment = false; i++; } continue; }
  if (quote) { if (ch === '\\') { i++; continue; } if (ch === quote) quote = ''; continue; }
  if (ch === '/' && next === '/') { lineComment = true; i++; continue; }
  if (ch === '/' && next === '*') { blockComment = true; i++; continue; }
  if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
  if (ch === '{') depth++;
  if (ch === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
}
if (end < 0) throw new Error('unclosed function');
const functionText = source.slice(start, end);
const line = source.slice(0, start).split('\n').length;

const makeReject = new Function('ctx', 'jsonResponse', 'log', `${functionText}\nreturn rejectFeatureRequest;`);

const cases = [];
function runCase(id, connection, expectedStatus, expectHandled, note = '') {
  const req = { resumed: 0, resume() { this.resumed++; } };
  const res = { status: 0, body: null };
  const logs = [];
  const jsonResponse = (_res, status, body) => { _res.status = status; _res.body = body; };
  const log = (msg) => logs.push(msg);
  const ctx = { connection };
  const reject = makeReject(ctx, jsonResponse, log);
  const handled = reject(req, res);
  const pass = res.status === expectedStatus && handled === expectHandled;
  cases.push({ id, status: res.status, handled, resumed: req.resumed, error: res.body?.error || '', logs, pass, note });
}

runCase('MISSING_CONNECTION', undefined, 503, true, 'connection 缺失 -> 503 fail-closed');
runCase('THROW', { requestRejection() { throw new Error('boom'); } }, 403, true, 'requestRejection 抛异常 -> 403 fail-closed');
runCase('RETURN_401', { requestRejection() { return 401; } }, 401, true, '401 原样映射');
runCase('RETURN_403', { requestRejection() { return 403; } }, 403, true, '403 原样映射');
runCase('RETURN_UNDEFINED', { requestRejection() { return undefined; } }, 0, false, 'undefined -> 放行，交给路由');
runCase('RETURN_PROMISE', { requestRejection() { return Promise.resolve(undefined); } }, 403, true, 'Promise 被当作非 undefined -> 403；静态契约 caveat');

const summary = {
  candidate,
  sha256,
  functionStartLine: line,
  functionText,
  cases,
  total: cases.length,
  passed: cases.filter(c => c.pass).length,
  failed: cases.filter(c => !c.pass).length,
};
console.log(JSON.stringify(summary, null, 2));
process.exit(summary.failed === 0 ? 0 : 1);
