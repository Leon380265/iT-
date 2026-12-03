# SUPPLEMENTAL_EVIDENCE

**性质：** 只读取证；四类补充调查，不修改源码，不启动真实服务。
**源码基准：** `source/index.js` 981,405 B / `BFD94572D1C036074C2502384DE99F6F626776A41D72F5A41925A34EAEE316DB`
**运行时基准：** 本机 `app.asar` 209,083,008 B / `5EC8ACD9E72B93B6680C953C1BE44A729FD3A5170E472E8025690A1713D20F69`

---

## A. R6 `connection` / `requestRejection` 取证

### A1. `connection` 是否是 Cordis 可注入服务；源码定义位置

**是。** 证据：

| 证据 | 路径/行 | 原文含义 |
|---|---|---|
| Context 类型扩展 | `runtime/rpc-host.ts` L62-L67 | 模块扩展 `Context.connection: HostConnectionHandle` |
| 服务类 | `runtime/rpc-host.ts` L70 | `export class HostConnectionService extends Service` |
| 服务注册名 | `runtime/rpc-host.ts` L92 | `super(ctx, 'connection')` |
| Host 入口创建实例 | `runtime/connection-index.ts` L136-L140 | `const connection = new HostConnectionService(ctx, config)`，再挂到 startup/attachments |
| Host 入口插件依赖 | `runtime/connection-index.ts` L92-L94 | `export const inject = ['credentials']` |
| Host 入口注册 `/api` | `runtime/connection-index.ts` L160-L164 | `webServer.register('/api', ...)`；`/connect` |

`runtime/connection-index.ts` 的 SHA256：`33A14E80298E0A0BC7BAFEF515D853D13584CD2433844B3DC2A89D4980D315E1`
`runtime/rpc-host.ts` 的 SHA256：`55CD4AAF34103ABA890146A8168EC88BA45C0373E55367A74D4F547ED579BCF7`

结论：`ctx.connection` 不是临时拼出来的对象，而是 `HostConnectionService` 以 `'connection'` 注册的 Cordis service；`inject` 可以声明它。

### A2. 桥接插件新增 `connection` 依赖是否正确

**桌面路径正确。** `source/index.js` L156-L160：

```js
export const inject = isDesktop
  ? ['sessionController', 'connection']
  : ['sessionController'];
```

- 桌面：同时依赖 `sessionController` 和 `connection`，可以让 Cordis 在 `connection` 可用后才激活 bridge。
- 手机：不依赖 `connection`，避免手机端没有 Host connection service 时被无谓阻塞。
- `runtime/im-bridge.cordis.patch.yml` L1-L3 只声明 bundle 的插入点，没有覆盖插件自身 `inject`；所以实际使用的是源码里的 `inject`。

### A3. `connection` 是否一定在 bridge 注册路由之前初始化

**是“服务实例一定先于 bridge 插件激活”，不是“HTTP `/api` 路由一定先于 feature 路由注册”。**

证据链：

1. `runtime/profile-web.package.json` L9-L13 的 bundle 顺序是：`@deepseek-ai/dsh-base` → `@deepseek-ai/dsh-web-app` → `dsh-im-bridge`。
2. `runtime/dsh-web-app.cordis.patch.yml` L238-L245 先装配 `connection` 行，且该行 `inject: [webStartup]`；`runtime/connection-index.ts` 的 `apply` 在 L136-L140 **同步创建** `HostConnectionService` 实例。
3. `runtime/cordis-fiber.ts` L617-L627 的 `_refresh()`：只要 `Object.keys(this.inject)` 中任何一个服务在 `_store` 中不存在，就把 epoch 设为 `INACTIVE` 并 break。
4. 同文件 L638-L640：只有 `epoch !== INACTIVE && oldEpoch === INACTIVE` 才执行 `_reload()`；也就是依赖齐全后才激活插件。
5. bridge 的 `inject` 包含 `connection`（L156-L160），所以 bridge 的 `apply`（以及其中 `registerFeatureRoutes`）不会在 `connection` 服务不存在时先跑。

**不能由这些证据推出的更强结论：**

