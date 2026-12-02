# 证据索引 / Evidence Index

每条证据只回答它能回答的问题；文件后面标注“能证明 / 不能证明”，避免把摘录当全文、把时间相邻当因果。

## 1. Crashpad / 宿主终止

| 文件 | 类型 | 能证明 | 不能证明 |
|---|---|---|---|
| `source/crashpad/debug.log` | 原始日志全文 298 行 | `0xEA` 长期存在；15:47:33 仍有 `0xEA`；15:49:17.942 `not connected` | 原始异常类型；DSH 是否注册到 Doubao；12-02 父进程环境 |
| `source/crashpad/host-log-redacted-excerpt.txt` | 脱敏摘录 20 行 | 父壳记录 `exit 4294930435`；`ChildProcess close` 栈；organ 警告 | 宿主内部异常栈；L13–L22 私人文本已排除 |
| `evidence/phase3/01-host-crash-technical-excerpt.txt` | 技术摘录 34 行 | 同上，含时间/版本/PID 43432/主程序哈希 | 原始异常；进程内存 |
| `source/crashpad/app-asar-lib-main.js` | `app.asar/lib/main.js` 全文 870,293 B | 宿主启动/spawn 结构；`ELECTRON_RUN_AS_NODE` 环境 | Electron 原生 Crashpad 源码本身 |
| `source/crashpad/dsh-desktop-host-index.js` | 宿主入口全文 20,252 B | `main` 捕获异常后 `process.exitCode=1`，不是 `process.crash()` | 12-02 实际异常路径 |
| `source/crashpad/dsh-desktop-host-cli.js` | CLI 全文 3,436 B | 宿主 CLI 参数/入口 | 崩溃原因 |
| `source/crashpad/crashpad-env-evidence.json` | 当前环境 JSON | 当前 shell 的 pipe 指向 Doubao PID 48152/handler 49056 | 12-02 DSH 父进程也带该变量 |
| `source/crashpad/binary-info.txt` | 主程序元数据 | 版本 0.2.2-rc.5、大小、SHA256 | 安装树文件完整性（需另行扫描） |
| `reports/03-crashpad-init-packaging-report.md` | 既有分析报告 | `0xFFFF7003` 机制、NodeMain 无条件初始化、安装树无 handler、0xEA 协议链 | 原始异常；跨应用管道在 12-02 的实际存在 |

## 2. crash window / 系统事件 / WER

| 文件 | 类型 | 能证明 | 不能证明 |
|---|---|---|---|
| `evidence/windows-events/System.json` | 只读 `Get-WinEvent` 导出，3 条 | 15:47:45.7429477 Event 26 虚拟内存不足；15:49:04 7009/7000 | 哪个进程耗尽提交；是否 OOM |
| `evidence/windows-events/System-15.40-16.00.xml` | 原始 XML | 上述 3 条的原始字段 | 同上 |
| `evidence/windows-events/Microsoft-Windows-WMI-Activity_Operational.json` | 只读导出，4 条 | 15:53:19、15:56:11 两次 WMI 5858 `0x8007000E`；ClientProcessId 46448 | launcher 为什么卡住；是否 Job 触发终止 |
| `evidence/windows-events/WMI-Activity-15.40-16.00.xml` | 原始 XML | 上述 WMI 记录 | 同上 |
| `evidence/windows-events/counts.json` | 窗口计数 | Application=0、Resource-Exhaustion=0、WER-Diag=0 | “没有记录”不等于“没有异常”；Crashpad 次生码不产生 WER |
| `evidence/phase3/02-system-events.txt` | 既有文本摘录 | 同 System/WMI；含 absence checks | 原始 XML 字段以本包 XML 为准 |
| `evidence/phase3/05-wer-dump-inventory.txt` | WER/dump 清单 | 12-02 无 DSH dump；现有 CrashDumps 无 DSH | 原始异常是否发生；WER 是否被禁用 |
| `evidence/phase3/10-crash-timeline.txt` | 时间线 | 15:12–15:56 的事件顺序、PID 43432/7 个 DSH PID | 每进程内存；原始异常 |

