# 第四阶段：下一次 DSH 故障观测方案（设计稿）

- 目标：在下一次 DSH 启动/运行/退出时，拿到足够证据回答“原始异常是什么、Crashpad 为什么没注册、内存压力是否触顶、退出码如何产生”
- 前提：本方案只读观测；不启动/关闭/重启 DSH，不改 Crashpad/WER/注册表/系统配置；启动动作由用户或龙娘执行
- 配套脚本：
  - `tools\observe-dsh.ps1`：低频采样 + 触发快照
  - `tools\collect-crash-snapshot.ps1`：事后一键快照
- 已做冒烟测试：`observe-dsh.ps1 -Once` 在 DSH 未运行时正常输出 1 行系统样本，不误报历史 `debug.log`；`collect-crash-snapshot.ps1` 在 DSH 未运行时正常输出 JSON/TXT

## 1. 观测分层

| 层级 | 采什么 | 频率 | 目的 |
|---|---|---|---|
| L0 系统 | Total/Free Physical、Total/Free Virtual、Commit Limit/Committed/Percent、PageFile Allocated/Current/Peak | 30s 刷新 / 5s 行 | 判断提交内存/页面文件是否触顶 |
| L1 进程 | DSH 进程树（PID、PPID、进程类型）、Working Set、Private Bytes、HandleCount、ThreadCount、CPU、StartTime | 5s | 判断是谁在涨、涨多快、是否有句柄/线程泄漏 |
| L2 Crashpad | `debug.log` 新增行、`0xEA` / `not connected`、`crashpad-handler` 进程、`CHROME_CRASHPAD_PIPE_NAME` | 5s / 30s | 判断注册失败与 handler 归属 |
| L3 退出 | host log、Application Error/WER 1000/1001、System 26/41/1001、DSH 退出码、dump 文件 | 退出后一次性 | 判断原始异常与是否有 dump |
| L4 可选 | ProcDump / WER LocalDumps / ETW | 需龙娘单独批准 | 抓原始异常栈；本阶段不实施 |

## 2. 采样脚本设计

### 2.1 `observe-dsh.ps1`

参数：

```powershell
.\observe-dsh.ps1 -OutputDir D:\iT\dsh-crash-review-20261202-phase4\observation\run-YYYYMMDD-HHMMSS -IntervalSeconds 5 -SystemIntervalSeconds 30
```

输出：

| 文件 | 内容 |
|---|---|
| `system-samples.csv` | 每 5s 一行：时间、物理/虚拟内存、Commit、页面文件、进程数、DSH 汇总、是否新增 0xEA/not connected、触发标记 |
| `dsh-processes.csv` | 每个 DSH/crashpad 进程一行：PID、PPID、名称、类型、WS、Private、句柄、线程、CPU、启动时间 |
| `events.jsonl` | 新增的 crashpad 日志行、触发事件、快照路径 |
| `trigger-*.json` | 触发时刻的系统 + DSH 进程快照 |

关键实现：

- 启动时先把 `debug.log` 里已有的 crashpad 行做哈希基线，**不把历史 0xEA 当作新事件**；冒烟测试已验证。
- `debug.log` 只读 tail 200 行，新增行按 SHA256 前 16 位去重。
- DSH 进程识别：路径含 `DeepSeek Harness` 或进程名 `DeepSeek|dsh`；crashpad handler 单独识别。
- 进程父 PID/`--type=` 从 `Win32_Process` 取，不保存完整命令行。
- 系统计数 30s 一次，进程计数 5s 一次；`Get-Process` 在 200 进程量级开销可接受。

### 2.2 `collect-crash-snapshot.ps1`

退出后立即运行：

```powershell
.\collect-crash-snapshot.ps1 -OutputDir D:\iT\dsh-crash-review-20261202-phase4\observation\snapshot-YYYYMMDD-HHMMSS -EventHours 2
```

输出 JSON/TXT，包含：

- OS 内存、Commit、页面文件
- DSH/crashpad 进程明细，Top 15 内存进程
- `CHROME_CRASHPAD_PIPE_NAME` 当前采集进程值（注明“不是 12-02 父进程环境”）
- 最近 3 份 host log 的文件名/大小/mtime/SHA256
- `debug.log` 最后 120 行
- 最近 2 小时 Application Error/WER 1000/1001、System 26/41/1001

## 3. 触发条件

| 条件 | 阈值 | 动作 |
|---|---|---|
| 提交内存 | `commitPercent >= 85%` | 写 `trigger-*.json`，记录 Top 进程 |
| 物理内存 | `freePhysical < 1.5 GB` | 写快照 |
| DSH Private | 单进程 `> 1.5 GB` | 写快照 |
| DSH 句柄 | 合计 `> 10,000` | 写快照 |
| Crashpad | 新增 `not connected` | 立即快照 + 标记 |
| Crashpad | 单次新增 `0xEA >= 5` | 写快照，记录时间簇 |
| 退出 | DSH 进程消失且 host log 新增 | 运行 `collect-crash-snapshot.ps1` |

