# R2.6 REV2 终审发现

- 版本：2026-12-02
- 对象：`forensics/r2.6-rev2-review-20261202` 六份 REV2 文件
- 性质：静态审查，未执行真实 DSH / Agent / mock / 工具
- 结论：**不能签字为“无窗口、全隔离”；存在 3 个阻塞项和 4 个失败路径缺口**

## 0. 七个问题的结论

| 编号 | 问题 | 结论 |
|---|---|---|
| 1 | M1 安装期间的审计事件是否会丢失？ | **正常路径不会丢；审计失败会中止安装，不是静默丢失。** |
| 2 | M3 listener 启动前是否存在无法审计的关键阶段？ | **存在：`session/created` 和 setup 前置阶段早于 M3 监听；M1/M2 自身安装审计不受影响。** |
| 3 | `tools/change` 是否保证在工具注册返回前完成通知？ | **是，同步调用完成；但它是全局广播，不带 Agent 作用域。** |
| 4 | T6-D 是否真正排除了注册变化与工具执行之间的竞争窗口？ | **在“register 返回后再发起调用”这个定义下成立；作为“绝对无窗口”不成立。** |
| 5 | N1 是否覆盖全部子进程及其网络出口？ | **没有。N1 只是设计约束，当前没有实现、没有运行时枚举、没有防火墙规则证据。** |
| 6 | REV2 测试副本是否与原始 R2.6 候选代码严格分离？ | **尚未成立：沙箱里没有测试副本，只有六份方案和校验文件。** |
| 7 | 每个失败路径是否都有明确的资源释放和 fail-closed 行为？ | **不是每个。M1 较完整，M2、M3 存在明确的释放/审计缺口。** |

---

## 1. M1 安装期间的审计事件不会因 M3 listener 晚启动而丢失

M1 的安装审计走直接 sink，不是 `session/event`：

```ts
// D:\iT\r1-m1-m2-m3-review-20261201-r2.6\candidates\m1-test-tool-allowlist.ts
782  const strictInstallAudit = async (
783    event: Record<string, unknown>,
784    phase: string,
785  ): Promise<void> => {
786    try {
787      const result = audit.record(event) as unknown
788      if (isThenable(result)) {
789        await Promise.resolve(result)
790      }
791    } catch (error) {
792      const descriptor = safeErrorDescriptor(error)
793      recordAuditFailure(installAuditFailures, 'record', phase, error)
794      throw new R1TestHarnessFailure(
795        'R1 audit write failed during install; refusing to continue: ' + descriptor.text,
...
803      )
804    }
805  }
```

M1 安装过程中实际调用 sink 的位置：

| 行 | 动作 |
|---:|---|
| 808 | `await strictInstallAudit({ type: 'authorization/identity', ... })` |
| 822 | `await strictInstallAudit({ type: 'authorization/source-check', ... })` |
| 930 | `strictSetAuthorization(phase)`，内部 `audit.setAuthorization(stateView)` |
| 944 | `safeSetAuthorization('install-initial')` |
| 1037 | `strictSetAuthorization('install-restriction')` |
| 1069 | `strictSetAuthorization('install-guard')` |
| 1218 | `strictSetAuthorization('install-listener')` |
| 1220 | `await strictInstallAudit({ type: 'authorization/install', ... })` |

`R1TestAudit.record()` 是同步 `appendFileSync`：

```ts
// D:\iT\r1-m1-m2-m3-review-20261201-r2.6\candidates\m3-test-session-audit.ts
315  record(event: Record<string, unknown>): void {
316    if (this.disposed) return
317    const stamped = {
318      schemaVersion: 2,
319      at: new Date().toISOString(),
320      ...event,
321    }
322    this.records.push(stamped)
323    appendFileSync(this.auditPath, JSON.stringify(stamped) + '\n', 'utf8')
324  }
```

结论：

- 正常路径下，M1 的 `identity`、`source-check`、`install` 事件会直接写入审计文件，不依赖 M3 的 session listener。
- 如果 sink 抛错、路径不可写、或返回 rejecting thenable，`strictInstallAudit` 会抛 `R1TestHarnessFailure`，安装失败并进入回滚；不会出现“审计没写成但安装继续”的静默丢失。
- 但 `R1TestAudit.record()` 在 `disposed` 后直接 `return`，所以如果 sink 在 M1 安装期间被提前 dispose，后续事件会静默消失。当前 setup 顺序没有这种情况，但需要作为前置断言。

