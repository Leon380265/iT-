import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const INDEX = path.join(ROOT, 'source', 'index.js');
const LIFE = path.join(ROOT, 'source', 'life-memory.js');
const HUB = path.join(ROOT, 'source', 'memory-hub.js');

const index = fs.readFileSync(INDEX, 'utf8');
const life = fs.readFileSync(LIFE, 'utf8');
const hub = fs.readFileSync(HUB, 'utf8');

const lineOf = (text, needle) => text.slice(0, text.indexOf(needle)).split(/\r?\n/).length;
const between = (text, startNeedle, endNeedle) => {
  const start = text.indexOf(startNeedle);
  const end = text.indexOf(endNeedle, start + 1);
  return start >= 0 && end > start ? text.slice(start, end) : '';
};

const readFn = between(index, '  async function readConversationContext', '  let contextToolRegistered=false;');
const ensureFn = between(index, '  async function ensureSession(chat)', '    const known = state.chats[chat.key];');
const validFn = between(readFn, '    const valid=()=>{', '    valid();');
const recallFn = between(life, '  function recall(meta,query,{maxChars=1000,speakerId=\'\',after=0}={}){', '  function edit(meta,');
const hubRecallFn = between(hub, ' async function recall(meta,query,', ' function diaryPeople(meta,sourceIds){');

const checks = {
  readConversationContext_start: lineOf(index, '  async function readConversationContext'),
  valid_guard_before_parseAgentKey: readFn.indexOf('valid();') >= 0 && readFn.indexOf('valid();') < readFn.indexOf('parseAgentKey(chat.key)'),
  valid_guard_has_recordsAllowed: validFn.includes('!recordsAllowed(chat.key)'),
  ensureSession_recipientDenial_before_isOwner: ensureFn.indexOf('recipientDenial(chat,settings)') >= 0 && ensureFn.indexOf('recipientDenial(chat,settings)') < ensureFn.indexOf('chat.isOwner=chat.kind'),
  ensureSession_recomputes_owner_from_chatId: ensureFn.includes("chat.isOwner=chat.kind==='private'&&settings.owners.includes(String(chat.chatId))"),
  lifeRecall_has_no_persistent_write: !/save\(|storage\.write|appendFile|writeFile/.test(recallFn),
  lifeRecall_calls_get_and_recallMemory: recallFn.includes('get(meta)') && recallFn.includes('recallMemory('),
  hubRecall_has_readOnly_default_false: /readOnly=false/.test(hubRecallFn),
  hubRecall_save_guarded_by_not_readOnly: hubRecallFn.includes('if(!readOnly)') && hubRecallFn.includes('save(d)'),
};
const pass = Object.entries(checks).filter(([k]) => !k.endsWith('_start')).every(([, v]) => v === true);

const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
const out = {
  checkedAt: new Date().toISOString(),
  files: {
    index: {path: INDEX, bytes: fs.statSync(INDEX).size, sha256: sha256(INDEX)},
    lifeMemory: {path: LIFE, bytes: fs.statSync(LIFE).size, sha256: sha256(LIFE)},
    memoryHub: {path: HUB, bytes: fs.statSync(HUB).size, sha256: sha256(HUB)},
  },
  checks,
  pass,
  scope: 'static source guard-order probe; does not execute bridge, does not start any service, does not read memory-hub data',
};
console.log(JSON.stringify(out, null, 2));
if (!pass) process.exitCode = 1;
