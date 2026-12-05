# 配置与路径审计

## 1. 关键路径

| 项目 | 路径 | 状态/证据 |
|---|---|---|
| DSH 数据目录 | `D:\iT\dsh-home` | 由 DSH 启动参数、profile 路径和运行态 `cacheDir` 交叉确认 |
| bridge 数据目录 `cfg.dataDir` | `D:\iT\dsh-home\im-bridge` | `/im-bridge/status` 返回 `cacheDir`；`bridge.log` 也在此 |
| 预期身份记录 | `D:\iT\dsh-home\im-bridge\desktop-qq-process.json` | **不存在** |
| 实际 NapCat 目录 | `D:\iT\NapCat.52230.Shell` | 目录存在；版本 `5.22.30`，QQ `9.9.33-52230` |
| 默认 NapCat 目录 | `C:\Users\Administrator\NapCat` | **不存在**；`device-platform.js` L11 的默认值 |
| 运行态 device profile | `D:\iT\dsh-home\im-bridge\device-sync\profiles\runtime-desktop.json` | 存在，208 bytes，SHA256 `013282A9E3B9BAFAC7DDC78C583195356AF1EAEE33CA5E4477DFA5246542897E` |
| launcher 配置 | `D:\iT\launcher\launcher.json` | 存在，1,279 bytes；NapCat 直启参数见下 |
| bridge 日志 | `D:\iT\dsh-home\im-bridge\bridge.log` | 当前运行段有 `boot v4` 和 3001 拒绝记录 |

## 2. NapCat 启动配置

`launcher.json` 的 `napcat` 段：

```json
{
  "exe": "D:\\iT\\NapCat.52230.Shell\\NapCatWinBootMain.exe",
  "args": "<单个账号参数，报告中脱敏>",
  "workDir": "D:\\iT\\NapCat.52230.Shell",
  "readyPorts": [6099, 3000, 3001],
  "processNames": ["NapCatWinBootMain", "QQ"]
}
```

关键点：

- `args` 不是 `QQ.exe + hook dll + -q + 账号` 的原生形式，而是一个单独的账号数字。
- `launcher.ps1` L349 直接把上述 `exe/args/workDir` 传给 `Start-Member`；它只记录自己的 `$procs`，不写 `desktop-qq-process.json`。
- `Wait-PortReady`（L290–L297）只检查 `Get-PortOwners(port).Count -gt 0`，即“有没有监听者”，不检查监听者是不是 QQ、是不是 NapCat、是不是 OneBot。
- 3000/3001 超时后只写 `[警告] ... 继续`（L351–L355），所以 DSH 仍会启动。

## 3. Device profile 与 `cfg.napcat.dir`

`runtime-desktop.json`：

```json
{
  "wsUrl": "ws://127.0.0.1:3001",
  "accessToken": "",
  "napcatDir": "D:\\iT\\NapCat.52230.Shell",
  "launcher": "D:\\iT\\NapCat.52230.Shell\\napcat.bat",
  "configured": true,
  "tokenConfigured": true
}
```

静态默认值与运行态覆盖：

- `device-platform.js` L11 默认 `C:\Users\Administrator\NapCat`（不存在）。
- `index.js` L330–L333：`cfg.napcat.dir = config.napcat?.dir ?? platform.napcatDir`，`cfg.napcat.qq` 默认空字符串。
- `deviceProfiles` 在 L12573 创建；`apply()` 在 L12578 把 `cfg.napcat.dir` 改为 profile 的 `D:\iT\NapCat.52230.Shell`。
- `loginClient` 在更早的 L9501 构造，构造时参数是当时的 `cfg.napcat.dir`；之后改 `cfg.napcat.dir` 不会重建 client。

这就是 `V4_RUNTIME_AUDIT.md` 第 5 节所述的静态风险：如果 3001 出现，`loginClient` 可能仍指向不存在的 `C:\Users\Administrator\NapCat`。本轮没有 3001，未观察到实际错误，因此只列为“代码级风险”，不写成“已发生的运行失败”。

## 4. 账号与自动恢复配置

`D:\iT\dsh-home\im-bridge\settings.json`（12,868 bytes，SHA256 `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B`）：

| 字段 | 值 | 影响 |
|---|---|---|
| `autoStart` | `false` | bridge 不会在启动时自动拉起 NapCat |
| `autoStartInstalled` | `false` | 没有安装自动启动项 |
| `accounts` | `[]` | 没有可确认的本地账号 |
| `activeAccountId` | `""` | 没有活动账号 |
| `login.autoRecover` | `true`（运行态 `loginGuard.autoRecover`） | 愿意恢复，但没有账号可确认 |

