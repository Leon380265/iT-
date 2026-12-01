# 源码与证据文件清单

本清单对应交付目录根下的实际文件；逐文件字节数、行数、MD5、SHA256 见 `hashes.txt`。

## A. 候选源码（完整，不是摘要）

| 路径 | 作用 |
|---|---|
| `candidates/r1-test-constants.ts` | R1 测试常量、环境门、审计接口、授权错误码/marker |
| `candidates/m1-test-tool-allowlist.ts` | M1：安装前/后校验工具表、`restrict`、`guard`、`tools/change` 监听、cleanup、基线恢复 |
| `candidates/m2-test-authorization-prompt.ts` | M2：授权 prompt section、`assemble`、`renderPrompt`、最后一个非空 section 校验 |
| `candidates/m3-test-session-audit.ts` | M3：session 事件审计、prompt/工具表/调用/结果/拒绝/memorySource、orphan result 统计 |

## B. 测试源码

| 路径 | 作用 |
|---|---|
| `candidates/m1-test-tool-allowlist.test.ts` | M1 纯 guard 离线测试；不启动 DSH |
| `candidates/m3-test-session-audit.test.ts` | M3 fake-event 离线测试；含正常路径、拒绝、未配对 result |

原始输出：

- `evidence/m1-offline-test.txt`
- `evidence/m3-offline-test.txt`
- `evidence/m3-offline-audit.jsonl`

## C. 完整 unified diff

`diff/` 下 6 个 patch，分别对应常量、M1、M2、M3、M1 测试、M3 测试：

- `diff/r1-test-constants.ts.patch`
- `diff/m1-test-tool-allowlist.ts.patch`
- `diff/m2-test-authorization-prompt.ts.patch`
- `diff/m3-test-session-audit.ts.patch`
- `diff/m1-test-tool-allowlist.test.ts.patch`
- `diff/m3-test-session-audit.test.ts.patch`

这些 diff 是相对 `/dev/null` 的“新文件”diff，路径前缀为 `a/candidates/...` 与 `b/candidates/...`；不是对生产文件的修改。完整文件内容仍以 `candidates/` 下源码为准。

## D. 审查报告

- `A_DSH_RESTRICT_API_EVIDENCE.md`：`tools.restrict` 的 API 与边界
- `B_M1_TEST_ALLOWLIST_CANDIDATE_REVIEW.md`：M1 审查
- `C_M2_TEST_PROMPT_CANDIDATE_REVIEW.md`：M2 审查
- `D_M3_TEST_AUDIT_CANDIDATE_REVIEW.md`：M3 审查
- `E_HIPPOCAMPUS_ISOLATION_EVIDENCE.md`：hippocampus 隔离调查
- `M1_M2_M3_INTEGRATION_EXAMPLE.md`：挂载示例
- `REVIEW_CHECKLIST.md`：逐项审查清单
- `VERIFICATION_STATUS.md`：已验证/未验证状态与 API 对应关系
- `PRODUCTION_UNTOUCHED_EVIDENCE.md`：生产未改动证据

## E. 类型检查与 API 探针

- `verification/api-probe.ts`：实际 DSH d.ts 的 API 探针
- `tooling/tsconfig-m1m2.json`：M1+M2 编译配置
- `tooling/tsconfig-m3.json`：M3 单独编译配置
- `tooling/tsconfig-api.json`：API 探针编译配置
- `tooling/tsc-m1m2-output.txt`：`exit=0`
- `tooling/tsc-m3-output.txt`：`exit=0`
- `tooling/tsc-api-output.txt`：`exit=0`
- `tooling/tsc-output.txt`：合并配置失败反例（`node:` URI 解析），不是通过证据
- `tooling/versions.txt`：工具和 npm 包版本

## F. 环境/数据哈希

- `evidence/hashes.txt`：DSH 安装包、runtime、关键源码/数据文件 SHA256
- `hashes.txt`：本包全部文件的字节数/行数/MD5/SHA256

## G. 明确不在包内

- 生产源码、生产配置、生产 prompt、生产记忆：没有改动，也没有复制进本包。
- DSH `node_modules` 与 npm tarball：只在本地类型检查时使用，不进入交付包。
- 真实测试 agent、真实 `bridge_context`/`organ_memory_v2_*` 调用记录：本轮没有执行，因此没有这类证据。
