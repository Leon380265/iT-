# RESOURCE_MONITOR_DESIGN

## 1. 目标

为下一次 DSH 受控启动提供**只读、可审计、可追加**的资源采集能力，重点回答：

- DSH 宿主/渲染器/Node/豆包/8777 在崩溃前是否出现 Working Set、Private Bytes、Commit、Handle、Thread、CPU 时间异常；
- 系统物理内存、Commit、Commit Limit、Pagefile 是否在崩溃前发生系统性耗尽；
- 采集器自身是否成为干扰源。

## 2. 非目标

- 不启动、停止、挂起、注入、调试或修改任何目标进程。
- 不读取目标进程内存、命令行、聊天内容、Token 或 Cookie。
- 不替代 dump；不保证捕获原始异常。
- 不修改注册表、ACL、launcher、settings.json、Crashpad。

## 3. 脚本与版本

| 项 | 值 |
|---|---|
| 文件 | `RESOURCE_MONITOR.ps1` |
| 版本 | `1.2.0` |
| PowerShell 兼容 | Windows PowerShell 5.1 / PowerShell 7.x |
| SHA256 | `9665076449BCE927460ECBC5D8FA8C94F4BD27860BCED828DBB327752EE9B7ED` |
| 默认间隔 | 30 秒 |
| 默认输出 | `%PSScriptRoot%\RESOURCE_MONITOR_SAMPLES.csv` |

## 4. 目标识别

### 4.1 匹配方式

脚本以 **PID 为主键**，支持四种匹配：

1. `-TargetPid`：精确 PID；
2. `-TargetName`：进程名精确/通配/省略 `.exe`；
3. `-TargetPathContains`：可执行文件路径子串，大小写不敏感；
4. `-TargetPort`：监听端口 owner PID（用于 8777/8787）。

同一 PID 命中多个条件时，`TargetLabel`/`MatchReason` 用分号合并；**不同 PID 永远不合并**。

### 4.2 默认目标

未显式传目标参数时，默认：

| 类型 | 默认值 |
|---|---|
| 名称 | `DeepSeek Harness.exe`、`electron.exe`、`node.exe`、`Doubao.exe`、`local-model-server.exe`、`crashpad_handler.exe` |
| 路径包含 | `DeepSeek Harness`、`\Doubao\`、`dsh-im-bridge`、`local-model-server` |
| 端口 | `8777`、`8787` |

显式传入任一目标参数时，默认集合不叠加；如要叠加，使用 `-AddDefaultTargets`。

### 4.3 匹配失败

未命中的 descriptor 会生成 `NOT_FOUND` 行，数值列全部为 `UNAVAILABLE`，不会写 0。这样可以看到“目标没出现”，而不是把缺失误读成 0 资源。

## 5. CSV 数据模型

38 列，固定顺序；每次采样追加，不重写历史。

| 组 | 列 | 来源/说明 |
|---|---|---|
| 运行标识 | `RunId`、`RecordType`、`SampleIndex` | 每次运行 GUID；行类型 `META_START`/`SYSTEM`/`MONITOR_SELF`/`PROCESS`/`ERROR`/`META_END` |
| 时间 | `TimestampLocal`、`TimestampUtc` | ISO 8601，本地 + UTC 两列 |
| 主机/用户 | `HostName`、`UserName` | 当前采集环境 |
| 目标 | `TargetLabel`、`MatchReason` | PID/名称/路径/端口匹配标签 |
| 进程身份 | `ProcessId`、`ParentProcessId`、`ProcessName`、`ExecutablePath`、`ProcessStartTimeLocal`、`ProcessStartTimeUtc` | `Win32_Process`；用于防 PID 复用 |
| 进程资源 | `WorkingSetBytes`、`PrivateBytes`、`CommitSizeBytes`、`HandleCount`、`ThreadCount`、`CpuTimeSeconds` | `Get-Process`；`CommitSizeBytes = Win32_Process.PageFileUsage × 1024` |
| 系统资源 | `SystemTotalPhysicalBytes`、`SystemFreePhysicalBytes`、`SystemCommittedBytes`、`SystemCommitLimitBytes`、`SystemCommitPercent` | `Win32_OperatingSystem` + `Get-Counter` |
| 页面文件 | `PagefileAllocatedBytes`、`PagefileCurrentBytes`、`PagefilePeakBytes` | `Win32_PageFileUsage`（MB → bytes） |
| 采集器自身 | `MonitorPid`、`MonitorWorkingSetBytes`、`MonitorPrivateBytes`、`MonitorHandleCount`、`MonitorThreadCount`、`MonitorCpuTimeSeconds` | 当前 PowerShell 进程；每个采样点写 `MONITOR_SELF` 行 |
| 状态 | `Status`、`Error`、`Notes` | `OK`/`PARTIAL`/`NOT_FOUND`/`PROCESS_EXITED_OR_INACCESSIBLE`/`MONITOR_ERROR`；错误原文截断 |

### 5.1 缺失/失败语义

- `UNAVAILABLE`：字段不可得，不代表 0。
- `ERROR:<message>`：字段查询异常。
- `NOT_FOUND`：目标不存在。
- `PROCESS_EXITED_OR_INACCESSIBLE`：CIM 看到但 `Get-Process` 已取不到。
- `PARTIAL`：系统指标或自监控部分失败。
- 下游分析不得把字符串 `UNAVAILABLE` 强制转成 0。

## 6. 采样循环

1. 写 `META_START`（脚本版本、SHA256、启动时间、参数、输出路径）。
2. 每个周期：
   - 记录 `SYSTEM` 行；
   - 记录 `MONITOR_SELF` 行；
   - 枚举目标，逐 PID 记录 `PROCESS` 行；
   - 枚举失败记录 `ERROR` 行，不终止采集。
3. 每个周期按“目标周期起点 + 请求间隔”计算剩余睡眠；采集耗时从间隔中扣除。若采集耗时超过间隔，下一周期立即开始，并在 `Notes`/时间戳上可见。
4. 写 `META_END`，包含实际采样数、运行时长、停止原因。

### 6.1 停止方式

- `Ctrl+C`：`try/finally` 尽力写 `META_END`；这是 best-effort，不保证在强制终止时一定写入。
- `-StopFile <path>`：循环检查文件存在后安全退出，状态 `STOP_FILE`，适合一键编排的 watchdog 使用。
- `-MaxSamples N`：达到 N 个采样后正常退出，用于离线测试。
- `-DurationSeconds N`：达到时长后正常退出。

## 7. 资源开销与干扰控制

- 每周期一次 `Get-CimInstance Win32_Process`、一次 `Get-Counter`、一次 `Get-NetTCPConnection`；都是只读查询。
- 不启用 ETW、不 attach、不注入；不占用目标进程句柄。
- 自身资源写入 `MONITOR_SELF`，可用于判断采集器是否造成额外压力。
- 默认 30 秒；不建议低于 5 秒，除非明确接受 WMI/性能计数器开销。
- 输出追加写；单行写入，避免一次性重写大文件。

## 8. 使用示例

```powershell
# 默认目标，30 秒，持续运行
.\RESOURCE_MONITOR.ps1 -OutputCsv "D:\iT\dsh-crash-diagnostic-round20-20261204\samples.csv"

