# EVIDENCE_INDEX

## 1. 说明

本索引覆盖第二十阶段 `evidence` 目录的原始/派生证据，以及顶层文档的支持关系。

**原始证据含本机路径、PID、进程名、系统资源数字；`PROCESS_INVENTORY.csv` 不含命令行。** 上传 GitHub 时只上传脱敏摘要/文档；原始证据默认留在本机。

## 2. evidence 文件

| 文件 | 类型 | 来源 | 支持结论 | 敏感级别 | 是否适合原样上传 |
|---|---|---|---|---|---|
| `HOST_PREFLIGHT_RAW.txt` | 原始键值 | 只读 `Get-CimInstance`/`Get-Item`/`Get-FileHash`/注册表读取 | 宿主、DSH、Crashpad、资源基线 | 中：含路径/PID | 脱敏后可 |
| `PROCESS_INVENTORY.csv` | 派生清单 | `Win32_Process`，**不含命令行** | 当前进程、DSH/豆包/Node 进程数 | 低-中：PID/路径 | 可，建议保留 |
| `WER_LOCALDUMPS_RAW.txt` | 原始注册表 | `HKLM`/`HKCU` LocalDumps 读取 | 根值缺失、仅 Weixin 子键、HKCU 未配置 | 低 | 可 |
| `CRASHPAD_INVENTORY_RAW.txt` | 原始键值 | 安装树/数据目录/pipe/进程 | 无独立 handler、无 DSH DB、当前 pipe 属豆包 | 中：PID/pipe | 脱敏后可 |
| `EVENT_LOG_CONFIG_RAW.txt` | 原始键值 | `Get-WinEvent`/日志配置 | 20 MB Circular、记录数、provider 可用 | 低 | 可 |
| `DSH_CRASH_LOG_INVENTORY.csv` | 派生清单 | DSH `logs` 目录 | 6 host + 6 renderer crash log；无 dump | 中：日志路径/时间 | 脱敏后可 |
| `TEST_SELF.csv` | 测试原始 | 资源脚本自身 PID 2 采样 | 38 列、Private/Commit/Handle/Thread/CPU/系统指标 | 低：本机 PID/用户 | 可 |
| `TEST_SAME_NAME.csv` | 测试原始 | `svchost.exe` 3 采样 | 216 PROCESS/72 唯一 PID，不按名称合并 | 低-中：PID/路径 | 可 |
| `TEST_PATH.csv` | 测试原始 | `\Doubao\` 2 采样 | 62 PROCESS/31 唯一 PID | 低-中：路径 | 可 |
| `TEST_NOTFOUND.csv` | 测试原始 | `port:8777` 2 采样 | `NOT_FOUND`，数值 `UNAVAILABLE` | 低 | 可 |
| `TEST_DEFAULT.csv` | 测试原始 | 默认目标 2 采样 | 82 PROCESS/34 唯一 PID/16 `NOT_FOUND` | 中：多进程路径 | 脱敏后可 |
| `TEST_APPEND.csv` | 测试原始 | 两次运行追加 | 1 header、2 RunId、2 META_END、10 行 | 低 | 可 |
| `TEST_STOP_FILE.csv` | 测试原始 | StopFile 预置 | 0 采样、`STOP_FILE`、1.151 s | 低 | 可 |
| `TEST_PS51.csv` | 测试原始 | Windows PowerShell 5.1 | 5 行、exit 0、兼容性通过 | 低 | 可 |
| `RESOURCE_MONITOR_TEST_SUMMARY.txt` | 派生摘要 | 上述测试汇总 | 版本/SHA/行数/PASS/NOT VERIFIED | 低 | 可 |

## 3. 顶层文档与证据关系

| 文档 | 主要引用 |
|---|---|
| `README.md` | 全部结论摘要 |
| `HOST_DIAGNOSTIC_PREFLIGHT.md` | `HOST_PREFLIGHT_RAW.txt`、`PROCESS_INVENTORY.csv`、`WER_LOCALDUMPS_RAW.txt`、`CRASHPAD_INVENTORY_RAW.txt`、`EVENT_LOG_CONFIG_RAW.txt` |
| `EXISTING_TOOLS_INVENTORY.csv` | `HOST_PREFLIGHT_RAW.txt` |
| `RESOURCE_MONITOR_DESIGN.md` | `RESOURCE_MONITOR.ps1`、测试 CSV |
| `RESOURCE_MONITOR_TEST_REPORT.md` | `TEST_*.csv`、`RESOURCE_MONITOR_TEST_SUMMARY.txt` |
| `WER_LOCALDUMPS_DESIGN.md` | `WER_LOCALDUMPS_RAW.txt` + 官方文档 |
| `PROCDUMP_DESIGN.md` | `HOST_PREFLIGHT_RAW.txt`（ProcDump 不存在） |
| `NODE_ELECTRON_DIAGNOSTICS.md` | `DSH_CRASH_LOG_INVENTORY.csv`、`HOST_PREFLIGHT_RAW.txt`、只读日志搜索 |
| `CRASHPAD_CAPTURE_DESIGN.md` | `CRASHPAD_INVENTORY_RAW.txt` |
| `EVENT_TRIGGER_CAPTURE_DESIGN.md` | `EVENT_LOG_CONFIG_RAW.txt` |
| `ONE_CLICK_DIAGNOSTIC_ORCHESTRATION.md` | 现有 VBS/launcher 只读读取 |
| `DIAGNOSTIC_RISK_REVIEW.md` | 全部设计文档 |
| `ROUND20_REMAINING_BLOCKERS.md` | 全部未完成项 |
| `PRODUCTION_UNCHANGED.txt` | 生产哈希复核 |

## 4. 证据强度

| 等级 | 含义 |
|---|---|
| E1 | 原始文件/注册表/事件/进程快照，可直接复核 |
| E2 | 由原始数据派生的 CSV/摘要，可追溯 |
| E3 | 设计/推断，不含原始数据 |
| E4 | 未验证/不可补回 |

本阶段：

- E1：`HOST_PREFLIGHT_RAW.txt`、`WER_LOCALDUMPS_RAW.txt`、`CRASHPAD_INVENTORY_RAW.txt`、`EVENT_LOG_CONFIG_RAW.txt`、`TEST_*.csv`；
- E2：`PROCESS_INVENTORY.csv`、`DSH_CRASH_LOG_INVENTORY.csv`、`RESOURCE_MONITOR_TEST_SUMMARY.txt`；
- E3：各设计文档；
- E4：真实 DSH 宿主/崩溃/dump、Ctrl+C、WER/ProcDump 实际效果。

## 5. 禁止

- 不把 `TEST_*.csv` 当成 DSH 崩溃瞬间数据；
- 不把 `HOST_PREFLIGHT_RAW.txt` 的 12-04 快照当成 12-02 状态；
- 不把当前豆包 Crashpad pipe 当成 DSH；
- 不上传原始 dump（当前也没有 dump）。
