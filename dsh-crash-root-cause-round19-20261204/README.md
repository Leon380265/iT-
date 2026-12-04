# 第十九阶段：DSH 崩溃根因专项调查（只读取证）

- 取证日期：2026-12-04
- 崩溃日期：2026-12-02
- 取证主机：`SK-20260803JBVI`（Windows 11 Pro，10.0.26100）
- 取证时间基准：主机本地 `UTC+08:00`；文中同时给出 `UTC`。用户所在时区为 `UTC+07:00`，比主机时间晚 1 小时。
- 本阶段目标：查明 2026-12-02 DSH 宿主崩溃的真实原因，定位到具体进程、模块、代码路径或资源耗尽机制。
- 本阶段边界：只调查、不修复、不改生产、不启动/停止 DSH 或 8777、不重启、不制造内存压力、不安装依赖、不修改 Crashpad 配置。
- 生产文件状态：保持原样（见 `PRODUCTION_UNCHANGED.txt`）。
- 生产服务状态：本阶段未启停任何服务（见 `CURRENT_SERVICE_STATE.txt`）。

## 结论先行（A–L）

| 编号 | 问题 | 结论 | 等级/说明 |
|---|---|---|---|
| A | 是否找到 DSH 崩溃根因 | **否** | 只重建了终止链；原始异常类型、异常码、故障模块未知 |
| B | 是否找到直接异常证据 | **部分** | 有 host 退出码 `0xFFFF7003`、Crashpad `not connected` 的直接记录；没有原始异常栈、WER、Application Error、BugCheck |
| C | 是否查明虚拟内存不足的具体资源来源 | **否** | 有系统级“虚拟内存不足”事件、launcher 内存不足、WMI `E_OUTOFMEMORY`；没有 15:47 的逐进程 Working Set/Private Bytes/Commit/句柄数据，页面文件峰值并未接近上限 |
| D | 是否查明 Crashpad 失败原因 | **部分** | 直接原因是 handler 注册未连接；`0xEA` 为命名管道 `ERROR_MORE_DATA`，指向协议/管道不匹配；具体 handler 身份和 DSH 历史环境变量仍为 UNKNOWN |
| E | 五个生产文件是否存在可信的崩溃关联 | **否** | 有时间相邻和静态风险，但没有 15:49 前风险路径的实际调用证据；改动本身多为收紧权限/减少写入；同类 host 崩溃在改动前已出现 |
| F | 8777 是否有参与崩溃的证据 | **否（直接证据）** | 33672 很可能就是 8777 helper；崩溃窗口内 `local-ai.log` 无任务；无逐进程资源数据；最多是低置信度叠加项 |
| G | 当前最可信根因排序 | **1. DSH 宿主进程发生未捕获的 Node/native 异常；2. 系统提交内存压力/原生分配失败作为触发条件；3. V8 JS heap OOM；4. 8777/其他进程资源叠加；5. 五文件直接因果** | 前两项不能互相替代；当前无法判定哪一项是实际触发 |
| H | 是否具备编写最小修复补丁条件 | **否（针对根因）** | 现有证据只能支持诊断/加固，不足以支持因果修复；任何补丁都会是猜测 |
| I | 下一步最重要工作 | **在受控下一次启动中抓原始异常与资源曲线** | 需要批准：父/子进程环境、Crashpad handler/pipe、WER LocalDumps/ProcDump、逐进程 Working Set/Private Bytes/Commit/句柄、`uncaughtException`/`unhandledRejection` |
| J | 生产文件是否保持原样 | **是** | 关键文件哈希与 Stage17/18 基线一致；未写生产文件 |
| K | 是否启停过任何生产服务 | **否** | 未启动/停止 DSH、8777、NapCat、panel、ComfyUI、模型或语音；未重启 Windows |
| L | GitHub Raw 回读和 SHA256 是否全部通过 | **PASS 46/46** | 见 `RAW_READBACK.csv`：46 个已上传文件逐一下载，HTTP 200 + SHA256 全部一致 |

## 最重要的证据链

