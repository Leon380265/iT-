# R1 M1/M2/M3 修订版验证状态（2026-12-02）

> 本文件只回答“哪些已离线验证、哪些没有”。不替代源码/原始输出；不指生产运行时已生效。

## 1. 类型检查

工具：TypeScript `5.9.2`、Node `v22.23.2`、npm `10.9.8`、`@types/node 22.20.7`。  
类型来源：公开 npm 包 `@deepseek-ai/dsh-*@0.2.2-rc.5`、`@deepseek-ai/cordis@4.1.0`。

| 配置 | 包含 | 结果 | 原始输出 |
|---|---|---|---|
| `tooling/tsconfig-m1m2.json` | constants + M1 + M2 + node types | exit 0 | `tooling/v2/tsc-m1m2-output.txt` |
| `tooling/tsconfig-m3.json` | constants + M1 + M2 + M3 + node types | exit 0 | `tooling/v2/tsc-m3-output.txt` |
| `tooling/tsconfig-tests.json` | 三个源码 + 三个测试 + node types | exit 0 | `tooling/v2/tsc-tests-output.txt` |

**含义**：候选的 `Context`/`Agent` 参数、`tools.restrict/guard/definitions/get`、`systemPrompt.section/assemble`、`renderPrompt`、session event 字段在 npm d.ts 上可解析。**不等于真实运行时形状已证明。**

## 2. 离线测试

| 测试 | 用例数 | 结果 | 原始输出 |
|---|---:|---|---|
| M1 `m1-test-tool-allowlist.test.ts` | 9 | `{"ok":true,"cases":9,...}` exit 0 | `evidence/v2/m1-offline-test.txt` |
| M2 `m2-test-authorization-prompt.test.ts` | 6 | `{"ok":true,"cases":6,...}` exit 0 | `evidence/v2/m2-offline-test.txt` |
| M3 `m3-test-session-audit.test.ts` | 11 | `{"ok":true,"cases":11,...}` exit 0 | `evidence/v2/m3-offline-test.txt` |

M3 测试审计 JSONL：`evidence/v2/runtime-audit/*.jsonl`。这些文件由 M3 的 `assertR1TestAuditPath()` 校验后写入专用 root，不含 prompt/记忆/结果正文。

### 2.1 M1 覆盖

1. 来源/身份正常；
2. 安装 + 第一次允许 + 第二次拒绝 + organ 拒绝 + 非法参数拒绝；
3. 不同 definition 的 scoped 冒充在安装前拒绝，恶意 body 未执行；
4. global 缺失时 fail closed；
5. same-object scoped re-register 通过（文档化限制）；
6. `tools/change` 后 fail closed；
7. cleanup disposer 失败时抛错；
8. 错误 preset / seeded / subagent 身份拒绝。

### 2.2 M2 覆盖

安装与最终文本一致；marker 缺失；marker 重复；section 不在最后；最终文本缺失/尾部多余；最终全文与安装 assembly 不同。

### 2.3 M3 覆盖

路径拒绝；clean 全通过；工具表缺失；有效空表；工具表含 organ；`data.error` 无 `message.isError`；同一 organ 两次；callId 缺失/重复；空 callId 不共用 Map key；pending/malformed；bridge 时授权 false。

## 3. 已验证的 API 对应关系（源码/类型级）

| 候选 | API | 证据 |
|---|---|---|
| M1 | `tools.restrict()` 只过滤继承 global/祖先；scoped own 不过滤 | `A2_DSH_TOOL_SOURCE_PROVENANCE.md`；`dsh-tools/lib/types/index.d.ts:50-67` |
| M1 | `tools.get(name, undefined)` global view；`tools.get(name, agent)` agent view；返回将执行的 definition | `dsh-tools/lib/types/index.d.ts:69-86` |
| M1 | `view()` 是 private；公开 API 无 registration origin | `dsh-tools/lib/types/index.d.ts:67` |
| M1 | `agent.session.header.meta` 有 preset/isSeeded/parentSession/origin/delegationDepth | `dsh-session/lib/types/types.d.ts:74-99` |
| M2 | `renderPrompt(assembly)` 导出；`assemble({agent, scope:agent})` 与真实 loop 一致 | `dsh-system-prompt` 导出；旧 A 报告 |
| M3 | `request/header.header.tools?`；`tool/call`/`tool/result` 字段 | `dsh-session`/`dsh-llm` d.ts + fake event |

## 4. 未验证项目

以下均**没有**真实运行，不得写成“已通过”：

1. M1 未在真实 DSH 测试 profile 加载；没有真实 `Context`/`Agent`、真实 `restrict`/`guard` 生命周期。
2. M1 的 `tools.get()` 对象稳定性、agent-scope 自注册同名工具的真实 shadow 行为未验证。
3. M2 未执行真实 assembly；未验证真实 `system/message` 的 content 块/尾部换行/次数；未验证模型服从。
4. M3 未接真实 session；`header.tools` 缺失/空数组/非数组、`message.isError` + `data.error` 的真实组合未验证。
5. 未启动测试 agent；未执行真实 `bridge_context`/`organ_memory_v2_*`；未重跑 R1。
6. 未做 hippocampus 跨会话真实实验。
7. 未创建/启动专用 test agent profile；`r1-test-` id 前缀和 `agentPreset` 需真实 profile 支持。
8. M3 的 `cleanupSuccess` 依赖 harness 传参；未集成真实 driver。

## 5. 生产未改动

见 `PRODUCTION_UNTOUCHED_EVIDENCE.md` 与 `evidence/hashes.txt`。本轮只写 `D:\iT\r1-m1-m2-m3-review-20261201`、`history/v1`、`tooling/v2`、`evidence/v2`、`diff-v2`；未写 `digital-life-core`、`dsh-im-bridge`、`dsh-home` 的源码/配置/prompt/记忆；未启动/重启 DSH；未调用真实工具。

## 6. 结论

**离线逻辑/类型检查通过；真实 DSH 测试未进行。** M1 对不同 definition 的 scoped 冒充 fail closed；same-object re-register 公开 API 无法区分。M2 已把实际 `system/message` 纳入校验。M3 已区分缺失/空表、纳入 `data.error`、修正调用计数/配对/授权语义/路径约束。真实未验证项见 `UNRESOLVED_20261202.md`。
