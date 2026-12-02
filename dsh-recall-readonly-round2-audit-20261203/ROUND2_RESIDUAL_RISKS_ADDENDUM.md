# `ROUND2_RESIDUAL_RISKS.md` 补充与校正

原文件 `reports/ROUND2_RESIDUAL_RISKS.md` 原样保留，未修改。本文件只补充新证据和校正旧行号。

## 校正 1：`parseAgentKey` 行号

原 R2 写 `agent-isolation.js:7-10`；实际定义在 `source/agent-isolation.js` **L11–15**。原文件不改，以本文件为准。

## 校正 2：R2“非法 Agent key + isOwner=true”的可达性

原 R2 的结论是“宿主状态被伪造的边界”。本次证据进一步收紧：

- 现有 `probe-invalid-agent-owner.mjs` 只是纯表达式复现，不调用真实函数。
- `readConversationContext` 在 L11254–11255 先执行 `valid()`，其 `!recordsAllowed(chat.key)` 会拒绝 `agent:sub1-run01!`，在 L11269 之前抛错。
- `ensureSession` 的 `recipientDenial`、`chatKeyValid` 也拒绝 agent key；`chats` 只由 `attachChat` 在 `ensureSession` 之后写入。
- `memoryHub.permitted` 对非法 agent 返回 false；合法 agent 也会被 `allowed` 的 `recordsAllowed/acceptsLive2dScope` 拦掉。

**结论：** R2 应降级为“对象伪造/未来防御性缺口”，不是已证明的生产可达写权限。若宿主能绕过 `valid()` 直接注入 chat 对象，才成立；这需要宿主侧代码/运行时证据。

## 新增 R6：面板 `memory-hub search` 直接写 `lastRecall`

`index.js` L8968–8970 的 `featureAction('memory-hub')`：

```js
if(body.action==='search')result=await memoryHub.recall(m,String(body.query||''),{maxChars:4500});
```

`memory-hub.js` L128 默认 `readOnly=false`；L156 在 `!readOnly` 时写 `lastRecall` 并 `save(d)`。面板路由 L9013–9016 仅校验 POST + Origin/Host 同源，没有号主 token。只接受 private/group 白名单 key，不接受 agent。实际暴露面取决于 `webServer` 监听地址，本包未审计。

## 新增 R7：`outfit` 读路径写共享服装状态

`readConversationContext` L11277–11280 无条件调用 `localCurrentPersonaState`；后者 L6199–6203：

```js
featureState.localPersonaState[id]=value;saveFeatures();
```

只对“合法 agent + `settings.agentIsolation.enabled===true`”内部回读不写；群聊/非号主私聊/开关关闭的 agent 都会写。`recallReadOnly` 不管这条。它不是 memory-hub 记忆正文，但属于读路径持久化副作用。

## 新增 R8：Agent chat 在桥内没有合法生产者

- `agent:` 只被 `parseAgentKey`、`chatWorkspace`（不可达分支）、`memoryHub.extraScope` 消费。
- `ensureSession` 的 `recipientDenial` 要求 private/group + 数字 chatId + key 一致，agent key 直接拒绝。
- `chats` 只由 `attachChat` 在 `ensureSession` 后写入；`state.chats` 只存元数据。
- `panelChatFor` 是 `panelChats`，不是 agent。
- 因此 agent chat 只能来自宿主注入/桥外插件；本桥源码不能证明其存在。

## 新增 R9：`bridge_memory_submit` 是有意写通道

`index.js` L11520–11536 注册；`memory-hub.js` L277–287 的 `submitCandidate` 直接 `load(target)` + `save(d)`，把 pending 候选写进第一个号主 scope。它不是 `readConversationContext` 的读取，但属于“子 Agent 可写记忆”的正式通道；可达性同样取决于合法 agent chat 是否存在。

## 未变

- `lifeMemory.recall` 仍然没有 `readOnly` 参数，但当前无持久化写；`get` 只写内存 cache；`memory-engine.recallMemory` 纯检索。
- 12/12 第二轮测试仍 PASS；它们不覆盖“面板 search”和“outfit 写”，也不覆盖真实宿主 agent chat 注入。
