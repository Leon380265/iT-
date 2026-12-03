import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {sharedPersonaOutfit} from '../source/local-persona-state.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = path.join(ROOT, 'source', 'index.js');
const PERSONA = path.join(ROOT, 'source', 'local-persona-state.js');
const SOURCE_TEXT = fs.readFileSync(SOURCE, 'utf8');

function extractBraced(src, openBrace, start) {
  let depth = 0, state = 'code';
  for (let i = openBrace; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (state === 'code') {
      if (c === "'") { state = 'single'; continue; }
      if (c === '"') { state = 'double'; continue; }
      if (c === '`') { state = 'template'; continue; }
      if (c === '/' && n === '/') { state = 'line'; i++; continue; }
      if (c === '/' && n === '*') { state = 'block'; i++; continue; }
      if (c === '{') depth++;
      if (c === '}') { depth--; if (depth === 0) return src.slice(start, i + 1); }
    } else if (state === 'single') {
      if (c === '\\') i++;
      else if (c === "'") state = 'code';
    } else if (state === 'double') {
      if (c === '\\') i++;
      else if (c === '"') state = 'code';
    } else if (state === 'template') {
      if (c === '\\') i++;
      else if (c === '`') state = 'code';
    } else if (state === 'line') {
      if (c === '\n') state = 'code';
    } else if (state === 'block') {
      if (c === '*' && n === '/') { state = 'code'; i++; }
    }
  }
  throw new Error('unclosed brace');
}

function extractBlock(src, marker, startAt = 0) {
  const start = src.indexOf(marker, startAt);
  if (start < 0) throw new Error('marker not found: ' + marker);
  const brace = src.indexOf('{', start);
  if (brace < 0) throw new Error('brace not found: ' + marker);
  return extractBraced(src, brace, start);
}

function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('function not found: ' + name);
  const openParen = src.indexOf('(', start);
  let depth = 0, state = 'code';
  let closeParen = -1;
  for (let i = openParen; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (state === 'code') {
      if (c === "'") { state = 'single'; continue; }
      if (c === '"') { state = 'double'; continue; }
      if (c === '`') { state = 'template'; continue; }
      if (c === '(') depth++;
      if (c === ')') { depth--; if (depth === 0) { closeParen = i; break; } }
    } else if (state === 'single') {
      if (c === '\\') i++;
      else if (c === "'") state = 'code';
    } else if (state === 'double') {
      if (c === '\\') i++;
      else if (c === '"') state = 'code';
    } else if (state === 'template') {
      if (c === '\\') i++;
      else if (c === '`') state = 'code';
    }
  }
  if (closeParen < 0) throw new Error('unclosed params: ' + name);
  const brace = src.indexOf('{', closeParen + 1);
  if (brace < 0) throw new Error('body brace not found: ' + name);
  return extractBraced(src, brace, start);
}

const rejectText = extractFunction(SOURCE_TEXT, 'rejectFeatureRequest');
const registerText = extractFunction(SOURCE_TEXT, 'registerFeatureRoutes');
const localText = extractFunction(SOURCE_TEXT, 'localCurrentPersonaState');
const memoryBlock = extractBlock(SOURCE_TEXT, "if(route==='memory-hub'){", 0);
const readOutfitBlock = extractBlock(SOURCE_TEXT, "if(topic==='outfit') {", 0);

const results = [];
const pending = [];
function test(group, id, name, fn) {
  pending.push({group, id, name, fn});
}

async function runTest({group, id, name, fn}) {
  try {
    const actual = await fn();
    results.push({group, id, name, expected: '通过', actual: actual || '通过', pass: true, note: ''});
    console.log('PASS', id, name);
  } catch (error) {
    results.push({group, id, name, expected: '通过', actual: '失败', pass: false, note: String(error?.stack || error)});
    console.log('FAIL', id, name, String(error?.message || error));
  }
}

function makeReq({method = 'POST', headers = {host: 'localhost'}, body = '{}'} = {}) {
  const listeners = {};
  let resumes = 0;
  const req = {
    method, headers, _body: body, listeners,
    on(event, fn) { listeners[event] = fn; },
    resume() { resumes++; },
    resumeCount() { return resumes; },
  };
  return req;
}