---

## 2. M3 listener 启动前存在真实的时间缺口

DSH 的真实顺序是：先创建 session、进入 session store、发出 `session/created`，然后才执行 `setup`：

```ts
// C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\resources\app.asar
// 逻辑路径：dsh/node_modules/@deepseek-ai/dsh-agent-loop/src/index.ts
627  detachSession = agent.ctx.sessions.enter(session)
628  agent.ctx.sessions.announce(session)
629  assertLive()
630  const setupCommit = await raceAbort(setup?.(agent.ctx, agent), abort.signal, id)
631  assertLive()
632  setupCommit?.commit()
633  assertLive()
636  detachAgent = loopCtx.agents.enter(agent)
637  await loopCtx.agents.announce(agent, source, abort.signal)
```

REV2 的 setup 顺序是：

1. 挂空 preset；
2. 构造 M3 sink；
3. 安装 M1；
4. 安装 M2；
5. 才执行 `audit.start()`。

M3 的 `start()`：

```ts
// m3-test-session-audit.ts
277  start(): void {
278    if (this.started) return
279    assertR1TestEnvironment()
280    const ctx = this.agentCtx as unknown as { on?: ... }
281    if (typeof ctx.on !== 'function') {
282      throw new Error('R1 M3 refused to run: agentCtx.on(session/event) is unavailable')
283    }
284    this.started = true
285    this.off = ctx.on('session/event', (_session, event) => {
286      this.handle(event)
287    })
288  }
```

结论：

- `session/created` 一定发生在 M3 listener 启动之前，M3 看不到。
- setup 内部从 `sessions.announce(session)` 到 `audit.start()` 之间的 session 事件，也不会进入 M3 审计。
- M1/M2 的安装审计走直接 sink，所以“授权安装事件”没丢；丢的是 **session 生命周期事件**。
- 首次 prompt 之前的 `system/message` 仍能被 M3 看到，因为 M3 在 `ctx.agents.create` 返回前启动。

如果龙娘要求“从 session 创建开始，所有关键阶段都可审计”，REV2 不满足；如果只要求“首次 prompt 和授权安装可审计”，则基本满足，但必须把 `session/created` 的缺口写成残余风险。

---

## 3. `tools/change` 在注册返回前同步通知，但通知是全局广播

源码链：

```ts
// dsh/node_modules/@deepseek-ai/dsh-tools/src/index.ts
106  private readonly layers = new ScopedLayers(
       scope => new ToolLayer(scope),
       () => { this.ctx.emit('tools/change') },
     )

128  register(definition, options = {}): () => void {
...
148    return this.layers.effect(
149      this.ctx,
150      layer => layer.tools.insert(name, { definition, when: options.when }),
151      { label: 'tools.register()' },
152    )
153  }
```

```ts
// dsh/node_modules/@deepseek-ai/dsh-scope/src/store.ts
225  effect(ctx, action, options): () => void {
232    const dispose = ctx.effect(function* (this: ScopedLayers<L>) {
...
248      let undo: () => void
249      try {
250        undo = action(layer)
...
256      yield () => {
257        undo()
...
259        if (notify) this.onChange()
260      }
261      if (notify) this.onChange()
262    }.bind(this), options.label)
```

Cordis 的 `ctx.effect` 对 generator 是同步消费的：

```ts
// dsh/node_modules/@deepseek-ai/cordis/src/fiber.ts
362  private _execute<T>(runner: EffectRunner<T>) {
...
372      const effect: Effect = runner.execute.call(this)
...
381      } else if (Symbol.iterator in effect) {
...
           const iter = effect[Symbol.iterator]()
           while (true) {
             const result = iter.next()
             safeCollect(result.value)
             if (result.done) return
           }
```

`emit` 也是同步广播：

```ts
// dsh/node_modules/@deepseek-ai/cordis/src/events.ts
203  emit(...args: any[]) {
204    const [thisArg, callbacks] = this._resolve('emit', args)
205    for (const callback of callbacks) Reflect.apply(callback, thisArg, args)
206  }
```

`_resolve` 只有在 `thisArg` 带 `Context.filter` 时才过滤：

