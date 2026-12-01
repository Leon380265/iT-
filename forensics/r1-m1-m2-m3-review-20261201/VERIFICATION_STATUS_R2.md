# R1 M1/M2/M3 第二轮验证状态（R2，2026-12-02）

> 本文件只回答“哪些已离线验证、哪些没有”。不替代源码/原始输出；不表示生产运行时已生效。  
> 基线：第一轮最终 commit `739e4766c707862faa554e0410d29d3107832267`。

## 1. 类型检查

工具：TypeScript `5.9.2`、Node `v22.23.2`、npm `10.9.8`、`@types/node 22.20.7`。  
类型来源：公开 npm 包 `@deepseek-ai/dsh-*@0.2.2-rc.5`、`@deepseek-ai/cordis@4.1.0`。

| 配置 | 包含 | 结果 | 原始输出 |
|---|---|---|---|
| `tooling/tsconfig-m1m2.json` | constants + M1 + M2 + node types | exit 0 | `evidence/r2/r2-tsc-m1m2-output.txt` |
| `tooling/tsconfig-m3.json` | constants + M1 + M2 + M3 + node types | exit 0 | `evidence/r2/r2-tsc-m3-output.txt` |
| `tooling/tsconfig-tests.json` | 三个源码 + M1/M2/M3 测试 + M1 identity 测试 + lifecycle driver/测试 + node types | exit 0 | `evidence/r2/r2-tsc-tests-output.txt` |

**含义**：候选的 `Context`/`Agent` 参数、`tools.restrict/guard/definitions/get`、`systemPrompt.section/assemble`、`renderPrompt`、session event 字段、lifecycle 接口在 npm d.ts 上可解析。**不等于真实运行时形状已证明。**

## 2. 离线测试

| 测试 | 用例数 | 结果 | 原始输出 |
|---|---:|---|---|
| M1 `m1-test-tool-allowlist.test.ts` | 9 | `{"ok":true,"cases":9,...}` exit 0 | `evidence/r2/r2-m1-test-output.txt` |
| M1 isSeeded 专项 `m1-test-identity-is-seeded.test.ts` | 6 | `{"ok":true,"cases":6,...}` exit 0 | `evidence/r2/r2-m1-identity-is-seeded-output.txt` |
| M2 `m2-test-authorization-prompt.test.ts` | 6 | `{"ok":true,"cases":6,...}` exit 0 | `evidence/r2/r2-m2-test-output.txt` |
| M3 `m3-test-session-audit.test.ts` | 18 | `{"ok":true,"cases":18,...}` exit 0 | `evidence/r2/r2-m3-test-output.txt` |
| Lifecycle `r1-test-harness-lifecycle.test.ts` | 10 | `{"ok":true,"cases":10,...}` exit 0 | `evidence/r2/r2-lifecycle-test-output.txt` |

M3 测试审计 JSONL：`evidence/runtime-audit/*.jsonl`。这些文件由 M3 的 `assertR1TestAuditPath()` 校验后写入专用 root，不含 prompt/记忆/结果正文。

## 3. M1 覆盖

### 3.1 主测试 9 例

1. 来源/身份正常；
2. 安装 + 第一次允许 + 第二次拒绝 + organ 拒绝 + 非法参数拒绝；
3. 不同 definition 的 scoped 冒充在安装前拒绝，恶意 body 未执行；
4. global 缺失时 fail closed；
5. same-object scoped re-register 通过（文档化限制）；
6. `tools/change` 后 fail closed；
7. cleanup disposer 失败时抛错；
8. 错误 preset / seeded / subagent 身份拒绝。

### 3.2 isSeeded 专项 6 例

1. `isSeeded:false` 允许；
2. `isSeeded:true` 拒绝；
3. `isSeeded:undefined` 拒绝；
4. `isSeeded:null` 拒绝；
5. `isSeeded:"false"` 拒绝；
6. `header` 缺失拒绝。

审计状态分别为 `explicitly_false`、`true`、`invalid_type`、`missing`；不再把 missing 自动转 false。

## 4. M2 覆盖

安装与最终文本一致；marker 缺失；marker 重复；section 不在最后；最终文本缺失/尾部多余；最终全文与安装 assembly 不同。M2 本轮未改，仍要求全文 SHA256 精确一致，不放宽为 `trimEnd` 后 hash。

## 5. M3 覆盖

原 11 例：路径拒绝、clean 全通过、工具表缺失、有效空表、工具表含 organ、`data.error` 无 `isError`、同一 organ 两次、callId 缺失/重复、空 callId 不共用 Map key、pending/malformed、bridge 时授权 false。

新增 7 例错误矩阵：

