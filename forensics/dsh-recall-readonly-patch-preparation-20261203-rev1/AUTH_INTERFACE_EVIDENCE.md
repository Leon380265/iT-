# requestRejection 接口证据与可用性结论

## 1. 接口定义

`runtime/dsh-client-connection.src.rpc-host.ts`：

- L70：`export class HostConnectionService extends Service implements HostConnectionHandle`
- L92：`super(ctx, 'connection')`
- L122-L126：`requestRejection(request: ConnectionTrustRequest): ConnectionRequestRejection`
- L129-L137：`admit(request: ConnectionTrustRequest): PeerAdmission`
- L164-L167：`isTrusted`，调用 `isTrustedApiRequest`
- L198-L200：`authenticatedUrl`

`rpc.ts`：

- L97-L101：
  `ConnectionTrustRequest` 只有 `headers: Headers | Readonly<Record<string, string | readonly string[] | undefined>>`
- L104：
  `ConnectionRequestRejection = 401 | 403 | undefined`
- L205-L240：
  `HostConnectionHandle` 明确包含 `requestRejection(request: ConnectionTrustRequest): ConnectionRequestRejection`
- L62-L67：
  `ctx.connection` 被声明为 `HostConnectionHandle`

## 2. 七个问题的直接回答

| 问题 | 结论 | 证据 |
|---|---|---|
| HostConnectionHandle 是否公开 `requestRejection` | 是 | `rpc.ts` L205-L240；`rpc-host.ts` L122-L126 |
| bridge 上下文能否访问 `ctx.connection` | 类型上可以 | `rpc.ts` L62-L67；服务名 `connection` 在 `rpc-host.ts` L92 |
| bridge 是否依赖并保证 connection 先初始化 | **否，当前没有正式保证** | `index.js` L158 `inject=['sessionController']`；desktop/web profile bundle 顺序只是运行时证据 |
| Node IncomingMessage 是否符合 `ConnectionTrustRequest` | 是，结构兼容 | 接口只要求 `headers`；`IncomingMessage.headers` 为 `IncomingHttpHeaders`，值域兼容 |
| `requestRejection` 是否完成 Host/Origin 与 Cookie/API 会话认证 | 是 | `requestRejection` → `admit` → `isTrusted` + `browserAuth.isAuthenticated` + `authenticateApi` |
| 认证失败能否在 body/`featureAction`/`memoryHub` 前返回 | 是 | 同步方法，只需 `req.headers`；可放在 L9017/L9018/L9012 之前 |
| 能否直接复用，不新增 `verifyBrowserRequest` | 是，但需补 `connection` 依赖 | 直接调用 `ctx.connection.requestRejection(req)`；不暴露 `BrowserAuth`、不建第二套 token |

## 3. 认证顺序

`requestRejection` 调用 `admit`：

1. `isTrusted(request)`：Host 必须是 loopback、bind address 或 trustedHosts；拒绝 `Sec-Fetch-Site: cross-site`；有 Origin 时必须同 authority。失败返回 **403**。
2. 服务已 dispose：返回 **401**。
3. `browserAuth.isAuthenticated(request, secure)`：校验 authority-bound 签名浏览器 cookie；成功返回共享 `browserPeer`。
4. 否则 `browserAuth.authenticateApi(request, secure)`：校验 API 会话并找 live Peer；失败返回 **401**。

因此它同时覆盖 Host/Origin 信任与浏览器 cookie/API 会话认证，与 `/api` 的 admission 逻辑同源。

## 4. 接入约束

- 正式复用必须让 bridge 依赖 `connection`：`export const inject = ['connection','sessionController']`，或请求时 `ctx.get('connection')` 并对 undefined fail-closed。
- 在 `/im-bridge/features` exact 路由，认证应放在 `featureSnapshot()` 之前。
- 在 `/im-bridge/features/*`，认证应放在 L9014 method 检查、L9015 Origin 检查之后，L9017 读取 body 之前。
- 不建议把 launch token 逐请求传递；cookie 已能同源携带，`requestRejection` 可直接验证。
- 不需要新增 `verifyBrowserRequest`；上一版该建议撤回。

## 5. 调用路径

```text
/im-bridge/features 或 /im-bridge/features/*
  -> ctx.connection.requestRejection(req)
  -> HostConnectionService.requestRejection (rpc-host.ts L122-L126)
  -> admit (L129-L137)
     -> isTrusted (L164-L167)
        -> isTrustedApiRequest (api-request-trust.ts L121-L151)
     -> browserAuth.isAuthenticated (browser-auth.ts L356-L358)
     -> browserAuth.authenticateApi (browser-auth.ts L366-L369)
  -> 401/403 或 undefined
```

认证在 handler 最前面执行时，尚未读取 body，也没有进入 `featureAction` 或 `memoryHub`。

## 6. 不能确认的事项

- 未启动服务做 live HTTP 测试，401/403 响应体未实测。
- `ctx.connection` 在当前运行时的初始化顺序未通过 `inject` 保证；profile bundle 顺序只是部署证据。
- `rpc.ts` 来自 `app.asar`，不是固定 commit 源码。
