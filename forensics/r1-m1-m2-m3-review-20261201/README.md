# R1 M1/M2/M3 审查交付包（2026-12-01；修订 2026-12-02）

> 可独立审查的候选交付包，不是已批准生产补丁，不是 R1 测试通过证明。  
> **修订版基线**：旧包 commit `ee1753f5de3b0d70bdd0e8a69457780d7901cdf1`（37 文件）。本轮只改独立候选/测试/文档；未启动测试 agent、未执行真实 `bridge_context`/`organ_memory_v2_*`、未重跑 R1、未修改生产源码/配置/prompt/记忆。新 commit SHA 由交付回执给出；本文件不预写。

## 先看哪里

1. **`REVISION_20261202.md`**：本轮 M1-01 至 M3-07 的逐项修复、测试结果、限制。
2. **`A2_DSH_TOOL_SOURCE_PROVENANCE.md`**：公开 API 能证明什么、不能证明什么；为什么不使用 private `view()`。
3. **`UNRESOLVED_20261202.md`**：仍未解决的问题、真实 DSH 未验证项、不能声称的事。
4. **`REVIEW_CHECKLIST_V2.md`**：逐项接受/不接受清单。
5. 新版源码：`candidates/` 下七个 TS（含 M2 新测试）。
6. 新版 diff：`diff-v2/`。
7. 原始输出：`evidence/v2/`；M3 审计 JSONL 在 `evidence/v2/runtime-audit/`。
8. 旧版源码对照：`history/v1/`；旧版证据仍在 `evidence/` 与旧 commit。

## 本包内容

| 文件 | 内容 | 状态 |
|---|---|---|
| `REVISION_20261202.md` | 本轮修订总表、M1/M2/M3 语义、测试结果 | 新版 |
| `UNRESOLVED_20261202.md` | 未解决问题、真实 DSH 未验证项 | 新版 |
| `A2_DSH_TOOL_SOURCE_PROVENANCE.md` | 工具注册来源/测试身份的公开 API 证据 | 新版 |
| `REVIEW_CHECKLIST_V2.md` | 修订版审查清单 | 新版 |
| `history/v1/*.ts` | 旧版六个源码/测试，逐文件哈希与旧包一致 | 旧版保留 |
| `candidates/r1-test-constants.ts` | 常量、环境门、测试 Agent preset/id、审计 root | 修订版源码 |
| `candidates/m1-test-tool-allowlist.ts` | M1 global/agent definition 同对象校验、身份约束、guard、cleanup | 修订版源码 |
| `candidates/m2-test-authorization-prompt.ts` | M2 实际 `system/message` 完整文本/位置/hash 校验 | 修订版源码 |
| `candidates/m3-test-session-audit.ts` | M3 工具表状态、错误分类、调用配对、路径约束、overall 判定 | 修订版源码 |
| `candidates/m1-test-tool-allowlist.test.ts` | M1 离线 9 例 | 已运行，exit 0 |
| `candidates/m2-test-authorization-prompt.test.ts` | M2 离线 6 例 | 已运行，exit 0 |
| `candidates/m3-test-session-audit.test.ts` | M3 离线 11 例 | 已运行，exit 0 |
| `diff-v2/*.patch` | 修订版相对旧版/新文件的 unified diff | 新版 |
| `evidence/v2/m1-offline-test.txt` | M1 原始 stdout | exit 0 |
| `evidence/v2/m2-offline-test.txt` | M2 原始 stdout | exit 0 |
| `evidence/v2/m3-offline-test.txt` | M3 原始 stdout | exit 0 |
| `evidence/v2/runtime-audit/*.jsonl` | M3 fake-event 审计原始 JSONL | 测试产物 |
| `tooling/v2/*` | tsc 原始输出、版本、新版 tsconfig | 新版 |
| `hashes.txt` | 本包全部文件字节数/行数/MD5/SHA256 | 已生成；见根目录 |

旧版报告 `A_DSH_RESTRICT_API_EVIDENCE.md`、`B/C/D` 仍保留，但 B/C/D 顶部已标注“V1 SUPERSEDED”；以修订版为准。

## 一句话结论

**M1：** 公开 API 下，安装前要求 global/agent view 返回同一个 `bridge_context` definition，保存 global sentinel，安装后/`tools/change`/每次 guard/cleanup 复核；不同对象 fail closed。测试 Agent 需专用 preset + `r1-test-` id + 非 fork/非 subagent。  
**M2：** 安装后与最终 `system/message` 都校验 marker 次数、完整文本、尾部位置、全文 SHA256；不一致 fail closed。  
**M3：** 区分工具表缺失/空表；纳入 `data.error`；按调用次数统计 organ；拒绝空/重复 callId；显式 pending/orphan/malformed；分离 `authorizationActiveAtBridgeCall` 与 `testAuthorizationVerified`；审计路径限定测试 root。  
**边界：** 离线 fake 测试通过不等于真实 DSH 测试通过；same-object scoped re-register 公开 API 无法区分；详见 `UNRESOLVED_20261202.md`。

## 本包不是什么

- 不是已批准的生产修复；
- 不是 R1 专项测试通过证明；
- 不是“QQ 唯一权威记忆源”的决定；
- 不是生产源码提交；
- 不是可直接复制到生产 profile 的配置。

## 审查顺序建议

1. `REVISION_20261202.md` → 2. `A2_DSH_TOOL_SOURCE_PROVENANCE.md` → 3. `UNRESOLVED_20261202.md`。
2. 逐行看 `candidates/m1/m2/m3`，再用 `diff-v2/` 对照 `history/v1/`。
3. 看 `evidence/v2/*` 与 `tooling/v2/*`；不要把 typecheck/离线测试当成真实运行。
4. 最后看生产未改动证据；若接受，再由龙娘明确批准是否在未发布 test agent 上做 dry-run。
