# V4 运行时身份核验审计

## 1. 生产文件与运行标识

| 项目 | 值 |
|---|---|
| 文件 | `D:\iT\dsh-im-bridge\index.js` |
| 大小 | 993,682 bytes |
| 修改时间 | 2026-12-05T14:05:02.7707493+08:00 |
| SHA256 | `24AFE88AF7685C12DC04A7A653D75801DD5BF3D4A5D16AC74FFB61B0DE047679` |
| 用户给定 V4 哈希 | 一致 |
| 包版本 | `1.59.1`（`package.json` / 运行态 status） |
| 运行日志标识 | `bridge.log`：`[2026-12-05T06:10:39.848Z] [hb] boot v4 2026-12-05T06:10:39.848Z` |

`boot v4` 是当前 bridge 运行段内的明确打点，不是仅凭文件哈希推断。

## 2. V4 的四层顺序

`index.js` L5896–L5995 的 `onOpen` 身份核验顺序：

```text
1. loginClient.getStatus()
   └─ 要求 isLogin === true 且 isOffline !== true
2. loginClient.getLoginInfo()
   └─ 取合法 uin；配置账号/上次核验账号存在时必须一致
3. verifyDesktopOneBotListenerProcess()
   └─ 读 desktop-qq-process.json
   └─ 查 3001 的唯一监听 PID
   └─ 查服务端 ESTABLISHED 连接
   └─ 要求 listenerPid/recordPid、exe、createdTicks 一致
   └─ 要求连接四元组唯一匹配
4. OneBot get_login_info()
   └─ user_id 必须等于本机 NapCat 登录账号
5. 再查一次监听进程，防止核验期间替换
```

对应关键行：

| 行 | 内容 |
|---|---|
| L5900–L5907 | 登录状态门：不是已登录就抛“本机NapCat尚未处于已登录状态” |
| L5909–L5913 | 读取并校验本地 uin |
| L5915–L5923 | 配置账号/上次账号存在时必须一致 |
| L5621–L5781 | 监听进程/TCP 四元组核验 |
| L5676 | 记录缺失：抛“缺少NapCat启动进程记录，拒绝信任本机OneBot” |
| L5737–L5743 | listenerPid/name/exe/createdTicks 必须与记录完全一致 |
| L5750–L5759 | 服务端 ESTABLISHED 四元组必须唯一匹配 |
| L5980–L5986 | 失败日志 `onebot identity verification failed: ...` 并 `client.fail()` |

## 3. 当前运行态是否进入 V4

当前事实：

- 3001 **没有 LISTEN**；
- 3001 **没有 ESTABLISHED**；
- bridge status：`connected=false`，`selfId=""`；
- `bridge.log` 当前运行段从 14:10:40 到 16:39:30 共 **599 条**
  `onebot websocket closed: connect ECONNREFUSED 127.0.0.1:3001`；
- 当前运行段内 **没有** `onebot websocket identity verified`，也 **没有**
  `onebot identity verification failed`。

因此本轮的正确判定是：

> **V4 没有被执行。** 连接在 TCP 层就失败了，没有 WebSocket `onOpen`，所以既不能说“V4 通过”，也不能说“V4 拒绝”。

这不是文字游戏：如果 3001 未监听，V4 的 `loginClient.getStatus()` 都不会被调用；把它写成“V4 拒绝”会掩盖真正的故障点（NapCat 未登录 / OneBot 未启动 / 3001 未监听）。

## 4. 如果 3001 出现，当前会先卡在哪一层

按当前状态逐层推演（这是基于代码顺序的条件判断，不是已经发生的运行结果）：

