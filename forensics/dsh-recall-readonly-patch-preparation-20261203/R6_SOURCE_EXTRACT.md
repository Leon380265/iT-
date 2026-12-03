# R6 源码提取：面板 memory-hub 的访问与写入边界

**固定 commit：** `3b81457377f9c8e61c0829c21dc3894cc0660b13`  
**固定源码：** `dsh-recall-readonly-round2-audit-20261203/source/index.js`（978,507 B，SHA256 `FD3059005FC7FDEFDD30240F16B41068E48D4E04E06F63509A347FF55BF000D7`，12,294 行）；`.../memory-hub.js`（39,066 B，SHA256 `F194C5D860870958C1429AD038A449F1124DBDC1CF8A7CE7D9BD3ED4CFA06887`，311 行）；`.../bridge-features.js`（34,739 B，SHA256 `6DAA820BF94513A12ED21A32D61342DED173E312F6A4F21E80519E32D2BAFDB7`，310 行）。  
**运行时证据：** 不在固定 commit 中；来自本机 `app.asar`，见 `runtime/` 与 `SOURCE_HASHES.csv` 的 `runtime-app-asar` 行。  
**版本边界：** 同一 commit 另有 `deepseek-sandbox-review-20261202/source-code/src/index.js`（978,576 B，SHA256 `511A9ABF02EB9682F7DA00C7690FB93DDAAD7D2C55EA88433183516A6D53AF33`），与第二轮审查包的 `source/index.js` 相差 69 B；本包未使用该副本。

## 1. 完整源码范围

| 文件 | 提取范围 | 相关函数 |
|---|---|---|
| `source/index.js` | 全文 L1-L12294 | `featureAction`、`registerFeatureRoutes`、`featureSnapshot`、`panelOperationKey`、`recordsAllowed` |
| `source/memory-hub.js` | 全文 L1-L311 | `hubScope`、`save`、`documents`、`recall`、`snapshot` |
| `source/bridge-features.js` | 全文 L1-L310 | `chatKeyValid` |
| `runtime/dsh-host-webserver.src.index.ts` | 全文 L1-L743 | `WebServer.Config`、`register`、`[Service.init]` / listen |
| `runtime/dsh-client-connection.src.rpc-host.ts` | 全文 L1-L412 | `HostConnectionService.admit`、`isTrusted`、`authenticatedUrl` |
| `runtime/dsh-client-connection.src.browser-auth.ts` | 全文 L1-L394 | launch token、cookie 签发/校验、`authenticatedUrl` |
| `runtime/dsh-client-connection.src.api-request-trust.ts` | 全文 L1-L176 | Host/Origin/`Sec-Fetch-Site` 信任判断 |
| `runtime/dsh-desktop-host.lib.index.js` | 全文 L1-L539 | 桌面启动参数、应用 URL |
| `runtime/dsh-web-app.cordis.patch.yml` | 全文 L1-L620 | `webserver` / `web-runtime` 配置段 |

## 2. 函数行号地图

