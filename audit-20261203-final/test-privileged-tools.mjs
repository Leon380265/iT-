/**
 * Gemini 终审补证：特权工具不得跳过权限检查。
 * 覆盖：
 * 1) 子 Agent 调 bridge_life_qq：preview 返回 AGENT_DENIED；
 * 2) 子 Agent 调 bridge_life_qq：beginHost 抛 code=AGENT_DENIED；
 * 3) ADMIN 工具 bridge_recharge：preview 同样被拦；
 * 4) ADMIN 工具 bridge_recharge：beginHost 同样被拦；
 * 5) 子 Agent 的只读 bridge_context(list) 仍按 allowlist 放行；
 * 6) 号主私聊的 bridge_life_qq 正常放行；
 * 7) hostDenial 在普通工具入口也先执行；
 * 8) 源码顺序断言：privilegeGate 在 nativeDesktopDelegation 之前。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createOperationPolicy} from './src/operation-policy.js';
import {createExecutionRuntime} from './src/execution-runtime.js';

const runtimeSource = readFileSync(new URL('./src/execution-runtime.js', import.meta.url), 'utf8');

function fixture({hostDenial} = {}) {
  const events = [], store = new Map();
  const policy = createOperationPolicy({
    storage: {
      read: () => { try { return JSON.parse(store.get('p') || '{}'); } catch { return {}; } },
      write: v => store.set('p', JSON.stringify(v)),
    },
    now: () => Date.now(),
    onEvent: e => events.push(e),
    isMainSession: key => String(key).startsWith('private:'),
  });
  const runtime = createExecutionRuntime({
    policy,
    metaFor: context => ({
      accountId: 'a', personaId: 'p', ownerId: 'o',
      chat: context.chat?.key || '', chatKey: context.chat?.key || '',
      agentId: context.agentId || '',
    }),
    hostDenial,
  });
  return {policy, events, runtime};
}

function contextFor(kind) {
  const owner = kind === 'owner';
  const key = owner ? 'private:100000001' : 'agent:evil-r1';
  return {
    sessionId: owner ? 's-owner' : 's-agent',
    accountId: 'a', personaId: 'p', key,
    chat: {key, isOwner: owner, kind: owner ? 'private' : 'agent'},
    agentId: owner ? '' : 'evil',
    meta: {},
  };
}

const sub = contextFor('agent');
const owner = contextFor('owner');

test('子 Agent 调 bridge_life_qq：preview 返回 AGENT_DENIED', () => {
  const {runtime} = fixture();
  const reason = runtime.preview({name: 'bridge_life_qq', arguments: {action: 'send', text: 'x'}}, sub);
  assert.match(String(reason || ''), /AGENT_DENIED/);
  assert.match(String(reason || ''), /bridge_life_qq/);
});

test('子 Agent 调 bridge_life_qq：beginHost 抛 code=AGENT_DENIED', () => {
  const {runtime} = fixture();
  let error = null;
  try { runtime.beginHost({name: 'bridge_life_qq', arguments: {action: 'send', text: 'x'}}, sub); } catch (e) { error = e; }
  assert.ok(error, '必须抛错');
  assert.equal(error.code, 'AGENT_DENIED');
  assert.equal(error.tool, 'bridge_life_qq');
});

test('子 Agent 调 ADMIN bridge_recharge：preview 被拦', () => {
  const {runtime} = fixture();
  const reason = runtime.preview({name: 'bridge_recharge', arguments: {action: 'open'}}, sub);
  assert.match(String(reason || ''), /AGENT_DENIED/);
});

test('子 Agent 调 ADMIN bridge_recharge：beginHost 被拦', () => {
  const {runtime} = fixture();
  let error = null;
  try { runtime.beginHost({name: 'bridge_recharge', arguments: {action: 'open'}}, sub); } catch (e) { error = e; }
  assert.ok(error, '必须抛错');
  assert.equal(error.code, 'AGENT_DENIED');
  assert.equal(error.tool, 'bridge_recharge');
});

test('子 Agent 只读 bridge_context(list) 仍放行', () => {
  const {runtime} = fixture();
  assert.doesNotThrow(() => runtime.beginHost({name: 'bridge_context', arguments: {action: 'list'}}, sub));
});

test('号主私聊 bridge_life_qq 正常放行', () => {
  const {runtime} = fixture();
  assert.doesNotThrow(() => runtime.beginHost({name: 'bridge_life_qq', arguments: {action: 'send', text: 'x'}}, owner));
});

test('hostDenial 对普通工具入口先执行', () => {
  const {runtime} = fixture({hostDenial: () => 'AGENT_DENIED: host guard'});
  let error = null;
  try { runtime.beginHost({name: 'pwsh', arguments: {command: 'Get-Date'}}, sub); } catch (e) { error = e; }
  assert.ok(error, 'hostDenial 必须先于 nativeDesktopDelegation 分支');
  assert.equal(error.code, 'AGENT_DENIED');
});

test('源码顺序：preview/beginHost 的 privilegeGate 在 nativeDesktopDelegation 之前', () => {
  const preview = runtimeSource.slice(runtimeSource.indexOf('function preview('), runtimeSource.indexOf('function emit('));
  const beginHost = runtimeSource.slice(runtimeSource.indexOf('function beginHost('), runtimeSource.indexOf('function observe('));
  assert.match(preview, /privilegeGate\(exec,context\)/);
  assert.match(preview, /privilegeGate\(exec,context\)[\s\S]*nativeDesktopDelegation\(exec\)/);
  assert.match(beginHost, /privilegeGate\(exec,context\)/);
  assert.match(beginHost, /privilegeGate\(exec,context\)[\s\S]*nativeDesktopDelegation\(exec\)/);
  assert.match(runtimeSource, /policy\.check\(metaFor\(context\),actual/);
});

test('index currentOwnerToolDenial 对子 Agent 的 bridge_ 特权工具有硬编码拒绝', () => {
  const source = readFileSync(new URL('./src/index.js', import.meta.url), 'utf8');
  const fn = source.slice(source.indexOf('  function currentOwnerToolDenial('), source.indexOf('\n  function installAgentContext('));
  assert.match(fn, /AGENT_SAFE_TOOLS/);
  assert.match(fn, /子 Agent 禁止特权工具/);
  assert.match(fn, /\/\^bridge_\/\.test\(name\)/);
});
