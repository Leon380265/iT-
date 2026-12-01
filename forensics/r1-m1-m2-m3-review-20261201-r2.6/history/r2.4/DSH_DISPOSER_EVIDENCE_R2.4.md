# DSH 0.2.2-rc.5 disposer 契约证据（R2.4 沿用 R2.3）

生成：2026-12-02（本地 Windows，`D:\iT`）
对象：已安装的公开 npm 包；不是生产运行验证，不启动 DSH，不加载真实 Agent。

> R2.4 没有新增 DSH 源码勘察；本文件沿用 R2.3 的公开类型与已安装源码证据，仅作为 R2.4 disposer 语义的背景。R2.4 的新增测试全部是 fake，不据此声称真实 DSH disposer 已验证。

## 1. 版本与文件指纹

| 包 | 版本 |
|---|---|
| `@deepseek-ai/dsh-tools` | `0.2.2-rc.5` |
| `@deepseek-ai/dsh-scope` | `0.2.2-rc.5` |
| `@deepseek-ai/dsh-agent` | `0.2.2-rc.5` |
| `@deepseek-ai/cordis` | `4.1.0` |

| 文件（相对 `tooling/node_modules/@deepseek-ai/`） | 字节 | 行数 | SHA256 |
|---|---:|---:|---|
| `dsh-tools/src/index.ts` | 18,334 | 412 | `5D95D7F47781BA001A0116FEB61A87BF436F2CA587C01FB4CE517258710B7537` |
| `dsh-tools/lib/types/index.d.ts` | 7,829 | 151 | 见 R2.3 包内说明 |
| `dsh-scope/src/store.ts` | 8,013 | 267 | `E2F6C98E271CBAE483393CCD1E5212A255DEF165A8A591D308EFBD827AF67278` |
| `dsh-scope/lib/types/store.d.ts` | 未单列 | 未单列 | 见 R2.3 包内说明 |
| `cordis/src/events.ts` | 16,163 | 371 | `A464C843822DA4EB31A8D998C5E2216A817B8A7DFEACB6E1AAB7F830E7320D6B` |
| `cordis/lib/types/events.d.ts` | 12,197 | 未单列 | 见 R2.3 包内说明 |
| `cordis/src/fiber.ts` | 28,013 | 820 | `B64C3A97F15F0381479DCF3D25965E56DC4CECFA4A0881FC055A49F65B9945DF` |
| `cordis/lib/types/fiber.d.ts` | 9,648 | 未单列 | 见 R2.3 包内说明 |

## 2. `tools.restrict()` / `tools.guard()`

**公开声明（sync）。**

`dsh-tools/lib/types/index.d.ts`：

```ts
// line 58
restrict(filter: ToolRestriction): () => void;

// line 136
guard(guard: ToolGuard): () => void;
```

`dsh-tools/src/index.ts`：

```ts
// line 160: @returns the exact disposer that lifts this restriction.
// line 162
restrict(filter: ToolRestriction): () => void

// line 382: @returns the effect disposer that removes this guard.
// line 384
guard(guard: ToolGuard): () => void
```

**实现并不是自己新建同步函数，而是转发 Cordis effect。**

`dsh-tools/src/index.ts`：

```ts
// lines 184-188
return this.layers.effect(
  this.ctx,
  layer => layer.restrictions.append(compiled),
  { label: 'tools.restrict()' },
)

// lines 384-386
guard(guard: ToolGuard): () => void {
  return this.guards.effect(this.ctx, layer => layer.guards.append(guard), { label: 'tools.guard()' })
}
```

`dsh-scope/src/store.ts`：

```ts
// lines 224-230
// @returns the exact disposer returned by `ctx.effect()`.
effect(
  ctx: Context,
  action: (layer: L) => () => void,
  options: { label: string; notify?: boolean },
): () => void {
...
// lines 233-265
const dispose = ctx.effect(function* (this: ScopedLayers<L>) {
  ...
}.bind(this), options.label)
// oxlint-disable-next-line typescript/no-misused-promises -- exact synchronous
// disposer preserves Cordis effect identity
return dispose
```

`dsh-scope/lib/types/store.d.ts` 同样声明 `(): () => void`（line 144），但注释写明“returns the exact disposer returned by `ctx.effect()`”（line 139）。

**结论：** `restrict`/`guard` 的公开签名是同步 `() => void`，但返回对象是 Cordis effect disposer；Cordis 的 effect disposer 类型本身允许 `Promise<void>`（见第 4 节）。不能仅凭 `() => void` 断言运行时永远同步返回 `undefined`；R2.3 对 Promise 做防御性等待是必要的。

## 3. `agentCtx.on('tools/change')`

