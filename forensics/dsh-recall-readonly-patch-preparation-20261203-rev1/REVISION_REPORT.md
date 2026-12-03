# DSH recallReadOnly 第三轮修复准备包：修订审查报告 REV1

生成日期：2026-12-03  
修订对象：`D:\iT\dsh-recall-readonly-patch-preparation-20261203`  
准备包固定提交：`2e44d1029f2817e10dddf05f718771e217944d7e`  
固定桥接源码提交：`3b81457377f9c8e61c0829c21dc3894cc0660b13`

本报告只做只读取证和文档修订。未修改生产 `index.js`、`settings.json`、`app.asar`、真实 memory-hub、记忆正文或人格数据；未启动、停止或重启 DSH、launcher、bridge、NapCat、8777；未生成或部署补丁。

## 0. 结论摘要

1. 任务中列出的 5 个“待核实行号”全部不成立。`registerFeatureRoutes` 实际在 L9009，不在 L8958；`/im-bridge/features` 在 L9012，不在 L8961；`/im-bridge/features/*` 在 L9013，不在 L8962；`localCurrentPersonaState` 在 L6191，不在 L6153；服装写点在 L6203，不在 L6165。
2. `/im-bridge/features/*` 实际是 **25 个**子路由，不是 27 个。固定源码中只有 L9013 这一处循环注册，没有第二组 feature 路由。
3. `HostConnectionHandle.requestRejection(request)` 是公开接口，直接复用可以完成 Host/Origin 检查与浏览器 cookie/API 会话认证。上一版建议新增 `verifyBrowserRequest` 的结论应撤回。
4. `requestRejection` 可以在读取 body、调用 `featureAction`、访问 `memoryHub` 之前返回 401/403。接口所需的 `ConnectionTrustRequest` 只要求 `headers`，Node `IncomingMessage` 结构兼容。
5. 但 bridge 插件当前 `inject = ['sessionController']`，没有声明 `connection`。因此“能访问 `ctx.connection`”是类型事实，“保证 connection 先初始化”不是当前代码事实。要正式复用，必须把 `connection` 加入 `inject`，或在请求时惰性获取并在服务缺失时 fail-closed。不需要新增认证方法、不暴露 `BrowserAuth`、不创建第二套 token。
6. `bridge_context` 的 outfit 读取不能保证不写盘。`readConversationContext` 虽然计算了 `recallReadOnly`，但 outfit 分支 L11277-L11280 没有使用它，仍调用会写盘的 `localCurrentPersonaState`。普通群聊、非号主私聊都会写；只有 `agentIsolation` 开启且当前是 agent key 时只读。
7. 群聊和私聊的服装推断都没有按当前 chat 限定。L6201 只按 account/persona/day 过滤，`sharedPersonaOutfit` L34 还优先 `private:`，群聊可能采用私聊里的服装回复。
8. 值未变化时仍会写盘。L6203 无条件赋值并 `saveFeatures()`，`sharedPersonaOutfit` 没有返回 `changed`。

## 1. 行号修正

行号基准：准备包内的 `evidence/index.js`，978,507 B，SHA256 `FD3059005FC7FDEFDD30240F16B41068E48D4E04E06F63509A347FF55BF000D7`，12,294 行。该文件来自固定 commit 的 `dsh-recall-readonly-round2-audit-20261203/source/index.js`，不是同一 commit 中 978,576 B 的另一份副本。

### 1.1 五个待核实行号

