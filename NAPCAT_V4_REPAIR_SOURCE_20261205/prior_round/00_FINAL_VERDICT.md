# NapCat 登录后运行态验收（第二轮只读取证）

- 报告目录：`D:\iT\NAPCAT_POST_LOGIN_AUDIT_20261205`
- 主机：`SK-20260803JBVI`（Windows）
- 审计窗口：`2026-12-05T17:41:33+08:00` 至 `2026-12-05T17:47:19+08:00`
- 执行方式：只读进程、端口、TCP、日志、配置与源码检查；未重启、未停止、未启动任何进程，未扫码、未刷新二维码、未发送 QQ 消息、未创建测试 WebSocket、未修改生产文件。
- 终端事实时区：UTC+08:00（主机本地）。

## 结论

```text
NAPCAT_ONEBOT_CHAIN=BLOCKED
```

阻塞不在 NapCat 登录，也不在 OneBot 端口监听，而在 **V4 身份核验第一层：WebUI 配置读取使用了错误的 NapCat 目录**；此外，**`desktop-qq-process.json` 身份记录缺失**，即使修复第一层，V4 仍会在进程归属核验处失败。

### 链路分层

| 层级 | 结果 | 关键证据 |
|---|---|---|
| NapCat 登录 | **PASS** | `isLogin=true`、`isOffline=false`、`loginPhase=ready`、`coreReady=true`、`hasLoginError=false`；实际 QQ `3200****84` 与启动参数一致 |
| OneBot 监听 | **PASS** | `3000/3001/6099` 均由 PID `24680`（QQ NodeService）监听；3001 唯一监听者；HTTP `get_login_info` 返回同一账号 |
| V4 身份核验 | **FAIL** | 当前 `boot v4` 后连续 42 次 `onebot identity verification failed: 无法读取本机 NapCat WebUI 配置，请检查安装目录。`；0 次成功 |
| DSH bridge 连接 | **FAIL** | `connected=false`、`selfId=""`、`accounts=[]`；3001 当前无 `ESTABLISHED`，bridge 每 15 秒重试后立即关闭 |

### 实际阻塞点

1. **BLK-01（直接阻塞）**：`loginClient` 在设备配置应用之前构造，捕获了默认目录 `C:\Users\Administrator\NapCat`；该目录不存在。设备配置随后把 `cfg.napcat.dir` 改为 `D:\iT\NapCat.52230.Shell`，但已构造的 `loginClient` 仍使用旧目录，导致 V4 第一层 `loginClient.getStatus()` 读取 `webui.json` 失败。
2. **BLK-02（下一层阻塞）**：`D:\iT\dsh-home\im-bridge\desktop-qq-process.json` 不存在；V4 即使读到 WebUI 配置，也会在 `verifyDesktopOneBotListenerProcess()` 的“缺少NapCat启动进程记录”处失败。
3. **BLK-03（机制性阻塞）**：当前进程树是 `NapCatWinBootMain 25156 -> QQ 2116 -> NodeService 24680`。`desktop-napcat.js` 的 `rememberProcess()` 只记录启动器的直接子进程 `QQ.exe`，会记录 `2116`，而 3001 的监听者是 `24680`；V4 要求 `listenerPid === recordPid`，因此即使生成记录也会不一致。

### 通过项与未通过项

- **通过**：NapCat 已登录；3000/3001/6099 均已监听；3001 绑定 `127.0.0.1:3001`；OneBot HTTP `get_login_info` 可用；`index.js` 哈希与 V4 固定基线一致。
- **未通过**：V4 无法读取 WebUI 配置；身份记录缺失；3001 无稳定 `ESTABLISHED`；bridge `connected=false`。
- **附加风险**：当前 `apply` 日志明确警告 `allowUsers` 与 `allowGroups` 均为空，即使连接建立，所有入站消息也会被拒绝。该问题不用于判定当前连接阻塞，但会阻塞实际消息收发验收。
- **令牌**：WebUI 顶层 `token` 已确认存在，长度 12；上一轮已在本机执行结果中显示，本轮按约束不重复输出值。`webui.json` SHA256 仍为 `643C5163E124C61B5CF9B542F48DA6CFB4FB9488DC81CAF725F1ABBD39B3D1A5`。

### 大白话总结

NapCat 这边已经登录成功，3001 也确实开门了；问题出在 bridge 这边的“查令牌本子”步骤：它去默认的 `C:\Users\Administrator\NapCat` 找配置，但真正的安装目录是 `D:\iT\NapCat.52230.Shell`，所以每次刚连上就判定“读不到 WebUI 配置”，马上挂断。更麻烦的是，就算把目录改对，`desktop-qq-process.json` 这个“启动记录本”现在也没写；而且按现有写法，它记的很可能是 QQ 根进程 `2116`，不是真正监听 3001 的 NodeService `24680`，V4 仍然会拒绝。结论不是“QQ 没登录”，而是“登录和端口都好了，V4 身份链在配置路径和进程记录上卡死”。

### 需要龙娘决定的事项

以下仅为审计建议，本轮未改代码、未改配置：

- 是否将 `loginClient` 改为在设备配置应用之后构造，或改为惰性读取当前 `cfg.napcat.dir`。
- 是否让 `desktop-qq-process.json` 记录 3001 的实际监听进程 `24680`，而不是启动器直接子进程 `2116`；或者调整 V4 的记录模型，使其与 NapCat 实际进程树一致。
- 在修复前不要降低 V4 条件，不要用测试 WebSocket 或假 OneBot 绕过身份核验。

> 本轮结论只描述当前快照；任何代码、配置、进程重启后都需要重新取证。
