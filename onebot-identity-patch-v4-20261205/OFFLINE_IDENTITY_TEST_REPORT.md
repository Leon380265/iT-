# OneBot 身份核验 V4 离线测试报告

## 1. 结论

- 测试对象：`PATCHED_INDEX.js`（V4 候选）。
- 候选 SHA256：`24AFE88AF7685C12DC04A7A653D75801DD5BF3D4A5D16AC74FFB61B0DE047679`。
- 测试脚本：`OFFLINE_IDENTITY_TEST.mjs`。
- 脚本 SHA256：`27AB2661EF490DED031F226D769CD1E80E7F25AEAEF47FEBB4AD989F689CF4BE`。
- 执行命令：`node OFFLINE_IDENTITY_TEST.mjs`。
- 执行结果：`TOTAL=23 PASS=23 FAIL=0`，退出码 `0`。
- 结论：V3 原有 19 项全部保留并通过；V4 新增 A–D 四项全部通过。未发现需要停止交付的测试失败项。

## 2. 测试方法

测试脚本不启动 DSH，不连接 NapCat，不监听或连接任何真实端口，不发送消息，也不调用真实 PowerShell。脚本从 V4 `PATCHED_INDEX.js` 按锚点提取以下函数，在 `new Function` 中注入 mock：

- `normalizedIpAddress()`、`isLoopbackIpAddress()`、`isLocalOneBotUrl()`；
- `verifyDesktopOneBotListenerProcess(expectedUin, client)`。

mock 范围包括：

- `cfg`：`wsUrl`、`dataDir`；
- `readFileSync`：返回 mock 的 `desktop-qq-process.json`；
- `spawnSync`：返回 mock 的 PowerShell JSON，或模拟 PowerShell 失败；
- `client`：带 `ready` 和 `socket` 的 mock WebSocket 客户端；`socket` 含 `localAddress`、`localPort`、`remoteAddress`、`remotePort`、`destroyed`、`connecting`。

V4 的 `baseLive()` 连接对象仍包含 `localAddress: '127.0.0.1'`，因此新增的服务端 `LocalAddress` 条件不会破坏 V3 的正常 fixture。测试 A 还显式设置了该字段，测试 B 则将其改为不匹配值。

本报告验证的是 V4 代码的判定逻辑和 fail-closed 分支，不等价于在真实 Windows 上执行 `Get-NetTCPConnection` 或读取真实 NapCat 进程记录。真实环境验证仍需龙娘另行授权。

## 3. 逐项实际结果