| 项目 | 任务给定/旧说法 | 实际行号 | 实际源码证据 | 结论 |
|---|---:|---:|---|---|
| `registerFeatureRoutes` | L8958 | **L9009-L9020** | L9009 `function registerFeatureRoutes(server) {` | 给定行号错误；L8958 实际是 music 分支的 `const result=await listenMusic(...)` |
| `/im-bridge/features` exact 路由 | L8961 | **L9012** | L9012 `ctx.effect(()=>server.register({kind:'exact',path:'/im-bridge/features',handler:...featureSnapshot()}))` | 给定行号错误；L8961 实际是 music 解释的 `const parts=[...]` |
| `/im-bridge/features/*` 注册 | L8962 | **L9013** | L9013 `for(const route of [...])ctx.effect(()=>server.register({kind:'exact',path:'/im-bridge/features/'+route,...` | 给定行号错误；L8962 实际是 music chart 的 attachment 循环 |
| `localCurrentPersonaState` | L6153 | **L6191-L6204** | L6191 `function localCurrentPersonaState(chat,request=''){` | 给定行号错误；L6153 实际是 `localPersonaReferenceDiagnostics` 的 `return {...}` |
| 服装状态写点 | L6165 | **L6203** | L6203 `featureState.localPersonaState[id]=value;saveFeatures();return value;` | 给定行号错误；L6165 实际是 `prioritizeLocalQq` 的结束 `}` |

### 1.2 关键对象完整行号

| 对象 | 文件 | 行号 |
|---|---|---:|
| `registerFeatureRoutes` | `index.js` | L9009-L9020 |
| `/im-bridge/features` exact 路由 | `index.js` | L9012 |
| `/im-bridge/features/*` 注册循环 | `index.js` | L9013 |
| 子路由 handler（POST、Origin、body、`featureAction`） | `index.js` | L9013-L9019 |
| `featureSnapshot` | `index.js` | L8646-L8648 |
| `featureAction` | `index.js` | L8839-L9008 |
| `featureAction` 的 memory-hub 分支 | `index.js` | L8968-L8975 |
| `localCurrentPersonaState` | `index.js` | L6191-L6204 |
| `readConversationContext` | `index.js` | L11252-L11326 |
| `readConversationContext` 的 outfit 分支 | `index.js` | L11277-L11280 |
| `saveFeatures` | `index.js` | L7737-L7747 |
| `writeAtomic` | `index.js` | L7736 |
| `featureFile` | `index.js` | L7644 |

### 1.3 服装状态直接调用点

| 调用点 | 行号 | 上下文 |
|---|---:|---|
| 图片/自拍准备 | L3501 | `const wardrobe=localCurrentPersonaState(chat,audit?humanRequest:'')` |
| 本地回合 `wantsOutfit` | L6292 | `let personaState=wantsOutfit?localCurrentPersonaState(...)` |
| 本地回合自拍准备 | L6296 | `if(imagePlan?.ownPortrait&&!personaState)personaState=localCurrentPersonaState(...)` |
| `readConversationContext` outfit 分支 | L11279 | `const value=localCurrentPersonaState(chat,String(options.trustedWords||''))` |

固定源码中 `localCurrentPersonaState` 的直接调用只有这 4 处，另有函数定义 L6191。没有发现第 5 处直接调用。

### 1.4 子路由数量修正

L9013 的数组实际包含 25 个字符串：

`delivery-check`、`qzone`、`bilibili`、`companion`、`singing`、`music`、`memory-hub`、`phone`、`persona-growth`、`sharing`、`learning`、`wallet`、`calendar`、`companion-state`、`memory`、`profile`、`reliability`、`retry`、`inbox-retry`、`withdraw`、`regenerate`、`correction`、`backup-export`、`backup-preview`、`backup-restore`。

计数为 **25**，不是 27。源码中 `'/im-bridge/features/'` 只出现在 L9013 这一处；L9012 是单独的 exact `/im-bridge/features`。如果验收坚持“27 个”，需要指出该数字在固定源码中无对应证据。

## 2. 认证接口：`requestRejection` 是否可复用

### 2.1 接口定义

`runtime/dsh-client-connection.src.rpc-host.ts`：

- L70 `export class HostConnectionService extends Service implements HostConnectionHandle`
- L92 `super(ctx, 'connection')`，服务名为 `connection`
- L122-L126 `requestRejection(request: ConnectionTrustRequest): ConnectionRequestRejection`
- L129-L137 `admit(request: ConnectionTrustRequest): PeerAdmission`
- L164-L167 `isTrusted`，调用 `isTrustedApiRequest`
- L198-L200 `authenticatedUrl`

`evidence/rpc.ts`：

