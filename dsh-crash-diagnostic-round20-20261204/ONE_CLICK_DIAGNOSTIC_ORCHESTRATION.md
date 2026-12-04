# ONE_CLICK_DIAGNOSTIC_ORCHESTRATION

## 1. 目标

保持原来的“一键启动 iT”体验：用户仍然双击一个入口，完整聊天环境（panel、NapCat、DSH、ComfyUI、模型、语音）按原有顺序启动；诊断监控在后台先启动，不要求用户手动逐个启动任何服务。

**本阶段只提交设计，不修改 launcher、不改 `启动iT.vbs`、不新增生产快捷方式。**

## 2. 现有入口

- 现有 VBS：`D:\iT\launcher\启动iT.vbs`
- 现有 launcher：`D:\iT\launcher\launcher.ps1`
- 现有 VBS 通过 `Shell.Application.ShellExecute` 以 `runas` 启动 Windows PowerShell 5.1，隐藏窗口执行 `launcher.ps1`。
- 现有 launcher 自己管理子进程生命周期；诊断监控**不能进入它的 Job Object**，否则 launcher `CloseHandle(job)` 可能连带杀掉监控器。

## 3. 设计原则

1. 监控先启动，原有一键入口后启动。
2. 不改变原有服务启动顺序。
3. 不接管、不重写、不等待、不 kill 原有子进程。
4. 监控器失败不影响原有一键启动；失败只记日志。
5. 监控器与 launcher 的 Job Object 完全分离。
6. DSH 退出后，已写入 CSV 的最后一段资源记录保留；监控器可继续运行到停止信号。
7. 停止采集用 `StopFile` 或 Ctrl+C，不用 `TerminateProcess` 杀 DSH。
8. 监控器异常不能造成 DSH 崩溃或被终止。

## 4. 推荐编排

```text
用户双击“启动iT-诊断.vbs”（未来新增，不改旧入口）
        │
        ├─ 1. 解析 base = D:\iT\launcher
        ├─ 2. 创建本次运行目录 D:\iT\dsh-crash-diagnostic-round20-20261204\runs\<timestamp>\
        ├─ 3. 以隐藏窗口启动 RESOURCE_MONITOR.ps1
        │      -OutputCsv <run>\RESOURCE_MONITOR_SAMPLES.csv
        │      -SampleIntervalSeconds 30
        │      -StopFile <run>\monitor.stop
        │      -MaxSamples 0
        │      （用 Windows PowerShell 5.1，脚本已兼容）
        ├─ 4. 等待 3–5 秒，检查 CSV 是否出现 META_START
        │      ├─ 有：继续
        │      └─ 无：写 <run>\MONITOR_FAILED.txt，仍继续
        ├─ 5. 启动原有一键入口：D:\iT\launcher\启动iT.vbs
        │      （ShellExecute runas，参数/工作目录与原入口一致）
        ├─ 6. 启动独立 watchdog（可选）
        │      - 只读轮询 DeepSeek Harness.exe
        │      - 首次出现后，若连续 3 次（90 秒）不存在，等待 60 秒
        │      - 写 <run>\monitor.stop
        └─ 7. 用户需要提前结束时，运行“停止诊断采集.vbs”或手工写 monitor.stop
```

### 4.1 流程图

```text
┌──────────────────────────────┐
│ 用户双击“启动iT-诊断.vbs”     │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ 启动隐藏 RESOURCE_MONITOR     │
│ （独立进程，不在 launcher Job）│
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ 心跳检查：CSV 是否有 META_START│
│ 有 → 继续；无 → 记 MONITOR_FAILED│
└──────────────┬───────────────┘
               │ 无论成功/失败
               ▼
┌──────────────────────────────┐
│ 调用原有一键入口 启动iT.vbs   │
│ 原有 launcher 按原顺序启动     │
│ panel/NapCat/DSH/ComfyUI/...  │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ 监控持续追加 CSV               │
│ DSH 退出后最后一段仍在磁盘     │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ watchdog 检测 DSH 消失         │
│ 等待 60 秒 → 写 monitor.stop  │
│ 监控 finally 写 META_END       │
└──────────────────────────────┘
```

