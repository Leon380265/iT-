# A：当前实际安装 DSH 的 `tools.restrict` API 只读核实

> 结论先行：当前安装的 DSH `0.2.2-rc.5` **支持** `tools.restrict({ allow: ['bridge_context'] })`，但这是有明确边界的“按 agent scope 过滤 **继承的 global/祖先工具**”。它**不能**隐藏 agent scope 自己 `register()` 的工具，也**不会**隐藏 PTC 模式保留的 `run_code` 传输。M1 必须用 `tools.guard` 做第二道单次调用/参数边界，并显式验证最终模型工具表；否则“只允许 bridge_context”不成立。本报告全部为源码只读核实，没有运行时实测，没有启动/重启 DSH，没有修改生产文件。

## A1 版本与安装包事实

| 项目 | 实测值 | 说明 |
|---|---|---|
| DSH 产品包版本 | `0.2.2-rc.5` | 来自 `app.asar` 内 `dsh/package.json` 的 `version`；同时 `@deepseek-ai/dsh-tools` 等核心包均为 `0.2.2-rc.5` |
| 安装包 | `C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\resources\app.asar` | 209,083,008 B；SHA256 `5EC8ACD9E72B93B6680C953C1BE44A729FD3A5170E472E8025690A1713D20F69` |
| `resources\version` | `44.7.0` | 这是 Electron 版本，**不能**当作 DSH 产品版本 |
| 桌面运行时 | `desktopVersion 0.2.2-rc.5`；node `24.21.0`；python `3.12.14` | `D:\iT\dsh-home\dsh-runtimes\dsh-primary-runtime\runtime.json`；SHA256 `67EB75D68A29871E04E245346351E89224C86D0D0D5298984F9A9DE519C074F6` |
| 提取方式 | 手工解析 ASAR 头 + 循环 `readSync` 直到 `size` | 首次单次 `readSync` 对 `dsh/package.json` 出现短读；已用循环读取重建并复核哈希 |

完整哈希清单：`evidence/hashes.txt`。关键源码哈希：

| 文件 | 字节 | SHA256 |
|---|---:|---|
| `dsh-tools/src/index.ts` | 18,334 | `5D95D7F47781BA001A0116FEB61A87BF436F2CA587C01FB4CE517258710B7537` |
| `dsh-tools/src/contracts.ts` | 19,244 | `BAE0EC829E13E700B1D8B8125E832B5748AFBF23A5BE86655BBC6EFB45CEF201` |
| `dsh-tools/src/pipeline.ts` | 35,112 | `498D6CA07667C545D38498CB9DDAD77A4A49B8A8DF24E8735D4DA44E12130387` |
| `dsh-tools/lib/index.js`（实际运行代码） | 27,559 | `BF71A6CE1E95C5DFBA06BE7F69827BAB19C5D2D9CF272875D92013BA2A8DADB0` |
| `dsh-scope/src/index.ts` | 8,123 | `074B8F0C3FA2E240EFFD0A7E65C54BE7C14DEBC1E53BB712334CE20D15AFFE4A` |
| `dsh-scope/src/store.ts` | 8,013 | `E2F6C98E271CBAE483393CCD1E5212A255DEF165A8A591D308EFBD827AF67278` |
| `dsh-agent-loop/src/agent.ts` | 31,225 | `6FA6BD4C0AB2AAEA988B92A3FD079FA38271F4B8065EC325A6AB09EC93EB13C8` |
| `dsh-agent/src/index.ts` | 31,066 | `C3AF768658850FDDDA9EC91AFB12F55A52B6101C43356B428919679A525E2BBA` |
| `dsh-system-prompt/src/index.ts` | 30,024 | `5E4C530C4096CF30F99CDA64D0011661B3A14ED357999B413239984C565BCC4A` |
| `dsh-session/src/types.ts` | 25,367 | `1274E57822035991AFD549ED9659A5DD4D66645D77171921D9B2601371911D2C` |

## A2 `restrict()` 的真实签名与参数

源码 `dsh-tools/src/index.ts:162-188`：

