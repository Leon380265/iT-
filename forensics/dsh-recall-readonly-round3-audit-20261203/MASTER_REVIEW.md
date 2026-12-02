# 第三轮只读审查总报告

**审查对象：** `dsh-recall-readonly-round2-audit-20261203`  
**固定 commit：** `3b81457377f9c8e61c0829c21dc3894cc0660b13`  
**审查性质：** 只读源码/运行时实现取证；未启动 DSH，未调用面板，未读取真实记忆正文，未修改任何生产文件。

## 一、总判定

| 项目 | 判定 | 等级 |
|---|---|---|
| R6 面板 `memory-hub search` 访问边界 | 路由只有 POST + 可选 Origin/Host 同源检查；没有 token/cookie/session/CSRF/owner 校验；`/api` 的认证不覆盖 `/im-bridge` | **高**（非回环绑定）/ **中**（本机回环桌面） |
| R6 `memory-hub search` 写入边界 | 未传 `readOnly`，会写 `lastRecall` 并重写当前 key 的状态文件；不写记忆正文/facts/views/索引；不跨 key 写 | **中** |
| R6 跨会话 | 写不跨 key；读会按 `disclosureProjection` 在同账号允许范围内跨会话检索；snapshot 返回 facts/diaries | **中** |
| R7 outfit 读取副作用 | `outfit` 上下文读取调用 `localCurrentPersonaState`，非 agent-isolation 分支无条件 `saveFeatures()`；即使值不变也写整个 `features.json` | **中** |
| R7 覆盖/跨会话 | 新日程、号主明确换装、无 stored 时的历史推断可覆盖；历史过滤不含 chat，群聊/私聊会互相影响 | **中** |
| 行号一致性 | 第二轮报告的行号与固定源码一致；第三轮指令给出的两组“实际行号”反而是错的 | **审计结论纠偏** |
| 是否需要第三轮补丁 | **需要，但只做最小边界修正；本轮不写补丁、不部署** | — |

## 二、九个问题的直接回答

### R6

**1. DSH webServer 的真实实现与默认监听地址是什么？**

`@deepseek-ai/dsh-host-webserver`，Node `http`/`https` 服务；`host`、`port` 都是 required，`host` 必须是具体 IP，`0.0.0.0`/`::` 会被拒绝。web profile 默认 `127.0.0.1:3080`；桌面宿主固定 `--host 127.0.0.1 --port 0`，随后用实际绑定端口生成 URL。因此基线桌面是回环 + 随机端口，不是公网监听。

**2. `/im-bridge/features/memory-hub` 的中间件、路由、method、Origin/Host、Cookie/session/token/CSRF 是什么？**

- 路由：`registerFeatureRoutes()` 的 exact 路由，L9013。
- method：只接受 POST，L9014。
- Origin/Host：只有 `req.headers.origin` 存在时才比较 `origin.host` 与 `req.headers.host`；Origin 缺失直接放行。
- Cookie/session/token/CSRF：没有。
- `featureAction`：L9018 直接调用。
- `/api` 的 `connection.admit()` 认证和 `authenticatedUrl()` token 不覆盖 `/im-bridge`。

**3. `body.key` 是否可自由填写？`panelOperationKey`、`chatKeyValid`、`recordsAllowed` 的实际约束是什么？**

可以填，但必须是 `private|group:5-20位数字`，且在 `effectiveUsers()`/`configuredGroups()` 白名单内。不能填 agent key。`panelOperationKey` 对非空 key 做同样校验；空 key 时选第一个可记录号主私聊，无号主则返回空串。`recordsAllowed` 只查白名单，不查“调用者是不是这个 key 的号主”。

**4. `memoryHub.recall` 的 `readOnly` 默认值、`lastRecall` 字段、`save` 关系是什么？**

默认 `readOnly=false`。面板 `search` 未传，因此 L156 写：

```js
lastRecall={at,method,sourceVersion,ids,scopeCount}
```

然后 `save(d)` 写 `hubScope(accountId,key)+'.json'`。`lastRecall` 是当前 key 的元数据，不是记忆正文。

**5. 是否触及记忆正文、索引、人格？**

不修改 `facts`、`views`、source rows、`d.index`、persona prompt。`save` 会重写当前 key 的完整 state 文件，但内容只多/改 `lastRecall`。`d.index` 是内存索引，不落盘。

**6. 是否还有其他遗漏 `readOnly` 的调用点？是否存在未授权访问或跨会话记忆状态写入？**

- 直接 `memoryHub.recall` 只有面板 L8970 没传；`readConversationContext` L11296 传了 `readOnly:recallReadOnly`。
- 未授权访问：回环桌面下本机进程可调用；非回环绑定/端口映射时网络可调用。浏览器普通跨站 POST 会被 Origin/Host 检查挡住，但无 Origin 的非浏览器客户端可以。
- 跨会话写：`lastRecall` 只写当前 key，不跨 key。跨会话读：`documents()` 扫同账号允许范围，`disclosureProjection` 过滤私密内容，但同人设表达/同人公开自述可有条件跨会话；面板 snapshot 还会返回 facts/diaries。