`bridge.log` 每 5 分钟：

```text
napcat automatic restart skipped: account is unconfirmed or remote;
websocket reconnection remains active
```

对应 `index.js` L5815–L5820：`localLoginAccount(true)` 抛错时，`recoverNapCat` 只记录跳过，不执行破坏性重启。这与 `accounts=[]`、`autoStart=false` 相互印证。

## 5. 实际 NapCat 配置

### 5.1 OneBot 网络

`D:\iT\NapCat.52230.Shell\config\onebot11_<账号>.json`（2,388 bytes，SHA256 `32AA587620827EAA81E8E33FED5F5D590CC7D035BA3FF1E29F6F956D869B4DD6`）：

| 适配器 | enable | host | port | token |
|---|---:|---|---:|---|
| HTTP server | `true` | `127.0.0.1` | 3000 | 空 |
| WebSocket server | `true` | `127.0.0.1` | 3001 | 空 |
| WebSocket clients | 0 个 | — | — | — |

含义：

- 3000/3001 的配置是启用的，不是“配置没开”；
- 它们只绑定 loopback，远端无法直接连；
- token 为空，因此本机任意进程只要连上 3001，就能在 OneBot 层说话；V4 的进程身份核验是当前唯一的进程级门（前提是它能执行）。

### 5.2 WebUI

`D:\iT\NapCat.52230.Shell\config\webui.json`（14,207 bytes，SHA256 `643C5163E124C61B5CF9B542F48DA6CFB4FB9488DC81CAF725F1ABBD39B3D1A5`）：

| 字段 | 值 |
|---|---|
| `host` | `::` |
| `port` | `6099` |
| `disableWebUI` | `false` |
| `enable2FA` | `false` |
| `token` | 存在；长度 12；值未写入报告 |
| TLS 证书/私钥 | `cert.pem` / `key.pem` 均不存在 |

6099 以 `::` 监听，`netstat` 同时显示 `0.0.0.0:6099` 与 `[::]:6099`，说明是双栈监听；WebUI 只靠 token 保护，没有 2FA、没有 TLS。该端口不是 3000/3001 的 OneBot 端口，不能把 6099 的监听 PID 当作 OneBot 监听 PID。

## 6. 进程工作目录

Windows 的 `Win32_Process` 不直接提供任意进程的当前工作目录；以下区分“日志直接观察”和“由启动配置推断”：

| 进程 | 工作目录 | 证据等级 |
|---|---|---|
| DSH 插件宿主 21340 | `D:\iT\dsh-home\profiles\desktop` | **直接观察**：`bridge.log` `apply: ... cwd=D:\iT\dsh-home\profiles\desktop` |
| DSH 主进程 14484 | `C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness` | 由 `launcher.json` 的 `dsh.workDir` 推断 |
| panel `node server/bridge.mjs` 24616 | `D:\iT\digital-life-core\web-ui` | 由 `launcher.json` 的 `panel.workDir` 和 `panel.bat` 推断 |
| NapCat NodeService 21092 | `D:\iT\NapCat.52230.Shell` | 由启动器 `workDir` 和可执行文件路径推断 |
| launcher 16492 | `D:\iT\launcher` | 由脚本路径推断 |

没有用调试器或注入方式读取 PEB；表中“推断”项不作为运行态直接证据。

## 7. 结论

- `cfg.dataDir` 指向 `D:\iT\dsh-home\im-bridge`，但该目录没有 `desktop-qq-process.json`。
- 实际 NapCat 目录是 `D:\iT\NapCat.52230.Shell`，默认目录 `C:\Users\Administrator\NapCat` 不存在。
- 实际启动是 launcher 直启 `NapCatWinBootMain.exe <账号>`，不是 bridge 的 `desktop-napcat.start()`。
- 3000/3001 的 OneBot 配置是启用的，但当前未监听；6099 是另一个 WebUI 端口，监听 PID 21092。
- `autoStart=false`、`accounts=[]` 使 bridge 不会自动拉起或恢复 NapCat；这也解释了持续 599 次 3001 拒绝和每 5 分钟“skipped”日志。
- `loginClient` 的构造顺序与 `cfg.napcat.dir` 的更新顺序存在静态错位风险，需由龙娘在下一轮决定是否验证/处理。