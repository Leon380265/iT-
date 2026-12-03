# AUTH_FLOW：面板 feature 路由的认证现状与最小接入点

**固定 commit：** `3b81457377f9c8e61c0829c21dc3894cc0660b13`  
**桥接源码：** `source/index.js`、`source/memory-hub.js`、`source/bridge-features.js`  
**运行时源码：** `runtime/dsh-host-webserver.src.index.ts`、`dsh-client-connection.src.rpc-host.ts`、`dsh-client-connection.src.browser-auth.ts`、`dsh-client-connection.src.api-request-trust.ts`、`dsh-desktop-host.lib.index.js`、`dsh-web-app.cordis.patch.yml`

## 1. 当前认证链路

```text
桌面 daemon
  -> 启动 webServer: --host 127.0.0.1 --port 0
  -> WebServer 绑定随机回环端口
  -> desktop host 用 ctx.connection.authenticatedUrl(baseUrl) 生成应用 URL
     baseUrl = http://127.0.0.1:<实际端口>
     authenticatedUrl 加 ?token=<process launch token>
  -> 浏览器打开带 token 的 URL
  -> BrowserAuth.authorizeIndex 校验 token
     成功: Set-Cookie dsh-auth-<authority-hash>=<signed payload>
           HttpOnly; SameSite=Strict; Path=/; Max-Age/Expires
           303 Location: ./
     失败: 401
  -> 前端后续请求带 cookie（同源自动携带）
  -> 面板请求 /im-bridge/features/memory-hub
     当前 handler: 只检查 POST + 可选 Origin
     不读取 cookie、不校验 token、不校验 owner
```

### 1.1 launch token 的生成与位置

- `BrowserAuth` 构造函数用 `processLaunchToken(processOwner)` 生成/复用进程级 token（`browser-auth.ts` L61-L66、L206-L215）。
- `authenticatedUrl(baseUrl)` 把 token 放进 query：`?token=<launchToken>`（L244-L248）。
- 桌面 host 在 `dsh-desktop-host.lib.index.js` L515 调用 `ctx.connection.authenticatedUrl(...)`，把 URL 交给前端。
- `authorizeIndex` 只接受 `GET /`、恰好一个 `token`、authority 匹配、token 匹配；成功后签发 cookie 并 303 到 `./`（L263-L305）。

### 1.2 cookie 的属性

`sessionCookie()` L138 生成：

```text
Max-Age=...; Path=/; Expires=...; HttpOnly; SameSite=Strict
```

TLS 时追加 `Secure`。cookie 按 authority 命名，签名密钥是本次激活的 `secret`；`isAuthenticated` 校验 authority、签名、有效期（L356-L358、L371-L383）。

### 1.3 `/api` 的认证边界

`HostConnectionService.admit()` L129-L137：

1. `isTrusted(request)`：`isTrustedApiRequest` 的 Host/Origin/`Sec-Fetch-Site` fence（L164-L166）。
2. `browserAuth.isAuthenticated` → browser cookie → `browserPeer`。
3. `browserAuth.authenticateApi` → API cookie（version 2）→ PeerId。

这套认证只覆盖 `connection.fetch()` 的 `/api` 路由。`/im-bridge/features/*` 是 `ctx.get('webServer').register()` 的 exact 路由，不经过 `admit()`，所以**不继承**这套认证。

## 2. 直接回答 A-F

### A. 面板路由如何取得 launch token 或 owner-session

- **launch token**：桌面 host 生成带 `?token=` 的应用 URL（L515）；只用于 index/connect 交换。`/im-bridge/features/*` 的 URL 里没有 token，handler 也不读取。
- **owner-session**：当前没有。浏览器 cookie 只有 `authority/issuedAt/expiresAt`（browser cookie version 1），没有 owner 身份；API cookie version 2 只用于 `/api` PeerId，不覆盖 `/im-bridge`。
- `body.key` 是“选择哪个 private/group 会话”，不是“调用者是谁”。`panelOperationKey('')` 只是默认选号主私聊。

