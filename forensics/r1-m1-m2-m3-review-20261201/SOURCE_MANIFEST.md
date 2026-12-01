# 源码与证据文件清单（修订版 2026-12-02）

逐文件字节数、行数、MD5、SHA256 见根 `hashes.txt`。

## A. 修订版候选源码

| 路径 | 作用 |
|---|---|
| `candidates/r1-test-constants.ts` | 常量、环境门、测试 Agent preset/id、审计 root、授权状态接口 |
| `candidates/m1-test-tool-allowlist.ts` | M1：global/agent definition 同对象校验、测试身份、restrict/guard、tools/change、cleanup |
| `candidates/m2-test-authorization-prompt.ts` | M2：授权 section、安装/最终 system message 完整文本/位置/hash 校验 |
| `candidates/m3-test-session-audit.ts` | M3：工具表状态、错误分类、调用配对、审计路径约束、overall 判定 |

## B. 修订版测试

| 路径 | 作用 |
|---|---|
| `candidates/m1-test-tool-allowlist.test.ts` | M1 fake tools 9 例 |
| `candidates/m2-test-authorization-prompt.test.ts` | M2 fake systemPrompt 6 例 |
| `candidates/m3-test-session-audit.test.ts` | M3 fake session events 11 例 |

原始输出：`evidence/v2/m1-offline-test.txt`、`m2-offline-test.txt`、`m3-offline-test.txt`；M3 JSONL：`evidence/v2/runtime-audit/`。

## C. 修订版 diff

`diff-v2/` 下每个文件相对 `history/v1/` 旧版（M2 测试相对 `/dev/null`）的 unified diff：

- `r1-test-constants.ts.patch`
- `m1-test-tool-allowlist.ts.patch`
- `m2-test-authorization-prompt.ts.patch`
- `m3-test-session-audit.ts.patch`
- `m1-test-tool-allowlist.test.ts.patch`
- `m2-test-authorization-prompt.test.ts.patch`
- `m3-test-session-audit.test.ts.patch`

旧版 diff 仍在 `diff/`；旧版源码在 `history/v1/`。

## D. 审查/说明文档

- `README.md`：导航
- `REVISION_20261202.md`：修订总表与语义
- `UNRESOLVED_20261202.md`：未解决问题
- `A2_DSH_TOOL_SOURCE_PROVENANCE.md`：公开 API 来源证据
- `REVIEW_CHECKLIST_V2.md`：修订版清单
- `VERIFICATION_STATUS.md`：验证状态
- `M1_M2_M3_INTEGRATION_EXAMPLE.md`：挂载示例（含 M2 实际 system message 校验与 cleanup 传参）
- `A_DSH_RESTRICT_API_EVIDENCE.md`：旧版 API 报告（保留；部分行号/结论以 A2 为准）
- `B/C/D_*_REVIEW.md`：旧版报告，顶部已标 V1 SUPERSEDED
- `E_HIPPOCAMPUS_ISOLATION_EVIDENCE.md`：旧版隔离调查
- `PRODUCTION_UNTOUCHED_EVIDENCE.md`：生产未改动证据
- `REVIEW_CHECKLIST.md`：旧版清单

## E. 工具链

- `tooling/tsconfig-m1m2.json`、`tsconfig-m3.json`、`tsconfig-tests.json`、`tsconfig-api.json`
- `tooling/v2/tsc-m1m2-output.txt`、`tsc-m3-output.txt`、`tsc-tests-output.txt`
- `tooling/v2/versions.txt`
- `tooling/src/*`：与 `candidates/` 同步的源码/测试副本
- `verification/api-probe.ts`

## F. 哈希

- `evidence/hashes.txt`：旧版生产/DSH 关键文件哈希
- `hashes.txt`：本包全部文件（含旧版/新版/diff/evidence/tooling）的字节数/行数/MD5/SHA256

## G. 明确不在包内

- 生产源码、配置、prompt、记忆：未改动，未复制进包。
- `node_modules`：只在本地类型检查使用，不进交付包。
- 真实 test agent、真实 `bridge_context`/`organ_memory_v2_*` 调用：本轮未执行。
