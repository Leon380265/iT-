# 第二十阶段补充审查：版本一致性、监控器中断测试与诊断目录安全核验

## 1. 范围

本补充审查只做四类问题：

1. 固定版本/行数/哈希一致性；
2. 资源监控器在 Windows PowerShell 5.1 与 7.x 下的真实 Ctrl+C 中断与 CSV 收尾；
3. 内存字段语义复核；
4. 诊断目录与管理员启动入口的 ACL/完整性安全审查。

**工作根**：`D:\iT\dsh-crash-diagnostic-round20-followup-20261204`

**固定提交**：`63079176183195f8e208902985028778f81e578c`

**原第二十阶段目录**：`D:\iT\dsh-crash-diagnostic-round20-20261204`（只读；本轮未修改）

**边界**：未启动 DSH / NapCat / panel / ComfyUI / 模型 / 语音；未启停生产服务；未修改生产源码、settings、launcher、VBS、注册表、ACL；未使用 ProcDump、WER LocalDumps、WerSvc、attach、Crashpad；未制造崩溃；未创建生产诊断入口。

## 2. 总体结论

**NO-GO。**

- 固定提交的脚本版本/字节/行数/哈希一致；397 行，368 未复现。
- PS 5.1/7 的**正常完成**与 **StopFile** 收尾通过；**真实 Ctrl+C 未验证**，不能写成 PASS。
- `PrivateBytes` 与 `CommitSizeBytes` 是重叠指标，不能相加。
- `D:\` / `D:\iT` / `launcher` 及关键脚本对 `Authenticated Users:Modify` 开放；管理员 `runas` 入口可被普通用户替换，**ACL 是 CRITICAL 阻塞项**。
- 一键编排只有设计，未实现/未验证；原 launcher 有“双击=重启”清场逻辑。

完整 A–J 回答见 `BLOCKERS_AND_NO_GO.md`；ACL 详见 `ELEVATED_ENTRY_SECURITY_REVIEW.md`；中断测试详见 `INTERRUPT_TEST_REPORT.md`。

## 3. 关键数字

| 对象 | 值 |
|---|---|
| 资源脚本 | `RESOURCE_MONITOR.ps1` v1.2.0 |
| 字节 | 23,753 |
| 逻辑行 | 397（非空 366；空白 31） |
| SHA256 | `9665076449BCE927460ECBC5D8FA8C94F4BD27860BCED828DBB327752EE9B7ED` |
| GitHub Raw | 同字节/行/哈希 |
| PS 5.1 AST | 0 错误 |
| PS 7 AST | 0 错误 |
| 生产内容基线 | 10/10 MATCH |
| DSH 进程 | 0 |
| 8777/8787 监听 | 0 / 0 |
| ACL 关键行 | 10 条 `CRITICAL_USER_WRITABLE`（5 文件 + 5 目录） |

## 4. 交付文件

| # | 文件 | 内容 |
|---|---|---|
| 1 | `README.md` | 本说明 |
| 2 | `VERSION_HASH_RECONCILIATION.md` | 本机/GitHub/测试副本版本、行数、哈希对账；368 说明 |
| 3 | `SCRIPT_LINECOUNT_RECONCILIATION.csv` | 各来源行数/字节/哈希/AST 汇总 |
| 4 | `INTERRUPT_TEST_REPORT.md` | 正常/StopFile/Ctrl+C 测试报告 |
| 5 | `INTERRUPT_TEST_MATRIX.csv` | 6 个用例矩阵 |
| 6 | `MEMORY_METRIC_SEMANTICS.md` | 内存字段来源、语义、不可相加规则与实测 |
| 7 | `DIAGNOSTIC_DIRECTORY_ACL_AUDIT.csv` | 64 条 ACL 明细 |
| 8 | `ELEVATED_ENTRY_SECURITY_REVIEW.md` | 管理员入口 ACL/完整性审查，FAIL/NO-GO |
| 9 | `ONE_CLICK_ORCHESTRATION_REVIEW.md` | 一键编排设计/Job/UAC/单实例复核 |
| 10 | `BLOCKERS_AND_NO_GO.md` | 阻塞项与 A–J 直接回答 |
| 11 | `PRODUCTION_UNCHANGED.txt` | 10/10 内容哈希与运行状态 |
| 12 | `EVIDENCE_INDEX.md` | 原始证据索引 |
| 13 | `RAW_READBACK.csv` | GitHub 上传后逐文件 Raw 回读 |
| 14 | `SHA256SUMS.txt` | 本目录交付文件哈希 |
| 15 | `FILE_MANIFEST.csv` | 文件清单/大小/哈希/类型 |

## 5. 测试路径说明

任务文本的 `D:\iT\dsh-crash-diagnostic-round20-followup\offline-tests` 与本轮唯一允许写入根 `...followup-20261204` 不一致；本轮按硬约束使用：

`D:\iT\dsh-crash-diagnostic-round20-followup-20261204\offline-tests`

没有在允许根之外创建测试文件。

## 6. 上传与回读

本目录的 15 份交付文件需上传到 GitHub 固定仓库的新目录；上传后以 `RAW_READBACK.csv` 逐文件记录 Raw 状态。上传前核对远端 HEAD，避免覆盖原第二十阶段 commit。若未完成上传，`RAW_READBACK.csv` 中的状态应保持 `LOCAL_ONLY`，不得伪造 `MATCH`。