| 函数/对象 | 文件 | 行号 | 说明 |
|---|---|---|---|
| `registerFeatureRoutes` | `index.js` | L9009-L9020 | 注册 `/im-bridge/features` 与 `/im-bridge/features/*` |
| `/im-bridge/features` exact 路由 | `index.js` | L9012 | 无 method、无 Origin、无认证；直接 `featureSnapshot()` |
| `/im-bridge/features/*` 注册循环 | `index.js` | L9013 | 27 个 route 共用同一 handler |
| POST 限制 | `index.js` | L9014 | 只允许 POST |
| Origin 检查 | `index.js` | L9015 | 仅当 `Origin` 存在时比较 host；缺失即放行 |
| 读取 body | `index.js` | L9017 | 认证若放在后面，body 已被读取 |
| `featureAction` 调用 | `index.js` | L9018 | 解析 JSON 后进入业务 |
| `featureAction` | `index.js` | L8839-L9008 | 面板所有 feature 路由的业务分发 |
| memory-hub 分支 | `index.js` | L8968-L8975 | key 校验、search、snapshot 返回 |
| `featureSnapshot` | `index.js` | L8646-L8648 | 包含 `memoryHub.snapshot(...)`、`memories`、`profiles`、`outbox` 等 |
| `panelOperationKey` | `index.js` | L1417-L1420 | 非空 key 校验；空 key 选第一个号主私聊 |
| `recordsAllowed` | `index.js` | L2847-L2850 | 只查 private/group 白名单，不查调用者身份 |
| `chatKeyValid` | `bridge-features.js` | L8 | `/^(private|group):\d{5,20}$/` |
| `hubScope` | `memory-hub.js` | L36 | `hash([accountId,key])` |
| `hubDir` | `index.js` | L10995 | `dirname(memoryFile)/memory-hub` |
| `createMemoryHub storage` | `index.js` | L11717 | `read/write/list` 注入，write 走 `writeAtomic` |
| `save` | `memory-hub.js` | L58 | 写 `hubScope(d.meta)+'.json'` |
| `documents` | `memory-hub.js` | L69-L77 | 扫描同账号允许范围 |
| `recall` | `memory-hub.js` | L128-L158 | 默认 `readOnly=false` |
| `lastRecall` 写点 | `memory-hub.js` | L156 | `!readOnly` 时写并 `save(d)` |
| `snapshot` | `memory-hub.js` | L304-L307 | 返回 facts、diaries、lastRecall 等 |
| `WebServer.Config` | `dsh-host-webserver.src.index.ts` | L357-L376 | host/port 必填，拒绝通配 |
| `WebServer.register` | 同上 | L445-L452 | exact/prefix 表注册，无认证逻辑 |
| `WebServer.[Service.init]` / listen | 同上 | L528-L644；实际 listen L621 | 绑定 `config.port/config.host` |
| `HostConnectionService.admit` | `dsh-client-connection.src.rpc-host.ts` | L129-L137 | `/api` 的 Host/Origin + cookie/API token 认证 |
| `HostConnectionService.isTrusted` | 同上 | L164-L166 | 仅 `/api` 调用链使用 |
| `authenticatedUrl` | 同上 | L198-L200 | 给应用 URL 加 launch token |
| `BrowserAuth.authenticatedUrl` | `dsh-client-connection.src.browser-auth.ts` | L244-L248 | `?token=launchToken` |
| `BrowserAuth.authorizeIndex` | 同上 | L263-L305 | 校验 token，签发 cookie，303 到 `./` |
| `BrowserAuth.isAuthenticated` | 同上 | L356-L358 | 校验浏览器 cookie |
| `BrowserAuth.authenticateApi` | 同上 | L366-L369 | 仅接受 API cookie（version 2） |
| desktop webServer 启动 | `dsh-desktop-host.lib.index.js` | L364-L369 | `--host 127.0.0.1 --port 0` |
| desktop 应用 URL | 同上 | L515-L519 | `authenticatedUrl(...)` 后交给前端 |
| webserver 配置 | `dsh-web-app.cordis.patch.yml` | L183-L188 | 默认 `127.0.0.1:3080` |

## 3. 路由与认证事实

### 3.1 两个入口，不是一条

`registerFeatureRoutes` 实际注册了两类入口：

1. `L9012`：`/im-bridge/features`，exact，直接返回 `featureSnapshot()`，**没有 method 检查、没有 Origin 检查、没有认证**。
2. `L9013`：`/im-bridge/features/<route>`，exact，27 个 route 共用 handler；只有 POST、可选 Origin 检查，没有 cookie/token/CSRF/owner 校验。

因此 R6 不能只看 memory-hub 子路由。`/im-bridge/features` 是一个更大的未认证读入口，`featureSnapshot` 里包含：

- `memoryHub: memoryHub?.snapshot(hubMeta(panelOperationKey('')))`
- `memories`（全部 normalized memory）
- `profiles`、`outbox`、`inbox`、`audits`、`knownChats` 等

这意味着即使把 memory-hub 子路由锁死，`GET /im-bridge/features` 仍然能取到 owner 默认 key 的 memory snapshot。

### 3.2 子路由的检查顺序

