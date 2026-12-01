# 源码与证据文件清单（R2.1，2026-12-02）

> 基线：R2 最终 commit `f04c82cd204108b0c6cc6df886270b84621fda6a`。  
> 逐文件字节数、行数、MD5、SHA256 见根 `hashes.txt`。

## A. R2.1 候选源码

| 路径 | 作用 |
|---|---|
| `candidates/r1-test-constants.ts` | 常量、环境门、测试 Agent preset/id、审计 root、isSeeded 证据字段（R2 冻结） |
| `candidates/m1-test-tool-allowlist.ts` | M1：严格 `isSeeded`、definition 同对象、restrict/guard、强制 `tools/change` 订阅、cleanup |
| `candidates/m2-test-authorization-prompt.ts` | M2：授权 section、安装/最终 system message 完整文本/位置/精确 hash（R2 冻结） |
| `candidates/m3-test-session-audit.ts` | M3：工具表状态、OR 错误语义、调用配对、审计路径约束、overall 判定（R2 冻结） |
| `candidates/r1-test-harness-lifecycle.ts` | M1/M2/M3 partial 归属/转交、安装/清理顺序、完整 disposer 逆序、执行计数/去重 |

## B. R2.1 测试

| 路径 | 作用 |
|---|---|
| `candidates/m1-test-tool-allowlist.test.ts` | M1 fake tools 16 例（原 9 + 监听器/rollback 7） |
| `candidates/m1-test-identity-is-seeded.test.ts` | M1 `isSeeded` 严格判定 6 例（R2 冻结） |
| `candidates/m2-test-authorization-prompt.test.ts` | M2 fake systemPrompt 6 例（R2 冻结） |
| `candidates/m3-test-session-audit.test.ts` | M3 fake session events 18 例（R2 冻结） |
| `candidates/r1-test-harness-lifecycle.test.ts` | Lifecycle fake M1/M2/M3 16 例（原 10 + A–F 6） |

原始输出：`evidence/r2.1/r21-m1-test-output.txt`、`r21-m1-identity-is-seeded-output.txt`、`r21-m2-test-output.txt`、`r21-m3-test-output.txt`、`r21-lifecycle-test-output.txt`；M3 JSONL：`evidence/runtime-audit/`。

## C. R2.1 diff 与基线

`diff-v4/` 下 4 个文件相对 `history/v3/`（R2 `f04c` 基线）的 unified diff：

- `m1-test-tool-allowlist.ts.patch`
- `m1-test-tool-allowlist.test.ts.patch`
- `r1-test-harness-lifecycle.ts.patch`
- `r1-test-harness-lifecycle.test.ts.patch`

`history/v3/` 只保存 R2 的 4 个变更文件；完整 R2 包仍以 commit `f04c...` 为准。第一轮 diff 在 `diff-v3/`；旧版 diff 在 `diff-v2/`；旧版源码在 `history/v1/`；第一轮源码在 `history/v2/`。

## D. 审查/说明文档

- `README.md`：R2.1 导航
- `REVISION_20261202_R2.1.md`：R2.1 两处修正、测试矩阵、限制
- `UNRESOLVED_20261202_R2.1.md`：未解决问题与真实 DSH 未验证项
- `REVIEW_CHECKLIST_R2.1.md`：R2.1 审查清单
- `VERIFICATION_STATUS_R2.1.md`：R2.1 验证状态
- `M1_M2_M3_INTEGRATION_EXAMPLE.md`：挂载示例（R2.1 partial transfer/cleanup 状态）
- `A2_DSH_TOOL_SOURCE_PROVENANCE.md`：公开 API 来源证据
- `A_DSH_RESTRICT_API_EVIDENCE.md`：旧版 API 报告（保留；部分行号/结论以 A2 为准）
- `B/C/D_*_REVIEW.md`：旧版报告，顶部已标 V1 SUPERSEDED
- `E_HIPPOCAMPUS_ISOLATION_EVIDENCE.md`：旧版隔离调查
- `PRODUCTION_UNTOUCHED_EVIDENCE.md`：生产未改动证据
- `REVIEW_CHECKLIST.md`、`REVIEW_CHECKLIST_V2.md`、`REVIEW_CHECKLIST_R2.md`：旧版清单
- `REVISION_20261202_R2.md`、`UNRESOLVED_20261202_R2.md`、`VERIFICATION_STATUS_R2.md`：R2 说明（保留作历史）
- `REVISION_20261202.md`、`UNRESOLVED_20261202.md`、`VERIFICATION_STATUS.md`：第一轮说明（保留作历史）

## E. 工具链

- `tooling/tsconfig-m1m2.json`、`tsconfig-m3.json`、`tsconfig-tests.json`、`tsconfig-api.json`
- `evidence/r2.1/r21-tsc-m1m2-output.txt`、`r21-tsc-m3-output.txt`、`r21-tsc-tests-output.txt`
- `tooling/v2/versions.txt`
- `tooling/src/*`：与 `candidates/` 同步的源码/测试副本（含 lifecycle 文件和 isSeeded 专项测试）
- `verification/api-probe.ts`

## F. 哈希

根 `hashes.txt` 为 R2.1 清单；不包含 `hashes.txt` 自身、上传 zip、`REMOTE_READBACK*.csv` 等交付后生成文件。远端回读单独用 `REMOTE_READBACK_V4.csv` 记录。
