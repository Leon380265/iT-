# R1 M1/M2/M3 交付验证状态

生成时间：2026-12-01（用户本地 UTC+9）
交付目录：`forensics/r1-m1-m2-m3-review-20261201/`
目标仓库：`Leon380265/iT-`，分支 `main`

本文件只回答“哪些已经验证、哪些没有”，不替代源码和原始输出。所有“已验证”均指本目录内可复现的证据，不指生产运行时已生效。

## 1. 编译与类型检查

工具：TypeScript `5.9.2`；Node `v22.23.2`；npm `10.9.8`。
类型来源：公开 npm 包，不是模拟声明。

| 包 | 版本 |
|---|---|
| `@deepseek-ai/dsh-tools` | `0.2.2-rc.5` |
| `@deepseek-ai/dsh-agent` | `0.2.2-rc.5` |
| `@deepseek-ai/dsh-system-prompt` | `0.2.2-rc.5` |
| `@deepseek-ai/dsh-session` | `0.2.2-rc.5` |
| `@deepseek-ai/dsh-scope` | `0.2.2-rc.5` |
| `@deepseek-ai/dsh-llm` | `0.2.2-rc.5` |
| `@deepseek-ai/cordis` | `4.1.0` |
| `@types/node` | `22.20.7` |

### 1.1 M1 + M2

配置：`tooling/tsconfig-m1m2.json`，包含 `r1-test-constants.ts`、`m1-test-tool-allowlist.ts`、`m2-test-authorization-prompt.ts`。
命令：`tooling\node_modules\.bin\tsc.cmd --project tsconfig-m1m2.json`
原始输出：`tooling/tsc-m1m2-output.txt`，结果 `exit=0`。

**状态：编译/类型检查已通过；真实 DSH 测试 profile 加载未验证。**
通过的含义是：候选的 `Context`/`Agent` 参数、`ctx.tools.restrict/guard/definitions/get`、`ctx.systemPrompt.section/assemble`、`renderPrompt` 的 import 及参数在 npm 发布的 d.ts 上可解析。候选内部对部分返回值使用了本地结构类型/断言，这不等于真实运行时形状已被证明。

### 1.2 M3

配置：`tooling/tsconfig-m3.json`，单独包含 `@types/node/index.d.ts`、`r1-test-constants.ts`、`m3-test-session-audit.ts`。
命令：`tooling\node_modules\.bin\tsc.cmd --project tsconfig-m3.json`
原始输出：`tooling/tsc-m3-output.txt`，结果 `exit=0`。

**状态：编译/类型检查已通过；真实 session 事件流未验证。**
M3 使用了 `node:fs/node:crypto/node:path`，因此放在单独 tsconfig 中；合并 M1/M2/M3 到同一 tsconfig 会在 Node10 解析模式下报 `node:` URI 无法解析。这是编译配置问题，不是候选源码错误；合并配置的失败记录见 `tooling/tsc-output.txt`，不作为通过证据。

### 1.3 API 探针

文件：`verification/api-probe.ts`，配置：`tooling/tsconfig-api.json`。
命令：`tooling\node_modules\.bin\tsc.cmd --project tsconfig-api.json`
原始输出：`tooling/tsc-api-output.txt`，结果 `exit=0`。
探针覆盖：`ctx.tools.restrict({allow})`、`ctx.tools.guard()`、`ctx.tools.definitions(agent)`、`ctx.systemPrompt.section(...)`、`ctx.systemPrompt.assemble({agent, scope: agent})`、`renderPrompt(assembly)`、`ctx.on('tools/change')`。

## 2. 已验证的 DSH API 对应关系

| 候选 | 使用的真实 API | 验证方式 | 证据 |
|---|---|---|---|
| M1 | `ctx.tools.restrict(filter: ToolRestriction): () => void` | d.ts 编译 + 源码核对 | `A_DSH_RESTRICT_API_EVIDENCE.md`；`dsh-tools/src/index.ts:162-188` |
| M1 | `ToolRestriction` 是 per-scope filter，只过滤继承的 global/祖先工具；restriction 相交；不影响 scoped registrations 和 reserved PTC transport | 源码核对 | `dsh-tools/src/contracts.ts:391-400` |
| M1 | `ctx.tools.definitions(scope?, toolSet?)` → `readonly ToolDefinition[]` | d.ts 编译 + 源码核对 | `dsh-tools/src/index.ts:305` |
| M1 | `ctx.tools.get(name, scope?, toolSet?)` → `ToolDefinition \| undefined` | d.ts 编译 + 源码核对 | `dsh-tools/src/index.ts:239` |
| M1 | `ctx.tools.guard(name, fn)` / `checkGuards` | d.ts 编译 + 源码核对 | `dsh-tools/src/index.ts:384-401` |
| M1 | `ctx.on('tools/change', listener)`；`tools/change(): void` 在注册/注销/restriction 变化时触发，scoped listener 可看到全部变化 | d.ts 编译 + 源码核对 | `dsh-tools/src/events.ts:50-56` |
| M1/M2 | `ctx.systemPrompt.section(PromptSection)` → disposer | d.ts 编译 + 源码核对 | `dsh-system-prompt/src/index.ts:485-494` |
| M1/M2 | `ctx.systemPrompt.assemble(AssembleContext)` → `Promise<PromptAssembly>` | d.ts 编译 + 源码核对 | `dsh-system-prompt/src/index.ts:42-50`、`:132-134` |
| M1/M2 | `AssembleContext` 含 `scope?`、`signal?`；`dsh-agent` 通过 declaration merging 增加 `agent?`、`modelSelection?`；实际 agent-loop 使用 `assembleContextFor(agent, signal)` 返回 `{agent, scope: agent}` | 源码核对 | `dsh-agent/src/dispatch.ts:174-176`；`dsh-agent-loop/src/agent.ts:300` |
| M2 | `renderPrompt(assembly: PromptAssembly): string` | d.ts 编译 + 源码核对 | `dsh-system-prompt/src/index.ts:297-302` |
| M3 | `request/header` 的 `data.header` 是 `EpochHeader`，`header.tools?: ToolSchema[]`；空工具列表可缺省 | d.ts 编译 + 源码核对 | `dsh-session/src/types.ts:223-234`、`:398` |
| M3 | `tool/call` 真实字段 `{turn, step, callId, name, arguments: string}` | 源码核对 + fake-event 测试 | `dsh-session/src/types.ts:369` |
| M3 | `tool/result` 真实字段 `{turn, step, message, error?: {name, code, reason?}, meta?}`；`ToolResultMessage` 有 `toolCallId`、`isError` | 源码核对 + fake-event 测试 | `dsh-session/src/types.ts:383-393`；`dsh-llm/src/message.ts:172-180` |
| M3 | `system/message` 事件携带 system message，正文可读 | 源码核对 + fake-event 测试 | `dsh-session/src/types.ts:338` |

