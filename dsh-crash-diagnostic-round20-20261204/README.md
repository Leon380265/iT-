# 第二十阶段：DSH 受控诊断采集工具准备与审查

## 结论先行

本阶段**没有启动 DSH、没有启停任何生产服务、没有修改注册表、ACL、launcher 或生产源码**。已完成的是“下一次受控启动前的采集方案与工具准备”，不是“已经抓到根因”。

一句话结论：**资源采集器已就绪并通过离线测试；原始异常捕获、Crashpad handler 身份确认、WER/ProcDump 实际落地仍未验证，下一阶段受控启动的完整条件只具备一部分。**

## 固定基线

- 第十九阶段最终 HEAD：`906703b6b2f3ab9cc076150450059a4dcb15cbd9`
- 第十九阶段内容 commit：`534b4465ef972f34c2c3ae54e895d76c0f9b96db`
- 第十九阶段目录：`D:\iT\dsh-crash-root-cause-round19-20261204`
- 第二十阶段目录：`D:\iT\dsh-crash-diagnostic-round20-20261204`

## A–L 回答

| 编号 | 回答 | 结论 |
|---|---|---|
| A | 当前是否存在可用资源监控工具？ | **是**：当前工具运行时 PowerShell 7.6.4 下 `Get-Counter`、`Get-CimInstance`、`Get-NetTCPConnection` 均可用；系统自带 Windows PowerShell 5.1；已交付 `RESOURCE_MONITOR.ps1` v1.2.0，兼容 5.1/7.x |
| B | 资源监控脚本是否通过离线测试？ | **PASS（有限定）**：静态解析、自身 PID、同名多 PID、路径匹配、端口缺失、默认目标、追加写入、StopFile 均通过；真实 DSH 宿主测试与 Ctrl+C 运行路径 **NOT VERIFIED** |
| C | 是否能够区分同名不同 PID 的进程？ | **是**：`svchost.exe` 测试得到 216 个 PROCESS 行、72 个唯一 PID（3 采样累计）；脚本以 PID 为主键，不按名称合并 |
| D | 是否能记录 Private Bytes 和系统 Commit？ | **是**：`PrivateBytes` 来自 `Get-Process.PrivateMemorySize64`，`CommitSizeBytes` 来自 `Win32_Process.PageFileUsage` × 1024；系统 `Committed Bytes`/`Commit Limit` 来自 `Get-Counter`；失败时写 `UNAVAILABLE`/`ERROR` |
| E | WER LocalDumps 是否适合本机 DSH？ | **有条件，尚未验证**：支持按 `DeepSeek Harness.exe` 配置，`DumpType` 0/1/2；但本机没有 DSH 配置，`WerSvc` 处于 Stopped/Manual，且 Crashpad 可能先接管异常；本阶段未改注册表 |
| F | ProcDump 是否已经存在，是否有可信来源和签名？ | **否**：PATH、常见目录、`D:\iT` 均未发现；未下载、未安装、未 attach。后续只能使用经 Microsoft/Sysinternals 来源与 Authenticode/SHA256 核验的二进制 |
| G | 是否能识别 DSH 实际 Crashpad handler？ | **否/未验证**：DSH 安装树没有独立 `crashpad_handler.exe`，没有 DSH Crashpad 数据库；当前 `CHROME_CRASHPAD_PIPE_NAME` 指向豆包，不是 12-02 DSH 历史环境 |
| H | 下一次启动能否捕获原始异常和 dump？ | **不能声称能**：资源曲线可以采；原始异常/dump 仍取决于 WER LocalDumps 或 ProcDump 的实际配置与 Crashpad 是否接管，均未实测 |
| I | 是否保持一键启动 iT 原有工作流？ | **设计上是的**：诊断监控先启动，再调用原有一键入口；不改变服务顺序、不接管子进程生命周期；本阶段未改 launcher |
| J | 是否修改生产文件、注册表、ACL 或 launcher？ | **NO**：生产文件哈希与第十九阶段基线一致；未修改注册表、ACL、launcher、settings.json、Crashpad |
| K | 是否启停任何生产服务？ | **NO**：未启动/停止 DSH、8777、NapCat、panel、ComfyUI、模型或语音；未重启 Windows |
| L | 是否具备下一阶段受控诊断启动条件？ | **部分具备/未完全具备**：资源采集与事件采集方案已就绪；缺 WER/ProcDump 落地、DumpFolder 权限、Crashpad 身份采集、受控启动授权 |

## 本阶段关键发现

### 1. 当前宿主状态

- Windows 11 专业版 `10.0.26100`，64 位。
- 当前工具运行时 PowerShell `7.6.4`，`Get-Counter`、`Get-CimInstance`、`Get-NetTCPConnection` 可用；系统自带 Windows PowerShell `5.1`，资源脚本已兼容。
- DSH 当前 **0 个进程**；`local-model-server` **0 个进程**；8777/8787 **无监听**。
- DSH 可执行文件：`C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\DeepSeek Harness.exe`，`0.2.2-rc.5`，Electron `44.7.0`，Node `24.21.0`，SHA256 `96062A66A78BAA8A4E8DDBF16F21057F9719043C37C8DE8C05D04FA062D3029A`，签名有效，签名者 Hangzhou DeepSeek。
- 当前 Crashpad pipe：`\\.\pipe\crashpad_48152_WBCMIRWODWNTICWY`，owner PID 48152（Doubao），候选 handler 49056（Doubao）；**只能代表当前豆包环境，不能代表 12-02 DSH 环境**。

### 2. WER / ProcDump

