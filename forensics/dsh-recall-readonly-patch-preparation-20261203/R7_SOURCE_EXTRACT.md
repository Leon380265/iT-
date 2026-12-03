# R7 源码提取：outfit 读取的持久化副作用

**固定 commit：** `3b81457377f9c8e61c0829c21dc3894cc0660b13`  
**固定源码：** `dsh-recall-readonly-round2-audit-20261203/source/index.js`（978,507 B，SHA256 `FD3059005FC7FDEFDD30240F16B41068E48D4E04E06F63509A347FF55BF000D7`）；`deepseek-sandbox-review-20261202/source-code/src/local-persona-state.js`（5,223 B，SHA256 `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67`，53 行）；`.../memory-continuity.js`（7,437 B，SHA256 `B1A70A3DD255A70E9D971ABC9CA4479D338ECBE60E62918383C1355E19ED550A`，84 行）。  
**版本边界：** 同一 commit 另有 `deepseek-sandbox-review-20261202/source-code/src/index.js`（978,576 B，SHA256 `511A9ABF02EB9682F7DA00C7690FB93DDAAD7D2C55EA88433183516A6D53AF33`），本包未使用。

## 1. 完整源码范围

| 文件 | 提取范围 | 相关函数 |
|---|---|---|
| `source/index.js` | 全文 L1-L12294 | `activePersona`、`localCurrentPersonaState`、`readConversationContext`、`prepareCalendarContext`、`saveFeatures`、`writeAtomic` |
| `source/local-persona-state.js` | 全文 L1-L53 | `personaStateId`、`sharedPersonaOutfit` |
| `source/memory-continuity.js` | 全文 L1-L84 | `disclosureProjection`（R6 跨会话读取口径） |

## 2. 函数行号地图

| 函数/对象 | 文件 | 行号 | 说明 |
|---|---|---|---|
| `activePersona` | `index.js` | L2944-L2949 | 取当前人设并叠加 growth hint |
| `localCurrentPersonaState` | `index.js` | L6191-L6204 | 读/算/写共享服装状态 |
| agentIsolation 只读保护 | `index.js` | L6194-L6197 | `agentIsolation===true && parseAgentKey(chat.key)` 才只读 |
| `recent` 构造 | `index.js` | L6201 | 只按 account/persona/day 过滤，不按 chat |
| `sharedPersonaOutfit` 调用 | `index.js` | L6202 | 传入 stored、day、scene、history、request、owner、baseline |
| 写点 | `index.js` | L6203 | `featureState.localPersonaState[id]=value; saveFeatures()` |
| 图片准备调用 | `index.js` | L3500-L3502 | `ownPortrait && !override.outfit` 时读服装 |
| 本地回合 `wantsOutfit` | `index.js` | L6291-L6292 | 主题包含 outfit 时调用 |
| 本地回合自拍准备 | `index.js` | L6296-L6297 | `imagePlan.ownPortrait` 时调用并写 imagePlan |
| `readConversationContext` | `index.js` | L11252-L11326 | 完整上下文读取 |
| outfit 分支 | `index.js` | L11277-L11280 | 无条件调用 `localCurrentPersonaState` |
| `prepareCalendarContext` | `index.js` | L8404-L8423 | 按需准备上下文，L8410 调 `readConversationContext` |
| `prepareCalendarContext` 调用 | `index.js` | L6289 | 本地回合准备上下文 |
| `featureFile` | `index.js` | L7644 | `cfg.dataDir/features.json` |
| `writeAtomic` | `index.js` | L7736 | `.tmp` + rename |
| `saveFeatures` | `index.js` | L7737-L7747 | 剪裁并写整个 featureState |
| `personaStateId` | `local-persona-state.js` | L23 | account/persona/prompt/preset 哈希 |
| `sharedPersonaOutfit` | `local-persona-state.js` | L24-L40 | 纯计算函数，不写盘 |

## 3. 当前调用链

```text
本地回合 / bridge_context / 图片准备
  -> readConversationContext(topic='outfit')
  -> localCurrentPersonaState(chat, request)
  -> sharedPersonaOutfit({stored,day,scene,history,request,owner,baseline})
  -> featureState.localPersonaState[id] = value
  -> saveFeatures()
  -> writeAtomic(cfg.dataDir/features.json, 整个 featureState)
```

直接调用点：

| 行 | 场景 | 是否写 |
|---|---|---|
| L3501 | 图片生成 / 自拍准备，`ownPortrait && !override.outfit` | 是 |
| L6292 | 本地回合 `wantsOutfit` 为真 | 是 |
| L6296 | 本地回合 `imagePlan.ownPortrait` 且尚未取状态 | 是 |
| L11279 | `readConversationContext` 的 `topic==='outfit'` | 是 |

`readConversationContext` 的其他调用点：