| # | 场景 | 关键 mock / 输入 | 预期 | 实际结果 |
|---:|---|---|---|---|
| 1 | 正常 NapCat 监听，当前 WebSocket 服务端连接 PID 一致 | listener PID `4242`；连接 PID `4242`；客户端 `127.0.0.1:54321 → 127.0.0.1:3001` | 通过并返回 PID/端点 | PASS，返回 `pid=4242`、`clientLocalPort=54321`、`clientRemotePort=3001` |
| 2 | 假 WS 占用端口 | listener PID `9999`，记录 PID `4242` | 拒绝 | PASS，抛出 `OneBot监听进程与NapCat启动记录不一致` |
| 3 | 假 WS 已建立连接，随后 NapCat 接管监听端口 | listener PID `4242`；Established 连接 PID `9999` | 拒绝 | PASS，抛出 `当前WebSocket连接无法唯一绑定到NapCat服务端进程` |
| 4 | 监听 PID 是 NapCat，但当前 Established 连接 PID 不一致 | listener PID `4242`；连接 PID `8888` | 拒绝 | PASS，抛出 `当前WebSocket连接无法唯一绑定到NapCat服务端进程` |
| 5 | Established 连接 remotePort 与当前客户端 localPort 不一致 | 连接 `remotePort=54322`；客户端 `localPort=54321` | 拒绝 | PASS，抛出 `当前WebSocket连接无法唯一绑定到NapCat服务端进程` |
| 6 | Established 连接 remoteAddress 与当前客户端 localAddress 不一致 | 连接 `remoteAddress=127.0.0.2`；客户端 `localAddress=127.0.0.1` | 拒绝 | PASS，抛出 `当前WebSocket连接无法唯一绑定到NapCat服务端进程` |
| 7 | Established 连接不存在 | `connections=[]` | 拒绝 | PASS，抛出 `当前WebSocket连接无法唯一绑定到NapCat服务端进程` |
| 8 | 监听端口存在多个 PID | mock PowerShell 返回非零状态；脚本含 `$listeners.Count -ne 1` 唯一性门 | 拒绝 | PASS，抛出 `无法读取OneBot监听进程或当前TCP连接归属`；并确认脚本含唯一性门 |
| 9 | 进程路径、PID、创建时间与 NapCat 记录不一致 | 分别 mock：listener PID `7777`；exe `C:\Other\QQ.exe`；createdTicks `1` | 三种变体均拒绝 | PASS，三种变体均抛出 `OneBot监听进程与NapCat启动记录不一致` |
| 10 | 当前 client 在核验期间被替换 | `spawnSync` 返回前替换 `client.socket` | 拒绝 | PASS，抛出 `身份核验期间当前WebSocket连接发生变化` |
| 11 | 当前 client 在核验期间关闭 | `spawnSync` 返回前将 `transport.destroyed=true` | 拒绝 | PASS，抛出 `身份核验期间当前WebSocket连接发生变化` |
| 12 | `127.0.0.1` 识别为本机 | `ws://127.0.0.1:3001` | `isLoopbackIpAddress`/`isLocalOneBotUrl` 均为 true | PASS |
| 13 | `127.0.0.2` 识别为本机 | `ws://127.0.0.2:3001` | 均为 true | PASS |
| 14 | `127.255.255.254` 识别为本机 | `ws://127.255.255.254:3001` | 均为 true | PASS |
| 15 | `::1` 识别为本机 | `ws://[::1]:3001` | 均为 true | PASS |
| 16 | `::ffff:127.0.0.1` 识别为本机 | `ws://[::ffff:127.0.0.1]:3001` | 归一化为 `127.0.0.1`，均为 true | PASS |
| 17 | `::ffff:7f00:1` 识别为本机 | `ws://[::ffff:7f00:1]:3001` | 归一化为 `127.0.0.1`，均为 true | PASS |
| 18 | 普通公网 IPv4/IPv6 不识别为本机 | `8.8.8.8`、`2001:db8::1` | 均为 false | PASS，两种地址均被拒绝 |
| 19 | 非法 URL 安全拒绝 | `wsUrl='not a url'` | `isLocalOneBotUrl` 为 false；核验抛错 | PASS，抛出 `本机OneBot地址无效` |
| 20 | **A：服务端 LocalAddress 正确匹配** | 服务端 `localAddress=127.0.0.1`；客户端 `remoteAddress=127.0.0.1`；其他字段正常 | 通过身份核验 | PASS，返回 `pid=4242` |
| 21 | **B：服务端 LocalAddress 不匹配** | 服务端 `localAddress=127.0.0.2`；客户端 `remoteAddress=127.0.0.1`；其他字段正常 | 拒绝身份核验 | PASS，抛出 `当前WebSocket连接无法唯一绑定到NapCat服务端进程` |
| 22 | **C：localhost 末尾点识别为本机** | `ws://localhost.:3001` | `isLocalOneBotUrl()` 为 true；本机分支条件成立，不走远程 OneBot 分支 | PASS，`isLocalOneBotUrl()` 返回 true |
| 23 | **D：普通域名不误判为本机** | `ws://example.com:3001` | `isLocalOneBotUrl()` 为 false | PASS，返回 false |

## 4. 失败处理与边界

本次测试没有失败项。若后续真实环境测试发现失败，应停止交付，保留失败案例和实际输出，交由龙娘判断；不得为了通过测试而改写 V4 源码。

- 未启动 DSH。
- 未连接或启动 NapCat / OneBot。
- 未监听、占用或连接真实端口。
- 未发送任何消息。
- 未调用真实 PowerShell；`spawnSync` 全部为 mock。
- 未修改生产 `index.js`、V3 候选、配置、记忆、日历、will、定时任务或其他插件。