### B. 当前桌面端认证 token 能否安全地传到 `/im-bridge/features/memory-hub`

- **cookie 可以安全到达**：同源请求自动携带 `HttpOnly; SameSite=Strict` cookie；JS 读不到，适合服务端校验。
- **launch token 不建议逐请求传递**：进程级 token 放进每个 feature URL 会进入历史、日志、Referer；它本来只用于一次性的 index/connect 交换。
- **当前不能直接验证**：桥接层没有 `BrowserAuth` 的公开入口，`HostConnectionService` 的 `browserAuth` 是 private，`/im-bridge` 又不走 `admit()`。所以“token 能到”不等于“现在能验”。

### C. 如果不能直接复用现有认证，最小新增认证机制应该放在哪一层

**推荐：桥接 feature 路由的统一入口。**

在 `registerFeatureRoutes` 里，对 `/im-bridge/features` 和 `/im-bridge/features/*` 的 handler 最前面调用一个宿主提供的薄验证方法：

```text
verifyBrowserRequest(req)
  -> isTrustedApiRequest(req, trustedHosts, bindHost, protocol)
  -> browserAuth.isAuthenticated(req, secure)
  -> true/false
```

这个方法的实现可以放在 `dsh-client-connection`，只暴露“验证”不暴露 token；桥接层不保存 secret，也不新建会话存储。

为什么不是别的层：

- **WebServer 层**：`register()` 只存路由，没有前后置链；要做通用中间件，改动比桥接入口大。
- **connection.fetch 层**：最完整，但要把 `/im-bridge` 路由迁到 connection 的 fetch 体系，改动大，不是最小补丁。
- **桥接层自建 token**：需要新增生成、注入、轮换、存储，反而扩大攻击面。

### D. 认证失败时，路由能否在读取 body、访问 memoryHub 之前拒绝

可以，而且必须这样做。当前顺序：

1. L9014 method；
2. L9015 Origin；
3. L9016 `rememberEndpoint`；
4. L9017 读 body；
5. L9018 `featureAction`。

认证应插在第 2 步和第 4 步之间：

- 失败：`jsonResponse(res,401/403,...)`，`req.resume()` 丢弃剩余 body（或 `req.destroy()`），直接 return。
- 不进入 L9017，不调用 L9018，不触碰 `memoryHub`。
- 对 L9012 的 `/im-bridge/features`，要在 `featureSnapshot()` 之前拒绝；该路由当前连 method 都不检查，不能漏掉。

### E. 面板 search 是否可以只返回必要的 search result，不返回完整 snapshot

可以。当前 L8975 对所有 memory-hub action 返回：

```text
{ ok:true, result, memoryHub: memoryHub.snapshot(m) }
```

`snapshot` 包含 facts、diaries、lastRecall 等；search 不需要。最小改法是 search 分支只返回 `{ok:true,result}`，需要 `lastRecall` 时显式带 `lastRecall` 元数据。若面板确实需要 snapshot，应只在认证后的 `action:'snapshot'` 返回，并裁剪字段。

### F. 面板其他 feature 路由是否共用同一个注册入口，修复认证会不会影响其他功能

- **子路由共用**：L9013 的 27 个 route 共用同一个 handler。在 handler 最前面加认证会影响全部子路由（qzone、bilibili、companion、singing、music、memory-hub、phone、persona-growth、sharing、learning、calendar、companion-state、memory、profile、reliability、retry、inbox-retry、withdraw、regenerate、correction、backup-export、backup-preview、backup-restore 等）。
- **`/im-bridge/features` 是单独注册**：L9012，同样在这个函数里；它返回 `featureSnapshot()`，包含 `memoryHub.snapshot(...)`、`memories`、`profiles`、`outbox` 等。只保护子路由会留下这个更大的未认证入口。
- **phone 通道不同**：`createMobileEndpoint` 的 `act:body=>featureAction('phone',body)` 不是 `/im-bridge/features/*` web 路由；不要假设它受同一个 handler 保护。
- 若担心兼容性，可以只对 `memory-hub` 和 `/im-bridge/features` 加认证；但这是“局部修补”，不是完整的面板认证修复。

