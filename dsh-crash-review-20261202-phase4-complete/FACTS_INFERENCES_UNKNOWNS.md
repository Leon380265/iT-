# 事实 / 推测 / 未知（严格分层）

本文件是 `MASTER_REVIEW.md` 的配套边界表。任何结论只能落在对应层级；不得把“同期变更”写成“崩溃原因”，也不得把“当前环境变量”写成“12-02 当天现场”。

## A. 已知事实（有原始文件/哈希/日志/源码支撑）

| # | 事实 | 证据 |
|---|---|---|
| A1 | 2026-12-02 15:49:17.942，Crashpad `debug.log` 最后一行是 `crashpad_client_win.cc:867] not connected` | `source/crashpad/debug.log` 第 298 行；报告 `03-crashpad-init-packaging-report.md` |
| A2 | 15:49:18.027 生成 host crash log，父壳记录 desktop host 退出码 `4294930435` = `0xFFFF7003` | `evidence/phase3/01-host-crash-technical-excerpt.txt` L12；`source/crashpad/host-log-redacted-excerpt.txt` |
| A3 | `0xFFFF7003` 是 Crashpad 的 `kTerminationCodeNotConnectedToHandler`，不是原始异常码 | Crashpad `termination_codes.h` / `DumpAndCrash` 源码片段；报告第 1 节 |
| A4 | `debug.log` 共 298 行：297 条 `TransactNamedPipe ... 0xEA`，1 条 `not connected`；首条 `0xEA` 为 2026-11-22 14:45:19.992 | `source/crashpad/debug.log`；报告第 6 节 |
| A5 | 12-02 启动阶段与 15:47:33 仍有 `0xEA`；15:49:17.942 才出现 `not connected` | `source/crashpad/debug.log` 末尾；`evidence/phase3/10-crash-timeline.txt` |
| A6 | DSH 安装树版本 `@deepseek-ai/dsh-desktop 0.2.2-rc.5`，Electron `44.7.0`，Node `24.21.0`；`DeepSeek Harness.exe` 246,341,104 B，SHA256 `96062A66A78BAA8A4E8DDBF16F21057F9719043C37C8DE8C05D04FA062D3029A` | `source/crashpad/binary-info.txt`；报告第 2–3 节 |
| A7 | 安装树全目录没有独立 `crashpad_handler.exe`；`app.asar` 全量扫描 `crashReporter` / `CHROME_CRASHPAD_PIPE_NAME` / `crashpad_handler` / `crashpad_client_win` 均 0 命中 | 报告第 3 节；`source/crashpad/app-asar-lib-main.js` |
| A8 | 当前取证 shell 的 `CHROME_CRASHPAD_PIPE_NAME` 指向 Doubao 的 handler：owner PID 48152、handler PID 49056、database `C:\Users\Administrator\AppData\Local\Doubao\User Data\Crashpad`、product `Doubao` | `source/crashpad/crashpad-env-evidence.json` |
| A9 | 宿主 Node mode 下 Electron 44.7.0 `NodeMain` 在 Windows 无条件 `InitializeCrashpad(false, "node")`；Browser 主进程才等 `crashReporter.start()` | 报告第 2.2 节；Electron 源码片段 |
| A10 | 五个 bridge 文件在 2026-12-02 13:33:53–13:36:54 被修改；当前大小与 SHA256 见 `source/README.md` | 生产文件 stat + SHA256；`reports/01-bridge-five-files-review.md` |
| A11 | `agentWriteVerdict()` 实际由 `operation-policy.js` L3 import、L103 调用；`execution-runtime.js` L37 调用 `policy.check(...)`；`index.js` L11076 创建 `executionRuntime` 时传入 `policy:operationPolicy`。白名单删除对走该策略的非主会话工具调用生效，**不是死代码** | `source/bridge-support/operation-policy.js`、`execution-runtime.js`；`reports/01a-erratum-agent-write-verdict.md` |
| A12 | `recallReadOnly` 当前公式为 `settings.agentIsolation?.enabled===true && (子 Agent || !privateOwner)`；`agentIsolation` 默认 false | `bridge-current/index.js`；`evidence/phase4/switches-20261202.json` |
| A13 | `expression-learning.js` 没有 12-02 直接前备份；只有 11-22 历史副本；当前与历史副本的差异是 `hintDetailed` 的 `readOnly` 包装 | `source/bridge-current/expression-learning.js`；`diffs/expression-learning.js.vs-20261122.diff` |
| A14 | `recordUsage` / `recordOutcome` 没有 `readOnly` 参数；`rememberContextUsage` 仍可调用 `recordUsage` 并 `save()` | `reports/01-bridge-five-files-review.md` 第 2.3 节 |
| A15 | `importance-index.json` 当前 710,873 B、2,959 条 entry；`save()` 会全量 `load/sanitize`、写 `.tmp`、复制 `.bak`、rename；`memory-hub` 用 500 ms 去抖调度保存 | `reports/01-bridge-five-files-review.md` 第 2.1 节 |
| A16 | `soul.js` 证据 quote 最短 8 字；只接受 `role==='assistant'` 或 `role==='owner'`；缺失 role 丢弃 | `bridge-current/soul.js`；报告第 2.4 节 |
| A17 | 8777 由 `index.js` L1280–L1288 的 `ctx.effect` 探测并 spawn；`spawn(process.execPath,[local-model-server.mjs],{detached:true,stdio:'ignore',cwd:here})`；随后 `child.unref()`，没有 PID 保存、exit/error/close 监听、kill/close 清理 | `bridge-current/index.js` L1279–L1288；`source/bridge-8777/index-8777-context.txt` |
| A18 | `local-model-server.mjs` 是独立 HTTP 服务，监听 127.0.0.1:8777；有 `close()` 但父插件从不调用；自身不创建子进程，不直接回调主 DSH | `source/bridge-8777/local-model-server.mjs`；`reports/07-8777-lifecycle-and-resource-review.md` |
| A19 | 当前 `localChat.enabled=false`、`voice.enabled=false`、`voice.engine=none`；基础聊天走 API，不依赖 8777 | `reports/07-8777-lifecycle-and-resource-review.md` 第 4.1–4.2 节 |
| A20 | `energy-stipend` 与 `messenger` 均无 `getPromptContext`；host log 每条崩溃日志都有两条 `def.getPromptContext is not a function` 警告；状态文件仍为 `loaded`、`lastError=null`、`calls=22` | `reports/05-organ-watcher-patch-design.md`；`evidence/phase3/01-host-crash-technical-excerpt.txt` L16–17 |
| A21 | settings watcher 过滤条件为 `if (filename && filename !== 'settings.json') return;`；`filename=null/undefined` 会通过并 arm reload；12-02 15:47:46.376 出现一次 settings mtime 未变的空重载 | `organs/index-settings-watcher-excerpt.js`；`reports/05-organ-watcher-patch-design.md` 第 4 节 |
| A22 | 15:47:45.7429477 System `Application Popup` 26：“Windows - 虚拟内存不足”；15:48:54.879 launcher 报“内存不足”；15:53:19、15:56:11 WMI 5858 `0x8007000E`（E_OUTOFMEMORY） | `evidence/windows-events/System.json`；`evidence/windows-events/Microsoft-Windows-WMI-Activity_Operational.json`；`evidence/phase3/02-system-events.txt` |
| A23 | 15:40–16:00 窗口没有 Application Error 1000、WER 1001、BugCheck 1001、Kernel-Power 41、Resource-Exhaustion-Detector 记录；Application 日志 0 条 | `evidence/windows-events/counts.json`；`evidence/phase3/02-system-events.txt` |
| A24 | 2026-12-02 当日 WER ReportArchive/ReportQueue、Minidump、LiveKernelReports、CrashDumps 均无 DSH dump；现有 CrashDumps 没有 DSH 文件 | `evidence/phase3/05-wer-dump-inventory.txt` |
| A25 | 三个安装树独有器官 `bubble-format.ts`、`inner-voice.ts`、`work-announce.ts` 存在，均未被源码仓库 `git ls-files` 跟踪；大小/哈希/版本见 `organs/install-only-metadata.csv` | `reports/04-deployment-drift-three-organs.md`；`organs/install-only-metadata.csv` |
| A26 | 六个新功能开关当前有效值全部 false：`agentIsolation`、`handoffMemo`、`soulDistill`、`importanceIndex`、`importanceFilter`、`unhandledGuard`；settings SHA256 `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B` | `evidence/phase4/switches-20261202.json` |