| 顺序 | 门 | 当前条件 | 结果 |
|---:|---|---|---|
| 1 | NapCat 登录状态 | `isLogin=false`、`waiting_qrcode` | **会先失败**：`本机NapCat尚未处于已登录状态` |
| 2 | 读取本地 uin | `GetQQLoginInfo` 当前返回 `ACCOUNT_UNKNOWN` | 会失败 |
| 3 | 读取进程记录 | `desktop-qq-process.json` 缺失 | 会失败：`缺少NapCat启动进程记录，拒绝信任本机OneBot` |
| 4 | 监听 PID 与记录一致 | 3001 当前无监听；即使 3001 出现，记录若来自 6084 也不是 listener | 会失败：`OneBot监听进程与NapCat启动记录不一致` |
| 5 | 服务端 TCP 四元组 | 当前无 ESTABLISHED；没有可匹配行 | 会失败：`当前WebSocket连接无法唯一绑定到NapCat服务端进程` |

所以“V4 为什么不能通过”的准确表述是：

> 当前首先因为 NapCat 未登录、3001 未监听而没有进入 V4；登录后即使 3001 出现，仍会因记录缺失/记录对象错误而失败。V4 不是当前第一故障点。

## 5. 额外发现：`loginClient` 的构造顺序风险

这是代码级发现，未在运行态触发；因为 3001 从未出现，无法观察到对应错误。

- `index.js` L9501：
  `createNapCatLoginClient({ napcatDir: cfg.napcat.dir, workDir: ... })`
- `cfg.napcat.dir` 默认值来自 `device-platform.js` L11：
  `C:\Users\Administrator\NapCat`
- `cordis.patch.yml` 只设置了 `wsUrl`，没有 `napcat.dir`。
- `deviceProfiles` 直到 L12573 才创建，`deviceSync.start()` 在 L12623；device profile 的 `apply()` 在 L12578 才把 `cfg.napcat.dir` 改成
  `D:\iT\NapCat.52230.Shell`。
- `loginClient` 在 L9501 已经用当时的 `cfg.napcat.dir` 构造，之后改 `cfg.napcat.dir` 不会重建这个客户端；它内部 `load()` 使用的是构造时固定的 `workDir`（`napcat-login-client.js` L77–L84）。

当前 `C:\Users\Administrator\NapCat` **不存在**，实际安装目录是 `D:\iT\NapCat.52230.Shell`。因此这是一个需要在下一轮由龙娘确认/决定的静态风险：如果 3001 出现且 V4 开始执行，`loginClient.getStatus()` 可能先报 `WEBUI_CONFIG`（无法读取 WebUI 配置），而不是进入监听 PID 核验。该风险是否为当前生产实际路径，取决于 device profile 是否在插件构造前已生效；本轮没有 3001，无法用运行时错误反证。

## 6. 运行态证据片段

`bridge.log` 当前运行段：

```text
[2026-12-05T06:10:38.546Z] apply: ws=ws://127.0.0.1:3001 ... cwd=D:\iT\dsh-home\profiles\desktop
[2026-12-05T06:10:39.848Z] [hb] boot v4 2026-12-05T06:10:39.848Z
[2026-12-05T06:10:40.303Z] onebot websocket closed: connect ECONNREFUSED 127.0.0.1:3001; retrying in 1000ms
...
[2026-12-05T08:39:30.715Z] onebot websocket closed: connect ECONNREFUSED 127.0.0.1:3001; retrying in 15000ms
```

统计：

- 当前运行段 835 行日志（截至 16:39:30）
- `ECONNREFUSED 127.0.0.1:3001`：599 条
- `onebot websocket identity verified`：0 条
- `onebot identity verification failed`：0 条
- `napcat automatic restart skipped: account is unconfirmed or remote`：每 5 分钟一次，最近一次 16:32:43

## 7. 结论

- V4 生产文件哈希匹配，运行日志有 `boot v4`，所以“运行的是 V4”有直接证据。
- 但 3001 未监听，V4 的四层核验没有执行；不能给出 V4 的“通过/拒绝”运行结论。
- 当前 V4 的第一实际阻塞是登录状态与 3001 不存在；第二层阻塞是记录缺失；第三层是记录对象与真实 listener 的潜在错位。
- `loginClient` 的默认路径与 device profile 应用顺序存在代码级风险，需下一轮在真实 3001 条件下验证。