```ts
// dsh/node_modules/@deepseek-ai/cordis/src/events.ts
162  private _resolve(type: string, args: any[]) {
163    const thisArg = typeof args[0] === 'object' || typeof args[0] === 'function' ? args.shift() : null
164    const name: string | symbol = args.shift()
...
168    const filter = thisArg?.[Context.filter]
169    return [thisArg, (this._hooks[name] || [])
170      .filter(hook => hook.global || !filter || filter.call(thisArg, hook.ctx)).map(hook => hook.callback)] as const
171  }
```

`tools/change` 的 emit 没有传 `thisArg`，第一参数是字符串 `'tools/change'`，因此 `thisArg` 为 `null`，`filter` 为 `undefined`，所有 listener 都会被调用。

M1 的 `onChange` 在 `state.violation` 设置之后再写审计：

```ts
// m1-test-tool-allowlist.ts
1143  const onChange = (): void => {
1144    try {
1145      const current = toolNames(agentCtx, agent)
1146      if (!sameNames(current, [R1_TEST_ALLOWED])) {
1147        // Set the irreversible violation before any audit attempt.
1148        state.violation = 'tool table changed after allowlist: ' + current.join(',')
1149        safeChangeRecord(
1150          { type: 'authorization/table_violation', detail: state.violation },
1151          'tools-change-table-violation',
1152        )
1153        return
1154      }
```

结论：

- `tools.register()` 返回前，`onChange` 已经同步执行，M1 的 violation 已经同步设置。
- 但 `tools/change` 没有 payload、没有 agent id、没有作用域。`agentCtx.on('tools/change', onChange)` 实际会收到其他 Agent 的 `tools.register` / `tools.restrict` 变化。
- 方向上是 fail-closed，不会漏拒绝；但 T6-C 的“事件作用域为测试 Agent，不是全局误投递”不成立；T8 两 Agent 场景也会被跨 Agent 的粘性 violation 污染。

---

## 4. T6-D 只在“注册返回后再调用”这一种顺序下关闭了窗口

T6-D 的定义是：

> 注册调用返回后，不等待 `whenIdle()`、不等待下一轮事件循环、不等待定时器，直接发起工具调用。

在这个定义下，顺序是：

1. `register()` 同步执行 `action(layer)` 插入工具；
2. 同步执行 `onChange()`；
3. `emit` 同步调用 M1 `onChange`；
4. M1 先设置 `state.violation`；
5. `register()` 才返回；
6. 调用进入 `prepare()`，在 approval 之后执行 `checkGuards()`；
7. `checkGuards()` 看到 `state.violation`，在 `dispatchToolBody()` 之前返回 denial。

流水线位置：

```ts
// dsh/node_modules/@deepseek-ai/dsh-tools/src/pipeline.ts
191  async prepare(input) {
...
200      const gate = await this.ctx.waterfall(
201        carrier, 'tools/pre-execute', exec,
202        () => Promise.resolve<PreToolDecision>({ kind: 'allow' }),
203      )
204      const askResolution = gate.kind === 'ask'
205        ? await this.serviceAsk(exec, gate)
206        : { decision: gate, approvalCancelled: false }
...
214      const denial = decision.kind === 'allow' ? this.tools.checkGuards(exec) : decision
215      if (denial !== undefined) {
...
230      return { kind: 'dispatch', exec }
```

所以，**T6-D 的这个顺序没有窗口**。

但不能把它写成“绝对排除了注册变化与工具执行之间的竞争窗口”，原因有三：

1. **在途调用**：如果一个调用已经通过 `checkGuards()`、返回 `{ kind: 'dispatch' }`，但在 `dispatchToolBody()` 之前发生了注册变化，guard 不会重新检查。`prepare()` 和 `dispatch()` 是两个异步阶段，存在微任务边界。
2. **全局广播**：`tools/change` 会把其他 Agent 的变化也送进 M1，导致跨 Agent 的粘性 violation；这是误报，不是漏报，但 T6-C 的作用域断言不成立。
3. **异步 listener**：`emit` 不等待 listener 返回的 Promise。M1 的 `onChange` 是同步的，所以 M1 安全；但任何异步 observer 的“完成”不能由 `register()` 返回保证。

结论应写成：

> T6-D 的“register 返回后立即调用”场景通过；REV2 不能声称对所有在途调用也不存在竞争窗口。

---

## 5. N1 没有覆盖全部子进程，也没有当前可验证证据

N1 的设计条件：