### 2.1 关键边界

`restrict()` 只解决“模型可见的继承 global 工具”。它不遮蔽：
- agent scope 自己 `register()` 的工具；
- PTC 的 `run_code` 传输工具；
- 已存在的 scoped shadow。

因此 M1 不能只靠 `restrict`；它还用 `guard` 限制一次/参数，并在安装后重新读取 `definitions(agent)` 与 `assemble(...).tools` 做最终校验。PTC executor 下模型看到的是 `run_code` 而不是 `bridge_context`，当前设计 fail closed：不满足就拒绝安装。

M1/M2 现在都传 `assemble({agent, scope: agent})`，与真实 `assembleContextFor` 的上下文一致，避免依赖 `context.agent` 的 tool provider 拿到空字段。该修复已写入本源码；不是运行时已验证。

## 3. 未验证项目

以下均**没有**真实运行，不能在报告中写成“已通过”：

1. M1 未在真实 DSH 测试 profile 中加载；没有真实 `Context`/`Agent` 实例，没有真实 `restrict`/`guard` 生命周期。
2. M2 未执行真实 `assemble`；未验证真实 `PromptAssembly` 的 `sections/contexts/variables/tools` 完整形状，只做了 d.ts 编译与源码核对。
3. M3 未接真实 session；`header.tools` 缺失、非法/乱序/重复事件在真实事件流中的表现未验证。
4. 未启动测试 agent；未执行真实 `bridge_context` 或 `organ_memory_v2_*` 调用；未重跑 R1 测试。
5. 未验证真实模型是否遵守 M2 的授权文本；未验证模型是否真的只调用一次。
6. 未做 M1 的 scoped own-tool / PTC `run_code` 对抗测试。
7. 未做 hippocampus 跨会话真实实验；E 报告的结论是源码级/数据结构级证据。
8. 未验证 `tools.definitions(agent)` 返回的对象身份在多次调用间是否稳定；M1 只记录 `name` 与来源字段。

## 4. 离线测试原始结果

### M1 纯 guard 测试

命令：`npx --yes tsx m1-test-tool-allowlist.test.ts`
原始输出：`evidence/m1-offline-test.txt`
结果：`{"ok": true, "events": 4}`；`exit=0`。
覆盖：允许一次 `bridge_context`；第二次被拒绝；`organ_*` 被拒绝；`tools/change` 触发 violation。该测试不启动 DSH，不调用真实工具。

### M3 fake-event 测试

命令：`npx --yes tsx m3-test-session-audit.test.ts`
原始输出：`evidence/m3-offline-test.txt`
结果：`{"ok": true, "records": 9}`；`exit=0`。
覆盖：正常 `system/message`、`request/header`（空工具表）、`tool/call`、`tool/result`、organ 工具被拒、未配对 `tool/result` 记为 `orphan=true` 且 `orphanResults=1`。测试审计样例：`evidence/m3-offline-audit.jsonl`。

## 5. 生产未改动

见 `PRODUCTION_UNTOUCHED_EVIDENCE.md`。摘要：本轮只写 `D:\iT\r1-m1-m2-m3-review-20261201` 与既有候选目录 `D:\iT\r1-stage3-candidates-20261201`；未写 `digital-life-core`、`dsh-im-bridge`、`dsh-home` 的源码/配置/prompt/记忆；未启动/重启 DSH；未调用真实工具。

## 6. 交付前仍需人工审查的点

1. M1 的 `restrict` 是 fail closed，但如果真实 profile 里 `bridge_context` 不在继承 global 工具中，安装会拒绝；需要确认测试 profile 的工具注册层级。
2. M2 的文本约束不能替代机制约束；如果模型不遵守，M1 的 guard 仍需拦截。
3. M3 的 `header.tools` 为空时按 `[]` 处理；如果真实 DSH 用“无 tools 字段”表示空，这与“未采集”无法区分，审计报告要标注。
4. `orphanResults` 只统计“有 result 无 call”的乱序；如果 call 存在但永远没有 result，summary 只能显示 `bridgeStarted=true, bridgeReturned=false`，需要人工判断。
5. 合并 tsconfig 的 `node:` 解析失败是工具链问题；交付包提供分开的配置，不要声称“一条命令全部通过”。