## B. 合理推测（有机制/时间相邻/结构支撑，但没有闭环证据）

| # | 推测 | 支持 | 反证/缺口 | 置信度 |
|---|---|---|---|---|
| B1 | DSH 父进程可能继承了 Doubao 的 `CHROME_CRASHPAD_PIPE_NAME`，NodeMain 注册到 Doubao handler，协议不匹配产生 `0xEA`，最终 `not connected` | DSH spawn 保留 `...environment`；当前 shell 有该变量；0xEA 机制闭合 | 未取到 12-02 DSH 父进程环境；不能证明当天变量存在 | 中高 |
| B2 | DSH 没有自己的 Crashpad handler，注册只能走外部 pipe | 安装树无 handler；app.asar 无 crashReporter/handler 逻辑；当前无 DSH handler 进程 | 未观察到 12-02 启动瞬间的进程表；Electron 可能用主 exe 自带 handler，但未证实 | 中 |
| B3 | 15:47 的虚拟内存不足与 DSH 终止在时间上相关，可能是资源压力叠加项 | 15:47:45 弹窗、15:48:54 launcher 内存不足、15:53/15:56 WMI OOM | 18:35 基线空闲 8.9 GB；无 15:47 逐进程数据；无 dump/事件 | 中 |
| B4 | 五个 bridge 文件是“同期变更 + 静态风险”，可能对长期稳定性有贡献，但不是 15:49 终止的直接原因 | 时间相邻；importance 全量写盘、agentWorkspaces 无 sweep、expression 残余写点；白名单删除已接线 | 无直接日志/调用链；白名单覆盖范围未做运行期 trace；崩溃码是 Crashpad 次生码 | 低（作为原因） |
| B5 | 8777 是一个额外 Node/Electron 进程，会增加基线提交内存；在内存紧张时是叠加压力 | 独立进程；fire-and-forget；无清理 | 没有 8777 逐进程 Working Set/Commit/句柄数据；窗口内无本地任务日志；PID 33672 只是疑似 | 低（作为次要叠加项） |
| B6 | `energy-stipend`/`messenger` 的 organ 警告是长期伴随项，不是 12-02 的特异因素 | 六份历史 host log 每份都有 2 条相同警告，退出码各不相同 | 警告本身未进入 health 状态；但没有证据显示它触发宿主终止 | 低 |
| B7 | watcher 的 `filename=null` 空重载会造成一次配置对象替换和磁盘重读，可能带来瞬时抖动 | 过滤逻辑；12-02 15:47:46.376 空重载 | 没有 watcher 事件日志；没有证据显示空重载导致崩溃 | 低 |
| B8 | 三个安装树独有器官是“线上新增、未回写源码”的部署漂移；重装可能丢失 | 源码仓库 15 个文件、安装树 18 个；三个未被 git 跟踪；状态 loaded/calls=22 | 未读取三个正文（隐私边界）；不影响崩溃因果判断 | 高（部署一致性） |

