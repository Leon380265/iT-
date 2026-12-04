# INTERRUPT_TEST_REPORT

## 1. 结论

**正常完成与 StopFile 收尾在 Windows PowerShell 5.1 / PowerShell 7.6.4 下均通过；真实 Ctrl+C 中断在本执行环境未能注入成功，状态为 NOT_VERIFIED，不能写成 PASS。**

- 正常 `-MaxSamples 2`：两次运行均为退出码 `0`、8 行 CSV、38 列、最后一行 `META_END`、状态 `COMPLETED`；目标 dummy 进程仍存活。
- `StopFile`：两次运行均为退出码 `0`、2 行 CSV、38 列、最后一行 `META_END`、状态 `STOP_FILE`；目标 dummy 进程仍存活。
- 真实 Ctrl+C：尝试通过 `CreateProcess(CREATE_NEW_CONSOLE)` + `AttachConsole` + `GenerateConsoleCtrlEvent(CTRL_C_EVENT, 0)` 注入；PS 5.1 尝试返回 `AttachConsole failed: 6 (ERROR_INVALID_HANDLE)`，没有 Ctrl+C 送达；监视器继续采样，最后被人工终止，CSV 没有 `META_END`。PS 7 的两次尝试也没有产生有效中断记录。
- 因此：**CSV 正常收尾已证实；Ctrl+C 的 `try/finally` 收尾未证实**。生产入口不得把 Ctrl+C 当作已验证的停止路径。

## 2. 测试边界

| 项目 | 事实 |
|---|---|
| 测试对象 | `RESOURCE_MONITOR.ps1` v1.2.0，23,753 B，397 行，SHA `9665...B7ED` |
| 测试目录 | `D:\iT\dsh-crash-diagnostic-round20-followup-20261204\offline-tests` |
| 原目录 | `D:\iT\dsh-crash-diagnostic-round20-20261204` 只读，未写入 |
| 测试目标 | `TEST_TARGET.ps1` 独立 dummy 进程，只写 PID 文件并 sleep；不是 DSH/生产进程 |
| 生产服务 | 未启动、未停止、未重启 DSH、NapCat、panel、ComfyUI、模型、语音 |
| 调试器/崩溃 | 未使用 ProcDump、WER LocalDumps、WerSvc、attach、Crashpad；未制造崩溃 |

### 路径冲突说明

任务文本写的是 `D:\iT\dsh-crash-diagnostic-round20-followup\offline-tests`，但本轮硬约束只允许写入 `D:\iT\dsh-crash-diagnostic-round20-followup-20261204`。本轮实际使用后者，没有在允许根之外创建测试目录。该差异已记录，不静默改写到 `...followup`。

## 3. 正常完成与 StopFile 结果

| 用例 | 主机 | 退出码 | CSV 行 | 列 | `META_END` | 最后一行是 `META_END` | 重复表头 | 坏列行 | 目标存活 | 结论 |
|---|---|---:|---:|---:|---|---|---|---:|---:|---|
| PS51_MAXSAMPLES | Windows PowerShell 5.1 | 0 | 8 | 38 | COMPLETED | true | 0 | 0 | true | PASS |
| PS7_MAXSAMPLES | PowerShell 7.6.4 Core | 0 | 8 | 38 | COMPLETED | true | 0 | 0 | true | PASS |
| PS51_STOPFILE | Windows PowerShell 5.1 | 0 | 2 | 38 | STOP_FILE | true | 0 | 0 | true | PASS |
| PS7_STOPFILE | PowerShell 7.6.4 Core | 0 | 2 | 38 | STOP_FILE | true | 0 | 0 | true | PASS |

正常完成的 CSV 结构：

- 表头字段 `38` 个；
- `META_START` 1 行；
- 每次 sample 有 `SYSTEM`、`MONITOR_SELF`、`PROCESS` 行；
- `META_END` 1 行，位于最后；
- 无重复表头、无残缺列行、无空白行。

## 4. 真实 Ctrl+C 尝试

### 4.1 PS 5.1 尝试

- helper：`offline-tests/Invoke-CtrlCTest.ps1`
- 机制：启动 monitor 到新 console；helper `FreeConsole` 后 `AttachConsole(monitorPid)`；再发 `CTRL_C_EVENT` 到 console group 0。
- 结果：`AttachConsole failed: 6`（`ERROR_INVALID_HANDLE`）；`CtrlCSignalReturned=false`；helper 返回 `-2`。
- 监视器没有收到 Ctrl+C，继续采样到 478 行；helper 退出后由测试侧强制终止；CSV **没有 `META_END`**。
- 目标 dummy 仍存活。
- 证据：`offline-tests/CTRL_PS51.json`、`offline-tests/results/CTRL_PS51.csv`。

### 4.2 PS 7 尝试

- 两次尝试均未产生有效 helper JSON 或有效中断 CSV；helper 退出码 `1`，目标 dummy 仍存活。
- 没有实际 Ctrl+C 送达，没有 `META_END`；不能用该结果证明 PS 7 的 finally 收尾。
- 证据：`offline-tests/CTRL_PS7_ATTEMPT.txt`；无有效 CSV/JSON 可列为 PASS。

### 4.3 为什么不能写成 PASS

“进程被 `TerminateProcess` / `Stop-Process` 终止”与“收到 Ctrl+C 后 `finally` 写 `META_END`”不是一回事。本环境没有可附加的 console，`GenerateConsoleCtrlEvent` 未成功；因此只能记录 `NOT_VERIFIED`。要得到 PASS，必须在真实交互式 console 中按 Ctrl+C，并检查 `META_END` 状态为 `INTERRUPTED`，且最后一行完整。

## 5. CSV 完整性判定

| 项目 | 正常/StopFile | Ctrl+C 尝试 |
|---|---|---|
| 单表头 | 是 | 是（但无 `META_END`） |
| 38 列 | 是 | 是 |
| 重复表头 | 0 | 0 |
| 坏列行 | 0 | 0 |
| 最后一行 `META_END` | 是 | 否 |
| 目标进程是否受影响 | 否 | 否（dummy 存活） |
| 结论 | PASS | NOT_VERIFIED |

## 6. 结论与限制

1. `RESOURCE_MONITOR.ps1` 在 5.1/7 的**正常完成**和 **StopFile** 路径可写出完整 `META_END`，CSV 结构正确。
2. 真实 Ctrl+C 的收尾尚未在本环境验证；当前只能依赖 StopFile/watchdog 作为生产停止路径，或在交互式 console 补做后再升级结论。
3. 生产入口设计必须把 `StopFile` 作为主停止机制；不能把 Ctrl+C 作为唯一依赖。
4. 测试只使用 dummy 目标，没有启动 DSH；本报告不覆盖 DSH 真实崩溃时的行为。
