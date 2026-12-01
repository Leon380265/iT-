# A2：DSH 0.2.2-rc.5 工具注册来源与测试身份证据

> 只读核实，基于 `D:\iT\r1-m1-m2-m3-review-20261201\tooling\node_modules\@deepseek-ai\dsh-*\0.2.2-rc.5` 的 d.ts/实现，以及已安装 `app.asar` 的既有证据。没有启动/重启 DSH，没有执行真实工具。

## A2.1 结论

1. `tools.restrict({ allow: ['bridge_context'] })` 只过滤**继承的 global/祖先工具**；agent scope 自己 `register()` 的工具不走 `admits()`，仍然可见（`dsh-tools/lib/types/index.d.ts:50-67`；旧版 A 报告已记录 `view()` 的 `own` 拼接逻辑）。
2. scoped 同名注册会 shadow global；`tools.get(name, agent)` 返回 agent view 的 definition，`tools.get(name, undefined)` 返回 global view 的 definition。
3. **公开 API 没有 registration provenance / layer 字段**：`get()`、`definitions()`、`executable()`、`resolve()` 只返回 `ToolDefinition` 或可见集合，不返回该 definition 是从 global 继承还是 agent scope 自注册。
4. `view(scope)` 的运行时对象包含 `registrations`（`Map<string, ToolRegistration>`），但 d.ts 明确把 `view` 声明为 `private view`（`dsh-tools/lib/types/index.d.ts:67`），不能当稳定公开 API 使用，也不能用类型断言假装它是公开能力。
5. 因此 M1 的公开 API 方案只能是：**要求 global view 与 agent view 返回同一个 definition 对象**。如果 agent scope 用不同 definition/body 冒充同名工具，立即 fail closed；如果用同一个 definition 对象重新注册，公开 API 无法区分注册层，但实际执行 body 仍是同一个 trusted object。这一点在 `REVISION_20261202.md` 和 `UNRESOLVED_20261202.md` 中明确列为限制，不声称“已证明 scoped 层不存在”。
6. `agent.session.header.meta` 暴露 `agentPreset`、`isSeeded`、`parentSession`、`origin`、`delegationDepth`（`dsh-session/lib/types/types.d.ts:74-99`），`agent.id` 是 `SessionId`（`dsh-agent/lib/types/types.d.ts:12-15`）；M1 用这些做测试 agent 身份约束，而不是只看环境变量。

## A2.2 公开 API 行为

```ts
// dsh-tools/lib/types/index.d.ts
private view;
get(name: string, scope?: ScopeKey, toolSet?: ResolvedToolSet): ToolDefinition | undefined;
definitions(scope?: ScopeKey, toolSet?: ResolvedToolSet): readonly ToolDefinition[];
executable(name: string, scope?: ScopeKey, toolSet?: ResolvedToolSet): ToolDefinition | undefined;
```

- `get(name, undefined)`：global view。
- `get(name, agent)`：该 agent 的 view；scoped shadow 会返回 shadow definition；restricted-away global 返回 `undefined`。
- 注释明确 “Presenters pass the calling agent so the rendered card matches the definition that actually executed.”（`index.d.ts:78-86`），说明它返回的是“将执行的 definition”，不是注册来源。
- `definitions()` 返回可见定义，不返回 `ToolRegistration`；`ToolRegistration` 没有公开的 layer/origin 字段。

## A2.3 `ToolRestriction` 边界

`contracts.d.ts:375-380` 的 `ToolRestriction` 注释和 `index.d.ts:50-61` 都写明：

- restrictions 相交；
- scoped registrations 仍可见；
- `allow`/`deny` 不能命名 `run_code`；
- 空 filter、unknown name、scope-local name、reserved transport name 会失败。

所以 M1 不能把 `restrict` 单独当“只允许 bridge_context”的证明；必须同时比较 global/agent definition 身份、校验最终模型工具表、用 guard 做 body 前拒绝。

## A2.4 为什么不使用 private `view.registrations`

`view()` 运行时确实有 `registrations`，理论上能区分 inherited/global 与 own。但它：

- 在公开 d.ts 中是 `private view`；
- 没有公开 `ToolView` 类型；
- 不是 DSH 承诺的稳定 API。

本轮任务明确“不发明 API、不用类型断言伪装”。因此 M1 不读取 `view().registrations`，也不声称它提供了来源证明。若龙娘要求“连 same-object scoped re-register 也必须拒绝”，只能二选一：

1. 允许 M1 读取 private `view().registrations`，并在报告中标注“依赖非公开 API”；
2. 修改 DSH，暴露 registration origin/layer。

两者都超出本轮“只改候选文件、不改生产”的边界，故列为未解决项。

## A2.5 测试身份来源

`dsh-session/lib/types/types.d.ts:74-99`：

- `parentSession?: SessionId`；
- `isSeeded: boolean`；
- `origin?: 'subagent'`；
- `delegationDepth?: number`（顶层 absent 即 0）；
- `agentPreset?: string`。

`dsh-agent/lib/types/types.d.ts:12-15`：`Agent.id: SessionId`。
`dsh-agent/lib/types/runtime-types.d.ts:167-168`：Agent 有 live `session: Session`。

M1 的运行时身份要求：

- `R1_TEST_SESSION=1`；
- `agent.id` 以 `r1-test-` 开头；
- `session.header.meta.agentPreset === 'r1-test-unpublished'`；
- `isSeeded === false`；
- `parentSession === undefined`；
- `origin !== 'subagent'`；
- `delegationDepth === 0`。

这些是测试 profile 的运行时证据，不是“生产 profile 改个环境变量就能通过”。

## A2.6 仍未验证

- `tools.get()` 在真实 DSH 中是否稳定返回同一个 definition 对象；离线 fake 只能证明逻辑。
- 真实 agent scope 自注册同名工具时，`tools/change` 的触发时序和 guard 的 source recheck 是否总能先于 body。
- `systemPrompt.assemble().tools` 在 native/PTC executor 下的实际形状。
- `system/message` 的真实 `message.content` 是否总为 text blocks，以及是否带额外尾部换行。
- `request/header.header.tools` 缺失、空数组、非数组的真实形状。
- `tool/result` 的真实 `message.isError` 与 `data.error` 组合。

以上均需真实未发布测试 agent 验证，不能以离线测试替代。
