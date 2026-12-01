# R1 M1/M2/M3 审查交付包（R2，2026-12-02）

> 可独立审查的候选交付包，不是已批准生产补丁，不是 R1 测试通过证明。  
> 审查基线：第一轮修订最终 commit `739e4766c707862faa554e0410d29d3107832267`。  
> R2 只修改独立候选源码、离线测试、审查文档和证据；不修改生产源码/配置/prompt/记忆，不启动测试 agent，不执行真实 `bridge_context`/`organ_memory_v2_*`，不重跑 R1。  
> 新 commit SHA 由交付回执给出；本文件不预写。

## 先看哪里

1. **`REVISION_20261202_R2.md`**：R2 对龙娘第二轮裁定的逐项落地、M1/M3 新语义、lifecycle driver、测试结果、限制。
2. **`UNRESOLVED_20261202_R2.md`**：仍未解决的问题、真实 DSH 未验证项、不能声称的事。
3. **`REVIEW_CHECKLIST_R2.md`**：逐项接受/不接受清单。
4. **`VERIFICATION_STATUS_R2.md`**：哪些已离线验证、哪些没有。
5. 新版源码：`candidates/` 下 10 个 TS（7 个第一轮模块/测试 + M1 isSeeded 专项 + lifecycle driver/测试）。
6. R2 diff：`diff-v3/`；第一轮基线源码：`history/v2/`；旧基线源码：`history/v1/`。
7. 原始输出：`evidence/r2/`；M3 审计 JSONL 在 `evidence/runtime-audit/`。

## 本包内容

| 文件 | 内容 | 状态 |
|---|---|---|
| `REVISION_20261202_R2.md` | R2 修订总表、M1/M3 语义、lifecycle、测试结果 | 新版 |
| `UNRESOLVED_20261202_R2.md` | 未解决问题、真实 DSH 未验证项 | 新版 |
| `REVIEW_CHECKLIST_R2.md` | R2 审查清单 | 新版 |
| `VERIFICATION_STATUS_R2.md` | R2 验证状态 | 新版 |
| `history/v1/*.ts` | 旧基线 `ee175...` 六个源码/测试 + 旧 hashes | 旧版保留 |
| `history/v2/*.ts` | 第一轮 `739e...` 七个源码/测试 + hashes | R2 基线保留 |
| `candidates/r1-test-constants.ts` | 常量、环境门、测试 Agent preset/id、审计 root、isSeeded 证据字段 | R2 源码 |
| `candidates/m1-test-tool-allowlist.ts` | M1 global/agent definition 同对象校验、严格 `isSeeded` 身份、guard、cleanup | R2 源码 |
| `candidates/m2-test-authorization-prompt.ts` | M2 实际 `system/message` 完整文本/位置/精确 hash 校验（未放宽） | R2 源码 |
| `candidates/m3-test-session-audit.ts` | M3 工具表状态、OR 错误语义、调用配对、路径约束、overall 判定 | R2 源码 |
| `candidates/r1-test-harness-lifecycle.ts` | M1/M2/M3 安装/清理顺序 driver | R2 新增 |
| `candidates/m1-test-tool-allowlist.test.ts` | M1 主测试 9 例 | 已运行，exit 0 |
| `candidates/m1-test-identity-is-seeded.test.ts` | M1 isSeeded 专项 6 例 | 已运行，exit 0 |
| `candidates/m2-test-authorization-prompt.test.ts` | M2 测试 6 例 | 已运行，exit 0 |
| `candidates/m3-test-session-audit.test.ts` | M3 测试 18 例（含 7 类错误矩阵） | 已运行，exit 0 |
| `candidates/r1-test-harness-lifecycle.test.ts` | Lifecycle fake 测试 10 例 | 已运行，exit 0 |
| `diff-v3/*.patch` | R2 相对 `history/v2` 的逐文件 unified diff | 新版 |
| `evidence/r2/r2-*.txt` | 5 个测试 stdout + 3 个 tsc stdout | 原始输出 |
| `evidence/runtime-audit/*.jsonl` | M3 fake-event 审计 JSONL | 测试产物 |
| `tooling/src/*` | 与 `candidates/` 同步的源码/测试副本 | 本轮同步 |
| `hashes.txt` | R2 最终交付集字节数/行数/MD5/SHA256 | 已生成 |

旧版报告 `A_DSH_RESTRICT_API_EVIDENCE.md`、`B/C/D` 仍保留，但 B/C/D 顶部已标注“V1 SUPERSEDED”；R2 以本文件与 `REVISION_20261202_R2.md` 为准。

## 一句话结论

**M1：** 公开 API 下，安装前要求 global/agent view 返回同一个 `bridge_context` definition；不同对象、global 缺失、对象不同均 fail closed。测试 Agent 必须专用 preset + `r1-test-` id + `header.isSeeded === false`；`missing/invalid_type/true` 全部拒绝，不再用 `!isSeeded` 放行。  
**M2：** 安装后与最终 `system/message` 都校验 marker 次数、完整文本、尾部位置、全文 SHA256；不一致 fail closed；本轮未放宽为 `trimEnd` 后 hash。  
**M3：** 采用 OR 错误语义：`message.isError===true` 或有效 `data.error` 即错误；只有两者都明确不存在错误才成功；两者都缺失为 malformed/unknown，不计成功。新增 7 类错误矩阵。  
**Lifecycle：** 新增独立 driver：M1 install → M2 install → M3 start → M1 dispose → M2 dispose → M3 finish → M3 dispose；setup 失败逆序清理；单个清理失败不阻断后续；`cleanupSuccess` 未完成不得 true。  
**边界：** 离线 fake 测试通过不等于真实 DSH 测试通过；same-object scoped re-register 公开 API 无法区分；M2 精确 hash 仍可能过严。详见 `UNRESOLVED_20261202_R2.md`。

## 本包不是什么

- 不是已批准的生产修复；
- 不是 R1 专项测试通过证明；
- 不是“QQ 唯一权威记忆源”的决定；
- 不是生产源码提交；
- 不是可直接复制到生产 profile 的配置；
- 不是真实 DSH 已经加载/运行过的证明。

## 审查顺序建议

1. `REVISION_20261202_R2.md` → 2. `UNRESOLVED_20261202_R2.md` → 3. `VERIFICATION_STATUS_R2.md`。
2. 逐行看 `candidates/m1/m3` 与 `candidates/r1-test-harness-lifecycle.ts`，再用 `diff-v3/` 对照 `history/v2/`。
3. 看 `evidence/r2/*` 与 `tooling/src/*`；不要把 typecheck/离线测试当成真实运行。
4. 最后看 `PRODUCTION_UNTOUCHED_EVIDENCE.md`；若接受，再由龙娘明确批准是否在未发布 test agent 上做 dry-run。