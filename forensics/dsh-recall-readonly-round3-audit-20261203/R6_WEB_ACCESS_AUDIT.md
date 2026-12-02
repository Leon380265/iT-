# R6 面板 memory-hub search 的访问边界与写入边界

**基线：** `dsh-recall-readonly-round2-audit-20261203`，固定 commit `3b81457377f9c8e61c0829c21dc3894cc0660b13`。  
**固定源码：** `dsh-recall-readonly-round2-audit-20261203/source/index.js`，978,507 B，SHA256 `FD3059005FC7FDEFDD30240F16B41068E48D4E04E06F63509A347FF55BF000D7`；`source/memory-hub.js`，39,066 B，SHA256 `F194C5D860870958C1429AD038A449F1124DBDC1CF8A7CE7D9BD3ED4CFA06887`。  
**性质：** 只读源码审查；未启动 DSH、未调用面板接口、未读取真实 memory-hub 记忆正文。

## 结论摘要

| 问题 | 结论 | 风险 |
|---|---|---|
| WebServer 真实实现与默认监听地址 | `@deepseek-ai/dsh-host-webserver`，Node `http`/`https`，配置要求显式 `host`、`port`，拒绝通配地址；web profile 默认 `127.0.0.1:3080`，桌面宿主固定传 `--host 127.0.0.1 --port 0` 后使用实际绑定端口 | 基线桌面为回环地址；非回环绑定会扩大暴露面 |
| 面板 memory-hub 路由是否有认证 | **没有** cookie/session/token/CSRF/owner-session 校验；只有 POST 和“若存在 Origin 则要求同 Host” | **高**（非回环时）；桌面本机为**中** |
| `body.key` 是否可自由填写 | 可以，但必须通过 `chatKeyValid` 的 `private/group` 正则和 `recordsAllowed` 白名单；不接受 agent key | 可由本机调用者指定任一白名单会话 |
| `panelOperationKey` | key 非空时校验并返回；key 为空时选第一个可记录的号主私聊；无号主则返回空串并最终报错 | 不是身份认证，只是选 key |
| `memoryHub.recall` 的 `readOnly` | 默认 `false`；面板 `search` 没有传 `readOnly` | **中**：每次搜索写 `lastRecall` |
| `lastRecall` 写入范围 | 字段为 `at/method/sourceVersion/ids/scopeCount`；写入当前 key 的 `hubScope(accountId,key).json` | 不写记忆正文、facts、views、source rows；会重写整个状态文件 |
| 是否跨会话写记忆状态 | **不跨 key 写**；`save(d)` 只写当前 key。`scopeCount` 是只读文档计数 | 跨会话读取是另一件事，见下文 |
| 是否触及记忆正文/索引/人格 | 不修改正文、facts、视图、索引；`d.index` 只在内存；`save` 序列化整个 state 但只改变 `lastRecall` | 无正文写入 |
| 是否还有遗漏 `readOnly` 的调用点 | 直接的 `memoryHub.recall` 只有面板 L8970 没传；`readConversationContext` L11296 已传 `readOnly:recallReadOnly` | 面板是唯一直接遗漏 |

## 1. WebServer 的真实实现与监听地址

`@deepseek-ai/dsh-host-webserver` 的 `WebServer` 使用 Node `http.createServer` / `https.createServer`，`register()` 维护 exact/prefix 路由，`listen()` 在 L621 调用 `this.server.listen(this.config.port, this.config.host, ...)`。

- 配置字段 `host` 和 `port` 都是 required；`host` 必须是具体 IP 字面量。
- L362 明确拒绝 `0.0.0.0`/`::` 一类 unspecified/wildcard 地址，理由是“绑定所有接口会把远程代码执行暴露到网络”。
- 因此服务本身没有“默认监听地址”；默认值来自组合层：
  - `dsh-web-app/cordis.patch.yml` L183-L188：`host: ctx.webStartup.host ?? '127.0.0.1'`，`port: ctx.webStartup.port ?? 3080`。
  - `dsh-desktop-host/lib/index.js` L364-L369：启动参数固定为 `--host 127.0.0.1 --port 0`；L515 用 `ctx.webServer.protocol//127.0.0.1:${ctx.webServer.port}` 生成桌面 URL，端口取实际绑定值。
- 结论：**实际桌面实例是回环地址 + OS 分配端口；web profile 默认是 `127.0.0.1:3080`。** 但 `WebServer` 允许传入一个具体的非回环本机 IP；一旦这样配置，R6 的路由就变成网络可达，且没有认证。

证据：`evidence/runtime/dsh-host-webserver.src.index.ts` L357-L367、L621；`evidence/runtime/dsh-web-app.cordis.patch.yml` L183-L188；`evidence/runtime/dsh-desktop-host.lib.index.js` L364-L369、L515。

## 2. 路由注册、HTTP method、Origin/Host 与认证

`registerFeatureRoutes()` 在 `index.js` L9009。L9013 把 `memory-hub` 等 route 逐个注册为 exact 路由：