```ts
restrict(filter: ToolRestriction): () => void {
  const scope = scopeOf(this.ctx)
  if (scope === undefined) {
    throw new Error('tools.restrict() requires a scoped context (agent.ctx): a context-global restriction would mask every agent — deny the tool for the intended agent instead')
  }
  const allow = filter.allow
  const deny = filter.deny
  if (allow === undefined && deny === undefined) {
    throw new Error('tools.restrict({}) is a no-op: pass `allow` and/or `deny` (an empty filter is almost always a materialized-empty-config bug)')
  }
  const compiled: CompiledToolRestriction = {
    ...allow !== undefined ? { allow: new Set(allow) } : {},
    ...deny !== undefined ? { deny: new Set(deny) } : {},
  }
  if ([...allow ?? [], ...deny ?? []].includes(RUN_CODE_NAME)) {
    throw new Error(`tools.restrict() cannot name reserved PTC mode presentation transport "${RUN_CODE_NAME}"; restrict end-capability tools instead`)
  }
  const known = this.view(scope).restrictableNames
  const unknown = [...allow ?? [], ...deny ?? []].filter(name => !known.has(name))
  if (unknown.length > 0) {
    throw new Error(`tools.restrict() names unknown global tool${unknown.length > 1 ? 's' : ''} ${unknown.map(n => `"${n}"`).join(', ')}; known global tools: ${[...known].sort().join(', ') || '(none)'}`)
  }
  return this.layers.effect(
    this.ctx,
    layer => layer.restrictions.append(compiled),
    { label: 'tools.restrict()' },
  )
}
```

`ToolRestriction` 类型在 `contracts.ts:391-400`，明确写了边界：

```ts
/**
 * Per-scope filter over global tools. Restrictions intersect and do not affect
 * scoped registrations or the reserved PTC mode transport.
 */
export interface ToolRestriction {
  readonly allow?: readonly string[]
  readonly deny?: readonly string[]
}
```

所以：

1. `allow` 的语义是“保留列出的 **global** 工具，其余 global 工具不可见”，不是“只保留这个 agent 的全部工具”。
2. `allow` 和 `deny` 可以同时给，但至少给一个；两者都空会抛 `tools.restrict({}) is a no-op`。
3. `allow`/`deny` 里出现当前不可解析的 global 名称会抛错；`run_code` 是保留名，不能命名。
4. 必须在该 agent 的 `agentCtx` 上调用；在全局插件 context 上调用会抛 `requires a scoped context (agent.ctx)`。
5. 返回的是 `this.layers.effect` 的**精确 disposer**；不是只返回一个布尔值。

## A3 allow 白名单只保留 `bridge_context` 是否可行

`bridge_context` 的注册位置是 `D:\iT\dsh-im-bridge\index.js:11127-11135`：

```js
function registerContextTool(ctx){
  if(contextToolRegistered)return
  contextToolRegistered=true
  const tools=ctx.get('tools')
  if(!tools)return
  const stop=tools.register({name:'bridge_context', ...})
  contextTools.push({stop})
  if(typeof stop==='function')ctx.effect(()=>stop)
}
```

注册发生在插件 `ctx` 上，当前代码显示为 **global 工具**。因此 `allow: ['bridge_context']` 在名称校验层面可以通过；**但必须以 setup 时的实际定义表为准**，不能在 bridge 插件尚未注册时调用，否则 `restrict` 会以“unknown global tool”抛错（这正是 fail closed 的行为）。

`organ_memory_v2_*` 也走全局注册：`digital-life-core/index.ts:4620` 的 `ctx.tools.register(defineTool({...}))`；工具名前缀由 `life-organ.ts:133` 生成。因此它们在 allow 白名单下会被遮蔽，但**前提是它们走 global 注册、没有 agent-scope 自注册的同名/额外工具**。

## A4 restriction 是否只作用于当前 agent/session，而不是全局

`view()` 在 `dsh-tools/src/index.ts:199-227`：

```ts
private view(scope?: ScopeKey): ToolView {
  const layers = this.layers.chainLayers(scope)
  const own = this.layers.peek(scope)
  const inherited = new Map(this.layers.global.tools.entries())
  for (const layer of layers) {
    if (layer === own) continue
    for (const [name, registration] of layer.tools.entries()) inherited.set(name, registration)
  }
  const visible = new Map<string, ToolDefinition>()
  const registrations = new Map<string, ToolRegistration>()
  const knownNames = new Set<string>()
  const restrictableNames = new Set<string>()
  for (const [name, registration] of inherited) {
    knownNames.add(name)
    restrictableNames.add(name)
    if (layers.every(layer => layer.admits(name))) {
      visible.set(name, registration.definition)
      registrations.set(name, registration)
    }
  }
  if (own !== undefined) {
    for (const [name, registration] of own.tools.entries()) {
      knownNames.add(name)
      visible.set(name, registration.definition)
      registrations.set(name, registration)
    }
  }
  return { visible, registrations, knownNames, restrictableNames }
}
```

关键事实：