- 不能推出 `connection` 的 `/api` HTTP 路由与 bridge 的 feature 路由的**注册先后**完全固定；两者都挂在 `webServer` 上，Cordis 只保证服务依赖，不保证 effect 内路由注册的全局顺序。R6 的认证保护不依赖这个注册先后。
- 不能推出真实宿主一定无异常；这仍是离线源码和装配证据，未做真实启动。

### A4. 未初始化、注入失败、环依赖的可能性

| 场景 | 结果 | 证据/说明 |
|---|---|---|
| `credentials` 缺失 | `connection` 插件不激活 | `connection-index.ts` L92-L94 `inject=['credentials']`；Cordis 依赖未满足则 INACTIVE |
| `webStartup` 缺失 | `connection` 的 `/api` 注册不执行 | `connection-index.ts` L160 在 `ctx.inject(['webServer'], ...)` 内 |
| `connection` 创建抛异常 | `connection` 插件加载失败；bridge 因 `inject` 依赖不会激活 | `connection-index.ts` L136-L140 无 catch；异常向上传播 |
| bridge 未激活 | 不存在 feature 路由，等价 fail-closed | bridge `apply` 未执行，`registerFeatureRoutes` 未执行 |
| 运行时 `ctx.connection` 意外缺失 | `rejectFeatureRequest` 返回 503 | `source/index.js` L9104-L9112 |
| 环依赖 | 声明的图里没有 `connection → bridge` 反向边 | connection 依赖 credentials/webStartup；bridge 依赖 connection/sessionController；未见 connection 依赖 bridge |

结论：**没有发现声明的环依赖**；失败模式是“连接服务不可用 → bridge 不激活/路由不存在”或“运行时缺失 → 503”，都是 fail-closed。真实启动仍未验证。

### A5. `requestRejection(req)` 的实际返回、异常路径

`requestRejection` 的实现来自 `runtime/rpc-host.ts` L123-L136；类型来自 `runtime/rpc.ts` L104：

```ts
export type ConnectionRequestRejection = 401 | 403 | undefined
```

| 条件 | 返回/行为 |
|---|---|
| Host 不是受信任请求（Host/Origin 围栏失败） | 返回 `403` |
| 服务已 dispose | 返回 `401` |
| 浏览器 Cookie 已认证 | 返回 `undefined`（放行） |
| API Cookie 已认证且 peer 存在 | 返回 `undefined`（放行） |
| API Cookie 已认证但 peer 不存在 | 返回 `401` |
| 没有可用认证 | 返回 `401` |
| `requestRejection` 内部抛异常 | 向上抛；bridge 捕获后强制 `403` |

桥接层捕获逻辑在 `source/index.js` L9104-L9112：`ctx.connection` 缺失 → 503；`requestRejection` 不是函数 → 503；调用抛异常 → 记录 `feature authentication failed closed: ...` 并 403；返回 401/403 对应状态；只有 `undefined` 放行。

### A6. 缺 connection、异常、401/403/undefined 时是否 fail-closed

**是。** 桥接层判定表：

| `requestRejection` 结果 | 桥接层响应 | 是否进入 `featureSnapshot` / `featureAction` |
|---|---|---|
| 无 `ctx.connection` | 503 | 否 |
| 无 `requestRejection` 函数 | 503 | 否 |
| 抛异常 | 403，并记录失败关闭日志 | 否 |
| `401` | 401 | 否 |
| `403` | 403 | 否 |
| `undefined` | 继续原逻辑 | 是（已认证） |

`source/index.js` L9114-L9130 还保证：25 个子路由在 `req.method`、Origin、body 读取和 `featureAction` 之前先调用认证；所以未认证请求不会先读 body，也不会先执行动作。

### A7. 拒绝请求的 body 处理是否有挂起/泄漏风险

拒绝路径调用：

```js
req.resume?.();
jsonResponse(res, status, { ok: false, error: 'feature authentication required' });
```

（`source/index.js` L9104-L9127 的 `rejectFeatureRequest`）

判断：