- L9014：`if(req.method!=='POST')` 返回 405。
- L9015：仅当 `req.headers.origin` 存在时，解析 Origin 并比较 `new URL(origin).host !== req.headers.host`；不匹配返回 403；解析失败返回 403。
- L9017-L9018：读取 JSON body，超过大小限制返回 413；随后 `featureAction(route, JSON.parse(body||'{}'))`。
- 没有 Cookie、session、Bearer token、CSRF token、`Sec-Fetch-Site`、`Host` allowlist 或 owner-session 校验。
- **Origin 缺失时直接放行**。浏览器跨站 POST 通常会带 Origin，因此同源检查能挡住常见的浏览器 CSRF；但本机进程、脚本、非浏览器客户端可以不带 Origin。
- `connection` 服务的认证只覆盖它自己的 `/api` 路由：`HostConnectionService.admit()` L129-L134 做 Host/Origin fence 和 browser token/cookie 校验；`authenticatedUrl()` L194-L199 给应用 URL 加 launch token。`/im-bridge/features/*` 走的是 `ctx.get('webServer').register()`，不是 `connection.fetch()`，因此**不经过这层认证**。

证据：`index.js` L9009-L9019；`evidence/runtime/dsh-client-connection.src.rpc-host.ts` L129-L134、L194-L199。

## 3. `body.key`、`panelOperationKey`、`chatKeyValid`、`recordsAllowed`

- `panelOperationKey(value)` L1417-L1420：
  - 非空 key：必须 `chatKeyValid(key)` 且 `recordsAllowed(key)`，否则抛错；
  - 空 key：从 `settings.owners` 中找第一个 `recordsAllowed('private:'+id)` 的号主，返回 `private:号主`；找不到返回空串。
- `chatKeyValid` 在 `bridge-features.js` L8：`/^(private|group):\d{5,20}$/`，明确不接受 `agent:`。
- `recordsAllowed` 在 `index.js` L2847-L2850：只检查 `private|group` 数字 ID，并要求该 ID 在 `effectiveUsers()` 或 `configuredGroups()` 中。
- 因此：
  - `body.key` 可以自由填写，但只能填白名单内的 private/group；
  - 不能借 key 进入 agent scope；
  - 路由没有“必须是号主本人”的检查；任何白名单联系人/群都可以被指定；
  - 空 key 时默认选号主私聊，但这只是便利默认，不是身份认证。

证据：`index.js` L1417-L1420、L2847-L2850、L8968-L8975；`bridge-features.js` L8。

## 4. `memoryHub.recall` 的 `readOnly`、`lastRecall` 与 `save`

`memory-hub.js` L128：

```js
async function recall(meta,query,{maxChars=1800,...,readOnly=false}={})
```

默认 `readOnly=false`。面板路由 L8970：

```js
if(body.action==='search')result=await memoryHub.recall(m,String(body.query||''),{maxChars:4500});
```

没有传 `readOnly`，所以走 L156：

```js
if(!readOnly){d.state.lastRecall={at:now(),method,sourceVersion:version,ids,scopeCount:documents(meta).length};save(d);}
```

写入字段只有：

- `at`：时间戳；
- `method`：检索方法文案；
- `sourceVersion`：当前 source 版本；
- `ids`：本次返回的来源 ID（不是正文）；
- `scopeCount`：`documents(meta).length`，即同账号下允许范围的文档数量。

`save(d)` L57 写 `hubScope(d.meta)+'.json'`；`hubScope` L36 是 `hash([accountId||'', key])`。因此 `lastRecall` **只写当前 key 的状态文件，不写别的会话文件**。`scopeCount` 只是计数，不是把其他会话内容写进来。

`memoryHub` 的 storage 由 `index.js` L11717 注入，`write:f=>writeAtomic(join(hubDir(),f),d)`；`writeAtomic` 在 L7736 做 `mkdir`、写 `.tmp`、`rename`。这是同目录临时文件 + rename 的原子替换，但没有 `fsync`，也没有跨进程锁。

## 5. 是否触及记忆正文、索引、人格

`recall` 读取并返回检索结果，`lastRecall` 写入只改变 `d.state.lastRecall`。它**不修改**：

- `d.state.facts`；
- `d.state.views`；
- `d.rows` / `source-*.json` 原文；
- `d.index`（本来就是内存索引，不落盘）；
- persona prompt / persona state。

但 `save(d)` 会把整个 `d.state` 重新序列化到当前 key 的 JSON 文件，所以从“文件被重写”的意义上，facts/views 也被原样重写了一遍；内容不变。若同一进程内并发，`saveFeatures`/`writeAtomic` 都是同步调用，单进程不会交错；若多个进程共享同一 dataDir，则没有锁，最后写入者覆盖。

## 6. 是否存在未授权访问

分三层看：