`/im-bridge/features/*` 的处理顺序是：

1. `req.method !== 'POST'` → 405（L9014）。
2. `Origin` 存在时比较 `origin.host` 与 `req.headers.host`；不匹配 → 403；Origin 缺失 → 放行（L9015）。
3. `rememberEndpoint(req)`（当前空实现）。
4. 读取 body，超过 64 KiB（backup/bilibili 为 48 MiB）→ 413（L9017）。
5. `featureAction(route, JSON.parse(body||'{}'))`（L9018）。

**没有任何认证步骤。** 认证如果加在第 4 步之后，body 已经被读取；要满足“认证失败在读取 body、访问 memoryHub 之前拒绝”，必须插在第 1/2 步之后、第 4 步之前。

### 3.3 WebServer 本身没有认证

`WebServer.register()` 只做路由表插入和重复检查（L445-L452），没有 cookie/Host/Origin 校验。`WebServer.[Service.init]` 只负责创建 server、绑定 `config.host/config.port` 和清理连接（L528-L644，listen L621）。

`WebServer.Config` 要求具体 IP，拒绝 `0.0.0.0`/`::`（L357-L376）。桌面固定回环随机端口；web profile 默认 `127.0.0.1:3080`。因此网络风险取决于部署绑定，而不是 WebServer 默认。

### 3.4 `/api` 认证为什么不覆盖 `/im-bridge`

`HostConnectionService.admit`（L129-L137）做：

- `isTrusted(request)`：Host/Origin/`Sec-Fetch-Site` fence；
- `browserAuth.isAuthenticated(request, secure)`：浏览器 cookie；
- `browserAuth.authenticateApi(request, secure)`：API cookie → PeerId。

`authenticatedUrl`（L198-L200）只给应用 URL 加 launch token。`/im-bridge` 走的是 `ctx.get('webServer').register()` 的 handler，不经过 `HostConnectionService.fetch()` 或 `admit()`，所以这套认证完全不覆盖它。

## 4. key 与写入范围

- `body.key` 可自由填写，但必须 `chatKeyValid` 且 `recordsAllowed`；不能是 `agent:`。
- `panelOperationKey` 非空时只校验白名单；空时选第一个可记录号主私聊。它不是身份认证。
- `recordsAllowed` 只判断 private/group ID 是否在 `effectiveUsers()` / `configuredGroups()`，不判断“调用者是不是该 key 的号主”。
- `recall` 默认 `readOnly=false`；面板 search 在 L8970 没有传 `readOnly`，因此 L156 写 `lastRecall` 并 `save(d)`。
- `save` 只写当前 key 的 `hubScope(accountId,key).json`；不跨 key 写。
- 不修改 memory 正文、facts、views、source rows、索引或人格；但会重写当前 key 的完整 state 文件。
- `snapshot` 返回 `facts`、`diaries`、`lastRecall`、`maintenance` 等；`localOwner` 还会扩大 diaries 范围。面板 search 目前无条件带上 snapshot。

## 5. 认证设计要点（不写补丁）

### A. 面板路由如何取得 launch token 或 owner-session

- 桌面启动时，`dsh-desktop-host` 通过 `authenticatedUrl()` 取得带 `?token=<process launch token>` 的应用 URL（L515）。
- 浏览器打开该 URL 后，`BrowserAuth.authorizeIndex` 校验 token，签发 authority-bound 的签名 cookie，303 到 `./`（L263-L305）。
- 该 cookie 是 `HttpOnly; SameSite=Strict; Path=/`，同源请求会自动携带（L138）。
- `/im-bridge/features/*` 当前不读取 cookie，也没有 owner-session 参数。`body.key` 只是被选中的会话，不是调用者身份。

### B. 当前桌面端 token 能否安全传到 memory-hub

- **cookie 可以**：同源 `/im-bridge` 请求会自动带 cookie，且 JS 读不到（HttpOnly）。服务端可以用 `BrowserAuth.isAuthenticated` 校验。
- **launch token 不建议**：它是进程级启动 token，放进每个 feature URL 会进入历史/日志/Referer，泄漏面大；它只适合 index/connect 的一次性交换。
- 当前桥接层拿不到 `BrowserAuth`：`HostConnectionService` 的 `browserAuth` 是 private，且 `/im-bridge` 不经过 `admit()`。所以“能安全传”不等于“当前能安全验”。

