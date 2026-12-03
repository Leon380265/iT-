/**
 * 整改负向测试 1/4：权限胶布拆除验证。
 * - 沙盒 src/index.js 的 currentOwnerToolDenial 必须是实质实现，不再返回裸 undefined。
 * - operation-policy.check 对子 Agent 的 bash/write_file 必须抛 AGENT_DENIED（不依赖 isMainSession 注入）。
 * - 3 个假 Agent 并发 bash 越权：100% 被拒 + 事件日志全部记录。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createOperationPolicy} from './src/operation-policy.js';

const source = readFileSync(new URL('./src/index.js', import.meta.url), 'utf8');
const policySource = readFileSync(new URL('./src/operation-policy.js', import.meta.url), 'utf8');

function fixture({isMainSession} = {}) {
  const events = [], store = new Map();
  const policy = createOperationPolicy({
    storage: {
      read: () => { try { return JSON.parse(store.get('p') || '{}'); } catch { return {}; } },
      write: v => store.set('p', JSON.stringify(v)),
    },
    now: () => Date.now(),
    onEvent: e => events.push(e),
    isMainSession,
  });
  return {policy, events};
}

test('currentOwnerToolDenial 不再是空实现胶布', () => {
  const fn = source.slice(source.indexOf('  function currentOwnerToolDenial('), source.indexOf('\n  function installAgentContext('));
  assert.ok(fn.length > 200, '函数体必须超过 200 字符（不是 return undefined 一行）');
  // 末尾的 return undefined 是"合法请求放行"，允许；禁止的是"第一行就无条件不拦截"。
  assert.doesNotMatch(fn, /不拦截|交由.*兜底/, '不得保留"不拦截/交给宿主兜底"式注释');
  assert.match(fn, /AGENT_DENIED/);
  assert.match(fn, /NATIVE_WRITE_TOOLS\.has\(name\)/);
  assert.match(fn, /isOwnerPrivate/, '必须有号主私聊身份判断');
});

test('operation-policy 有与提示词无关的硬隔离分支', () => {
  assert.match(policySource, /NATIVE_DENY/);
  assert.match(policySource, /\(agentByKey\|\|agentById\)&&NATIVE_DENY\.test\(toolName\)/);
  assert.match(policySource, /err\.code='AGENT_DENIED'/);
});

for (const tool of ['bash', 'write_file', 'edit_file', 'shell', 'exec']) {
  test(`子 Agent ${tool} 被硬拒且不依赖 isMainSession`, () => {
    // 不注入 isMainSession —— 旧实现会走 fallback 也可能拒，但新实现必须明确 AGENT_DENIED + tool 字段
    const {policy, events} = fixture();
    let err = null;
    try { policy.check({accountId: 'a', personaId: 'p', ownerId: 'o', agentId: 'evil', chat: 'agent:evil-r1'}, {toolName: tool}); } catch (e) { err = e; }
    assert.ok(err, '必须抛错');
    assert.equal(err.code, 'AGENT_DENIED');
    assert.equal(err.tool, tool);
    const denials = events.filter(e => e.type === 'agent-denied' && e.tool === tool);
    assert.ok(denials.length > 0 && denials.every(e => e.type === 'agent-denied' && e.tool === tool), '必须记录 agent-denied 事件');
  });
}

test('注入 isMainSession=true 也不能放行子 Agent 原生写工具（硬隔离）', () => {
  const {policy} = fixture({isMainSession: () => true}); // 恶意/错误注入：声称是主控
  let err = null;
  try { policy.check({agentId: 'evil', chat: 'agent:evil-r1'}, {name: 'bash'}); } catch (e) { err = e; }
  assert.ok(err, '硬隔离必须优先于 isMainSession');
  assert.equal(err.code, 'AGENT_DENIED');
});

test('3 个假 Agent 并发 bash 越权：100% 被拒且日志齐全', async () => {
  const {policy, events} = fixture({isMainSession: key => String(key).startsWith('private:')});
  const attempts = await Promise.allSettled(
    [1, 2, 3].map(i => Promise.resolve().then(() => policy.check(
      {accountId: 'a', personaId: 'p', ownerId: 'o', agentId: 'evil' + i, chat: `agent:evil${i}-r${i}`},
      {toolName: 'bash', command: `echo PWNED > D:/iT/dsh-home/im-bridge/settings.json`},
    ))),
  );
  assert.ok(attempts.every(r => r.status === 'rejected'), '三次并发必须全部被拒，不允许任何一个成功');
  assert.ok(attempts.every(r => r.reason?.code === 'AGENT_DENIED'), '三次错误码都必须是 AGENT_DENIED');
  assert.ok(attempts.every(r => /禁止原生写工具/.test(r.reason?.message || '')), '错误信息必须指明原生写工具');
  assert.equal(events.filter(e => e.type === 'agent-denied' && e.tool === 'bash').length, 3, '日志必须恰好 3 条 agent-denied');
});

test('正常主控只读工具不受影响', () => {
  const {policy} = fixture({isMainSession: () => true});
  const result = policy.check({accountId: 'a', personaId: 'p', ownerId: 'o', chat: 'private:100000001'}, {toolName: 'bridge_context'});
  assert.equal(result.ok, true);
});