- 没有 `req.on('data')` / `req.on('end')` 监听器，不会为未认证请求建立业务 body 监听器。
- `req.resume()` 把请求体丢弃到流结束，避免 Node 因为未消费 body 而阻塞后续 keep-alive 复用。
- `jsonResponse` 结束响应；不需要等待业务 body。
- **残余风险：** 如果客户端故意永不结束 chunked body，连接仍可能被对端保持；这不是“业务 body 泄漏”，但会占用一个 socket。该场景没有真实 HTTP 压测，不能声称“绝不挂起”。
- 结论：**代码层没有 body 监听器泄漏/无限缓冲；拒绝响应可立即返回；真实 socket 行为未实测。**

---

## B. 前端 `console.html` 兼容性

### B1. 实际代码

`frontend/console.html`（615,903 B；`EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126`）关键行：

| 行 | 代码/行为 |
|---|---|
| 约 L2912 | `hubPreview = hubPreview || featureData.memoryHub;`（渲染时回退到旧缓存） |
| 约 L2922 | `hubPreview = r.memoryHub;`（`act()` 只从当前响应取新字段） |
| 约 L2926-L2927 | `forget` / `clear` 按钮绑定到 `act()` |
| 约 L800 | `load()` 分别拉取 features snapshot 和 memory-hub snapshot，成功后设置 `featureData.memoryHub` / `hubPreview` |

### B2. 新响应结构

`source/index.js` 的 memory-hub 分支：

| 动作 | 新响应 |
|---|---|
| `search` | `{ok:true, result}`，没有 `memoryHub` |
| `snapshot` | `{ok:true, memoryHub}` |
| `consolidate` | `{ok:true, result}`，没有 `memoryHub` |
| `forget` | `{ok:true, result:{changed:true}}`，没有 `memoryHub`，也没有 facts/diaries |
| `clear` | 同上 |

### B3. 具体缺口

`act()` 的 `hubPreview = r.memoryHub` 对 `search`、`consolidate`、`forget`、`clear` 都得到 `undefined`；随后 `renderPane()` 用 `hubPreview || featureData.memoryHub`，而 `featureData.memoryHub` 还是操作前的旧快照。`act()` 没有调用 `load()` 重新拉 snapshot。结果是：

- `search`：搜索结果文本可能更新，但预览回退到旧 facts；
- `consolidate`：整理后仍显示整理前的 facts；
- `forget`：忘记后仍显示被忘记的 facts；
- `clear`：清空后仍显示旧 facts，甚至可能仍显示“停止召回/清空”按钮。

**这是真实前端兼容性缺口，不是理论风险。** 本轮遵守“不改 UI/其他插件”，只提供建议补丁。

### B4. 最小修复建议（未实施）

在 `act()` 的成功分支，对非 `search` 的写操作重新拉取 snapshot：

```js
async function act(action, extra) {
  // 现有 api(...) 调用保持不变
  if (action === 'search') {
    // 保留现有 search 结果渲染；不要用 r.memoryHub 覆盖预览
    renderPane();
    return;
  }
  await load(); // 重新拉 features + memory-hub snapshot，内部会重新 renderPane
}
```

或者更小的一行：在 `act()` 末尾对 `forget`/`clear`/`consolidate` 调用 `await load()`。不要只把 `hubPreview` 设为 `undefined` 后继续用旧 `featureData`。

---

## C. R7 `persist` 条件与写盘风险

### C1. 全部 `localCurrentPersonaState` 调用点

| 行 | 调用 | 是否可能写 |
|---|---:|---|
| L6193 | 函数定义：`(chat,request='',{persist=false}={})` | 默认只读 |
| L3503 | 图片准备：`localCurrentPersonaState(chat,audit?humanRequest:'')` | 未传第三参 → 默认 false |
| L6338-L6357 | 本地真实聊天：`wardrobeRequest`；`persist` 条件为 `chat.kind==='private' && chat.isOwner===true && wardrobeRequest.trim().length>0` | 号主私聊且文本非空时可能写 |
| L6354-L6357 | `ownPortrait` 兜底：多行默认调用，不传 `persist` | false |
| L11411-L11419 | `readConversationContext` 的 outfit 分支：`persist:privateOwner && trustedWords.trim().length>0` | 号主私聊 + `trustedWords` 非空时可能写 |
| L8471 | `prepareCalendarContext` 调用 `readConversationContext` 时传 `trustedWords:query` | `query` 来自 `_bridgeMemoryUserText ?? words`，不是模型工具参数 |
| L11476 | `bridge_context` 工具直接调用 `readConversationContext`，**未传** `trustedWords` | 默认 false，只读 |