- `inherited` 才经过 `layers.every(layer => layer.admits(name))`；
- `own` 是当前 scope 自己 `register()` 的工具，**直接拼到 visible 后面，不经过 `admits`**；
- 所以 restriction 是“当前 agent scope 对继承 global/祖先工具的交集过滤”，不是全局工具表改写，也不能遮蔽当前 scope 的自注册工具。

`resolve()` 在 `dsh-tools/src/index.ts:264-297` 按 `agent` 求 view，并把结果冻结成 `ResolvedToolSet`；`ResolvedToolSet.view(scope)` 只对创建它的 agent 返回可见集合，dispose 后为空。`agent-loop` 每个 step 调用 `tools.resolve({ agent: this, ... })`，所以 restriction 是 agent scope 级、step 级重新解析的。

## A5 生效时机：setup 内安装，第一轮 prompt 之前生效

`dsh-agent/src/index.ts:102-114` 明确说明：

> “Everything registered through `agentCtx` (scoped tools, prompt sections/variables, `restrict()`, listeners, awaited child plugins) exists before `agent/created`, and the first prompt assembly. A setup throw/rejection ... rolls the scope back ...”

也就是说：

1. 在 `setup(agentCtx, agent)` 里调用 `restrict()`，会进入 agent scope 的 layer；
2. setup 完成后才发布 agent、才进入第一轮 prompt assembly；
3. setup 抛错会回滚 scope，restriction 不会泄漏到生产/下一个 agent；
4. `agent-loop` 每个 step 先 `resolve` 工具集，再 `systemPrompt.assemble`；restriction 在 `resolve` 时已经参与，所以第一轮模型就看不到被遮蔽的工具。

`agent-loop/src/agent.ts:148-149`：

```ts
this.scope = createScope(loopCtx, this)
this.ctx = this.scope.ctx
```

`agent.ts:298-300`：

```ts
const toolSet = await this.loopCtx.tools.resolve({ agent: this, modelSelection: selection, signal })
const assembly = await this.loopCtx.systemPrompt.assemble({ ...assembleContextFor(this, signal), modelSelection: selection, toolSet })
```

`agent.ts:315/320` 在 step 结束/异常时 `toolSet.dispose()`；restriction 本身仍由 agent scope 生命周期管理。

## A6 与 `tools.guard` 共存：guard 是独立、单调的拒绝层

`dsh-tools/src/index.ts:384-386`：

```ts
guard(guard: ToolGuard): () => void {
  return this.guards.effect(this.ctx, layer => layer.guards.push(guard))
}
```

`checkGuards()` 在 `index.ts:393-401` 按 global 与 agent 链上的 guard 顺序执行，返回第一个拒绝理由。`pipeline.ts:191-226` 的顺序是：

1. `tools/pre-execute` waterfall（可扩展 allow/deny/ask）；
2. 若为 `ask`，走审批；
3. 只有 `decision.kind === 'allow'` 时，才执行 `this.tools.checkGuards(exec)`；
4. guard 返回 denial 时，直接物化 `isError: true` 的最终结果，不进入 tool body。

`contracts.ts:402-410` 明确：

> “A monotonic execution guard evaluated after every `tools/pre-execute` listener and before the tool body. Returning a reason denies the call; returning `undefined` leaves it unchanged. Because guards have no allow result, listener ordering cannot turn a denial back into permission.”

因此 M1 的组合是：

- `restrict` 负责“模型看得到的工具表”；
- `guard` 负责“即使模型/上游硬发了一个被遮蔽或越界的调用，也在 body 前拒绝”；
- 两者可共存；guard 的 denial 不能被后续 pre-execute/execute 监听器改回允许。

## A7 dispose / cleanup 是否可靠

`restrict()` 返回 `this.layers.effect(...)` 的 disposer；`dsh-scope/src/store.ts:226-266` 的 `ScopedLayers.effect`：

- 根据 `scopeOf(ctx)` 决定 global 或 scoped layer；
- 用 `ctx.effect` 绑定生命周期；
- 返回精确 disposer；
- dispose 时执行 undo、删除空 layer、触发 `onChange`；
- 若 action 抛错，会撤销刚建的空 layer 再抛出。

`dsh-scope/src/index.ts:137-147` 的 `Scope.dispose()` 负责 quiesce 该 scope 的全部注册；agent scope 销毁时，scope 内 effect 一并清理。`dsh-agent` 文档也说明 setup 抛错/owner dispose 会回滚 scope。

结论：

