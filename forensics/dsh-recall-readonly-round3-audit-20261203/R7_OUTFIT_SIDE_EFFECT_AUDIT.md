# R7 outfit 读取的持久化副作用

**基线：** 固定 commit `3b81457377f9c8e61c0829c21dc3894cc0660b13`。  
**固定源码：** `source/index.js` SHA256 `FD3059005FC7FDEFDD30240F16B41068E48D4E04E06F63509A347FF55BF000D7`；`source/local-persona-state.js` SHA256 `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67`；`source/memory-continuity.js` SHA256 `B1A70A3DD255A70E9D971ABC9CA4479D338ECBE60E62918383C1355E19ED550A`。

## 结论摘要

| 问题 | 结论 |
|---|---|
| 读取 outfit 为什么会写共享状态 | `readConversationContext` 的 outfit 分支无条件调用 `localCurrentPersonaState`；后者在非 agent-isolation 分支执行 `featureState.localPersonaState[id]=value; saveFeatures()`，没有 `readOnly` 参数 |
| 是否会覆盖旧值 | 同一天已有 outfit 时，`sharedPersonaOutfit` 先保留 stored；但新的 `sceneKey`、号主明确换装、或“无 stored 时从历史/日程/人设推断”都可能替换。多数普通读取只写回相同值 |
| 旧值与新值相同是否仍 `saveFeatures` | **是**。L6203 无条件赋值并 `saveFeatures()`，没有 `if(changed)` 早退 |
| 哪些场景触发 | 号主私聊、非号主私聊、群聊、本地主动聊天、合法 agent（隔离关闭时）都可能写；agentIsolation 开启且 `parseAgentKey` 成功时只读回读 |
| 是否依赖群聊/其他会话 | 是。L6201 的 `recent` 只按 account/persona/day 过滤，不按 chat；`sharedPersonaOutfit` 的 history 会在所有当天消息中找最近一次“被问到服装”的已发送回复，并优先 private 会话 |
| 是否把单会话 request 写进全局 | 号主会话的 `request` 可经 L31-L32 产生 `owner-request` 并写全局 persona 状态；非号主 request 不触发 explicit，但历史推断仍可能写 |
| 是否存在 chat/persona/account 污染 | 不跨 account/persona：`personaStateId` 含 account、persona id、prompt、preset。跨 chat 共享是设计行为；群聊/私聊历史会互相影响 |
| `saveFeatures` 写什么/是否原子 | 写整个 `featureState` 到 `cfg.dataDir/features.json`；`writeAtomic` 写 `.tmp` 后 `rename`，同进程同步；无 fsync、无跨进程锁 |
| 是否影响用户看到的服装/头饰/人格 | 影响 system hint、回复服装对齐、图片生成 outfit；`headwear` 被读出但 `sharedPersonaOutfit` 不计算/不更新。人格 prompt 本身不被修改 |

## 1. 调用点

`localCurrentPersonaState` 定义在 `index.js` L6191-L6204。直接调用点：

| 行 | 场景 | 读/写性质 |
|---|---|---|
| L3501 | 图片生成/自拍准备，`ownPortrait && !override.outfit` | 读取服装用于 `lifeContext.outfit`；仍会进入写路径 |
| L6292 | 本地回合，`wantsOutfit` 为真 | 回答“今天穿什么”的上下文读取；仍会写 |
| L6296 | 本地回合，`imagePlan.ownPortrait` 且尚未取状态 | 自拍参考读取；仍会写 |
| L11279 | `readConversationContext` 的 `topic==='outfit'` | 明确的上下文读取；仍会写 |

`readConversationContext` 定义在 L11252；outfit 分支 L11277-L11280。`bridge_context` 工具在 L11331 注册，execute 在 L11335 调用 `readConversationContext`，没有传 `trustedWords`。`prepareCalendarContext` L8410 调用时传 `trustedWords:query`，这里的 query 是当前入站消息文本。

## 2. `localCurrentPersonaState` 的实际写点