- L97-L101 `ConnectionTrustRequest` 只要求 `headers`，类型为 `Headers | Readonly<Record<string, string | readonly string[] | undefined>>`
- L104 `ConnectionRequestRejection = 401 | 403 | undefined`
- L205-L240 `HostConnectionHandle` 明确列出 `requestRejection(request): ConnectionRequestRejection`
- L62-L67 的 `declare module '@deepseek-ai/cordis'` 把 `ctx.connection` 声明为 `HostConnectionHandle`

因此：

1. **HostConnectionHandle 是否公开该方法：是。** 它是 `HostConnectionHandle` 的公开成员，不是私有方法。
2. **bridge 插件上下文能否访问 `ctx.connection`：类型上可以。** `ctx.connection` 被声明为 `HostConnectionHandle`；运行时服务名是 `connection`。
3. **bridge 插件是否依赖并保证 connection 服务先初始化：当前没有。** `index.js` L158 是 `export const inject = ['sessionController'];`，只声明了 `sessionController`。当前 desktop/web profile 的 bundle 顺序是 `@deepseek-ai/dsh-web-app` 在 `dsh-im-bridge` 之前，这是一条运行时部署证据，但不是 Cordis 的正式依赖声明。要正式复用，必须把 `connection` 加入 `inject`，或在请求时惰性获取 `ctx.get('connection')` 并对 undefined 做 fail-closed。
4. **Node IncomingMessage 是否符合 `ConnectionTrustRequest`：是，结构兼容。** `ConnectionTrustRequest` 只要求 `headers`；Node 的 `IncomingMessage` 提供 `headers: IncomingHttpHeaders`，值域是 `string | string[] | undefined`，与 `Readonly<Record<string, string | readonly string[] | undefined>>` 兼容。该接口不要求 `method`、`url` 或 `res`；`ConnectionIndexRequest` 才额外有可选 `method/url`。
5. **`requestRejection` 是否确实完成 Host/Origin 信任检查及 Cookie/API 会话认证：是。** 它调用 `admit`：
   - `admit` 先 `isTrusted(request)`；失败返回 403。
   - `isTrusted` 调用 `isTrustedApiRequest`，检查 Host、`Sec-Fetch-Site: cross-site`、Origin 同源。
   - 服务已 dispose 返回 401。
   - `browserAuth.isAuthenticated(request, secure)` 校验 authority-bound 签名浏览器 cookie；成功返回 `browserPeer`。
   - 否则 `browserAuth.authenticateApi(request, secure)` 校验 API 会话；找不到 live Peer 返回 401。
6. **认证失败能否在读取 body、调用 `featureAction`、访问 `memoryHub` 之前返回：是。** `requestRejection` 只需要 `req.headers`，是同步方法；放在 handler 最前面即可在 L9017 读 body 之前、L9018 `featureAction` 之前、L9012 `featureSnapshot()` 之前返回。
7. **能否直接复用，不新增 `verifyBrowserRequest`、不暴露 `BrowserAuth`、不创建第二套 token：可以。** 直接使用 `ctx.connection.requestRejection(req)` 即可。上一版“宿主新增 verifyBrowserRequest”的建议应撤回；唯一额外的代码前提是把 `connection` 纳入 bridge 的 `inject` 或惰性获取并 fail-closed。这个前提是依赖声明，不是新认证接口。

### 2.2 建议的接入位置

| 入口 | 建议位置 | 原因 |
|---|---|---|
| `/im-bridge/features` L9012 | handler 第一行，`featureSnapshot()` 之前 | 当前没有 method、Origin、认证；必须先拒绝未认证请求 |
| `/im-bridge/features/*` L9013-L9019 | 在 L9014 method 检查和 L9015 Origin 检查之后、L9017 读 body 之前 | 保留现有 405/403 语义；认证失败不进入 body/`featureAction` |
| 手机 `createMobileEndpoint` | 不接入这条 Web 认证 | 它是独立的 loopback IPC，自己有随机 Bearer token，见第 3 节 |

示意（不是补丁、不写入生产）：

```js
const rejection = ctx.connection.requestRejection(req);
if (rejection) {
  jsonResponse(res, rejection, { error: rejection === 401 ? 'unauthorized' : 'forbidden' });
  return;
}
```

