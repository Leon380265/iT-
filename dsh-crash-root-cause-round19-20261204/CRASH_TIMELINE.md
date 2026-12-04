# 崩溃时间线

- 主机本地时区：`UTC+08:00`
- 统一时间格式：`YYYY-MM-DD HH:mm:ss.SSS`
- 同步给出 UTC（`Z`）时间；用户所在 `UTC+07:00` 为主机时间减 1 小时。
- 本文件只整理既有日志、事件日志、进程探针、文件时间戳；没有新增运行时采样。
- 证据分级：`DIRECT`（原始日志/事件/文件直接记录）、`INFERENCE`（由多条证据推出的关系）、`ABSENCE`（检索不到，不等于证明没有发生）、`UNKNOWN`（没有材料）。

## 1. 主时间线（按主机本地时间）

| # | 本地时间 UTC+08 | UTC | 事件 | 关键对象/PID | 来源 | 分级 | 置信度 |
|---:|---|---|---|---|---|---|---|
| 1 | 2026-12-02 13:33:53.548 | 05:33:53.548Z | `importance-index.js` mtime | 文件 8,126 B | `D:\iT\dsh-im-bridge` 文件 stat | DIRECT | 高 |
| 2 | 2026-12-02 13:34:01.345 | 05:34:01.345Z | `agent-isolation.js` mtime | 文件 8,104 B | 同上 | DIRECT | 高 |
| 3 | 2026-12-02 13:34:20.196 | 05:34:20.196Z | `expression-learning.js` mtime | 文件 9,658 B | 同上 | DIRECT | 高 |
| 4 | 2026-12-02 13:35:44.640 | 05:35:44.640Z | `soul.js` mtime | 文件 9,861 B | 同上 | DIRECT | 高 |
| 5 | 2026-12-02 13:36:54.069 | 05:36:54.069Z | `index.js` mtime；978,578 B；SHA256 `865B…086A` | 文件 | 同上 | DIRECT | 高 |
| 6 | 2026-12-02 15:12:48（探针创建时间） | 07:12:48Z | launcher PowerShell 进程 46448 创建 | PID 46448 | `probe-hourly-20261202-153254.json` | DIRECT（时间取整秒） | 高 |
| 7 | 2026-12-02 15:12:51.084 | 07:12:51.084Z | `===== Launcher 启动 =====` | launcher | `launcher.log` L597 | DIRECT | 高 |
| 8 | 2026-12-02 15:12:51.117 | 07:12:51.117Z | Job Object 创建，`KILL_ON_JOB_CLOSE` | launcher | `launcher.log` L598；`launcher.ps1` L478 | DIRECT | 高 |
| 9 | 2026-12-02 15:12:52.873 | 07:12:52.873Z | NapCat 纳管；PID 45524 | 45524 | `launcher.log` L599 | DIRECT | 高 |
| 10 | 2026-12-02 15:12:57.178 | 07:12:57.178Z | panel `cmd` 纳管；PID 43436 | 43436 | `launcher.log` L601 | DIRECT | 高 |
| 11 | 2026-12-02 15:12:58.789 | 07:12:58.789Z | DSH shell 纳管/启动；PID 43432 | 43432 | `launcher.log` L603-604；host log L9 | DIRECT | 高 |
| 12 | 2026-12-02 15:12:59.470 | 07:12:59.470Z | Crashpad `TransactNamedPipe` `0xEA`（启动早期） | DSH 子进程（未记录） | `debug.log` 12-02 snapshot | DIRECT | 高 |
| 13 | 2026-12-02 15:13:06.804 | 07:13:06.804Z | launcher 进入守护，等待 DSH 主进程消失 | launcher | `launcher.log` L605 | DIRECT | 高 |
| 14 | 2026-12-02 15:13:08.818 | 07:13:08.818Z | bridge `apply`：cwd `D:\iT\dsh-home\profiles\desktop` | bridge | `bridge.log` L9299 | DIRECT | 高 |
| 15 | 2026-12-02 15:13:10.520 | 07:13:10.520Z | DSH PID 33672 创建（7 个 DSH 进程中唯一在该毫秒窗口创建的） | 33672 | `probe-hourly-153254` | DIRECT | 高 |
| 16 | 2026-12-02 15:13:10.536 | 07:13:10.536Z | “本地模型网关已启动：http://127.0.0.1:8777/v1” | bridge/8777 | `bridge.log` L9306 | DIRECT | 高 |
| 17 | 2026-12-02 15:13:10.561 | 07:13:10.561Z | Crashpad `0xEA`（网关启动后 25 ms） | DSH/桥 | `debug.log` snapshot | DIRECT | 高 |
| 18 | 2026-12-02 15:32:54 | 07:32:54Z | 7 个 DSH 进程：32372、33672、34724、38664、43432、46876、48212；launcher 46448 在 | 7 个 DSH；46448 | `probe-hourly-153254.json` | DIRECT | 高 |
| 19 | 2026-12-02 15:47:02.748 | 07:47:02.748Z | Crashpad `0xEA` | DSH 子进程 | `debug.log` snapshot | DIRECT | 高 |
| 20 | 2026-12-02 15:47:17.214 | 07:47:17.214Z | `bridge_life_artifact` 候选/命中；结果 124 B | bridge | `bridge.log` L9636-9638 | DIRECT | 高 |
| 21 | 2026-12-02 15:47:25.141 | 07:47:25.141Z | `bridge_capabilities` 结果 29,156 B | bridge | `bridge.log` L9640 | DIRECT | 高 |
| 22 | 2026-12-02 15:47:25.302 | 07:47:25.302Z | `organ_memory_v2_remember` 结果 230 B | bridge | `bridge.log` L9641 | DIRECT | 高 |
| 23 | 2026-12-02 15:47:33.408 | 07:47:33.408Z | `organ_memory_v2_remember` 结果 237 B | bridge | `bridge.log` L9642 | DIRECT | 高 |
| 24 | 2026-12-02 15:47:33.468 | 07:47:33.468Z | `pwsh` 候选；0xEA 随后 79/241 ms | bridge | `bridge.log` L9643；`debug.log` | DIRECT | 高 |
| 25 | 2026-12-02 15:47:34.430 | 07:47:34.430Z | `pwsh` 工具结果 2,051 B | bridge | `bridge.log` L9644 | DIRECT | 高 |
| 26 | 2026-12-02 15:47:45.207 | 07:47:45.207Z | `bridge_life_share` 候选 | bridge | `bridge.log` L9645 | DIRECT | 高 |
| 27 | **2026-12-02 15:47:45.742** | **07:47:45.742Z** | **System `Application Popup` 26：Windows - 虚拟内存不足；csrss.exe PID 820；RecordId 14527** | 系统/820 | `System` 事件 26 | DIRECT | 高 |
| 28 | 2026-12-02 15:47:45.891 | 07:47:45.891Z | `bridge_life_share` 结果 782 B（虚拟内存事件后 148 ms） | bridge | `bridge.log` L9646 | DIRECT | 高 |
| 29 | 2026-12-02 15:47:46.376 | 07:47:46.376Z | `settings.json hot-reloaded from disk`（空重载线索） | watcher | `bridge.log` L9647 | DIRECT | 高 |
| 30 | 2026-12-02 15:47:53.610 | 07:47:53.610Z | `bridge_life_share` 结果 3,464 B | bridge | `bridge.log` L9648 | DIRECT | 高 |
| 31 | 2026-12-02 15:48:06.026 | 07:48:06.026Z | dsh-pet 最后 heartbeat；15:53:06 缺失（旧证据） | dsh-pet | prior Phase3/4 evidence | DIRECT（旧包） | 中高 |
| 32 | 2026-12-02 15:48:23.253 | 07:48:23.253Z | bridge.log 最后一条可见记录（`skipped: qq-priority`） | bridge | `bridge.log` L9656 | DIRECT | 高 |
| 33 | 2026-12-02 15:48:54.879 | 07:48:54.879Z | launcher “主进程查询失败，状态不重置: 内存不足” | launcher 46448 | `launcher.log` L606 | DIRECT | 高 |
| 34 | 2026-12-02 15:49:04.605 | 07:49:04.605Z | System 7009/7000：Microsoft Account Sign-in Assistant 超时/启动失败 | SCM PID 992 | `System` RecordId 14528/14529 | DIRECT | 高（但非直接因果） |
| 35 | **2026-12-02 15:49:17.942** | **07:49:17.942Z** | **Crashpad `crashpad_client_win.cc:867] not connected`（最后一行）** | DSH 崩溃子进程 | `debug.log` snapshot 第 298 行 | DIRECT | 高 |
| 36 | **2026-12-02 15:49:18.027** | **07:49:18.027Z** | **host crash log 创建；desktop host 退出 4294930435 (`0xFFFF7003`)；shell PID 43432** | 崩溃子进程（推断 48212） | `crash-2026-12-02T07-49-18-027Z-host.log` L1/L9/L12 | DIRECT（退出）/INFERENCE（PID） | 高/中高 |
| 37 | 2026-12-02 15:51:49.387 | 07:51:49.387Z | WMI 5858；ClientProcessId 30876；`0x80041017`（另一程序查询 baseboard） | 30876 | WMI Operational RecordId 19396 | DIRECT | 高（无关基线噪声） |
| 38 | **2026-12-02 15:53:19.075** | **07:53:19.075Z** | **WMI 5858；ClientProcessId 46448；查询 `Win32_Process`；`0x8007000E`** | launcher 46448 | WMI RecordId 19397 | DIRECT | 高 |
| 39 | **2026-12-02 15:56:11.866** | **07:56:11.866Z** | **WMI 5858；同 client、同查询、同 `E_OUTOFMEMORY`** | launcher 46448 | WMI RecordId 19398 | DIRECT | 高 |
| 40 | 2026-12-02 16:05:02 | 08:05:02Z | DSH 6 个；**48212 消失**；33672 仍在；launcher 46448 仍在 | 6 个 DSH | `probe-hourly-160502.json` | DIRECT | 高 |
| 41 | 2026-12-02 17:05:02 | 09:05:02Z | DSH 仍 6 个；33672 仍在；launcher 46448 仍在 | 6 个 DSH | `probe-hourly-170502.json` | DIRECT | 高 |
| 42 | 2026-12-02 18:05:02 | 10:05:02Z | DSH 0；launcher 46448 消失；33672 消失；无退出日志 | 0 | `probe-hourly-180502.json` | DIRECT（状态）/UNKNOWN（原因） | 高/未知 |
| 43 | 2026-12-03 12:02:16.885 | 04:02:16.885Z | launcher 重启；12:02:18 NapCat 重启 | launcher | `launcher.log` L607-610 | DIRECT | 高 |
| 44 | 2026-12-03 12:04:31.997 | 04:04:31.997Z | bridge `apply` 重新加载；12:04:33 网关重启；12:05 探针 7 个 DSH | DSH 重启 | `bridge.log` L9657-9664；`probe-hourly-20261203-120502` | DIRECT | 高 |