1. **网络层**：桌面默认 `127.0.0.1` + 随机端口，远程不可达；web profile 默认 `127.0.0.1:3080`。若部署者传入具体的非回环 IP，网络可达。
2. **HTTP 层**：`/im-bridge/features/memory-hub` 只校验 POST 和可选 Origin；没有 token/cookie/CSRF/owner 校验。本机任意进程可以直接 POST；不带 Origin 的客户端也能通过。浏览器跨站请求通常会带 Origin，因此同源检查能挡住普通 CSRF，但这不是认证。
3. **业务层**：`body.key` 只能取白名单 private/group；不能取 agent；但没有“调用者必须是该 key 的号主”的检查。面板 `search` 返回 `result` 之外还返回 `memoryHub.snapshot(m)`（L8975），snapshot 包含 `facts`、`diaries`、`lastRecall` 等，所以泄漏面大于单次 recall 文本。

**判定：**

- 桌面回环、无可转发代理：本机未授权读取/写入 `lastRecall` 的风险为**中**；本机进程本来也能直接读文件，但该接口把读取变成了一条稳定的 HTTP 能力。
- 绑定非回环 IP、反向代理、容器端口映射：**高**，因为路由无认证且 snapshot 返回记忆事实/日记。
- 浏览器 CSRF：普通跨站 POST 会被 Origin/Host 检查挡住；不带 Origin 的非浏览器客户端不受此保护。

## 7. 跨会话读取与写入的区别

- **写**：`lastRecall` 按 `hubScope(accountId,key)` 分文件；`save` 只写当前 key。没有把 A 会话的 `lastRecall` 写到 B 会话文件。
- **读**：`documents(meta)` L69-L77 会扫描同账号下所有通过 `permitted` 的 key，`projected(meta)` L112 再走 `disclosureProjection`。`memory-continuity.js` L21-L48 的规则包括：
  - 同 key 直接返回 source；
  - 不同 key 且 `privacy==='private'` 直接丢弃；
  - 同人设的 assistant 自我表达可保留；
  - 群聊中同一 QQ 身份的公开自述可有条件进入其私聊或其他群；
  - 私聊的普通“我喜欢/不喜欢”偏好可有条件进入群聊；
  - 关系、秘密、位置、健康、金钱、第三人等敏感内容不投影。

所以不是“任意跨会话读取全部正文”，但**同一账号、同一人设、允许范围内的跨会话检索是设计行为**；面板 `search` 会在这个范围内返回命中内容，并附带 snapshot。若要求“面板只能看当前 key”，当前实现不满足。

## 8. 其他遗漏 `readOnly` 的调用点

`memoryHub.recall` 的直接调用点只有：

- 面板 `index.js` L8970：未传 `readOnly`，是本次确认的遗漏；
- `readConversationContext` L11296：传 `readOnly:recallReadOnly`；
- 其余 `memeKnowledge.recall` / `learningMemory.recall` 不是 memory-hub。

`recallReadOnly` 的定义在 L11273：`Boolean(recallAgent?.agentId)||!privateOwner`。因此号主私聊主控可写 `lastRecall`；非号主私聊、群聊、agent 会话只读。这个判断只覆盖 `memory` topic；`outfit` topic 不受它保护，见 R7。

## 9. 最终回答（R6 六问）

1. **WebServer 实现/默认地址**：`@deepseek-ai/dsh-host-webserver`，Node HTTP/HTTPS；host/port 必填、拒绝通配；web 默认 `127.0.0.1:3080`，桌面 `127.0.0.1:0`（实际端口随机）。
2. **路由认证**：没有 cookie/session/token/CSRF；只有 POST + 可选 Origin/Host 同源检查；`/api` 的 token 认证不覆盖 `/im-bridge`。
3. **key 约束**：`body.key` 可填但必须是白名单 private/group；不能 agent；`panelOperationKey` 空 key 默认号主私聊；`recordsAllowed` 只查白名单，不查调用者身份。
4. **recall 写入**：默认 `readOnly=false`；面板 search 未传，写 `lastRecall` 到当前 key 文件。
5. **是否触及正文/索引/人格**：不修改正文/facts/views/index/persona；只重写当前 key 的 state 文件并改 `lastRecall`。
6. **未授权/跨会话**：桌面回环下本机可未授权调用；非回环时网络可未授权；跨会话写不发生，跨会话读按 disclosure 规则发生，snapshot 会返回 facts/diaries。

## 最小修正建议（不在本轮实施）

- 面板 `memory-hub` 路由接入 `connection` 的认证/owner-session，或至少要求进程 launch token；不要只靠 Origin。
- 面板 search 改为 `memoryHub.recall(...,{maxChars:4500,readOnly:true})`；若面板确需刷新 `lastRecall`，单独做一个显式的 owner 操作。
- `featureAction` 只返回 `result` 与必要的 `lastRecall` 元数据，避免把完整 `memoryHub.snapshot` 直接回给未认证调用者；若必须返回 snapshot，必须与认证绑定。
- 如果保留 `body.key`，在业务层增加“该 key 必须属于当前号主/当前会话”的校验；至少不要把任意白名单联系人当作面板默认上下文。

**风险等级：** 回环桌面上限为 **中**；任何非回环绑定为 **高**。本轮不生成补丁。