### C2. 条件判断

`source/index.js` L11411-L11418：

```js
const trustedWords=String(options.trustedWords||'');
const value=localCurrentPersonaState(
  chat,
  trustedWords,
  { persist:privateOwner&&trustedWords.trim().length>0 }
);
```

`privateOwner` 在 L11403：

```js
const privateOwner=chat.kind==='private'&&chat.isOwner===true&&!recallAgent;
```

因此：

- 群聊：`privateOwner=false`，persist 条件 false；
- 非号主私聊：false；
- 子 Agent：`!!recallAgent`，false；
- 号主私聊 + `trustedWords` 非空：true；
- 直接 `bridge_context` 工具调用：`options.trustedWords` 未传，`String('')` → false。

### C3. “普通私聊消息只因文本非空就触发持久化”是否成立

**不完全成立，但有真实边缘问题。** 条件是“号主私聊 + 文本非空 + 主题分类为 outfit”；不是所有非空消息。`contextTopicsFor` 会把“今天穿什么”“买红衣服”等归为 outfit。进入 `localCurrentPersonaState` 后，`sharedPersonaOutfit` 对没有明确换装语义的文本可能返回 `source:'unknown'`，但调用方仍会因 `persist=true` 写这个空状态。

只读实测（真实纯函数 `sharedPersonaOutfit`，不写文件）：

| 输入 | `stored` | 返回 | `JSON.stringify` 是否触发写 |
|---|---|---|---|
| `今天穿什么` | `null` | `{day:'2026-12-03',outfit:'',source:'unknown'}` | 是（`null` vs 对象） |
| `我今天买了红衣服` | `null` | 同上 | 是 |
| `换上红色衣服` | `null` | `{outfit:'红色衣服',source:'owner-request'}` | 是（预期） |
| `换成蓝色连衣裙` | `null` | `{outfit:'蓝色连衣裙',source:'owner-request'}` | 是（预期） |

**结论：** “今天穿什么”这类普通服装提问，在当日尚无已存状态时，会把 `{outfit:'',source:'unknown'}` 写进本地状态；这不符合“普通私聊消息不等于明确换装”的严格口径。现有 R7-05/R7-06 用 `sharedImpl` 桩替换了真实函数，R7-14 只测了“换上红色衣服”，因此没有覆盖这个空状态写入。

### C4. 模型生成内容是否可能触发持久化

两条路径：

1. **直接 `bridge_context` 工具**：L11476 未传 `trustedWords`，`persist=false`，模型参数无法打开写开关；这一点是安全的。
2. **历史兜底 `recent-confirmed-reply`**：`sharedPersonaOutfit` 会读取 `history` 中 `dir==='out'` 的模型回复；如果模型在回复里说了“红色衣服”，且当日 `stored` 缺失，`recent` 可成为 `source:'recent-confirmed-reply'`。`history` 来自本地聊天记录，包含模型自己的出站消息。也就是说，**模型生成内容可以经“历史兜底”反向写入服装状态**，即使 `trustedWords` 只用于打开 persist 开关。

这不是“模型直接传参写状态”，但仍是“模型生成内容影响持久化”。是否允许，需要龙娘按 R7 原意判定；本轮只记录。

### C5. `saveFeatures()` 失败与并发

`saveFeatures()` L7798-L7808：

```js
try { writeAtomic(...); return true; }
catch (error) { log('feature state save failed: ' + error.message); return false; }
```

`localCurrentPersonaState` 的写分支 L6244-L6246：

```js
if (persist && privateOwner) {
  const saved = saveFeatures();
  if (!saved) log('local persona outfit state persistence failed');
}
return value;
```

问题：