## 3. 关键风险

### 3.1 未认证的 `/im-bridge/features`

`L9012`：

```js
ctx.effect(()=>server.register({
  kind:'exact',
  path:'/im-bridge/features',
  handler:(req,res)=>{ rememberEndpoint(req); jsonResponse(res,200,featureSnapshot()); }
}));
```

没有 method 检查、没有 Origin 检查、没有认证。`featureSnapshot()` L8646-L8648 中的敏感面包括：

- `memoryHub: memoryHub?.snapshot(hubMeta(panelOperationKey('')))`
- `memories`：全部 normalized memory
- `profiles`、`outbox`、`inbox`、`audits`、`knownChats`
- `soulByChat`、`personaImages` 等

这不是 R6 子路由的“search 写 lastRecall”问题，而是**未认证读取 owner 默认 key 的 memory snapshot**。修复认证必须覆盖它。

### 3.2 未认证的 `/im-bridge/features/memory-hub`

- 只允许 POST；Origin 缺失直接放行；无 cookie/token/CSRF/owner。
- `body.key` 可指定任意白名单 private/group；没有“调用者必须是号主”校验。
- search 未传 `readOnly`，写 `lastRecall`；同时返回 `snapshot`。
- 桌面回环为中风险；非回环绑定/端口映射为高风险。

### 3.3 认证与 owner 语义的差别

即使加上浏览器 cookie 认证，它证明“同一个浏览器会话”，不证明“号主本人”。如果补丁要求“只有号主能看 owner 默认 key 的 snapshot”，还需要：

- 显式 owner 标志（settings.owners/当前号主），或
- 把 `body.key` 限制为当前 owner 私聊，或
- 给 API/feature 路由单独的 owner-session 声明。

当前浏览器 cookie 没有 owner 字段；不要把它当成 owner-session。

## 4. 最小修复的边界建议（仅供龙娘编写补丁）

1. **保护两个入口**：`/im-bridge/features` 和 `/im-bridge/features/*`。
2. **认证前置**：method/Origin 之后、body 读取之前；fail-closed。
3. **复用现有 cookie**：新增宿主 `verifyBrowserRequest`，内部用 `isTrustedApiRequest` + `BrowserAuth.isAuthenticated`。
4. **search 去 snapshot**：search 只返回 result；snapshot 单独、认证后、裁剪。
5. **scope 明确**：若只修 memory-hub，至少同时封 `/features`；否则“修了子路由，主入口还在漏”。
6. **兼容性**：若全量保护 27 个 feature 路由，需要回归面板所有功能；可先按 route 白名单灰度，但不要把“只保护 memory-hub”当成完整修复。

## 5. 证据缺口

- 未启动 DSH，未实际请求 `/im-bridge/features` 或 `/im-bridge/features/memory-hub`。
- 未验证前端 fetch 是否带 `credentials`；同源默认应带 cookie，但没有运行时抓包。
- 未验证 `authenticatedUrl` 的 token 是否被前端保留到 feature 请求；从代码看 feature URL 没有 token。
- 未读取真实 `features.json`，`featureSnapshot` 的实际字段值未知。
- 运行时源码不在固定 commit；来源见 `SOURCE_HASHES.csv`。

## 6. 结论

- 当前认证材料存在（launch token + 签名 cookie），但 `/im-bridge` 路由完全没使用。
- 最小认证应放在桥接 feature 路由统一入口，并同时覆盖 `/im-bridge/features` 与 `/im-bridge/features/*`。
- 认证必须在 body 读取和 `featureAction` 之前完成。
- search 不需要完整 snapshot；`/features` 的未认证 snapshot 是更大的缺口。
- 本轮只提取源码，不生成补丁。