如果采用惰性获取，必须把 undefined 视为拒绝，不能放行：

```js
const connection = ctx.get('connection');
const rejection = connection ? connection.requestRejection(req) : 503;
if (rejection) { /* fail closed */ }
```

## 3. 认证覆盖矩阵

| 入口 | 注册位置 | 路由数 | 当前 method 检查 | 当前认证 | 应覆盖方式 | 影响 |
|---|---|---:|---|---|---|---|
| `/im-bridge/features` exact | L9012 | 1 | 无 | 无 | `requestRejection` 在 `featureSnapshot()` 前 | 直接保护完整 `featureSnapshot()` |
| `/im-bridge/features/*` | L9013 循环 | **25** | POST L9014 | 无 | `requestRejection` 在 L9015 后、L9017 前 | 影响全部 25 个子路由 |
| 手机 `createMobileEndpoint` | L9011，`mobile-endpoint.js` | 2 个本机端点 | 自己的 Bearer 检查 | 随机 32 字节 token，`127.0.0.1:0` | 不接入 Web 路由认证 | 与 Web 路由独立；但 `act` 直接调 `featureAction('phone',body)` |

### 3.1 两个 Web 入口

- `/im-bridge/features` exact 当前直接 `jsonResponse(res,200,featureSnapshot())`，没有 method、Origin、cookie、token 检查。`featureSnapshot` L8646-L8648 包含 `memoryHub.snapshot(hubMeta(panelOperationKey('')))`、`memories`、`profiles`、`outbox`、`inbox`、`audits`、`knownChats`、`soulByChat` 等。只保护子路由会漏掉这个更大的读取入口。
- `/im-bridge/features/*` 的 25 个子路由共用 L9013-L9019 handler。L9014 只检查 POST，L9015 只做可选 Origin 同源检查，之后直接读 body 并调用 `featureAction`。没有 cookie/token/owner-session 校验。
- 认证必须同时覆盖两者。只给 memory-hub 子路由加认证不构成完整修复。

### 3.2 手机端点独立性

`mobile-endpoint.js` L1-L24 的证据：

- 自己 `createServer`，`server.listen(0,'127.0.0.1')`；不是 `WebServer.register` 的 Web 路由。
- 随机 `randomBytes(32).toString('hex')` 作为 Bearer token，写入 `dataDir/phone-endpoint.json`，`mode:0o600`。
- 拒绝带 `Origin` 的请求；只接受 `Authorization: Bearer <token>`。
- 只处理 `GET /status` 和 `POST /im-bridge/features/phone`；后者要求 `source==='agent'` 且有效 `sessionId`。
- 它通过 `act` 调用 `featureAction('phone',body)`，所以如果未来在 `featureAction` 或 service 层做强硬校验，手机通道可能被间接影响；但**路由层的 `requestRejection` 不会覆盖它，也不应该覆盖它**。

## 4. R7 只读/持久化矩阵

### 4.1 代码事实

- `localCurrentPersonaState` L6191-L6204：
  - L6194 的只读保护只在 `settings.agentIsolation?.enabled===true && parseAgentKey(chat.key)` 成立时生效。
  - L6201 的 `recent` 只过滤 `accountId`、`personaId`、`day`，**没有 `r.chat===chat.key`**。
  - L6202 调 `sharedPersonaOutfit`，L6203 无条件 `featureState.localPersonaState[id]=value;saveFeatures();return value;`。
- `sharedPersonaOutfit` `local-persona-state.js` L24-L40：
  - L25 当天已有 `stored.outfit` 先保留。
  - L30 新 `sceneKey` 或 schedule 变化可覆盖。
  - L31-L32 号主明确换装可覆盖为 `owner-request`。
  - L34 历史排序优先 `private:`，再按时间倒序。
  - 无 `changed` 返回值。