```text
// R2.6_NETWORK_ISOLATION_DESIGN.md
44  - 使用 sandbox 专用 Node/DSH 运行时副本，路径必须在 D:\iT\r2.6-real-env-sandbox\runtime\ 下
45  - 测试进程树中的所有可执行文件（根进程与所有子进程）必须来自该 sandbox runtime 副本
54  Block：program = <sandbox runtime exe>，direction = outbound，protocol = any，remote = any
55  Allow：program = <sandbox runtime exe>，direction = outbound，protocol = TCP，remote = 127.0.0.1，remotePort = <mockPort>
56  Allow：program = <sandbox runtime exe>，direction = outbound，protocol = TCP，remote = ::1，remotePort = <mockPort>
```

当前事实：

- `D:\iT\r2.6-real-env-sandbox\runtime` 不存在；
- 没有 sandbox runtime 副本；
- 没有防火墙规则 GUID、没有 per-program 规则；
- 没有测试进程树 PID 枚举；
- 没有 canary 结果；
- 没有 `Get-NetTCPConnection` 前后快照；
- 没有 mock LLM 端口。

因此：

- **不能确认 N1 覆盖全部子进程；当前 N1 不成立。**
- 即使将来实现了，N1 仍然依赖“所有子进程 exe 都来自 sandbox runtime”这个运行时事实；设计里只是要求，不是强制机制。
- 只要某个子进程拉起了系统 exe、生产 Node、`rundll32`、代理或 DNS 组件，per-program 规则就不一定覆盖它。
- Windows 防火墙对 loopback 的行为也没有被证明，设计文档自己写了“无法证明则 N1 不成立”。

N0 的隔离强度更高：无网络适配器的独立 VM/Windows Sandbox，DSH + mock 全在内部。但 N0 同样没有创建、没有执行、没有网络快照，所以目前只是纸面方案。

---

## 6. REV2 测试副本与原始候选代码尚未形成严格分离

当前事实：

- 原始候选仍在 `D:\iT\r1-m1-m2-m3-review-20261201-r2.6`，本轮只读，没有写入。
- `D:\iT\r2.6-real-env-sandbox` 里没有 `candidates`、没有 `runtime`、没有 `home`、没有 `evidence`。
- 只有六份方案和一份 `SHA256SUMS_REV2.txt`。

所以“测试副本只改 `R1_TEST_AUDIT_ROOT`”目前只是设计约束，不是已实现的文件状态。严格分离没有成立，因为测试副本本身还不存在。若龙娘要求“先看到测试副本与原始候选的逐文件差异”，REV2 目前交不出这份证据。

原始常量仍是：

```ts
// r1-test-constants.ts
61  export const R1_TEST_AUDIT_ROOT = 'D:\\iT\\r1-m1-m2-m3-review-20261201\\evidence\\runtime-audit'
```

REV2 要求只在测试副本中改为：

```text
D:\iT\r2.6-real-env-sandbox\evidence\runtime-audit
```

但当前没有测试副本，也没有修改后的常量文件，因此这条要求尚未被证明。

---

## 7. 失败路径的资源释放与 fail-closed 并不完整

| 组件 | 已有行为 | 缺口 |
|---|---|---|
| M1 | restriction → guard → listener 逆序回滚；`dispose_unknown`/`partial_failure` 会抛错；guard 在 audit 失败时拒绝 | 如果 `setup` 抛错，是否一定调用 `M1.dispose()` 取决于外层驱动；DSH scope 回滚会释放 Cordis effects，但 M1 自己的 rollback 审计不一定被写入 |
| M2 | `catch` 中 `dispose()`，然后记录 `prompt/install_failed` | `audit.record` 在 catch 中没有 try/catch；它抛错会覆盖原始错误。`disposeSection?.()` 抛错被吞掉，没有 `dispose_unknown` 状态 |
| M3 | `dispose()` 执行 `off()`；`finish()` 写 summary | `start()` 先设 `started = true`，再 `ctx.on`；`ctx.on` 抛错会留下“已 started、实际无 listener”的部分状态。`record()` 抛错会从 session listener 冒泡；`disposed` 后 `record()` 静默 return，晚到的 summary 会丢 |
| 网络/cleanup | 设计有 C1-C7 | 没有执行，没有 PID/端口/哈希快照，不能声称已验证 |

M2 的具体问题：

```ts
// m2-test-authorization-prompt.ts
297  } catch (error) {
298    try { dispose() } catch { /* best effort; the original error is the test failure */ }
299    audit.record({ type: 'prompt/install_failed', error: String(error) })
300    throw error
301  }
```

