# 证据索引

本索引把本阶段每个结论映射到具体文件、时间、PID、记录号和可信度。所有路径均为只读取证路径；`evidence/` 中的文本是脱敏摘要或原始技术摘录，不含记忆正文/会话正文/Cookie/Token/私钥。

## 1. 时间线证据

| 证据 ID | 文件/来源 | 关键内容 | 支持结论 | 限制 |
|---|---|---|---|---|
| TL-01 | `evidence/EVENT_LOG_CRASH_WINDOW.txt` | System 26，RecordId 14527，15:47:45.742，csrss PID 820 | 系统级虚拟内存不足弹窗 | 不给出肇事进程 |
| TL-02 | 同上 | launcher 日志 15:48:54.879“内存不足” | launcher 侧分配失败 | 不是 DSH 内部 OOM 直接证据 |
| TL-03 | `evidence/EVENT_LOG_CRASH_WINDOW.txt`；`EVENT_DETAIL_XML_AND_COUNTS.txt` | WMI 5858，RecordId 19397/19398，ClientProcessId 46448，`0x8007000E` | 15:53/15:56 系统压力持续 | 查询者是 launcher，不是 DSH |
| TL-04 | `evidence/HOST_CRASH_LOG_INDEX.txt` | 6 份 host crash log；12-02 退出 4294930435 `0xFFFF7003`；shell PID 43432 | 终止链、历史对照 | 无原始异常栈 |
| TL-05 | `evidence/WER_DUMP_ARTIFACT_INVENTORY.txt` | WER/Minidump/CrashDumps 无 12-02 DSH 匹配 | 无可用 dump | 缺失≠没发生 |
| TL-06 | `evidence/DSH_PROCESS_PROBE_TIMELINE.txt`；`DSH_PROCESS_TABLE_*.csv` | 15:32 7 个 DSH；16:05/17:05 6 个；18:05 0 | 48212 消失、进程生命周期 | 无资源/命令行 |

## 2. Crashpad 证据

| 证据 ID | 文件/来源 | 关键内容 | 支持结论 | 限制 |
|---|---|---|---|---|
| CP-01 | `evidence/CRASHPAD_DEBUG_LOG_20261202_SNAPSHOT.log` | 43,761 B；298 行；297 条 `0xEA`；1 条 `not connected`；SHA256 `E933…5083` | 注册失败历史、最后状态 | 不是原始异常栈 |
| CP-02 | `evidence/CRASHPAD_DEBUG_LOG_ANALYSIS.txt` | 12-02 `0xEA` 时点、计数、哈希 | 失败不是最后才出现 | 无 handler 身份 |
| CP-03 | `debug.log` 当前版本 | 47,730 B；325 行；324 条 `0xEA`；1 条 `not connected`；SHA256 `46FF…3D96` | 12/03 追加后的当前状态 | 不能当 12-02 现场 |
| CP-04 | `evidence/CURRENT_CRASHPAD_ENV_SNAPSHOT.txt` | 当前 `CHROME_CRASHPAD_PIPE_NAME` owner 48152 / handler 49056 / Doubao | 当前环境是豆包 pipe | 不是 12-02 DSH 历史环境 |
| CP-05 | `evidence/CRASHPAD_ARTIFACT_INVENTORY.csv` | 安装树无 DSH 专属 handler；无 DSH Crashpad DB | DSH 依赖外部 handler | 历史 pipe 身份 UNKNOWN |
| CP-06 | host crash log 12-02 | `TransactNamedPipe ... (0xEA)`；`not connected` | `0xEA` 与 `not connected` 同段 | 无 faulting module |

## 3. 资源证据

| 证据 ID | 文件/来源 | 关键内容 | 支持结论 | 限制 |
|---|---|---|---|---|
| RE-01 | `evidence/POST_CRASH_RESOURCE_SNAPSHOT.txt` | 12-04 物理 15.91 GiB；Commit Limit 30.91 GiB；Pagefile Peak 2,490 MB | 崩溃后系统资源充足 | 不是 15:47 现场 |
| RE-02 | `Win32_PageFileUsage` 只读查询 | `AllocatedBaseSize=15,360 MB`；`PeakUsage=2,490 MB` | 页面文件峰值未接近上限 | 不能证明页面文件耗尽 |
| RE-03 | `evidence/RESOURCE_EVIDENCE.csv` | 26/launcher/WMI/absence 行 | 资源压力存在、数据缺口 | 无逐进程数据 |
| RE-04 | `RESOURCE_DATA_GAPS.md` | 缺失指标清单 | 为什么不能归因 | 需要批准后补采 |

