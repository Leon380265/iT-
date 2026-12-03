# OUTFIT_FLOW：共享服装状态的读取、推断与持久化

**固定 commit：** `3b81457377f9c8e61c0829c21dc3894cc0660b13`  
**源码：** `source/index.js`（978,507 B，SHA256 `FD3059005FC7FDEFDD30240F16B41068E48D4E04E06F63509A347FF55BF000D7`）；`source/local-persona-state.js`（5,223 B，SHA256 `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67`）。

## 1. 调用图

```text
[本地回合]
  L6289 prepareCalendarContext
    -> L8410 readConversationContext
      -> L11277 topic==='outfit'
      -> L11279 localCurrentPersonaState(chat, trustedWords)
  L6291 wantsOutfit
    -> L6292 localCurrentPersonaState(chat, text)
  L6295 localImagePlan
    -> L6296 ownPortrait && !personaState
      -> localCurrentPersonaState(chat, text)
    -> L6297 写入 imagePlan.lifeContext.outfit

[图片生成/自拍准备]
  L3498 ownPortrait
    -> L3500 !override.outfit
    -> L3501 localCurrentPersonaState(chat, humanRequest)
    -> L3502 写入 lifeContext.outfit

[bridge_context]
  L11335 execute
    -> L11252 readConversationContext
      -> L11279 localCurrentPersonaState
```

所有路径最终进入：

```text
localCurrentPersonaState
  -> sharedPersonaOutfit(...)
  -> featureState.localPersonaState[id] = value
  -> saveFeatures()
  -> writeAtomic(featureFile, entire featureState)
```

## 2. 关键函数

### 2.1 `localCurrentPersonaState` L6191-L6204

```js
function localCurrentPersonaState(chat,request=''){
  const p=activePersona(chat.key),id=personaStateId(settings.activeAccountId,p),day=calendarNow(Date.now(),'Asia/Shanghai').day;
  if(settings.agentIsolation?.enabled===true&&parseAgentKey(chat.key)){
    const stored=featureState.localPersonaState?.[id];
    if(stored&&stored.day===day)return {outfit:stored.outfit||'',headwear:stored.headwear||'',day:stored.day};
    return {outfit:'',headwear:'',day};
  }
  featureState.localPersonaState||={};
  let scene={};try{scene=lifeMemory?.lifeScene(calendarRole(p.id).meta)||{};}catch{}
  const recent=messages.filter(r=>(r.accountId||'')===(settings.activeAccountId||'')&&r.personaId===p.id&&calendarNow(r.time,'Asia/Shanghai').day===day).map(...);
  const value=sharedPersonaOutfit({stored:featureState.localPersonaState[id],day,scene,history:recent,request,owner:chat.isOwner===true,baseline:p.prompt||''});
  featureState.localPersonaState[id]=value;saveFeatures();return value;
}
```

- agentIsolation 只读分支：L6194-L6197。
- 其他场景：L6199-L6203，无条件写。
- `request` 只有在 `owner===true` 时才可能触发 explicit。
- `recent` 的过滤条件见 L6201：account/persona/day，**没有 chat**。

### 2.2 `sharedPersonaOutfit` L24-L40

纯函数，不写盘。覆盖顺序：

1. stored 同日有 outfit → 先复制；
2. `sceneKey` 变化 / 旧 source 是 schedule 且 outfit 不同 → schedule 覆盖；
3. owner request 命中换装词 → `owner-request` 覆盖；
4. 无 next → history 中找 `recent-confirmed-reply`；
5. 否则 reliable scene → schedule；baseline 颜色 → persona；否则 unknown；
6. 有 sceneKey 就写回。

`personaStateId` L23 由 account/persona.id/persona.prompt/persona.preset 哈希，跨 account/persona 隔离；同一 account/persona 下跨 chat 共享。

### 2.3 `saveFeatures` / `writeAtomic`

- `featureFile = cfg.dataDir/features.json`（L7644）。
- `writeAtomic` L7736：同目录 `.tmp` + `rename`，无 fsync、无跨进程锁。
- `saveFeatures` L7737-L7747：先裁剪 outbox/inbox/audits/mediaTasks，再写整个 `featureState`。
- 失败时捕获并 `log`，返回 false；`localCurrentPersonaState` 不检查。

## 3. 场景矩阵

| 场景 | 触发路径 | 当前写盘 | 是否可能覆盖 | 说明 |
|---|---|---|---|---|
| 号主私聊普通“今天穿什么” | L6292 或 L11279 | 是 | 通常写回旧值；明确换装时覆盖 | `wantsOutfit` 为真；`trustedWords` 可能带当前消息 |
| 号主私聊自拍/图片 | L3501、L6296 | 是 | 可能按场景/日程覆盖 | 图片需要 outfit；读取即写 |
| 非号主私聊 | L11279 或 L6292/L6296 | 是 | 可从历史/日程/人设推断 | `owner=false`，不能 explicit |
| 群聊 | L11279 或 L6292/L6296 | 是 | 可从私聊历史推断 | `recent` 含私聊；L34 优先 private |
| 本地主动聊天 | L6185 → L11279 | 是 | 可能推断 | `readContext` 未传 `trustedWords`，通常不 explicit |
| 合法 agent + agentIsolation=true | L6194 | 否 | 只回读 stored/empty | 写点自我保护 |
| 合法 agent + agentIsolation=false | L6199-L6203 | 是 | 是 | 隔离关闭时无保护 |
| 非法 agent key | 通常先被 recordsAllowed 拦住 | 不适用 | 不适用 | 函数本身只查 isolation + parseAgentKey |

