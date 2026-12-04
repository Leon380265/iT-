# BLOCKERS_AND_NO_GO

## 0. 总体结论

**NO-GO。**

不是“脚本存在小问题”，而是当前管理员启动链存在可直接利用的 ACL 缺陷；同时真实 Ctrl+C 收尾未验证，一键编排也未实现/未验证。任何要求“创建生产诊断入口并让管理员运行”的下一步都必须暂停。

## 1. 阻塞项

| ID | 严重度 | 阻塞项 | 证据 | 结论 |
|---|---|---|---|---|
| BLK-20F-01 | **CRITICAL** | `D:\`、`D:\iT`、`D:\iT\launcher` 及启动/采集文件对 `Authenticated Users:Modify` 开放；VBS 以 `runas` 提权执行，且无签名/哈希门 | `DIAGNOSTIC_DIRECTORY_ACL_AUDIT.csv`；`ELEVATED_ENTRY_SECURITY_REVIEW.md`；`启动iT.vbs` 第 9 行 `runas` | **NO-GO**：普通用户可替换管理员将执行的脚本 |
| BLK-20F-02 | **HIGH** | 真实 Ctrl+C 未在本环境送达；PS 5.1 `AttachConsole` 返回 ERROR_INVALID_HANDLE=6；PS 7 尝试无有效记录 | `INTERRUPT_TEST_REPORT.md`；`INTERRUPT_TEST_MATRIX.csv`；`offline-tests/CTRL_PS51.json` | **NOT_VERIFIED**：不能宣称 finally 处理真实 Ctrl+C |
| BLK-20F-03 | **HIGH** | 一键编排只有设计；包装器、watchdog、双 UAC、Job 分离、单实例、重复双击均未实现/未验证；原 launcher 有“双击=重启”清场逻辑 | `ONE_CLICK_ORCHESTRATION_REVIEW.md`；`launcher.ps1` 第 127–205、215–286 行 | **NOT_VERIFIED / NO-GO**：不能在 iT 运行时直接双击诊断入口 |
| BLK-20F-04 | **MEDIUM** | “Raw 页面显示 368 行”未复现；固定提交 Raw 为 397 行；原报告没有 368 行记录 | `VERSION_HASH_RECONCILIATION.md`；`SCRIPT_LINECOUNT_RECONCILIATION.csv` | **NOT_REPRODUCED**：不修改原报告；若用户有 368 页面/截图需补充来源 |
| BLK-20F-05 | **LOW** | 任务文本的测试路径 `...followup\offline-tests` 与硬约束写入根 `...followup-20261204` 冲突 | `INTERRUPT_TEST_REPORT.md` 第 2 节 | 已按硬约束使用 `...followup-20261204\offline-tests`，未写到允许根之外 |
| BLK-20F-06 | **LOW** | `PrivateBytes` 与 `CommitSizeBytes` 语义重叠，文档此前未显式说明“不得相加” | `MEMORY_METRIC_SEMANTICS.md`；4 个样本差值均为 0 | 已补文档；不改脚本公式 |
| BLK-20F-07 | **INFO** | 无独立标准测试账户做实写验证 | 当前身份为管理员；ACL ACE 已直接 Allow Modify | 结论仍为 FAIL；实际普通账户写入标 `NOT_VERIFIED` |

## 2. A–J 直接回答

### A. 397 与 368 哪个是真的？固定提交、本机、测试脚本是否一致？

**397 是当前固定提交的实际行数；368 未复现。** 本机、固定提交 Raw、补充测试副本三者均为 23,753 B、397 行、SHA `9665...B7ED`；PS 5.1/7 AST 错误均为 0。原 `RESOURCE_MONITOR_TEST_REPORT.md` 记录 397 与同一 SHA；设计/README/SHA256SUMS/FILE_MANIFEST/RAW_READBACK 的版本/哈希一致。368 没有任何当前文件证据；不能把“368 是错的”写成绝对结论，只能写“未复现、需原始页面来源”。详见 `VERSION_HASH_RECONCILIATION.md`。

### B. 是否真实做过 Ctrl+C 中断测试？脚本是否能写出 META_END？

**没有成功做出真实 Ctrl+C。** 正常完成和 StopFile 都写出了完整 `META_END`；真实 Ctrl+C 没有送达：PS 5.1 `AttachConsole` 失败 `ERROR_INVALID_HANDLE=6`，监视器继续运行并被人工终止，CSV 无 `META_END`；PS 7 也没有有效记录。状态必须写 `NOT_VERIFIED`，不能写 PASS。详见 `INTERRUPT_TEST_REPORT.md`。

### C. Ctrl+C 后 CSV 收尾是否完整？有重复表头/半行/目标影响吗？

- 正常/StopFile：完整；无重复表头、无坏列、最后一行 `META_END`；目标 dummy 存活。
- 真实 Ctrl+C：**未验证**；失败尝试的 CSV 没有 `META_END`，不能当作中断收尾证据。
- 目标 dummy 在所有已记录测试中都未被监视器终止。

### D. `PrivateBytes` 与 `CommitSizeBytes` 是否重复？能否相加？

**重复/重叠，不能相加。** `PrivateBytes = PrivateMemorySize64`（私有提交）；`CommitSizeBytes = PageFileUsage × 1024`（进程 pagefile/commit）。4 个 dummy 样本差值均为 0，证明重叠；相加会双计。`WorkingSetBytes` 也不能与 `PrivateBytes` 相加当系统总量。详见 `MEMORY_METRIC_SEMANTICS.md`。

### E. 诊断目录/启动入口普通账户是否可改？

**是，FAIL。** `Authenticated Users:Modify` 直接出现在 `D:\`、`D:\iT`、`D:\iT\launcher`、`RESOURCE_MONITOR.ps1`、`launcher.ps1`、`启动iT.vbs`、`launcher.json`、`panel.bat`。所有检查对象 DACL 未保护、无重解析点。详见 `ELEVATED_ENTRY_SECURITY_REVIEW.md`。

### F. 管理员启动入口完整性是否可信？

**否，FAIL。** VBS 用 `runas` 提权，`-ExecutionPolicy Bypass`；没有 Authenticode/哈希校验；脚本和配置可被普通用户替换；`launcher.json` 可改 DSH 路径/工作目录/端口/进程名。当前不能建立“管理员入口可信”的结论。

### G. 双击会不会出现双 UAC / 第二个 DSH？

**没有实测，NOT_VERIFIED。** 原 launcher 有 `Local\iT_Launcher_Singleton` mutex，但检测到既有 DSH 时会执行 `taskkill /T /F` 清场（“双击=重启”）；因此更可能是重启现有 DSH，而不是第二个 DSH。未来诊断包装器与旧 VBS 的 UAC 层级未定义，可能一次或两次 UAC；包装器没有自己的单实例锁。详见 `ONE_CLICK_ORCHESTRATION_REVIEW.md`。

### H. 是否必须先解决 ACL 再建诊断入口？

**是，必须先解决。** 当前 `D:\iT` 启动链普通用户可写，任何管理员诊断入口都可能被替换；ACL 未修复前不得创建 `启动iT-诊断.vbs`、`停止诊断采集.vbs`、watchdog 或生产快捷方式。

### I. 生产是否全部未变？

**内容基线 10/10 MATCH。** 复验了 5 个生产 JS、launcher.ps1、settings.json、panel.bat、启动iT.vbs、DSH exe；DSH 进程 0、local-model-server 0、8777/8787 监听 0；未启动/停止服务。详见 `PRODUCTION_UNCHANGED.txt`。ACL 是内容基线之外的独立安全问题，当前 FAIL。

### J. 下一步是否可 GO？

**NO-GO。** 只有同时满足以下条件才可重新评估：

1. 移除 `Authenticated Users:Modify`，保护 `D:\iT` 及启动/诊断目录 DACL；
2. 启动/采集/配置/输出目录改为管理员独占写，普通用户只读；
3. 加启动前哈希/签名校验并 fail-closed；
4. 用独立标准账户证明不可替换入口；
5. 在交互式 console 补做真实 Ctrl+C，得到 `META_END=INTERRUPTED`；
6. 隔离环境完成一键包装器、Job 分离、单实例、双 UAC、重复双击干跑；
7. 生产未变再次复验通过。

在这些条件满足前，**不要启动 DSH、不要创建生产诊断入口、不要修改原第二十阶段目录**。