```js
function localCurrentPersonaState(chat,request=''){
  const p=activePersona(chat.key),id=personaStateId(settings.activeAccountId,p),day=...;
  if(settings.agentIsolation?.enabled===true&&parseAgentKey(chat.key)){
    const stored=featureState.localPersonaState?.[id];
    if(stored&&stored.day===day)return {outfit:stored.outfit||'',headwear:stored.headwear||'',day:stored.day};
    return {outfit:'',headwear:'',day};
  }
  featureState.localPersonaState||={};
  ...
  const value=sharedPersonaOutfit({stored:featureState.localPersonaState[id],...});
  featureState.localPersonaState[id]=value;saveFeatures();return value;
}
```

- 只有 `settings.agentIsolation?.enabled===true && parseAgentKey(chat.key)` 这一条分支不写；其余全部走 L6203。
- 没有 `readOnly` 参数；`recallReadOnly` 在 `readConversationContext` 只用于 memory/learning/expression，不用于 outfit。
- `saveFeatures()` 不是“保存 outfit 一个字段”，而是保存整个 featureState。

## 3. `sharedPersonaOutfit` 的覆盖条件

`local-persona-state.js` L24-L40：

1. `next = stored?.day===day && stored.outfit ? {...stored} : null`：当天已有值先保留。
2. `sceneKey` 由 `scene.date/phase/start/requestId/outfit` 哈希；若旧值的 `sceneKey` 与新场景不同，或旧值无 `sceneKey` 且 `source==='schedule'` 且 outfit 不同，则替换为 `{day,outfit,source:'schedule'}`。
3. L31：仅 `owner===true` 且 request 含“换上/换成/穿上/改穿/穿”且不是否定/假设时，提取颜色+衣物，设 `source:'owner-request'`；这会覆盖旧值。
4. 若 `next` 仍为空：在 `history` 中找最近一条 `dir==='out'`、已发送/无 delivery、`asksOutfit(request)`、且能从回复中提取服装颜色的记录，生成 `recent-confirmed-reply`；排序优先 `private:` 会话，再按时间倒序（L34）。
5. 否则若有可靠 `scene.outfit`，设 `schedule`；否则若人设 baseline 有颜色，设 `persona`；否则返回 `{day,outfit:'',source:'unknown'}`。

因此“读取”并不保证纯读：

- 当天已有服装、无新场景、非号主换装：值通常不变，但仍写盘；
- 新日程 slot / 新 requestId / 新 outfit：可覆盖；
- 号主明确换装：必然覆盖；
- 没有 stored 且历史中有服装回复：会从其他会话推断并写全局。

## 4. 场景矩阵

| 场景 | 进入 `localCurrentPersonaState` | 是否可写 | 说明 |
|---|---|---|---|
| 号主私聊，普通 outfit 提问 | 是（`wantsOutfit` / `bridge_context`） | 是 | 若非否定/假设且含换装词，可 explicit 覆盖；否则通常写回旧值 |
| 号主私聊，自拍/图片 | 是（L3501/L6296） | 是 | 读取服装用于图片；仍写 |
| 非号主私聊 | 是 | 是 | `owner=false`，不能 explicit；可从历史/日程/人设推断并写 |
| 群聊 | 是 | 是 | 同上；`history` 包含私聊和群聊当天消息 |
| 本地主动聊天 | 经 `readContext` 进入 `readConversationContext` | 是 | `chat.isOwner=true`，但 readContext 未传 `trustedWords`，通常不触发 explicit；仍写 |
| 合法 agent，agentIsolation=true | 是 | **否** | L6194 分支返回 stored/empty，不 save |
| 合法 agent，agentIsolation=false | 是 | **是** | 不满足 L6194 条件，直接进入 L6199-L6203 |
| 非法 agent key | 通常先被 `recordsAllowed`/chat 校验拦住 | 不适用 | `localCurrentPersonaState` 本身只检查 agentIsolation + parseAgentKey；可达性取决于 chat 是否进入 |

## 5. 跨会话依赖

L6201：

```js
const recent=messages.filter(r=>
  (r.accountId||'')===(settings.activeAccountId||'') &&
  r.personaId===p.id &&
  calendarNow(r.time,'Asia/Shanghai').day===day
).map(...)
```

过滤条件没有 `r.chat===chat.key`。因此：