触发快照之间至少 30s，避免自己写爆磁盘。

## 4. 观测窗口与运行手册

1. **准备**：确认 DSH 与 launcher 均未运行；确认 `observation` 目录为空；记录当前系统基线（可用 `collect-crash-snapshot.ps1` 先跑一次）。
2. **启动监控**：先启动 `observe-dsh.ps1`；确认 `dshProcessCount=0`、`system-samples.csv` 有基线行。
3. **启动 DSH**：由用户/龙娘手动启动；监控不主动拉起 DSH。
4. **运行**：正常使用；监控每 5s 记录；触发时写快照。
5. **退出**：DSH 退出后 10s 内运行 `collect-crash-snapshot.ps1`；停止 `observe-dsh.ps1`。
6. **收尾**：计算文件 SHA256，记录到 `MANIFEST.csv`；只上传脱敏后的日志与指标，不上传记忆正文、聊天内容、Token、密钥。
7. **对照**：如龙娘批准，下一次在干净环境（无 `CHROME_CRASHPAD_PIPE_NAME`）重复一次，比较 0xEA/注册结果。

## 5. 监控自身开销预算

| 项目 | 目标 | 说明 |
|---|---|---|
| CPU | < 2% 单核 | 5s 一次 `Get-Process` + 30s 一次 CIM |
| 内存 | < 80 MB | PowerShell 进程自身 |
| 磁盘 | < 20 MB/小时 | CSV 5s 一行约 0.5KB，1 小时约 360KB；进程表更小；触发快照少量 |
| 日志 | 轮转/上限 | 单次运行目录不超过 50MB；超过则停止并保留最后 3 个快照 |

## 6. 需要采集的关键字段（用于回答五个未知）

| 未知 | 需要的字段/证据 |
|---|---|
| 原始异常类型 | Application Error 1000 的 faulting module/code；WER 1001；BugCheck；host log 的 `hostDiagnostic`；可选 ProcDump |
| 12-02 父进程是否有 Doubao 管道 | 启动前父进程环境 `CHROME_CRASHPAD_PIPE_NAME`；host spawn 后的子进程环境 |
| 0xEA 与 not connected 是否同一链 | 每次注册尝试的 `0xEA` 时间、`crashpad-handler` PID/database、注册后是否有 `not connected` |
| 崩溃瞬间资源 | 5s 级 Commit/Private/WS/Handles/Threads/PageFile，触发快照 |
| 哪个进程造成内存不足 | Top 15 Private/WS 时间序列；DSH 进程树；页面文件 Current/Peak |

## 7. 与假设的对应

| 假设 | 观测判据 |
|---|---|
| H1 跨应用管道继承 | 启动前父环境有 `CHROME_CRASHPAD_PIPE_NAME`；DSH 注册到 Doubao handler；0xEA 出现；干净环境对照消失 |
| H2 DSH 无自己的 handler | 启动后无 `DeepSeek Harness --type=crashpad-handler`；无 handler database；注册失败 |
| H3 内存/abort | Commit 触顶、DSH Private/WS 飙升、页面文件 Current/Peak 上升；Application Error/WER/BugCheck 或 ProcDump |
| H4 bridge 五文件 | 变更文件哈希与 12-02 一致；崩溃前有 `importance-index` 大写入或 agent workspace 增长；仍不能单凭时间定罪 |
| H5 organ 警告 | host log 有 `getPromptContext` 警告；但六份历史 log 都有，不能单独解释 |

## 8. 隐私与边界

- 不采集聊天正文、记忆正文、人格数据、Token、密钥、Cookie。
- 进程命令行只解析 `--type=`，不保存完整参数。
- host log 可能含私人文本；只保留脱敏摘录，原文不上传。
- 所有输出只写 `D:\iT\dsh-crash-review-20261202-phase4\observation` 下；不写生产目录。
- 不修改 Crashpad/WER/注册表；L4 的 ProcDump/WER LocalDumps 必须另行审批。

## 9. 大白话总结

下一次别等崩了再抓瞎：先让一个小监控在后台每 5 秒记一次“谁占了多少内存、句柄多少”，每 30 秒记一次“系统提交内存和页面文件到哪了”，同时盯着 Crashpad 的 0xEA 和“not connected”。一旦内存过线、句柄过线、或者 Crashpad 又报没连上，就自动存一份快照。DSH 退出后再补一份完整快照，把 Application Error、WER、BugCheck、host log 一起收。这样下次至少能回答“是谁涨的、有没有 dump、是不是又注册到豆包的管道上了”，而不是只有一个 0xFFFF7003。

