# 当前生效配置与运行态基线（脱敏）

- 采集时间：2026-12-05（主机本地 UTC+08:00）
- 采集方式：只读文件读取、只读 JSON 解析、只读哈希；运行态复用第二轮报告，本轮未重新扫码、未重新核验端口、未重启服务。
- 账号、群号、token 明文均不在本文件中出现。

## 1. 生产包与入口

| 项 | 值 |
|---|---|
| 生产目录 | `D:\iT\dsh-im-bridge` |
| 包名/版本 | `dsh-im-bridge@1.59.1` |
| 入口 | `exports["."] = "./index.js"` |
| bundle patch | `package.json` 的 `dsh.bundle.patch = "./cordis.patch.yml"` |
| 已安装链接 | `D:\iT\dsh-home\profiles\desktop\node_modules\dsh-im-bridge` -> `..\..\..\..\dsh-im-bridge`（SymbolicLink） |
| profile bundle | `dsh-profile-desktop` 的 `dsh.profile.bundles` 包含 `dsh-im-bridge` |
| `index.js` | 993,682 bytes；SHA256 `24AFE88AF7685C12DC04A7A653D75801DD5BF3D4A5D16AC74FFB61B0DE047679`；mtime `2026-12-05T14:05:02.770+08:00` |
| `package.json` | 9,666 bytes；SHA256 `5C119DAF70F1C9A07C96F58CBD67C53BCBA97E64633D4E8CC8824DC0C8E52EEA` |
| `cordis.patch.yml` | 233 bytes；SHA256 `56288110401B7272A5C23A1EE503612975232F254027FDC6B3414FB9CFA052AE` |

`cordis.patch.yml` 的默认配置：

```text
id: im-bridge
name: dsh-im-bridge
wsUrl: ws://127.0.0.1:3001
accessToken: ''
allowUsers: []
allowGroups: []
groupRequireAt: true
selfTest: false
```

## 2. 数据目录与设置

| 项 | 值 |
|---|---|
| 生效数据目录 | `D:\iT\dsh-home\im-bridge` |
| 依据 | 第二轮 `/im-bridge/status` 的 `cacheDir`；源码默认 `join(DSH_HOME || ~/.dsh, 'im-bridge')`（`index.js L303`） |
| `settings.json` | 12,868 bytes；SHA256 `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B`；mtime `2026-11-27T19:47:40.760+08:00` |
| `autoStart` | `false` |
| `login.autoRecover` | `true` |
| `login.maxPerHour` | `3` |
| `guard.enabled` | `true` |
| `permissionsMode` | `open-nonpayment` |
| `ownerPerms` | `send=true, broadcast=true, schedule=true` |

## 3. 白名单生效值（脱敏）

| 项 | 值 | 说明 |
|---|---|---|
| `cfg.allowUsers` | `[]` | 来自 `cordis.patch.yml`，启动时归一化 |
| `cfg.allowGroups` | `[]` | 同上 |
| `settings.whitelist` | **2 个** | 不输出 ID |
| `settings.disabledUsers` | **0 个** | 无剔除 |
| `effectiveUsers()` | **2 个** | `allowedPrivateUsers(settings)`，见 `contact-policy.js L2-L4` |
| `settings.groups` | **0 个** | 无群 |
| `settings.disabledGroups` | **0 个** | 无停用群 |
| `effectiveGroups()` | **0 个** | `configuredGroups()` 为空 |
| `settings.owners` | **1 个** | 号主在 `whitelist` 内 |
| `owner` / `owners` 与 whitelist | 独立两套 | 号主不在 whitelist 也不能入站 |

结论：

- 私聊有效名单是 **2**，不是 0；`apply` 的“allowUsers/allowGroups 均为空”告警只读 `cfg`，是误报。
- 群聊有效名单是 **0**，群消息不会入站。
- `settings.whitelist` 是持久化“允许过”的集合；`disabledUsers` 是差集；`effectiveUsers()` 才是最终名单。
- `settings.whitelist` 为空时，当前代码不会回退 `cfg.allowUsers`（只有 settings 缺字段/读取失败才回退）；`settings.groups` 为空时会回退 `cfg.allowGroups`。两者行为不对称。

## 4. NapCat 目录与设备配置

| 项 | 值 |
|---|---|
| 源码默认目录 | `C:\Users\Administrator\NapCat`（`device-platform.js L11`，`join(homedir(),'NapCat')`） |
| 默认目录是否存在 | **否** |
| 实际安装目录 | `D:\iT\NapCat.52230.Shell` |
| `runtime-desktop.json` | 208 bytes；SHA256 `013282A9E3B9BAFAC7DDC78C583195356AF1EAEE33CA5E4477DFA5246542897E` |
| profile `wsUrl` | `ws://127.0.0.1:3001` |
| profile `napcatDir` | `D:\iT\NapCat.52230.Shell` |
| profile `launcher` | `D:\iT\NapCat.52230.Shell\napcat.bat` |
| profile `configured` | `true` |
| profile `tokenConfigured` | `true` |
| profile `accessToken` | 空字符串（脱敏副本保留空值） |

设备配置生效顺序：

1. `normalizeConfig` 先把 `cfg.napcat.dir` 设为默认 `C:\Users\Administrator\NapCat`。
2. `index.js L9501` 构造 `loginClient`，把该默认目录作为 `workDir` 捕获。
3. `index.js L12573` 构造 `deviceProfiles`。
4. `device-profiles.js L76` 的 `load()` 读取 `runtime-desktop.json`，L43 调用 `apply()`。
5. `index.js L12578` 把 `cfg.napcat.dir` 改为 `D:\iT\NapCat.52230.Shell`。
6. `loginClient` 仍持有第 2 步的旧目录。

