# SOURCE_EVIDENCE

本文件记录 A 项所依赖的 DSH/Cordis 源码证据。所有读取都是只读；没有启动 DSH，没有修改生产源码或配置。

## 0. 版本与安装包指纹

| 项目 | 值 |
|---|---|
| DSH 产品版本 | `0.2.2-rc.5` |
| 安装包 | `%LOCALAPPDATA%\Programs\DeepSeek Harness\resources\app.asar` |
| 安装包大小 | 209,083,008 B |
| 安装包 SHA256 | `5EC8ACD9E72B93B6680C953C1BE44A729FD3A5170E472E8025690A1713D20F69` |
| 运行时清单 | `D:\iT\dsh-home\dsh-runtimes\dsh-primary-runtime\runtime.json` |
| 运行时清单 SHA256 | `67EB75D68A29871E04E245346351E89224C86D0D0D5298984F9A9DE519C074F6` |
| desktopVersion / node | `0.2.2-rc.5` / `24.21.0` |

源码行号来自已安装 npm 包 `@deepseek-ai/dsh-tools`、`@deepseek-ai/dsh-scope`、`@deepseek-ai/cordis` 的 `src/*.ts`，目录：

```text
D:\iT\r1-m1-m2-m3-review-20261201\tooling-restore\node_modules\@deepseek-ai\
```

这些包版本与 `app.asar` 内的 `@deepseek-ai/dsh-* 0.2.2-rc.5` 对齐；app.asar 本体哈希已单独记录。行号只对应该目录下的源码文件，不对 asar 内压缩偏移。

## 1. `tools/change` 发布点没有 Agent/scope 参数

文件：`dsh-tools\src\index.ts`

```ts
 99: export class ToolsService extends Service {
100:   static inject = ['systemPrompt']
...
106:   private readonly layers = new ScopedLayers(scope => new ToolLayer(scope), () => { this.ctx.emit('tools/change') })
```

结论：

- `createLayer` 接收 `scope`，但变更回调只写 `() => { this.ctx.emit('tools/change') }`。
- `emit('tools/change')` 没有传 `thisArg`，没有 Agent/session/scope 参数。

## 2. 任何层变更都调用同一个 `onChange`

文件：`dsh-scope\src\store.ts`

```ts
159: export class ScopedLayers<L extends ScopeLayer> {
...
165:   constructor(
166:     private readonly createLayer: (scope: ScopeKey | undefined) => L,
167:     private readonly onChange: () => void,
168:   ) {
...
226:   effect(
227:     ctx: Context,
228:     action: (layer: L) => () => void,
229:     options: { label: string; notify?: boolean },
230:   ): () => void {
231:     const scope = scopeOf(ctx)
232:     const notify = options.notify ?? true
...
257:       yield () => {
258:         undo()
259:         if (scope !== undefined && layer.isEmpty()) this.scoped.delete(scope)
260:         if (notify) this.onChange()
261:       }
262:       if (notify) this.onChange()
263:     }.bind(this), options.label)
```

结论：

- `scope` 只在 `effect()` 内部用于选择 layer；`onChange()` 不接收它。
- 全局层和任意 scoped 层的变更都调用同一个 `onChange`。
- 因此 `tools/change` 事件本身无法告诉 listener “哪个 scope/Agent 变了”。

## 3. Cordis `emit` 不按 Agent 过滤

文件：`cordis\src\events.ts`

```ts
162:   private _resolve(type: string, args: any[]) {
163:     const thisArg = typeof args[0] === 'object' || typeof args[0] === 'function' ? args.shift() : null
164:     const name: string | symbol = args.shift()
...
168:     const filter = thisArg?.[Context.filter]
169:     return [thisArg, (this._hooks[name] || [])
170:       .filter(hook => hook.global || !filter || filter.call(thisArg, hook.ctx)).map(hook => hook.callback)] as const
171:   }
...
203:   emit(...args: any[]) {
204:     const [thisArg, callbacks] = this._resolve('emit', args)
205:     for (const callback of callbacks) Reflect.apply(callback, thisArg, args)
206:   }
```

