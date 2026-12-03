# CONNECTION_AUTH_AUDIT（connection 注入与 requestRejection 风险）

## 0. 审查边界

- 本阶段只读源码与 DSH 宿主 asar 文本；不启动/停止服务，不向生产 `/im-bridge/features` 发请求，不读取真实记忆。
- 被测候选：`index.js` 981,561 B / `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862`。
- 生产基线：`index.js` 978,578 B / `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A`。
- 宿主：`C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\resources\app.asar`，版本 `0.2.2-rc.5`。

## 1. 具体源码位置

### 1.1 候选 `index.js`

- `rejectFeatureRequest(req,res)`：第 **9099-9127** 行。
- `const connection = ctx.connection;`：第 **9100** 行。
- 缺少服务或方法：第 **9101-9107** 行，返回 **503**，错误 `认证服务不可用，已拒绝访问`。
- 调用宿主：第 **9110** 行 `connection.requestRejection(req)`。
- 异常 fail-closed：第 **9111-9115** 行，记录日志后把 rejection 设为 **403**。
- 401/403 响应：第 **9116-9125** 行；401 文案 `需要通过已登录的桌面端访问`，403 文案 `当前请求未获授权`。
- `/im-bridge/features` 路由：第 **9132-9140** 行；第 **9136** 行调用 `rejectFeatureRequest`。
- `features/*` 子路由：第 **9141-9148** 行；第 **9142** 行在 method/origin 检查前调用 `rejectFeatureRequest`。

源码摘录：

```js
9099: function rejectFeatureRequest(req, res) {
9100:   const connection = ctx.connection;
9101:   if (!connection || typeof connection.requestRejection !== 'function') {
9102:     req.resume?.();
9103:     jsonResponse(res, 503, {
9104:       error: '认证服务不可用，已拒绝访问'
9105:     });
9106:     return true;
9107:   }
9108:   let rejection;
9109:   try {
9110:     rejection = connection.requestRejection(req);
9111:   } catch (error) {
9112:     log('feature authentication failed closed: ' +
9113:       String(error?.message || error).slice(0, 180));
9114:     rejection = 403;
9115:   }
9116:   if (rejection !== undefined) {
9117:     const status = rejection === 401 ? 401 : 403;
9118:     req.resume?.();
9119:     jsonResponse(res, status, {
9120:       error: status === 401
9121:         ? '需要通过已登录的桌面端访问'
9122:         : '当前请求未获授权'
9123:     });
9124:     return true;
9125:   }
9126:   return false;
9127: }
```

### 1.2 生产旧版

生产 `index.js` 中：

- `requestRejection`：0 次
- `rejectFeatureRequest`：0 次
- `ctx.connection`：0 次

因此认证包装是候选新增，不是生产旧版已有行为。

## 2. 依赖模块与调用链

候选没有新增 npm 依赖，也没有新增第四文件。认证能力来自 DSH 宿主的 `connection` 服务：

```text
webServer exact route /im-bridge/features
  -> route handler
    -> rejectFeatureRequest(req,res)
      -> ctx.connection                         （Cordis Context 服务解析）
        -> ConnectionService.requestRejection(req)
          -> ConnectionService.admit(req)
            -> isTrusted(req)                   （Host/Origin fence；失败 403）
            -> disposed ? 401 : 继续
            -> browserAuth.isAuthenticated(req, secure) -> peer
            -> browserAuth.authenticateApi(req, secure) -> peer 或 401
```

### 2.1 `ctx.connection` 的上下文机制

DSH asar 的 Cordis `Context` 说明：

```text
A context is a proxy: normal property reads go through the service resolver,
while extend(), isolate(), and intercept() create scoped child contexts...
```

位置：`app.asar` 第 **331313-331318** 行。