- 读取 outfit 时会看同账号、同人设、当天的所有消息；
- `sharedPersonaOutfit` L34 对 `history` 排序时优先 `private:`，再按时间倒序；
- 在群聊里读取，可能采用私聊里已经回复过的“今天穿某色衣服”；
- 在私聊里读取，也可能采用群里已发送的服装回复。

这是设计上的“共享人设服装”，不是单会话隔离；但它意味着**读取一个会话会受另一个会话的历史影响**，并且会把推断值写到 persona 级共享状态。

## 6. `saveFeatures` 的对象、路径与原子性

`index.js` L7644：`const featureFile = join(cfg.dataDir, 'features.json')`。  
L7736：

```js
function writeAtomic(file,value){
  mkdirSync(dirname(file),{recursive:true});
  const temp=file+'.tmp';
  writeFileSync(temp,JSON.stringify(value,null,2));
  renameSync(temp,file);
}
```

L7737-L7746：`saveFeatures()` 先裁剪 outbox/inbox/audits/mediaTasks 等，然后：

```js
writeAtomic(featureFile, {...featureState, outbox:..., inbox:..., audits:...})
```

- 写入对象：整个 `featureState`，包含 `localPersonaState`、outbox、audits、soul、revisions 等；不是单独 outfit 文件。
- 路径：`cfg.dataDir/features.json`。
- 原子性：同目录 `.tmp` + `rename`，进程内同步；没有 `fsync`，没有文件锁。其他进程/杀毒/同步盘可能在 rename 前后观察到不同状态。
- 失败处理：`saveFeatures` 捕获错误并 `log`，返回 false；`localCurrentPersonaState` 不检查返回值，因此写失败对调用方是静默的。

## 7. 用户可见影响

`personaState` 会进入：

- L6302：`personaStateHint(personaState)` 作为 system instruction，影响模型后续说“今天穿什么”；
- L6350：`alignOutfitReply(..., personaState)` 把回复里的颜色对齐到共享服装；
- L6297：`imagePlan.lifeContext.outfit` 用于自拍/人像生成；
- L3501-L3502：图片准备阶段把 `wardrobe.outfit` 写入 `lifeContext`。

`headwear` 虽然在 L6195-L6197 和 L11280 被读出，但 `sharedPersonaOutfit` 没有计算/更新 headwear；当前共享状态里若有旧 headwear 会被保留并展示，不会被这次读取主动改写。

人格 prompt 本身不被 `localCurrentPersonaState` 修改；它只改 `featureState.localPersonaState` 和 `features.json`。

## 8. 判定

- **读路径副作用成立**：`bridge_context` 的 outfit 读取、普通“今天穿什么”的回合、自拍准备都会触发 `saveFeatures()`。
- **不是每次都会改变服装**：当天已有值且无新日程/明确换装时，通常写回相同值；但写盘仍然发生。
- **可能覆盖旧值**：新日程 slot、`requestId`、`outfit` 变化，或号主明确换装；无 stored 时会从历史/日程/人设推断。
- **跨会话影响成立**：历史过滤不含 chat，群聊/私聊会互相影响；这是共享人格设计，不是 memory-hub 的跨 key 写。
- **风险等级：中**。不是记忆正文写入，也不会跨 account/persona；但“读取即写盘”会放大写失败、并发覆盖、状态漂移和隐私推断问题。

## 最小修正建议（不在本轮实施）

1. 给 `localCurrentPersonaState(chat,request,{readOnly=false,persist=false})` 增加显式模式；`readConversationContext`、`bridge_context`、非号主/群聊默认 `readOnly:true`。
2. 只有号主明确换装或本地真实回合需要更新时，才允许 `persist:true`；`sharedPersonaOutfit` 返回 `{value,changed}`，`changed===false` 时不调用 `saveFeatures`。
3. `readConversationContext` 的 outfit 分支不要复用“会写”的函数；拆成 `readSharedPersonaOutfit()` 与 `updateSharedPersonaOutfit()` 两个入口。
4. 历史推断只在当前 chat 或明确允许的共享范围内使用；至少不要把其他会话的私聊内容当作当前群聊的服装证据。
5. `saveFeatures` 的调用方检查返回值；至少把 `localPersonaState` 写失败记录为可观察错误，不要静默。

**本轮只读，不生成 R7 补丁。**
