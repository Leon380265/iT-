# EVENT_TRIGGER_CAPTURE_DESIGN

## 1. 目标

在不改变 DSH 运行逻辑、不修改审计策略、不安装驱动的前提下，利用 Windows 已有事件机制记录崩溃前后证据。

## 2. 事件清单

| 事件 | 日志/Provider | ID | 当前可用性 | 能提供什么 | 历史能否补回 |
|---|---|---|---|---|---|
| Application Error | Application / `Application Error` | `1000` | Provider 存在，日志启用 | 故障应用、模块、异常码、偏移、进程 ID | 仅在日志保留期内；12-02 窗口当时无 1000 |
| Windows Error Reporting | Application / `Windows Error Reporting` | `1001` | Provider 存在；**WerSvc 停止** | WER 报告 bucket、报告路径、部分故障信息 | 仅在日志保留期内；服务停止可能不生成 |
| Application Popup | System / `Application Popup` | `26` | Provider 存在，日志启用 | “Windows - 虚拟内存不足”等系统弹窗 | 日志保留期内可读 |
| Resource Exhaustion Detector | System / Operational / `Microsoft-Windows-Resource-Exhaustion-Detector` | `1003` | Provider 存在 | 收到虚拟内存不足通知 | 日志保留期内可读 |
| Resource Exhaustion Detector | System / Operational / 同上 | `2004` | Provider 存在 | 成功诊断，列出主要占用进程与字节数 | 日志保留期内可读；若未生成则无法补 |
| Process Creation | Security / `Microsoft-Windows-Security-Auditing` | `4688` | **未启用**（24h 无 4688） | 新进程 PID/PPID/映像/命令行（若开启命令行审计） | **不能补回**；必须事前开启 |
| Process Exit | Security / 同上 | `4689` | 未验证/通常未启用 | 退出状态 | **不能补回** |
| Kernel-Process ETW | ETW provider | N/A | 未开启 trace | 进程创建/退出、映像、PID/PPID | **不能补回**；需事前 trace |
| WER LocalDumps | 非事件 | N/A | 未配置 DSH | user-mode dump | 不能补回；需事前配置 |
| Crashpad dump | 非事件 | N/A | 无 DSH DB/dump | native crash dump | 不能补回；需事前确认 handler |

## 3. 哪些只能事前开启

必须事前准备、事后无法补回的：

1. `4688`/`4689` 进程创建/退出审计；
2. ETW `Kernel-Process` 或 WPR 进程跟踪；
3. WER LocalDumps 的 DSH 子键与 `DumpFolder`；
4. ProcDump attach；
5. Crashpad handler 身份、`CHROME_CRASHPAD_PIPE_NAME`、数据库路径；
6. 逐进程资源曲线；
7. Node/Electron diagnostic report / listener。

可以在事后从现有日志读取、但受 20 MB Circular 限制的：

- Application Error 1000；
- WER 1001（若服务生成）；
- Application Popup 26；
- Resource Exhaustion 1003/2004；
- 其他 System/Application 事件。

**当前日志只保留 20 MB Circular，不能把“现在还能看到 12-02”当成“永久保留”。**

## 4. 采集器设计

### 4.1 启动前

- 记录 Application/System/Security 的 `MaximumSizeInBytes`、`FileSize`、`RecordCount`、`LogMode`；
- 记录四类 provider 是否可用；
- 导出崩溃窗口前的 Application/System 事件快照（XML/CSV）；
- 记录当前 `4688` 计数（本机 24h 为 0）；
- 记录当前日志最早/最晚时间，估算保留窗口。

### 4.2 运行中轮询

建议 5–10 秒轮询一次，按 `RecordId` 去重：

```powershell
$since = (Get-Date).AddMinutes(-2)
Get-WinEvent -FilterHashtable @{
  LogName = 'Application'
  Id = 1000,1001
  StartTime = $since
} -ErrorAction SilentlyContinue
```

对 System：

```powershell
Get-WinEvent -FilterHashtable @{
  LogName = 'System'
  Id = 26,1003,2004
  StartTime = $since
} -ErrorAction SilentlyContinue
```

每条事件记录：

- `RecordId`、`TimeCreated`、`ProviderName`、`Id`、`Level`、`LogName`；
- `ProcessId`（事件 XML 的 `Execution ProcessID`，若有）；
- `Message`（脱敏后）；
- `EventXml` 原文（只落本地，不上传）；
- `FirstSeen` / `LastSeen`（轮询发现时间）。

### 4.3 崩溃后

- 立即停止轮询前，再读最后 2 分钟；
- 导出 Application/System 窗口事件；
- 检查 `Application Error 1000` 是否出现；
- 检查 `WER 1001` 是否出现；
- 检查 `Resource Exhaustion 1003/2004`；
- 检查 `Application Popup 26`；
- 检查 `Security 4688/4689`（若事前开启）；
- 与资源 CSV 时间对齐。

## 5. 本机现状

| 项 | 值 |
|---|---|
| Application log | Enabled；20 MB；Circular；约 7,636 条 |
| System log | Enabled；20 MB；Circular；约 13,165 条 |
| Security log | Enabled；20 MB；Circular；约 26,358 条 |
| `Application Error` | Provider 存在 |
| `Windows Error Reporting` | Provider 存在 |
| `Application Popup` | Provider 存在 |
| Resource Exhaustion Detector | Provider 存在，定义 1003/2004 |
| 24h 内 4688 | 0；未启用进程创建审计 |
| WER 服务 | Stopped / Manual |

## 6. 限制与风险

- 事件日志是 Circular，20 MB 很快覆盖；不能依赖长期历史。
- `Application Error 1000` 只有异常到达 WER 才出现；Crashpad 先接管时可能没有。
- `WER 1001` 在 `WerSvc` 停止时可能不生成；本阶段不启动服务。
- Resource Exhaustion 2004 可能只在检测器成功诊断时出现；12-02 窗口没有 2004，不能假设它一定出现。
- `Application Popup 26` 是系统弹窗，不等于 DSH 异常；只能作旁证。
- 4688 需要审计策略和命令行审计；这会改变安全日志量和隐私面，必须单独批准。
- 事件轮询本身是只读，但高频 `Get-WinEvent` 会增加开销；5–10 秒可接受，1 秒不合适。

## 7. 结论

**事件触发采集：默认事件可以事后读，进程级事件必须事前开。**

- 可以立即做：1000/1001/26/1003/2004 的窗口采集；
- 不能立即做：4688/4689、ETW 进程跟踪、WER LocalDumps、Crashpad dump；
- 历史已经丢失的：12-02 的 4688/4689、ETW、逐进程资源、Crashpad 环境与 dump；
- 本阶段不修改审计策略、不安装驱动、不开启未经批准的系统跟踪。
