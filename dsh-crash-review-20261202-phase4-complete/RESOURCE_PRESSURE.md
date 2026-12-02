# 资源压力与历史数据（只读整理）

本文件不新增采样，只把既有证据按“能证明 / 不能证明”整理。**18:35 的崩溃后基线不能反推 15:47 的瞬时状态。**

## 1. 崩溃窗口时间线

| 时间 (+08) | 事实 | 来源 |
|---|---|---|
| 15:12:51.084 | launcher 启动；Job Object `KILL_ON_JOB_CLOSE` | `evidence/phase3/10-crash-timeline.txt` |
| 15:12:58.789 | DSH shell PID 43432 | 同上 |
| 15:13:10.536 | bridge 记录“本地模型网关已启动” | `evidence/8777/07-bridge-gateway-starts.csv` |
| 15:32:54 | 7 个 DSH PID：32372、33672、34724、38664、43432、46876、48212 | `observation/snapshot-20261202T114547Z.json` |
| 15:47:45.7429477 | System Event 26：“Windows - 虚拟内存不足” | `evidence/windows-events/System.json` |
| 15:47:45.891 | bridge `tools/result`，tool=bridge_life_share，len=782 | `evidence/phase3/10-crash-timeline.txt` |
| 15:47:46.376 | `settings.json hot-reloaded from disk`，settings mtime 未变（空重载） | 同上 |
| 15:47:53.494 | `energy-stipend` / `messenger` lastCallAt | `reports/05-organ-watcher-patch-design.md` |
| 15:48:06.026 | dsh-pet 最后 heartbeat；下一次 15:53:06 缺失 | `evidence/phase3/10-crash-timeline.txt` |
| 15:48:54.879 | launcher：“主进程查询失败，状态不重置: 内存不足” | 同上 |
| 15:49:04.605 | System 7009/7000：Microsoft Account Sign-in Assistant 超时/启动失败 | `evidence/windows-events/System.json` |
| 15:49:17.942 | Crashpad `not connected` | `source/crashpad/debug.log` |
| 15:49:18.027 | host crash log 创建；`exit 4294930435` | `source/crashpad/host-log-redacted-excerpt.txt` |
| 15:53:19.075 | WMI 5858；ClientProcessId 46448；`0x8007000E` | `evidence/windows-events/Microsoft-Windows-WMI-Activity_Operational.json` |
| 15:56:11.866 | WMI 5858；同 client；同 `0x8007000E` | 同上 |
| 18:35:07 | 崩溃后基线：空闲 8.9 GiB；Commit 14.3/33.2 GB；页面文件 Peak 2,490 MB | `evidence/phase3/03-resource-baseline.txt` |

## 2. 进程与资源数据可用性

| 指标 | 12-02 15:47 是否可用 | 现有数据 | 结论 |
|---|---|---|---|
| DSH 进程数量 | 部分 | 15:32=7；16:05=6；17:05=6；18:05=0 | 能看出时间线，不能看出内存 |
| 每个 DSH PID 的命令行 | **否** | 快照只有 PID/名称/创建时间；`Cmd` 为空 | 33672 是否为 8777 只能是推测 |
| Working Set | **否** | 无 | 不能判断内存增长 |
| Private Bytes | **否** | 无 | 不能判断泄漏 |
| Commit | **否**（仅系统级 18:35） | 18:35 Commit 14.3/33.2 GB | 不能反推 15:47 |
| 页面文件 | **否**（仅 18:35） | Allocated 15,360 MB；Peak 2,490 MB；Current 373 MB | Peak 远低于上限，不等于“页面文件耗尽” |
| 线程/句柄 | **否** | 无 | 不能判断句柄/线程泄漏 |
| ComfyUI/本地模型 | **否** | 当前 8188 无监听；12-02 窗口无历史采样 | 不能判断其贡献 |
| 8777 | **否** | 当前 8777 无监听；窗口内无本地任务日志 | 只能作为低置信度叠加项 |

## 3. 系统级证据说明了什么

### 能证明

1. 15:47:45 确实出现“虚拟内存不足”弹窗，是 12-02 唯一一条、也是保留历史中唯一一条。
2. 15:48:54 launcher 明确报“内存不足”；15:53、15:56 WMI 查询返回 `E_OUTOFMEMORY`。
3. 18:35 崩溃后机器已恢复，空闲物理内存约 8.9 GiB，页面文件峰值 2,490 MB，远低于分配 15,360 MB。
4. 15:40–16:00 没有 Application Error 1000、WER 1001、BugCheck、Kernel-Power 41、Resource-Exhaustion-Detector 记录。

### 不能证明

1. 不能证明 15:47 是“页面文件耗尽”或“系统级 OOM”；事件 26 只说明虚拟内存不足，不记录肇事进程。
2. 不能证明 DSH 自身发生 JS heap OOM 或 commit limit failure。
3. 不能证明弹窗与 15:49:17 的 Crashpad 次生终止有同一原因。
4. 不能把 18:35 的空闲 8.9 GiB 当作 15:47 的现场值。
5. 不能给 8777 或 ComfyUI 定责；没有逐进程资源曲线。

## 4. 现有历史数据的边界

- `observation/system-samples.csv` 是 11:45 的一次冒烟采样，不是 15:47 窗口。
- `observation/snapshot-20261202T114547Z.json` 是 11:45 的进程快照，只有 PID/名称/创建时间；`Cmd` 为空。
- `evidence/8777/06..09` 是 20:51–20:59 取证时的历史日志/探针整理；不是 15:47 的实时采样。
- `evidence/phase3/03-resource-baseline.txt` 是 18:35 崩溃后基线；明确标注不能代表崩溃瞬间。
- `D:\iT\digital-life-state` 目录 mtime 15:49:09 只是旁证线索，本包未读取其正文，也不把它当作资源数据。

## 5. 结论

**资源压力事实存在，但归因未知。** 最稳妥的表述是：

> 15:47:45 出现虚拟内存不足弹窗；15:48:54 launcher 报内存不足；15:53/15:56 WMI 返回 E_OUTOFMEMORY。现有证据没有 15:47 的逐进程 Working Set/Private Bytes/Commit/句柄数据，也没有 Resource-Exhaustion 事件或 DSH dump，因此不能认定 DSH 因 OOM 退出，更不能把 8777/ComfyUI/五文件单独定为主因。

## 6. 下一次观测的最小采样集（仅设计，未执行）

1. 启动前：父进程 PID、命令行、完整环境变量（脱敏保存）。
2. 启动后每 30–60 秒：PID、PPID、CommandLine、WorkingSet、PrivateBytes、Commit、Threads、Handles。
3. 分界点：15:13:10 的 8777 启动点；比较前后 5 分钟增量。
4. 同时记录 `/health`、`/v1/local/status`、`local-ai.log`，判断 8777 是否 idle。
5. 不修改 settings/index/local-model-server/launcher；不启动/停止任何生产进程。