`audit.record` 如果抛错，299 行会替换 300 行原本要抛出的错误，测试看到的是审计错误而不是 prompt 安装错误。

M3 的具体问题：

```ts
// m3-test-session-audit.ts
284    this.started = true
285    this.off = ctx.on('session/event', (_session, event) => {
286      this.handle(event)
287    })
```

如果 285 行抛错，`started` 已经是 `true`，`off` 仍为 `undefined`；`dispose()` 只会 `this.off?.()`，不会把 `started` 复位，也不会记录“部分启动”。

结论：**不能说“每个失败路径都有明确的资源释放和 fail-closed”**。M1 相对完整；M2 和 M3 需要补强，网络与 cleanup 还没有运行证据。

---

## 8. 源码证据 A-H

### A. `R1AuditSink` 的构造、写入和失败处理

文件：`D:\iT\r1-m1-m2-m3-review-20261201-r2.6\candidates\r1-test-constants.ts`

```ts
140 /**
141  * The audit sink is supplied by M3. M1/M2 only emit metadata; they never put prompt text,
142  * memory text, QQ ids, chat ids or credentials into these records.
143  */
144 export interface R1AuditSink {
145   record(event: Record<string, unknown>): void
146   setAuthorization(state: R1TestAuthorizationState): void
147 }
```

文件：`D:\iT\r1-m1-m2-m3-review-20261201-r2.6\candidates\m3-test-session-audit.ts`

函数：`R1TestAudit.constructor`

```ts
248  constructor(agentCtx: Context, agent: Agent, auditPath: string, options: R1TestAuditOptions = {}) {
249    assertR1TestEnvironment()
250    this.agentCtx = agentCtx
251    this.agentIdentity = verifyR1TestAgentIdentity(agent)
252    if (!this.agentIdentity.verified) {
253      throw new Error('R1 M3 refused to run: the Agent is not the dedicated unpublished R1 test agent')
254    }
255    this.auditPath = assertR1TestAuditPath(auditPath)
256    mkdirSync(dirname(this.auditPath), { recursive: true })
257    writeFileSync(this.auditPath, '', 'utf8')
...
261    this.record({
262      type: 'audit/start',
...
274    })
275  }
```

写入：

```ts
315  record(event: Record<string, unknown>): void {
316    if (this.disposed) return
317    const stamped = {
318      schemaVersion: 2,
319      at: new Date().toISOString(),
320      ...event,
321    }
322    this.records.push(stamped)
323    appendFileSync(this.auditPath, JSON.stringify(stamped) + '\n', 'utf8')
324  }
```

失败处理：M1 `strictInstallAudit` 见第 1 节；M2 catch 见第 7 节；M3 `dispose` 见 D。

### B. M1 安装过程中调用 `R1AuditSink` 的具体位置

文件：`D:\iT\r1-m1-m2-m3-review-20261201-r2.6\candidates\m1-test-tool-allowlist.ts`

函数：`installR1TestToolAllowlist(agentCtx, agent, audit)`

```ts
726 export async function installR1TestToolAllowlist(
727   agentCtx: Context,
728   agent: Agent,
729   audit: R1AuditSink,
730 ): Promise<R1TestAuthorization> {
```

审计调用点：

```ts
808  await strictInstallAudit({ type: 'authorization/identity', ...identity }, 'install-identity')
822  await strictInstallAudit({
823    type: 'authorization/source-check',
...
830  }, 'install-source-check')

944  safeSetAuthorization('install-initial')
1037 strictSetAuthorization('install-restriction')
1069 strictSetAuthorization('install-guard')
1218 strictSetAuthorization('install-listener')
1220 await strictInstallAudit({
1221   type: 'authorization/install',
...
1234 }, 'install-audit')
```

安装资源顺序：

```ts
1031 markResource('restriction', 'installing', 'install')
1032 restrictionDispose = tools.restrict({ allow: [R1_TEST_ALLOWED] })
...
1062 const guard = createR1TestGuard(audit, state)
1063 markResource('guard', 'installing', 'install')
1064 guardDispose = tools.guard(guard)
...
1211 markResource('listener', 'installing', 'install')
1212 const changeDisposer = agentCtx.on('tools/change', onChange)
1213 offToolsChange = changeDisposer as unknown as (() => unknown) | undefined
...
1217 markResource('listener', 'installed', 'install')
1218 strictSetAuthorization('install-listener')
```