function makeAuthHarness(connection) {
  const routes = [];
  const logs = [];
  let snapshotCalls = 0;
  const actionCalls = [];
  let mobileOpts = null;
  const ctx = {
    connection,
    effect(fn) { const out = fn(); return out; },
  };
  const server = {register(route) { routes.push(route); return () => {}; }};
  const featureSnapshot = () => { snapshotCalls++; return {ok: true, snapshot: true}; };
  const featureAction = async (route, body) => { actionCalls.push({route, body}); return {ok: true, route}; };
  const jsonResponse = (res, status, payload) => { res.statusCode = status; res.body = payload; res.written = true; };
  const createMobileEndpoint = async (opts) => { mobileOpts = opts; return () => {}; };
  const api = new Function(
    'ctx', 'server', 'featureSnapshot', 'featureAction', 'jsonResponse', 'log', 'createMobileEndpoint',
    'isDesktop', 'cfg', 'messages', 'settings', 'socket', 'accountPaused', 'effectiveModel', 'PLUGIN_VERSION',
    rejectText + '\n' + registerText + '\nreturn {rejectFeatureRequest, registerFeatureRoutes};'
  )(ctx, server, featureSnapshot, featureAction, jsonResponse, (...args) => logs.push(args.join(' ')),
    createMobileEndpoint, true, {dataDir: 'test'}, [], [], null, false, () => 'model', 'test-version');
  api.registerFeatureRoutes(server);
  const exact = routes.find(r => r.path === '/im-bridge/features');
  const subs = routes.filter(r => r.path.startsWith('/im-bridge/features/'));
  return {routes, logs, exact, subs, get snapshotCalls() { return snapshotCalls; }, get actionCalls() { return actionCalls; }, get mobileOpts() { return mobileOpts; }};
}

async function invoke(route, req) {
  const res = {statusCode: 200, headers: {}, body: null, written: false, end() {}};
  route.handler(req, res);
  if (req.listeners.data) {
    req.listeners.data(req._body);
    await new Promise(r => setImmediate(r));
    req.listeners.end?.();
  }
  await new Promise(r => setTimeout(r, 5));
  return res;
}

function makeMemoryHarness() {
  let recallOpts = null;
  let lastRecall = 'before';
  const memoryHub = {
    recall(meta, query, opts) {
      recallOpts = opts;
      if (!opts?.readOnly) lastRecall = 'changed';
      return {text: 'hit', ids: ['m1']};
    },
    maintain() { return {changed: true, facts: ['f'], diaries: ['d']}; },
    forget() { return {facts: ['f'], diaries: ['d']}; },
    clear() { return {facts: ['f'], diaries: ['d']}; },
    snapshot() { return {facts: ['f'], diaries: ['d'], meta: {id: 'hub'}}; },
  };
  const inner = memoryBlock.slice(memoryBlock.indexOf('{') + 1, memoryBlock.lastIndexOf('}'));
  const run = new Function(
    'route', 'body', 'panelOperationKey', 'chatKeyValid', 'recordsAllowed', 'hubMeta', 'memoryHub', 'clearHandoff',
    `return (async()=>{${inner}})();`
  );
  return {
    memoryHub,
    run: (body) => run('memory-hub', body, v => v || 'private:1', () => true, () => true, () => ({id: 'hub'}), memoryHub, () => {}),
    get recallOpts() { return recallOpts; },
    get lastRecall() { return lastRecall; },
  };
}

function makeLocalHarness({stored = null, messages = [], sharedImpl = null, saveResult = true, agentKey = false} = {}) {
  const state = {localPersonaState: stored ? {id1: stored} : {}};
  const saves = [];
  const logs = [];
  const sharedCalls = [];
  const shared = (args) => {
    sharedCalls.push(args);
    if (sharedImpl) return sharedImpl(args);
    return {day: args.day, outfit: '蓝衣服', source: 'mock'};
  };
  const save = () => { saves.push(1); return saveResult; };
  const fn = new Function(
    'activePersona', 'personaStateId', 'settings', 'calendarNow', 'featureState', 'parseAgentKey', 'lifeMemory',
    'calendarRole', 'messages', 'sharedPersonaOutfit', 'saveFeatures', 'log',
    localText + '\nreturn localCurrentPersonaState;'
  )(
    () => ({id: 'p1', prompt: 'baseline'}),
    () => 'id1',
    {activeAccountId: 'acct'},
    () => ({day: '2026-12-03'}),
    state,
    key => agentKey || String(key).startsWith('agent:') ? {agentId: 'sub1'} : null,
    {lifeScene: () => ({})},
    () => ({meta: {}}),
    messages,
    shared,
    save,
    (...args) => logs.push(args.join(' '))
  );
  return {
    fn, state, saves, logs, sharedCalls,
    run: (chat, request = '', opts = undefined) => fn(chat, request, opts),
  };
}