- L6185：本地主动聊天的 `readContext`；
- L8410：`prepareCalendarContext`；
- L11335：`bridge_context` 工具 execute；
- L11376：另一条本地读取路径（带 `backend:'local'`）。

## 4. 写点细节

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

关键点：

- 只有 L6194 的 agentIsolation + 合法 agent key 分支不写。
- 没有 `readOnly` 参数，也没有 `changed` 判断。
- `request` 只影响号主 explicit 换装；非号主传什么都不会走 explicit。
- `owner:chat.isOwner===true` 是唯一的号主判断；群聊 `isOwner` 通常为 false。
- `recent` 不按 chat 过滤；同一 account/persona/day 的群聊和私聊消息都进入 history。
- `sharedPersonaOutfit` 在 L34 排序时优先 `private:` 会话，再按时间倒序；因此群聊读取可能采用私聊里已发送的服装回复。

## 5. `sharedPersonaOutfit` 的覆盖条件

1. **保留旧值**：`stored.day===day && stored.outfit` 时先复制 stored（L25）。
2. **日程覆盖**：`sceneKey` 与旧值不同，或旧值无 `sceneKey` 且 `source==='schedule'` 且 outfit 不同，替换为 `{day,outfit,source:'schedule'}`（L30）。
3. **号主明确换装**：`owner===true` 且 request 含“换上/换成/穿上/改穿/穿”且不是否定/假设时，提取颜色+衣物，设 `source:'owner-request'`（L31-L32）；会覆盖旧值。
4. **历史推断**：没有 next 时，在 history 中找最近一条 `dir==='out'`、已发送/无 delivery、`asksOutfit(request)`、能从回复提取服装颜色的记录（L34），设 `source:'recent-confirmed-reply'`。
5. **日程/人设兜底**：可靠 `scene.outfit` → `schedule`；baseline 有颜色 → `persona`；否则 `{outfit:'',source:'unknown'}`（L36-L37）。
6. **sceneKey 回写**：只要有 sceneKey，就写入 next.sceneKey（L39）。

因此“值相同也写盘”成立：L6203 不比较新旧值，`saveFeatures()` 每次都会执行。

## 6. `saveFeatures` 的对象、路径与原子性

- `featureFile = join(cfg.dataDir,'features.json')`（L7644）。
- `saveFeatures()` 先裁剪 outbox/inbox/audits/mediaTasks 等，再 `writeAtomic(featureFile, {...featureState,...})`（L7737-L7746）。
- `writeAtomic`：
  - `mkdirSync(dirname(file),{recursive:true})`
  - `writeFileSync(file+'.tmp', JSON.stringify(value,null,2))`
  - `renameSync(temp,file)`
- 原子性：同目录临时文件 + rename；进程内同步。没有 `fsync`，没有跨进程文件锁。
- 失败处理：`saveFeatures` 捕获错误、`log`、返回 `false`；`localCurrentPersonaState` 不检查返回值。写失败对调用方静默。
- 写入对象是整个 `featureState`，不是单独 outfit 文件；包含 `localPersonaState`、outbox、audits、soul、revisions 等。

## 7. 用户可见影响

- L6302：`personaStateHint(personaState)` 作为 system instruction，影响后续“今天穿什么”的回答。
- L6350：`alignOutfitReply(..., personaState)` 把回复颜色对齐到共享服装。
- L6297 / L3501-L3502：`imagePlan.lifeContext.outfit` 影响自拍/人像生成。
- `headwear` 在 L6195-L6197 和 L11280 被读出，但 `sharedPersonaOutfit` 不计算/不更新 headwear；旧 headwear 会保留展示，不会被这次读取主动改写。
- 人格 prompt 本身不被修改；只改 `featureState.localPersonaState` 和 `features.json`。

## 8. 场景矩阵

| 场景 | 进入函数 | 当前是否写 | 说明 |
|---|---|---|---|
| 号主私聊，普通 outfit 提问 | 是 | 是 | 非否定/假设且含换装词可 explicit 覆盖；否则通常写回旧值 |
| 号主私聊，自拍/图片 | 是 | 是 | 读服装用于图片；仍写 |
| 非号主私聊 | 是 | 是 | 不能 explicit；可从历史/日程/人设推断并写 |
| 群聊 | 是 | 是 | 同上；history 包含私聊和群聊当天消息 |
| 本地主动聊天 | 是 | 是 | `chat.isOwner=true`，但 readContext 未传 `trustedWords`，通常不 explicit；仍写 |
| 合法 agent，agentIsolation=true | 是 | 否 | L6194 分支返回 stored/empty |
| 合法 agent，agentIsolation=false | 是 | 是 | 不满足 L6194，进入 L6199-L6203 |
| 非法 agent key | 通常先被 recordsAllowed/chat 校验拦住 | 不适用 | 函数本身只检查 agentIsolation + parseAgentKey |