## 4. 五文件证据

| 证据 ID | 文件/来源 | 关键内容 | 支持结论 | 限制 |
|---|---|---|---|---|
| SC-01 | `evidence/PRODUCTION_FIVE_FILE_HASHES.txt` | 五文件大小/SHA256/mtime/备份 | 12-02 13:33–13:36 修改 | 不能证明执行 |
| SC-02 | `evidence/diffs/index.js.diff` | 25/6，8 hunk；takeHandoffMemo/identity/localPersona/soul/context/review | 改动以权限收紧为主 | 没有调用级日志 |
| SC-03 | `evidence/diffs/importance-index.js.diff` | 8/3；ENOENT vs 损坏 | 首次运行修复 | `save()` 仍同步全量 |
| SC-04 | `evidence/diffs/agent-isolation.js.diff` | 3/4；移除 organ recall/detail | 减少写工具 | 功能开关关闭 |
| SC-05 | `evidence/diffs/expression-learning.js.vs-20261122.diff` | 6/4；readOnly 不写 | 减少写 | 无 12-02 直接前备份 |
| SC-06 | `evidence/diffs/soul.js.diff` | 4/1；quote≥8；owner/assistant | 减少证据 | soulDistill 关闭 |
| SC-07 | `settings.json` 只读哈希 | `1B509…515B`；无 soulDistill/handoffMemo/agentIsolation；importanceIndex/Filter null | 功能默认关闭 | 只读开关键，未复制正文 |

## 5. 子进程证据

| 证据 ID | 文件/来源 | 关键内容 | 支持结论 | 限制 |
|---|---|---|---|---|
| CH-01 | `evidence/LAUNCHER_TIMELINE_EXCERPT.txt` | L597–607；15:12:51–15:48:54 | launcher 启动/查询失败 | 之后无日志 |
| CH-02 | `evidence/DSH_PROCESS_TABLE_153254.csv` | 7 个 DSH PID；33672/48212 | 进程清单 | `Cmd` 空 |
| CH-03 | `evidence/DSH_PROCESS_TABLE_160502.csv` / `170502.csv` | 6 个 DSH；48212 缺失 | host 子进程消失 | 无退出码/PID 绑定 |
| CH-04 | `evidence/DSH_PROCESS_TABLE_180502.csv` | 0 DSH；launcher 缺失 | 最终清理 | 无原因 |
| CH-05 | `index.js:1279-1288` | detached spawn；无 PID/exit/kill | 8777 生命周期缺口 | 无多实例证据 |
| CH-06 | `launcher.ps1:120/469/478` | 启动清场含 8777；退出清理不含；Job close | 8777 可能被 Job 带走 | 未验证 breakaway |

## 6. 结论证据链

| 结论 | 主要证据 | 等级 |
|---|---|---|
| 系统级内存压力真实存在 | TL-01/02/03；RE-01/02 | 直接 |
| DSH host 退出 0xFFFF7003 | TL-04；CP-06 | 直接 |
| Crashpad 未连接 handler | CP-01/02/06 | 直接 |
| 没有 DSH dump/WER | TL-05；CP-05 | 直接（文件检索） |
| 原始异常未知 | 无 dump/栈；TL-04 只有退出码 | 未知 |
| 48212 很可能是 host | CH-02/03；host log 只有 shell PID | 推断 |
| 33672 很可能是 8777 | CH-02；网关日志 16 ms | 推断 |
| 五文件有静态风险 | SC-02–06 | 直接（代码）/无执行证据 |
| 8777 有生命周期缺口 | CH-05/06 | 直接（代码）/无资源证据 |

## 7. 证据缺口

- 15:47 逐进程 Working Set/Private Bytes/Commit/Handle/Thread：无。
- DSH 原始异常类型、异常码、faulting module：无。
- 12-02 DSH 的 `CHROME_CRASHPAD_PIPE_NAME`、handler PID/产品：UNKNOWN。
- 33672/48212 的命令行、父 PID：无。
- 18:05 launcher 结束原因：无日志。
- 五文件在 15:47 前的实际调用：无调用级日志。

## 8. 使用规则

- 直接证据可以写“已证实”；推断必须写“推断/很可能”；未知必须写“UNKNOWN”。
- 不得把“没有找到”写成“证明没有发生”。
- 不得把 12-04/18:35 的快照写成 15:47 现场。
- 不得把 `0xFFFF7003` 写成原始异常码。
