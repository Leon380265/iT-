# ONE_CLICK_ORCHESTRATION_REVIEW

## 1. 结论

**设计方向可保留；当前实现状态为 NOT_VERIFIED / NO-GO，不能上线。**

`ONE_CLICK_DIAGNOSTIC_ORCHESTRATION.md` 只是设计，没有创建包装器、watchdog、启动/停止 VBS，也没有做过一次真实双击干跑。设计中的“监控先启动、原入口后启动、Job 分离、失败不影响生产”目前都没有实现证据。

更严重的是：启动入口所在目录和脚本本身当前对 `Authenticated Users` 可写（见 `ELEVATED_ENTRY_SECURITY_REVIEW.md`），因此即使包装器实现正确，管理员执行链仍然可以被普通用户替换。**ACL 修复必须先于任何诊断入口实现。**

## 2. 设计声明与验证状态

| # | 设计声明 | 当前证据 | 状态 | 风险/说明 |
|---|---|---|---|---|
| 1 | 监控先启动，再调用原 `启动iT.vbs` | 仅有设计文本；无包装器 | NOT_VERIFIED | 未真实双击；未验证 META_START 心跳 |
| 2 | 不改变 panel/NapCat/DSH/ComfyUI/模型/语音启动顺序 | 原 launcher 未被改；无包装器 | 部分保留 / NOT_VERIFIED | 设计声称只调用原 VBS；未实测 |
| 3 | 监控器在 launcher Job Object 之外 | 原 launcher 确实创建 `KILL_ON_JOB_CLOSE` Job；无包装器 | NOT_VERIFIED | 未验证监控进程是否被纳入/继承 Job |
| 4 | 监控失败不影响原一键启动 | 设计有 `MONITOR_FAILED.txt`；无实现 | NOT_VERIFIED | 未验证失败分支仍调用原 VBS |
| 5 | 监控器异常不导致 DSH 崩溃/被终止 | 设计原则；无实现 | NOT_VERIFIED | 未做故障注入 |
| 6 | 正常停止用 `StopFile` / Ctrl+C | `StopFile` 已在离线 dummy 通过；Ctrl+C NOT_VERIFIED | 部分 PASS | Ctrl+C 未实测；生产应以 StopFile 为主 |
| 7 | 不接管/不重写/不 kill 原有子进程 | 设计原则；原 launcher 有 `taskkill /T /F` 的“双击=重启”逻辑 | NOT_VERIFIED / 高风险 | 包装器若调用原 VBS，可能触发原 launcher 的“双击=重启”清场 |
| 8 | 不新增生产快捷方式/不改旧入口 | 本轮未改；设计阶段声明 | PASS（仅本轮） | 未来实现时不得覆盖旧 VBS |
| 9 | 重复双击不会启动第二个 DSH | 原 launcher 有 `Local\iT_Launcher_Singleton` mutex | 部分 / NOT_VERIFIED | mutex 只覆盖 launcher；见第 3 节 |
| 10 | 单实例锁 | launcher 有 mutex；包装器无锁 | NOT_VERIFIED | 包装器重复双击可能各自调用原 VBS |
| 11 | 两次 UAC 提升可控 | 设计未定义新包装器与旧 VBS 的提权层级 | NOT_VERIFIED | 可能一次或两次 UAC；未实测 |
| 12 | 管理员权限与脚本 ACL 完整性 | 入口/脚本对 `Authenticated Users` 可写；无签名/哈希门 | **FAIL** | 当前 NO-GO 的硬阻塞 |

## 3. 原 launcher 的实际行为（只读源码证据）

`D:\iT\launcher\launcher.ps1`：

- 第 127–140 行：`New-Object System.Threading.Mutex($true, $cfg.mutexName, ...)`，默认 `Local\iT_Launcher_Singleton`；抢锁失败会尝试杀掉命令行含 `launcher.ps1` 的 PowerShell，最多 3 次，仍失败则 `Show-AdminHint; exit 0`。
- 第 143–205 行：**“双击=重启”**。检测到既有 DSH 主进程后，使用 `taskkill /PID <pid> /T /F` 结束整棵进程树，等待 20 秒清理残留，再继续正常启动。
- 第 215–286 行：创建 Job Object，`KILL_ON_JOB_CLOSE`，把 panel/DSH 等成员纳入 Job。
- 第 478 行：launcher 退出前关闭 Job handle，内核清理 Job 内进程。

因此：

1. **不会简单地“启动第二个 DSH”**：有 mutex 和既有 DSH 清场逻辑。
2. 但“重复双击”更可能是**重启现有 DSH**，而不是无副作用地再启动一个。对生产而言，这仍然是中断/重启风险。
3. 如果未来的 `启动iT-诊断.vbs` 在 iT 已运行时调用原 `启动iT.vbs`，会触发上述清场路径；设计文档没有处理这个语义。
4. mutex 是 `Local\` 命名空间；跨会话/跨用户的多实例行为未验证；不能把“有 mutex”写成“绝对单实例”。

## 4. 双重 UAC 与第二个 DSH

| 场景 | 预期 | 实际 | 状态 |
|---|---|---|---|
| 用户双击未来“启动iT-诊断.vbs” | 包装器启动监控 → 调原 VBS | 包装器不存在 | NOT_VERIFIED |
| 包装器自身提权 + 原 VBS `runas` | 可能两次 UAC | 设计未定义；没有实测 | NOT_VERIFIED |
| iT 已运行时再次双击诊断入口 | 可能重启 DSH，而非第二个 DSH | 原 launcher 有“双击=重启” | 高风险 / NOT_VERIFIED |
| 两个诊断包装器同时启动 | 依赖 launcher mutex 兜底 | 包装器无自己的锁 | NOT_VERIFIED |
| 监控器被 launcher Job 吸入 | 可能随 launcher 关闭被杀 | 无包装器/无进程树证据 | NOT_VERIFIED |

结论：**不能声称“不会第二个 DSH”；只能说原 launcher 有 mutex 和清场逻辑，真实重复双击/包装器组合未验证，且可能重启生产 DSH。**

## 5. 必须补齐的实现/验证（本轮不做）

1. 先完成 ACL 修复，确保启动入口/脚本/配置/输出目录仅管理员可写。
2. 实现独立包装器，但不得覆盖 `启动iT.vbs`；使用新文件名。
3. 监控器用独立进程启动，明确验证不在 launcher Job 内：
   - 记录 monitor PID、父 PID、Job 归属；
   - 关闭 launcher 后 monitor 仍存活；
   - monitor 不进入 DSH 进程树。
4. 监控失败注入：脚本不存在、CSV 不可写、`Get-Counter` 失败；确认原 VBS 仍启动。
5. 单实例：包装器自己获取锁；重复双击只允许一个包装器。
6. 双重 UAC：明确哪一层提权；测量 UAC 次数；记录是否出现两个提权进程。
7. 重复双击：在**隔离测试环境**中验证是“重启”还是“第二个 DSH”；不得在生产直接试。
8. `StopFile` 作为主停止路径；Ctrl+C 只在交互式 console 补测后再作为可选路径。
9. 记录一次完整干跑：META_START、服务启动顺序、monitor PID/Job、停止、META_END、生产未变。

## 6. 边界

- 本轮没有创建 `启动iT-诊断.vbs`、`停止诊断采集.vbs`、watchdog。
- 本轮没有修改 launcher / VBS / `launcher.json` / settings / ACL。
- 本轮没有真实双击，没有启动 DSH。