`dsh-tools/src/events.ts` 把 `tools/change` 注册进 Cordis 的 `Events`：

```ts
// line 56
'tools/change'(): void
```

`cordis/lib/types/events.d.ts` 对 `Context.on` 的定时事件签名：

```ts
// line 88
on<K extends keyof Events>(name: K, listener: Events[K], options?: boolean | EventOptions): () => boolean;
```

实现路径：

```ts
// cordis/src/events.ts lines 294-306
on(name: string | symbol, listener: (...args: any) => any, options?: boolean | EventOptions) {
  ...
  const label = `ctx.on(${...})`
  return this.register(label, name, listener, options)
}

// lines 263-269
private register(label: string, name: string | symbol, callback: any, options: EventOptions): () => void {
  const method = options.prepend ? 'unshift' : 'push'
  return this.ctx.fiber.effect(() => {
    const hooks = this._hooks[name] ??= []
    hooks[method]({ ctx: this.ctx, callback, ...options })
    return () => this.unregister(name, callback)
  }, label)
}
```

**结论：**

- 公开类型把 `on` 的 disposer 写成 `() => boolean`，文档解释为“移除监听器；若仍在注册则返回 true”。
- 实现实际返回的是 `ctx.fiber.effect(...)` 的 disposer；监听器移除动作本身是同步的，但 disposer 由 Cordis effect 包装，公开类型没有完整表达 effect disposer 可能返回 `Promise` 的事实。
- R2.3 只依赖“返回值是函数才当作 disposer”，并对该函数返回值做同步/Promise 双路径处理；不假设它一定返回 boolean，也不假设它一定同步。

## 4. Cordis effect disposer 的类型依据

`cordis/lib/types/fiber.d.ts`：

```ts
// lines 32-34
interface AsyncDisposable<T extends Awaitable<void> = Awaitable<void>> extends PromiseLike<() => T> {
  (): T;
}

// line 41
export type Disposable<T = any> = () => T;

// lines 161-163
effect(execute: () => SyncEffect, label?: string): Disposable<Promise<void>>;
/** Same as above for async effects; the disposer is also awaitable. */
effect(execute: () => Effect, label?: string): AsyncDisposable<Promise<void>>;
```

`cordis/src/fiber.ts`：

```ts
// lines 421-423
effect(execute: () => SyncEffect, label?: string): Disposable<Promise<void>>
effect(execute: () => Effect, label?: string): AsyncDisposable<Promise<void>>
effect(execute: () => Effect, label = 'anonymous'): any {

// lines 433-447
const dispose = () => {
  if (disposing) return disposalTask
  disposing = true
  let task!: void | Promise<void>
  for (const disposable of disposables.splice(0).reverse()) {
    if (task) {
      task = task.then(() => runDisposable(disposable))
    } else {
      const result = runDisposable(disposable)
      if (isObject(result) && 'then' in result) {
        task = result as any
      }
    }
  }
  return disposalTask = task
}

// lines 510-520
const wrapper = defineProperty(() => {
  ...
  return finalizeDisposal(() => {
    if (executing) return disposeAfter(waitForSetup())
    return task ? disposeAfter(task) : dispose()
  })
}, symbols.effect, meta) as AsyncDisposable
```

**结论：** Cordis 的 effect disposer 明确允许同步与异步清理，且调用方应等待其返回值；`dsh-tools` 的 `() => void` 是公开类型简化，不构成“真实 disposer 全部同步”的证明。

## 5. R2.3 实现对应的保守处理

| 情况 | R2.3 处理 |
|---|---|
| disposer 同步返回 `undefined`/其他非失败值 | 标记 `disposed`，资源 Active=false |
| disposer 返回 thenable / Promise | `await` 后判断；未完成时保持 `disposing`、Active=true |
| Promise resolve `false` 或 `{ok:false}`/`{success:false}`/`{disposed:false}` | `dispose_failed`，Active=true |
| Promise reject / 同步抛异常 | `dispose_failed` + `throw` 错误类别，继续清理其他资源 |
| disposer 缺失/非函数 | `dispose_unknown`，Active=true |
| 资源从未尝试 | `not_attempted`，Active=false |
| 清理 Promise 长期不 settle | 保持 `disposing`/Active；不加隐藏超时，避免把未知释放误报为成功 |

## 6. 不能声称

- 不能声称真实 DSH 的全部 disposer 已实测为同步或异步；本证据只来自安装包源码/类型声明与 fake 离线测试。
- 不能声称 `agentCtx.on` 的真实运行时返回值已经在真实 DSH 中观测；本包未启动 DSH。
- 不能声称 `dsh-tools` 的 `() => void` 声明错误；它只是没有表达底层 Cordis effect 的完整 awaitable 语义。
