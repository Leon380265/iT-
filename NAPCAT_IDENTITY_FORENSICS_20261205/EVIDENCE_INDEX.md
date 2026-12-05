# 证据索引

## 1. 报告文件

| 文件 | 用途 |
|---|---|
| `CURRENT_RUNTIME_STATE.md` | 当前进程、端口、登录、bridge 运行态总览 |
| `NAPCAT_LOGIN_STATE.md` | NapCat 登录状态与 `getLoginInfo` 结果 |
| `ONEBOT_LISTENERS.csv` | 3000/3001/6099/8787 监听事实 |
| `TCP_CONNECTIONS.csv` | 监听/ESTABLISHED/无连接的分层记录 |
| `PROCESS_TREE.csv` | launcher → NapCat → QQ → DSH/panel 进程树 |
| `IDENTITY_RECORD_AUDIT.md` | `desktop-qq-process.json` 缺失与记录机制审计 |
| `V4_RUNTIME_AUDIT.md` | V4 哈希、boot 标识、四层核验顺序与当前阻塞 |
| `CONFIG_PATH_AUDIT.md` | dataDir、NapCat 目录、OneBot/WebUI 配置、工作目录 |
| `EVIDENCE_INDEX.md` | 本索引 |
| `SHA256SUMS.txt` | 前 9 个文件的 SHA256 清单（不含自身） |

## 2. 关键源文件指纹

| 文件 | 大小 | 修改时间（UTC+08:00） | SHA256 |
|---|---:|---|---|
| `D:\iT\dsh-im-bridge\index.js` | 993,682 | 2026-12-05T14:05:02.7707493 | `24AFE88AF7685C12DC04A7A653D75801DD5BF3D4A5D16AC74FFB61B0DE047679` |
| `D:\iT\dsh-im-bridge\desktop-napcat.js` | 7,764 | 2026-11-06T23:46:42.0000000 | `7E21510F3BB9C4755CE2F0E858BEE90B2CA520C4B54A51A1D68A85D4FBE2E7A9` |
| `D:\iT\dsh-im-bridge\device-platform.js` | 2,289 | 2026-11-06T23:46:42.0000000 | `C89AB541A8BC6FB1B025967984415FED497C1F7106CCE49CD9F8FA661A72A2A8` |
| `D:\iT\dsh-im-bridge\napcat-login-client.js` | 10,072 | 2026-11-06T23:46:42.0000000 | `19EB9BA9D7E654A02A7A9573CD7B887678BCB5AA3D6528431B4E27268A676929` |
| `D:\iT\launcher\launcher.ps1` | 22,127 | 2026-11-17T21:51:44.1186961 | `E71EFFCFCAACC7E07293E9D6884F78AD9CD9870B994D90D9691CD1FCED7F3882` |
| `D:\iT\launcher\launcher.json` | 1,279 | 2026-11-23T19:00:35.6896711 | `E0369098691030D708AE3B5AAD2776D06D3BA2B0B5D3AADFB0EE0E3839ABFE79` |
| `D:\iT\NapCat.52230.Shell\config\onebot11_<账号>.json` | 2,388 | 2026-11-04T14:10:19.2165555 | `32AA587620827EAA81E8E33FED5F5D590CC7D035BA3FF1E29F6F956D869B4DD6` |
| `D:\iT\NapCat.52230.Shell\config\webui.json` | 14,207 | 2026-11-04T14:13:10.2768016 | `643C5163E124C61B5CF9B542F48DA6CFB4FB9488DC81CAF725F1ABBD39B3D1A5` |
| `D:\iT\dsh-home\im-bridge\settings.json` | 12,868 | 2026-11-27T19:47:40.7600224 | `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B` |
| `D:\iT\dsh-home\im-bridge\device-sync\profiles\runtime-desktop.json` | 208 | 2026-11-13T19:58:09.0242288 | `013282A9E3B9BAFAC7DDC78C583195356AF1EAEE33CA5E4477DFA5246542897E` |
| `D:\iT\dsh-home\im-bridge\bridge.log` | 1,126,870（截至 16:39:30） | 2026-12-05T16:39:30.7148798 | `9B941376D7FD78D1E040F7558CC32E7F6F613C8DCB6F371352B77CD8BAD7E50A` |
| `D:\iT\launcher\launcher.log` | 54,410 | 2026-12-05T14:10:36.3312505 | `E8343FBA7511A12D3C569CCE9B7CF493DAA9A5B68B9CFDBBB1CDE81BCF1C252B` |

`onebot11_<账号>.json` 的实际文件名包含账号，本报告按脱敏名记录；哈希对应实际文件。

## 3. 只读命令清单

进程与端口：

```text
Get-CimInstance Win32_Process
Get-NetTCPConnection -State Listen / -State Established
netstat -ano
```

文件与哈希：

```text
Get-Item / Get-Content -LiteralPath
Get-FileHash -Algorithm SHA256
```

NapCat 只读接口：

```text
createNapCatLoginClient({ napcatDir: 'D:\iT\NapCat.52230.Shell' })
  .getStatus()      -> CheckLoginStatus
  .getLoginInfo()   -> GetQQLoginInfo
```

DSH bridge 只读状态：

```text
GET http://127.0.0.1:53779/im-bridge/status
```

该地址是本次快照中 DSH 进程 21340 的本地状态端口；IP 端口可能随重启变化，不应硬编码。该接口返回了大量账号/会话字段，本报告只摘取了 `version`、`connected`、`selfId`、`accounts`、`autoStart`、`loginGuard`、`cacheDir` 等与身份链直接相关的字段，未写入用户 ID、会话 ID 或凭据。

## 4. 时间与一致性

- 主机本地时区：UTC+08:00；`bridge.log` 使用 UTC 时间戳（例如 `06:10:39.848Z` 对应本地 `14:10:39`）。
- 进程 PID 和端口属于易变状态；`PROCESS_TREE.csv` / `ONEBOT_LISTENERS.csv` / `TCP_CONNECTIONS.csv` 的 `snapshot_at` 是各自采集时间。
- 报告中的“当前”均指 2026-12-05 16:24–16:39 窗口；后续扫码、登录、重启或启动 OneBot 后必须重新采集，不能沿用本报告作为实时状态。

## 5. 未采集/未证明的事项

- 未登录成功，未取得已核验的 QQ 号；launcher 参数中的账号只是启动目标。
- 3001 未监听，因此没有“真实 3001 监听 PID”；21092 只是 6099 的监听 PID。
- 没有在 3001 连接后观察 V4 的实际错误；V4 的逐层失败顺序是代码条件推演，不是运行回执。
- 没有读取任意进程的 PEB 工作目录；`PROCESS_TREE.csv` 中标注为推断的 cwd 不是直接观察。
- 没有发送任何 QQ 消息、没有建立 OneBot WebSocket、没有扫码、没有启动/停止/重启服务。
- 未修改生产代码、配置、记忆、日历或状态；本目录之外没有本轮产物。

## 6. GitHub 交付说明

本轮报告将上传到仓库 `Leon380265/iT-` 的独立目录，不复用旧证据目录，也不把旧 commit 当作本轮 commit。最终固定 commit 与每个文件的 Raw 链接以交付消息为准；`SHA256SUMS.txt` 用于校验本目录内文件完整性。