回滚顺序：

```ts
1334  } catch (error) {
1338    const rollbackErrors: string[] = []
1339    const rollbackDetails: R1TestCleanupError[] = []
...
1348    await disposeResource('listener', 'listener-rollback', offToolsChange, rollbackDetails, rollbackAuditFailures)
1349    await disposeResource('guard', 'guard-rollback', guardDispose, rollbackDetails, rollbackAuditFailures)
1350    await disposeResource('restriction', 'restriction-rollback', restrictionDispose, rollbackDetails, rollbackAuditFailures)
...
1376    safeRecord({
1377      type: 'authorization/install_failed',
...
1383    }, 'rollback-install-failed-record', rollbackAuditFailures)
```

### C. M2 prompt section 安装和 dispose 的具体位置

文件：`D:\iT\r1-m1-m2-m3-review-20261201-r2.6\candidates\m2-test-authorization-prompt.ts`

函数：`installR1TestAuthorizationPrompt(agentCtx, agent, audit)`

常量：

```ts
// r1-test-constants.ts
17 export const R1_TEST_AUTHORIZATION_SECTION = 'r1:test-authorization'
24 export const R1_TEST_AUTHORIZATION_ORDER = 10250
```

安装：

```ts
164 export async function installR1TestAuthorizationPrompt(
165   agentCtx: Context,
166   agent: Agent,
167   audit: R1AuditSink,
168 ): Promise<R1TestPrompt> {
...
223   try {
224     disposeSection = systemPrompt.section({
225       name: SECTION,
226       order: ORDER,
227       interpolate: false,
228       text: R1_TEST_AUTHORIZATION_TEXT,
229     })
230
231     const verification = await verify()
232     audit.record({
233       type: 'prompt/install',
...
248     })
```

dispose：

```ts
180  const dispose = (): void => {
181    if (disposed) return
182    disposed = true
183    disposeSection?.()
184  }
```

失败：

```ts
297  } catch (error) {
298    try { dispose() } catch { /* best effort; the original error is the test failure */ }
299    audit.record({ type: 'prompt/install_failed', error: String(error) })
300    throw error
301  }
```

### D. M3 session/event listener 注册与 dispose 的具体位置

文件：`D:\iT\r1-m1-m2-m3-review-20261201-r2.6\candidates\m3-test-session-audit.ts`

```ts
277  start(): void {
278    if (this.started) return
279    assertR1TestEnvironment()
280    const ctx = this.agentCtx as unknown as {
281      on?: (name: string, listener: (session: unknown, event: unknown) => void) => () => void
282    }
283    if (typeof ctx.on !== 'function') {
284      throw new Error('R1 M3 refused to run: agentCtx.on(session/event) is unavailable')
285    }
286    this.started = true
287    this.off = ctx.on('session/event', (_session, event) => {
288      this.handle(event)
289    })
290  }
```

dispose：

```ts
767  dispose(): void {
768    if (this.disposed) return
769    this.disposed = true
770    this.off?.()
771    this.off = undefined
772  }
```

`finish`：

```ts
759  finish(options: R1TestAuditFinishOptions = {}): Record<string, unknown>[] {
760    if (options.cleanupSuccess !== undefined) this.cleanupSuccess = options.cleanupSuccess
761    if (options.cleanupErrors !== undefined) this.cleanupErrors = [...options.cleanupErrors]
762    const summary = this.summary()
763    this.record(summary)
764    return [...this.records]
765  }
```

### E. `tools/change` 事件触发时机及同步/异步契约

见第 3 节完整链。关键文件：

- `dsh/node_modules/@deepseek-ai/dsh-tools/src/index.ts:106`：`ScopedLayers` 的 `onChange` 是 `() => { this.ctx.emit('tools/change') }`。
- `dsh/node_modules/@deepseek-ai/dsh-tools/src/index.ts:148-152`：`register()` 返回 `layers.effect`。
- `dsh/node_modules/@deepseek-ai/dsh-scope/src/store.ts:225-264`：`effect()` 在 `action(layer)` 后 `onChange()`。
- `dsh/node_modules/@deepseek-ai/cordis/src/fiber.ts:362-381`：generator effect 同步消费。
- `dsh/node_modules/@deepseek-ai/cordis/src/events.ts:203-205`：`emit` 同步循环。
- `dsh/node_modules/@deepseek-ai/cordis/src/events.ts:162-171`：无 `thisArg` 时不做 `Context.filter`，全部 listener 收到。