## C. 未知（现有材料无法回答）

| # | 未知 | 为什么无法回答 | 需要什么才能闭环 |
|---|---|---|---|
| C1 | 触发 `DumpAndCrash` 的原始异常类型、异常码、faulting module | Crashpad 未注册成功，没有 minidump；host log 只有父壳 `ChildProcess close` 栈 | 下一次受控启动抓 `uncaughtException`/`unhandledRejection`、WER LocalDumps 或 ProcDump |
| C2 | 12-02 DSH 父进程是否真的带 Doubao 的 `CHROME_CRASHPAD_PIPE_NAME` | 当前 shell 变量不等于 15:12 启动瞬间的父环境 | 启动前抓父进程 PID/命令行/完整环境；spawn 后抓子进程环境 |
| C3 | 15:47:45 是哪个进程/哪类提交触发“虚拟内存不足” | 事件 26 只记录弹窗宿主 `csrss.exe` PID 820，不记录肇事进程；无逐进程 commit 数据 | 15:47 前后的逐进程 Working Set/Private Bytes/Commit/句柄采样 |
| C4 | DSH 7 个进程各自的 Working Set/Private Bytes/Commit/线程/句柄；8777 是否 PID 33672 | 15:32 快照只有 PID/名称/创建时间，没有命令行与内存列 | 30–60 秒一次的历史快照；命令行/父 PID |
| C5 | 15:47–15:48 8777 是否仍在处理本地任务、是否已退出 | 窗口内 `local-ai.log` 无任务条目；没有 8777 专属日志/PID 记录 | `/health`、`/v1/local/status`、逐进程采样 |
| C6 | 五个 bridge 文件是否在 15:49 前被实际调用到风险路径 | 没有调用链日志/性能采样；白名单已接线但覆盖范围未做运行期 trace | 运行期 trace、保存耗时、堆/提交内存曲线 |
| C7 | `expression-learning.js` 12-02 修改前的精确字节 | 没有直接前备份；只有 11-22 历史副本 | 若存在其它副本需先做哈希/来源核验；否则只能标注“非直接前基线” |
| C8 | 三个安装树独有器官的正文内容 | 含用户-specific 人格/格式提示词，按隐私边界不读取、不复制 | 龙娘本地审查；不在公开包中处理 |
| C9 | launcher 46448 在 17:05–18:05 之间如何结束 | launcher 日志无该时段记录；无进程退出事件 | 下次观测抓 launcher 退出码/事件 |
| C10 | 0xEA 在 12-02 15:12 启动时是否已导致 handler 注册失败 | debug.log 有 0xEA，但没有“注册成功/失败”的显式记录；`not connected` 只在 15:49 出现 | 启动后抓 handler 进程、pipe 名、注册返回值 |

## D. 结论使用规则

1. **可以说**：“0xFFFF7003 是 Crashpad 的次生终止码；现有日志能解释为什么没有 dump，但不能解释原始异常。”
2. **可以说**：“五个 bridge 文件在崩溃前约 2 小时被修改，存在静态风险，但没有因果证据。”
3. **可以说**：“15:47:45 有虚拟内存不足弹窗，15:53/15:56 WMI 返回 E_OUTOFMEMORY；这只证明资源压力存在，不证明它是 DSH 终止的原因。”
4. **不能说**：“五文件导致崩溃”“8777 导致 OOM”“organ 警告导致退出”“Crashpad 是 DSH 自己的 handler”。
5. **不能把** 当前 Doubao 的 `CHROME_CRASHPAD_PIPE_NAME` 写成 12-02 DSH 现场的已证实事实；它只是 B1 的支持证据。