# 只观察指定 PID
.\RESOURCE_MONITOR.ps1 -TargetPid 1234,5678 -OutputCsv "...\samples.csv"

# 名称 + 端口
.\RESOURCE_MONITOR.ps1 -TargetName 'DeepSeek Harness.exe' -TargetPort 8777 -OutputCsv "...\samples.csv"

# 默认目标 + 额外路径
.\RESOURCE_MONITOR.ps1 -AddDefaultTargets -TargetPathContains 'DeepSeek Harness' -OutputCsv "...\samples.csv"

# 安全停止文件
'stop' | Set-Content "...\monitor.stop"
.\RESOURCE_MONITOR.ps1 -StopFile "...\monitor.stop" -OutputCsv "...\samples.csv"
```

## 9. 验证状态

| 项 | 状态 |
|---|---|
| 静态解析 | PASS |
| 自身 PID 采样 | PASS |
| 同名多 PID | PASS（71 行 / 71 PID） |
| 路径匹配 | PASS（31 行 / 31 PID） |
| 端口缺失 | PASS（`NOT_FOUND`，无数值 0） |
| 默认目标 | PASS（45 行 / 41 进程 / 8 NOT_FOUND） |
| 追加写入 | PASS（2 次运行、10 行、1 个 header、2 个 RunId） |
| StopFile | PASS（0 采样、`STOP_FILE`） |
| 真实 DSH 宿主 | **NOT VERIFIED**（本阶段未启动 DSH） |
| Ctrl+C 运行路径 | **NOT VERIFIED**（未做破坏性中断测试） |

## 10. 已知限制

- 30 秒采样可能漏掉短时尖峰；不能替代 ETW/Perflogger 高频采样。
- `Get-CimInstance`/`Get-Counter` 在系统高压力时可能自身失败；失败会记录为 `PARTIAL`/`ERROR`，不会伪造。
- `Win32_Process.PageFileUsage` 是 KB 单位；脚本已乘以 1024。若字段缺失则 `UNAVAILABLE`。
- PID 可复用；必须结合 `ProcessStartTime` 和路径判断。
- 脚本不记录命令行，避免把 Token/聊天/密钥写进 CSV；Crashpad handler 的命令行采集在 `CRASHPAD_CAPTURE_DESIGN.md` 中单独设计，并需脱敏。
- 本阶段只证明离线可用，不证明真实 DSH 崩溃时一定能留下最后一段记录；需要真实受控启动验证。