## 4. 用户可见影响

- `personaStateHint` 进入 system instruction（L6302）。
- `alignOutfitReply` 对齐回复服装颜色（L6350）。
- `imagePlan.lifeContext.outfit` 影响自拍/人像生成（L6297、L3501-L3502）。
- `headwear` 被读出但 `sharedPersonaOutfit` 不计算/不更新；旧值保留展示。
- 人格 prompt 不被修改；只改 `featureState.localPersonaState` 和 `features.json`。

## 5. 补丁准备回答 A-G

### A. 能否新增纯读取函数，不调用 saveFeatures

可以。`sharedPersonaOutfit` 本身不写；新增 `readLocalPersonaState(chat, request, {persist:false})` 或给 `localCurrentPersonaState` 加 `readOnly`，在 L6203 前返回即可。读取仍能拿到 `outfit/headwear/day/source`。

### B. 能否把主动换装更新和上下文读取分开

可以。建议拆成：

- `readSharedPersonaOutfit(chat, request)`：只计算，供 `readConversationContext`、`bridge_context`、图片准备、普通回复使用。
- `updateSharedPersonaOutfit(chat, request, {persist:true})`：只在号主明确换装或真实本地回合需要更新时调用。

不要把“是否 owner”当成“是否写”；写权限应由调用方显式 `persist` 控制。

### C. 哪些现有调用必须继续允许持久化更新

- 号主明确换装：`owner===true` 且 request 命中“换上/换成/穿上/改穿/穿”，保留 `owner-request` 并持久化。
- 真实本地回合的显式更新：如果产品要求“这条回合确认的新服装要固定”，由回合层调用 update。
- 日程服装更新：若新产品要求新 schedule slot 写入共享状态，由日程更新路径调用 update；上下文读取只计算。
- 以下不需要持久化：`bridge_context`、群聊、非号主私聊、图片准备纯读取、普通“今天穿什么”。

### D. 如何避免值未变化时重复写整个 features.json

- `sharedPersonaOutfit` 返回 `{value, changed}`，或在调用方比较 canonical JSON。
- 仅 `changed===true` 时赋值并 `saveFeatures()`。
- `saveFeatures` 返回 false 时，调用方至少记录错误；不要静默。
- 若后续要做细粒度，可单独存 `persona-state.json`；但最小补丁不必引入新文件，先做 `changed` 判断即可。

### E. 如何确保非号主、群聊、bridge_context 读取不会改变 persona 级共享服装状态

- `readConversationContext` 的 outfit 分支默认 `readOnly:true`。
- `bridge_context` 不传 `trustedWords`，默认只读；即使传了，也不应允许写。
- `localCurrentPersonaState` 的 `owner` 只决定 explicit，不决定写；写由 `persist` 控制。
- agentIsolation 的 L6194 保护保留；不要用上层拦截替代写点自我保护。

### F. 如何处理群聊与私聊历史之间的服装推断

当前问题在 `recent` L6201：只过滤 account/persona/day，群聊和私聊消息都进入 `history`；`sharedPersonaOutfit` L34 又优先 private 会话。结果是群聊读取可能采用私聊回复。

建议：

- 给 `recent` 增加范围参数：群聊只取 `r.chat===chat.key`；私聊只取当前私聊，或明确允许的共享范围。
- 或在 `sharedPersonaOutfit` 增加 `historyScope` / `allowPrivateHistory`，群聊传 false。
- 共享“人设服装”应共享计算结果或日程服装，不共享私聊原文。
- 对 `recent-confirmed-reply` 加来源 scope，群聊只接受同群来源。

### G. 修改后能否保持号主明确换装、本地自拍、日程服装更新

可以：

- 号主明确换装：保留 L31-L32 的解析和显式 update。
- 本地自拍：读取函数返回当前/日程/人设服装；`imagePlan.lifeContext.outfit` 仍能拿到值，不需要写盘。
- 日程服装：`sceneKey` / `scene.outfit` 逻辑保留；读取即时计算，日程更新路径显式持久化。
- 回复对齐：如果不再持久化，`alignOutfitReply` 应接收本次计算的 `personaState`，而不是从 `featureState` 读旧值；这是调用方配合点，不是服装模型重构。

## 6. 证据缺口

- 未运行真实回合，未观察 `features.json` 的实际写入。
- 未读取真实消息历史，`recent` 的实际分布未知。
- 未验证 `chat.isOwner` 在所有本地/群聊路径的赋值；本次按函数入参分析。
- `headwear` 没有更新逻辑，是源码事实。
- 运行时文件不在固定 commit；本流程以固定源码 `index.js` / `local-persona-state.js` 为准。

## 7. 结论

- 读取 outfit 会写共享状态，成立；L6203 无条件 `saveFeatures()`。
- 值不变也写整个 `features.json`；写失败静默。
- 历史过滤不含 chat，群聊/私聊互相影响。
- 最小修法是纯读取与显式更新拆开，读取默认不持久化；不需要重构服装模型。
- 本轮只提取源码，不生成补丁。