- **显式清理可靠**：保存 `restrict()` 返回值，在测试 `finally` 调用；`guard()` 返回值同样保存并先于 restriction 清理。
- **隐含清理存在**：即使测试忘了调用，agent scope 销毁也会清理；但测试不能把“等 agent 销毁”当清理成功，必须在测试内验证表已恢复。
- **清理失败必须失败测试**：cleanup 后再次比较 `tools.definitions(agent)` 与基线；不一致即抛测试失败。`ScopedLayers.effect` 的 undo/onChange 若抛错，测试应记录 `cleanup_failed` 并终止，不得继续下一轮。

## A8 接口失效时能否 fail closed

能，且 M1 候选已按 fail closed 设计：

| 失效点 | 行为 |
|---|---|
| `tools.restrict` 不存在 | M1 在安装前检查，直接抛 `R1_TEST_HARNESS_FAILED`；不发明替代 API |
| 全局 context 调用 `restrict` | DSH 自带抛错；M1 只在 `agentCtx` 调用 |
| `allow` 名单含未知 global 名 | DSH 自带抛错；M1 先确认 `bridge_context` 在实际定义表中 |
| `bridge_context` 不在定义表 | M1 抛错；测试不开始 |
| restriction 后定义表不是恰好 `['bridge_context']` | M1 清理并抛错 |
| 最终 `systemPrompt.assemble` 的模型工具表不是恰好 `['bridge_context']` | M1 清理并抛错（可捕获 PTC 模式 `run_code` 的情况） |
| `tools.guard` 不存在 | M1 抛错；不会只靠 prompt |
| `tools/change` 后表变化/定义身份变化 | M1 设置 violation，guard 拒绝所有后续调用 |
| 清理后表未恢复 | M1 抛 `cleanup_failed`，测试不得判通过 |
| `systemPrompt.assemble` 不可用 | M1 抛错，因为“工具表无法验证” |

## A9 其他绕过入口（必须让龙娘审查）

| 入口 | 是否被 `allow` 遮蔽 | 说明 / M1 处理 |
|---|---|---|
| 当前 agent scope `register()` 的工具 | **否** | `view()` 的 `own` 不经过 `admits`；M1 断言定义表恰好只有 `bridge_context`，并在 `tools/change` 后 fail closed |
| agent scope 自注册同名 `bridge_context` | **否**（同层同名会冲突/遮蔽） | M1 记录 `tools.get()` 的定义身份；`tools/change` 后身份变化即 violation |
| PTC 保留 `run_code` | **否** | `ToolRestriction` 明确“不影响 reserved PTC mode transport”；M1 用实际 `systemPrompt.assemble` 工具表校验，PTC 下会看到 `run_code` 而不是 `bridge_context`，直接失败 |
| `tools/pre-execute` 监听器 | 不是“绕过”，是前置门禁 | restrict 先隐藏；guard 在其后；pre-execute 的 allow 不能把 guard denial 改回允许 |
| `tools/execute` 包装器 | 不是工具表入口 | 它只能包装已进入 dispatch 的调用；被 restrict 隐藏的工具在 `executable` 阶段已是 UNKNOWN_TOOL |
| 直接 `tools.execute` 调用方 | 不能直接执行已隐藏的 global | `ToolsService.execute` 通过 `get`/`executable` 和当前 scope 求值；restricted-away 的 global 返回 undefined |
| 自定义 `ToolExecutor` | 可绕过 registry | 这是同进程受信插件能力，不是工具表 API 漏洞；M1 断言实际模型工具表，测试 profile 不应换 executor |
| `systemPrompt.tools` 提供者注入 schema | 可伪造“看起来可见”的 schema | 模型硬发该名字时，registry 的 `executable` 仍会 UNKNOWN_TOOL；但若伪造的是 `bridge_context` 同名 schema/描述，需靠定义身份与 guard 参数校验兜底 |

## A10 运行时代码一致性

`dsh-tools/lib/index.js` 是 app.asar 实际运行的代码，不是只读 TS。其 `restrict` 实现与 `src/index.ts` 同构；`view` 的 `own` 直接拼接在 `candidates.push(...own)`，同样不经过 `admits`。因此上面的边界不是“TS 源文件推测”，而是实际运行代码的结构。

## A11 未做与不能声称的事

- 未运行 `restrict`/`guard` 的真实 DSH 进程；本报告只做源码核实。
- 未重跑 R1 专项测试；未启动/重启 DSH 或小鱼。
- 未调用任何真实记忆工具；未读取无关私人记忆正文。
- 未修改任何生产源码/配置/system prompt/记忆。
- 未把 `resources\version` 的 Electron 版本当成 DSH 产品版本。