1. `isError=true`、无 `data.error`：错误；
2. `isError=false`、有效 `data.error`：错误（修复旧误判）；
3. `isError=true` + 有效 `data.error`：错误；
4. `isError=false`、无 `data.error`：成功；
5. `isError` 缺失 + 有效 `data.error`：错误；
6. 两者都缺失：malformed/unknown，不计成功；
7. `isError=false` + 无效 `data.error` 类型：malformed/unknown，不计成功。

## 6. Lifecycle 覆盖

10 例：

1. 正常：M1/M2 install → M3 start → M1 dispose → M2 dispose → M3 finish → M3 dispose；
2. M1 dispose 抛错，M2/M3 继续，summary cleanupSuccess=false；
3. M2 dispose 抛错，M3 继续，summary cleanupSuccess=false；
4. M1 安装中途失败，清理已注册 partial；
5. M2 安装中途失败，先 M2 partial 再 M1 dispose；
6. M3 启动失败，先 M3 partial 再 M2、M1；
7. 多个清理失败，后续清理仍继续；
8. summary 在 M3 释放之前；
9. M3 release 失败，最终 cleanupSuccess/verification false；
10. cleanup 未完成时不变 true。

所有 lifecycle 组件为 fake；未创建/启动真实 agent，未执行真实工具。

## 7. 已验证的 API 对应关系（源码/类型级）

| 候选 | API | 证据 |
|---|---|---|
| M1 | `tools.restrict()` 只过滤继承 global/祖先；scoped own 不过滤 | `A2_DSH_TOOL_SOURCE_PROVENANCE.md`；`dsh-tools/lib/types/index.d.ts:50-67` |
| M1 | `tools.get(name, undefined)` global view；`tools.get(name, agent)` agent view；返回将执行的 definition | `dsh-tools/lib/types/index.d.ts:69-86` |
| M1 | `view()` 是 private；公开 API 无 registration origin | `dsh-tools/lib/types/index.d.ts:67` |
| M1 | `agent.session.header.meta` 有 preset/isSeeded/parentSession/origin/delegationDepth | `dsh-session/lib/types/types.d.ts:74-99` |
| M2 | `renderPrompt(assembly)` 导出；`assemble({agent, scope:agent})` 与真实 loop 一致 | `dsh-system-prompt` 导出；旧 A 报告 |
| M3 | `request/header.header.tools?`；`tool/call`/`tool/result` 字段 | `dsh-session`/`dsh-llm` d.ts + fake event |

## 8. 未验证项目

以下均**没有**真实运行，不得写成“已通过”：

1. M1 未在真实 DSH 测试 profile 加载；没有真实 `Context`/`Agent`、真实 `restrict`/`guard` 生命周期。
2. M1 的 `tools.get()` 对象稳定性、agent-scope 自注册同名工具的真实 shadow 行为未验证。
3. M2 未执行真实 assembly；未验证真实 `system/message` 的 content 块/尾部换行/次数；未验证模型服从。
4. M3 未接真实 session；`header.tools` 缺失/空数组/非数组、`message.isError` + `data.error` 的真实组合未验证；有效 error 形状只是候选假设。
5. 未启动测试 agent；未执行真实 `bridge_context`/`organ_memory_v2_*`；未重跑 R1。
6. 未做 hippocampus 跨会话真实实验。
7. 未创建/启动专用 test agent profile；`r1-test-` id 前缀和 `agentPreset` 需真实 profile 支持。
8. Lifecycle driver 只由 fake 组件验证；未接真实 M1/M2/M3 dispose，未验证真实 driver 的异常传播/幂等性。
9. M3 的 `cleanupSuccess` 依赖 harness 传参；真实集成未完成。

## 9. 生产未改动

见 `PRODUCTION_UNTOUCHED_EVIDENCE.md` 与 `evidence/hashes.txt`。本轮只写 `D:\iT\r1-m1-m2-m3-review-20261201` 下的 `candidates`、`history/v2`、`diff-v3`、`evidence/r2`、`tooling/src` 和审查文档；未写 `digital-life-core`、`dsh-im-bridge`、`dsh-home` 的源码/配置/prompt/记忆；未启动/重启 DSH；未调用真实工具。

## 10. 结论

**离线逻辑/类型检查通过；真实 DSH 测试未进行。** M1 已修复 `isSeeded` 缺失放行；M3 已修复 `isError=false + data.error` 误判并增加 7 类矩阵；lifecycle driver 只完成 fake 级验证；M2 精确 hash 未放宽；同对象 scoped re-register 限制保留。真实未验证项见 `UNRESOLVED_20261202_R2.md`。
