# 源码与证据文件清单（R2，2026-12-02）

> 基线：第一轮最终 commit `739e4766c707862faa554e0410d29d3107832267`。  
> 逐文件字节数、行数、MD5、SHA256 见根 `hashes.txt`。

## A. R2 候选源码

| 路径 | 作用 |
|---|---|
| `candidates/r1-test-constants.ts` | 常量、环境门、测试 Agent preset/id、审计 root、isSeeded 证据字段 |
| `candidates/m1-test-tool-allowlist.ts` | M1：global/agent definition 同对象校验、严格 `isSeeded`、restrict/guard、tools/change、cleanup |
| `candidates/m2-test-authorization-prompt.ts` | M2：授权 section、安装/最终 system message 完整文本/位置/精确 hash 校验 |
| `candidates/m3-test-session-audit.ts` | M3：工具表状态、OR 错误语义、调用配对、审计路径约束、overall 判定 |
| `candidates/r1-test-harness-lifecycle.ts` | M1/M2/M3 安装/清理顺序 driver；fake-only 验证 |

## B. R2 测试

| 路径 | 作用 |
|---|---|
| `candidates/m1-test-tool-allowlist.test.ts` | M1 fake tools 9 例 |
| `candidates/m1-test-identity-is-seeded.test.ts` | M1 `isSeeded` 严格判定 6 例 |
| `candidates/m2-test-authorization-prompt.test.ts` | M2 fake systemPrompt 6 例 |
| `candidates/m3-test-session-audit.test.ts` | M3 fake session events 18 例（含 7 类错误矩阵） |
| `candidates/r1-test-harness-lifecycle.test.ts` | Lifecycle fake M1/M2/M3 10 例 |

原始输出：`evidence/r2/r2-m1-test-output.txt`、`r2-m1-identity-is-seeded-output.txt`、`r2-m2-test-output.txt`、`r2-m3-test-output.txt`、`r2-lifecycle-test-output.txt`；M3 JSONL：`evidence/runtime-audit/`。

## C. R2 diff

`diff-v3/` 下每个文件相对 `history/v2/` 第一轮基线（新增文件相对 `/dev/null`）的 unified diff：

- `r1-test-constants.ts.patch`
- `m1-test-tool-allowlist.ts.patch`
- `m2-test-authorization-prompt.ts.patch`
- `m3-test-session-audit.ts.patch`
- `m1-test-tool-allowlist.test.ts.patch`
- `m2-test-authorization-prompt.test.ts.patch`
- `m3-test-session-audit.test.ts.patch`
- `m1-test-identity-is-seeded.test.ts.patch`
- `r1-test-harness-lifecycle.ts.patch`
- `r1-test-harness-lifecycle.test.ts.patch`

第一轮 diff 在 `diff-v2/`；旧版 diff 在 `diff/`；旧版源码在 `history/v1/`；第一轮源码在 `history/v2/`。

## D. 审查/说明文档

- `README.md`：R2 导航
- `REVISION_20261202_R2.md`：R2 修订总表与语义
- `UNRESOLVED_20261202_R2.md`：未解决问题与真实 DSH 未验证项
- `REVIEW_CHECKLIST_R2.md`：R2 审查清单
- `VERIFICATION_STATUS_R2.md`：R2 验证状态
- `M1_M2_M3_INTEGRATION_EXAMPLE.md`：挂载示例（按 R2 cleanup 顺序更新）
- `A2_DSH_TOOL_SOURCE_PROVENANCE.md`：公开 API 来源证据
- `A_DSH_RESTRICT_API_EVIDENCE.md`：旧版 API 报告（保留；部分行号/结论以 A2 为准）
- `B/C/D_*_REVIEW.md`：旧版报告，顶部已标 V1 SUPERSEDED
- `E_HIPPOCAMPUS_ISOLATION_EVIDENCE.md`：旧版隔离调查
- `PRODUCTION_UNTOUCHED_EVIDENCE.md`：生产未改动证据
- `REVIEW_CHECKLIST.md`、`REVIEW_CHECKLIST_V2.md`：旧版清单
- `REVISION_20261202.md`、`UNRESOLVED_20261202.md`、`VERIFICATION_STATUS.md`：第一轮说明（保留作历史）

## E. 工具链

- `tooling/tsconfig-m1m2.json`、`tsconfig-m3.json`、`tsconfig-tests.json`、`tsconfig-api.json`
- `evidence/r2/r2-tsc-m1m2-output.txt`、`r2-tsc-m3-output.txt`、`r2-tsc-tests-output.txt`
- `tooling/v2/versions.txt`
- `tooling/src/*`：与 `candidates/` 同步的源码/测试副本（含 lifecycle 文件和 isSeeded 专项测试）
- `verification/api-probe.ts`

## F. 哈希

- `evidence/hashes.txt`：旧版生产/DSH 关键文件哈希
- `hashes.txt`：R2 最终交付集（含旧版/新版/diff/evidence/tooling）的字节数/行数/MD5/SHA256
- `REMOTE_READBACK_V3.csv`：新 commit 上传后的本地/远端 SHA256 对照（上传后生成）
- `REMOTE_READBACK_V2.csv`：第一轮 739 状态对照（保留）

## G. 明确不在包内

- 生产源码、配置、prompt、记忆：未改动，未复制进包。
- `node_modules`：只在本地类型检查使用，不进交付包。
- `tooling-restore`：临时依赖恢复目录，不进交付包。
- 真实 test agent、真实 `bridge_context`/`organ_memory_v2_*` 调用：本轮未执行。