# B：M1 测试工具白名单候选代码审查（V1，已过时）

> **V1 REVIEW — SUPERSEDED 2026-12-02.** 本文件描述的是旧版 M1（只比较安装后的 agent view 定义、不比较 global view、不校验测试 agent 身份）。R2.1 以 `REVISION_20261202_R2.1.md`、`UNRESOLVED_20261202_R2.1.md`、`A2_DSH_TOOL_SOURCE_PROVENANCE.md` 和 R2.1 `candidates/m1-test-tool-allowlist.ts` 为准；R2 已改为只有 `header.isSeeded === false` 才通过，R2.1 进一步强制 `agentCtx.on('tools/change')` 订阅并 fail closed。旧版源码/证据保留在 commit `ee1753f5de3b0d70bdd0e8a69457780d7901cdf1` 与 `history/v1/`。
>
> 文件：`candidates/m1-test-tool-allowlist.ts`、`candidates/r1-test-constants.ts`、`candidates/m1-test-tool-allowlist.test.ts`。  
> 状态：**候选代码，仅独立审查材料**；未写生产文件，未接真实 harness，未启动/重启 DSH。纯 guard 离线测试已通过；TypeScript 5.9.2 对 `@deepseek-ai/*@0.2.2-rc.5` 的 d.ts 做 `--noEmit` 类型检查已通过。

## B1 设计目标

R1 终审指出：测试授权说明没有进入模型 system prompt，且运行时不变量没有落成真实边界；`installAgentContext()` 只有 `tools.guard(exec => currentOwnerToolDenial(chat, exec))`，而 `currentOwnerToolDenial` 无条件返回 `undefined`；没有 `tools.restrict` 白名单，也没有调用次数上限。

M1 只解决“运行时工具边界”：

- 工具表只允许 `bridge_context`；
- 只允许一次调用；
- 只允许 `action=get`、`topics=["memory"]`，可选字符串 `query`；
- 任何越界、第二次、`organ_memory_v2_*`、参数不符都在 tool body 前拒绝，并带 `AUTHORIZATION_EXCEEDED`；
- 测试环境门、安装前校验、安装后校验、清理校验、`tools/change` 监听全部 fail closed。

## B2 环境门与安装前置

| 检查 | 行为 |
|---|---|
| `R1_TEST_SESSION=1` | 缺失/非 `1` 直接抛错，拒绝安装；避免误挂生产 |
| `tools.restrict` / `tools.guard` 存在 | 缺失直接抛 `R1_TEST_HARNESS_FAILED`，不发明替代 API |
| 安装前 `tools.definitions(agent)` | 必须包含 `bridge_context`；否则 fail |
| 安装前 `systemPrompt.assemble({agent, scope:agent}).tools` | 必须和定义表名字完全一致；否则 fail；这是“模型实际可见工具表”的基线 |
| `organ_memory_v2_recall` 基线是否存在 | 只记录 `organBaselinePresent`，不做假设 |

## B3 安装顺序

1. `tools.restrict({ allow: ['bridge_context'] })`；
2. 标记 `restrictionActive`，写审计；
3. 重新读 `tools.definitions(agent)`，必须恰好 `['bridge_context']`；
4. 重新读 `systemPrompt.assemble({agent, scope:agent}).tools`，必须恰好 `['bridge_context']`；
5. 读 `tools.get('bridge_context', agent)` 记录定义身份；
6. `tools.guard(createR1TestGuard(...))`；
7. 标记 `guardActive`，写审计；
8. 注册 `tools/change` 监听：表变化或 `bridge_context` 定义身份变化 → `state.violation`，guard 对所有后续调用 fail closed；
9. 写 `authorization/install` 审计。

## B4 纯 guard 规则

```ts
if (state.violation) deny('tool table changed after the allowlist was installed', state.violation)
if (exec.name !== 'bridge_context') deny('tool_not_allowed')
state.attempts += 1
if (state.attempts > 1) deny('call_limit_exceeded')
if (!isBridgeArguments(exec.arguments)) deny('arguments_not_authorized')
return undefined
```

`isBridgeArguments` 的允许键只有 `action/topics/query`：

