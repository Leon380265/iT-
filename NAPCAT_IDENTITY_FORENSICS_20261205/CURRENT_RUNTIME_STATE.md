# NapCat / OneBot 身份核验链路：当前运行态

- 取证窗口：2026-12-05 16:24:18 — 16:39:30（UTC+08:00）
- 主机：`SK-20260803JBVI`（Windows，PowerShell 7.6.4）
- 取证方式：只读进程、端口、TCP 连接、配置文件、日志和 NapCat WebUI 只读接口
- 生产变更：无。未启动、停止、重启任何进程或服务；未扫码登录；未建立 OneBot WebSocket；未发送 QQ 消息；未修改生产文件、配置或记忆。

## 1. 结论摘要

| 问题 | 当前事实 | 判定 |
|---|---|---|
| NapCat 是否真正登录 | `isLogin=false`，`loginPhase=waiting_qrcode`，`qrLoginAccepted=false`，`coreReady=false` | **未登录**，停在二维码等待阶段 |
| 3001 是否监听 | 无 `LISTEN` 行，`netstat` 也无监听 | **未监听（NO_LISTENER）** |
| 真实 OneBot 监听 PID | 3001 不存在，不能产生真实监听 PID | **不存在；不能以 6099 的 PID 代替** |
| 6099 的监听 PID | `21092`，`QQ.exe` 的 `node.mojom.NodeService` 子进程 | 已确认 |
| 3000 是否监听 | 无监听 | **未监听（NO_LISTENER）** |
| V4 是否通过身份核验 | 没有 3001 连接，V4 核验逻辑未进入 | **未执行，不是“V4 拒绝”** |
| `desktop-qq-process.json` | 预期路径不存在，`D:\iT` 全盘未找到同名文件 | **缺失** |
| 当前 bridge 运行态 | `connected=false`，`selfId=""`，`accounts=[]`，`autoStart=false` | 未连接、未绑定账号 |

## 2. 启动时间线

来自 `D:\iT\launcher\launcher.log` 第 666–676 行和当前进程创建时间：

| 本地时间 | 事件 | 关键 PID |
|---|---|---|
| 14:08:16.722 | `launcher.ps1` 启动，父进程为 `explorer.exe` 22656 | 16492 |
| 14:08:21.991 | 启动 `NapCatWinBootMain.exe`，命令行只有账号参数（报告中脱敏） | 23976 |
| 14:08:22.050 | NapCat 拉起 QQ 根进程 `QQ.exe --enable-logging -q <账号>` | 6084 |
| 14:08:24.076 | QQ GPU 子进程 | 22516 |
| 14:08:24.085 | QQ NetworkService 子进程 | 23468 |
| 14:08:24.093 | QQ NodeService 子进程；后来成为 6099 的监听者 | 21092 |
| 14:09:25.579 | launcher 等待 3000 超时，记录“继续” | — |
| 14:10:26.080 | launcher 等待 3001 超时，记录“继续” | — |
| 14:10:26.092 | launcher 启动面板 `cmd.exe` | 12824 |
| 14:10:27.420 | 面板 `node server/bridge.mjs` 启动，监听 8787 | 24616 |
| 14:10:28.313 | DSH 主进程启动 | 14484 |
| 14:10:29.352 | DSH 子进程启动；`dsh-im-bridge` 运行在其内部 | 21340 |
| 14:10:38.439 | DSH 的 Electron 子进程启动 | 5764 |
| 14:10:39.848 | bridge 日志打点 `[hb] boot v4 …` | 21340 内部插件 |
| 14:10:40.293 | 本地模型服务启动，监听 8777 | 20448 |

`launcher.ps1` 在 3000、3001 都超时后仍然继续启动 DSH；这不是异常退出，而是 launcher 的既定行为：只等待端口出现，超时只记警告并继续（`launcher.ps1` L351–L355）。

## 3. 关键进程关系

完整树见 `PROCESS_TREE.csv`。核心关系如下：

```text
explorer.exe 22656
└─ powershell.exe 16492  launcher.ps1
   ├─ NapCatWinBootMain.exe 23976
   │  └─ QQ.exe 6084  QQ root
   │     ├─ QQ.exe 22516  GPU process
   │     ├─ QQ.exe 23468  NetworkService
   │     └─ QQ.exe 21092  NodeService  ← 6099 listener
   ├─ cmd.exe 12824  panel
   │  └─ … → node.exe 24616  panel web-ui bridge, 8787
   │       └─ … → node.exe 22152  panel Vite, 5173
   └─ DeepSeek Harness.exe 14484  DSH main
      └─ DeepSeek Harness.exe 21340  DSH main child
         ├─ node.exe 10248
         ├─ electron.exe 5764
         └─ DeepSeek Harness.exe 20448  local model server, 8777
```

要点：

