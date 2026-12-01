# R1 M1/M2/M3 审查交付包（R2.4，2026-12-02）

> 可独立审查的候选修正包，不是已批准的生产补丁，不是 R1 真实测试通过证明。
> R2.4 基线：R2.3 最终 commit `ead3198d664fca092b9e4dd34f36e598f177de74`。
> R2.4 只处理一件事：M1 清理路径中的 `audit.setAuthorization()` 异常不得阻断 disposer，也不得伪装成 disposer 失败。
> 只修改独立候选源码、离线测试、审查文档和证据；不修改生产源码/配置/prompt/记忆，不启动 DSH/小鱼/任何测试 agent，不执行真实 `bridge_context`/`organ_memory_v2_*`，不重跑 R1，不部署，不运行 TLS 上传脚本或历史上传工具。

## 先看哪里

1. `REVISION_20261202_R2.4.md`：R2.3 缺陷路径、R2.4 修正、audit failure 模型、状态语义、测试矩阵、回归证明。
2. `UNRESOLVED_20261202_R2.4.md`：仍未解决/未真实验证项、不能声称的事。
3. `REVIEW_CHECKLIST_R2.4.md`：逐项接受/不接受清单。
4. `VERIFICATION_STATUS_R2.4.md`：哪些已离线验证、哪些没有。
5. `DSH_DISPOSER_EVIDENCE_R2.4.md`：沿用 R2.3 的公开类型/已安装源码证据；R2.4 未新增 DSH 勘察。
6. 新版源码：`candidates/` 10 个 TS；R2.4 实际变更 3 个。
7. R2.4 diff：`diff-r2.4/` 3 个 patch；R2.3 基线 3 个文件：`history/r2.3/`。
8. 原始输出：`evidence/r2.4/`（M1/回归/重复性/tsc/退出码/敏感扫描/R2.3 反证）。

## 本包内容

| 文件 | 内容 | 状态 |
|---|---|---|
| `REVISION_20261202_R2.4.md` | R2.3 缺陷路径、R2.4 修正、audit failure 模型、测试结果 | 新版 |
| `UNRESOLVED_20261202_R2.4.md` | 未解决问题、真实 DSH/真实审计盘未验证项 | 新版 |
| `REVIEW_CHECKLIST_R2.4.md` | R2.4 审查清单 A/B/C/D | 新版 |
| `VERIFICATION_STATUS_R2.4.md` | R2.4 验证状态 | 新版 |
| `DSH_DISPOSER_EVIDENCE_R2.4.md` | R2.3 公开类型/已安装源码 disposer 契约证据（未新增勘察） | 沿用 |
| `BACKUP_BEFORE_EDIT_R2.4.csv` | 修改前 3 个文件的路径/字节/行数/MD5/SHA256/逐字节验证 | 修改前记录 |
| `backup-r2.4-before-edit/` | 修改前 3 个文件原样备份 | 原样备份 |
| `history/r2.3/*.ts` | R2.3 最终 3 个变更文件基线 | 基线保留 |
| `candidates/r1-test-constants.ts` | `R1AuditSink`、`R1TestAuditFailure`、状态类型 | R2.4 源码 |
| `candidates/m1-test-tool-allowlist.ts` | audit failure 独立记录；清理路径不因审计异常跳过 disposer；最终状态不以审计异常伪装成功 | R2.4 源码 |
| `candidates/m1-test-tool-allowlist.test.ts` | M1 主测试 48 例（R2.3 36 + R2.4 12） | 已运行，exit 0 |
| `candidates/r1-test-harness-lifecycle.ts/.test.ts` | Lifecycle 24 例（R2.2 源码，回归） | 已运行，exit 0 |
| `candidates/m1-test-identity-is-seeded.test.ts` | M1 isSeeded 专项 6 例 | 已运行，exit 0 |
| `candidates/m2-test-authorization-prompt.ts/.test.ts` | M2 精确 prompt hash（冻结） | 6 例通过 |
| `candidates/m3-test-session-audit.ts/.test.ts` | M3 error OR/配对/审计（冻结） | 18 例通过 |
| `diff-r2.4/*.patch` | R2.4 相对 R2.3 的 3 个 unified diff | 新版 |
| `evidence/r2.4/*.txt` | 测试 stdout；tsc 无输出时为空文件，退出码见 `EXIT_CODES.txt` | 原始输出 |

## 本地验证摘要

| 检查 | 结果 |
|---|---|
| M1 主测试 | 48/48，exit 0 |
| M1 重复性（3 次） | 3/3 exit 0（每次 48/48） |
| M1 isSeeded | 6/6，exit 0 |
| M2 | 6/6，exit 0 |
| M3 | 18/18，exit 0 |
| Lifecycle | 24/24，exit 0 |
| tsc m1m2 / m3 / tests | 3/3 exit 0 |
| R2.3 源码 + R2.4 测试 | exit 1，第一个 R2.4 用例失败（反证，见 `evidence/r2.4/REGRESSION_PROOF_NOTE.txt`） |

## 边界

- R2.4 不改变 R2.3 的 `markResource` Active 语义、同步/异步 disposer 处理、Lifecycle、M2 prompt hash、M3 审计/错误语义。
- `auditErrors` / `auditFailureDetails` 是独立审计失败证据，不进入 `cleanupErrors` / `cleanupErrorDetails`，不改变资源状态。
- 如果真实审计 sink 对每一次 `setAuthorization` 都失败，外部持久化快照可能仍停留在最后一次成功写入；R2.4 只能保证内存中的最终状态和抛出的 `state` 为 `partial_failure`。该限制写入 `UNRESOLVED_20261202_R2.4.md`。
- 真实 DSH、真实磁盘满/权限拒绝、真实 Agent 生命周期未运行；不得声称 R1 真实测试通过。
- 包内文本（`.ts/.md/.csv/.txt/.json/.patch`）在最终哈希/上传前统一为 LF；备份目录保持修改前原样。该规范化只改行尾，不改代码语义。

## 交付状态

R2.4 已上传到独立远端目录 `forensics/r1-m1-m2-m3-review-20261201-r2.4`，包提交 `746586c453c984e618c9b7bb939ba16266039b52`，临时 workflow 已删除。上传后逐文件 Raw 回读 60/60 OK，0 mismatch，0 error；回读明细与交付回执保留在本地包根目录，不作为远端清单项。R2.3 目录与 commit 未覆盖。