- `saveFeatures()` 返回 false 时只写日志，**调用方仍返回 value**；调用方无法区分“已持久化”与“仅内存已改”。
- 写盘失败后，`featureState` 内存值已经被改；同进程后续读取会看到新值，重启后丢失。这可能造成“当前显示已换装、重启回退”的错觉。
- `writeAtomic` 是同步写 + `renameSync`，没有 `await`；单进程内的同步段不会被其他 JS 任务插入。但**没有文件锁**；如果同一 `features.json` 被多个进程/实例同时写，仍有 last-writer-wins 和固定 `.tmp` 文件名碰撞的可能。本轮没有多进程/真实并发测试。
- `JSON.stringify(stored??null)===JSON.stringify(value??null)` 不是规范化深比较：键顺序不同、`undefined` 被省略、`NaN` 变 `null` 都可能造成多写或漏写。它只能作为“同序同构对象”的快速去重，不应被当作严格相等。

---

## D. 历史隔离与写盘可靠性

### D1. 历史隔离

`source/index.js` L6193-L6222：

- `parseAgentKey(chat.key)` 在 L6199 无条件执行，不再依赖 `agentIsolation.enabled`；
- 子 Agent 直接返回只读状态，不进入后续写逻辑；
- 历史过滤 L6216-L6220 增加 `r.chat===chat.key`；
- L6223-L6240 还按 `accountId`、`personaId`、`day`、`dir` 过滤；
- 群聊只使用当前群 `chat.key`，私聊只使用当前私聊 `chat.key`；
- `privateOwner` L6228 为 `chat.kind==='private' && chat.isOwner===true`，并作为 `owner` 传给 `sharedPersonaOutfit`。

结论：**历史读取按当前会话键隔离；状态本身按“账号 + 人设”共享，这是设计，不是跨会话历史泄漏。** 群聊/私聊不会读到别的聊天历史；子 Agent 无条件只读。

### D2. 历史隔离的边界

- `chat.key` 是精确字符串比较，不做前缀/模糊匹配；不会把 `private:123` 与 `private:1234` 混淆。
- `accountId` 过滤使用 `String(r.accountId||'')===String(accountId||'')`；缺失账号会归为 `''`，若历史行也缺失则可能同组，但这是同一默认账号语义。
- `personaId` 使用当前 `activePersona(chat.key).id`；子 Agent 在 `parseAgentKey` 处已经退出。
- 状态是共享的：群聊只读当前共享服装；号主私聊可写；这是 R7 的预期，不是“群聊写群聊专属状态”。

### D3. 写盘可靠性

| 检查 | 结论 | 证据 |
|---|---|---|
| 默认只读 | 是 | L6193 `persist=false` |
| 群聊不写 | 是（函数层） | L6240 `!persist||!privateOwner` 直接返回；群聊 `privateOwner=false` |
| 非号主私聊不写 | 是 | L6228 / L6240 |
| 子 Agent 不写 | 是 | L6199 早期只读返回 |
| 值不变不写 | 部分 | `JSON.stringify` 非规范化；同序同构可去重，键序/undefined/NaN 可能误判 |
| 写失败留日志 | 是 | L6245-L6246 |
| 写失败告知调用方 | **否** | `saveFeatures()` false 只日志；函数仍返回 value |
| 并发安全 | **未证明** | 同步写 + 无文件锁；单进程段内安全，跨进程不保证 |
| 真实磁盘验证 | **无** | 测试用 saveFeatures 桩，未写 `features.json` |

---

## E. 结论摘要

1. `connection` 是真实的 Cordis service；桌面 bridge 的 `inject` 正确；Cordis 依赖未满足时 bridge 不激活，因此服务实例先于 bridge 激活。
2. `requestRejection` 正常返回 401/403/undefined；异常由 bridge 强制 403；缺 connection/函数为 503；均 fail-closed。body 拒绝路径无监听器泄漏，但真实 socket 未压测。
3. 前端 `forget`/`clear`/`consolidate` 的旧 facts 刷新缺口是真实的；`search` 也会回退旧预览。最小修复是写操作后 `await load()`。
4. R7 的持久化门控在函数层正确，但“普通服装提问”可写空 `unknown` 状态；模型出站回复可经 `recent-confirmed-reply` 影响状态；`saveFeatures()` 失败不回传调用方；JSON 去重非规范化；无真实磁盘/并发验证。
5. 历史读取按 `chat.key`、账号、人设隔离；子 Agent 无条件只读；状态共享是设计。