因此候选使用 `ctx.connection` 不是本地 import，而是通过 Cordis 上下文代理读取宿主服务。官方宿主代码也使用 `ctx.get("connection")`（例如 `app.asar:369968`、`app.asar:469031` 附近的 fetch 服务）。`ctx.connection` 与 `ctx.get("connection")` 的目标服务相同；前者依赖 Context 代理属性读取。

### 2.2 宿主 `requestRejection`

`app.asar` 第 **469036-469049** 行：

```text
/** Apply the Host/Origin fence and require an authenticated live Peer. */
requestRejection(request) {
  const admission = this.admit(request);
  return "rejection" in admission ? admission.rejection : void 0;
}
/** Browser requests share an owner Peer; API HTTP does not depend on an attached socket. */
admit(request) {
  if (!this.isTrusted(request)) return { rejection: 403 };
  if (this.disposed) return { rejection: 401 };
  const secure = this.owner.get("webServer")?.protocol === "https:";
  if (this.browserAuth.isAuthenticated(request, secure)) return { peer: this.browserPeer };
  const id = this.browserAuth.authenticateApi(request, secure);
  const record = id === void 0 ? void 0 : this.peers.get(id);
  return record === void 0 ? { rejection: 401 } : { peer: record.peer };
}
```

`isTrusted` 第 **469077-469079** 行：

```text
isTrusted(request) {
  const carrier = this.owner.get("webServer");
  return isTrustedApiRequest(request, this.trustedHosts, carrier?.host, carrier?.protocol ?? "http:");
}
```

宿主文档对 `connection` 服务的描述（open-in-app 模块）：

```text
Every route asks the composition's `connection` service for a rejection first
(`requestRejection`): its Host/Origin fence defeats DNS rebinding and cross-site
calls, and its browser authentication (the login-token cookie) gates every caller...
```

位置：`app.asar` 第 **1608426-1608454** 行。

### 2.3 候选的映射

| 宿主返回 | 候选行为 | 结果 |
|---|---|---|
| `undefined` | 不拦截 | 请求继续；宿主认为已认证 |
| `401` | 401 + `需要通过已登录的桌面端访问` | 拒绝 |
| `403` | 403 + `当前请求未获授权` | 拒绝 |
| 抛异常 | 记录日志，按 403 拒绝 | fail-closed |
| `connection` 缺失/无方法 | 503 + `认证服务不可用，已拒绝访问` | fail-closed |

认证检查发生在 method 检查和 origin 检查之前（`9142` 先于 `9143-9144`），未认证请求不会进入 `featureAction`。

## 3. 已有静态证据

- 候选源码位置与行号：本文件第 1 节。
- 生产旧版无认证符号：第 1.2 节。
- Cordis Context 代理：`app.asar:331313-331318`。
- `ConnectionService.requestRejection` / `admit`：`app.asar:469036-469049`。
- `isTrusted` / Host/Origin fence：`app.asar:469077-469079`。
- 宿主 `connection` 服务文档：`app.asar:1608426-1608454`。
- 第十一阶段 103 项测试结果：`evidence/ROUND11_RESULTS.json`。
- 第十一阶段测试代码检索：`requestRejection`、`rejectFeatureRequest`、401、403、认证、connection 在 `run-tests.mjs` 与 `ROUND11_RESULTS.json` 中没有命中；103 项测试没有覆盖认证路径。

## 4. 尚未完成的真实宿主测试

以下均**未执行**：

1. 没有启动独立 DSH 宿主加载候选三文件。
2. 没有向真实 `/im-bridge/features` 发未认证/已认证请求。
3. 没有验证 `ctx.connection` 在真实插件上下文中是否被解析为宿主 `ConnectionService`。
4. 没有验证浏览器登录 Cookie/API credential 的实际认证结果。
5. 没有验证 401/403 响应是否会误伤正常桌面端。
6. 没有验证 `requestRejection` 抛异常时的真实日志与连接行为。

当前只能证明：

- 源码确实新增了 `ctx.connection` 读取和 `requestRejection` 调用；
- 宿主确实存在 `ConnectionService.requestRejection` 和 Host/Origin/认证逻辑；
- 候选在服务缺失、方法抛异常时 fail-closed；
- 生产旧版没有这层认证。