## 5. 监控启动细节

### 5.1 进程隔离

- 用 `ShellExecute`/`WScript.Shell.Run` 启动监控，**不要用 launcher 的 Job Object**。
- 不要设置 `KILL_ON_JOB_CLOSE`。
- 不要给监控器传 launcher 的 Job handle。
- 不要让监控器成为 DSH 的子进程。
- 监控器只读 `Get-Process`/`Get-CimInstance`/`Get-Counter`/`Get-NetTCPConnection`。

### 5.2 心跳与失败处理

- 监控启动后，等待 3–5 秒；
- 检查 `<run>\RESOURCE_MONITOR_SAMPLES.csv` 是否有 `META_START`；
- 失败：写 `<run>\MONITOR_FAILED.txt`（时间、退出码、stderr/stdout）；
- **无论监控是否失败，都继续调用原有一键入口**；
- 不允许因监控失败而跳过、重启或改变 DSH 启动。

### 5.3 运行目录

```text
D:\iT\dsh-crash-diagnostic-round20-20261204\runs\<YYYYMMDD-HHMMSS>\
  RESOURCE_MONITOR_SAMPLES.csv
  monitor.stop
  MONITOR_FAILED.txt        （仅失败时）
  ORCHESTRATION.log
  watchdog.log
```

### 5.4 停止

- 正常：watchdog 在 DSH 消失后写 `monitor.stop`；
- 手动：`停止诊断采集.vbs` 或 `New-Item monitor.stop`；
- 监控在 `finally` 写 `META_END`，状态 `STOP_FILE`；
- 不直接 `Stop-Process` 杀 DSH；不向 DSH 发送 Ctrl+C；
- 强制杀监控最多丢最后一行，不会影响 DSH。

## 6. 为什么不会改变原有启动顺序

- 诊断包装器**不自己启动** panel/NapCat/DSH/ComfyUI/模型/语音；
- 只调用原 `启动iT.vbs`；
- 原 launcher 的启动顺序、Job、清理列表、端口处理全部保持原样；
- 监控先启动，但监控不是服务、不占端口、不接管子进程；
- 监控失败时原入口仍执行。

## 7. 与 `RESOURCE_MONITOR.ps1` 的接口

已实现参数：

| 参数 | 用途 |
|---|---|
| `-OutputCsv` | 本次运行 CSV |
| `-SampleIntervalSeconds 30` | 默认 30 秒 |
| `-StopFile` | watchdog/手动停止 |
| `-MaxSamples 0` | 持续运行 |
| `-DurationSeconds 0` | 不设总时长 |
| 默认目标 | DSH/Electron/Node/Doubao/8777/8787 |

脚本已兼容 Windows PowerShell 5.1（与现有 VBS 一致），并在 PowerShell 7.6.4 下测试；不要求安装 PowerShell 7。

## 8. 未实现/未验证

- `启动iT-诊断.vbs`、`停止诊断采集.vbs`、watchdog 脚本**本阶段未创建**；
- 未修改 `启动iT.vbs`/`launcher.ps1`；
- 未真实双击测试；
- 未验证 watchdog 在 DSH 退出后的 90 秒判定；
- 未验证 UAC 两次提升的实际交互；
- 未验证监控器在 launcher Job 外的进程树关系（设计上要求独立，需真实启动确认）。

## 9. 结论

**一键启动工作流：设计上保持，未实测。**

- 监控先启动、原入口后启动；
- 不改变服务顺序、不接管生命周期、不因监控失败改变生产；
- 需要下一阶段实现包装器并做一次无 DSH 的干跑，再考虑真实受控启动。
