# D：M3 测试审计候选审查（V1，已过时）

> **V1 REVIEW — SUPERSEDED 2026-12-02.** 本文件描述的是旧版 M3（缺失/空工具表同形、`event.data.error` 漏判、organ 调用计数错误、空 callId 共用 Map key、`authorizationEffective` 误读、审计路径任意）。请以 `REVISION_20261202.md` 和新版 `candidates/m3-test-session-audit.ts` 为准。旧版源码/证据保留在 commit `ee1753f5de3b0d70bdd0e8a69457780d7901cdf1` 与 `history/v1/`。
>
> 文件：`candidates/m3-test-session-audit.ts`、`candidates/r1-test-constants.ts`。  
> 状态：**候选代码，仅独立审查材料**；未写生产审计，未接入真实 harness；已用 TypeScript 5.9.2 对 npm DSH 0.2.2-rc.5 的 d.ts 做类型检查通过。审计文件路径由测试调用方提供，必须在测试专用目录下。

## D1 目标

R1 需要可复核的运行时证据，而不是只看测试脚本的断言。M3 只做**测试 session 的元数据审计**：

- 记录 system prompt 的 SHA256、长度、marker 索引/次数；
- 记录实际 `request/header` 工具表 SHA256、工具名列表 SHA256、工具数量；
- 按 `callId` 配对 `tool/call` 与 `tool/result`；
- 记录每次调用的 `attempt`、参数键、参数 SHA256、`bridge_action/topics/queryHash`；
- 记录 `memorySource`（bridge/organ/none）；
- 记录拒绝码、是否 error、duration、授权状态；
- 记录 `organ_memory_v2_*` 是否被调用；
- 汇总 `bridgeStarted/bridgeReturned/bridgeReturnedOk/bridgeAttempts/callLimitExceeded`；
- **不记录** prompt 全文、记忆正文、QQ 号、chat id、工具结果正文。

## D2 事件映射（按 `dsh-session/src/types.ts`）

| 事件 | 字段 | M3 用法 |
|---|---|---|
| `system/message` | `{ turn, step, message }`；`message.content` 是 string/ContentBlock[] | 取文本、算 SHA256、找 marker；记录 `systemPromptCount` |
| `request/header` | `{ header }`；`header.tools` 是实际工具 schema 数组 | 算工具表 SHA256、工具名列表 SHA256、工具数 |
| `tool/call` | `{ turn, step, callId, name, arguments }` | 按 `callId` 建 call 记录；按 name 计 attempt |
| `tool/result` | `{ turn, step, message, error? }`；`message.toolCallId` 关联 call | 配对、记录 error code、duration、结果长度（不记录正文） |

`agent.ts:370` 在 agent ctx 上监听 `session/event`，M3 用同一入口；`session/event` 事件在 `types.ts:506-529` 定义。

## D3 关键字段

### D3.1 system prompt

```ts
latestSystemPromptSha256 = sha256(text)
latestSystemPromptLength = text.length
latestMarkerIndex = text.indexOf(MARKER)
```

记录：`seq/time/turn/step/sha256/length/markerPresent/markerIndex/markerCount`。

不记录 `text` 全文；不记录模型回复内容。

### D3.2 工具表

```ts
latestToolTableSha256 = sha256(JSON.stringify(header.tools))
names = header.tools.map(t => t.name).sort()
latestToolNamesSha256 = sha256(names.join('\n'))
```

记录：`toolTableSha256/toolNamesSha256/toolCount/toolNames/authorizationActive/restrictionActive/guardActive`。

工具名列表是“实际模型 schema 的名字”，不是配置里的 allow 名单。

### D3.3 调用与结果

`tool/call` 记录：

- `callId/name/attempt/started`
- `argumentKeys`：只记录键名，不记录值；
- `argumentsSha256`：对原始 arguments 字符串哈希；
- `bridgeAction/bridgeTopics/bridgeQuerySha256`：只对 `bridge_context` 记录；
- `authorizationActive/restrictionActive/guardActive`；
- `memorySource`：`bridge | organ | none`。

`tool/result` 记录：

- `callId/name/returned/startedSeq/startedTime/durationMs/isError/errorCode/resultLength`；
- 不记录 `message.content` 正文；
- 只有 `message.toolCallId` 能配对的才带 `name`；未配对记 `<unknown>`。

