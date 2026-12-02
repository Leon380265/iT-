# 勘误：`agentWriteVerdict` 不是死代码

- 更正对象：`reports/01-bridge-five-files-review.md` 第 2.2 节、`D:\iT\dsh-crash-review-20261202-phase4\bridge-five-files-review.md`
- 更正时间：2026-12-02 22:2x +08
- 性质：**静态调用链复核后的更正**，不涉及生产文件修改

## 1. 原报告的错误结论

原 phase4 报告写：

> `agentWriteVerdict()` 是唯一使用 `AGENT_ALLOW_TOOLS` 的函数……在 `D:\iT\dsh-im-bridge` 全部 `.js` 中检索，除本文件定义外，`agentWriteVerdict` **0 个调用点**。

这个结论**不成立**。

## 2. 实际调用点

在 `D:\iT\dsh-im-bridge` 全目录检索 `agentWriteVerdict`，得到 3 处：

```text
agent-isolation.js:38   export function agentWriteVerdict(...)
operation-policy.js:3   import {agentWriteVerdict} from './agent-isolation.js';
operation-policy.js:103 const v=agentWriteVerdict(meta,args,{isMainSession});
```

`operation-policy.js` L97–L105：

```js
function check(meta,args,trusted={},options={}){
  const chatKey=String(meta?.chatKey||meta?.chat||'');
  const isMain=typeof isMainSession==='function'?isMainSession(chatKey):!(meta&&meta.agentId);
  if(!isMain){
    const v=agentWriteVerdict(meta,args,{isMainSession});
    if(!v.allow){const err=Error('子 Agent 无此操作权限：'+v.reason);err.code='AGENT_DENIED';throw err;}
  }
  ...
}
```

`execution-runtime.js` L37：

```js
const receipt=sameParent?parent.receipt:policy.check(metaFor(context),actual,t,{allowMatchingGrant:true});
```

`index.js` L11076 创建 `executionRuntime` 时传入 `policy:operationPolicy`；`index.js` L11831、L11612、L11907、L12032 等调用 `executionRuntime.begin()`。

## 3. 更正后的结论

- `agentWriteVerdict()` **实际被 `operation-policy.check()` 调用**，不是死代码。
- 删除 `organ_memory_v2_recall` / `organ_memory_v2_detail` 对走该策略的非主会话工具调用**是生效的**：会返回 `agent-tool-not-allowlisted`。
- 但这仍然**不能证明**它与 12-02 15:49 崩溃有因果关系；它只是权限收紧，不是崩溃解释。
- 需要运行时 trace 才能 100% 确认“所有子 Agent 工具调用都经过 `operation-policy.check()`”；静态上至少不是“0 调用点”。

## 4. 对原报告的影响

原报告的其他结论仍然有效：

- `recallReadOnly` 在 `agentIsolation=false` 时有 fail-open 回归；
- `importance-index` 710KB 全量写盘；
- `expression-learning` 的 `readOnly` 不是全链路；
- `soul` quote/role 过滤方向正确；
- 五文件与崩溃无因果证据。

只有“白名单是死代码”这一条必须撤回。

## 5. 证据

- `source/bridge-support/operation-policy.js` 全文
- `source/bridge-support/execution-runtime.js` 全文
- `source/bridge-support/README.md` 调用链逐行说明
- `source/bridge-current/agent-isolation.js` 当前全文
- `diffs/agent-isolation.js.diff`