## 3. 资源压力

| 文件 | 类型 | 能证明 | 不能证明 |
|---|---|---|---|
| `evidence/phase3/03-resource-baseline.txt` | 18:35 崩溃后基线 | 物理内存约 15.9 GiB、空闲 8.9 GiB；Commit 14.3/33.2 GB；页面文件 Peak 2,490 MB | 15:47 瞬时状态；谁触发了弹窗 |
| `observation/system-samples.csv` | 11:45 观测冒烟采样 | 一次系统级采样结构 | 15:47 逐进程曲线 |
| `observation/snapshot-20261202T114547Z.json` | 11:45 进程快照 | PID/名称/创建时间；7 个 DSH 进程 | Working Set/Private Bytes/Commit/句柄/命令行 |
| `observation/snapshot-20261202T114547Z.txt` | 同上可读版 | 同上 | 同上 |
| `evidence/8777/06-observation-process-timeline.csv` | 5 个探针的 DSH/launcher 时间线 | 15:32 7 个、16:05/17:05 6 个、18:05 0 个 | 每进程资源；33672 是否 8777 |
| `evidence/8777/07-bridge-gateway-starts.csv` | 8 次网关启动记录 | 15:13:10.536 启动；无 EADDRINUSE | 进程身份；资源 |
| `evidence/8777/08-launcher-8777-cleanups.csv` | 65 条 8777 清理记录 | 8777 经常在 launcher 清场时仍存活 | 是否脱离 Job；12-02 的具体清理 |
| `evidence/8777/09-local-ai-log-window.csv` | local-ai 日志窗口 | 15:13–15:48 无本地任务条目；最后写入 13:50 | 8777 进程是否 idle/存活 |
| `reports/07-8777-lifecycle-and-resource-review.md` | 既有分析报告 | 8777 生命周期、必要性、资源边界 | 12-02 崩溃主因 |

## 4. 五个 bridge 文件

| 文件 | 类型 | 能证明 | 不能证明 |
|---|---|---|---|
| `source/bridge-current/*` | 生产当前全文 | 当前字节/哈希/行号 | 12-02 之前的精确状态（除有备份者） |
| `source/bridge-support/operation-policy.js` | 生产全文 | `agentWriteVerdict` 在 L3 import、L103 调用 | `agentWriteVerdict` 是否覆盖所有工具入口（需 trace） |
| `source/bridge-support/execution-runtime.js` | 生产全文 | L37 调用 `policy.check(...)`；`begin()` 是执行入口之一 | 所有子 Agent 工具是否都走该入口 |
| `reports/01a-erratum-agent-write-verdict.md` | 勘误 | 旧报告“0 调用点/死代码”错误 | 白名单与崩溃因果（仍无证据） |
| `source/bridge-backups/*` | 直接前备份 | `index/agent/soul/importance` 的精确前基线 | `expression` 无直接前备份 |
| `diffs/index.js.diff` | 直接前 → 当前 | 全部 `index.js` 改动（8 hunks，10 行上下文） | 运行期是否触发 |
| `diffs/agent-isolation.js.diff` | 直接前 → 当前 | 白名单删除 | 白名单是否被调用（另有 A11） |
| `diffs/soul.js.diff` | 直接前 → 当前 | quote 8 字 + role 过滤 | 历史事件 role 是否齐全 |
| `diffs/importance-index.js.diff` | 直接前 → 当前 | ENOENT 修复 | 710KB 全量写盘是否为崩溃原因 |
| `diffs/expression-learning.js.vs-20261122.diff` | 历史参照 | `readOnly` 包装差异 | **不是 12-02 直接前基线** |
| `evidence/phase4/baseline-inventory.csv` | 基线清单 | 文件大小/哈希/时间 | 运行期行为 |
| `evidence/phase4/switches-20261202.json` | 开关证据 | 六个 effective=false | 未来是否会被打开 |

