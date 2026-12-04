# 资源数据缺口

本文件只记录“缺什么、为什么缺、下一步怎么补”，不把缺失写成“证明没有发生”。

## 1. 15:47 现场缺失

| 指标 | 是否有 15:47 值 | 现有替代 | 能否替代 | 需要的数据 |
|---|---|---|---|---|
| 系统 Committed Bytes / Commit Limit | 否 | 12-04 当前值；18:35 旧基线 | 否 | 15:45–15:50 每秒/每 30 秒性能计数器 |
| 系统 Available MBytes | 否 | 12-04 当前值 | 否 | 同上 |
| Pagefile Current/Peak | 否 | 12-04 Peak 2,490 MB | 否 | 15:47 前后 `Win32_PageFileUsage` |
| Paged Pool / Nonpaged Pool | 否 | 无 | 否 | `\Memory\Pool Paged Bytes` / `Pool Nonpaged Bytes` |
| Handle Count / Thread Count（系统/进程） | 否 | 无 | 否 | 逐进程 + 系统计数器 |
| DSH 每进程 Working Set | 否 | 15:32 只有 PID/名称/创建时间 | 否 | 30–60 秒逐进程快照 |
| DSH 每进程 Private Bytes/Commit | 否 | 无 | 否 | `Get-CimInstance Win32_Process` 或性能计数器 |
| DSH 每进程 Handle/Thread | 否 | 无 | 否 | 同上 |
| Electron/Node/豆包/8777 的资源 | 否 | 只有进程名/PID | 否 | 逐进程采样 |
| 事件 26 的肇事进程 | 否 | 事件只给 csrss PID 820 | 否 | ETW/内核 commit 归因或逐进程曲线 |
| 15:47 的 V8 heap / native allocation | 否 | 无 | 否 | `process.memoryUsage()`、V8 heap stats、原生分配跟踪 |

## 2. 为什么不能用现有数据替代

1. **18:35 旧基线**是崩溃后约 2 小时 45 分；期间 DSH/launcher 已退出，内存已释放。不能反推 15:47。
2. **12-04 当前基线**是崩溃两天后；机器重启/进程变化，不能反推。
3. **15:32 探针**只有 PID/名称/创建时间；`Cmd` 为空；没有内存/句柄/线程列。
4. **事件 26**只记录“系统虚拟内存不足”的弹窗，进程 ID 820 是 `csrss.exe`（弹窗宿主），不是肇事进程。
5. **WMI 5858**的 `ClientProcessId=46448` 是查询者 launcher，不是被查询的 DSH 进程；`0x8007000E` 只说明 WMI 查询分配失败。

## 3. 需要补采的最小集合

### 3.1 系统级

- `\Memory\Committed Bytes`
- `\Memory\Commit Limit`
- `\Memory\Available MBytes`
- `\Memory\Pool Paged Bytes`
- `\Memory\Pool Nonpaged Bytes`
- `\Memory\Handle Count`
- `\Memory\Thread Count`
- `\Paging File(_Total)\% Usage` / `Pages Input/Output`

### 3.2 进程级（DSH、Electron、Node、豆包、8777）

- `ProcessId`、`ParentProcessId`、`Name`、`CommandLine`、`CreationDate`
- `WorkingSetSize`、`PrivatePageCount`/Private Bytes、`PageFileUsage`
- `HandleCount`、`ThreadCount`
- 启动前后 5 分钟的增量；按 30–60 秒记录

### 3.3 崩溃路径

- 父进程 PID/命令行/环境变量快照（脱敏保存）
- DSH 子进程环境变量：`CHROME_CRASHPAD_PIPE_NAME`、`CRASHPAD_*`
- Crashpad handler 进程 PID/命令行/pipe 名/数据库路径
- `uncaughtException`、`unhandledRejection`、`process.on('exit')` 记录
- WER LocalDumps 或 ProcDump 的 DSH host dump
- `process.memoryUsage()` 与 V8 heap 统计（若可无侵入采集）

## 4. 采集边界

- 需要**另行批准**；本阶段没有重启、没有启动 DSH/8777、没有制造内存压力。
- 优先在隔离环境/受控启动中做；生产环境只在用户明确批准且可回滚时做。
- 不修改生产 `settings.json`、`index.js`、launcher、Crashpad 配置来“顺便采集”。
- 不读取记忆正文、会话正文、Cookie、Token、私钥；环境变量和命令行按敏感信息脱敏。

## 5. 结论

**当前资源数据不足以定位具体资源来源。** 现有证据只能支持“系统级内存压力存在”，不能支持“DSH 因 OOM 退出”或“8777/五文件导致 OOM”。下一步必须补逐进程与系统提交内存历史，而不是继续用崩溃后快照推断。