1. **15:47:45.742（主机 UTC+08）**：System `Application Popup` 事件 **26**，`csrss.exe` PID 820，RecordId 14527，消息为“Windows - 虚拟内存不足”。
2. **15:48:54.879**：launcher 日志“主进程查询失败，状态不重置: 内存不足”。
3. **15:49:17.942**：`C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\debug.log` 最后一条 Crashpad 记录 `crashpad_client_win.cc:867] not connected`。
4. **15:49:18.027**：`D:\iT\dsh-cache\roaming\@deepseek-ai\dsh-desktop\logs\crash-2026-12-02T07-49-18-027Z-host.log` 生成；父壳记录 desktop host 退出码 **4294930435 = 0xFFFF7003**；shell PID 43432。
5. **15:53:19.075、15:56:11.866**：WMI `5858`，ClientProcessId **46448**（launcher 的 PowerShell），查询 `SELECT * FROM Win32_Process WHERE Name='DeepSeek Harness.exe'` 返回 **0x8007000E E_OUTOFMEMORY**。
6. **16:05:02 / 17:05:02**：7 个 DSH 进程中只剩 6 个；**48212 消失**；33672（疑似 8777）仍在；launcher 46448 仍在。
7. **18:05:02**：DSH 进程 0，launcher 46448 也消失；没有新日志解释 launcher 如何结束。
8. **12-02 15:40–16:00**：没有 Application Error 1000、WER 1001、BugCheck、Kernel-Power 41、Resource-Exhaustion-Detector 记录。

## 必须区分的四个层次

| 层次 | 现有结论 |
|---|---|
| DSH 原始异常 | **UNKNOWN**：没有 dump、没有异常栈、没有 faulting module |
| Crashpad 无法连接 handler | **已证实**：`not connected`；此前 297 条 `0xEA` |
| Crashpad 终止码 `0xFFFF7003` | **已证实**：`kTerminationCodeNotConnectedToHandler`；是次生码，不是原始异常码 |
| 最终进程退出 | **已证实**：host 退出码 0xFFFF7003、时间 15:49:18.027；但“为什么触发 DumpAndCrash”未知 |

## 文件结构

- `CRASH_TIMELINE.md` / `.csv`：按时间排列的直接证据、推断和未知。
- `RESOURCE_EXHAUSTION_ANALYSIS.md` / `RESOURCE_EVIDENCE.csv` / `RESOURCE_DATA_GAPS.md`：虚拟内存、提交内存、页面文件、逐进程数据缺口。
- `CRASHPAD_FAILURE_ANALYSIS.md` / `CRASHPAD_ARTIFACT_INVENTORY.csv` / `DUMP_AVAILABILITY_REPORT.md`：handler、pipe、环境变量、dump 与 WER。
- `PRODUCTION_SOURCE_DIFF_REVIEW.md` / `SOURCE_CHANGE_MATRIX.csv` / `RESOURCE_RISK_CALL_PATHS.md`：五个生产文件。
- `CHILD_PROCESS_LIFECYCLE.md` / `CHILD_PROCESS_EVIDENCE.csv`：DSH、launcher、8777 生命周期。
- `ROOT_CAUSE_HYPOTHESIS_MATRIX.csv` / `ROOT_CAUSE_VERDICT.md` / `REPAIR_READINESS.md`：根因分档与修复门槛。
- `EVIDENCE_INDEX.md`、`FILE_MANIFEST.csv`、`SHA256SUMS.txt`、`RAW_READBACK.csv`、`PRODUCTION_UNCHANGED.txt`：证据与交付完整性。
- `evidence/`：原始证据摘录、哈希、进程表、diff 副本；未包含记忆正文、会话正文、Cookie、Token、私钥或真实聊天内容。

## 结论使用规则

可以说：

- “0xFFFF7003 是 Crashpad 的次生终止码；它能解释为什么没有 dump，不能解释原始异常。”
- “15:47–15:56 确实存在系统级虚拟内存/内存分配压力。”
- “五个生产文件在崩溃前约 2 小时被修改，存在静态风险，但当前没有因果闭环。”
- “8777 很可能存在，且在窗口内倾向 idle；它不是已证实主因。”

不能说：

- “五文件导致崩溃。”
- “8777 导致 OOM。”
- “页面文件耗尽。”
- “DSH 的 Crashpad handler 是它自己的。”
- “没有找到证据 = 证明没有发生。”
- “事后 18:35 的空闲内存 = 15:47 的现场内存。”

## 只读合规声明

本阶段未修改 `D:\iT` 生产源码、配置、settings、ACL、launcher；未启停 DSH/8777/NapCat/panel/ComfyUI/模型/语音；未重启 Windows；未制造内存压力；未运行部署/回滚/v3 装配器；未安装/升级/降级依赖或运行时；未修改 Crashpad 配置；未创建 VM 或启用 Hyper-V；未读取记忆正文、会话正文、Cookie、Token、私钥。
