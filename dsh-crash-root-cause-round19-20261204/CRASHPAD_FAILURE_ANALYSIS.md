# Crashpad 失败分析

## 1. 结论摘要

| 问题 | 结论 | 证据等级 |
|---|---|---|
| DSH 实际使用哪个 handler | **外部 Crashpad handler / 命名管道注册**；不是 DSH 自带的独立 handler。具体是哪一个外部 handler（豆包或其他）**未证实** | 安装树无本地 handler；`debug.log` 有 `TransactNamedPipe`；当前环境有豆包 handler，但不能当历史 |
| handler 是独立进程还是宿主内部 | Crashpad 协议上是独立 handler；DSH 自身安装树没有 `crashpad_handler.exe`；当前机器上可见豆包/Edge/WorkBuddy 各自的独立 handler，DSH 无专属 handler | 高（安装树/当前进程） |
| DSH 启动时实际继承什么环境变量 | **UNKNOWN**。当前 shell 的 `CHROME_CRASHPAD_PIPE_NAME` 指向豆包；没有 12-02 DSH 父/子进程环境快照 | 未知 |
| pipe 创建者/使用者 | 当前 pipe 创建者/owner 是豆包 PID 48152、handler PID 49056；DSH 12-02 的 pipe 名和创建者 **UNKNOWN** | 当前为 DIRECT；历史为 UNKNOWN |
| 为何 `not connected` | 15:49:17.942 Crashpad 客户端最后记录 `not connected`；此前有 297 次 `0xEA` 注册失败；直接含义是客户端未能建立可用 handler 连接 | 高（记录）；根因未完全闭合 |
| 是否有 Crashpad 数据库/dump/临时文件/崩溃报告 | DSH 安装树无 Crashpad 数据库；`D:\iT\dsh-cache`、`D:\iT\dsh-home` 无 DSH minidump；WER/Minidump/CrashDumps 无 12-02 DSH 文件；豆包 Crashpad reports 无 12-02 元数据 | 直接（文件检索）；缺失≠没发生 |
| 是否有证据证明 dump 创建失败 | **有间接证据**：`not connected` + 无 dump；没有“dump 写入失败”的显式日志 | 中高 |
| 是否有证据证明 handler 未启动 | **没有直接证据**。`0xEA` 说明有一个命名管道服务端在响应，不能断言 handler 完全没启动 | 未知/不足 |
| 是否有证据证明 pipe 指向错误 | **有机制证据但无身份闭环**：`0xEA`（`ERROR_MORE_DATA`）通常是协议/消息格式不匹配；不能证明是豆包 pipe | 中 |
| 是否有证据证明 handler 提前退出 | **没有**。没有 handler 生命周期日志/进程快照 | 未知 |

## 2. 关键原始记录

### 2.1 Crashpad debug.log

12-02 快照：`C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\debug.log` 的 43,761 B、298 行、SHA256 `E933DA898D25170DB01A4570E6B472DB764DCBFC680E3905BDE8DCCD41015083`；其中：

- `0xEA`：297 条；
- `not connected`：1 条；
- 首条 `0xEA` 为 2026-11-22 14:45:19.992（历史）；
- 12-02 的 `0xEA` 时点：15:12:59.470、15:12:59.781、15:13:10.561、15:14:10.377、15:14:59.437、15:18:10.634、15:19:19.333、15:47:02.748、15:47:33.547、15:47:33.709；
- 12-02 最后一条：15:49:17.942 `crashpad_client_win.cc:867] not connected`。

### 2.2 宿主退出记录

`D:\iT\dsh-cache\roaming\@deepseek-ai\dsh-desktop\logs\crash-2026-12-02T07-49-18-027Z-host.log`：

- 文件时间：2026-12-02T07:49:18.027Z（主机本地 15:49:18.027）；
- `app: @deepseek-ai/dsh-desktop 0.2.2-rc.5`；
- `electron: 44.7.0`，`node: 24.21.0`；
- `shell pid: 43432`；
- `Error: dsh desktop host exited with 4294930435`；
- 同一行带 `[1202/151259.781:ERROR:... TransactNamedPipe ... (0xEA)]`；
- 15:49:17.942 的 `not connected` 出现在同一段错误文本中；
- 没有 JS 异常栈、没有 faulting module、没有 dump 路径。

`4294930435 = 0xFFFF7003`，是 Crashpad 的 `kTerminationCodeNotConnectedToHandler`，不是原始异常码。

## 3. Crashpad 机制拆解

### 3.1 Electron Node mode

DSH 以 Electron 44.7.0 / Node 24.21.0 运行；Electron 的 NodeMain 在 Windows 上会初始化 Crashpad。DSH 安装树没有独立 `crashpad_handler.exe`，`app.asar` 也没有可见的 Crashpad handler 文件；因此它只能：

1. 连接由启动环境提供的 `CHROME_CRASHPAD_PIPE_NAME` handler；或
2. 自己尝试启动一个 handler（但安装树没有找到对应二进制）。

现有 `debug.log` 的 `TransactNamedPipe` 证明它确实尝试连接一个**已存在的命名管道**。`0xEA` = `ERROR_MORE_DATA`（Windows error 234），`TransactNamedPipe` 读到比预期更多的数据，通常意味着：

