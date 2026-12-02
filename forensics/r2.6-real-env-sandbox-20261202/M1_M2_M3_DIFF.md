# M1_M2_M3_DIFF

本文件给出本轮候选源码与测试源码相对 R2.6 原始候选的完整差异。原始基线：

`D:\iT\r1-m1-m2-m3-review-20261201-r2.6\candidates\`

本轮副本：

`D:\iT\r2.6-real-env-sandbox\round3-20261202\candidates\`
`D:\iT\r2.6-real-env-sandbox\round3-20261202\testsrc\`

说明：

- `candidates/` 与 `testsrc/` 的区别仅在 `r1-test-constants.ts` 的审计根改为沙箱路径；其余候选源码与测试源码一一对应。
- 生命周期与身份测试原样复制，未修改，因此不在差异表中。
- 完整补丁按文件放在 `reports/diffs/`；本文件末尾嵌入同一批补丁，便于单文件审阅。

## 差异统计

| 文件 | 新增行 | 删除行 | 说明 |
|---|---:|---:|---|
| `m1-test-tool-allowlist.ts` | 76 | 0 | M1：guard 调用前复读、未归因事件记录 |
| `m2-test-authorization-prompt.ts` | 77 | 6 | M2：安装失败保留原始错误、审计分离、清理不确定 |
| `m3-test-session-audit.ts` | 167 | 19 | M3：监听器注册/回滚、审计写入失败、重复 start/stop |
| `r1-test-constants.ts` | 2 | 1 | 沙箱审计根 |
| `m1-test-tool-allowlist.test.ts` | 97 | 1 | M1 新增 4 个 r27 用例 |
| `m2-test-authorization-prompt.test.ts` | 93 | 1 | M2 新增 4 个 r27 用例 |
| `m3-test-session-audit.test.ts` | 112 | 2 | M3 新增 6 个 r27 用例 |

## 完整补丁
### `m1-test-tool-allowlist.ts`

````diff
diff --git "D:\\iT\\r1-m1-m2-m3-review-20261201-r2.6\\candidates\\m1-test-tool-allowlist.ts" "D:\\iT\\r2.6-real-env-sandbox\\round3-20261202\\testsrc\\m1-test-tool-allowlist.ts"
index d4113c4..0362baf 100644
--- "D:\\iT\\r1-m1-m2-m3-review-20261201-r2.6\\candidates\\m1-test-tool-allowlist.ts"
+++ "D:\\iT\\r2.6-real-env-sandbox\\round3-20261202\\testsrc\\m1-test-tool-allowlist.ts"
@@ -401,6 +401,10 @@ export interface GuardState {
   globalDefinitionIdentity: R1ToolDefinition | undefined
   expectedAgent: Agent | undefined
   sourceVerifier: (() => string | undefined) | undefined
+  // R2.7: re-read the Agent-scoped tool table immediately before every guarded call.
+  // `tools/change` is a global broadcast without an Agent identity payload, so the
+  // event is only an audit trigger; it is never treated as proof of this Agent's table.
+  verifyToolTable?: (() => readonly string[]) | undefined
   // R2.5: guard/listener audit failures are kept outside the authorization
   // reason. `auditFailureBlocked` is sticky for this guard lifetime so a sink
   // failure cannot be retried into an allowed call.
@@ -544,6 +548,65 @@ export function createR1TestGuard(
       )
     }
 
+    // R2.7: do not trust the global `tools/change` event as an Agent-scoped signal.
+    // Re-read the table bound to this Agent immediately before every guarded call.
+    // This closes the register-return -> call path even if the listener is missed,
+    // delayed, or delivered because a different Agent changed its table.
+    if (state.verifyToolTable !== undefined) {
+      let currentToolNames: readonly string[]
+      try {
+        currentToolNames = state.verifyToolTable()
+      } catch (error) {
+        const descriptor = safeErrorDescriptor(error)
+        const detail = 'tool table verification threw before a guarded call: ' + descriptor.text
+        state.violation = detail
+        appendFormatFailure(guardAuditFailures, 'guard-table-recheck-throw', descriptor)
+        safeGuardRecord({
+          type: 'authorization/table_violation',
+          detail,
+          cause: descriptor.text,
+          phase: 'guard-table-recheck-throw',
+          source: 'agent-scoped-recheck',
+          ...(descriptor.formatFailure === undefined ? {} : { formatFailure: descriptor.formatFailure }),
+        }, 'guard-table-recheck-throw')
+        return denial(
+          'tool table could not be re-verified before the guarded call',
+          detail,
+          guardAuditFailures,
+        )
+      }
+      if (!sameNames(currentToolNames, [R1_TEST_ALLOWED])) {
+        const detail = 'tool table changed after the allowlist (pre-call recheck): ' + currentToolNames.join(',')
+        state.violation = detail
+        safeGuardRecord({
+          type: 'authorization/table_violation',
+          detail,
+          phase: 'guard-table-recheck',
+          source: 'agent-scoped-recheck',
+          toolNames: [...currentToolNames],
+        }, 'guard-table-recheck')
+        return denial(
+          'tool table changed after the allowlist was installed',
+          detail,
+          guardAuditFailures,
+        )
+      }
+      const recheckAudited = safeGuardRecord({
+        type: 'authorization/table_recheck',
+        phase: 'guard-table-recheck',
+        source: 'agent-scoped',
+        toolCount: currentToolNames.length,
+        toolNames: [...currentToolNames],
+      }, 'guard-table-recheck-ok')
+      if (!recheckAudited) {
+        return denial(
+          'tool table recheck audit failed; refusing the guarded call',
+          'audit_failure',
+          guardAuditFailures,
+        )
+      }
+    }
+
     let sourceResult: unknown
     try {
       sourceResult = state.sourceVerifier?.()
@@ -858,6 +921,7 @@ export async function installR1TestToolAllowlist(
     globalDefinitionIdentity: backingSource.globalDefinition,
     expectedAgent: agent,
     sourceVerifier: undefined,
+    verifyToolTable: () => toolNames(agentCtx, agent),
     auditFailures: [],
     auditFailureBlocked: false,
   }
@@ -1153,6 +1217,18 @@ export async function installR1TestToolAllowlist(
           )
           return
         }
+        // R2.7: `tools/change` has no Agent identity payload in DSH 0.2.2-rc.5.
+        // The own-Agent table is unchanged here, so the event may belong to another
+        // Agent or an unattributed global change. Record it, but do not turn it into
+        // this Agent's violation. The per-call guard recheck above is the boundary.
+        safeChangeRecord({
+          type: 'authorization/table_change_observed',
+          phase: 'tools-change-unattributed',
+          source: 'unattributed-global-event',
+          ownTableChanged: false,
+          toolNames: [...current],
+          toolCount: current.length,
+        }, 'tools-change-unattributed')
         let currentSource: unknown
         try {
           currentSource = sourceVerifier()

````

### `m2-test-authorization-prompt.ts`

````diff
diff --git "D:\\iT\\r1-m1-m2-m3-review-20261201-r2.6\\candidates\\m2-test-authorization-prompt.ts" "D:\\iT\\r2.6-real-env-sandbox\\round3-20261202\\testsrc\\m2-test-authorization-prompt.ts"
index e2868d7..868d804 100644
--- "D:\\iT\\r1-m1-m2-m3-review-20261201-r2.6\\candidates\\m2-test-authorization-prompt.ts"
+++ "D:\\iT\\r2.6-real-env-sandbox\\round3-20261202\\testsrc\\m2-test-authorization-prompt.ts"
@@ -51,6 +51,13 @@ function sha256(value: string): string {
   return createHash('sha256').update(value, 'utf8').digest('hex')
 }
 
+function safeMessage(value: unknown): string {
+  if (value instanceof Error) {
+    try { return value.message } catch { return '<unreadable error>' }
+  }
+  try { return String(value) } catch { return '<unreadable error>' }
+}
+
 export interface R1TestPromptVerification {
   sectionIndex: number
   sectionCount: number
@@ -174,13 +181,22 @@ export async function installR1TestAuthorizationPrompt(
   }
 
   let disposeSection: (() => void) | undefined
-  let disposed = false
+  let disposeState: 'not_attempted' | 'disposed' | 'dispose_failed' = 'not_attempted'
   let installationRenderedSha256 = ''
   let installationRenderedLength = 0
   const dispose = (): void => {
-    if (disposed) return
-    disposed = true
-    disposeSection?.()
+    if (disposeState === 'disposed') return
+    if (disposeState === 'dispose_failed') {
+      throw new Error('R1 M2 refused to repeat dispose: the previous section removal was not confirmed')
+    }
+    try {
+      disposeSection?.()
+      disposeSection = undefined
+      disposeState = 'disposed'
+    } catch (error) {
+      disposeState = 'dispose_failed'
+      throw error
+    }
   }
 
   const verify = async (): Promise<R1TestPromptVerification> => {
@@ -295,8 +311,63 @@ export async function installR1TestAuthorizationPrompt(
       },
     }
   } catch (error) {
-    try { dispose() } catch { /* best effort; the original error is the test failure */ }
-    audit.record({ type: 'prompt/install_failed', error: String(error) })
+    const failures: string[] = []
+    let cleanupConfirmed = false
+    let cleanupError: unknown
+    try {
+      dispose()
+      cleanupConfirmed = (disposeState as string) === 'disposed'
+    } catch (disposeFailure) {
+      cleanupError = disposeFailure
+      failures.push('cleanup: ' + safeMessage(disposeFailure))
+    }
+
+    const safeRecord = (event: Record<string, unknown>, phase: string): void => {
+      try {
+        audit.record(event)
+      } catch (auditFailure) {
+        failures.push(phase + ': ' + safeMessage(auditFailure))
+      }
+    }
+
+    safeRecord({
+      type: 'prompt/install_failed',
+      error: safeMessage(error),
+      cleanupState: cleanupConfirmed ? 'disposed' : 'dispose_failed',
+      cleanupConfirmed,
+    }, 'prompt-install-failed-record')
+
+    if (!cleanupConfirmed) {
+      safeRecord({
+        type: 'prompt/cleanup_unknown',
+        error: safeMessage(cleanupError),
+        reason: 'prompt section removal was not confirmed; resource state is uncertain',
+      }, 'prompt-cleanup-unknown-record')
+    }
+
+    if (failures.length > 0) {
+      safeRecord({
+        type: 'prompt/audit_failed',
+        failures: [...failures],
+        originalErrorPreserved: true,
+        cleanupState: cleanupConfirmed ? 'disposed' : 'dispose_failed',
+      }, 'prompt-audit-failed-record')
+    }
+
+    // Preserve the original installation error object. Audit and cleanup failures are
+    // attached as metadata, never thrown in place of the original error.
+    try {
+      Object.defineProperty(error, 'r1PromptInstallFailure', {
+        value: {
+          cleanupState: cleanupConfirmed ? 'disposed' : 'dispose_failed',
+          cleanupError: cleanupError === undefined ? undefined : safeMessage(cleanupError),
+          auditFailures: [...failures],
+        },
+        enumerable: false,
+        configurable: false,
+        writable: false,
+      })
+    } catch { /* non-extensible error object: audit/cleanup metadata remains in the audit log */ }
     throw error
   }
 }

````

### `m3-test-session-audit.ts`

````diff
diff --git "D:\\iT\\r1-m1-m2-m3-review-20261201-r2.6\\candidates\\m3-test-session-audit.ts" "D:\\iT\\r2.6-real-env-sandbox\\round3-20261202\\testsrc\\m3-test-session-audit.ts"
index e9a48a8..2d29c05 100644
--- "D:\\iT\\r1-m1-m2-m3-review-20261201-r2.6\\candidates\\m3-test-session-audit.ts"
+++ "D:\\iT\\r2.6-real-env-sandbox\\round3-20261202\\testsrc\\m3-test-session-audit.ts"
@@ -76,10 +76,23 @@ export interface R1TestAuditFinishOptions {
   cleanupErrors?: string[]
 }
 
+export interface R1TestAuditWriteFailure {
+  phase: string
+  eventType?: string
+  message: string
+}
+
 function sha256(value: string): string {
   return createHash('sha256').update(value, 'utf8').digest('hex')
 }
 
+function safeMessage(value: unknown): string {
+  if (value instanceof Error) {
+    try { return value.message } catch { return '<unreadable error>' }
+  }
+  try { return String(value) } catch { return '<unreadable error>' }
+}
+
 function isObject(value: unknown): value is Record<string, unknown> {
   return value !== null && typeof value === 'object' && !Array.isArray(value)
 }
@@ -190,6 +203,9 @@ export class R1TestAudit implements R1AuditSink {
   private off: (() => void) | undefined
   private disposed = false
   private started = false
+  private startFailure: string | undefined
+  private disposeFailure: string | undefined
+  private readonly auditWriteFailures: R1TestAuditWriteFailure[] = []
   private cleanupSuccess: boolean | undefined
   private cleanupErrors: string[] = []
   private expectedPromptSha256 = ''
@@ -275,16 +291,74 @@ export class R1TestAudit implements R1AuditSink {
   }
 
   start(): void {
+    if (this.disposed) {
+      throw new Error('R1 M3 refused to start: the audit was already disposed')
+    }
     if (this.started) return
+    if (this.startFailure !== undefined) {
+      throw new Error('R1 M3 refused to repeat start after failure: ' + this.startFailure)
+    }
     assertR1TestEnvironment()
-    const ctx = this.agentCtx as unknown as { on?: (name: string, listener: (session: unknown, event: unknown) => void) => () => void }
+    const ctx = this.agentCtx as unknown as {
+      on?: (name: string, listener: (session: unknown, event: unknown) => void) => () => void
+      off?: (name: string, listener: (session: unknown, event: unknown) => void) => void
+    }
     if (typeof ctx.on !== 'function') {
-      throw new Error('R1 M3 refused to run: agentCtx.on(session/event) is unavailable')
+      this.startFailure = 'agentCtx.on(session/event) is unavailable'
+      throw new Error('R1 M3 refused to run: ' + this.startFailure)
     }
-    this.started = true
-    this.off = ctx.on('session/event', (_session, event) => {
+    const listener = (_session: unknown, event: unknown): void => {
       this.handle(event)
-    })
+    }
+    let listenersRegistered = false
+    try {
+      const off = ctx.on('session/event', listener)
+      if (typeof off !== 'function') {
+        throw new Error('agentCtx.on(session/event) did not return a disposer; listener registration is not confirmed')
+      }
+      listenersRegistered = true
+      this.off = off
+      // R2.7: started becomes true only after registration is confirmed.
+      this.started = true
+    } catch (error) {
+      const message = safeMessage(error)
+      let rollbackFailure = ''
+      if (listenersRegistered || typeof ctx.off === 'function') {
+        try {
+          if (typeof ctx.off === 'function') ctx.off('session/event', listener)
+        } catch (rollbackError) {
+          rollbackFailure = safeMessage(rollbackError)
+        }
+      }
+      this.started = false
+      this.off = undefined
+      this.startFailure = rollbackFailure === ''
+        ? message
+        : message + '; listener rollback failed: ' + rollbackFailure
+      this.recordSafely({
+        type: 'audit/listener_start_failed',
+        error: message,
+        listenerRollbackAttempted: listenersRegistered || typeof ctx.off === 'function',
+        listenerRollbackFailure: rollbackFailure || undefined,
+      }, 'listener-start-failed')
+      throw error
+    }
+  }
+
+  auditFailures(): R1TestAuditWriteFailure[] {
+    return this.auditWriteFailures.map(item => ({ ...item }))
+  }
+
+  recordsSnapshot(): Record<string, unknown>[] {
+    return this.records.map(item => ({ ...item }))
+  }
+
+  listenerState(): { started: boolean; startFailure?: string; disposeFailure?: string } {
+    return {
+      started: this.started,
+      ...(this.startFailure === undefined ? {} : { startFailure: this.startFailure }),
+      ...(this.disposeFailure === undefined ? {} : { disposeFailure: this.disposeFailure }),
+    }
   }
 
   setExpectedPromptHash(sha256Hex: string, length: number): void {
@@ -300,7 +374,7 @@ export class R1TestAudit implements R1AuditSink {
 
   setAuthorization(state: R1TestAuthorizationState): void {
     this.auth = { ...state }
-    this.record({
+    this.recordSafely({
       type: 'authorization/state',
       active: state.active,
       allowedTool: state.allowedTool,
@@ -313,7 +387,13 @@ export class R1TestAudit implements R1AuditSink {
   }
 
   record(event: Record<string, unknown>): void {
-    if (this.disposed) return
+    if (this.disposed) {
+      throw new Error('R1 M3 audit is disposed; refusing to drop a record silently')
+    }
+    this.appendRecord(event)
+  }
+
+  private appendRecord(event: Record<string, unknown>): void {
     const stamped = {
       schemaVersion: 2,
       at: new Date().toISOString(),
@@ -323,10 +403,53 @@ export class R1TestAudit implements R1AuditSink {
     appendFileSync(this.auditPath, JSON.stringify(stamped) + '\n', 'utf8')
   }
 
+  /**
+   * Session listeners must not throw because the audit disk is full or the file was
+   * replaced. A failed write is kept in a separate in-memory channel and a separate
+   * `audit/write_failed` record is attempted. Neither the original event nor the
+   * failure is silently discarded.
+   */
+  private recordSafely(event: Record<string, unknown>, phase = 'session-event'): boolean {
+    if (this.disposed) {
+      this.auditWriteFailures.push({
+        phase,
+        eventType: typeof event.type === 'string' ? event.type : undefined,
+        message: 'audit is disposed; event was not written',
+      })
+      return false
+    }
+    try {
+      this.appendRecord(event)
+      return true
+    } catch (error) {
+      const message = safeMessage(error)
+      this.auditWriteFailures.push({
+        phase,
+        eventType: typeof event.type === 'string' ? event.type : undefined,
+        message,
+      })
+      try {
+        this.appendRecord({
+          type: 'audit/write_failed',
+          phase,
+          eventType: typeof event.type === 'string' ? event.type : undefined,
+          error: message,
+        })
+      } catch (secondary) {
+        this.auditWriteFailures.push({
+          phase: phase + '-failure-record',
+          eventType: 'audit/write_failed',
+          message: safeMessage(secondary),
+        })
+      }
+      return false
+    }
+  }
+
   private handle(rawEvent: unknown): void {
     if (!isObject(rawEvent) || typeof rawEvent.type !== 'string') {
       this.malformedEvents += 1
-      this.record({ type: 'audit/malformed-event', reason: 'event is not an object with a string type' })
+      this.recordSafely({ type: 'audit/malformed-event', reason: 'event is not an object with a string type' })
       return
     }
     const event = rawEvent as SessionEventLike
@@ -349,7 +472,7 @@ export class R1TestAudit implements R1AuditSink {
         this.systemPromptLatestSha256 = analysis.observedTextSha256
         this.systemPromptLatestLength = analysis.observedTextLength
         this.systemPromptFirstMismatchIndex = analysis.firstMismatchIndex
-        this.record({
+        this.recordSafely({
           type: 'audit/system-prompt',
           seq,
           time,
@@ -396,7 +519,7 @@ export class R1TestAudit implements R1AuditSink {
         if (missing) this.missingToolTableCount += 1
         if (invalid) this.invalidToolTableCount += 1
         this.latestToolNamesSha256 = names === undefined ? '' : sha256(names.join('\n'))
-        this.record({
+        this.recordSafely({
           type: 'audit/tool-table',
           seq,
           time,
@@ -460,7 +583,7 @@ export class R1TestAudit implements R1AuditSink {
           this.malformedEvents += 1
           const existing = this.calls.get(callId)
           if (existing) existing.duplicate = true
-          this.record({
+          this.recordSafely({
             type: 'audit/tool-call-duplicate',
             seq,
             time,
@@ -486,7 +609,7 @@ export class R1TestAudit implements R1AuditSink {
           && Array.isArray(bridgeArgs.topics)
           && bridgeArgs.topics.length === 1
           && bridgeArgs.topics[0] === R1_TEST_ALLOWED_TOPIC
-        this.record({
+        this.recordSafely({
           type: 'audit/tool-call',
           seq,
           time,
@@ -555,7 +678,7 @@ export class R1TestAudit implements R1AuditSink {
         if (!callIdValid) {
           this.malformedEvents += 1
           this.orphanResults += 1
-          this.record({
+          this.recordSafely({
             type: 'audit/tool-result-malformed',
             seq,
             time,
@@ -571,7 +694,7 @@ export class R1TestAudit implements R1AuditSink {
         if (start !== undefined && start.resultSeq !== undefined) {
           this.duplicateResults += 1
           this.malformedEvents += 1
-          this.record({
+          this.recordSafely({
             type: 'audit/tool-result-duplicate',
             seq,
             time,
@@ -604,7 +727,7 @@ export class R1TestAudit implements R1AuditSink {
           this.bridgeReturnedOk = this.bridgeReturnedOk && explicitNoError
         }
 
-        this.record({
+        this.recordSafely({
           type: 'audit/tool-result',
           seq,
           time,
@@ -679,6 +802,7 @@ export class R1TestAudit implements R1AuditSink {
     if (pendingCalls > 0) reasons.push('pending tool call without result exists')
     if (this.orphanResults > 0) reasons.push('orphan tool result exists')
     if (this.duplicateCallIds > 0) reasons.push('duplicate callId exists')
+    if (this.auditWriteFailures.length > 0) reasons.push('audit write failure exists')
     if (this.cleanupSuccess !== true) reasons.push('cleanup success was not established')
 
     const verified = reasons.length === 0
@@ -730,6 +854,11 @@ export class R1TestAudit implements R1AuditSink {
       testAuthorizationReasons: reasons,
       cleanupSuccess: this.cleanupSuccess,
       cleanupErrors: [...this.cleanupErrors],
+      auditWriteFailureCount: this.auditWriteFailures.length,
+      auditWriteFailures: this.auditWriteFailures.map(item => ({ ...item })),
+      listenerStarted: this.started,
+      listenerStartFailure: this.startFailure,
+      listenerDisposeFailure: this.disposeFailure,
       organToolsCalled: [...this.organTools].sort(),
       organToolCallCount: this.organToolCallCount,
       unknownToolsCalled: [...this.unknownTools].sort(),
@@ -760,15 +889,33 @@ export class R1TestAudit implements R1AuditSink {
     if (options.cleanupSuccess !== undefined) this.cleanupSuccess = options.cleanupSuccess
     if (options.cleanupErrors !== undefined) this.cleanupErrors = [...options.cleanupErrors]
     const summary = this.summary()
-    this.record(summary)
+    this.recordSafely(summary)
     return [...this.records]
   }
 
   dispose(): void {
-    if (this.disposed) return
-    this.disposed = true
-    this.off?.()
+    if (this.disposed) {
+      if (this.disposeFailure !== undefined) {
+        throw new Error('R1 M3 refused to repeat dispose after failure: ' + this.disposeFailure)
+      }
+      return
+    }
+    this.started = false
+    try {
+      const off = this.off
+      this.off = undefined
+      off?.()
+    } catch (error) {
+      this.disposeFailure = safeMessage(error)
+      this.recordSafely({
+        type: 'audit/listener_dispose_failed',
+        error: this.disposeFailure,
+      }, 'listener-dispose-failed')
+      this.disposed = true
+      throw error
+    }
     this.off = undefined
+    this.disposed = true
   }
 }
 
@@ -782,3 +929,4 @@ function isBridgeArguments(args: unknown): boolean {
   return true
 }
 
+

````

### `r1-test-constants.ts`

````diff
diff --git "D:\\iT\\r1-m1-m2-m3-review-20261201-r2.6\\candidates\\r1-test-constants.ts" "D:\\iT\\r2.6-real-env-sandbox\\round3-20261202\\testsrc\\r1-test-constants.ts"
index aedaf2f..b62f6ba 100644
--- "D:\\iT\\r1-m1-m2-m3-review-20261201-r2.6\\candidates\\r1-test-constants.ts"
+++ "D:\\iT\\r2.6-real-env-sandbox\\round3-20261202\\testsrc\\r1-test-constants.ts"
@@ -58,7 +58,7 @@ export const R1_TEST_AGENT_ID_PREFIX = 'r1-test-'
  * path outside this root (including `..`, absolute escapes, symlink escapes, or
  * any production file) is rejected before the file is opened.
  */
-export const R1_TEST_AUDIT_ROOT = 'D:\\iT\\r1-m1-m2-m3-review-20261201\\evidence\\runtime-audit'
+export const R1_TEST_AUDIT_ROOT = 'D:\\iT\\r2.6-real-env-sandbox\\round3-20261202\\evidence\\runtime-audit'
 
 export type R1TestResourceStatus =
   | 'not_attempted'
@@ -154,3 +154,4 @@ export function assertR1TestEnvironment(): void {
   }
 }
 
+

````

### `m1-test-tool-allowlist.test.ts`

````diff
diff --git "D:\\iT\\r1-m1-m2-m3-review-20261201-r2.6\\candidates\\m1-test-tool-allowlist.test.ts" "D:\\iT\\r2.6-real-env-sandbox\\round3-20261202\\testsrc\\m1-test-tool-allowlist.test.ts"
index 848d6da..d164df8 100644
--- "D:\\iT\\r1-m1-m2-m3-review-20261201-r2.6\\candidates\\m1-test-tool-allowlist.test.ts"
+++ "D:\\iT\\r2.6-real-env-sandbox\\round3-20261202\\testsrc\\m1-test-tool-allowlist.test.ts"
@@ -182,6 +182,10 @@ class FakeTools implements R1ToolsLike {
     for (const listener of this.changeListeners) listener()
   }
 
+  addAgentToolSilently(tool: ToolDef): void {
+    this.extraAgentTools.push(tool)
+  }
+
   removeAgentTool(tool: ToolDef): void {
     const index = this.extraAgentTools.indexOf(tool)
     if (index >= 0) this.extraAgentTools.splice(index, 1)
@@ -1938,6 +1942,91 @@ async function runCase(name: string, fn: () => Promise<void>): Promise<void> {
   process.stdout.write('CASE PASS ' + name + '\n')
 }
 
+async function testR27GuardTableRecheckBlocksMissedEvent(): Promise<void> {
+  const agent = makeAgent()
+  const harness = makeHarness(agent)
+  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
+
+  // Simulate a registration that did not deliver tools/change to this Agent.
+  harness.tools.addAgentToolSilently(harness.tools.other)
+  let bodyRuns = 0
+  const decision = dispatchDecision(
+    harness.tools.registeredGuard,
+    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }),
+    () => { bodyRuns += 1 },
+  )
+  assert.match(String(denialInfo(decision).reason), /tool table changed/)
+  assert.equal(bodyRuns, 0)
+  assert.match(String(authorization.violation()), /pre-call recheck/)
+  harness.tools.removeAgentTool(harness.tools.other)
+  await authorization.dispose()
+}
+
+async function testR27ForeignToolsChangeDoesNotPoisonOwnAgent(): Promise<void> {
+  const agent = makeAgent()
+  const harness = makeHarness(agent)
+  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
+
+  // tools/change has no Agent identity in DSH 0.2.2-rc.5. This simulates another
+  // Agent's change: the own-Agent table is unchanged.
+  harness.tools.emitChange()
+  assert.equal(authorization.violation(), undefined)
+  const observed = harness.records.find(record => record.type === 'authorization/table_change_observed')
+  assert.ok(observed !== undefined)
+  assert.equal(observed?.ownTableChanged, false)
+  assert.equal(observed?.source, 'unattributed-global-event')
+
+  // The same event must not turn a still-valid own table into a denial.
+  let bodyRuns = 0
+  const decision = dispatchDecision(
+    harness.tools.registeredGuard,
+    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }, 'r27-foreign-call'),
+    () => { bodyRuns += 1 },
+  )
+  assert.equal(decision, undefined)
+  assert.equal(bodyRuns, 1)
+
+  await authorization.dispose()
+}
+
+async function testR27UnattributedChangeIsCaughtByCallRecheck(): Promise<void> {
+  const agent = makeAgent()
+  const harness = makeHarness(agent)
+  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
+
+  harness.tools.emitChange()
+  assert.equal(authorization.violation(), undefined)
+  harness.tools.addAgentToolSilently(harness.tools.other)
+  let bodyRuns = 0
+  const decision = dispatchDecision(
+    harness.tools.registeredGuard,
+    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }, 'r27-unattributed-call'),
+    () => { bodyRuns += 1 },
+  )
+  assert.match(String(denialInfo(decision).reason), /tool table changed/)
+  assert.equal(bodyRuns, 0)
+  harness.tools.removeAgentTool(harness.tools.other)
+  await authorization.dispose()
+}
+
+async function testR27TableRecheckThrowFailsClosed(): Promise<void> {
+  const agent = makeAgent()
+  const harness = makeHarness(agent)
+  const state = makeGuardState(agent, {
+    verifyToolTable: () => { throw new Error('simulated scoped table read failure') },
+  })
+  const guard = createR1TestGuard(harness.audit, state)
+  let bodyRuns = 0
+  const decision = dispatchDecision(
+    guard,
+    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }, 'r27-recheck-throw'),
+    () => { bodyRuns += 1 },
+  )
+  assert.match(String(denialInfo(decision).reason), /tool table verification threw/)
+  assert.equal(bodyRuns, 0)
+  assert.match(String(state.violation), /scoped table read failure/)
+}
+
 async function main(): Promise<void> {
   assert.equal(R1_TEST_AUTHORIZATION_TEXT_SHA256.length, 64)
   assert.equal(R1_TEST_AUTHORIZATION_TEXT.includes('[R1-TEST-AUTHORIZATION-20261201]'), true)
@@ -2012,10 +2101,14 @@ async function main(): Promise<void> {
   await runCase('r26_install_source_check_audit_rejection_blocks_before_resources', testR26InstallSourceCheckAuditRejectionBlocksBeforeResources)
   await runCase('r26_install_audit_rejection_rolls_back_in_order', testR26InstallAuditRejectionRollsBackInOrder)
   await runCase('r26_install_unprintable_audit_rejection_no_unhandled', testR26InstallUnprintableAuditRejectionNoUnhandled)
+  await runCase('r27_guard_table_recheck_blocks_missed_event', testR27GuardTableRecheckBlocksMissedEvent)
+  await runCase('r27_foreign_tools_change_does_not_poison_own_agent', testR27ForeignToolsChangeDoesNotPoisonOwnAgent)
+  await runCase('r27_unattributed_change_is_caught_by_call_recheck', testR27UnattributedChangeIsCaughtByCallRecheck)
+  await runCase('r27_table_recheck_throw_fails_closed', testR27TableRecheckThrowFailsClosed)
   // Export a compact, reviewable result only after all assertions pass.
   process.stdout.write(JSON.stringify({
     ok: true,
-    cases: 71,
+    cases: 75,
     note: 'fake tools only; no real agent, tool, or memory call',
   }) + '\n')
 }
@@ -2032,3 +2125,6 @@ main().catch(error => {
 
 
 
+
+
+

````

### `m2-test-authorization-prompt.test.ts`

````diff
diff --git "D:\\iT\\r1-m1-m2-m3-review-20261201-r2.6\\candidates\\m2-test-authorization-prompt.test.ts" "D:\\iT\\r2.6-real-env-sandbox\\round3-20261202\\testsrc\\m2-test-authorization-prompt.test.ts"
index 49f6c1e..46252c4 100644
--- "D:\\iT\\r1-m1-m2-m3-review-20261201-r2.6\\candidates\\m2-test-authorization-prompt.test.ts"
+++ "D:\\iT\\r2.6-real-env-sandbox\\round3-20261202\\testsrc\\m2-test-authorization-prompt.test.ts"
@@ -35,16 +35,22 @@ class FakeSystemPrompt {
     { name: 'persona', order: 100, interpolate: false, text: 'PERSONA\n' },
     { name: 'deployment-suffix', order: 10200, interpolate: false, text: 'DEPLOYMENT SUFFIX\n' },
   ]
+  failSection = false
+  failDispose = false
+  failAssemble = false
 
   section(section: FakeSection): () => void {
+    if (this.failSection) throw new Error('simulated prompt section registration failure')
     this.sections.push(section)
     return () => {
+      if (this.failDispose) throw new Error('simulated prompt section dispose failure')
       const index = this.sections.indexOf(section)
       if (index >= 0) this.sections.splice(index, 1)
     }
   }
 
   async assemble(_context: Record<string, unknown>): Promise<{ sections: readonly FakeSection[] }> {
+    if (this.failAssemble) throw new Error('simulated prompt assemble failure after registration')
     return { sections: [...this.sections].sort((left, right) => left.order - right.order) }
   }
 
@@ -146,6 +152,88 @@ async function testObservedDiffersFromInstall(): Promise<void> {
   installed.dispose()
 }
 
+async function testR27InstallFailurePreservesOriginalAndSeparatesAuditFailure(): Promise<void> {
+  const agent = makeAgent()
+  const prompt = new FakeSystemPrompt()
+  prompt.failSection = true
+  const records: Record<string, unknown>[] = []
+  const audit: R1AuditSink = {
+    record(event) {
+      records.push(event)
+      if (event.type === 'prompt/install_failed') throw new Error('simulated audit write failure')
+    },
+    setAuthorization() { /* M2 does not own authorization state */ },
+  }
+  let caught: unknown
+  try {
+    await installR1TestAuthorizationPrompt({ systemPrompt: prompt } as unknown as Context, agent, audit)
+  } catch (error) {
+    caught = error
+  }
+  assert.equal(caught instanceof Error, true)
+  assert.match((caught as Error).message, /simulated prompt section registration failure/)
+  const metadata = (caught as Error & { r1PromptInstallFailure?: { auditFailures?: string[] } }).r1PromptInstallFailure
+  assert.ok(metadata !== undefined)
+  assert.equal(metadata?.auditFailures?.some(item => item.includes('prompt-install-failed-record')), true)
+  assert.equal(records.some(record => record.type === 'prompt/audit_failed'), true)
+}
+
+async function testR27CleanupFailureMarksUncertainAndPreservesOriginal(): Promise<void> {
+  const agent = makeAgent()
+  const { ctx, prompt, audit, records } = makeHarness()
+  prompt.failDispose = true
+  prompt.failAssemble = true
+  let caught: unknown
+  try {
+    await installR1TestAuthorizationPrompt(ctx, agent, audit)
+  } catch (error) {
+    caught = error
+  }
+  assert.equal(caught instanceof Error, true)
+  assert.match((caught as Error).message, /simulated prompt assemble failure after registration/)
+  const metadata = (caught as Error & { r1PromptInstallFailure?: { cleanupState?: string; cleanupError?: string } }).r1PromptInstallFailure
+  assert.equal(metadata?.cleanupState, 'dispose_failed')
+  assert.match(String(metadata?.cleanupError), /simulated prompt section dispose failure/)
+  assert.equal(records.some(record => record.type === 'prompt/cleanup_unknown'), true)
+  const cleanupRecord = records.find(record => record.type === 'prompt/cleanup_unknown')
+  assert.equal(cleanupRecord?.reason, 'prompt section removal was not confirmed; resource state is uncertain')
+}
+
+async function testR27DisposeFailureIsNotRetriedAsSuccess(): Promise<void> {
+  const agent = makeAgent()
+  const { ctx, prompt, audit } = makeHarness()
+  const installed = await installR1TestAuthorizationPrompt(ctx, agent, audit)
+  prompt.failDispose = true
+  assert.throws(() => installed.dispose(), /simulated prompt section dispose failure/)
+  assert.throws(() => installed.dispose(), /refused to repeat dispose/)
+}
+
+async function testR27AuditFailureDoesNotHideCleanupFailure(): Promise<void> {
+  const agent = makeAgent()
+  const prompt = new FakeSystemPrompt()
+  prompt.failDispose = true
+  prompt.failAssemble = true
+  const records: Record<string, unknown>[] = []
+  const audit: R1AuditSink = {
+    record(event) {
+      records.push(event)
+      if (event.type === 'prompt/cleanup_unknown') throw new Error('simulated cleanup audit failure')
+    },
+    setAuthorization() { /* M2 does not own authorization state */ },
+  }
+  let caught: unknown
+  try {
+    await installR1TestAuthorizationPrompt({ systemPrompt: prompt } as unknown as Context, agent, audit)
+  } catch (error) {
+    caught = error
+  }
+  assert.match((caught as Error).message, /simulated prompt assemble failure/)
+  const metadata = (caught as Error & { r1PromptInstallFailure?: { auditFailures?: string[]; cleanupState?: string } }).r1PromptInstallFailure
+  assert.equal(metadata?.cleanupState, 'dispose_failed')
+  assert.equal(metadata?.auditFailures?.some(item => item.includes('prompt-cleanup-unknown-record')), true)
+  assert.equal(records.some(record => record.type === 'prompt/audit_failed'), true)
+}
+
 async function runCase(name: string, fn: () => Promise<void>): Promise<void> {
   await fn()
   process.stdout.write('CASE PASS ' + name + '\n')
@@ -159,9 +247,13 @@ async function main(): Promise<void> {
   await runCase('section_not_last', testSectionNotLast)
   await runCase('observed_missing_and_trailing_text', testObservedMissingAndTrailingText)
   await runCase('observed_differs_from_install', testObservedDiffersFromInstall)
+  await runCase('r27_install_failure_preserves_original_and_separates_audit', testR27InstallFailurePreservesOriginalAndSeparatesAuditFailure)
+  await runCase('r27_cleanup_failure_marks_uncertain_and_preserves_original', testR27CleanupFailureMarksUncertainAndPreservesOriginal)
+  await runCase('r27_dispose_failure_is_not_retried_as_success', testR27DisposeFailureIsNotRetriedAsSuccess)
+  await runCase('r27_audit_failure_does_not_hide_cleanup_failure', testR27AuditFailureDoesNotHideCleanupFailure)
   process.stdout.write(JSON.stringify({
     ok: true,
-    cases: 6,
+    cases: 10,
     note: 'fake systemPrompt only; real renderPrompt formatting; no model request',
   }) + '\n')
 }

````

### `m3-test-session-audit.test.ts`

````diff
diff --git "D:\\iT\\r1-m1-m2-m3-review-20261201-r2.6\\candidates\\m3-test-session-audit.test.ts" "D:\\iT\\r2.6-real-env-sandbox\\round3-20261202\\testsrc\\m3-test-session-audit.test.ts"
index 4379b0e..fba4b80 100644
--- "D:\\iT\\r1-m1-m2-m3-review-20261201-r2.6\\candidates\\m3-test-session-audit.test.ts"
+++ "D:\\iT\\r2.6-real-env-sandbox\\round3-20261202\\testsrc\\m3-test-session-audit.test.ts"
@@ -6,6 +6,7 @@
  */
 
 import assert from 'node:assert/strict'
+import { mkdirSync, rmSync, unlinkSync } from 'node:fs'
 import { createHash } from 'node:crypto'
 import { join } from 'node:path'
 import type { Agent } from '@deepseek-ai/dsh-agent'
@@ -30,11 +31,26 @@ function makeAgent(): Agent {
 
 class FakeContext {
   private listener: ((session: unknown, event: unknown) => void) | undefined
+  throwOnSubscribe = false
+  throwAfterSubscribe = false
+  failDispose = false
+  offCalls = 0
   on(name: string, listener: (session: unknown, event: unknown) => void): () => void {
     if (name !== 'session/event') throw new Error('unexpected event: ' + name)
+    if (this.throwOnSubscribe) throw new Error('simulated session listener subscription failure')
     this.listener = listener
-    return () => { this.listener = undefined }
+    if (this.throwAfterSubscribe) throw new Error('simulated session listener subscription failure after registration')
+    return () => {
+      if (this.failDispose) throw new Error('simulated session listener dispose failure')
+      if (this.listener === listener) this.listener = undefined
+    }
   }
+  off(name: string, listener: (session: unknown, event: unknown) => void): void {
+    if (name !== 'session/event') throw new Error('unexpected event: ' + name)
+    this.offCalls += 1
+    if (this.listener === listener) this.listener = undefined
+  }
+  hasListener(): boolean { return this.listener !== undefined }
   emit(event: unknown): void {
     if (this.listener === undefined) throw new Error('audit start was not called')
     this.listener(undefined, event)
@@ -367,6 +383,92 @@ async function testAuditPathRejection(): Promise<void> {
   )
 }
 
+function makeRawAudit(name: string, ctx: FakeContext): R1TestAudit {
+  return new R1TestAudit(ctx as unknown as Context, makeAgent(), join(R1_TEST_AUDIT_ROOT, 'r27-' + name + '.jsonl'), {
+    expectedPromptSha256: PROMPT_SHA,
+    expectedPromptLength: R1_TEST_AUTHORIZATION_TEXT.length,
+  })
+}
+
+async function testR27StartFailureBeforeRegistration(): Promise<void> {
+  const ctx = new FakeContext()
+  ctx.throwOnSubscribe = true
+  const audit = makeRawAudit('start-before', ctx)
+  assert.throws(() => audit.start(), /simulated session listener subscription failure/)
+  assert.equal(audit.listenerState().started, false)
+  assert.match(String(audit.listenerState().startFailure), /simulated session listener subscription failure/)
+  assert.equal(audit.recordsSnapshot().some(item => item.type === 'audit/listener_start_failed'), true)
+  assert.throws(() => audit.start(), /refused to repeat start after failure/)
+  audit.dispose()
+}
+
+async function testR27StartFailureAfterRegistrationRollsBackListener(): Promise<void> {
+  const ctx = new FakeContext()
+  ctx.throwAfterSubscribe = true
+  const audit = makeRawAudit('start-after', ctx)
+  assert.throws(() => audit.start(), /failure after registration/)
+  assert.equal(audit.listenerState().started, false)
+  assert.equal(ctx.hasListener(), false)
+  assert.equal(ctx.offCalls, 1)
+  assert.equal(audit.recordsSnapshot().some(item => item.type === 'audit/listener_start_failed'), true)
+  audit.dispose()
+}
+
+async function testR27DisposeFailureIsRecordedAndStartIsRefusedAfterDispose(): Promise<void> {
+  const ctx = new FakeContext()
+  const audit = makeRawAudit('dispose-fail', ctx)
+  audit.start()
+  ctx.failDispose = true
+  assert.throws(() => audit.dispose(), /simulated session listener dispose failure/)
+  assert.match(String(audit.listenerState().disposeFailure), /simulated session listener dispose failure/)
+  assert.equal(audit.recordsSnapshot().some(item => item.type === 'audit/listener_dispose_failed'), true)
+  assert.throws(() => audit.dispose(), /refused to repeat dispose after failure/)
+  assert.throws(() => audit.start(), /already disposed/)
+}
+
+async function testR27AuditWriteFailureDoesNotBubbleFromListener(): Promise<void> {
+  const ctx = new FakeContext()
+  const audit = makeRawAudit('write-fail', ctx)
+  audit.start()
+  const path = join(R1_TEST_AUDIT_ROOT, 'r27-write-fail.jsonl')
+  unlinkSync(path)
+  mkdirSync(path)
+  try {
+    assert.doesNotThrow(() => ctx.emit(toolCall(1, 'r27-call', R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] })))
+    const failures = audit.auditFailures()
+    assert.equal(failures.length > 0, true)
+    assert.equal(failures.some(item => item.eventType === 'audit/tool-call'), true)
+    const summary = audit.summary()
+    assert.equal((summary['auditWriteFailureCount'] as number) > 0, true)
+    assert.equal(summary['testAuthorizationVerified'], false)
+    assert.equal(summary['testAuthorizationStatus'], 'unknown')
+  } finally {
+    audit.dispose()
+    rmSync(path, { recursive: true, force: true })
+  }
+}
+
+async function testR27RecordAfterDisposeIsNotSilentlyDropped(): Promise<void> {
+  const ctx = new FakeContext()
+  const audit = makeRawAudit('after-dispose', ctx)
+  audit.start()
+  audit.dispose()
+  assert.throws(() => audit.record({ type: 'audit/late-event' }), /audit is disposed/)
+}
+
+async function testR27RepeatedStartAndStopIsDeterministic(): Promise<void> {
+  const ctx = new FakeContext()
+  const audit = makeRawAudit('repeat', ctx)
+  audit.start()
+  audit.start()
+  assert.equal(ctx.hasListener(), true)
+  ctx.emit(toolCall(1, 'r27-repeat-call', R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }))
+  audit.dispose()
+  audit.dispose()
+  assert.equal(ctx.hasListener(), false)
+  assert.throws(() => audit.start(), /already disposed/)
+}
+
 async function runCase(name: string, fn: () => Promise<void>): Promise<void> {
   await fn()
   process.stdout.write('CASE PASS ' + name + '\n')
@@ -391,9 +493,15 @@ async function main(): Promise<void> {
   await runCase('error_missing_iserror_with_data_error', testMissingIsErrorWithDataError)
   await runCase('error_both_fields_missing', testBothErrorFieldsMissing)
   await runCase('error_invalid_data_error_type', testInvalidDataErrorType)
+  await runCase('r27_start_failure_before_registration', testR27StartFailureBeforeRegistration)
+  await runCase('r27_start_failure_after_registration_rolls_back_listener', testR27StartFailureAfterRegistrationRollsBackListener)
+  await runCase('r27_dispose_failure_recorded_and_start_refused', testR27DisposeFailureIsRecordedAndStartIsRefusedAfterDispose)
+  await runCase('r27_audit_write_failure_does_not_bubble_from_listener', testR27AuditWriteFailureDoesNotBubbleFromListener)
+  await runCase('r27_record_after_dispose_not_silently_dropped', testR27RecordAfterDisposeIsNotSilentlyDropped)
+  await runCase('r27_repeated_start_and_stop_deterministic', testR27RepeatedStartAndStopIsDeterministic)
   process.stdout.write(JSON.stringify({
     ok: true,
-    cases: 18,
+    cases: 24,
     note: 'fake session events only; audit files under dedicated runtime-audit root',
   }) + '\n')
 }
@@ -406,3 +514,5 @@ main().catch(error => {
 
 
 
+
+

````




