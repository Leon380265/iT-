# 第二轮残留边界与调用链

本文件只记录本轮发现、但**没有扩大补丁范围**的点；不代表生产已部署。

## R1. `memoryHub` 不存在时的 `lifeMemory.recall` 回退没有 `readOnly` 参数

调用链：

```text
readConversationContext (index.js:11252)
  -> memory topic (index.js:11296)
  -> memoryHub 不存在
  -> lifeMemory.recall(calendarMeta(chat.key), query, {maxChars, speakerId, after})
  -> life-memory.js:484 recall()
  -> get() / recallMemory()
  -> memory-engine.js:90 recallMemory()
```

证据：

- `index.js:11296` 的 `memoryHub` 分支带 `readOnly:recallReadOnly`；`lifeMemory` 回退分支没有该字段。
- `life-memory.js:484-490` 的 `recall()` 没有 `save()`、`storage.write()`、`appendFile`。
- `life-memory.js:83-91` 的 `get()` 只在内存中 `cache.set`，不落盘。
- `memory-engine.js:90-113` 的 `recallMemory()` 也没有写操作。

结论：当前回退路径实际上是只读的，但参数缺口是未来风险。若以后 `lifeMemory.recall` 增加落盘逻辑，需要另行补 `readOnly`，不能依赖调用方默认。

## R2. 非法 Agent key + `chat.isOwner=true` 的宿主伪造边界

调用链：

```text
parseAgentKey(chat.key) -> null（agent-isolation.js:7-10）
privateOwner = chat.kind==='private' && chat.isOwner===true && !recallAgent -> true
recallReadOnly = Boolean(recallAgent?.agentId) || !privateOwner -> false
```

证据：

- `agent-isolation.js:7-10` 的正则只接受 `agent:<id>-<runId>`；非法 key 返回 `null`。
- `index.js:11271-11273` 在 `recallAgent=null` 时按 `privateOwner` 判断。
- 第 7 项测试使用真实路由可能的 `chat.isOwner=false`，因此非法 key 保持只读。
- 补充探针 `tests/round2/probe-invalid-agent-owner.mjs` 实测：`parseAgentKey=null`、`privateOwner=true`、`recallReadOnly=false`，输出在 `tests/round2/invalid-agent-owner.stdout.txt`。
- 如果人工构造 `chat.isOwner=true` 且 key 非法，本函数会按号主私聊放行；这是宿主状态被伪造的边界，本轮批准的两行补丁不覆盖，未擅自修改。

## R3. 旧注释未同步

`index.js:11268` 仍写着：

```text
子 Agent 信号仅在隔离开关开启时从宿主会话键解析（绝不取自模型参数）。
```

`index.js:11272` 仍写着：

```text
终审口径：隔离开关开启时才启用只读判定；子 Agent 或非号主私聊一律只读。
```

代码已在第 11269 行去掉开关条件、在第 11273 行保留只读判定。本轮只批准两行，未改注释。

## R4. `memeStudy.recordUsage` 的另一个调用点

`index.js:7916` 另有一处 `memeStudy?.recordUsage(...)`，属于审计/内容记录链路，不在 `readConversationContext` 的读取链内。本轮未扩大检查范围；`readConversationContext` 内的调用点是 `index.js:11245`，已被第 11319 行的 `!recallReadOnly` 门控。

## R5. 范围限制

本轮是离线函数级回归：从真实 `index.js` 提取函数，使用 stubs；不启动 bridge、不连 OneBot、不读写真实 memory-hub。未验证 HTTP/QQ/OneBot 全链路，也未部署。
