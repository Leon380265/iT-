# 第二轮 `recallReadOnly` 残留边界：源码证据与可达性审查

**性质：只读审查材料，不是补丁，不是第三轮修复。**
**日期：2026-12-02（材料目录名按委托使用 20261203）。**
**范围：`D:\iT\dsh-recall-readonly-fix-20261202` 的补丁源码，以及 `D:\iT\dsh-im-bridge` 的只读支持模块。**
**边界：未改源码；未启动 DSH、launcher、bridge、8777；未访问真实 memory-hub 数据或记忆正文；未生成第三轮补丁；未碰生产。**

---

## 0. 结论摘要

| 问题 | 结论 | 证据强度 |
|---|---|---|
| A. `chat.isOwner` 是宿主可信字段吗？ | 正常 QQ 入站路径是宿主派生字段：由 `payload.user_id` 构造，再由 `ensureSession` 按 `chat.chatId + settings.owners` 重算。它不是模型参数，也不是 QQ 消息可直接覆盖的字段；但在进程内它是普通可变属性，`readConversationContext` 本身不重算。 | 高 |
| B. `privateOwner` 依赖什么？ | 只依赖 `chat.kind==='private'`、`chat.isOwner===true`、`parseAgentKey(chat.key)===null`。不依赖 `chat.isPrivate`（源码没有该字段），不依赖 `chat.userId`、`chat.chatId`、`settings.owners` 或 `speakerId`。 | 高 |
| C. 真实宿主能否构造“非号主但 isOwner=true”？ | 正常 QQ 入站不能：私聊 key 的 `userId` 就是发送者，`ensureSession` 又按 `chatId` 重算；群聊 `isOwner` 恒 false。内部合成 chat 的 `isOwner:true` 全部取 `settings.owners` 或固定号主。没有找到把非号主消息塞进号主 chat 的桥内路径。 | 中高（桥内） |
| D. 非法 Agent key 与 `privateOwner=true` 同时出现，是生产可达还是测试构造？ | 现有探针只复现两行布尔表达式，不是端到端。真实 `readConversationContext` 在 L11254–11255 先执行 `valid()`，其中 `!recordsAllowed(chat.key)` 会拒绝 `agent:` key，**在 L11269 解析之前就抛错**。`ensureSession`/`recipientDenial`/`chatKeyValid` 也会拒绝。当前证据只能证明“合成 chat 对象 + 纯表达式”层面成立，不能证明生产可达。龙娘提出的“生产准入阻断项”应降级为“对象伪造边界/未来防御性缺口”，除非能提供宿主绕过 `valid()` 或直接注入 chat 对象的证据。 | 高 |
| E. 是否存在其他入口绕过 `readConversationContext` 的只读判断？ | 有两类：①面板 `memory-hub search` 直接 `memoryHub.recall` 且不传 `readOnly`，会写 `lastRecall`，但只接受 private/group 白名单 key，不接受 agent；②同一函数内的 `outfit` 分支会调用 `localCurrentPersonaState` 并 `saveFeatures()`，不受 `recallReadOnly` 门控（合法 agent+隔离开关除外）。另有 `bridge_memory_submit` 的子 Agent pending 候选写通道，属于有意写入，不是读取路径。 | 高 |

**一句话结论：** 现有补丁把 `rememberContextUsage` 的写闸门修对了；但“非法 agent key + isOwner=true”这一条，在真实函数里先被 `valid()`/`recordsAllowed` 拦掉，不能直接当作生产写权限。真正还需要单独立项的是面板 `memory-hub search` 的 `lastRecall` 写入、`outfit` 共享服装状态的读路径写入，以及 agent chat 在桥内没有合法生产者这一结构问题。

---

## 1. 基线与指纹