const ownerPrivate = {key: 'private:owner', kind: 'private', isOwner: true};
const nonOwnerPrivate = {key: 'private:other', kind: 'private', isOwner: false};
const groupChat = {key: 'group:g1', kind: 'group', isOwner: false};

// R6 AUTH: 12 tests
test('R6_AUTH', 'AUTH-01', '没有 connection 服务：503 拒绝', async () => {
  const h = makeAuthHarness(undefined);
  const req = makeReq();
  const res = await invoke(h.exact, req);
  assert.equal(res.statusCode, 503);
  assert.equal(res.body.error, '认证服务不可用，已拒绝访问');
  assert.equal(h.snapshotCalls, 0);
  assert.equal(req.resumeCount(), 1);
});

test('R6_AUTH', 'AUTH-02', 'requestRejection 抛异常：403 拒绝并记录日志', async () => {
  const h = makeAuthHarness({requestRejection() { throw new Error('boom'); }});
  const req = makeReq();
  const res = await invoke(h.exact, req);
  assert.equal(res.statusCode, 403);
  assert.equal(h.snapshotCalls, 0);
  assert.ok(h.logs.some(line => line.includes('failed closed')));
});

test('R6_AUTH', 'AUTH-03', 'requestRejection 返回 401：401 拒绝', async () => {
  const h = makeAuthHarness({requestRejection() { return 401; }});
  const res = await invoke(h.exact, makeReq());
  assert.equal(res.statusCode, 401);
  assert.equal(h.snapshotCalls, 0);
});

test('R6_AUTH', 'AUTH-04', 'requestRejection 返回 403：403 拒绝', async () => {
  const h = makeAuthHarness({requestRejection() { return 403; }});
  const res = await invoke(h.exact, makeReq());
  assert.equal(res.statusCode, 403);
  assert.equal(h.snapshotCalls, 0);
});

test('R6_AUTH', 'AUTH-05', 'requestRejection 返回 undefined：允许', async () => {
  const h = makeAuthHarness({requestRejection() { return undefined; }});
  const res = await invoke(h.exact, makeReq());
  assert.equal(res.statusCode, 200);
  assert.equal(h.snapshotCalls, 1);
});

test('R6_AUTH', 'AUTH-06', '/im-bridge/features 未认证时 featureSnapshot 调用次数为 0', async () => {
  const h = makeAuthHarness({requestRejection() { return 401; }});
  await invoke(h.exact, makeReq());
  assert.equal(h.snapshotCalls, 0);
});

test('R6_AUTH', 'AUTH-07', '子路由未认证时 body data/end 监听器未注册', async () => {
  const h = makeAuthHarness({requestRejection() { return 401; }});
  const req = makeReq();
  await invoke(h.subs[0], req);
  assert.deepEqual(Object.keys(req.listeners), []);
});

test('R6_AUTH', 'AUTH-08', '子路由未认证时 featureAction 调用次数为 0', async () => {
  const h = makeAuthHarness({requestRejection() { return 401; }});
  await invoke(h.subs[0], makeReq());
  assert.equal(h.actionCalls.length, 0);
});

test('R6_AUTH', 'AUTH-09', '已认证 POST 可以进入原有 body 解析流程', async () => {
  const h = makeAuthHarness({requestRejection() { return undefined; }});
  const res = await invoke(h.subs[0], makeReq({body: '{"x":1}'}));
  assert.equal(res.statusCode, 200);
  assert.equal(h.actionCalls.length, 1);
  assert.equal(h.actionCalls[0].route, 'delivery-check');
});

test('R6_AUTH', 'AUTH-10', '已认证 GET 仍然返回 405', async () => {
  const h = makeAuthHarness({requestRejection() { return undefined; }});
  const res = await invoke(h.subs[0], makeReq({method: 'GET'}));
  assert.equal(res.statusCode, 405);
  assert.equal(h.actionCalls.length, 0);
});