## 5. WebUI 配置（不包含 token 明文）

| 项 | 值 |
|---|---|
| 实际文件 | `D:\iT\NapCat.52230.Shell\config\webui.json` |
| 文件大小 | 14,207 bytes |
| 文件 SHA256 | `643C5163E124C61B5CF9B542F48DA6CFB4FB9488DC81CAF725F1ABBD39B3D1A5` |
| host | `::` |
| port | `6099` |
| `disableWebUI` | `false` |
| `enable2FA` | `false` |
| token 是否存在 | **是** |
| token 长度 | **12** |
| token SHA256 | `2CA62F0C8037421BA284E4ED8B32EE19D8054486C26D83CFB809EF6485031CEE` |
| `cert.pem` / `key.pem` | 均不存在；`napcat-login-client` 会使用 HTTP，不是 HTTPS |
| 顶层字段 | `host,port,token,loginRate,autoLoginAccount,theme,disableWebUI,accessControlMode,ipWhitelist,ipBlacklist,enableXForwardedFor,enable2FA,totpSecret`（只列字段名，不含值） |

`napcat-login-client.js L90-L92` 只有在 `cert.pem` 和 `key.pem` 同时存在时才切 HTTPS；当前两者都不存在，因此 WebUI 走 `http://127.0.0.1:6099`。这不是当前失败原因；当前失败是 `workDir` 指向了不存在的默认目录。

## 6. OneBot 3001 配置

| 项 | 值 |
|---|---|
| 实际文件 | `D:\iT\NapCat.52230.Shell\config\onebot11_<QQ>.json`（文件名已脱敏） |
| 文件大小 | 2,388 bytes |
| SHA256 | `32AA587620827EAA81E8E33FED5F5D590CC7D035BA3FF1E29F6F956D869B4DD6` |
| 同内容副本 | `onebot11.json` 与账号文件逐字节相同，SHA256 相同 |
| HTTP server | `3000`，`127.0.0.1`，`enable=true`，`token=""` |
| WebSocket server | `3001`，`127.0.0.1`，`enable=true`，`token=""` |
| `websocketClients` | 空 |
| OneBot access token | 未配置（空） |

说明：`local-onebot.js` 会按 `onebot11_<qq>.json` 读取 `network.websocketServers` 中与 `wsUrl` 端口/路径匹配的 server，并返回其 `token`；当前返回空 token。它使用调用时的 `cfg.napcat.dir`，因此不受 `loginClient` 旧目录影响。

## 7. 启动器配置（账号参数已脱敏）

| 项 | 值 |
|---|---|
| `launcher.json` | 1,279 bytes；SHA256 `E0369098691030D708AE3B5AAD2776D06D3BA2B0B5D3AADFB0EE0E3839ABFE79` |
| `launcher.ps1` | 22,127 bytes；SHA256 `E71EFFCFCAACC7E07293E9D6884F78AD9CD9870B994D90D9691CD1FCED7F3882` |
| NapCat 可执行 | `D:\iT\NapCat.52230.Shell\NapCatWinBootMain.exe` |
| NapCat 工作目录 | `D:\iT\NapCat.52230.Shell` |
| `napcat.args` | 已脱敏为 `<QQ_REDACTED>`（原值为 10 位 QQ 账号） |
| `readyPorts` | `6099, 3000, 3001` |
| `processNames` | `NapCatWinBootMain, QQ` |
| `portsToCleanOnStart` | `8787, 8777, 5173, 6099, 3000, 3001` |
| DSH 启动 | `launcher.ps1 L388` 在 NapCat 端口等待、panel 8787 健康检查之后启动 DSH |
| 端口等待 | `launcher.ps1 L290-L297` 只判断 `Get-PortOwners(port).Count > 0`；不校验 owner 身份，不写 PID 记录 |
| `NAPCAT_WORKDIR` | `launcher.ps1` 和 `napcat.bat` 均未设置；第二轮未直接枚举 DSH PID 1492 的环境块，不能断言其一定为空 |

## 8. 运行态基线（复用第二轮，不重新采集）

| 项 | 值 |
|---|---|
| 结论 | `NAPCAT_ONEBOT_CHAIN=BLOCKED` |
| NapCat 登录 | `isLogin=true`、`isOffline=false`、`loginPhase=ready`、`coreReady=true` |
| 3000/3001/6099 监听 | 均由 QQ NodeService PID `24680` 监听 |
| 3001 | 唯一 LISTEN `127.0.0.1:3001`；无稳定 ESTABLISHED；曾有 TIME_WAIT |
| 进程树 | `NapCatWinBootMain 25156 -> QQ 2116 -> NodeService 24680` |
| bridge | DSH PID `1492`，状态端口 `127.0.0.1:56111` |
| `/im-bridge/status` | `connected=false`、`selfId=""`、`accounts=[]`、`activeAccountId=""`、`version=1.59.1`、`autoStart=false`、`cacheDir=D:\iT\dsh-home\im-bridge` |
| `desktop-qq-process.json` | `D:\iT\dsh-home\im-bridge\desktop-qq-process.json` 不存在；`D:\iT\dsh-im-bridge\desktop-qq-process.json` 也不存在；`D:\iT` 下同名文件 0 个 |
| 最后 V4 错误 | `onebot identity verification failed: 无法读取本机 NapCat WebUI 配置，请检查安装目录。` |
| V4 失败次数 | 截至第二轮 `09:46:19.127Z` 连续 42 次失败、0 次成功 |

这些运行态值只用于解释源码行为；本轮没有重新扫码、没有重新核验端口、没有启动测试 WebSocket、没有创建或修复身份记录。
