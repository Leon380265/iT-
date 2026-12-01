# R1 M1/M2/M3 审查交付包（2026-12-01）

> 这是**可独立审查的候选交付包**，不是已批准生产补丁，不是 R1 测试通过证明。源码是候选，不是生产文件；本轮未启动测试 agent、未执行真实 `bridge_context`/`organ_memory_v2_*` 调用、未重跑 R1、未修改生产源码/配置/prompt/记忆。

## 本包内容

| 文件 | 内容 | 状态 |
|---|---|---|
| `VERIFICATION_STATUS.md` | 编译、API 验证、未验证项、测试结果、风险 | 交付说明 |
| `PRODUCTION_UNTOUCHED_EVIDENCE.md` | 生产路径、哈希、Git 状态、未执行动作 | 证据 |
| `SOURCE_MANIFEST.md` | 源码/测试/diff/报告/工具文件分类清单 | 索引 |
| `A_DSH_RESTRICT_API_EVIDENCE.md` | `tools.restrict` 的真实 API、边界、生效时机、cleanup、绕过入口 | 源码核实 |
| `B_M1_TEST_ALLOWLIST_CANDIDATE_REVIEW.md` | M1 设计、前置/后置校验、guard、清理、限制 | 候选；typecheck + 纯 guard 测试通过 |
| `C_M2_TEST_PROMPT_CANDIDATE_REVIEW.md` | M2 section、order、文本、验证 | 候选；typecheck 通过，未跑真实 assembly |
| `D_M3_TEST_AUDIT_CANDIDATE_REVIEW.md` | M3 事件映射、字段、隐私、fake-event 测试 | 候选；typecheck + fake-event 测试通过 |
| `E_HIPPOCAMPUS_ISOLATION_EVIDENCE.md` | hippocampus 跨会话隔离调查 | 源码级；未实测 |
| `M1_M2_M3_INTEGRATION_EXAMPLE.md` | 挂到未发布 test agent setup 的示例与验收顺序 | 示例 |
| `REVIEW_CHECKLIST.md` | 逐项接受/不接受清单 | 审查用 |
| `candidates/r1-test-constants.ts` | 测试常量、环境门、审计接口 | 候选源码 |
| `candidates/m1-test-tool-allowlist.ts` | M1 完整候选 | 候选源码 |
| `candidates/m2-test-authorization-prompt.ts` | M2 完整候选 | 候选源码 |
| `candidates/m3-test-session-audit.ts` | M3 完整候选 | 候选源码 |
| `candidates/m1-test-tool-allowlist.test.ts` | M1 纯 guard 离线测试 | 已运行，exit 0 |
| `candidates/m3-test-session-audit.test.ts` | M3 fake-event 离线测试（含 orphan result） | 已运行，exit 0 |
| `diff/*.patch` | 六个候选/测试文件的完整 unified diff | 相对空文件的新增 diff |
| `evidence/hashes.txt` | 安装包、关键源码、数据文件 SHA256 | 实测 |
| `evidence/m1-offline-test.txt` | M1 原始测试输出 | exit 0 |
| `evidence/m3-offline-test.txt` | M3 原始测试输出 | exit 0 |
| `evidence/m3-offline-audit.jsonl` | M3 fake-event 审计样例（无正文/PII） | 测试产物 |
| `tooling/tsconfig-m1m2.json`、`tsconfig-m3.json`、`tsconfig-api.json` | 三套类型检查配置 | 工具链 |
| `tooling/tsc-m1m2-output.txt`、`tsc-m3-output.txt`、`tsc-api-output.txt` | tsc 原始输出 | exit 0 |
| `tooling/tsc-output.txt` | 合并 tsconfig 的失败记录（`node:` URI 解析） | 反例，不是通过证据 |
| `verification/api-probe.ts` | 实际 DSH d.ts 的 API 探针 | 编译通过 |
| `hashes.txt` | 本包全部文件的字节数、行数、MD5、SHA256 | 交付后生成 |

## 一句话结论

**M1：方向正确，`restrict` + `guard` + 最终工具表校验是 fail closed；源码已通过实际 DSH d.ts 类型检查，纯 guard 测试通过，但未在真实 test profile 加载。**
**M2：能把授权文本作为最后一个非空 section 注入；源码已通过类型检查，未执行真实 assembly，未验证模型服从。**
**M3：能记录 prompt 摘要、工具表、调用、结果、拒绝和 `memorySource`，不写正文；fake-event 含 orphan result 测试通过，未接真实 session。**
**E：hippocampus 是进程级全局共享，不是按会话隔离；结论为源码级，未做真实跨会话实验。**

## 本包不是什么

- 不是已批准的生产修复；
- 不是 R1 专项测试通过证明；
- 不是“QQ 唯一权威记忆源”的决定；
- 不是生产源码提交；
- 不是可直接复制到生产 profile 的配置。

## 审查顺序建议

1. 先看 `VERIFICATION_STATUS.md` 的“已验证/未验证”边界，不把 typecheck 当成运行通过。
2. 再看 `A_DSH_RESTRICT_API_EVIDENCE.md`，确认 `restrict` 只过滤继承 global 工具，agent-scope 自注册工具与 PTC `run_code` 仍是边界。
3. 逐行看 `candidates/m1-test-tool-allowlist.ts`、`m2-test-authorization-prompt.ts`、`m3-test-session-audit.ts`。
4. 用 `diff/*.patch` 对源码做独立复核；diff 是相对 `/dev/null` 的新文件，不是对生产文件的修改。
5. 看 `evidence/m1-offline-test.txt`、`evidence/m3-offline-test.txt`、`evidence/m3-offline-audit.jsonl`。
6. 最后看 `PRODUCTION_UNTOUCHED_EVIDENCE.md`；若接受，再由审查方明确批准是否在未发布 test agent 上做 dry-run。