- `HKLM\SOFTWARE\Microsoft\Windows\Windows Error Reporting\LocalDumps` 存在，但只有 `Weixin.exe` 子键；没有 `DeepSeek Harness.exe` 子键。
- `HKCU` 下没有 LocalDumps 配置；按官方文档，`HKCU` 不支持这些 LocalDumps 值。
- `WerSvc`：**Stopped / Manual**。
- `ProcDump`：**不存在**，没有可信路径、版本、签名或 SHA256；本阶段没有下载或安装。

### 3. Crashpad / Dump

- DSH 安装树没有独立 `crashpad_handler.exe`、`chrome_crashpad_handler.exe` 或 DSH 专属 Crashpad 数据库。
- DSH `debug.log`：47,730 B、325 行、324 条 `0xEA`、1 条 `not connected`；最后一行 `not connected` 是第 298 行。
- DSH `logs` 下只有 6 份 host crash log 和 6 份 renderer crash log；没有 minidump、WER dump 或 Crashpad database。
- 12-02 15:49:18 的 host crash log 仍存在，但不能替代原始异常栈。

### 4. 系统资源基线

- 物理内存 17,085,890,560 B（约 15.91 GiB），空闲 7,336,837,120 B（约 6.83 GiB）。
- 系统 Commit：16,529,108,992 B；Commit Limit：33,192,017,920 B；使用率约 49.8%。
- 页面文件：`C:\pagefile.sys` 分配 15,360 MB；当前 692 MB；历史峰值 2,490 MB。
- C: 剩余约 113.41 GB；D: 剩余约 266.82 GB。
- 这些是 **12-04 事后快照**，不能反推 12-02 15:47 的瞬时状态。

### 5. 事件日志

- Application、System、Security 均启用，最大 20 MB，Circular；记录数分别约 7,636、13,165、26,358。
- `Application Error`、`Windows Error Reporting`、`Application Popup`、`Microsoft-Windows-Resource-Exhaustion-Detector` provider 均存在。
- Resource Exhaustion Detector 事件定义包含 `1003`（收到虚拟内存不足通知）与 `2004`（成功诊断，列出主要占用程序）。
- 24 小时内没有 `4688` 进程创建事件；当前没有启用进程创建审计。历史的 4688/4689 不能补回。

## 交付文件

| 文件 | 用途 |
|---|---|
| `README.md` | 本阶段总说明与 A–L 结论 |
| `HOST_DIAGNOSTIC_PREFLIGHT.md` | 宿主机只读预检详情 |
| `EXISTING_TOOLS_INVENTORY.csv` | 现有工具、服务、日志、Crashpad 工件清单 |
| `RESOURCE_MONITOR_DESIGN.md` | 资源监控设计、字段、目标匹配、失败语义 |
| `RESOURCE_MONITOR.ps1` | 可执行资源采集脚本 v1.2.0 |
| `RESOURCE_MONITOR_TEST_REPORT.md` | 离线测试报告与限制 |
| `WER_LOCALDUMPS_DESIGN.md` | WER LocalDumps 设计与限制 |
| `PROCDUMP_DESIGN.md` | ProcDump 现状、候选命令与验证要求 |
| `NODE_ELECTRON_DIAGNOSTICS.md` | Node/Electron 异常与日志诊断方案 |
| `CRASHPAD_CAPTURE_DESIGN.md` | Crashpad handler/pipe/dump 采集设计 |
| `EVENT_TRIGGER_CAPTURE_DESIGN.md` | 事件触发式采集与历史不可补回项 |
| `ONE_CLICK_DIAGNOSTIC_ORCHESTRATION.md` | 一键启动诊断编排设计（未改 launcher） |
| `DIAGNOSTIC_RISK_REVIEW.md` | 风险、隐私、磁盘、性能与回滚审查 |
| `ROUND20_REMAINING_BLOCKERS.md` | 下一阶段阻塞项清单 |
| `EVIDENCE_INDEX.md` | 证据文件索引与支持关系 |
| `RAW_READBACK.csv` | GitHub Raw 逐文件回读记录（18 个上传文件 MATCH；RAW 自身 SELF_REFERENTIAL；15 个原始证据 LOCAL_ONLY） |
| `SHA256SUMS.txt` | 内容文件 SHA256 |
| `FILE_MANIFEST.csv` | 文件清单、大小、角色、SHA256 |
| `PRODUCTION_UNCHANGED.txt` | 生产未变更核验 |

## 安全边界

- 本阶段所有新增文件都在 `D:\iT\dsh-crash-diagnostic-round20-20261204`。
- 没有修改生产源码、`settings.json`、launcher、注册表、ACL、Crashpad 配置。
- 没有安装 ProcDump、没有下载工具、没有创建 VM、没有制造内存压力、没有制造崩溃。
- 没有读取真实记忆、会话、Cookie、Token、私钥或真实聊天内容；`PROCESS_INVENTORY.csv` 只记录 PID、父 PID、名称、路径、启动时间和资源数字，不记录命令行。
- 本阶段没有把离线测试写成真实宿主测试；所有未实测项都标 `NOT VERIFIED`。

## 最终状态

- 生产文件未改：见 `PRODUCTION_UNCHANGED.txt`
- 服务未启停：见 `HOST_DIAGNOSTIC_PREFLIGHT.md`
- GitHub 上传与 Raw 回读：**已执行**；目录 `dsh-crash-diagnostic-round20-20261204`；逐文件 commit/URL 与 SHA 见 `RAW_READBACK.csv`；15 份原始证据保持 `LOCAL_ONLY`。