- `NapCatWinBootMain.exe` 是 launcher 的直接子进程，创建时间 14:08:21.991，命令行是 `"D:\iT\NapCat.52230.Shell\NapCatWinBootMain.exe" <账号>`，只有一个账号参数。
- QQ 根进程 6084 是 NapCat 启动器的直接 QQ 子进程；它不是 6099 的监听者。
- 6099 监听者是 21092，即 QQ 根进程 6084 的 **NodeService 子进程**；它同时是 6099 的 IPv4/IPv6 双栈监听者。
- 8787 属于面板 `D:\iT\digital-life-core\web-ui` 的 `node server/bridge.mjs`，不是 `dsh-im-bridge` 本体。
- `dsh-im-bridge` 是 DSH 进程 21340 内的插件；没有单独的 `node index.js` 进程。其 `/im-bridge/status` 在本次快照中由 21340 提供。

## 4. 监听与 TCP 连接

| 端口 | 状态 | 监听 PID | 进程 | 说明 |
|---|---|---|---|---|
| 3000 | `NO_LISTENER` | — | — | OneBot HTTP 配置为启用，但当前未启动 |
| 3001 | `NO_LISTENER` | — | — | OneBot WebSocket 配置为启用，但当前未启动 |
| 6099 | `LISTEN` | 21092 | `QQ.exe` NodeService | `0.0.0.0:6099` 与 `[::]:6099` 均指向 21092 |
| 8787 | `LISTEN` | 24616 | `node.exe` | 面板 web-ui，不是 im-bridge |

`Get-NetTCPConnection` 对 6099 返回了 `[::]` 双栈行；`netstat -ano` 同时显示 `0.0.0.0:6099`。两者合并记录在 `ONEBOT_LISTENERS.csv`。

本次快照中，3000、3001、6099、8787 均没有 `ESTABLISHED` 连接；3001 根本没有监听，因此没有“已建立但被 V4 拒绝”的连接。

## 5. 登录状态

NapCat WebUI 只读接口 `CheckLoginStatus` 在 16:36:10（UTC+08:00）返回：

| 字段 | 值 |
|---|---|
| `isLogin` | `false` |
| `isOffline` | `false` |
| `loginPhase` | `waiting_qrcode` |
| `qrLoginAccepted` | `false` |
| `coreReady` | `false` |
| `hasLoginError` | `false` |
| `qrcodeurl` | 存在，但未写入报告、未渲染、未扫码 |

`GetQQLoginInfo` 返回错误 `ACCOUNT_UNKNOWN`（“QQ 尚未返回已登录账号”）。因此当前没有已核验的登录 QQ 号；launcher 参数中的目标账号只能视为“配置目标”，不能当作“已登录账号”。

## 6. Bridge / DSH 运行态

只读查询 `GET http://127.0.0.1:53779/im-bridge/status`（由 PID 21340 提供）得到：

| 字段 | 值 |
|---|---|
| `version` | `1.59.1` |
| `connected` | `false` |
| `selfId` | `""` |
| `accounts` | `[]` |
| `activeAccountId` | `""` |
| `autoStart` | `false` |
| `autoStartInstalled` | `false` |
| `loginGuard.autoRecover` | `true` |
| `loginGuard.recoverCount` | `0` |
| `cacheDir` | `D:\iT\dsh-home\im-bridge` |

`bridge.log` 当前运行段（14:10:38 起）有关键证据：

- `06:10:38.546Z`：`apply: ws=ws://127.0.0.1:3001 … cwd=D:\iT\dsh-home\profiles\desktop`
- `06:10:39.848Z`：`[hb] boot v4 2026-12-05T06:10:39.848Z`
- `06:10:40.303Z` 起：持续 `onebot websocket closed: connect ECONNREFUSED 127.0.0.1:3001`
- 截至 `06:39:30.715Z`：当前运行段共 **599 条** `ECONNREFUSED`；没有 `onebot websocket identity verified`，也没有 `onebot identity verification failed`
- 每 5 分钟出现 `napcat automatic restart skipped: account is unconfirmed or remote`，原因是没有可确认的本地账号；bridge 因此不会自动重启 NapCat

## 7. 边界与后续

- 本次没有 3001，所以不能把“V4 未执行”写成“V4 拒绝”，也不能凭空给出 3001 的真实监听 PID。
- 6099 的 PID 21092 是当前唯一可直接证明的 NapCat 监听进程；它是 NodeService，不是 NapCat 启动器，也不是 QQ 根进程。
- 登录仍在 `waiting_qrcode`。按照任务约束，本次没有扫码、没有刷新二维码、没有执行登录侧操作。
- 详细的身份记录审计见 `IDENTITY_RECORD_AUDIT.md`；V4 逐层判断见 `V4_RUNTIME_AUDIT.md`；配置路径差异见 `CONFIG_PATH_AUDIT.md`。