## 5. organ / watcher / 部署漂移

| 文件 | 类型 | 能证明 | 不能证明 |
|---|---|---|---|
| `source/organs/life-organ.js` | 生产全文 13,404 B | organ 包装、health、getPromptContext 调用 | 12-02 实际异常路径 |
| `source/organs/organ-loader.js` | 生产全文 30,728 B | manifest/ABI 校验现状 | 运行时是否拒装 |
| `source/organs/organ-host.js` | 生产全文 58,863 B | prompt 聚合/状态同步现状 | 崩溃因果 |
| `source/organs/energy-stipend.ts` | 生产全文 4,623 B | 该器官无 `getPromptContext` | 其他器官 |
| `source/organs/messenger.ts` | 生产全文 7,520 B | 该器官无 `getPromptContext` | 其他器官 |
| `source/organs/index-settings-watcher-excerpt.js` | watcher 摘录 6,844 B | `filename=null` 通过过滤；500ms 去抖；save 的 tmp/rename | 完整宿主上下文（见 `bridge-current/index.js`） |
| `reports/05-organ-watcher-patch-design.md` | 设计说明 | 两个旧器官空实现、ABI 校验、health 降级、watcher fail-closed 方案 | 补丁未实施 |
| `reports/04-deployment-drift-three-organs.md` | 部署漂移报告 | 源码 15 vs 安装树 18；三个独有器官未被 git 跟踪 | 三个正文内容（隐私边界） |
| `source/organs/install-only-metadata.csv` | 元数据 | 三个独有器官名称/大小/时间/哈希/版本/kind/capabilities | 正文；运行行为 |

## 6. 8777

| 文件 | 类型 | 能证明 | 不能证明 |
|---|---|---|---|
| `source/bridge-8777/local-model-server.mjs` | 生产全文 83,837 B | HTTP 服务入口/close/listen/无子进程 | 12-02 资源占用 |
| `source/bridge-8777/local-tool-broker.js` | 生产全文 6,481 B | 反向轮询工具边界；不直接回调 DSH | 12-02 任务量 |
| `source/bridge-8777/index-8777-context.txt` | 行号上下文 | spawn 参数、unref、无 cleanup | 运行期 PID/资源 |
| `reports/07-8777-lifecycle-and-resource-review.md` | 既有分析报告 | 启动链、必要性、资源边界、低置信度结论 | 崩溃主因 |
| `evidence/8777/01-index-spawn-context.txt` | 摘录 | 同一 spawn 逻辑 | 完整 index.js（本包有全文） |
| `evidence/8777/02-local-model-server-boundary.txt` | 摘录 | 服务入口/close | 资源 |
| `evidence/8777/03-tool-broker-reverse-only.txt` | 摘录 | 反向工具边界 | 任务量 |
| `evidence/8777/04-launcher-8777-lifecycle.txt` | 摘录 | launcher Job/清理列表不含 8777 | 12-02 是否触发 |
| `evidence/8777/05-routing-and-necessity.txt` | 摘录 | localChat=false 时基础聊天不依赖 8777 | 未来配置 |
| `evidence/8777/10-current-state.txt` | 当前只读状态 | 20:59 时 DSH/launcher/8777 均 0 | 15:47 状态 |
| `evidence/8777/11-source-hashes.csv` | 源码哈希 | 关键文件哈希 | 未逐行核对的旧表需以本包重算为准 |
| `evidence/8777/12-recursive-import-scan.txt` | 递归扫描 | 45 个依赖无 child_process/spawn | 运行期行为 |

## 7. 证据优先级

1. **原始全文/原始日志/原始 JSON/XML** > 既有报告摘要。
2. 同一事实出现冲突时，以本包 `source/` 的 SHA256 与 `evidence/windows-events/` 原始导出为准。
3. 既有报告中的“短哈希”“摘录”只能作为线索；本包 `MANIFEST.csv` 的完整 SHA256 才是交付指纹。
4. 任何“未知”项不得用推测补齐；需要下一次受控观测才能闭环。