| 文件 | 字节 | SHA256 |
|---|---:|---|
| `source/index.js`（沙箱补丁源码） | 978,507 | `FD3059005FC7FDEFDD30240F16B41068E48D4E04E06F63509A347FF55BF000D7` |
| `source/agent-isolation.js`（沙箱补丁源码） | 8,104 | 见 `MANIFEST.csv` |
| `source/life-memory.js`（生产只读副本） | 55,843 | `17242E2F5397E49378A9A8947ACAF6CE06CF0F1A035925AFF82679A200FFDFAA` |
| `source/memory-engine.js`（生产只读副本） | 12,191 | `AF387D8F9E437D705A01EB096732EDBBFD3A21B957B0F2613383B7C24349A493` |
| `source/memory-hub.js`（生产只读副本） | 39,066 | `F194C5D860870958C1429AD038A449F1124DBDC1CF8A7CE7D9BD3ED4CFA06887` |
| `source/contact-policy.js` | 4,416 | 见 `MANIFEST.csv` |
| `source/bridge-features.js` | 34,739 | 见 `MANIFEST.csv` |
| 生产 `D:\iT\dsh-im-bridge\index.js` | 978,578 | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` |

原沙箱文件树未修改。前后逐文件哈希见 `SANDBOX_BEFORE_SHA256.txt` 和 `SANDBOX_AFTER_SHA256.txt`。

---

## 2. Q1：`privateOwner` 的完整赋值与上下文

`source/index.js` L11252–11326 的 `readConversationContext` 关键段：

```js
async function readConversationContext(chat,args={},options={}) {
  const stamp=conversationContextStamp(chat),scope=qqReadScope(chat.key);
  const valid=()=>{options.signal?.throwIfAborted();if(stopped||accountPaused||!recordsAllowed(chat.key)||groupStopped(chat.key)||options.current?.()===false||stamp!==conversationContextStamp(chat))throw Error('资料读取期间会话、账号或人设已改变');};
  valid();
  // ...
  const query=String(args.query||'');
  const recallAgent=parseAgentKey(chat.key);                    // L11269
  const privateOwner=chat.kind==='private'&&chat.isOwner===true&&!recallAgent; // L11271
  const recallReadOnly=Boolean(recallAgent?.agentId)||!privateOwner;          // L11273
```

完整函数见 `source/index.js` L11252–11326；本材料 `evidence/source-snippets.md` 也摘录了入口、`valid()`、`privateOwner`、`memory/learning/expression` 分支和 `rememberContextUsage`。

**关键执行顺序：** `valid()` 在 L11255；`parseAgentKey` 在 L11269；`privateOwner` 在 L11271。`valid()` 包含 `!recordsAllowed(chat.key)`，所以不合法 key 在解析前就被拒绝。

---

## 3. Q2：`chat.isOwner` 的所有赋值、调用和上游来源

### 3.1 权威赋值点

`source/index.js` L5720–5723：

```js
async function ensureSession(chat) {
  const denial=recipientDenial(chat,settings);if(denial||!recordsAllowed(chat.key))throw Error(denial||'会话对象不在白名单');
  chat.isOwner=chat.kind==='private'&&settings.owners.includes(String(chat.chatId));
  const known = state.chats[chat.key];
```

这是唯一的 `chat.isOwner=` 直接赋值。它先执行 `recipientDenial(chat,settings)` 和 `recordsAllowed(chat.key)`，再按 `chat.chatId` 重算。调用方传入的 `isOwner:true` 会被覆盖。

### 3.2 对象字面量构造点（共 11 处，另有 2 处非 chat 的 `isOwner` 用法）

| 行 | 上下文 | `isOwner` 来源 | 是否进入主 `chats` | 是否先 `ensureSession` |
|---:|---|---|---|---|
| 1151 | `outgoingActivityChat` | `kind==='private' && settings.owners.includes(id)` | 否（投递对象） | 不适用 |
| 4940 | `offerDailyQzone` | `true` | 是 | 是 |
| 5127 | 主动对话 `destination` | `settings.owners.includes(target)` | 是 | 是 |
| 5246 | `zzzSleepyPing` | `true` | 是 | 是 |
| 6170 | `localInitiativeContext` | `true`（owner 来自 `settings.owners`） | 否（合成 chat） | 否，直接传给 `readConversationContext` |
| 6457 | 正常 QQ 入站 chat | `!isGroup && settings.owners.includes(String(userId))` | 是 | 是，L6877 |
| 11036 | `panelChatFor` | `true`（`settings.owners[0]`） | 否（`panelChats`） | 否 |
| 11218 | 发布上下文 | `true`（`settings.owners` 且 `recordsAllowed`） | 是 | 是 |
| 11620 | 桌面检测 | `true`（`settings.owners` 且 `recordsAllowed`） | 是 | 是 |
| 11757 | `deliverVoice` | `true`（`settings.owners` 且 `recordsAllowed`） | 否（投递） | 不适用 |
| 12207 | 余额提醒 | `true`（`settings.owners` 且 `privateInitiativeAllowed`） | 是 | 是 |

完整逐行站点：`evidence/isOwner-sites.csv`（共 47 处 `isOwner`，含读取与对象字面量）。构造点清单：`evidence/chat-owner-constructors.csv`。

### 3.3 关键读取/消费点

| 行 | 用途 |
|---:|---|
| 5332 | `chat.isOwner===true && allowSideEffects!==false` 决定后置副作用 |
| 5722 | 权威重算 |
| 5822 | 号主会话 `agentPreset='standard'` |
| 5835 | `state.chats[key].owner` 持久化派生值 |
| 5867 | 号主私聊能力分支 |
| 6120 | 本地路由 `hostTools` |
| 6202 | `sharedPersonaOutfit` 的 `owner` 参数（只影响显式换装） |
| 6323/6327 | 宿主工具注入 |
| 6544 | 号主斜杠命令 |
| 7271 | `[设置:...]` 号主写设置 |
| 7425 | 号主判定 |
| 8480 | 钱包提示参数（不是 chat 赋值） |
| 11271 | **`privateOwner` 判定** |
| 11364 | 子 Agent owner 谓词（不是 chat 赋值） |
| 11550 | 记忆审核仅号主私聊 |

### 3.4 上游来源与“可信”边界

正常 QQ 入站：

- `selfId = String(payload.self_id ?? '')`，`userId = String(payload.user_id ?? '')`；`userId==='' || userId===selfId` 直接 return（L6413–6415）。
- `isGroup = payload.message_type==='group'`；`groupId = String(payload.group_id ?? '')`（L6417–6418）。
- 私聊先检查 `effectiveUsers().includes(userId)`；群聊先检查 `effectiveGroups().includes(groupId)`（L6430–6444）。
- `key = chatKey('group',groupId)` 或 `chatKey('private',userId)`；`chatId` 私聊为 `userId`，群聊为 `groupId`；`isOwner` 私聊按 `settings.owners.includes(userId)`（L6449–6457）。
- 随后 `ensureSession(chat)`（L6877）再按 `chat.chatId` 重算一遍；`recipientDenial` 还要求 `chat.key===kind+':'+chatId` 且 `chatId` 为 5–20 位数字。

`state.chats[key].owner` 只是持久化的派生标记（L5835），用于判断是否需要换会话（L5733）；它不反向覆盖 `chat.isOwner`。

`chats` 容器只由 `attachChat` 写入（L6014）。`attachChat` 的所有调用点（L4940、L5132、L5252、L6886、L11218、L11620、L12207）都在 `ensureSession` 之后；`ensureSession` 的 `recipientDenial` 会拒绝 `agent:`、非数字 `chatId`、key 与 chatId 不一致的对象。`state.chats` 只存 `sessionId/workspace/preset/accountId/rev/owner/...` 元数据（L5829–5840），没有从 `state.chats` 直接恢复 chat 对象的路径。

**判断：** 正常宿主路径中 `chat.isOwner` 是可信派生字段；但它不是密码学意义的不可伪造字段，而是进程内普通属性。任何能直接构造并注入 chat 对象、绕过 `ensureSession` 的宿主代码，都可以把它设为 true。`readConversationContext` 不再核对 `chat.userId`/`chatId`/`settings.owners`，因此它的安全性依赖“chat 对象一定来自 `ensureSession`”这一前置不变量。

---

## 4. Q3：`parseAgentKey` 的完整定义与接受/拒绝格式

`source/agent-isolation.js` L11–15：

```js
export const AGENT_KEY_RE = /^agent:([a-z0-9_-]{1,40})-([a-z0-9]{1,24})$/i;
export function parseAgentKey(key) {
  const m = AGENT_KEY_RE.exec(String(key || ''));
  return m ? {agentId: m[1], runId: m[2], key: String(key)} : null;
}
export function isAgentKey(key) { return !!parseAgentKey(key); }
```

- 接受：`agent:<id>-<runId>`，id 1–40 位 `[A-Za-z0-9_-]`，runId 1–24 位 `[A-Za-z0-9]`，大小写不敏感，整串匹配。
- 拒绝：`agent:sub1-run01!`、`agent:sub1`、`agent:sub1-`、`agent:-run01`、`agent:sub1-run_01`、`private:10001`、`group:20001`、尾随换行/分号等。
- **重要细节：** id 字符类包含 `-`，正则不强制“恰好一个连字符”。`agent:sub1-run01-extra` 会被接受为 `agentId='sub1-run01'`、`runId='extra'`；`agent:sub_1-run-1` 会被接受为 `agentId='sub_1-run'`、`runId='1'`。因此不能把“多个连字符”当作天然非法。

矩阵输出：`probes/probe-parse-agent-key-matrix.stdout.json`；说明：`evidence/parse-agent-key-cases.md`。

---

## 5. Q4：`chat.key` 的生成、传递和调用者

### 5.1 生成

`source/index.js` L5652–5654：

```js
function chatKey(kind, id) {
  return `${kind}:${id}`;
}
```

生产代码中 `chatKey()` 只有 L6449 一处调用，且 `kind` 只可能是 `'group'` 或 `'private'`。其他合成 chat 直接写 `'private:'+owner` 或 `'group:'+id`；`agent:` 没有生产者。

### 5.2 校验

`bridge-features.js` L8：

```js
export const chatKeyValid = key => /^(private|group):\d{5,20}$/.test(String(key));
```

`contact-policy.js` L26–31 的 `recipientDenial`：

- `kind` 必须是 `private` 或 `group`；
- `chatId` 必须是 5–20 位数字；
- `chat.key` 必须等于 `kind+':'+id`；
- 私聊必须在 `allowedPrivateUsers` 白名单。

`chatWorkspace` L877–880 虽然有一段“合法 agent + 隔离开关”返回独立工作区的分支，但它在 `ensureSession` 的 L5724 才被调用；L5721 的 `recipientDenial` 已经先拒绝了 agent key，所以这段分支在 `ensureSession` 路径不可达。只有绕过 `ensureSession` 直接调用 `chatWorkspace` 才可能走到。

### 5.3 传递

`chat.key` 被 `ensureSession`、`chatWorkspace`、`activePersona`、`personaContextIdentity`、`qqReadScope`、`hubMeta`、`learningMeta`、`recordsAllowed`、`groupStopped`、`parseAgentKey` 等消费。`readConversationContext` 的 `scope`、`valid()`、`memoryHub.recall` 的 `recallMeta`、`lifeMemory.recall` 的 `calendarMeta` 都直接取自 `chat.key`。

### 5.4 结论

- 正常 QQ 只有 `private:`/`group:` 两种 key；`agent:` 没有桥内生产者。
- `agent:` key 在 `ensureSession` 入口即被 `recipientDenial` 拒绝；`chatKeyValid` 也不接受。
- `agent:` 只作为 parser、workspace（不可达分支）、`memoryHub.extraScope`、`parseAgentKey` 消费存在。
- 因此“非法 agent key 进入真实 `chats`”目前没有源码证据。

---

## 6. Q5：`readConversationContext` 完整函数与所有调用点

完整定义：`source/index.js` L11252–11326。正文不重复贴 75 行；完整文件见 `source/index.js`，关键段见 `evidence/source-snippets.md` 第 1 节。

### 6.1 调用点（5 处，含定义）

| 行 | 调用者 | chat 来源 | `trace` | `speakerId` |
|---:|---|---|---|---|
| 6185 | `localInitiative` 的 `readContext` | `localInitiativeContext()` 合成 chat，owner 来自 `settings.owners` | 默认 | 未传 |
| 8410 | `prepareCalendarContext`（正常入站） | `handleIncoming` 构造并 `ensureSession` 的真实 chat | 默认 | `payload.user_id` |
| 11252 | 定义 | — | — | — |
| 11335 | `bridge_context` 工具 | `chats.get(String(exec.agent?.id||''))` | `false` | 未传 |
| 11376 | `localQqTools` 的 `bridge_context` | 当前本地 turn 的 chat | `false` | 未传 |

`bridge_context` 工具在 L11331–11335 先取 chat，再通过 `qqReadToolDenial`（L11341 起）检查 `recordsAllowed(chat.key)`、`groupStopped`、会话未失效等；`readConversationContext` 内部又执行一次 `valid()`。

### 6.2 函数内部的只读分支

| topic | 读取对象 | 传 `readOnly`？ | 可能写？ |
|---|---|---|---|
| `outfit` | `localCurrentPersonaState` | 不适用 | **是**：`featureState.localPersonaState[id]=value; saveFeatures()`；仅合法 agent+隔离开关有内部保护 |
| `scene`/`schedule` | `lifeMemory.lifeScene/plannedScene` | 不适用 | 否；`lifeScene`/`plannedScene` 只 `get` |
| `memory` | `memoryHub.recall` 或 `lifeMemory.recall` | memoryHub：`readOnly:recallReadOnly`；lifeMemory：**没有该参数** | memoryHub 受门控；lifeMemory 当前无持久化写 |
| `learning` | `learningMemory.recall` | `readOnly:recallReadOnly` | 受门控 |
| `memes` | `memeKnowledgeHint` + `memeStudy.hint` | `hint` 无写；`recordUsage` 由 L11319 门控 | 受门控 |
| `expression` | `expressionLearning.hintDetailed` | `readOnly:recallReadOnly` | 受门控 |
| `sensation`/`devices` | 仅 `privateOwner` 返回内容 | 不适用 | 否 |
| 其他 | `detailedContextGuide` | 不适用 | 否 |

`rememberContextUsage` 只由 L11319 调用：`if(options.trace===false&&!recallReadOnly)...`。

---

## 7. Q6：`recallReadOnly` 的完整权限判断上下文

`recallReadOnly` 的定义只有 L11273：

```js
const recallReadOnly=Boolean(recallAgent?.agentId)||!privateOwner;
```

展开：

| 条件 | `recallAgent` | `privateOwner` | `recallReadOnly` |
|---|---|---|---|
| 合法 agent key（`agent:id-run`） | 对象 | false（`!recallAgent` 为 false） | true |
| 非法 agent key（parse 返回 null） | null | 若 `kind=private && isOwner=true` 则为 true | false |
| 号主私聊 `private:owner` | null | true | false |
| 非号主私聊 | null | false | true |
| 群聊 | null | false | true |

**关键：** 上面的表是“纯布尔表达式”的结果。真实函数在计算它之前先执行 `valid()`；非法 agent key 过不了 `recordsAllowed`，所以第三行在真实函数中不会到达。

---

## 8. Q7：原始发送者 ID、号主 ID、私聊/群聊字段的来源与验证

| 字段 | 来源 | 验证 |
|---|---|---|
| `self_id` | QQ/OneBot 事件 `payload.self_id` | 与 `user_id` 相同则丢弃（L6413–6415） |
| `user_id`（发送者） | `payload.user_id` | 非空、非 self；私聊必须在 `effectiveUsers()`；群聊成员不因 `user_id` 获得号主 |
| `message_type` | `payload.message_type` | `'group'` 才走群；否则按私聊 |
| `group_id` | `payload.group_id` | 群聊必须在 `effectiveGroups()`；否则丢弃 |
| `chat.chatId` | 私聊=`userId`；群=`groupId` | `recipientDenial` 要求 5–20 位数字且 key 一致 |
| `chat.key` | `chatKey(kind,id)` | `chatKeyValid` + `recordsAllowed` + `recipientDenial` |
| `chat.isOwner` | L6457 按 `userId`；L5722 按 `chatId` 重算 | `ensureSession` 是权威归一化 |
| `settings.owners` | 本地设置 | 不在 QQ 消息里；由 `ensureSession` 与 `chat.chatId` 比对 |
| `speakerId`（记忆检索） | L11294：`options.speakerId || activeMeta.speakerId || chat.userId` | **没有**与 `chat.chatId`/owner 做授权核对；只用于检索和群内说话人过滤 |

`options.speakerId` 在正常入站来自 `payload.user_id`（L8410）；工具路径不传；本地路径不传。`activeMeta.speakerId` 来自 turn 元数据；`chat.userId` 是构造时的发送者。`privateOwner` 完全不使用 `speakerId`，所以“发送者 ID”不是权限判定字段；权限只看 `chat.isOwner`。

群聊的 `isOwner` 恒 false：L6457 的 `!isGroup && ...` 和 L5722 的 `chat.kind==='private'` 双重保证。群成员即使匹配 `settings.owners`，也不会变成 `privateOwner`；这是现有代码的正确边界。

---

## 9. Q8：真实宿主四类会话的 chat 构造

### 9.1 正常号主私聊

```text
QQ 私聊事件
  -> payload.self_id / payload.user_id
  -> userId 非空且 != selfId
  -> effectiveUsers().includes(userId)
  -> key = chatKey('private', userId)
  -> chat = {kind:'private', chatId:userId, userId, isOwner: settings.owners.includes(userId)}
  -> ensureSession(chat)  // recipientDenial + recordsAllowed
  -> chat.isOwner = kind==='private' && settings.owners.includes(chat.chatId)
  -> attachChat(sessionId, chat)
```

结果：`privateOwner=true`、`recallReadOnly=false`，只有真实号主私聊可获得写权限。

### 9.2 非号主私聊

同 9.1，但 `settings.owners` 不包含 `userId`。`ensureSession` 重算后 `isOwner=false`，`privateOwner=false`、`recallReadOnly=true`。`recipientDenial` 只要求该用户在 `allowedPrivateUsers` 白名单；不要求是号主。

### 9.3 群聊

```text
QQ 群事件
  -> payload.message_type='group'
  -> groupId = payload.group_id
  -> effectiveGroups().includes(groupId)
  -> key = chatKey('group', groupId)
  -> chat = {kind:'group', chatId:groupId, userId:发送者, isOwner:false}
  -> ensureSession(chat)
  -> chat.isOwner = false（kind 不是 private）
```

结果：`privateOwner=false`、`recallReadOnly=true`。群内 `speakerId` 只影响检索过滤，不改变权限。

### 9.4 Agent 会话

桥内没有发现 `agent:` chat 的生产者。相关证据：

- `parseAgentKey` 只解析，不创建；
- `chatWorkspace` 有合法 agent + 隔离开关的独立工作区分支（L877–880），但唯一调用在 `ensureSession` 的 L5724，前面 L5721 已被 `recipientDenial` 拒绝；
- `ensureSession` 的 `recipientDenial` 要求 `kind` 为 private/group、`chatId` 为数字、`key===kind+':'+id`；
- `chats` 只由 `attachChat` 写入，所有 `attachChat` 调用点都在 `ensureSession` 之后；
- `state.chats` 只存元数据，不从磁盘恢复 chat 对象；
- `panelChatFor` 是 `panelChats`，不是 agent；`bridge_context` 工具用 `chats.get(exec.agent.id)`，不读 `panelChats`。

**结论：** 在现有 bridge 源码里，Agent 会话没有合法的 chat 构造入口。若 DSH 宿主/其他插件在桥外创建了 `agent:` chat 并直接放进 `chats`，那属于宿主注入，不在本桥源码证据范围内；需要宿主侧代码或运行时对象才能证明。也正因如此，`readConversationContext` 里的 agent 分支目前更像“防御性逻辑”，而不是已接线的生产路径。

### 9.5 结构性补充：合法 agent key 的 memoryHub 读也会被 `allowed` 拦掉

即使假设宿主真的注入了一个合法 `agent:sub1-run01` chat，`memoryHub.recall` 也不一定能读到记忆：

- `memoryHub.permitted` L55：`/^(private|group):\d{5,20}$/.test(m.key) || extraScope(m.key)`。合法 agent 会通过 `extraScope`（`index.js` L11717 接受 `parseAgentKey` 的 agentId）。
- 但同一行还要求 `&& allowed(m)`；`createMemoryHub` 的 `allowed`（`index.js` L11717）要求 `recordsAllowed(m.key) || acceptsLive2dScope(m.key)`。
- `recordsAllowed`（`index.js` L2847–2849）只接受 `private|group + 5–20位数字`；`acceptsLive2dScope`（`live2d-gateway.js` L69）只接受 `live:`/`companion:desktop`。
- 因此合法 agent key 的 `memoryHub.recall` 会在 `permitted` 的 `allowed(m)` 处返回 false，读到空结果；`lifeMemory`、`learningMemory`、`expressionLearning` 的 `allowed` 也都要求 `recordsAllowed`，同样为空。

这意味着：`agent:` 读路径的“只读”在当前接线中是无对象可读的防御状态；真正需要审的是 `submitCandidate` 这条显式 pending 写通道（它直接 `load` 号主 scope，不经过 `permitted`）。这一点比“invalid agent + isOwner”更接近实际结构问题，但仍需宿主是否创建 agent chat 的证据才能谈可达性。


---

## 10. A–E 逐项回答（证据版）

### A. `chat.isOwner` 是宿主可信字段，还是可以被调用者传入/覆盖的普通属性？

**答：** 在正常 QQ 入站路径，它是宿主派生字段；在进程内，它是普通可变属性。

- 上游是 `payload.user_id`，不是模型参数；`ensureSession` 又按 `chat.chatId` 重算。
- 但 `readConversationContext` 只读 `chat.isOwner`，不重新查 `settings.owners`，也不核对 `chat.userId`。
- 因此可信性依赖“chat 对象经过了 `ensureSession`”这一不变量；直接构造/注入 chat 的宿主代码可以伪造。没有发现 QQ 消息或工具参数可以覆盖它。

### B. `privateOwner` 是否完全依赖 `chat.isOwner`、`chat.isPrivate` 或其他可变字段？

**答：** 只依赖三个字段：

```js
chat.kind==='private' && chat.isOwner===true && !parseAgentKey(chat.key)
```

- 不依赖 `chat.isPrivate`：源码中没有 `isPrivate` 字段。
- 不依赖 `chat.userId`、`chat.chatId`、`settings.owners`：这些只在 `ensureSession` 里用过。
- 不依赖 `speakerId`：`speakerId` 只用于记忆检索和群内过滤。

### C. 能否通过真实宿主调用链构造 `chat.isOwner=true` 但实际发送者并非号主？

**答：** 正常 QQ 链路不能。

- 私聊 key 的 `userId` 就是发送者；`chat.chatId` 也是它；`ensureSession` 按同一个 `chatId` 重算。
- 群聊 `isOwner` 恒 false。
- 内部合成 chat 的 `isOwner:true` 全部来自 `settings.owners` 或固定号主；`panelChatFor` 用 `settings.owners[0]` 且只在 `panelChats`。
- 没有找到“把非号主消息 append 到号主 chat”的桥内路径；`activeChat` 只按 `state.chats[key].sessionId` 取当前 key 的会话。

**边界：** 如果宿主直接注入 chat 对象、或把非号主消息的 `speakerId` 塞进号主 chat 的 turn，`readConversationContext` 不会用 `speakerId` 做权限校验。这属于宿主对象伪造/注入，需宿主侧证据；桥内没有这条路径。

### D. 非法 Agent key 为什么会与 `privateOwner=true` 同时出现？测试构造还是实际入口可能发生？

**答：** 目前只证明是“测试/纯表达式构造”，不是实际 `readConversationContext` 可达。

证据链：

1. 现有探针 `tests/probe-invalid-agent-owner.mjs` 只做了：
   ```js
   const recallAgent=parseAgentKey(chat.key);
   const privateOwner=chat.kind==='private'&&chat.isOwner===true&&!recallAgent;
   const recallReadOnly=Boolean(recallAgent?.agentId)||!privateOwner;
   ```
   它没有调用真实的 `readConversationContext`，也没有经过 `valid()`、`ensureSession`、`recipientDenial`、`memoryHub.permitted`。
2. 真实函数 L11254–11255：
   ```js
   const valid=()=>{...!recordsAllowed(chat.key)...};
   valid();
   ```
   `recordsAllowed` 只接受 `private|group + 5–20位数字`；`agent:sub1-run01!` 不匹配，直接抛错，**尚未执行到 L11269 的 `parseAgentKey`**。
3. `ensureSession` L5721 先 `recipientDenial`，agent key 会得到 `发送对象无效` 或 `对话与收件人不一致`。
4. `chatKeyValid` 同样拒绝 agent key。
5. `memoryHub.permitted` 也不接受非法 agent key；`allowed` 还要求 `recordsAllowed`。即使强行调用 `memoryHub.recall`，入口返回空，不写 `lastRecall`。
6. `chats` 只由 `attachChat` 写入，所有调用点都在 `ensureSession` 之后；桥内没有 agent chat 生产者。

**结论：** “非法 agent key + chat.isOwner=true → recallReadOnly=false”这个布尔推导成立；但它不是 `readConversationContext` 的可达状态。把它升级为“生产准入阻断项”缺少宿主注入证据。若未来有宿主直接调用内部函数、或把 chat 对象塞进 `chats`，它才是真实风险；那时应修的是“函数内重新核验 key/owner 来源”，而不是只改 `privateOwner` 一行。

**仍需保留的防御性缺口：** `rememberContextUsage` 的闸门只看 `!recallReadOnly`；如果未来有调用方绕过 `valid()` 并带着 audit 调用，它会 `saveFeatures()`。这不是当前桥内可达路径，但属于 defense-in-depth 缺口。

### E. 是否存在其他入口绕过 `readConversationContext` 的只读判断？

**答：** 有，分三类。

**E1. 面板 `memory-hub search`：**

`source/index.js` L8968–8970：

```js
if(route==='memory-hub'){
  const key=String(body.key||panelOperationKey(''));if(!chatKeyValid(key)||!recordsAllowed(key))throw Error('该对话不在允许范围');const m=hubMeta(key);let result;
  if(body.action==='search')result=await memoryHub.recall(m,String(body.query||''),{maxChars:4500});
```

`memoryHub.recall` 默认 `readOnly=false`；L156 会写 `d.state.lastRecall` 并 `save(d)`。这是“读接口写状态”。作用域只允许 private/group 白名单 key，不接受 agent。面板路由注册在 `featureAction`，L9013–9016 只有 POST + Origin/Host 同源校验，没有看到号主会话令牌/身份层校验；`body.key` 可由调用者指定为任意允许的 private/group。实际暴露面取决于 `webServer` 的绑定与访问控制，本材料未审计服务监听地址。

**E2. `outfit` 分支的共享服装写入：**

`readConversationContext` L11277–11280 对 `outfit` 无条件调用 `localCurrentPersonaState`；后者 L6199–6203 会：

```js
featureState.localPersonaState[id]=value;saveFeatures();
```

它只对“合法 agent key + `settings.agentIsolation.enabled===true`”有内部保护；对群聊、非号主私聊、以及隔离开关关闭的 agent key 不设防。`saveFeatures()` 是持久化写，不是 memory-hub 写，但属于“读路径的副作用”。这条不受 `recallReadOnly` 影响。

**E3. 子 Agent 的 `bridge_memory_submit`：**

`source/index.js` L11520–11536 注册；`memory-hub.js` L277–287 的 `submitCandidate` 会直接 `load(target)` 并 `save(d)`，把 pending 候选写进 `agentOwner()[0]` 的 `private:owner` scope。它是**有意的写入通道**，不是读取路径；要求 `agentIsolation` 开启、合法 agent key、且 `chats` 中存在该 agent chat。桥内没有 agent chat 生产者，所以可达性同样取决于宿主注入。

**E4. 不构成绕过的点：**

- `learningMemory.recall` 和 `expressionLearning.hintDetailed` 都接收 `readOnly` 并在写 `used/applications` 前判断。
- `memeStudy.hint` 只读；`memeStudy.recordUsage` 由 `rememberContextUsage` 门控。
- `memoryEngine.recallMemory` 纯检索。
- `panelChatFor` 的 `isOwner:true` 只在 `panelChats`，`bridge_context` 工具不读它。
- `featureAction` 的 `memory-hub` 路由不读 agent key。

---

## 11. `lifeMemory` 回退路径：完整实现、调用关系、写入点

### 11.1 调用关系

```text
readConversationContext (index.js:11252)
  -> memory topic (index.js:11296)
  -> memoryHub 存在：memoryHub.recall(..., readOnly:recallReadOnly)
  -> memoryHub 不存在：lifeMemory.recall(calendarMeta(chat.key), query, {maxChars, speakerId, after})
       -> get(meta)             // storage.read -> cache.set
       -> recallMemory(...)     // memory-engine.js:90，纯检索
       -> return {text,ids}     // 不 save
```

### 11.2 `lifeMemory.recall` 完整实现

`source/life-memory.js` L484–490：

```js
function recall(meta,query,{maxChars=1000,speakerId='',after=0}={}){
  if(!config().memory.enabled||!permitted(meta))return {text:'',ids:[]};const d=get(meta),lines=[],ids=[];let used=0;
  if(meta.kind==='chat'){const currentAnchors=after?{...d.anchors,items:(d.anchors?.items||[]).filter(i=>Number(i.updatedAt)>after)}:d.anchors;const anchors=recallMemory(currentAnchors,query,{maxChars:Math.max(200,Math.floor(maxChars*.45)),now:now(),speakerId});if(anchors.text){lines.push(anchors.text);used+=anchors.text.length;ids.push(...anchors.ids.map(id=>'anchor:'+id));}}
  const tokens=memoryTokens(query),events=[...d.days,...d.months,...d.years].flatMap(record=>record.events.filter(e=>e.role!=='learning'&&(!after||Number(e.at)>after)&&(!speakerId||!e.speakerId||e.speakerId===speakerId)).map(event=>({record,event,score:tokens.reduce((n,t)=>n+(memoryTokens(event.text+' '+event.quote).includes(t)?1:0),0)}))).sort((a,b)=>b.score-a.score||b.record.start.localeCompare(a.record.start));
  for(const {record,event,score}of events){if(!score)continue;const line='['+({day:'日',month:'月',year:'年'}[record.level])+'记忆 '+record.start+(record.end!==record.start?'～'+record.end:'')+(record.simulated?'·角色模拟':'')+'] '+(event.speakerId?'〔'+(event.speakerName||'QQ尾号'+event.speakerId.slice(-4))+'〕':'')+event.text.slice(0,180)+'（来源摘录：'+event.quote.slice(0,60)+'）';if(used+line.length>maxChars)continue;lines.push(line);used+=line.length;ids.push(record.id+':'+event.id);if(ids.length>=4)break;}
  return {text:lines.join('\n'),ids};
}
```

没有 `save()`、`storage.write()`、`appendFile`、`writeFile`。

### 11.3 `lifeMemory.get` 完整实现

`source/life-memory.js` L83–90：

```js
function get(meta){
  const name=filename(meta);if(cache.has(name))return cache.get(name);
  let doc;try{doc=storage.read(name);}catch(error){if(error?.code!=='ENOENT')throw error;}
  if(doc&&hash(doc.meta)!==hash(meta))throw Error('memory scope mismatch');
  doc=doc||fresh(meta);if(doc.status?.state==='running')doc.status={...doc.status,state:'pending',reason:'上次处理未完成，等待补处理'};
  cache.set(name,doc);return doc;
}
const save=doc=>storage.write(filename(doc.meta),doc);
```

`cache.set` 是**进程内 Map 缓存写入**，不是持久化；`fresh(meta)` 只构造默认对象；`doc.status` 的修改只在内存对象上，`get` 不 `save`。

### 11.4 `memory-engine.recallMemory` 完整实现

完整函数见 `source/memory-engine.js` L90–113（本材料 `evidence/source-snippets.md` 第 9 节）。它只做 `normalizeMemory`、MiniSearch 建索引/检索、排序、拼接；`index` 是函数内局部变量，不落盘；没有 `save`/`storage.write`/`appendFile`。

### 11.5 可能写入的位置（区分内存与持久化）

| 行 | 函数 | 操作 | 持久化？ |
|---:|---|---|---|
| 88 | `get()` | `cache.set(name,doc)` | 否，内存 Map |
| 90 | `save()` | `storage.write(...)` | 是，写文件 |
| 93 | `all()` | `cache.set(name,doc)` | 否，内存 Map |
| 107 | `record()` | `save(doc)` | 是 |
| 113 | `record()` | `save(doc)` | 是 |
| 122 | `recordLearning()` | `save(d)` | 是 |
| 131 | `job()` | `save(doc)` | 是 |
| 132 | `job()` | `save(doc)` | 是 |
| 275 | `presence()` | `save(doc)` | 是 |
| 277 | `restoreCurrent()` | `save(doc)` | 是 |
| 447 | `chooseActivity()` | `save(doc)` | 是 |
| 467 | `chooseActivity()` | `save(doc)` | 是 |
| 480 | `ensurePhotoScene()` | `save(doc)` | 是 |
| 496 | `edit()` | `save(d)` | 是 |
| 498 | `prune()` | `storage.remove(...)` | 是，删除文件 |
| 511 | `restoreArchive()` | `save(doc)` | 是 |
| 512 | `restoreArchive()` | `cache.set(...)` | 否，内存 Map |

完整机器表：`evidence/lifeMemory-write-map.csv`。

**结论：** `lifeMemory.recall` 读取路径没有持久化写入；`get()` 只写内存缓存，`recallMemory()` 纯检索。回退分支确实缺少 `readOnly` 参数，但当前它没有可写的持久化状态，所以是“未来风险”，不是当前写副作用。若以后在 `recall` 或 `get` 里加 `save`，必须补 `readOnly` 或改 fail-closed。

---

## 12. 其他入口与写副作用

### 12.1 面板 `memory-hub search` 写 `lastRecall`

- `memoryHub.recall` 签名默认 `readOnly=false`。
- L156：`if(!readOnly){d.state.lastRecall=...;save(d);}`。
- 面板 L8970 未传 `readOnly`，因此每次 search 都写 `lastRecall`。
- 作用域：`key` 必须 `chatKeyValid` 且 `recordsAllowed`，只接受 private/group；不接受 agent。
- 访问控制：L9013–9016 只有 POST + Origin/Host 同源；没有看到号主 token。是否可被非号主调用取决于 `webServer` 监听面；本材料未审计监听地址，不能断言公网可达。

### 12.2 `outfit` 写共享服装状态

- `readConversationContext` L11277–11280 无条件调用 `localCurrentPersonaState`。
- `localCurrentPersonaState` L6194 只对“合法 agent + 隔离开关开启”走只读回读；否则 L6199–6203 写 `featureState.localPersonaState[id]` 并 `saveFeatures()`。
- 因此群聊、非号主私聊的 `outfit` 读取会持久化写共享服装状态；这不受 `recallReadOnly` 影响。
- 这不是 memory-hub 记忆正文，但属于“读路径写状态”。如果只读语义要求“任何状态都不写”，这是一个独立缺口。

### 12.3 子 Agent pending 候选写

- `bridge_memory_submit` 仅 `agentIsolation=true` 时注册。
- `submitCandidate` 要求合法 agent key，直接把 pending 候选写进第一个号主 scope。
- 这是有意设计，不是 `readConversationContext` 的读取；但它是“子 Agent 可写记忆”的正式通道，必须在准入审查中与“只读”区分。
- 可达性仍取决于 `chats` 是否有合法 agent chat；桥内没有生产者。

### 12.4 不构成绕过的点

- `learningMemory.recall` / `expressionLearning.hintDetailed` 都有 `readOnly` 门控。
- `memeStudy.hint` 只读；`recordUsage` 由 `rememberContextUsage` 门控。
- `memoryEngine.recallMemory` 无写。
- `panelChatFor` 只在 `panelChats`，不进入 `chats`；`bridge_context` 用 `chats.get(exec.agent.id)`，不读 panel。
- `featureAction` 的 memory-hub 路由不接受 agent key。

---

## 13. 两轮 diff 与测试结果

### 13.1 两轮 diff

- `diffs/round2-two-lines.diff`：第二轮两行：
  1. L11269 `recallAgent` 去掉 `settings.agentIsolation?.enabled===true ? ... : null` 的开关条件；
  2. L11319 `rememberContextUsage` 增加 `&&!recallReadOnly`。
- `diffs/cumulative-three-lines.diff`：累计三行（含第一轮的 `readOnly` 透传）。

### 13.2 第二轮测试

`tests/results-round2.json`：12/12 PASS，106 个断言。矩阵：

| # | 场景 | 期望只读 | 结果 |
|---:|---|---|---|
| 1 | agentIsolation=false，合法 agent 会话 | true | PASS |
| 2 | agentIsolation=true，同一 agent 会话 | true | PASS |
| 3 | 真实号主私聊 | false | PASS |
| 4 | 非号主私聊 | true | PASS |
| 5 | 群聊 | true | PASS |
| 6 | agent 会话 + `chat.isOwner=true` | true | PASS |
| 7 | 非法/伪造 agent key | true | PASS |
| 8 | 只读会话不调用 `rememberContextUsage` | true | PASS |
| 9 | 只读会话不调用 learning `recordUsage` | true | PASS |
| 10 | 只读会话不调用 expression `recordUsage` | true | PASS |
| 11 | 号主正常会话仍记录使用痕迹 | false | PASS |
| 12 | 三个读取函数收到一致只读状态 | true | PASS |

### 13.3 现有非法 agent 探针

`tests/probe-invalid-agent-owner.mjs` 输出：

```text
parseAgentKey=null
privateOwner=true
recallReadOnly=false
BOUNDARY_CONFIRMED=true
```

**边界说明：** 该探针只复现两行布尔表达式；它不调用 `readConversationContext`，不经过 `valid()`、`ensureSession`、`memoryHub.permitted`。因此它证明“表达式在合成对象上成立”，不证明“生产函数可达”。

### 13.4 本轮新增只读探针

| 探针 | 结果 | 作用 |
|---|---|---|
| `probes/probe-guard-order.mjs` | PASS | 证明 `valid()` 在 `parseAgentKey` 之前，`valid()` 包含 `!recordsAllowed`；`ensureSession` 先 `recipientDenial` 再 `isOwner`；`lifeMemory.recall` 无持久化写；`memoryHub.recall` 的 `save` 受 `!readOnly` 门控 |
| `probes/probe-parse-agent-key-matrix.mjs` | PASS | 接受/拒绝矩阵；确认 `agent:sub1-run01-extra` 也会被接受 |
| `probes/probe-owner-provenance.mjs` | PASS | `recipientDenial` 拒绝 agent key；只有 `private:owner` 才得到 `isOwner=true` |
| `probes/extract-isOwner-sites.mjs` | PASS | 生成 47 处 `isOwner` 站点 CSV |

这些探针只读源码/纯函数，不启动服务，不读写真实记忆。

---

## 14. 证据边界与未决问题

1. **未拿到宿主侧 agent chat 创建代码。** 本材料只证明 bridge 源码没有 agent chat 生产者；若 DSH 宿主或其他插件在桥外把 `agent:` chat 注入 `chats`，需要宿主源码/运行时对象才能判断可达性。
2. **面板 `memory-hub` 路由的实际暴露面未审计。** 只确认代码层只有 POST + Origin 同源校验；`webServer` 监听地址、认证层、是否只绑定 loopback 未在本材料中验证。
3. **`outfit` 写共享服装状态是读路径副作用，但不是记忆正文写入。** 是否需要单独立项，取决于“只读”是否覆盖所有持久化状态；本材料只如实标注，不扩大补丁。
4. **`bridge_memory_submit` 是有意写通道。** 它不是绕过 `readConversationContext` 的“读取”，但会在合法 agent chat 存在时写号主 scope 的 pending 候选；需要与只读语义分开审查。
5. **没有做端到端 QQ/HTTP 测试。** 所有结论来自源码、纯函数探针和已有离线测试；没有启动 bridge，没有访问真实 memory-hub 数据。

---

## 15. 大白话总结

- 龙娘担心的那条“非法 Agent key + `isOwner=true` 就能拿到记忆写权限”，在纸面公式上确实能算出来；但真实函数第一步就先查“这个 key 是不是私聊/群聊白名单”，`agent:` 这种 key 根本过不去，连后面的 `privateOwner` 都还没算就被拦了。
- 现有那个探针只是把两行公式抄出来跑了一遍，没有调用真实函数，也没有经过白名单、`ensureSession`、`memoryHub` 的入口检查。所以它证明的是“公式会这样算”，不是“生产能这样进”。
- 真正该盯的有三个：第一，面板里的 `memory-hub search` 会顺手写 `lastRecall`，而且只做了同源检查；第二，`outfit` 这个读取分支会写共享服装状态，`recallReadOnly` 管不到它；第三，桥里根本没有合法的 `agent:` chat 生产者，子 Agent 的 pending 写入通道到底怎么进来，还得看宿主代码。
- 原沙箱、生产文件、两轮报告和测试记录都没动；这包只是证据和探针，不是第三轮补丁。