test('R6_AUTH', 'AUTH-11', '25 个子路由全部经过认证', async () => {
  const h = makeAuthHarness({requestRejection() { return 401; }});
  assert.equal(h.subs.length, 25);
  for (const route of h.subs) {
    await invoke(route, makeReq());
  }
  assert.equal(h.actionCalls.length, 0);
});

test('R6_AUTH', 'AUTH-12', '手机 Bearer endpoint 不受 Web 路由认证修改影响', async () => {
  const h = makeAuthHarness(undefined);
  await new Promise(r => setTimeout(r, 5));
  assert.ok(h.mobileOpts && typeof h.mobileOpts.act === 'function');
  await h.mobileOpts.act({action: 'ping'});
  assert.equal(h.actionCalls.length, 1);
  assert.equal(h.actionCalls[0].route, 'phone');
});

// R6 memory-hub: 6 tests
test('R6_MEMORY', 'MEM-01', 'search 必须传 readOnly:true', async () => {
  const h = makeMemoryHarness();
  const res = await h.run({action: 'search', key: 'private:1', query: 'q'});
  assert.equal(res.ok, true);
  assert.equal(h.recallOpts.readOnly, true);
});

test('R6_MEMORY', 'MEM-02', 'search 返回值不得包含 memoryHub snapshot', async () => {
  const h = makeMemoryHarness();
  const res = await h.run({action: 'search', key: 'private:1', query: 'q'});
  assert.equal(Object.prototype.hasOwnProperty.call(res, 'memoryHub'), false);
  assert.deepEqual(res.result, {text: 'hit', ids: ['m1']});
});

test('R6_MEMORY', 'MEM-03', 'snapshot 必须显式 action=snapshot', async () => {
  const h = makeMemoryHarness();
  const res = await h.run({action: 'snapshot', key: 'private:1'});
  assert.equal(res.ok, true);
  assert.deepEqual(res.memoryHub.meta, {id: 'hub'});
});

test('R6_MEMORY', 'MEM-04', 'forget 和 clear 不返回 facts/diaries', async () => {
  const h = makeMemoryHarness();
  const forget = await h.run({action: 'forget', key: 'private:1', id: 'x'});
  const clear = await h.run({action: 'clear', key: 'private:1'});
  assert.equal(forget.result.changed, true);
  assert.equal(clear.result.changed, true);
  assert.equal(JSON.stringify(forget).includes('facts'), false);
  assert.equal(JSON.stringify(clear).includes('diaries'), false);
});

test('R6_MEMORY', 'MEM-05', 'search 不得改变 lastRecall', async () => {
  const h = makeMemoryHarness();
  await h.run({action: 'search', key: 'private:1', query: 'q'});
  assert.equal(h.lastRecall, 'before');
});

test('R6_MEMORY', 'MEM-06', '已认证 snapshot 保持原有必要字段', async () => {
  const h = makeMemoryHarness();
  const res = await h.run({action: 'snapshot', key: 'private:1'});
  assert.ok(Array.isArray(res.memoryHub.facts));
  assert.ok(Array.isArray(res.memoryHub.diaries));
  assert.equal(res.memoryHub.meta.id, 'hub');
});

// R7: 14 tests
test('R7', 'R7-01', 'bridge_context outfit 读取不写盘', async () => {
  const calls = [];
  const run = new Function('options', 'privateOwner', 'chat', 'localCurrentPersonaState', 'sections',
    "const topic='outfit';" + readOutfitBlock
  );
  const sections = {};
  const chat = {key: 'private:owner', kind: 'private', isOwner: true};
  run({trustedWords: ''}, true, chat, (...args) => { calls.push(args); return {outfit: 'blue', headwear: '', day: '2026-12-03'}; }, sections);
  assert.equal(calls[0][2].persist, false);
  assert.equal(sections.outfit.outfit, 'blue');
});

test('R7', 'R7-02', '群聊 outfit 读取不写盘', async () => {
  const h = makeLocalHarness({sharedImpl: a => ({day: a.day, outfit: 'group', source: 'mock'})});
  h.run(groupChat, '今天穿什么', {persist: true});
  assert.equal(h.saves.length, 0);
});

test('R7', 'R7-03', '非号主私聊读取不写盘', async () => {
  const h = makeLocalHarness({sharedImpl: a => ({day: a.day, outfit: 'other', source: 'mock'})});
  h.run(nonOwnerPrivate, '今天穿什么', {persist: true});
  assert.equal(h.saves.length, 0);
});