结论：

- `_resolve` 只有在传入 `thisArg` 时才取 `Context.filter`。
- `ToolsService` 调用 `this.ctx.emit('tools/change')` 时没有 `thisArg`，所以 `filter` 为 `undefined`，`filter` 条件短路为真。
- `emit` 对 `callbacks` 全部执行；没有 Agent/session 匹配。

## 4. `ctx.on()` 注册没有 Agent 作用域

文件：`cordis\src\events.ts`

```ts
294:   on(name: string | symbol, listener: (...args: any) => any, options?: boolean | EventOptions) {
...
299:     // handle special events
300:     this.ctx.fiber.assertActive()
301:     listener = this.ctx.reflect.bind(listener)
302:     const result = this.bail(this.ctx, 'internal/listener', name, listener, options)
303:     if (result) return result
304: 
305:     const label = `ctx.on(${typeof name === 'string' ? JSON.stringify(name) : name.toString()})`
306:     return this.register(label, name, listener, options)
307:   }
```

结论：`ctx.on('tools/change', listener)` 只按事件名注册，不按 Agent 注册；所有活着的 listener 都会收到全局广播。

## 5. 公开 API 无法证明注册来源

已有 A2 证据（`A2_DSH_TOOL_SOURCE_PROVENANCE.md`）已记录：

- `tools.get(name, scope)` 返回“将执行的 definition”，不返回 registration layer/origin；
- `definitions()` 返回可见定义，不返回 `ToolRegistration`；
- `view()` 在 d.ts 中是 `private`，不能作为稳定公开 API；
- 因此 M1 只能用“global view 与 agent view 返回同一个 definition 对象”做辅助校验，不能证明 scoped 层不存在。

本轮 A 项不依赖 `view().registrations`，也不把私有 API 当证据。

## 6. 候选修订对应的源码位置

文件：`candidates\m1-test-tool-allowlist.ts`

| 行号 | 内容 |
|---|---|
| 407 | `verifyToolTable?: (() => readonly string[]) | undefined` |
| 419 | `createR1TestGuard()` |
| 555-600 | guard 内每次调用前复读、变化/抛错/正常三条路径 |
| 924 | 安装时 `verifyToolTable: () => toolNames(agentCtx, agent)` |
| 1207 | `onChange` 只重读当前 Agent 表 |
| 1225 | `authorization/table_change_observed` 记录 |

文件：`candidates\m2-test-authorization-prompt.ts`

| 行号 | 内容 |
|---|---|
| 54 | `safeMessage()` |
| 184 | `disposeState` |
| 313-323 | 安装 catch 的清理与 `cleanupConfirmed` |
| 342 | `prompt/cleanup_unknown` |
| 350 | `prompt/audit_failed` |
| 360 | 原始错误元数据 `r1PromptInstallFailure` |

文件：`candidates\m3-test-session-audit.ts`

| 行号 | 内容 |
|---|---|
| 206-208 | `startFailure`、`disposeFailure`、`auditWriteFailures` |
| 293-345 | start 注册、`started=true`、回滚、start-failure 记录 |
| 348-360 | `auditFailures()`、`recordsSnapshot()`、`listenerState()` |
| 409-441 | `recordSafely` 与 `audit/write_failed` |
| 805 | 审计写入失败使 summary 失效 |
| 857-861 | summary 新字段 |
| 896-919 | dispose 失败记录与重复 dispose 拒绝 |

## 7. 证据边界

- 以上是静态源码证据，不是真实 DSH 运行时事件抓包。
- 没有启动 DSH，没有注册真实 listener，没有触发真实 `tools/change`。
- 真实事件投递顺序、异常隔离、listener 执行顺序、`tools.get()` 视图一致性均未实测。
- 因此 A 项只能写成“功能上 fail closed，来源不可归因”，不能写成“事件级隔离已完成”。