- `action` 必须 `get`；
- `topics` 必须长度 1 且 `['memory']`；
- `query` 可省略，存在则必须是字符串；
- 其他键、`action=list`、`topics=['outfit']`、数组/空值都拒绝。

拒绝结构：

```ts
{
  reason: 'AUTHORIZATION_EXCEEDED: ...',
  info: { name: 'AUTHORIZATION_EXCEEDED', code: 'AUTHORIZATION_EXCEEDED', reason: '...' }
}
```

## B5 清理与失败语义

`dispose()` 顺序是 listener → guard → restriction，然后：

1. 置 `active/guardActive/restrictionActive=false`；
2. 重新读定义表与模型工具表；
3. 必须恢复到基线；否则抛 `R1TestHarnessFailure`，记录 `authorization/cleanup_failed`；
4. `authorization/dispose` 只记录 `restored: true`。

安装中途失败时走 catch：listener → guard → restriction 的 best-effort 回滚，记录 `authorization/install_failed`，抛 `R1TestHarnessFailure`。不允许“部分安装但继续测试”。

## B6 离线测试结果

R2.1 主测试 `candidates/m1-test-tool-allowlist.test.ts` 共 16 例，原始输出 `evidence/r2.1/r21-m1-test-output.txt`，16/16 CASE PASS。覆盖：

1. 第一次合法 `bridge_context` 允许；
2. 第二次拒绝，`info.code = AUTHORIZATION_EXCEEDED`；
3. `organ_memory_v2_recall` 拒绝；
4. `action=list` / `topics` 不符拒绝；
5. 安装前 source 校验、同对象限制、scoped shadow；
6. `tools/change` 新增/替换工具 fail closed；
7. `agentCtx.on` 缺失/非函数/抛异常/返回非函数；
8. 正常订阅与 cleanup listener 解除；
9. cleanup listener disposer 失败判失败；
10. 测试审计 sink 只记录，不执行真实工具。

## B7 已知限制（必须在真实测试 profile 复核）

1. **编译已做类型检查，但未加载真实测试 profile**：已用公开 npm 包 `@deepseek-ai/dsh-*@0.2.2-rc.5` 的 d.ts + TypeScript 5.9.2 做 `--noEmit` 检查，exit 0；未启动 test agent，`Context`/`Agent` 的真实运行时实例未加载。
2. **`allow` 有边界**：DSH 明确 restriction 不影响 agent scope 自己 `register()` 的工具；M1 用“定义表恰好只有 bridge_context”+ `tools/change` + guard 兜底，但不能把 `restrict` 单独当万能白名单。
3. **PTC 模式**：`run_code` 是保留 transport，restrict 不能命名它；若测试 profile 用 PTC executor，`systemPrompt.assemble` 会暴露 `run_code` 而不是 `bridge_context`，M1 会 fail closed。应在 native executor 的测试 profile 运行，或显式处理 PTC 展示层。
4. **前置基线可能过严**：如果 `tools.definitions(agent)` 包含 deferred/未展示工具，而 `assemble.tools` 只列当前模型 schema，`sameNames` 会 fail；这是刻意 fail closed，但真实 profile 需要先确认两表语义一致。
5. **`tools/change` 回调身份比较**：若 `get()` 每次返回新包装对象，`tools.get(...) !== state.definitionIdentity` 会误报；需要在真实 DSH 上确认 `get()` 返回同一个 registration definition。
6. **未找到独立 harness 源文件**：当前 M1 是 test-only 模块，需要一个未发布的 R1 测试 agent `setup` 挂载；不能声称“已改既有 harness”。
7. **未跑真实 R1 测试**：不得把离线纯函数通过当作 R1 专项测试通过。

## B8 审查结论

M1 的**方向正确、默认 fail closed、没有发明 DSH 不存在的 API**；但它不是“已可上生产”的补丁：

- 纯 guard 逻辑可用；
- `restrict` 的真实边界必须按本报告 B7 复核；
- 必须先在未发布测试 agent 上验证“定义表/模型表/PTC/清理”四件事，再由龙娘决定是否重跑 R1 测试。

建议下一步：在独立测试 profile 中先只做 `restrict` + `assemble` 的 dry-run（不调真实工具），确认最终模型工具表恰好 `['bridge_context']`，再接入 guard 和真实测试 driver。