## 9. 补丁准备回答（A-G）

### A. 能否新增纯读取函数，不调用 saveFeatures

可以。`sharedPersonaOutfit` 已经是纯函数；需要新增的是不落盘的 `readLocalPersonaState(chat, request, {persist:false})`，或者给 `localCurrentPersonaState` 加 `{readOnly=true}`，在 L6203 前 return，不赋值/不写盘。读取路径仍可返回 `{outfit,headwear,day,source}`。

### B. 能否把主动换装更新和上下文读取分开

可以，而且应该分开：

- `readSharedPersonaOutfit(chat, request)`：只计算，不写。
- `updateSharedPersonaOutfit(chat, request, {persist:true})`：只在号主明确换装或真实本地回合需要更新时写。

`readConversationContext` 的 outfit 分支改用只读入口；不要复用会写的函数。

### C. 哪些现有调用必须继续允许持久化更新

- **号主明确换装**：`owner===true` 且 request 命中换装词，必须保留 `owner-request` 覆盖并持久化。
- **本地真实回合的显式更新**：本地回合如果确实要更新共享服装（例如号主刚说“今天穿红裙子”），应由一个明确的 update 调用持久化，而不是每次 `wantsOutfit` 都写。
- **日程服装更新**：如果产品要求“新日程 slot 要固定到共享状态”，应由日程更新路径显式持久化；上下文读取只计算。
- 以下不应持久化：`bridge_context`、群聊、非号主私聊、图片准备纯读取、普通“今天穿什么”读取。

### D. 如何避免值未变化时重复写整个 features.json

- `sharedPersonaOutfit` 返回 `{value, changed}`，或调用方用 canonical JSON 比较旧值和新值。
- 仅 `changed===true` 时赋值并 `saveFeatures()`。
- `saveFeatures` 返回 `false` 时，调用方至少记录可观察错误；不要静默。
- 若后续要做更细粒度写入，可单独存 `persona-state.json`，但这不是最小补丁必需项；当前 `saveFeatures` 写整个 featureState。

### E. 如何确保非号主、群聊、bridge_context 读取不改变状态

- `readConversationContext` 的 outfit 分支默认 `readOnly:true`。
- `bridge_context` execute 不传 `trustedWords`，默认只读；不要因为它传了 `trustedWords` 就允许写。
- `localCurrentPersonaState` 的 `owner` 只决定 explicit，不决定写权限；写权限应由调用方显式 `persist` 控制。
- agentIsolation 的 L6194 保护保留，不要用上层拦截替代写点自我保护。

### F. 如何处理群聊与私聊历史之间的服装推断

- 在构造 `recent` 时增加范围参数：群聊只取 `r.chat===chat.key`；私聊只取当前私聊，或明确允许的共享范围。
- 至少不要让群聊读取进入 `sharedPersonaOutfit` 的 private 优先排序；否则 L34 会从私聊回复推断群聊服装。
- 如果产品确实要“共享人设服装”，共享的应是**计算结果**或日程服装，不是私聊原文；不要把私聊消息原文带进群聊上下文。
- 对 `recent-confirmed-reply` 来源加 scope 标记，群聊只接受同群来源。

### G. 修改后能否保持号主明确换装、本地自拍、日程服装更新

可以：

- 号主明确换装：保留 L31-L32 的 `owner-request` 解析和持久化。
- 本地自拍：读取函数返回当前/日程/人设服装，`imagePlan.lifeContext.outfit` 仍能拿到值；不需要写盘。
- 日程服装：`sceneKey` 和 `scene.outfit` 逻辑保留；上下文读取即时计算，日程更新路径负责持久化。
- 普通回复对齐：如果不再持久化，`alignOutfitReply` 需要接收本次计算出的 `personaState`，而不是从 `featureState` 读旧值；这是调用方需要配合的一点。

## 10. 证据缺口

- 未运行真实回合，未观察 `features.json` 实际写入；以上是源码路径分析。
- 未读取真实消息历史，`recent` 的实际内容分布未知。
- 未验证 `chat.isOwner` 在所有本地/群聊路径的赋值；本次只按 `localCurrentPersonaState` 的入参判断。
- `headwear` 没有更新逻辑，这是源码事实，不是运行观测。

## 11. 结论

- “读取 outfit 会写共享状态”成立；不是理论风险，是 L6203 的无条件 `saveFeatures()`。
- 值不变也写盘；写的是整个 `features.json`。
- 历史过滤不含 chat，群聊/私聊会互相影响。
- 最小修法是把纯计算和持久化拆开，并让读取路径默认 `persist:false`；不需要重构服装模型。
- 本轮只提取源码，不生成补丁。