### R7

**7. 为什么 outfit 上下文读取会持久化写共享服装状态？是否会覆盖旧值？**

`readConversationContext` 的 `outfit` 分支无条件调用 `localCurrentPersonaState`。后者只有“agentIsolation 开启 + 合法 agent key”才只读；其他场景 L6203 无条件 `featureState.localPersonaState[id]=value; saveFeatures()`。当天已有 outfit 时通常保留旧值；新日程 `sceneKey`、号主明确换装、或没有 stored 时从历史/日程/人设推断，都会产生新值并覆盖。旧值等于新值时仍然写盘。

**8. 号主私聊/非号主私聊/群聊/本地主动聊天/合法 Agent/agentIsolation 开关各场景是否触发？outfit 是否依赖群聊或其他会话历史？是否把单个会话 request 写入全局？**

- 号主私聊：触发，可 explicit 换装，写全局。
- 非号主私聊：触发，不能 explicit，但可从历史推断并写。
- 群聊：触发，同上；历史包含私聊。
- 本地主动聊天：经 `readContext` 触发；通常不 explicit，仍写。
- 合法 Agent + isolation=true：只读回读，不写。
- 合法 Agent + isolation=false：进入普通写路径。
- 历史依赖：`recent` 只按 account/persona/day 过滤，不按 chat；`sharedPersonaOutfit` 优先 private 会话，再按时间。因此一个会话的读取会受另一个会话影响。
- 单会话 request：号主 `owner=true` 时，request 里的“换上/换成/穿上”会写 persona 级共享状态；非号主 request 不触发 explicit。

**9. `saveFeatures` 的写入对象、路径、原子性，以及是否影响用户实际看到的服装/头饰/人格？**

`saveFeatures` 写整个 `featureState` 到 `cfg.dataDir/features.json`；`writeAtomic` 同目录 `.tmp` + `rename`，进程内同步，无 fsync、无跨进程锁。写失败被 `saveFeatures` 捕获并返回 false，调用方不检查。

用户可见影响：`personaStateHint` 进入 system prompt；`alignOutfitReply` 对齐回复颜色；`imagePlan.lifeContext.outfit` 影响自拍/人像。`headwear` 被读出但 `sharedPersonaOutfit` 不计算/不更新；人格 prompt 本身不被修改。

## 三、行号审计结论

本轮指令给出的两组“固定源码实际行号”均错误：

- memory-hub 实际在 L8968-L8975，search 在 L8970；L8917-L8924 是 `persona-growth` 与 `sharing`。
- `localCurrentPersonaState` 实际从 L6191 开始，写入点 L6203；L6153 是 `localPersonaReferenceDiagnostics` 的 return，L6165 是 `prioritizeLocalQq` 的结束。

第二轮报告的 L8968-L8970、L6191-L6204 等引用与固定源码一致，**不应按第三轮指令改写**。`LINE_REFERENCE_CORRECTIONS.csv` 将这两条指令声明标为 `CLAIM_REJECTED`，其余保留 `VERIFIED_NO_CHANGE`。

## 四、是否需要第三轮补丁

**需要，但只做边界修正，不做重构。** 最小范围建议：

1. **面板 memory-hub 路由认证**：接入 `connection` 的认证/owner-session，或要求进程 launch token；不能只靠 Origin。若面板只供本机桌面使用，至少绑定回环并在路由层校验 token。
2. **面板 search 只读**：`memoryHub.recall(...,{maxChars:4500,readOnly:true})`；如果确实需要刷新 `lastRecall`，拆成显式的 owner 操作，不在 search 里顺手写。
3. **限制 snapshot 返回**：`featureAction` 当前返回完整 `memoryHub.snapshot(m)`（含 facts/diaries）；未认证路由不应返回完整 snapshot。面板若需要，必须与认证绑定并做字段裁剪。
4. **outfit 读写分离**：给 `localCurrentPersonaState` 增加 `readOnly/persist` 模式；`bridge_context`、群聊、非号主私聊默认只读；只有号主明确换装或真实本地回合需要更新时才持久化。
5. **避免无变化写盘**：`sharedPersonaOutfit` 返回 `changed`；值相同不调用 `saveFeatures`。`saveFeatures` 的调用方检查返回值。
6. **历史范围**：outfit 历史推断至少按当前 chat 限定，或只在明确允许的共享范围内使用；不要把其他会话的私聊内容当作当前群聊服装证据。

## 五、是否仍有生产操作风险

有，且本轮**没有**执行任何生产操作：

- 未启动/重启 DSH、launcher、bridge、NapCat、8777；
- 未调用面板真实写操作、真实记忆搜索或真实接口；
- 未修改 `D:\iT\dsh-im-bridge\index.js`、`settings.json`、memory-hub 数据/正文/索引/人格；
- 未修改旧审查包、原沙箱文件；
- 未生成第三轮补丁。

因此，当前生产仍保留 R6/R7 的原始行为；是否部署补丁需在独立环境验证后再决定。