结论：同步通知成立；Agent 作用域过滤不成立。

### F. Agent scoped tool 注册和工具表更新的具体实现

`dsh/node_modules/@deepseek-ai/dsh-tools/src/index.ts`

```ts
128  register(definition: ToolDefinition, options: ToolRegistrationOptions = {}): () => void {
...
148    return this.layers.effect(
149      this.ctx,
150      layer => layer.tools.insert(name, { definition, when: options.when }),
151      { label: 'tools.register()' },
152    )
153  }
```

`view` 的 scoped shadow 逻辑：

```ts
199  private view(scope?: ScopeKey): ToolView {
200    const layers = this.layers.chainLayers(scope)
201    const own = this.layers.peek(scope)
202    const inherited = new Map(this.layers.global.tools.entries())
203    for (const layer of layers) {
204      if (layer === own) continue
205      for (const [name, registration] of layer.tools.entries()) inherited.set(name, registration)
206    }
207    const visible = new Map<string, ToolDefinition>()
208    const registrations = new Map<string, ToolRegistration>()
209    const knownNames = new Set<string>()
210    const restrictableNames = new Set<string>()
...
219    if (own !== undefined) {
220      for (const [name, registration] of own.tools.entries()) {
221        knownNames.add(name)
222        visible.set(name, registration.definition)
223        registrations.set(name, registration)
224      }
225    }
226    return { visible, registrations, knownNames, restrictableNames }
227  }
```

工具表：

```ts
305  definitions(scope?: ScopeKey, toolSet?: ResolvedToolSet): readonly ToolDefinition[] {
306    return toolSet === undefined ? [...this.view(scope).visible.values()] : [...toolSet.view(scope).values()]
307  }
```

restriction：

```ts
164    if (scope === undefined) {
165      throw new Error('tools.restrict() requires a scoped context ...')
166    }
...
184    return this.layers.effect(
185      this.ctx,
186      layer => layer.restrictions.append(compiled),
187      { label: 'tools.restrict()' },
188    )
```

### G. `boot()`、`ctx.agents.create({ setup })` 的实际调用顺序

`dsh/node_modules/@deepseek-ai/dsh-app-boot/src/index.ts`

```ts
1219 export async function boot(
1220   binName: string,
1221   absoluteConfigPath: string,
1222   patches?: PatchOptions[],
1223   prepare?: (ctx: Context) => Promise<void> | void,
1224   bareModuleBaseUrl?: string,
1225 ): Promise<Context> {
1226   const ctx = new Context()
...
1241     ctx.baseUrl = pathToFileURL(dirname(absoluteConfigPath)).href + '/'
1242     ctx.provide('dshHomePath', dshHomePath)
1243     await ctx.plugin(Loader)
1244     await prepare?.(ctx)
1245     stage = 'plugin tree failed to load'
1246     await mountRootInclude(ctx, absoluteConfigPath, patches, bareModuleBaseUrl, binName)
...
1252     await ctx.get('loader')?.await()
1253     if (ctx.get('loader') === undefined) return ctx
1254     await auditStartupEntries(ctx, binName)
1255     return ctx
```

`dsh/node_modules/@deepseek-ai/dsh/src/profile-boot.ts:335` 调用 `boot`。

Agent 类型：

`dsh/node_modules/@deepseek-ai/dsh-agent/src/index.ts`

```ts
39 export interface AgentSetupCommit {
44   commit(): void
45 }
...
53 export type AgentSetup = (
54   agentCtx: Context,
55   agent: Agent,
56 ) => AgentSetupCommit | Promise<AgentSetupCommit | void> | void
```

`ctx.agents.create`：

```ts
409  async create(options: CreateAgentOptions): Promise<AgentHandle> {
...
418    return Reflect.apply(target.createAgent, receiver, [ownerCtx, options])
419  }
```

真实顺序：

`dsh/node_modules/@deepseek-ai/dsh-agent-loop/src/index.ts`

```ts
627  detachSession = agent.ctx.sessions.enter(session)
628  agent.ctx.sessions.announce(session)
629  assertLive()
630  const setupCommit = await raceAbort(setup?.(agent.ctx, agent), abort.signal, id)
631  assertLive()
632  setupCommit?.commit()
633  assertLive()
636  detachAgent = loopCtx.agents.enter(agent)
637  await loopCtx.agents.announce(agent, source, abort.signal)
```