- 服务端 handler 的注册响应格式与客户端期望不一致；
- 或客户端拿到的 pipe 不是对应的 Crashpad 协议实例；
- 或 handler 类型/版本不兼容。

这不是“找不到 pipe”（那会得到 `ERROR_FILE_NOT_FOUND`），也不是“拒绝访问”（`ERROR_ACCESS_DENIED`）。因此“pipe 完全不存在”不是最可能的解释；更可能是**pipe 存在但协议/实例不匹配**。

### 3.2 为什么 `0xEA` 从 15:12 就开始

- 15:12:59.470 与 15:12:59.781：DSH host 启动后约 0.7–1.0 秒；
- 15:13:10.561：bridge 记录 8777 网关启动后 25 ms；
- 之后 15:14、15:18、15:19 仍有间隔尝试；
- 15:47:02、15:47:33 再次出现；
- 15:49:17.942 变成 `not connected`。

这说明注册不是到最后才失败，而是**从启动早期就没有建立可用连接**。`not connected` 只是崩溃时 `DumpAndCrash` 的最终状态。

### 3.3 `0xFFFF7003` 的含义

Crashpad 的 `DumpAndCrash`/`CrashpadClient` 在无法连接 handler 时会用 `kTerminationCodeNotConnectedToHandler` 终止当前进程。它表达的是：

> “我尝试走崩溃转储路径，但没有可用的 handler；因此以这个次生终止码退出。”

它不表达：

- 原始异常是 OOM、JS heap、native allocation、非法指令还是访问冲突；
- faulting module；
- 线程/地址；
- 是否真的写入了 dump。

因此，把 `0xFFFF7003` 当作“根因码”是错误的；它只是“没有 handler 的终止码”。

## 4. 当前环境与历史环境的边界

### 4.1 当前环境（12-04，只读）

- 当前 shell 的 `CHROME_CRASHPAD_PIPE_NAME` 存在，指向 `\\.\pipe\crashpad_48152_<redacted>`；
- owner PID 48152 = `Doubao.exe`；
- handler PID 49056 = `Doubao.exe`，product `Doubao`；
- 数据库 `C:\Users\Administrator\AppData\Local\Doubao\User Data\Crashpad`；
- 当前 DSH 进程 0；DSH 安装树无 `crashpad_handler.exe`；DSH cache/home 无 Crashpad 数据库。

### 4.2 12-02 历史环境（UNKNOWN）

没有 12-02 15:12 的 DSH 父进程/子进程环境快照；不能证明 DSH 当时继承的就是豆包 pipe。`0xEA` 是“有一个不匹配的 pipe”的机制证据，不是“这个 pipe 属于豆包”的身份证据。

**合理推测（中高置信度，但不是事实）**：若 launcher/DSH 是从带豆包环境变量的父进程启动，DSH 可能继承 `CHROME_CRASHPAD_PIPE_NAME`，从而连接到豆包 handler；豆包 handler 与 Electron NodeMain 的注册协议不匹配，产生 `0xEA`，最终 `not connected`。  
**反证/缺口**：没有 12-02 的父进程环境；没有 pipe 名称；没有 handler 进程快照；不能写成已证实。

## 5. 为什么没有 dump

### 5.1 已检查位置

| 位置 | 结果 |
|---|---|
| `C:\Windows\Minidump` | 无 12-02 DSH 文件 |
| `C:\Windows\LiveKernelReports` | 无 12-02 DSH 文件 |
| `C:\Windows\MEMORY.DMP` | 不存在 |
| `C:\ProgramData\Microsoft\Windows\WER\ReportArchive` / `ReportQueue` / `Temp` | 无 12-02 DSH 匹配 |
| `C:\Users\Administrator\AppData\Local\CrashDumps` | 无 12-02 DSH 匹配 |
| `D:\iT\dsh-cache` / `D:\iT\dsh-home` / `D:\iT\dsh-im-bridge` | 无 DSH minidump/Crashpad 数据库 |
| 豆包 `Crashpad\reports` | 无 12-02 元数据匹配 |
| DSH `debug.log` | 只有 Crashpad 注册错误，没有 dump 写入成功记录 |

### 5.2 解释

- 没有 dump 是**可解释的**：handler 未连接，`DumpAndCrash` 无法写 dump，于是以 `0xFFFF7003` 终止。
- 但“没有 dump”也意味着**无法从 dump 还原原始异常**；这是本阶段最关键的证据缺口。
- 不能把“没有 dump”写成“没有崩溃”：host crash log 已直接记录 desktop host 退出。

## 6. D 的最终回答

**D（是否查明 Crashpad 失败原因）= 部分。**

- 已查明：15:49:17.942 `not connected`；此前 297 次 `0xEA`；安装树无 DSH 专属 handler；没有 DSH dump/WER；`0xFFFF7003` 是次生终止码。
- 已查明到机制层：`0xEA` 为命名管道 `ERROR_MORE_DATA`，指向 pipe/协议不匹配；不是“找不到 pipe”。
- 未查明：12-02 DSH 实际连接的 pipe 名称、创建者、handler 产品；是否继承豆包环境；handler 是否在启动时存在/提前退出；原始异常类型。
- 因此不能说“Crashpad 配置错误导致 DSH 崩溃”；只能说“Crashpad 无法连接 handler，导致崩溃时没有 dump，并以 0xFFFF7003 退出”。