test('R7', 'R7-04', '子 Agent 读取不写盘', async () => {
  const h = makeLocalHarness({stored: {day: '2026-12-03', outfit: 'agent', headwear: ''}, sharedImpl: a => a.stored, agentKey: true});
  h.run({key: 'agent:sub1-run', kind: 'private', isOwner: true}, '今天穿什么', {persist: true});
  assert.equal(h.saves.length, 0);
});

test('R7', 'R7-05', '号主真实私聊明确换装可以更新', async () => {
  const h = makeLocalHarness({sharedImpl: a => ({day: a.day, outfit: '红衣服', source: 'owner-request'})});
  h.run(ownerPrivate, '换上红衣服', {persist: true});
  assert.equal(h.saves.length, 1);
  assert.equal(h.state.localPersonaState.id1.outfit, '红衣服');
});

test('R7', 'R7-06', '号主真实私聊可靠日程服装变化可以更新', async () => {
  const h = makeLocalHarness({stored: {day: '2026-12-03', outfit: '蓝衣服', source: 'schedule', sceneKey: 'old'}, sharedImpl: a => ({day: a.day, outfit: '红衣服', source: 'schedule', sceneKey: 'new'})});
  h.run(ownerPrivate, '今天穿什么', {persist: true});
  assert.equal(h.saves.length, 1);
  assert.equal(h.state.localPersonaState.id1.outfit, '红衣服');
});

test('R7', 'R7-07', '自拍读取可以得到当前服装', async () => {
  const stored = {day: '2026-12-03', outfit: '蓝衣服', headwear: 'cap'};
  const h = makeLocalHarness({stored, sharedImpl: a => a.stored});
  const value = h.run(ownerPrivate, '来自拍');
  assert.equal(value.outfit, '蓝衣服');
  assert.equal(value.headwear, 'cap');
  assert.equal(h.saves.length, 0);
});