### C. 最小新增认证放在哪一层

优先级从低改动到高改动：

1. **桥接 feature 路由统一入口（推荐）**：在 `registerFeatureRoutes` 的 handler 最前面调用宿主新增的 `verifyBrowserRequest(req)`；该方法是 `isTrustedApiRequest` + `BrowserAuth.isAuthenticated` 的薄封装。这样不改 WebServer、不改 connection.fetch，也不引入新 token 存储。
2. **WebServer 前缀中间件**：给 `/im-bridge/features` 加统一前缀拦截；需要 WebServer 支持 handler 前置链，改动比方案 1 大。
3. **把 feature 路由搬到 `connection.fetch`**：直接复用 `admit()`，但会改变路由归属和前端调用路径，不是最小补丁。

方案 1 还需要宿主暴露一个只读验证方法，或把 `BrowserAuth` 作为 service 提供给桥接层；不能靠 `body.key` 或 Origin 冒充认证。

### D. 认证失败能否在读取 body、访问 memoryHub 之前拒绝

可以。把认证放在 L9015 之后、L9017 之前：

- 失败直接 `jsonResponse(res,401/403,...)`；
- `req.resume()` 丢弃剩余 body，或 `req.destroy()`；
- 不进入 L9017 的 body 累加，不调用 L9018 的 `featureAction`。

对 `/im-bridge/features` L9012，也要在调用 `featureSnapshot()` 之前拒绝，不能只保护子路由。

### E. 面板 search 能否只返回 search result

可以。当前 L8975 对所有 action 返回：

```js
{ ok:true, result, memoryHub: memoryHub.snapshot(m) }
```

最小改法是 search 分支只返回：

```js
{ ok:true, result }
```

需要 `lastRecall` 元数据时显式返回 `lastRecall`，不要顺带完整 snapshot。若面板确实要 snapshot，应只在认证后的 `action:'snapshot'` 返回，并裁剪 facts/diaries 字段。

### F. 其他 feature 路由是否共用注册入口，修认证会不会影响其他功能

- 27 个子路由共用 L9013 的同一个 handler；在 handler 最前面加认证会影响全部面板 feature（qzone、bilibili、companion、music、calendar、backup 等）。
- `/im-bridge/features` L9012 是同一函数内单独注册的 exact 路由；不保护它，会留下未认证的 `featureSnapshot`。
- `createMobileEndpoint` 的 phone 通道走 `featureAction('phone',...)`，不是这条 web 路由；不要误以为它自动受保护。
- 若担心兼容性，可以只对 `route==='memory-hub'` 和 `/im-bridge/features` 加认证，其他 route 保持现状；但这不是完整的面板认证修复。

## 6. 证据缺口

- 固定 commit 不含 WebServer/HostConnection/desktop/web-app 源码；这些是本机 `app.asar` 的运行时实现，不能声称是 commit 内文件。
- 没有启动服务，没有实际发请求验证 cookie 是否被前端 `fetch` 携带；这是代码路径推断，不是运行时观测。
- `authenticatedUrl` 的 launch token 是否在应用内被保留/传递，取决于前端；本次只确认了宿主生成 URL 和签发 cookie 的代码。
- `featureSnapshot` 的具体字段会随 settings 变化；本次只按源码结构和可空分支判断，不读取真实 `features.json`。

## 7. 结论

- R6 的认证缺口是**两个入口**：`/im-bridge/features` 和 `/im-bridge/features/*`。
- 当前有可用的浏览器 cookie 认证材料，但没有桥接层验证入口。
- 最小修复应在 `registerFeatureRoutes` 的 handler 前置统一验证，且在 body 读取之前 fail-closed。
- search 不应返回完整 snapshot；`/features` 更不应在未认证时返回 `featureSnapshot`。
- 本轮只提取源码，不生成补丁。