## 2. 关键时间差

| 关系 | 差值 | 解释 |
|---|---:|---|
| 15:47:45.207 `bridge_life_share` → 15:47:45.742 System 26 | 535 ms | 时间相邻，不能据此认定 bridge 工具触发了系统内存弹窗 |
| System 26 → 15:49:17.942 `not connected` | 1 分 32.199 秒 | 有足够时间让宿主继续执行；不是同一毫秒事件 |
| `not connected` → host log 创建 | 85 ms | Crashpad 最后记录后，父壳立即记录 host 退出 |
| host 退出 → 15:53:19 WMI OOM | 4 分 1 秒 | 系统压力持续；launcher 仍在，但查询失败 |
| 15:32:54 7 DSH → 16:05:02 6 DSH | 32 分 8 秒 | 48212 消失；没有逐秒退出记录 |
| 16:05 → 17:05 仍 6 DSH | 1 小时 | host 子进程崩溃后，shell/其他 DSH 进程仍存活 |
| 17:05 → 18:05 0 DSH | 1 小时 | launcher 46448 与 6 个 DSH 一起消失；无日志解释 |

## 3. 事实、推断与未知

### 事实

- 15:47:45.742 发生虚拟内存不足系统弹窗；记录只给出弹窗宿主 `csrss.exe` PID 820，不给出肇事进程。
- 15:48:54.879 launcher 报内存不足；15:53/15:56 WMI 查询 DSH 进程返回 `E_OUTOFMEMORY`。
- 15:49:17.942 Crashpad `not connected`；15:49:18.027 host 退出码 `0xFFFF7003`。
- 15:40–16:00 没有 Application Error 1000、WER 1001、BugCheck、Kernel-Power 41、Resource-Exhaustion-Detector 记录。
- 16:05/17:05 仍有 6 个 DSH 进程；48212 消失；33672 仍在；18:05 全部 DSH 为 0。