- `saveFeatures` L7737-L7747：把整个 `featureState` 写 `cfg.dataDir/features.json`；`writeAtomic` L7736 是同目录 `.tmp` + `renameSync`，无 `fsync`、无跨进程锁；失败只 log 并返回 false，调用方不检查。
- `readConversationContext` L11273 计算 `recallReadOnly=Boolean(recallAgent?.agentId)||!privateOwner`，但 outfit 分支 L11277-L11280 **没有读取该变量**。memory/learning/expression 分支分别在 L11296、L11302、L11311 使用它。
- `bridge_context` 工具描述写“群聊限当前群，私聊限当前会话”，但实际 outfit 的 `recent` 未按 chat 限定；这是文档/代码不一致。
- `bridge_context` 的两条入口（L11335 API 工具、L11375-L11376 local 工具）都没有传 `trustedWords`；因此 `bridge_context` 自己不会触发 `owner-request` 换装，实际传入 L11279 的 request 为空字符串。

### 4.2 场景矩阵

| 场景 | 代码路径 | 当前读取 | 当前写盘 | 原因 | 修复边界 |
|---|---|---|---|---|---|
| `bridge_context` 读 `outfit` | L11277-L11280 → L6191-L6203 | 是 | **是**（普通会话） | `recallReadOnly` 未传入 outfit 分支；只读保护仅 agentIsolation+agent key | 应强制只读；不写 `features.json` |
| 群聊读 `outfit` | L6191-L6203 | 是 | **是** | `recent` 不按 chat 过滤，L34 优先 private | 群聊只用当前群历史；读取共享计算结果，不读私聊原文 |
| 非号主私聊读 `outfit` | L11271-L11273 → L6191-L6203 | 是 | **是** | `privateOwner=false` 只影响 memory/learning/expression，不影响 outfit | 应默认只读；不得借用号主写入路径 |
| 号主明确换装 | L6202 → `sharedPersonaOutfit` L31-L32 | 是 | **是** | `owner===true` 且 request 命中换装正则，source=`owner-request` | 保留持久化；这是唯一明确的 owner 写入理由之一 |
| 本地自拍/图片准备 | L3501、L6292、L6296 | 是 | **是** | 调 `localCurrentPersonaState` 即写 L6203 | 保留读取；默认不写，除非本轮明确换装或可靠日程变化 |
| 日程服装 | L6200-L6202 → L26-L30 | 是 | **是**（`sceneKey` 变化时） | `lifeScene` 的 outfit 进入 sceneKey；变化会覆盖并保存 | 保留“可靠日程变化”写入；无变化不写 |
| 值未变化 | L6203 | 是 | **是** | 无 `changed` 判断 | 增加 `changed` 或 canonical 比较；只 changed 保存 |
| `agentIsolation` 子 Agent | L6194-L6197 | 是（stored） | **否** | 只回读 stored 或空值 | 保留；不要扩大到普通会话 |

### 4.3 针对任务四的逐项回答

| 问题 | 结论 |
|---|---|
| `bridge_context` 读取是否能保证不写盘 | **不能。** 普通群聊、非号主私聊、号主私聊的 `bridge_context` outfit 读取都会走 L6203；只有 `agentIsolation` + agent key 例外。`recallReadOnly` 虽在 L11273 计算，但 outfit 分支未使用。 |
| 群聊是否只使用当前群历史 | **不能。** L6201 不按 chat 过滤；`sharedPersonaOutfit` L34 优先 `private:`，群聊可能使用私聊服装回复。 |
| 私聊是否只使用当前私聊历史或明确允许的共享数据 | **不能。** 同一 `recent` 包含所有 chat；没有 chat 限定，也没有“明确允许共享”的白名单。 |
| 号主明确换装是否仍可持久化 | **可以。** L31-L32 的 `owner-request` 分支保留；前提是 `chat.isOwner===true` 且 request 命中换装表达式。 |
| 自拍和图片准备是否仍能读取服装 | **可以，但会写盘。** L3501、L6292、L6296 能读到；读的同时触发 L6203。 |
| 日程状态更新是否仍然可用 | **可以。** scene/`sceneKey` 变化仍可覆盖并保存；但应与“普通读取”区分，只在可靠日程变化时写。 |
| 值未变化时是否可以避免重复保存 | **当前不可以。** 没有 `changed` 或比较；`saveFeatures` 返回 false 也被忽略。修复时应让 `sharedPersonaOutfit` 返回 `changed`，只在变化时保存，并检查 `saveFeatures()` 返回值。 |

