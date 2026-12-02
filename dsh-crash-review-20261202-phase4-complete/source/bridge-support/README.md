# 支持源码：agentWriteVerdict 的实际调用链

本目录不是任务书要求的“五个 bridge 文件”，而是为了核实 `agent-isolation.js` 白名单是否真的生效而追加的只读源码。

## 文件与指纹

| 文件 | 生产路径 | 字节 | 行数 | SHA256 |
|---|---|---:|---:|---|
| `operation-policy.js` | `D:\iT\dsh-im-bridge\operation-policy.js` | 11,868 | 123 | `EA1D9A0B93C1CA93783EB58DAE9F7F3000AEA60671875F0705468B4057D41FE0` |
| `execution-runtime.js` | `D:\iT\dsh-im-bridge\execution-runtime.js` | 9,971 | 113 | `A0A59D9F68420E73D7FA6FACBF0A793A9300FF858E18E92D82EF7FCB18197DC2` |

## 实际调用链（逐行）

1. `operation-policy.js` L3：
   ```js
   import {agentWriteVerdict} from './agent-isolation.js';
   ```
2. `operation-policy.js` L97–L105 `check()`：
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
3. `execution-runtime.js` L37 `entry()`：
   ```js
   const receipt=sameParent?parent.receipt:policy.check(metaFor(context),actual,t,{allowMatchingGrant:true});
   ```
4. `index.js` L11076 创建 `executionRuntime`：
   ```js
   executionRuntime=createExecutionRuntime({...,policy:operationPolicy,...});
   ```
5. `index.js` L11831 的 `beforeTool` 对非 `bridge_qq_read`/`bridge_context` 工具调用 `executionRuntime.begin`；其他控制器也调用 `begin`（L11612、L11907、L12032 等）。

## 结论

`agentWriteVerdict()` **不是死代码**。它由 `operation-policy.check()` 调用，而 `operation-policy.check()` 由 `execution-runtime.entry()` 调用；因此 `AGENT_ALLOW_TOOLS` 的删除对走该执行策略的非主会话工具调用**是生效的**。

## 仍要核实的边界

- `bridge_context`、`bridge_qq_read`、`bridge_browser`、`bridge_device`、`bridge_life_qq`、`bridge_life_share` 等有特殊 `preview`/`beforeTool` 分支；其中有些在 `executionRuntime.begin()` 内部才做 `policy.check()`。是否所有子 Agent 工具调用都经过这条链，需要运行时 trace 才能 100% 确认；静态上至少不是“0 调用点”。
- `AGENT_ALLOW_TOOLS` 删除 `organ_memory_v2_recall` / `organ_memory_v2_detail` 后，子 Agent 调这两个工具应得到 `agent-tool-not-allowlisted`；但当前 `agentIsolation=false` 时，`meta.agentId` 是否存在、子 Agent 工具是否走 `operation-policy.check()`，取决于运行时入口。
- 这不改变“与 12-02 崩溃无因果证据”的结论；它只更正“白名单是死代码”的错误说法。