### H. N0/N1 网络隔离方案对应的具体可验证机制

这一项没有产品源码，证据是设计文档。

N0：

```text
// R2.6_NETWORK_ISOLATION_DESIGN.md
19 ## 2. N0：独立离线环境（首选）
23 - 独立 VM 或 Windows Sandbox 实例，网络适配器禁用/不存在。
24 - DSH 0.2.2-rc.5 安装副本、sandbox profile、mock LLM、审计目录全部位于该隔离环境内。
25 - 宿主机不向该环境挂载生产 D:\iT\dsh-home、D:\iT\dsh-im-bridge、...
30 - 隔离环境内无默认路由、无外部 DNS、无外部网卡。
31 - 127.0.0.1:<mockPort> 可通；任何外部地址不可达。
32 - DSH 进程树内没有到宿主机生产端口或互联网的 established 连接。
33 - 测试前后隔离环境网络快照一致。
```

N1：

```text
44 - 使用 sandbox 专用 Node/DSH 运行时副本，路径必须在 D:\iT\r2.6-real-env-sandbox\runtime\ 下
45 - 测试进程树中的所有可执行文件（根进程与所有子进程）必须来自该 sandbox runtime 副本
54 Block：program = <sandbox runtime exe>，direction = outbound，protocol = any，remote = any
55 Allow：program = <sandbox runtime exe>，direction = outbound，protocol = TCP，remote = 127.0.0.1，remotePort = <mockPort>
56 Allow：program = <sandbox runtime exe>，direction = outbound，protocol = TCP，remote = ::1，remotePort = <mockPort>
```

canary：

```text
70 https://download.deepseek.com
71 https://api.github.com
72 https://api.telegram.org
73 https://q.qq.com
74 203.0.113.1:80
75 127.0.0.1:8787/8777/5173/6099/3000/3001
76 127.0.0.1:<mockPort>
```

运行时观测：

```text
105 - 按根 PID 枚举测试进程树：根进程 + 所有 Node/DSH 子进程。
107 - 任何外部 established、DNS 查询、生产端口连接都视为失败。
113 - 无残留 DSH/Node 子进程。
```

失败条件：

```text
155 - 只有 localhost mock，没有 N0/N1 网络层限制；
156 - N1 防火墙规则无法按唯一 sandbox 运行时副本生效；
157 - Windows 防火墙对 loopback 的行为无法证明；
158 - 外部 canary 任一成功；
159 - 测试进程树出现外部 established；
```

这些机制目前都没有执行证据。N1 的“覆盖全部子进程”是设计要求，不是已实现的强制边界。

---

## 9. 当前实物状态

沙箱目录实测只有七项：

```text
D:\iT\r2.6-real-env-sandbox
├─ R2.6_ISOLATED_TEST_PLAN_REV2.md
├─ R2.6_TEST_CHECKLIST.json
├─ R2.6_NETWORK_ISOLATION_DESIGN.md
├─ R2.6_T6_HARDENING_DESIGN.md
├─ R2.6_RISKS_AND_STOP_CONDITIONS.md
├─ DELIVERY_RECEIPT_REV2.md
└─ SHA256SUMS_REV2.txt
```

`runtime=False`、`home=False`、`evidence=False`。

因此当前材料是“方案 + 校验”，不是“可执行测试包”。

---

## 10. 终审建议

**不建议直接签字批准执行。** 建议先把三件事做成修订项：

1. **T6-C/T8**：承认 `tools/change` 是全局广播，增加跨 Agent 污染检测与证据分离；或者修改 M1 改为按 Agent 过滤（需要新的 API 或候选代码变更）。
2. **M3**：明确接受 `session/created` 盲区，或把 listener 启动提前；提前启动需要 `setExpectedPromptHash` 允许后置。
3. **N1/测试副本**：先创建独立 runtime 副本、测试 profile、审计目录，再提供防火墙规则、canary、PID 枚举和前后快照；否则 Q5/Q6 只能回答“未成立”。

M2 的 `audit.record` 用 try/catch 包一层，保留原始 prompt 安装错误；M3 `start()` 用 try/catch 或在失败时复位 `started`；M3 `record()` 在 listener 内也应隔离，避免审计写失败打断 session 事件分发。

本轮未启动测试进程、未修改生产、未上传 GitHub；原始六份文件未改动。