不能证明：

- 真实宿主中 `ctx.connection` 一定可用；
- 真实桌面端请求一定被放行；
- 真实未认证请求一定被 401/403 拦截；
- 不会因认证服务不可用导致所有 features 路由 503。

## 5. 风险说明

| 风险 | 说明 | 评级 |
|---|---|---|
| `ctx.connection` 未解析 | 若插件上下文没有 `connection` 服务，`9101` 返回 503；是 fail-closed，但 `/im-bridge/features` 全部不可用。 | 中 |
| `requestRejection` 返回 Promise | 宿主契约是同步返回；若未来改成 async，候选会把 Promise 当作非 `undefined`，映射为 403，导致已认证请求也被拒。 | 低-中 |
| 异常映射 | 宿主抛异常时统一 403，不会放行；但会掩盖真实认证服务故障，日志截断 180 字符。 | 低 |
| 认证前 method/origin | 认证在 method 检查前；未认证请求会先被认证层处理，不会进入 `featureAction`。 | 正面 |
| 测试缺口 | 103 项离线测试无认证路径；真实请求未发。 | 高（验证缺口） |
| 依赖缺口 | `connection` 是宿主服务，不是 npm 包；不需要第四文件，但部署包不能单独带走该服务。 | 中 |

## 6. 未来获批后的安全验证方案（不接触真实记忆）

### 6.1 单元级（优先）

在隔离测试环境中构造最小 `ctx`/`req`/`res`：

1. `connection` 缺失：期望 503，`featureAction` 不被调用。
2. `requestRejection` 抛异常：期望 403，`featureAction` 不被调用。
3. 返回 401：期望 401，文案正确，`featureAction` 不被调用。
4. 返回 403：期望 403，文案正确，`featureAction` 不被调用。
5. 返回 undefined：期望放行，`featureAction` 被调用一次。
6. 未认证请求带 POST body：期望不会读/写真实记忆；用合成 `featureState` 和假 `dataDir`。
7. method 非 POST：期望在认证通过后仍返回 405；认证失败时优先 401/403。

该层不需要真实宿主，不接触生产记忆。

### 6.2 隔离宿主级（获批后）

1. 使用独立 DSH profile/VM，复制三份候选到隔离目录，使用合成 `settings.json`/记忆目录；不指向生产 `D:\iT\dsh-home`。
2. 启动隔离宿主，监听非生产端口；不发生产请求。
3. 未带登录 Cookie/API credential 请求 `/im-bridge/features`，期望 401/403；确认没有进入 `featureAction`，日志无记忆正文。
4. 使用隔离宿主的合法登录态请求，期望 200；只读取合成快照。
5. 断开/伪造 `connection` 服务，期望 503；确认 features 不可用但不会绕过。
6. 全程只记录状态码、响应头、时间、合成 fixture ID；不记录 Cookie、Token、真实消息、真实记忆。

### 6.3 失败恢复

1. 测试前对隔离 profile 做快照；记录文件哈希。
2. 不修改生产 `settings.json`、ACL、记忆目录；测试只写隔离目录。
3. 测试后用快照恢复隔离 profile，校验哈希；停止隔离宿主。
4. 如果隔离宿主异常，保留日志与快照，不触碰生产 DSH；生产 DSH 继续运行原基线。
5. 若必须使用真实宿主，必须先获得龙娘批准，并在维护窗口内做；本阶段不授权。

## 7. 本项结论

**真实宿主 `connection` / `requestRejection` 认证路径：NOT VERIFIED。**

- 源码改动与宿主契约有静态证据；
- 生产旧版没有该认证包装；
- 候选在缺失/异常时 fail-closed；
- 但真实插件上下文、真实登录态、真实未认证请求均未测试。

因此本项不能计入 B 的“运行时通过”，也不能支持 E 的部署审批。