### 推断

- **48212 很可能是崩溃的 desktop host 子进程**：它是 15:32 的 7 个 DSH PID 中唯一在 16:05 消失的；43432 是父壳（host log 的 “shell pid”），在 16:05/17:05 仍存在。  
  - 置信度：中高。  
  - 缺口：没有 PID 的父子关系/命令行；不能写成命令级确认。
- **33672 很可能是 8777 helper**：创建时间 15:13:10.520，bridge 在 15:13:10.536 记录网关启动，相差 16 ms；7 个 DSH 进程中只有它在这个窗口创建。  
  - 置信度：高（仅“很可能”，不是确认）。  
  - 缺口：`Cmd` 为空；没有历史命令行/父 PID。
- **launcher 46448 在 15:48:54 后没有继续写日志，但在 15:53/15:56/17:05 仍存活**：说明它没有被内存不足立即杀死，但已无法完成 WMI 查询。  
  - 置信度：高（进程存在）；“为什么 18:05 消失”未知。

### 未知

- 触发 `DumpAndCrash` 的原始异常类型、异常码、faulting module。
- 15:47:45 是哪个进程/哪类提交导致虚拟内存不足。
- DSH 7 个进程各自的 Working Set/Private Bytes/Commit/线程/句柄。
- 8777 的实际命令行、父 PID、内存和是否在 15:47 之前处理过任务。
- launcher 46448 在 17:05–18:05 之间如何结束。
- DSH 历史启动环境是否真的带有 `CHROME_CRASHPAD_PIPE_NAME`。

## 4. 时间线使用限制

1. 不要把 `0xFFFF7003` 当成 DSH 的原始异常码。
2. 不要把 15:47:45 的系统弹窗直接写成“DSH OOM 证据”；它只证明系统层资源压力。
3. 不要把 18:35 或 12-04 的内存快照反推为 15:47 现场。
4. 不要把“没有找到 Application Error”写成“没有发生异常”；日志缺失本身就是缺口。
5. 不要把 48212/33672 的推断写成已确认的父子关系或命令行事实。