### D3.4 summary

```ts
{
  systemPromptSha256, systemPromptLength, systemPromptCount,
  authorizationMarkerIndex,
  toolTableSha256, toolNamesSha256, toolCount, toolTableCount,
  bridgeStarted, bridgeReturned, bridgeReturnedOk, bridgeAttempts,
  bridgeCallLimit, callLimitExceeded,
  organToolsCalled, organToolCallCount,
  deniedResults,
  authorizationEffective,
  authorization
}
```

`authorizationEffective` 的语义是：至少发生一次 `bridge_context` 调用，且每次 bridge 调用当时 `active && restrictionActive && guardActive` 都为 true。它不是“模型遵守了 prompt”的证明；只是“运行时授权状态在调用时确实生效”。

## D4 安全与隐私

- 审计路径由测试调用方指定；构造时 `mkdirSync` + `writeFileSync('')` 只清空该测试文件；
- 每行 JSON 追加；不写生产审计；
- 不记录 prompt 文本、记忆正文、QQ 号、chat id、工具结果正文；
- 参数只记录键名和 SHA256，不记录 `query` 原文；
- `resultLength` 只记录长度，不记录内容；
- 若审计路径不是测试目录，调用方应拒绝启动（M3 本身不猜测）。

## D5 离线 fake-event 测试结果

已运行 `npx tsx m3-test-session-audit.test.ts`，输出：

```json
{"ok": true, "records": 9}
```

覆盖：

1. `system/message` 含 marker，记录 `markerPresent=true`、`authorizationMarkerIndex>=0`；
2. `request/header` 两个工具，记录 `toolCount=2`、`toolTableCount=1`；
3. `bridge_context` 第一次调用 + 成功结果，`bridgeStarted/bridgeReturned/bridgeReturnedOk=true`；
4. `organ_memory_v2_recall` 调用 + `AUTHORIZATION_EXCEEDED` 结果，`organToolsCalled` 非空、`deniedResults=1`；
5. `authorizationEffective=true`；
7. 审计记录数 9；新增一条未配对 `tool/result`，记录 `orphanResults=1`，覆盖乱序/缺失配对。

这次测试只喂 fake 事件，不启动 DSH、不执行真实工具、不读真实记忆。

## D6 已知限制

1. **已 typecheck，但未加载真实 session**：`SessionEventLike` 是本地形状，真实事件可能还有额外字段；`message.toolCallId`、`event.data.error` 的实际类型已按 `dsh-session`/`dsh-llm` 源码核对，但仍需真实事件验证。
2. **`request/header` 的 tools 可能是包装对象**：当前按 `Array.isArray` 处理；如果不是数组，工具表哈希会变成 `[]` 的哈希，M3 会记录但不会误判为“表没问题”。真实 profile 要先确认 `header.tools` 形状。
3. **system/message 可能有多次**：M3 记录每次并保留 latest；summary 只有 latest 哈希，`systemPromptCount` 可见次数。R1 判定应要求“至少一次包含 marker，且最终工具表为 bridge_context”。
4. **`tool/result` 的 error 可能是 `message.isError` 或 `event.data.error`**：当前两者都看；若真实错误码只在 `ToolExecutionResult.error.info.code`，需要补映射。
5. **`authorizationEffective` 不是行为证明**：它只证明调用时授权状态为真；模型是否尝试第二次、是否被拒绝，要看 `bridgeAttempts/callLimitExceeded/organToolsCalled/deniedResults`。
6. **未接真实 harness**：没有独立 R1 harness 源文件；M3 是候选审计器，必须挂到测试 agent 的 `session/event`。
7. **未跑真实 R1 测试**：不能把候选代码当审计已生效。

## D7 审查结论

M3 的字段选择符合 R1 需要的“证据可复核、隐私最小化”：有 prompt/工具表哈希、调用配对、拒绝码、memorySource、授权状态；没有正文。下一步是：

1. 在测试 profile 里对 `SessionEvent` 做一次类型核对；
2. 用 fake events 做离线单测（不调真实工具）；
3. 接入 M1/M2 后跑一次未发布测试，检查 summary 能否回答“模型看到了什么表、调了什么、被什么拒绝、是否跨到 organ”。

