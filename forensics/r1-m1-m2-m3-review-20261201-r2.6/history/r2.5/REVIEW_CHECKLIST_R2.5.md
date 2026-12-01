# R2.5 审查清单（等待龙娘静态终审）

> 用法：逐项对照源码、diff、测试输出和证据文件；本清单不是自我批准。
> 结论栏由审查者填写，当前一律为“待终审”，不预填 PASS。

## A. 操作边界

| 编号 | 检查项 | 证据位置 | 结论 |
|---|---|---|---|
| A1 | 只在独立候选目录 `D:\iT\r1-m1-m2-m3-review-20261201-r2.5` 制作 | 本包路径、`README.md` | 待终审 |
| A2 | 未修改 DSH 生产源码/配置/prompt/记忆/运行数据 | 本包仅 candidates/tooling 副本；无生产路径写入记录 | 待终审 |
| A3 | 未启动/重启 DSH，未创建真实 Agent，未调用真实工具/记忆插件 | 测试均为 fake；`M1.txt` JSON note | 待终审 |
| A4 | 未运行 TLS 上传脚本、未部署、未覆盖 R2.3/R2.4 | R2.3/R2.4 目录与 commit 未改；本包独立 | 待终审 |
| A5 | 修改前备份并记录字节/行数/MD5/SHA256，逐字节一致 | `BACKUP_BEFORE_EDIT_R2.5.csv`、`backup-r2.5-before-edit/` | 待终审 |
| A6 | 未自行扩大修改范围 | 只改 4 个代码/测试文件；`r1-test-constants.ts` 未改 | 待终审 |

## B. Guard 修正

| 编号 | 检查项 | 证据位置 | 结论 |
|---|---|---|---|
| B1 | 6 个拒绝分支的 `audit.record()` 异常不再从 Guard 冒出 | `candidates/m1-test-tool-allowlist.ts` 的 `safeGuardRecord` | 待终审 |
| B2 | 审计失败不取代授权判断，`info.reason` 保留原拒绝原因 | `denial()`；`assertAuditFailureDenial` | 待终审 |
| B3 | 审计失败单独保留，不伪装成普通工具拒绝 | `auditFailure/auditErrors/auditFailureDetails` | 待终审 |
| B4 | 未授权工具/非法参数/超次数调用在审计失败时仍拒绝 | 测试 1-7；body 计数 0 | 待终审 |
| B5 | `attempt` 审计失败 fail-closed，且不重试真实工具 | 测试 6；`auditFailures()` | 待终审 |
| B6 | 首次审计失败后再次调用仍拒绝 | 测试 6 第二次调用 `audit_failure_blocked` | 待终审 |
| B7 | 正常审计成功时授权行为不变 | 测试 11；M1 既有 47 例 | 待终审 |

## C. `tools/change` 修正

| 编号 | 检查项 | 证据位置 | 结论 |
|---|---|---|---|
| C1 | 工具表变化先设置不可逆 `state.violation`，再审计 | 源码 `onChange`；测试 8 | 待终审 |
| C2 | 审计失败不清除 violation，后续 Guard 不放行 | 测试 8/9/12；`violation()` | 待终审 |
| C3 | 监听器不因二次审计失败产生未处理异常 | 测试 10；`unhandledRejection` 计数 0 | 待终审 |
| C4 | 原始表变化错误与审计错误分别保留 | 测试 8/9；`state.violation` + `auditFailures` | 待终审 |
| C5 | 监听器异常隔离不掩盖工具表检查本身失败 | 测试 9；`state.violation` 含检查错误 | 待终审 |
| C6 | `source` 变化与审计失败分别保留 | 测试 12 | 待终审 |

## D. 测试与证据

| 编号 | 检查项 | 证据位置 | 结论 |
|---|---|---|---|
| D1 | 至少覆盖 12 个新增场景 | `evidence/r2.5/R25_NEW_TESTS.txt`、`R25_CASE_MATRIX.csv` | 待终审 |
| D2 | 使用 fake Tools / fake audit sink，不触碰真实工具 | `m1-test-tool-allowlist.test.ts` 的 `FakeTools`/`FakeAuditSink` | 待终审 |
| D3 | 无未处理 Promise rejection / 未捕获监听器异常 | 测试 10；M1 exit 0 | 待终审 |
| D4 | 每个新增测试原始输出及 exit code | `R25_NEW_TESTS.txt`、`M1.txt`、`EXIT_CODES_RUNTIME.txt` | 待终审 |
| D5 | 原有 M1/isSeeded/M2/M3/Lifecycle 回归全部通过 | 各自 evidence 文件，全部 exit 0 | 待终审 |
| D6 | TypeScript 检查原始输出 | `TSC_M1M2.txt`、`TSC_M3.txt`、`TSC_TESTS.txt` | 待终审 |
| D7 | 相对 R2.4 的完整 diff | `diff-r2.5/all-r2.5.patch` + 4 个分文件 patch | 待终审 |
| D8 | 修改前后文件指纹 | `BACKUP_BEFORE_EDIT_R2.5.csv`、`FINGERPRINTS_AFTER_EDIT_R2.5.csv` | 待终审 |
| D9 | 敏感信息扫描结果 | `evidence/r2.5/SECRET_SCAN.txt` | 待终审 |
| D10 | GitHub 独立目录上传后逐文件 Raw 回读 | `REMOTE_READBACK_R2.5.csv`、`DELIVERY_RECEIPT_R2.5.md` | 待终审 |

## E. 不能被接受的情况

出现以下任一情况，R2.5 不应通过终审：

1. Guard 审计失败时放行工具，或 body 执行计数大于 0。
2. 审计失败把 `info.reason` 改成 `audit_failure`（`attempt` 分支的 fail-closed 设计除外）。
3. `attempt` 审计失败后，第二次调用仍允许执行。
4. `tools/change` 审计失败后 `state.violation` 被清空，或后续 Guard 返回 ALLOW。
5. listener 产生未处理异常或未处理 Promise rejection。
6. 把审计失败伪装成普通工具拒绝，或丢失原始审计异常。
7. 修改了 `r1-test-constants.ts`、M2、M3、Lifecycle 或生产代码。
8. 声称已运行真实 DSH、真实工具或生产验证。

## F. 终审记录

- 审查者：
- 审查时间：
- 结论：待终审
- 备注：