test('R7', 'R7-08', '图片准备读取不写盘', async () => {
  assert.match(SOURCE_TEXT, /localCurrentPersonaState\(chat,audit\?humanRequest:''\)/);
  assert.doesNotMatch(SOURCE_TEXT, /localCurrentPersonaState\(chat,audit\?humanRequest:'',\{/);
  const h = makeLocalHarness({sharedImpl: a => ({day: a.day, outfit: 'blue', source: 'mock'})});
  h.run(ownerPrivate, '图片准备');
  assert.equal(h.saves.length, 0);
});

test('R7', 'R7-09', '群聊不会使用私聊历史推断服装', async () => {
  const h = makeLocalHarness({messages: [
    {chat: 'private:owner', dir: 'out', text: '红衣服', time: 1, accountId: 'acct', personaId: 'p1'},
    {chat: 'group:g1', dir: 'out', text: '蓝衣服', time: 2, accountId: 'acct', personaId: 'p1'},
  ], sharedImpl: a => a.history[0] ? {day: a.day, outfit: '蓝衣服', source: 'mock'} : {day: a.day, outfit: '', source: 'unknown'}});
  h.run(groupChat, '今天穿什么');
  assert.ok(h.sharedCalls[0].history.length >= 1);
  assert.ok(h.sharedCalls[0].history.every(r => r.chat === 'group:g1'));
});

test('R7', 'R7-10', '私聊不会使用其他私聊历史推断服装', async () => {
  const h = makeLocalHarness({messages: [
    {chat: 'private:other', dir: 'out', text: '红衣服', time: 1, accountId: 'acct', personaId: 'p1'},
    {chat: 'private:owner', dir: 'in', text: '今天穿什么', time: 2, accountId: 'acct', personaId: 'p1'},
  ], sharedImpl: a => ({day: a.day, outfit: 'blue', source: 'mock'})});
  h.run(ownerPrivate, '今天穿什么');
  assert.ok(h.sharedCalls[0].history.every(r => r.chat === 'private:owner'));
});

test('R7', 'R7-11', '值未变化不调用 saveFeatures', async () => {
  const stored = {day: '2026-12-03', outfit: '蓝衣服', headwear: ''};
  const h = makeLocalHarness({stored, sharedImpl: a => ({...a.stored})});
  h.run(ownerPrivate, '今天穿什么', {persist: true});
  assert.equal(h.saves.length, 0);
});

test('R7', 'R7-12', 'saveFeatures 返回 false 时必须留下错误日志', async () => {
  const h = makeLocalHarness({sharedImpl: a => ({day: a.day, outfit: '红衣服', source: 'owner-request'}), saveResult: false});
  h.run(ownerPrivate, '换上红衣服', {persist: true});
  assert.equal(h.saves.length, 1);
  assert.ok(h.logs.some(line => line.includes('persistence failed')));
});

test('R7', 'R7-13', 'headwear 原有回读不回归', async () => {
  const stored = {day: '2026-12-03', outfit: '蓝衣服', headwear: 'cap'};
  const h = makeLocalHarness({stored, sharedImpl: a => a.stored});
  const value = h.run(ownerPrivate, '今天戴什么');
  assert.equal(value.headwear, 'cap');
  assert.equal(h.saves.length, 0);
});

test('R7', 'R7-14', '号主明确换装的 owner-request 识别逻辑不回归', async () => {
  const explicit = sharedPersonaOutfit({stored: null, day: '2026-12-03', scene: {}, history: [], request: '换上红色衣服', owner: true, baseline: '蓝衣服'});
  assert.match(explicit.outfit, /红色衣服/);
  assert.equal(explicit.source, 'owner-request');
  assert.doesNotMatch(fs.readFileSync(PERSONA, 'utf8'), /saveFeatures|writeFile|node:fs/);
});

// Regression: 5 tests
test('REGRESSION', 'REG-01', '25 个 feature 子路由名称保持', () => {
  const expected = ['delivery-check','qzone','bilibili','companion','singing','music','memory-hub','phone','persona-growth','sharing','learning','wallet','calendar','companion-state','memory','profile','reliability','retry','inbox-retry','withdraw','regenerate','correction','backup-export','backup-preview','backup-restore'];
  const h = makeAuthHarness(undefined);
  assert.equal(h.subs.length, 25);
  assert.deepEqual(h.subs.map(r => r.path.split('/').pop()), expected);
});

test('REGRESSION', 'REG-02', 'inject 仍为桌面 connection / 手机 sessionController', () => {
  assert.match(SOURCE_TEXT, /export const inject = isDesktop\r?\n  \? \['sessionController', 'connection'\]\r?\n  : \['sessionController'\];/);
});

test('REGRESSION', 'REG-03', 'readConversationContext 原有 recallReadOnly 与 rememberContextUsage 门控仍在', () => {
  assert.match(SOURCE_TEXT, /const recallAgent=parseAgentKey\(chat\.key\);/);
  assert.match(SOURCE_TEXT, /const recallReadOnly=Boolean\(recallAgent\?\.agentId\)\|\|!privateOwner;/);
  assert.match(SOURCE_TEXT, /if\(options\.trace===false&&!recallReadOnly\)rememberContextUsage\(chat,result\);|if\(options\.trace!==false\)recordInvocation/);
});

test('REGRESSION', 'REG-04', 'local-persona-state.js 仍是纯函数且无文件写入', () => {
  const text = fs.readFileSync(PERSONA, 'utf8');
  assert.doesNotMatch(text, /saveFeatures|node:fs|writeFile|readFile/);
  assert.match(text, /export function sharedPersonaOutfit/);
});

test('REGRESSION', 'REG-05', '未新增 verifyBrowserRequest 或第二套认证', () => {
  assert.doesNotMatch(SOURCE_TEXT, /verifyBrowserRequest/);
  assert.match(SOURCE_TEXT, /function rejectFeatureRequest\(req, res\)/);
});

for (const item of pending) await runTest(item);

const passed = results.filter(r => r.pass).length;
const failed = results.length - passed;
fs.writeFileSync(path.join(ROOT, 'tests', 'results.json'), JSON.stringify({total: results.length, passed, failed, results}, null, 2));
const header = 'group,id,name,expected,actual,pass,note';
const csv = [header, ...results.map(r => [r.group, r.id, r.name, r.expected, r.actual, r.pass, JSON.stringify(r.note)].map(v => '"' + String(v).replaceAll('"', '""') + '"').join(','))].join('\n');
fs.writeFileSync(path.join(ROOT, 'tests', 'results.csv'), csv, 'utf8');
console.log(`TOTAL=${results.length} PASS=${passed} FAIL=${failed}`);
if (failed) process.exit(1);

