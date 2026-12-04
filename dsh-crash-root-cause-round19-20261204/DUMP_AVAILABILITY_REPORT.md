# 转储可用性报告

## 1. 结论

**没有找到与 2026-12-02 DSH 宿主崩溃对应的可用内存转储、WER 报告或 Crashpad 数据库记录。** 现有证据只能证明 host 以 `0xFFFF7003` 退出；不能从 dump 还原原始异常。

## 2. 已检查位置与结果

| # | 位置 | 检查方式 | 结果 | 说明 |
|---:|---|---|---|---|
| 1 | `C:\Windows\Minidump` | 文件名/时间/内容匹配 | 无 2026-12-02 DSH 文件 | 系统小内存转储目录 |
| 2 | `C:\Windows\LiveKernelReports` | 同上 | 无 2026-12-02 DSH 文件 | 内核 live dump |
| 3 | `C:\Windows\MEMORY.DMP` | 存在性 | 文件不存在 | 没有内核完整转储 |
| 4 | `C:\ProgramData\Microsoft\Windows\WER\ReportArchive` | 目录/报告元数据 | 无 DSH 2026-12-02 匹配 | WER 归档 |
| 5 | `C:\ProgramData\Microsoft\Windows\WER\ReportQueue` | 同上 | 无 DSH 2026-12-02 匹配 | WER 队列 |
| 6 | `C:\ProgramData\Microsoft\Windows\WER\Temp` | 同上 | 无 DSH 2026-12-02 匹配 | WER 临时 |
| 7 | `C:\Users\Administrator\AppData\Local\CrashDumps` | 文件名/时间 | 无 DSH 匹配 | 用户 CrashDumps |
| 8 | `D:\iT\dsh-cache` | 递归文件名/数据库目录 | 无 DSH minidump / Crashpad DB | DSH cache |
| 9 | `D:\iT\dsh-home` | 同上 | 无 DSH minidump / Crashpad DB | DSH home |
| 10 | `D:\iT\dsh-im-bridge` | 同上 | 无 DSH minidump / Crashpad DB | bridge 目录 |
| 11 | 豆包 Crashpad `C:\Users\Administrator\AppData\Local\Doubao\User Data\Crashpad` | `reports` 元数据/文件名 | 无 2026-12-02 DSH 匹配 | 当前豆包 handler 数据库，不是 DSH 专属 |
| 12 | DSH `debug.log` | 文本 | 无 dump 写入成功记录；只有 `0xEA` 与 `not connected` | Crashpad 客户端日志 |

## 3. 为什么没有 dump

### 3.1 Crashpad 路径

- 15:49:17.942 `crashpad_client_win.cc:867] not connected`；
- 15:49:18.027 host 以 `0xFFFF7003` 退出；
- `0xFFFF7003` = `kTerminationCodeNotConnectedToHandler`，是 Crashpad 在**没有 handler**时的次生终止码；
- 没有 handler 连接，`DumpAndCrash` 不能写 minidump，因此没有 Crashpad dump 是符合机制的。

### 3.2 WER 路径

- 15:40–16:00 没有 WER 1001、Application Error 1000；
- 没有 WER 报告，说明系统没有把该退出当作可上报的 WER 崩溃，或 WER 服务未捕获；
- 但没有记录不等于没有异常；只是本机 WER 没有留下可用材料。

### 3.3 内核路径

- 没有 BugCheck、Kernel-Power 41、MEMORY.DMP；
- 说明不是蓝屏/内核崩溃；
- 不能排除用户态进程崩溃。

## 4. 现有可替代材料

| 材料 | 能回答什么 | 不能回答什么 |
|---|---|---|
| host crash log | 退出码、shell PID、版本、同段 `0xEA`/`not connected` | 原始异常类型、faulting module、线程、地址 |
| Crashpad `debug.log` | 注册失败历史、最后 `not connected` | handler 身份、pipe 名、原始异常 |
| bridge.log | 崩溃前工具活动、最后时间 | 进程内堆/栈、异常 |
| 事件日志 | 系统级内存压力、服务症状 | 进程内异常 |
| 进程探针 | PID 存在/消失 | 内存曲线、命令行、句柄/线程 |

## 5. 获取 dump 的后续选项（需批准）

1. **WER LocalDumps**：为 `DeepSeek Harness.exe` 配置 `LocalDumps`，在受控下一次启动时捕获用户态 dump；需要修改注册表，属于生产配置变更，须单独批准。
2. **ProcDump**：在受控启动时以 `-e -ma -x` 或按内存阈值抓取；需要额外工具和运行时，须批准。
3. **应用内异常钩子**：在 DSH 启动前/插件内记录 `uncaughtException`、`unhandledRejection`、`process.on('exit')`；但可能改变运行时行为，须在隔离环境验证。
4. **Crashpad 独立源**：为 DSH 提供独立 `crashpad_handler.exe` 和独立 database，再在隔离环境复现；需要新增二进制/配置，不能在生产直接做。

本阶段未执行以上任何一项；没有重启、没有启停 DSH、没有修改 Crashpad 配置。

## 6. 结论等级

- **dump 可用性**：NO（没有可用 12-02 DSH dump）。
- **能否从 dump 还原原始异常**：NO。
- **是否证明没有崩溃**：NO；host crash log 证明有退出。
- **下一步**：若必须继续根因定位，优先申请**受控下一次启动 + WER LocalDumps/ProcDump + 逐进程资源采样**，而不是继续从现有日志推断。