### 4.4 修复边界建议

必须保留：

- 号主明确换装（owner-request）。
- 真实本地回合的显式更新。
- 可靠日程变化触发的服装更新。
- 自拍/图片准备对当前服装的读取能力。
- `agentIsolation` 子 Agent 的只读保护。

应改为只读：

- `bridge_context` 的 outfit 读取。
- 群聊 outfit 读取。
- 非号主私聊 outfit 读取。
- 图片准备中的纯读取（除非本轮显式换装）。
- 普通“今天穿什么”的读取。

数据边界：

- 群聊只使用当前群历史；私聊只使用当前私聊历史，或明确允许的共享计算结果/日程服装。
- 不把私聊原文放进群聊上下文；共享的是计算后的 outfit 或日程服装，不是对话原文。
- 如果不再从 `featureState` 读旧值，`alignOutfitReply` 需要接收本次计算出的 `personaState`。

## 5. 仍然无法确认的事项

1. **`ctx.connection` 的正式生命周期保证。** 当前 `inject` 不含 `connection`；desktop/web profile 的 bundle 顺序把 `dsh-web-app` 放在 `dsh-im-bridge` 之前，但这不是 `inject` 声明。没有启动服务做实机请求验证，因此只能确认“接口可复用”，不能确认“当前 bridge 一定在 connection 初始化后才 apply”。
2. **`rpc.ts` 不在固定 commit 中。** 它是从本机 `app.asar` 提取的运行时类型源码，SHA256 `74BA5632FEA441A4C76DE677DDEB840DE51A775B42514C0908A3EF207339D94B`；不能冒充固定 commit 源码。
3. **`mobile-endpoint.js` 不在固定 commit 中。** 它来自本机生产 `D:\iT\dsh-im-bridge\mobile-endpoint.js`，SHA256 `4DA455321548E2BD7B6D5D17701566902069AC13E6219C5341E06691CD23E1E0`；用于证明手机通道独立，不作为 commit 源码。
4. **实际 HTTP 行为未实测。** 未启动服务、未请求真实面板接口；`requestRejection` 的 401/403 行为由源码推导，未做 live test。
5. **25/27 的差异。** 固定源码只找到 25 个字符串和一处循环；如果存在运行时动态注册或其他包注册，未在本包范围内发现。当前结论是“固定源码为 25”。
6. **`featureSnapshot` 的完整字段暴露面。** 已确认包含 memoryHub snapshot、memories、profiles、outbox、inbox、audits、knownChats 等，但未逐字段做敏感度分级；这属于后续修复范围，不是本轮源码提取范围。

## 6. 证据索引

- `evidence/index.js`：固定 commit 的 `index.js` 副本，978,507 B，`FD305900...D7`。
- `evidence/dsh-client-connection.src.rpc-host.ts`：运行时 `requestRejection`/`admit`/`isTrusted`，15,605 B，`55CD4A...BCF7`。
- `evidence/rpc.ts`：`ConnectionTrustRequest`、`HostConnectionHandle`，13,015 B，`74BA56...D94B`。
- `evidence/dsh-client-connection.src.browser-auth.ts`：cookie/API 认证，16,185 B，`F1EBDB...45F7`。
- `evidence/dsh-client-connection.src.api-request-trust.ts`：Host/Origin/Sec-Fetch-Site，8,787 B，`879A4F...3B9B`。
- `evidence/mobile-endpoint.js`：手机 loopback IPC，2,134 B，`4DA455...E1E0`。
- `evidence/LINE_CLAIMS_8950_8965.txt`、`LINE_CLAIMS_6150_6166.txt`：错误行号处的实际内容。
- `evidence/ROUTES_9009_9020.txt`：两个 Web 入口与 handler。
- `evidence/PERSONA_STATE_6191_6204.txt`、`OUTFIT_BRANCH_11271_11280.txt`：R7 写点与 outfit 分支。
- `LINE_CORRECTIONS.csv`、`AUTH_COVERAGE_MATRIX.csv`、`R7_SCENARIO_MATRIX.csv`：机器可读矩阵。
