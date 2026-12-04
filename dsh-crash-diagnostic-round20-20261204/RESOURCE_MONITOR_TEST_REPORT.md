# RESOURCE_MONITOR_TEST_REPORT

## 1. 测试范围

- 测试对象：`RESOURCE_MONITOR.ps1` v1.2.0
- 测试环境：`SK-20260803JBVI`，Windows 11 `10.0.26100`，PowerShell `7.6.4`；另用 Windows PowerShell `5.1` 做兼容测试
- 测试性质：**离线只读测试**。没有启动 DSH，没有启停任何生产服务，没有制造内存压力，没有 attach 任何进程。
- 测试目标：当前 PowerShell 自身、系统 `svchost.exe`、当前豆包路径、当前不存在的 8777 端口。
- 脚本 SHA256：`9665076449BCE927460ECBC5D8FA8C94F4BD27860BCED828DBB327752EE9B7ED`
- 脚本行数：397
- CSV 列数：38

## 2. 测试矩阵

| 编号 | 测试 | 命令/参数 | 结果 | 判定 |
|---|---|---|---|---|
| T0 | 静态解析（PS7） | `[Parser]::ParseFile` | 0 parse error | PASS |
| T0b | 静态解析（PS5.1） | 同上 | 0 parse error | PASS |
| T1 | 自身 PID，2 采样 | `-TargetPid $PID -SampleIntervalSeconds 1 -MaxSamples 2` | 8 行；2×SYSTEM/2×MONITOR_SELF/2×PROCESS；META_START/END；exit 0 | PASS |
| T2 | 同名不同 PID，3 采样 | `-TargetName 'svchost.exe' -MaxSamples 3` | 224 行；216 个 PROCESS；72 个唯一 PID；exit 0 | PASS |
| T3 | 路径匹配，2 采样 | `-TargetPathContains '\Doubao\' -MaxSamples 2` | 68 行；62 个 PROCESS；31 个唯一 PID；exit 0 | PASS |
| T4 | 端口不存在，2 采样 | `-TargetPort 8777 -MaxSamples 2` | 8 行；2 个 `port:8777` `NOT_FOUND`；数值全 `UNAVAILABLE`；exit 0 | PASS |
| T5 | 默认目标，2 采样 | 无目标参数 `-MaxSamples 2` | 88 行；82 个 PROCESS；34 个唯一 PID；16 个 `NOT_FOUND`；exit 0 | PASS |
| T6 | 追加写入 | 同一 CSV 连续运行两次，每次 1 采样 | 10 行；header 1 行；2 个 RunId；2 个 META_END；exit 0 | PASS |
| T7 | StopFile | 预置 stop 文件 + `-StopFile` | 2 行；0 采样；状态 `STOP_FILE`；exit 0 | PASS |
| T8 | Windows PowerShell 5.1 | 5.1 下 1 采样 | 5 行；exit 0；`powershell.exe` 自监控正常 | PASS |
| T9 | Ctrl+C | 中断路径 | 未执行 | **NOT VERIFIED** |
| T10 | 真实 DSH 宿主 | DSH 进程 | 当前 0 个 DSH 进程 | **NOT VERIFIED** |

## 3. 关键测试数据

### T1 自身 PID 采样

第一个 PROCESS 行：

| 字段 | 值 |
|---|---|
| ProcessId | `49788` |
| ProcessName | `pwsh.exe` |
| WorkingSetBytes | `151,814,144` |
| PrivateBytes | `74,711,040` |
| CommitSizeBytes | `55,357,440` |
| HandleCount | `766` |
| ThreadCount | `35` |
| CpuTimeSeconds | `2.562` |
| Status | `OK` |

同采样点 SYSTEM 行：

| 字段 | 值 |
|---|---|
| SystemTotalPhysicalBytes | `17,085,890,560` |
| SystemFreePhysicalBytes | `7,378,124,800` |
| SystemCommittedBytes | `16,527,953,920` |
| SystemCommitLimitBytes | `33,192,017,920` |
| SystemCommitPercent | `49.79` |
| PagefileAllocatedBytes | `16,106,127,360`（15,360 MB） |
| PagefileCurrentBytes | `725,614,592`（692 MB） |
| PagefilePeakBytes | `2,610,954,240`（2,490 MB） |
| Status | `OK` |

### T2 同名不同 PID

- 3 采样得到 **216 个 PROCESS 行**、**72 个唯一 PID**。
- 每行有独立 PID、PPID、路径、启动时间、Working Set、Private Bytes、Commit Size、Handle/Thread/CPU。
- 说明脚本没有按名称合并同名进程。

### T4 端口不存在

`port:8777` 行：

| 字段 | 值 |
|---|---|
| TargetLabel | `port:8777` |
| ProcessId | `UNAVAILABLE` |
| WorkingSetBytes | `UNAVAILABLE` |
| PrivateBytes | `UNAVAILABLE` |
| CommitSizeBytes | `UNAVAILABLE` |
| Status | `NOT_FOUND` |
| Error | `NO_MATCHING_PROCESS_OR_LISTENER` |

**没有把缺失写成 0。**

### T7 StopFile

| 字段 | 值 |
|---|---|
| META_START Status | `STARTED` |
| META_END Status | `STOP_FILE` |
| Samples | `0` |
| DurationSeconds | `1.151` |

说明采集器可以在不接收 Ctrl+C 的情况下，通过文件信号安全停止；适合一键编排的 watchdog。

## 4. 失败语义验证

- 数值字段缺失时输出 `UNAVAILABLE`，不是 0。
- 采集异常输出 `ERROR:<message>`，不会伪造正常值。
- 目标不存在输出 `NOT_FOUND`，不会把“没找到”写成“资源为 0”。
- `PARTIAL` 用于系统指标或自监控部分失败，不隐藏失败。

## 5. 未验证项

| 项 | 原因 | 状态 |
|---|---|---|
| 真实 DSH 宿主采样 | 本阶段禁止启动 DSH；当前 DSH 0 进程 | NOT VERIFIED |
| 真实 DSH 崩溃时最后一段记录 | 不能制造崩溃；需受控启动 | NOT VERIFIED |
| Ctrl+C 运行路径 | 未做中断测试；仅实现 try/finally + StopFile | NOT VERIFIED |
| 高压力下 `Get-CimInstance`/`Get-Counter` 行为 | 未制造内存压力 | NOT VERIFIED |
| 长时间运行稳定性 | 仅短时测试；未做 24h soak | NOT VERIFIED |
| DSH 渲染器/Utility 子进程识别 | 当前 DSH 未运行 | NOT VERIFIED |

## 6. 结论

**PASS（离线范围）**：脚本可解析、可在 5.1/7 运行、可追加、可区分同名 PID、可记录 Private Bytes/Commit/Pagefile/系统 Commit、缺失值不伪造、StopFile 可安全停止。

**不等于真实宿主通过**：本阶段没有 DSH 进程，没有真实崩溃，没有 dump，没有 Ctrl+C 中断测试。所有真实宿主结论必须等下一阶段受控启动后重新验证。

## 7. 证据

- `evidence/TEST_SELF.csv`
- `evidence/TEST_SAME_NAME.csv`
- `evidence/TEST_PATH.csv`
- `evidence/TEST_NOTFOUND.csv`
- `evidence/TEST_DEFAULT.csv`
- `evidence/TEST_APPEND.csv`
- `evidence/TEST_STOP_FILE.csv`
- `evidence/TEST_PS51.csv`
- `evidence/RESOURCE_MONITOR_TEST_SUMMARY.txt`（测试摘要）
