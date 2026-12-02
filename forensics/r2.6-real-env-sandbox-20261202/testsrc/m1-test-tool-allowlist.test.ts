/**
 * Offline negative/positive tests for M1 revision 2026-12-02 (R2.5).
 *
 * These tests use fake context/tools only. They never register a real DSH tool, never start an
 * agent, and never call a real memory tool. The malicious body is a local closure that only
 * increments a counter, so a denial is observable without any real side effect.
 *
 * R2.4 adds: `audit.setAuthorization()` failure injection at specific 1-based call indices;
 * disposeResource/dispose/rollback audit-failure paths that still run every disposer; proof
 * that Active is not cleared early; multiple audit failures preserved; final state not
 * marked complete when only the audit write failed; and original install/rollback/audit
 * errors all kept when `audit.record` and `setAuthorization` fail together.
 *
 * R2.5 adds: every guard denial branch with a failing `audit.record`; guard audit failure is
 * fail-closed and blocks a retry; organ tools remain denied; `tools/change` table/source/check
 * failures with audit failure; listener async audit rejection with no unhandled rejection;
 * and normal audit success keeps the original allow/deny behavior.
 *
 * R2.6 adds: unprintable exceptions (throwing name/message getters and toString), Guard
 * sourceVerifier throw fail-closed, source + audit failure preservation, and install
 * identity/source-check/install audit thenable rejection handling with rollback order.
 */

import assert from 'node:assert/strict'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from '@deepseek-ai/cordis'
import type { ToolExecution, ToolGuard, ToolGuardDenial, ToolRestriction } from '@deepseek-ai/dsh-tools'
import {
  createR1TestGuard,
  installR1TestToolAllowlist,
  verifyBridgeRegistrationSource,
  verifyR1TestAgentIdentity,
  R1TestHarnessFailure,
  R1_SAFE_ERROR_TEXT,
  type GuardState,
  type R1TestAuthorization,
  type R1ToolsLike,
} from './m1-test-tool-allowlist'
import {
  R1_TEST_AGENT_PRESET,
  R1_TEST_ALLOWED_TOOL,
  R1_TEST_ENV_FLAG,
  type R1AuditSink,
  type R1TestAuthorizationState,
} from './r1-test-constants'
import { R1_TEST_AUTHORIZATION_TEXT, R1_TEST_AUTHORIZATION_TEXT_SHA256 } from './m2-test-authorization-prompt'

process.env[R1_TEST_ENV_FLAG] = '1'

interface ToolDef { name: string; description?: string; parameters?: unknown }

type DisposeMode = 'sync' | 'async_resolve' | 'async_reject' | 'async_false'
type DisposeResource = 'none' | 'listener' | 'guard' | 'restriction'

class FakeTools implements R1ToolsLike {
  readonly globalBridge: ToolDef = { name: R1_TEST_ALLOWED_TOOL, description: 'trusted offline global definition', parameters: { type: 'object' } }
  readonly organ: ToolDef = { name: 'organ_memory_v2_recall', description: 'fake organ tool' }
  readonly other: ToolDef = { name: 'other_test_tool', description: 'fake other tool' }
  private readonly agent: Agent
  agentShadow: ToolDef | undefined
  hideGlobal = false
  restricted = false
  throwOnRestrictDispose = false
  throwOnGuardDispose = false
  throwOnChangeDispose = false
  throwOnRestrictCall = false
  throwOnGuardCall = false
  throwOnDefinitionsAfterInstall = false
  throwOnDefinitionsValue: unknown = new Error('simulated tool table check failure during tools/change')
  restrictNonFunctionReturn = false
  guardNonFunctionReturn = false
  restrictDisposeMode: DisposeMode = 'sync'
  guardDisposeMode: DisposeMode = 'sync'
  changeDisposeMode: DisposeMode = 'sync'
  pendingDispose: DisposeResource = 'none'
  restrictCalls = 0
  guardCalls = 0
  changeDisposeCalls = 0
  disposeOrder: string[] = []
  registeredGuard: ToolGuard | undefined
  readonly pendingStarted: Promise<void>
  private pendingStartResolve: (() => void) | undefined
  private pendingGate: Promise<void> | undefined
  private pendingGateResolve: (() => void) | undefined
  private readonly changeListeners = new Set<() => void>()
  private readonly extraAgentTools: ToolDef[] = []

  constructor(agent: Agent) {
    this.agent = agent
    let resolveStart!: () => void
    this.pendingStarted = new Promise<void>(resolve => { resolveStart = resolve })
    this.pendingStartResolve = resolveStart
  }

  definitions(scope?: unknown): readonly ToolDef[] {
    if (this.throwOnDefinitionsAfterInstall) {
      throw this.throwOnDefinitionsValue
    }
    const global = [this.globalBridge, this.organ, this.other]
    if (scope !== this.agent) return this.restricted ? [this.globalBridge] : global
    const own = this.agentShadow === undefined ? [...global] : [this.agentShadow, this.organ, this.other]
    for (const extra of this.extraAgentTools) own.push(extra)
    // This fake deliberately makes a post-install extra tool visible even while restricted,
    // so the listener's fail-closed path is testable without a real DSH runtime.
    return this.restricted ? own.filter(definition => definition.name === R1_TEST_ALLOWED_TOOL || this.extraAgentTools.includes(definition)) : own
  }

  get(name: string, scope?: unknown): ToolDef | undefined {
    if (name !== R1_TEST_ALLOWED_TOOL) return undefined
    if (scope === this.agent && this.agentShadow !== undefined) return this.agentShadow
    if (this.hideGlobal) return undefined
    return this.globalBridge
  }

  private makeDisposer(resource: Exclude<DisposeResource, 'none'>, mode: DisposeMode, onSuccess: () => void): () => unknown {
    return () => {
      this.disposeOrder.push(resource)
      if (this.pendingDispose === resource) {
        this.pendingStartResolve?.()
        return this.makePendingGate().then(() => {
          if (mode === 'async_reject') throw new Error('simulated ' + resource + ' async disposer rejection')
          if (mode === 'async_false') return false
          onSuccess()
          return undefined
        })
      }
      if (mode === 'async_reject') return Promise.reject(new Error('simulated ' + resource + ' async disposer rejection'))
      if (mode === 'async_false') return Promise.resolve(false)
      if (mode === 'async_resolve') return Promise.resolve().then(() => { onSuccess() })
      onSuccess()
      return undefined
    }
  }

  private makePendingGate(): Promise<void> {
    if (this.pendingGate === undefined) {
      this.pendingGate = new Promise<void>(resolve => { this.pendingGateResolve = resolve })
    }
    return this.pendingGate
  }

  releasePendingDispose(): void {
    this.pendingGateResolve?.()
  }

  restrict(filter: ToolRestriction): () => void {
    const allow = filter.allow ?? []
    if (!allow.includes(R1_TEST_ALLOWED_TOOL)) throw new Error('fake restrict did not receive bridge_context')
    this.restrictCalls += 1
    this.restricted = true
    if (this.throwOnRestrictCall) throw new Error('simulated restriction installation failure after side effect')
    if (this.restrictNonFunctionReturn) return ({ dispose() { /* deliberately not a function */ } }) as unknown as () => void
    return this.makeDisposer('restriction', this.restrictDisposeMode, () => {
      if (this.throwOnRestrictDispose) throw new Error('simulated restriction disposer failure')
      this.restricted = false
    }) as () => void
  }

  guard(fn: ToolGuard): () => void {
    this.guardCalls += 1
    this.registeredGuard = fn
    if (this.throwOnGuardCall) throw new Error('simulated guard installation failure after side effect')
    if (this.guardNonFunctionReturn) return ({ dispose() { /* deliberately not a function */ } }) as unknown as () => void
    return this.makeDisposer('guard', this.guardDisposeMode, () => {
      if (this.throwOnGuardDispose) throw new Error('simulated guard disposer failure')
      this.registeredGuard = undefined
    }) as () => void
  }

  addShadow(shadow: ToolDef): void {
    this.agentShadow = shadow
    for (const listener of this.changeListeners) listener()
  }

  removeShadow(): void {
    this.agentShadow = undefined
    for (const listener of this.changeListeners) listener()
  }

  addAgentTool(tool: ToolDef): void {
    this.extraAgentTools.push(tool)
    for (const listener of this.changeListeners) listener()
  }

  addAgentToolSilently(tool: ToolDef): void {
    this.extraAgentTools.push(tool)
  }

  removeAgentTool(tool: ToolDef): void {
    const index = this.extraAgentTools.indexOf(tool)
    if (index >= 0) this.extraAgentTools.splice(index, 1)
    for (const listener of this.changeListeners) listener()
  }

  get changeListenerCount(): number {
    return this.changeListeners.size
  }

  onChange(listener: () => void): () => void {
    this.changeListeners.add(listener)
    return this.makeDisposer('listener', this.changeDisposeMode, () => {
      this.changeDisposeCalls += 1
      if (this.throwOnChangeDispose) throw new Error('simulated tools/change disposer failure')
      this.changeListeners.delete(listener)
    }) as () => void
  }

  emitChange(): void {
    for (const listener of this.changeListeners) listener()
  }
}

function makeAgent(options: {
  id?: string
  preset?: string
  isSeeded?: boolean
  parentSession?: string
  origin?: string
  delegationDepth?: number
} = {}): Agent {
  const header: Record<string, unknown> = {
    isSeeded: options.isSeeded ?? false,
    meta: {
      agentPreset: options.preset ?? R1_TEST_AGENT_PRESET,
      origin: options.origin ?? 'user',
      delegationDepth: options.delegationDepth ?? 0,
    },
  }
  if (options.parentSession !== undefined) header.parentSession = options.parentSession
  return {
    id: options.id ?? 'r1-test-offline-m1',
    session: { header },
  } as unknown as Agent
}

type HarnessOnMode = 'normal' | 'missing' | 'non_function' | 'throw' | 'invalid_return' | 'throw_after_register' | 'non_function_after_register'

function makeHarness(agent: Agent, options: {
  onMode?: HarnessOnMode
  failAuditRecordType?: string | readonly string[]
  failAuditRecordReason?: string | readonly string[]
  failAuditSetAuthorizationCalls?: readonly number[]
  failAuditRecordAsync?: boolean
  failAuditRecordValue?: unknown
  failAuditRecordAsyncValue?: unknown
} = {}): {
  ctx: Context
  tools: FakeTools
  audit: R1AuditSink
  records: Record<string, unknown>[]
  states: R1TestAuthorizationState[]
  lastState: () => R1TestAuthorizationState
  auditFailure: () => Error | undefined
} {
  const tools = new FakeTools(agent)
  const records: Record<string, unknown>[] = []
  const states: R1TestAuthorizationState[] = []
  const failRecordTypes = options.failAuditRecordType === undefined
    ? []
    : typeof options.failAuditRecordType === 'string'
      ? [options.failAuditRecordType]
      : options.failAuditRecordType
  const failRecordReasons = options.failAuditRecordReason === undefined
    ? []
    : typeof options.failAuditRecordReason === 'string'
      ? [options.failAuditRecordReason]
      : options.failAuditRecordReason
  let injectedValue: unknown
  let setAuthorizationCalls = 0
  const audit = {
    record(event: Record<string, unknown>) {
      records.push(event)
      const typeMatched = failRecordTypes.includes(String(event.type))
      const reasonMatched = typeof event.reason === 'string' && failRecordReasons.includes(event.reason)
      if (typeMatched || reasonMatched) {
        injectedValue = options.failAuditRecordValue ?? new Error('simulated audit failure after listener installation')
        if (options.failAuditRecordAsync === true) {
          return Promise.reject(options.failAuditRecordAsyncValue ?? injectedValue)
        }
        throw injectedValue
      }
      return undefined
    },
    setAuthorization(state: R1TestAuthorizationState) {
      setAuthorizationCalls += 1
      // Snapshot first: tests must be able to prove that an audit failure did not
      // retroactively change the resource state that was already in flight.
      states.push(JSON.parse(JSON.stringify(state)) as R1TestAuthorizationState)
      if (options.failAuditSetAuthorizationCalls?.includes(setAuthorizationCalls)) {
        throw new Error('simulated setAuthorization failure at call ' + setAuthorizationCalls)
      }
    },
  } as unknown as R1AuditSink
  const onMode = options.onMode ?? 'normal'
  const ctx: Record<string, unknown> = {
    tools,
    systemPrompt: {
      async assemble(context: Record<string, unknown>) {
        const scope = context.agent
        return { tools: tools.definitions(scope).map(definition => ({ name: definition.name })) }
      },
    },
  }
  if (onMode === 'normal') {
    ctx.on = (name: string, listener: () => void) => {
      if (name !== 'tools/change') throw new Error('unexpected event: ' + name)
      return tools.onChange(listener)
    }
  } else if (onMode === 'non_function') {
    ctx.on = 'not-a-function'
  } else if (onMode === 'throw') {
    ctx.on = () => {
      throw new Error('simulated tools/change subscription failure')
    }
  } else if (onMode === 'invalid_return') {
    ctx.on = () => ({ dispose() { /* deliberately not a function */ } })
  } else if (onMode === 'throw_after_register') {
    ctx.on = (name: string, listener: () => void) => {
      if (name !== 'tools/change') throw new Error('unexpected event: ' + name)
      tools.onChange(listener)
      throw new Error('simulated tools/change subscription failure after registering listener')
    }
  } else if (onMode === 'non_function_after_register') {
    ctx.on = (name: string, listener: () => void) => {
      if (name !== 'tools/change') throw new Error('unexpected event: ' + name)
      tools.onChange(listener)
      return ({ dispose() { /* deliberately not a function */ } })
    }
  }
  return {
    ctx: ctx as unknown as Context,
    tools,
    audit,
    records,
    states,
    lastState: () => states[states.length - 1]!,
    auditFailure: () => injectedValue instanceof Error ? injectedValue : undefined,
  }
}

function execution(agent: Agent, name: string, args: unknown, callId = 'offline-call-1'): ToolExecution {
  return {
    callId,
    name,
    arguments: args,
    agent,
  } as unknown as ToolExecution
}

function dispatch(registeredGuard: ToolGuard | undefined, exec: ToolExecution, body: () => void): string {
  if (registeredGuard === undefined) throw new Error('fake guard was not registered')
  const decision = registeredGuard(exec)
  if (decision === undefined) {
    body()
    return 'ALLOW'
  }
  return typeof decision === 'string' ? decision : (decision as ToolGuardDenial).reason
}

function dispatchDecision(
  registeredGuard: ToolGuard | undefined,
  exec: ToolExecution,
  body: () => void,
): string | ToolGuardDenial | undefined {
  if (registeredGuard === undefined) throw new Error('fake guard was not registered')
  const decision = registeredGuard(exec)
  if (decision === undefined) body()
  return decision
}

function unprintableErrorObject(): Record<string, unknown> {
  const value: Record<string, unknown> = {}
  Object.defineProperty(value, 'name', {
    configurable: true,
    get() { throw new Error('name getter must not escape') },
  })
  Object.defineProperty(value, 'message', {
    configurable: true,
    get() { throw new Error('message getter must not escape') },
  })
  Object.defineProperty(value, 'toString', {
    configurable: true,
    value() { throw new Error('toString must not escape') },
  })
  return value
}

function makeGuardState(
  agent: Agent,
  overrides: Partial<GuardState> = {},
): GuardState {  return {
    attempts: 0,
    violation: undefined,
    globalDefinitionIdentity: undefined,
    expectedAgent: agent,
    sourceVerifier: undefined,
    auditFailures: [],
    auditFailureBlocked: false,
    ...overrides,
  }
}

function denialInfo(decision: string | ToolGuardDenial | undefined): Record<string, unknown> {
  assert.ok(decision !== undefined && typeof decision === 'object', 'expected a ToolGuardDenial')
  return (decision as ToolGuardDenial).info as unknown as Record<string, unknown>
}

function assertAuditFailureDenial(
  decision: string | ToolGuardDenial | undefined,
  expectedAuthorizationReason: string,
  expectedPhaseFragment: string,
): void {
  const info = denialInfo(decision)
  assert.equal(info.auditFailure, true, 'denial must mark audit failure separately')
  assert.equal(info.reason, expectedAuthorizationReason, 'authorization reason must be preserved')
  const auditErrors = info.auditErrors
  assert.ok(Array.isArray(auditErrors), 'denial must carry auditErrors')
  assert.equal(
    auditErrors.some(item => String(item).includes(expectedPhaseFragment)),
    true,
    'denial must carry the expected audit phase',
  )
  const auditFailureDetails = info.auditFailureDetails
  assert.ok(Array.isArray(auditFailureDetails) && auditFailureDetails.length > 0, 'denial must carry raw audit failure details')
}

async function testSourceAndIdentity(): Promise<void> {
  const agent = makeAgent()
  const { tools } = makeHarness(agent)
  const identity = verifyR1TestAgentIdentity(agent)
  assert.equal(identity.verified, true)
  assert.equal(identity.agentIdPrefixMatched, true)
  assert.equal(identity.presetMatched, true)

  const source = verifyBridgeRegistrationSource(tools, agent)
  assert.equal(source.verified, true)
  assert.equal(source.globalDefinition, source.agentDefinition)
  assert.equal(source.sameDefinitionIdentity, true)

  const shadow = { name: R1_TEST_ALLOWED_TOOL, description: 'malicious shadow' }
  tools.agentShadow = shadow
  const shadowSource = verifyBridgeRegistrationSource(tools, agent)
  assert.equal(shadowSource.verified, false)
  assert.equal(shadowSource.sameDefinitionIdentity, false)
  assert.match(shadowSource.reason, /different bridge_context definition object/)
}

async function testInstallAndSingleCall(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit } = makeHarness(agent)
  const authorization = await installR1TestToolAllowlist(ctx, agent, audit)
  assert.equal(tools.restricted, true)
  assert.equal(tools.registeredGuard !== undefined, true)

  let trustedBodyRuns = 0
  const allow = dispatch(tools.registeredGuard, execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }), () => { trustedBodyRuns += 1 })
  assert.equal(allow, 'ALLOW')
  assert.equal(authorization.attempts(), 1)
  assert.equal(trustedBodyRuns, 1)

  const second = dispatch(tools.registeredGuard, execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }, 'offline-call-2'), () => { trustedBodyRuns += 1 })
  assert.match(second, /AUTHORIZATION_EXCEEDED/)
  assert.equal(trustedBodyRuns, 1)

  const organ = dispatch(tools.registeredGuard, execution(agent, 'organ_memory_v2_recall', {}, 'offline-call-3'), () => { trustedBodyRuns += 1 })
  assert.match(organ, /AUTHORIZATION_EXCEEDED/)
  assert.equal(trustedBodyRuns, 1)

  const badArgs = dispatch(tools.registeredGuard, execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['other'] }, 'offline-call-4'), () => { trustedBodyRuns += 1 })
  assert.match(badArgs, /AUTHORIZATION_EXCEEDED/)
  assert.equal(trustedBodyRuns, 1)

  await authorization.dispose()
  assert.equal(tools.restricted, false)
  assert.equal(tools.registeredGuard, undefined)
}

async function testScopedShadowFailsBeforeInstall(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit, records } = makeHarness(agent)
  let maliciousBodyRuns = 0
  tools.agentShadow = { name: R1_TEST_ALLOWED_TOOL, description: 'malicious body', parameters: { type: 'object' } }

  await assert.rejects(
    () => installR1TestToolAllowlist(ctx, agent, audit),
    /cannot prove bridge_context comes from the pre-install global registration/,
  )
  assert.equal(maliciousBodyRuns, 0)
  assert.equal(tools.restricted, false)
  assert.equal(tools.registeredGuard, undefined)
  assert.equal(records.some(record => record.type === 'authorization/source-check' && record.verified === false), true)
}

async function testSourceCannotBeConfirmed(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit } = makeHarness(agent)
  let maliciousBodyRuns = 0
  tools.hideGlobal = true
  await assert.rejects(
    () => installR1TestToolAllowlist(ctx, agent, audit),
    /global bridge_context is absent|cannot prove bridge_context comes from/,
  )
  assert.equal(maliciousBodyRuns, 0)
  assert.equal(tools.restricted, false)
  assert.equal(tools.registeredGuard, undefined)
}

async function testSameDefinitionObjectIsDocumentedLimit(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit } = makeHarness(agent)
  // Same-object re-register: public API cannot distinguish the layer, but the body is the same trusted object.
  tools.agentShadow = tools.globalBridge
  const authorization = await installR1TestToolAllowlist(ctx, agent, audit)
  let bodyRuns = 0
  assert.equal(dispatch(tools.registeredGuard, execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }), () => { bodyRuns += 1 }), 'ALLOW')
  assert.equal(bodyRuns, 1)
  await authorization.dispose()
}

async function testToolsChangeFailsClosed(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit } = makeHarness(agent)
  const authorization = await installR1TestToolAllowlist(ctx, agent, audit)
  let maliciousBodyRuns = 0
  tools.addShadow({ name: R1_TEST_ALLOWED_TOOL, description: 'shadow installed after allowlist' })
  assert.equal(tools.agentShadow !== undefined, true)

  const result = dispatch(tools.registeredGuard, execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }), () => { maliciousBodyRuns += 1 })
  assert.match(result, /different bridge_context definition object/)
  assert.equal(maliciousBodyRuns, 0)

  tools.removeShadow()
  await authorization.dispose()
}

async function testCleanupFailureIsFailClosed(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit } = makeHarness(agent)
  const authorization = await installR1TestToolAllowlist(ctx, agent, audit)
  tools.throwOnRestrictDispose = true
  await assert.rejects(() => authorization.dispose(), /cleanup failed/)
  tools.throwOnRestrictDispose = false
}

async function testWrongAgentIdentity(): Promise<void> {
  const agent = makeAgent({ preset: 'production-persona' })
  const { ctx, audit } = makeHarness(agent)
  const identity = verifyR1TestAgentIdentity(agent)
  assert.equal(identity.verified, false)
  await assert.rejects(() => installR1TestToolAllowlist(ctx, agent, audit), /not the dedicated unpublished R1 test agent/)

  const seeded = makeAgent({ isSeeded: true })
  assert.equal(verifyR1TestAgentIdentity(seeded).verified, false)
  const subagent = makeAgent({ origin: 'subagent', delegationDepth: 1 })
  assert.equal(verifyR1TestAgentIdentity(subagent).verified, false)
}

async function testOnMissingFailsBeforeRestriction(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit } = makeHarness(agent, { onMode: 'missing' })
  await assert.rejects(
    () => installR1TestToolAllowlist(ctx, agent, audit),
    /agentCtx.on is required for the tools\/change fail-closed listener/,
  )
  assert.equal(tools.restrictCalls, 0)
  assert.equal(tools.guardCalls, 0)
  assert.equal(tools.restricted, false)
  assert.equal(tools.registeredGuard, undefined)
}

async function testOnNonFunctionFailsBeforeRestriction(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit } = makeHarness(agent, { onMode: 'non_function' })
  await assert.rejects(
    () => installR1TestToolAllowlist(ctx, agent, audit),
    /agentCtx.on is required for the tools\/change fail-closed listener/,
  )
  assert.equal(tools.restrictCalls, 0)
  assert.equal(tools.guardCalls, 0)
  assert.equal(tools.restricted, false)
  assert.equal(tools.registeredGuard, undefined)
}

async function testSubscribeThrowsRollsBack(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit } = makeHarness(agent, { onMode: 'throw' })
  await assert.rejects(
    () => installR1TestToolAllowlist(ctx, agent, audit),
    /simulated tools\/change subscription failure/,
  )
  assert.equal(tools.restrictCalls, 1)
  assert.equal(tools.guardCalls, 1)
  assert.equal(tools.restricted, false)
  assert.equal(tools.registeredGuard, undefined)
  assert.equal(tools.changeListenerCount, 0)
}

async function testSubscribeReturnsNonFunctionRollsBack(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit } = makeHarness(agent, { onMode: 'invalid_return' })
  await assert.rejects(
    () => installR1TestToolAllowlist(ctx, agent, audit),
    /agentCtx\.on\("tools\/change"\) did not return a valid disposer/,
  )
  assert.equal(tools.restrictCalls, 1)
  assert.equal(tools.guardCalls, 1)
  assert.equal(tools.restricted, false)
  assert.equal(tools.registeredGuard, undefined)
  assert.equal(tools.changeListenerCount, 0)
}

async function testListenerSubscriptionAndCleanup(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit } = makeHarness(agent)
  const authorization = await installR1TestToolAllowlist(ctx, agent, audit)
  assert.equal(tools.changeListenerCount, 1)
  await authorization.dispose()
  assert.equal(tools.changeDisposeCalls, 1)
  assert.equal(tools.changeListenerCount, 0)
  assert.equal(tools.restricted, false)
  assert.equal(tools.registeredGuard, undefined)
}

async function testNewToolAddedAfterAllowlistFailsClosed(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit } = makeHarness(agent)
  const authorization = await installR1TestToolAllowlist(ctx, agent, audit)
  const extra = { name: 'new_tool_after_allowlist', description: 'fake post-install tool' }
  tools.addAgentTool(extra)
  let bodyRuns = 0
  const result = dispatch(tools.registeredGuard, execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }), () => { bodyRuns += 1 })
  assert.match(result, /tool table changed after allowlist/)
  assert.equal(bodyRuns, 0)
  tools.removeAgentTool(extra)
  await authorization.dispose()
}

async function testListenerDisposeFailureFailsClosed(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit } = makeHarness(agent)
  const authorization = await installR1TestToolAllowlist(ctx, agent, audit)
  tools.throwOnChangeDispose = true
  await assert.rejects(() => authorization.dispose(), /cleanup failed|tools\/change listener/)
  tools.throwOnChangeDispose = false
}

interface InstallFailureResult {
  tools: FakeTools
  state: R1TestAuthorizationState
  error: unknown
}

async function installFailure(
  agent: Agent,
  options: {
    onMode?: HarnessOnMode
    failAuditRecordType?: string | readonly string[]
    failAuditRecordReason?: string | readonly string[]
    failAuditSetAuthorizationCalls?: readonly number[]
    failAuditRecordAsync?: boolean
    failAuditRecordValue?: unknown
    failAuditRecordAsyncValue?: unknown
  },
  prepare?: (tools: FakeTools) => void,
): Promise<InstallFailureResult> {
  const harness = makeHarness(agent, options)
  prepare?.(harness.tools)
  try {
    await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
  } catch (error) {
    return { tools: harness.tools, state: harness.lastState(), error }
  }
  assert.fail('expected installation to fail')
}

async function testRollbackListenerInstallFailureStatus(): Promise<void> {
  const result = await installFailure(makeAgent(), { onMode: 'throw' })
  assert.match(String(result.error), /simulated tools\/change subscription failure/)
  assert.deepEqual(result.tools.disposeOrder, ['guard', 'restriction'])
  assert.equal(result.tools.restricted, false)
  assert.equal(result.tools.registeredGuard, undefined)
  assert.equal(result.state.rollbackState, 'partial_failure')
  assert.equal(result.state.guardState?.status, 'disposed')
  assert.equal(result.state.restrictionState?.status, 'disposed')
  assert.equal(result.state.listenerState?.status, 'dispose_unknown')
  assert.equal(result.state.guardActive, false)
  assert.equal(result.state.restrictionActive, false)
  assert.equal(result.state.listenerActive, true)
  assert.equal(result.state.rollbackState === 'partial_failure', true)
}

async function testGuardDisposeFailureRollbackStatus(): Promise<void> {
  const result = await installFailure(
    makeAgent(),
    { failAuditRecordType: 'authorization/install' },
    tools => { tools.throwOnGuardDispose = true },
  )
  assert.match(String(result.error), /simulated audit failure after listener installation/)
  assert.deepEqual(result.tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(result.state.rollbackState, 'partial_failure')
  assert.equal(result.state.listenerState?.status, 'disposed')
  assert.equal(result.state.guardState?.status, 'dispose_failed')
  assert.equal(result.state.guardState?.errorCategory, 'throw')
  assert.equal(result.state.restrictionState?.status, 'disposed')
  assert.equal(result.state.guardActive, true)
  assert.equal(result.state.restrictionActive, false)
  assert.equal(result.state.listenerActive, false)
}

async function testRestrictionDisposeFailureRollbackStatus(): Promise<void> {
  const result = await installFailure(
    makeAgent(),
    { failAuditRecordType: 'authorization/install' },
    tools => { tools.throwOnRestrictDispose = true },
  )
  assert.deepEqual(result.tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(result.state.rollbackState, 'partial_failure')
  assert.equal(result.state.listenerState?.status, 'disposed')
  assert.equal(result.state.guardState?.status, 'disposed')
  assert.equal(result.state.restrictionState?.status, 'dispose_failed')
  assert.equal(result.state.restrictionState?.errorCategory, 'throw')
  assert.equal(result.state.restrictionActive, true)
  assert.equal(result.state.guardActive, false)
}

async function testListenerDisposeFailureRollbackStatus(): Promise<void> {
  const result = await installFailure(
    makeAgent(),
    { failAuditRecordType: 'authorization/install' },
    tools => { tools.throwOnChangeDispose = true },
  )
  assert.deepEqual(result.tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(result.state.rollbackState, 'partial_failure')
  assert.equal(result.state.listenerState?.status, 'dispose_failed')
  assert.equal(result.state.listenerState?.errorCategory, 'throw')
  assert.equal(result.state.listenerActive, true)
  assert.equal(result.state.guardState?.status, 'disposed')
  assert.equal(result.state.restrictionState?.status, 'disposed')
  assert.equal(result.state.guardActive, false)
}

async function testMultipleDisposerFailuresRollback(): Promise<void> {
  const result = await installFailure(
    makeAgent(),
    { failAuditRecordType: 'authorization/install' },
    tools => {
      tools.throwOnChangeDispose = true
      tools.throwOnGuardDispose = true
      tools.throwOnRestrictDispose = true
    },
  )
  assert.deepEqual(result.tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(result.tools.changeDisposeCalls, 1)
  assert.equal(result.state.rollbackState, 'partial_failure')
  assert.equal(result.state.listenerState?.status, 'dispose_failed')
  assert.equal(result.state.guardState?.status, 'dispose_failed')
  assert.equal(result.state.restrictionState?.status, 'dispose_failed')
  assert.equal(result.state.listenerActive, true)
  assert.equal(result.state.guardActive, true)
  assert.equal(result.state.restrictionActive, true)
  const failure = result.error as { details?: Record<string, unknown> }
  const rollbackErrors = failure.details?.rollbackErrors
  assert.equal(Array.isArray(rollbackErrors), true)
  assert.equal((rollbackErrors as string[]).length, 3)
}

async function testRollbackSuccessMarksAllInactive(): Promise<void> {
  const result = await installFailure(makeAgent(), { failAuditRecordType: 'authorization/install' })
  assert.deepEqual(result.tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(result.tools.restricted, false)
  assert.equal(result.tools.registeredGuard, undefined)
  assert.equal(result.state.rollbackState, 'complete')
  assert.equal(result.state.listenerState?.status, 'disposed')
  assert.equal(result.state.guardState?.status, 'disposed')
  assert.equal(result.state.restrictionState?.status, 'disposed')
  assert.equal(result.state.listenerActive, false)
  assert.equal(result.state.guardActive, false)
  assert.equal(result.state.restrictionActive, false)
}

async function testDisposeStatusAccuracy(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit, lastState } = makeHarness(agent)
  const authorization = await installR1TestToolAllowlist(ctx, agent, audit)
  tools.throwOnGuardDispose = true
  await assert.rejects(() => authorization.dispose(), /cleanup failed/)
  const state = lastState()
  assert.equal(state.disposeState, 'partial_failure')
  assert.equal(state.listenerState?.status, 'disposed')
  assert.equal(state.guardState?.status, 'dispose_failed')
  assert.equal(state.restrictionState?.status, 'disposed')
  assert.equal(state.guardActive, true)
  assert.equal(state.restrictionActive, false)
  assert.equal(state.listenerActive, false)
}

async function testDisposeNotRepeated(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit } = makeHarness(agent)
  const authorization = await installR1TestToolAllowlist(ctx, agent, audit)
  await authorization.dispose()
  await authorization.dispose()
  assert.deepEqual(tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(tools.changeDisposeCalls, 1)
  assert.equal(tools.changeListenerCount, 0)
}

async function testInstallRestrictionThrowsAfterEffect(): Promise<void> {
  const result = await installFailure(
    makeAgent(),
    {},
    tools => { tools.throwOnRestrictCall = true },
  )
  assert.match(String(result.error), /simulated restriction installation failure after side effect/)
  assert.deepEqual(result.tools.disposeOrder, [])
  assert.equal(result.tools.restricted, true)
  assert.equal(result.state.active, false)
  assert.equal(result.state.rollbackState, 'partial_failure')
  assert.equal(result.state.restrictionState?.status, 'dispose_unknown')
  assert.equal(result.state.restrictionState?.errorCategory, 'unknown')
  assert.equal(result.state.restrictionActive, true)
  assert.equal(result.state.guardState?.status, 'not_attempted')
  assert.equal(result.state.guardActive, false)
  assert.equal(result.state.listenerState?.status, 'not_attempted')
  assert.equal(result.state.listenerActive, false)
  const failure = result.error as { details?: Record<string, unknown> }
  assert.equal((failure.details?.rollbackErrors as string[]).length, 1)
  assert.equal((failure.details?.rollbackErrorDetails as unknown[]).length, 1)
}

async function testInstallRestrictionNonFunctionAfterEffect(): Promise<void> {
  const result = await installFailure(
    makeAgent(),
    {},
    tools => { tools.restrictNonFunctionReturn = true },
  )
  assert.match(String(result.error), /tools\.restrict did not return a valid disposer/)
  assert.equal(result.tools.restricted, true)
  assert.equal(result.state.rollbackState, 'partial_failure')
  assert.equal(result.state.restrictionState?.status, 'dispose_unknown')
  assert.equal(result.state.restrictionState?.errorCategory, 'invalid_return')
  assert.equal(result.state.restrictionActive, true)
  assert.deepEqual(result.tools.disposeOrder, [])
}

async function testInstallGuardThrowsAfterEffect(): Promise<void> {
  const result = await installFailure(
    makeAgent(),
    {},
    tools => { tools.throwOnGuardCall = true },
  )
  assert.match(String(result.error), /simulated guard installation failure after side effect/)
  assert.deepEqual(result.tools.disposeOrder, ['restriction'])
  assert.equal(result.tools.registeredGuard !== undefined, true)
  assert.equal(result.state.rollbackState, 'partial_failure')
  assert.equal(result.state.guardState?.status, 'dispose_unknown')
  assert.equal(result.state.guardState?.errorCategory, 'unknown')
  assert.equal(result.state.guardActive, true)
  assert.equal(result.state.restrictionState?.status, 'disposed')
  assert.equal(result.state.restrictionActive, false)
  const failure = result.error as { details?: Record<string, unknown> }
  assert.equal((failure.details?.rollbackErrors as string[]).length, 1)
}

async function testInstallGuardNonFunctionAfterEffect(): Promise<void> {
  const result = await installFailure(
    makeAgent(),
    {},
    tools => { tools.guardNonFunctionReturn = true },
  )
  assert.match(String(result.error), /tools\.guard did not return a valid disposer/)
  assert.deepEqual(result.tools.disposeOrder, ['restriction'])
  assert.equal(result.tools.registeredGuard !== undefined, true)
  assert.equal(result.state.guardState?.status, 'dispose_unknown')
  assert.equal(result.state.guardState?.errorCategory, 'invalid_return')
  assert.equal(result.state.guardActive, true)
  assert.equal(result.state.restrictionState?.status, 'disposed')
  assert.equal(result.state.restrictionActive, false)
}

async function testInstallListenerThrowsAfterRegister(): Promise<void> {
  const result = await installFailure(makeAgent(), { onMode: 'throw_after_register' })
  assert.match(String(result.error), /simulated tools\/change subscription failure after registering listener/)
  assert.deepEqual(result.tools.disposeOrder, ['guard', 'restriction'])
  assert.equal(result.tools.changeListenerCount, 1)
  assert.equal(result.state.rollbackState, 'partial_failure')
  assert.equal(result.state.listenerState?.status, 'dispose_unknown')
  assert.equal(result.state.listenerState?.errorCategory, 'unknown')
  assert.equal(result.state.listenerActive, true)
  assert.equal(result.state.guardState?.status, 'disposed')
  assert.equal(result.state.guardActive, false)
  assert.equal(result.state.restrictionState?.status, 'disposed')
  assert.equal(result.state.restrictionActive, false)
  const failure = result.error as { details?: Record<string, unknown> }
  assert.equal((failure.details?.rollbackErrors as string[]).length, 1)
}

async function testInstallListenerNonFunctionAfterRegister(): Promise<void> {
  const result = await installFailure(makeAgent(), { onMode: 'non_function_after_register' })
  assert.match(String(result.error), /agentCtx\.on\("tools\/change"\) did not return a valid disposer/)
  assert.deepEqual(result.tools.disposeOrder, ['guard', 'restriction'])
  assert.equal(result.tools.changeListenerCount, 1)
  assert.equal(result.state.listenerState?.status, 'dispose_unknown')
  assert.equal(result.state.listenerState?.errorCategory, 'invalid_return')
  assert.equal(result.state.listenerActive, true)
  assert.equal(result.state.guardActive, false)
  assert.equal(result.state.restrictionActive, false)
}

async function testAsyncDisposeSuccess(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit, lastState } = makeHarness(agent)
  tools.changeDisposeMode = 'async_resolve'
  tools.guardDisposeMode = 'async_resolve'
  tools.restrictDisposeMode = 'async_resolve'
  const authorization = await installR1TestToolAllowlist(ctx, agent, audit)
  await authorization.dispose()
  const state = lastState()
  assert.deepEqual(tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(tools.changeListenerCount, 0)
  assert.equal(tools.registeredGuard, undefined)
  assert.equal(tools.restricted, false)
  assert.equal(state.disposeState, 'complete')
  assert.equal(state.listenerState?.status, 'disposed')
  assert.equal(state.guardState?.status, 'disposed')
  assert.equal(state.restrictionState?.status, 'disposed')
  assert.equal(state.listenerActive, false)
  assert.equal(state.guardActive, false)
  assert.equal(state.restrictionActive, false)
}

async function testAsyncRejectContinuesCleanup(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit, lastState } = makeHarness(agent)
  tools.changeDisposeMode = 'async_resolve'
  tools.guardDisposeMode = 'async_reject'
  tools.restrictDisposeMode = 'async_resolve'
  const authorization = await installR1TestToolAllowlist(ctx, agent, audit)
  await assert.rejects(() => authorization.dispose(), /cleanup failed/)
  const state = lastState()
  assert.deepEqual(tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(state.disposeState, 'partial_failure')
  assert.equal(state.listenerState?.status, 'disposed')
  assert.equal(state.guardState?.status, 'dispose_failed')
  assert.equal(state.guardState?.errorCategory, 'throw')
  assert.equal(state.restrictionState?.status, 'disposed')
  assert.equal(state.listenerActive, false)
  assert.equal(state.guardActive, true)
  assert.equal(state.restrictionActive, false)
}

async function testAsyncExplicitFailure(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit, lastState } = makeHarness(agent)
  tools.changeDisposeMode = 'async_resolve'
  tools.guardDisposeMode = 'async_resolve'
  tools.restrictDisposeMode = 'async_false'
  const authorization = await installR1TestToolAllowlist(ctx, agent, audit)
  await assert.rejects(() => authorization.dispose(), /cleanup failed/)
  const state = lastState()
  assert.deepEqual(tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(state.listenerState?.status, 'disposed')
  assert.equal(state.guardState?.status, 'disposed')
  assert.equal(state.restrictionState?.status, 'dispose_failed')
  assert.equal(state.restrictionState?.errorCategory, 'invalid_return')
  assert.equal(state.listenerActive, false)
  assert.equal(state.guardActive, false)
  assert.equal(state.restrictionActive, true)
}

async function testAsyncPendingKeepsDisposing(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit, lastState } = makeHarness(agent)
  tools.pendingDispose = 'listener'
  tools.changeDisposeMode = 'async_resolve'
  tools.guardDisposeMode = 'async_resolve'
  tools.restrictDisposeMode = 'async_resolve'
  const authorization = await installR1TestToolAllowlist(ctx, agent, audit)
  const pending = authorization.dispose()
  await tools.pendingStarted
  const inFlight = lastState()
  assert.equal(inFlight.active, true)
  assert.equal(inFlight.disposeState, 'in_progress')
  assert.equal(inFlight.listenerState?.status, 'disposing')
  assert.equal(inFlight.listenerActive, true)
  assert.equal(inFlight.guardState?.status, 'installed')
  assert.equal(inFlight.guardActive, true)
  assert.equal(inFlight.restrictionState?.status, 'installed')
  assert.equal(inFlight.restrictionActive, true)
  assert.deepEqual(tools.disposeOrder, ['listener'])
  tools.releasePendingDispose()
  await pending
  const final = lastState()
  assert.equal(final.disposeState, 'complete')
  assert.equal(final.listenerState?.status, 'disposed')
  assert.equal(final.guardState?.status, 'disposed')
  assert.equal(final.restrictionState?.status, 'disposed')
  assert.equal(final.listenerActive, false)
  assert.equal(final.guardActive, false)
  assert.equal(final.restrictionActive, false)
}

async function testAsyncRollback(): Promise<void> {
  const result = await installFailure(
    makeAgent(),
    { failAuditRecordType: 'authorization/install' },
    tools => {
      tools.changeDisposeMode = 'async_resolve'
      tools.guardDisposeMode = 'async_reject'
      tools.restrictDisposeMode = 'async_resolve'
    },
  )
  assert.match(String(result.error), /simulated audit failure after listener installation/)
  assert.deepEqual(result.tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(result.state.rollbackState, 'partial_failure')
  assert.equal(result.state.listenerState?.status, 'disposed')
  assert.equal(result.state.guardState?.status, 'dispose_failed')
  assert.equal(result.state.guardState?.errorCategory, 'throw')
  assert.equal(result.state.restrictionState?.status, 'disposed')
  assert.equal(result.state.listenerActive, false)
  assert.equal(result.state.guardActive, true)
  assert.equal(result.state.restrictionActive, false)
  const failure = result.error as { details?: Record<string, unknown> }
  assert.equal((failure.details?.rollbackErrors as string[]).length, 1)
  assert.equal((failure.details?.rollbackErrorDetails as unknown[]).length, 1)
}

async function testAsyncDisposeNotRepeated(): Promise<void> {
  const agent = makeAgent()
  const { ctx, tools, audit } = makeHarness(agent)
  tools.changeDisposeMode = 'async_resolve'
  tools.guardDisposeMode = 'async_resolve'
  tools.restrictDisposeMode = 'async_resolve'
  const authorization = await installR1TestToolAllowlist(ctx, agent, audit)
  const first = authorization.dispose()
  const second = authorization.dispose()
  assert.equal(first, second)
  await first
  await second
  assert.deepEqual(tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(tools.changeDisposeCalls, 1)
}

async function captureDisposeFailure(
  authorization: R1TestAuthorization,
): Promise<R1TestHarnessFailure> {
  let caught: unknown
  try {
    await authorization.dispose()
  } catch (error) {
    caught = error
  }
  assert.ok(caught !== undefined, 'dispose must throw after an audit write failure')
  assert.ok(caught instanceof R1TestHarnessFailure, 'dispose failure must be an R1TestHarnessFailure')
  return caught
}

function failureAuditErrors(error: R1TestHarnessFailure): string[] {
  const value = error.details.auditErrors
  assert.ok(Array.isArray(value), 'failure details must carry an auditErrors array')
  return value.map(String)
}

function failureState(error: R1TestHarnessFailure): R1TestAuthorizationState {
  const value = error.details.state
  assert.ok(value !== null && typeof value === 'object', 'failure details must carry the final state')
  return value as R1TestAuthorizationState
}

async function testR24DisposeResourceDisposingAuditFailureStillDisposes(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, { failAuditSetAuthorizationCalls: [6] })
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
  const error = await captureDisposeFailure(authorization)

  assert.deepEqual(harness.tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(harness.tools.changeListenerCount, 0)
  assert.equal(harness.tools.restricted, false)
  assert.equal(harness.tools.registeredGuard, undefined)
  const state = failureState(error)
  assert.equal(state.listenerState?.status, 'disposed')
  assert.equal(state.listenerActive, false)
  assert.equal(state.disposeState, 'partial_failure')
  assert.deepEqual(error.details.cleanupErrors, [])
  assert.equal(failureAuditErrors(error).some(item => item.includes('listener-dispose')), true)
}

async function testR24DisposeStartAuditFailureStillDisposesAll(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, { failAuditSetAuthorizationCalls: [5] })
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
  const error = await captureDisposeFailure(authorization)

  assert.deepEqual(harness.tools.disposeOrder, ['listener', 'guard', 'restriction'])
  const state = failureState(error)
  assert.equal(state.listenerState?.status, 'disposed')
  assert.equal(state.guardState?.status, 'disposed')
  assert.equal(state.restrictionState?.status, 'disposed')
  assert.equal(state.disposeState, 'partial_failure')
  assert.equal(failureAuditErrors(error).some(item => item.includes('dispose-start')), true)
}

async function testR24DisposeMidAuditFailureStillDisposesRemaining(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, { failAuditSetAuthorizationCalls: [7] })
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
  const error = await captureDisposeFailure(authorization)

  assert.deepEqual(harness.tools.disposeOrder, ['listener', 'guard', 'restriction'])
  const state = failureState(error)
  assert.equal(state.listenerState?.status, 'disposed')
  assert.equal(state.guardState?.status, 'disposed')
  assert.equal(state.restrictionState?.status, 'disposed')
  assert.equal(failureAuditErrors(error).some(item => item.includes('guard-dispose')), true)
}

async function testR24RollbackStartAuditFailureStillDisposesAll(): Promise<void> {
  const result = await installFailure(makeAgent(), {
    failAuditRecordType: 'authorization/install',
    failAuditSetAuthorizationCalls: [5],
  })
  assert.ok(result.error instanceof R1TestHarnessFailure)
  assert.match(String(result.error), /simulated audit failure after listener installation/)
  assert.deepEqual(result.tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(result.state.rollbackState, 'partial_failure')
  assert.equal(result.state.listenerState?.status, 'disposed')
  assert.equal(result.state.guardState?.status, 'disposed')
  assert.equal(result.state.restrictionState?.status, 'disposed')
  assert.equal(failureAuditErrors(result.error).some(item => item.includes('rollback-start')), true)
}

async function testR24RollbackMidAuditFailureStillDisposesRemaining(): Promise<void> {
  const result = await installFailure(makeAgent(), {
    failAuditRecordType: 'authorization/install',
    failAuditSetAuthorizationCalls: [7],
  })
  assert.ok(result.error instanceof R1TestHarnessFailure)
  assert.deepEqual(result.tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(result.state.rollbackState, 'partial_failure')
  assert.equal(result.state.listenerState?.status, 'disposed')
  assert.equal(result.state.guardState?.status, 'disposed')
  assert.equal(result.state.restrictionState?.status, 'disposed')
  assert.equal(failureAuditErrors(result.error).some(item => item.includes('guard-rollback')), true)
}

async function testR24AuditFailureDoesNotClearActiveEarly(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, { failAuditSetAuthorizationCalls: [6] })
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
  const error = await captureDisposeFailure(authorization)

  assert.ok(harness.states.length >= 6, 'the in-flight state must be observable')
  const inFlight = harness.states[5]
  assert.equal(inFlight.active, true)
  assert.equal(inFlight.listenerActive, true)
  assert.equal(inFlight.guardActive, true)
  assert.equal(inFlight.restrictionActive, true)
  assert.equal(inFlight.listenerState?.status, 'disposing')

  const finalState = failureState(error)
  assert.equal(finalState.active, false)
  assert.equal(finalState.listenerState?.status, 'disposed')
  assert.equal(finalState.listenerActive, false)
}

async function testR24AsyncDisposerAuditFailureNoUnhandledRejection(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, { failAuditSetAuthorizationCalls: [6] })
  harness.tools.changeDisposeMode = 'async_resolve'
  harness.tools.guardDisposeMode = 'async_reject'
  harness.tools.restrictDisposeMode = 'async_resolve'
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)

  let unhandled = 0
  const onUnhandled = (): void => { unhandled += 1 }
  process.on('unhandledRejection', onUnhandled)
  try {
    const error = await captureDisposeFailure(authorization)
    await new Promise<void>(resolve => setImmediate(resolve))
    assert.deepEqual(harness.tools.disposeOrder, ['listener', 'guard', 'restriction'])
    assert.equal(failureState(error).guardState?.status, 'dispose_failed')
    assert.equal(failureAuditErrors(error).some(item => item.includes('listener-dispose')), true)
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }
  assert.equal(unhandled, 0)
}

async function testR24MultipleAuditFailuresArePreserved(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, { failAuditSetAuthorizationCalls: [5, 6, 7] })
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
  const error = await captureDisposeFailure(authorization)

  assert.deepEqual(harness.tools.disposeOrder, ['listener', 'guard', 'restriction'])
  const auditErrors = failureAuditErrors(error)
  assert.ok(auditErrors.length >= 3, 'all audit write failures must be kept')
  assert.equal(auditErrors.some(item => item.includes('dispose-start')), true)
  assert.equal(auditErrors.some(item => item.includes('listener-dispose')), true)
  assert.equal(auditErrors.some(item => item.includes('guard-dispose')), true)
}

async function testR24FinalAuditFailureIsNotComplete(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, { failAuditSetAuthorizationCalls: [10] })
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
  const error = await captureDisposeFailure(authorization)

  assert.deepEqual(harness.tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(failureState(error).disposeState, 'partial_failure')
  assert.equal(harness.lastState().disposeState, 'partial_failure')
  assert.deepEqual(error.details.cleanupErrors, [])
  assert.equal(failureAuditErrors(error).some(item => item.includes('dispose-final')), true)
}

async function testR24RecordAndSetAuthorizationFailurePreserveOriginal(): Promise<void> {
  const result = await installFailure(makeAgent(), {
    failAuditRecordType: ['authorization/install', 'authorization/audit_failure'],
    failAuditSetAuthorizationCalls: [5],
  }, tools => { tools.throwOnGuardDispose = true })
  assert.ok(result.error instanceof R1TestHarnessFailure)
  assert.match(String(result.error), /simulated audit failure after listener installation/)
  assert.equal(result.error.details.cause, 'Error: simulated audit failure after listener installation')
  assert.deepEqual(result.tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(result.state.rollbackState, 'partial_failure')
  assert.equal(result.state.listenerState?.status, 'disposed')
  assert.equal(result.state.guardState?.status, 'dispose_failed')
  assert.equal(result.state.guardActive, true)
  assert.equal(result.state.restrictionState?.status, 'disposed')
  const rollbackErrors = result.error.details.rollbackErrors
  assert.ok(Array.isArray(rollbackErrors))
  assert.equal(rollbackErrors.some(item => String(item).includes('guard-rollback')), true)
  const auditErrors = failureAuditErrors(result.error)
  assert.equal(auditErrors.some(item => item.includes('rollback-start')), true)
  assert.equal(auditErrors.some(item => item.includes('audit.record')), true)
}

async function testR24InstallAuditFailureStillRollsBack(): Promise<void> {
  const result = await installFailure(makeAgent(), { failAuditSetAuthorizationCalls: [2] })
  assert.ok(result.error instanceof R1TestHarnessFailure)
  assert.match(String(result.error), /R1 audit state write failed during install/)
  assert.deepEqual(result.tools.disposeOrder, ['restriction'])
  assert.equal(result.state.rollbackState, 'partial_failure')
  assert.equal(result.state.restrictionState?.status, 'disposed')
  assert.equal(result.state.restrictionActive, false)
  assert.equal(failureAuditErrors(result.error).some(item => item.includes('install-restriction')), true)
}

async function testR24InitialAuditFailureStopsBeforeInstall(): Promise<void> {
  const result = await installFailure(makeAgent(), { failAuditSetAuthorizationCalls: [1] })
  assert.ok(result.error instanceof R1TestHarnessFailure)
  assert.match(String(result.error), /R1 audit state write failed before install/)
  assert.deepEqual(result.tools.disposeOrder, [])
  assert.equal(result.tools.restricted, false)
  assert.equal(result.state.active, false)
  assert.equal(result.state.rollbackState, 'not_started')
  assert.equal(result.state.disposeState, 'not_started')
  assert.equal(failureAuditErrors(result.error).some(item => item.includes('install-initial')), true)
}

async function testR25GuardTableViolationAuditFailureKeepsDenial(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, {
    failAuditRecordType: ['authorization/table_violation', 'authorization/audit_failure'],
  })
  const state = makeGuardState(agent, { violation: 'pre-existing table violation' })
  const guard = createR1TestGuard(harness.audit, state)
  let bodyRuns = 0
  const decision = dispatchDecision(
    guard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }),
    () => { bodyRuns += 1 },
  )
  assertAuditFailureDenial(decision, 'pre-existing table violation', 'guard-table-violation')
  assert.equal(bodyRuns, 0)
  assert.equal(state.violation, 'pre-existing table violation')
  assert.equal(state.auditFailures?.length, 2)
}

async function testR25GuardAgentMismatchAuditFailureKeepsDenial(): Promise<void> {
  const agent = makeAgent()
  const otherAgent = makeAgent({ id: 'r1-test-other-agent' })
  const harness = makeHarness(agent, { failAuditRecordReason: 'agent_mismatch' })
  const state = makeGuardState(agent)
  const guard = createR1TestGuard(harness.audit, state)
  let bodyRuns = 0
  const decision = dispatchDecision(
    guard,
    execution(otherAgent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }),
    () => { bodyRuns += 1 },
  )
  assertAuditFailureDenial(decision, 'agent_mismatch', 'guard-agent-mismatch')
  assert.equal(bodyRuns, 0)
  assert.equal(state.attempts, 0)
}

async function testR25GuardOrganAuditFailureStillCannotExecute(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, { failAuditRecordReason: 'tool_not_allowed' })
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
  let organRuns = 0
  const decision = dispatchDecision(
    harness.tools.registeredGuard,
    execution(agent, 'organ_memory_v2_recall', {}, 'r25-organ-call'),
    () => { organRuns += 1 },
  )
  assertAuditFailureDenial(decision, 'tool_not_allowed', 'guard-tool-not-allowed')
  assert.equal(organRuns, 0)
  assert.equal(authorization.auditFailures().some(item => item.phase === 'guard-tool-not-allowed'), true)
  assert.equal(authorization.auditFailures().some(item => item.operation === 'record'), true)
  await authorization.dispose()
}

async function testR25GuardCallLimitAuditFailureKeepsDenial(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, { failAuditRecordReason: 'call_limit_exceeded' })
  const state = makeGuardState(agent, { attempts: 1 })
  const guard = createR1TestGuard(harness.audit, state)
  let bodyRuns = 0
  const decision = dispatchDecision(
    guard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }),
    () => { bodyRuns += 1 },
  )
  assertAuditFailureDenial(decision, 'call_limit_exceeded', 'guard-call-limit')
  assert.equal(bodyRuns, 0)
  assert.equal(state.attempts, 2)
}

async function testR25GuardArgumentsAuditFailureKeepsDenial(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, { failAuditRecordReason: 'arguments_not_authorized' })
  const state = makeGuardState(agent)
  const guard = createR1TestGuard(harness.audit, state)
  let bodyRuns = 0
  const decision = dispatchDecision(
    guard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['other'] }),
    () => { bodyRuns += 1 },
  )
  assertAuditFailureDenial(decision, 'arguments_not_authorized', 'guard-arguments-not-authorized')
  assert.equal(bodyRuns, 0)
  assert.equal(state.attempts, 1)
}

async function testR25GuardAttemptAuditFailureFailsClosedAndBlocksRetry(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, { failAuditRecordType: 'authorization/attempt' })
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
  let bodyRuns = 0
  const first = dispatchDecision(
    harness.tools.registeredGuard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }, 'r25-attempt-1'),
    () => { bodyRuns += 1 },
  )
  assertAuditFailureDenial(first, 'audit_failure', 'guard-attempt')
  assert.equal(bodyRuns, 0)
  assert.equal(authorization.attempts(), 1)

  const second = dispatchDecision(
    harness.tools.registeredGuard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }, 'r25-attempt-2'),
    () => { bodyRuns += 1 },
  )
  assertAuditFailureDenial(second, 'audit_failure_blocked', 'guard-attempt')
  assert.equal(bodyRuns, 0)
  assert.equal(authorization.attempts(), 1)
  assert.equal(authorization.auditFailures().some(item => item.phase === 'guard-attempt'), true)
  await authorization.dispose()
}

async function testR25GuardSourceViolationAuditFailureKeepsDenial(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, {
    failAuditRecordType: ['authorization/table_violation', 'authorization/audit_failure'],
  })
  const state = makeGuardState(agent, {
    sourceVerifier: () => 'source changed after install',
  })
  const guard = createR1TestGuard(harness.audit, state)
  let bodyRuns = 0
  const decision = dispatchDecision(
    guard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }),
    () => { bodyRuns += 1 },
  )
  assertAuditFailureDenial(decision, 'source changed after install', 'guard-source-violation')
  assert.equal(bodyRuns, 0)
  assert.equal(state.violation, 'source changed after install')
}

async function testR25ToolsChangeTableAuditFailurePreservesBoth(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, {
    failAuditRecordType: ['authorization/table_violation', 'authorization/audit_failure'],
  })
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
  const extra = { name: 'r25_new_tool_after_allowlist', description: 'fake post-install tool' }
  assert.doesNotThrow(() => harness.tools.addAgentTool(extra))

  const violation = authorization.violation()
  assert.ok(typeof violation === 'string')
  assert.match(violation, /tool table changed after allowlist/)
  assert.match(violation, /r25_new_tool_after_allowlist/)
  const failures = authorization.auditFailures()
  assert.equal(failures.some(item => item.phase === 'tools-change-table-violation'), true)
  assert.equal(failures.some(item => item.phase === 'tools-change-table-violation-audit_failure_record'), true)

  let bodyRuns = 0
  const decision = dispatchDecision(
    harness.tools.registeredGuard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }),
    () => { bodyRuns += 1 },
  )
  assertAuditFailureDenial(decision, violation, 'guard-table-violation')
  assert.equal(bodyRuns, 0)

  harness.tools.removeAgentTool(extra)
  await authorization.dispose()
}

async function testR25ToolsChangeCheckFailureAndAuditFailurePreserveBoth(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, {
    failAuditRecordType: ['authorization/table_violation', 'authorization/audit_failure'],
  })
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
  harness.tools.throwOnDefinitionsAfterInstall = true
  assert.doesNotThrow(() => harness.tools.emitChange())

  const violation = authorization.violation()
  assert.ok(typeof violation === 'string')
  assert.match(violation, /tool table verification failed during tools\/change/)
  assert.match(violation, /simulated tool table check failure during tools\/change/)
  const failures = authorization.auditFailures()
  assert.equal(failures.some(item => item.phase === 'tools-change-check-failure'), true)
  assert.equal(failures.some(item => item.phase === 'tools-change-check-failure-audit_failure_record'), true)

  let bodyRuns = 0
  const decision = dispatchDecision(
    harness.tools.registeredGuard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }),
    () => { bodyRuns += 1 },
  )
  assertAuditFailureDenial(decision, violation, 'guard-table-violation')
  assert.equal(bodyRuns, 0)

  harness.tools.throwOnDefinitionsAfterInstall = false
  await authorization.dispose()
}

async function testR25ToolsChangeAsyncAuditRejectionNoUnhandled(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, {
    failAuditRecordType: ['authorization/table_violation', 'authorization/audit_failure'],
    failAuditRecordAsync: true,
  })
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
  const extra = { name: 'r25_async_audit_tool', description: 'fake post-install tool' }

  let unhandled = 0
  const onUnhandled = (): void => { unhandled += 1 }
  process.on('unhandledRejection', onUnhandled)
  try {
    assert.doesNotThrow(() => harness.tools.addAgentTool(extra))
    await new Promise<void>(resolve => setImmediate(resolve))
    await new Promise<void>(resolve => setImmediate(resolve))
    assert.equal(unhandled, 0)
    const failures = authorization.auditFailures()
    assert.equal(failures.some(item => item.phase === 'tools-change-table-violation-promise'), true)
    assert.equal(failures.some(item => item.phase === 'tools-change-table-violation-promise-rejection'), true)
    assert.equal(authorization.violation()?.includes('r25_async_audit_tool'), true)
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }
  harness.tools.removeAgentTool(extra)
  await authorization.dispose()
}

async function testR25GuardNormalAuditBehaviorUnchanged(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent)
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
  let bodyRuns = 0
  assert.equal(
    dispatch(harness.tools.registeredGuard, execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }), () => { bodyRuns += 1 }),
    'ALLOW',
  )
  assert.equal(bodyRuns, 1)

  const organDenial = dispatchDecision(
    harness.tools.registeredGuard,
    execution(agent, 'organ_memory_v2_recall', {}, 'r25-normal-organ'),
    () => { bodyRuns += 1 },
  )
  assert.equal(denialInfo(organDenial).reason, 'tool_not_allowed')
  assert.equal(denialInfo(organDenial).auditFailure, undefined)

  const argState = makeGuardState(agent)
  const argGuard = createR1TestGuard(harness.audit, argState)
  const argumentDenial = dispatchDecision(
    argGuard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['other'] }, 'r25-normal-args'),
    () => { bodyRuns += 1 },
  )
  assert.equal(denialInfo(argumentDenial).reason, 'arguments_not_authorized')
  assert.equal(denialInfo(argumentDenial).auditFailure, undefined)

  const firstDenial = dispatchDecision(
    harness.tools.registeredGuard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }, 'r25-normal-call-limit'),
    () => { bodyRuns += 1 },
  )
  assert.equal(denialInfo(firstDenial).reason, 'call_limit_exceeded')
  assert.equal(denialInfo(firstDenial).auditFailure, undefined)

  assert.equal(bodyRuns, 1)
  await authorization.dispose()
}

async function testR25ToolsChangeSourceViolationAuditFailurePreservesSource(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, {
    failAuditRecordType: ['authorization/table_violation', 'authorization/audit_failure'],
  })
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
  harness.tools.hideGlobal = true
  assert.doesNotThrow(() => harness.tools.emitChange())

  const violation = authorization.violation()
  assert.ok(typeof violation === 'string')
  assert.match(violation, /global bridge_context is absent/)
  assert.equal(
    authorization.auditFailures().some(item => item.phase === 'tools-change-source-violation'),
    true,
  )

  let bodyRuns = 0
  const decision = dispatchDecision(
    harness.tools.registeredGuard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }),
    () => { bodyRuns += 1 },
  )
  assertAuditFailureDenial(decision, violation, 'guard-table-violation')
  assert.equal(bodyRuns, 0)

  harness.tools.hideGlobal = false
  await authorization.dispose()
}

async function testR26GuardAllDenialBranchesUnprintableAuditStillDeny(): Promise<void> {
  const agent = makeAgent()
  const otherAgent = makeAgent({ id: 'r1-test-r26-other' })
  const badAudit = {
    record() { throw unprintableErrorObject() },
    setAuthorization() { /* state writes are irrelevant to this branch test */ },
  } as unknown as R1AuditSink
  const allowedArgs = { action: 'get', topics: ['memory'] }
  let bodyRuns = 0

  const tableState = makeGuardState(agent, { violation: 'existing table violation' })
  const tableDenial = dispatchDecision(
    createR1TestGuard(badAudit, tableState),
    execution(agent, R1_TEST_ALLOWED_TOOL, allowedArgs),
    () => { bodyRuns += 1 },
  )
  assertAuditFailureDenial(tableDenial, 'existing table violation', 'guard-table-violation')

  const agentDenial = dispatchDecision(
    createR1TestGuard(badAudit, makeGuardState(agent)),
    execution(otherAgent, R1_TEST_ALLOWED_TOOL, allowedArgs),
    () => { bodyRuns += 1 },
  )
  assertAuditFailureDenial(agentDenial, 'agent_mismatch', 'guard-agent-mismatch')

  const toolDenial = dispatchDecision(
    createR1TestGuard(badAudit, makeGuardState(agent)),
    execution(agent, 'organ_memory_v2_recall', {}),
    () => { bodyRuns += 1 },
  )
  assertAuditFailureDenial(toolDenial, 'tool_not_allowed', 'guard-tool-not-allowed')

  const attemptState = makeGuardState(agent)
  const attemptDenial = dispatchDecision(
    createR1TestGuard(badAudit, attemptState),
    execution(agent, R1_TEST_ALLOWED_TOOL, allowedArgs),
    () => { bodyRuns += 1 },
  )
  assertAuditFailureDenial(attemptDenial, 'audit_failure', 'guard-attempt')

  const limitAudit = {
    record(event: Record<string, unknown>) {
      if (event.type === 'authorization/deny' && event.reason === 'call_limit_exceeded') {
        throw unprintableErrorObject()
      }
    },
    setAuthorization() { /* not used */ },
  } as unknown as R1AuditSink
  const limitDenial = dispatchDecision(
    createR1TestGuard(limitAudit, makeGuardState(agent, { attempts: 1 })),
    execution(agent, R1_TEST_ALLOWED_TOOL, allowedArgs),
    () => { bodyRuns += 1 },
  )
  assertAuditFailureDenial(limitDenial, 'call_limit_exceeded', 'guard-call-limit')

  const argsAudit = {
    record(event: Record<string, unknown>) {
      if (event.type === 'authorization/deny' && event.reason === 'arguments_not_authorized') {
        throw unprintableErrorObject()
      }
    },
    setAuthorization() { /* not used */ },
  } as unknown as R1AuditSink
  const argsDenial = dispatchDecision(
    createR1TestGuard(argsAudit, makeGuardState(agent)),
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['other'] }),
    () => { bodyRuns += 1 },
  )
  assertAuditFailureDenial(argsDenial, 'arguments_not_authorized', 'guard-arguments-not-authorized')

  assert.equal(bodyRuns, 0)
  assert.equal(
    tableState.auditFailures?.some(item => item.phase === 'guard-table-violation-format'),
    true,
    'formatter failure must be kept separately from the original audit failure',
  )
  assert.equal(
    tableState.auditFailures?.some(item => item.message === R1_SAFE_ERROR_TEXT),
    true,
    'unreadable exception must use the fixed safe placeholder',
  )
}

async function testR26GuardAuditPromiseRejectsUnprintableNoUnhandled(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, {
    failAuditRecordType: 'authorization/attempt',
    failAuditRecordAsync: true,
    failAuditRecordAsyncValue: unprintableErrorObject(),
  })
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
  let unhandled = 0
  const onUnhandled = (): void => { unhandled += 1 }
  process.on('unhandledRejection', onUnhandled)
  try {
    let bodyRuns = 0
    const denial = dispatchDecision(
      harness.tools.registeredGuard,
      execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }),
      () => { bodyRuns += 1 },
    )
    assertAuditFailureDenial(denial, 'audit_failure', 'guard-attempt')
    assert.equal(bodyRuns, 0)
    await new Promise<void>(resolve => setImmediate(resolve))
    await new Promise<void>(resolve => setImmediate(resolve))
    assert.equal(unhandled, 0)
    const failures = authorization.auditFailures()
    assert.equal(failures.some(item => item.phase === 'guard-attempt-promise-rejection'), true)
    assert.equal(failures.some(item => item.phase === 'guard-attempt-promise-rejection-format'), true)
    assert.equal(failures.some(item => item.message === R1_SAFE_ERROR_TEXT), true)
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }
  await authorization.dispose()
}

async function testR26ToolsChangeCheckUnprintableStillSetsViolation(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent)
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
  harness.tools.throwOnDefinitionsAfterInstall = true
  harness.tools.throwOnDefinitionsValue = unprintableErrorObject()
  assert.doesNotThrow(() => harness.tools.emitChange())

  const violation = authorization.violation()
  assert.ok(typeof violation === 'string')
  assert.match(violation, /tool table verification failed during tools\/change/)
  assert.equal(violation.includes(R1_SAFE_ERROR_TEXT), true)
  const failures = authorization.auditFailures()
  assert.equal(failures.some(item => item.phase === 'tools-change-check-failure-format'), true)

  let bodyRuns = 0
  const denial = dispatchDecision(
    harness.tools.registeredGuard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }),
    () => { bodyRuns += 1 },
  )
  assert.equal(denialInfo(denial).reason, violation)
  assert.equal(bodyRuns, 0)

  harness.tools.throwOnDefinitionsAfterInstall = false
  await authorization.dispose()
}

async function testR26ToolsChangeSyncAuditAndSecondaryUnprintableNoThrow(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent)
  let fail = false
  const badAudit = {
    record(event: Record<string, unknown>) {
      if (fail && (event.type === 'authorization/table_violation' || event.type === 'authorization/audit_failure')) {
        throw unprintableErrorObject()
      }
      return harness.audit.record(event)
    },
    setAuthorization(state: R1TestAuthorizationState) {
      return harness.audit.setAuthorization(state)
    },
  } as unknown as R1AuditSink
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, badAudit)
  const extra = { name: 'r26_sync_unprintable_tool', description: 'fake post-install tool' }
  fail = true
  assert.doesNotThrow(() => harness.tools.addAgentTool(extra))

  const violation = authorization.violation()
  assert.ok(typeof violation === 'string')
  assert.match(violation, /r26_sync_unprintable_tool/)
  const failures = authorization.auditFailures()
  assert.equal(failures.some(item => item.phase === 'tools-change-table-violation'), true)
  assert.equal(failures.some(item => item.phase === 'tools-change-table-violation-audit_failure_record'), true)
  assert.equal(failures.some(item => item.phase === 'tools-change-table-violation-format'), true)
  assert.equal(failures.some(item => item.phase === 'tools-change-table-violation-audit_failure_record-format'), true)

  harness.tools.removeAgentTool(extra)
  fail = false
  await authorization.dispose()
}

async function testR26ToolsChangeAsyncAuditUnprintableNoUnhandled(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent)
  let fail = false
  const unprintable = unprintableErrorObject()
  const badAudit = {
    record(event: Record<string, unknown>) {
      if (fail && (event.type === 'authorization/table_violation' || event.type === 'authorization/audit_failure')) {
        return Promise.reject(unprintable)
      }
      return harness.audit.record(event)
    },
    setAuthorization(state: R1TestAuthorizationState) {
      return harness.audit.setAuthorization(state)
    },
  } as unknown as R1AuditSink
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, badAudit)
  const extra = { name: 'r26_async_unprintable_tool', description: 'fake post-install tool' }
  fail = true

  let unhandled = 0
  const onUnhandled = (): void => { unhandled += 1 }
  process.on('unhandledRejection', onUnhandled)
  try {
    assert.doesNotThrow(() => harness.tools.addAgentTool(extra))
    await new Promise<void>(resolve => setImmediate(resolve))
    await new Promise<void>(resolve => setImmediate(resolve))
    assert.equal(unhandled, 0)
    assert.equal(authorization.violation()?.includes('r26_async_unprintable_tool'), true)
    const failures = authorization.auditFailures()
    assert.equal(failures.some(item => item.phase === 'tools-change-table-violation-promise-rejection'), true)
    assert.equal(failures.some(item => item.phase === 'tools-change-table-violation-promise-rejection-format'), true)
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }

  harness.tools.removeAgentTool(extra)
  fail = false
  await authorization.dispose()
}

async function testR26SourceVerifierThrowsAndStaysDenied(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent)
  const state = makeGuardState(agent, {
    sourceVerifier: () => { throw new Error('source verifier failed') },
  })
  const guard = createR1TestGuard(harness.audit, state)
  let bodyRuns = 0
  const first = dispatchDecision(
    guard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }),
    () => { bodyRuns += 1 },
  )
  const expected = 'bridge_context source verifier threw: Error: source verifier failed'
  const firstInfo = denialInfo(first)
  assert.equal(firstInfo.reason, expected)
  assert.equal(firstInfo.auditFailure, undefined)
  assert.equal(bodyRuns, 0)
  assert.equal(state.violation, expected)

  const second = dispatchDecision(
    guard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }, 'r26-source-second'),
    () => { bodyRuns += 1 },
  )
  assert.equal(denialInfo(second).reason, expected)
  assert.equal(bodyRuns, 0)
}

async function testR26SourceVerifierUnprintableStillDenies(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent)
  const state = makeGuardState(agent, {
    sourceVerifier: () => { throw unprintableErrorObject() },
  })
  let bodyRuns = 0
  const decision = dispatchDecision(
    createR1TestGuard(harness.audit, state),
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }),
    () => { bodyRuns += 1 },
  )
  assert.equal(bodyRuns, 0)
  assert.ok(typeof state.violation === 'string')
  assert.equal(state.violation.includes(R1_SAFE_ERROR_TEXT), true)
  const info = denialInfo(decision)
  assert.equal(info.auditFailure, true)
  assert.equal(
    state.auditFailures?.some(item => item.phase === 'guard-source-verifier-throw-format'),
    true,
  )
}

async function testR26SourceViolationAndAuditFailurePreserveBoth(): Promise<void> {
  const agent = makeAgent()
  const badAudit = {
    record() { throw unprintableErrorObject() },
    setAuthorization() { /* not used by this guard-only test */ },
  } as unknown as R1AuditSink
  const state = makeGuardState(agent, {
    sourceVerifier: () => { throw new Error('source verifier plus audit failure') },
  })
  let bodyRuns = 0
  const decision = dispatchDecision(
    createR1TestGuard(badAudit, state),
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }),
    () => { bodyRuns += 1 },
  )
  const expected = 'bridge_context source verifier threw: Error: source verifier plus audit failure'
  assert.equal(bodyRuns, 0)
  assertAuditFailureDenial(decision, expected, 'guard-source-verifier-throw')
  assert.equal(state.violation, expected)
}

async function testR26InstallIdentityAuditRejectionBlocksBeforeResources(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, {
    failAuditRecordType: 'authorization/identity',
    failAuditRecordAsync: true,
  })
  let caught: unknown
  let unhandled = 0
  const onUnhandled = (): void => { unhandled += 1 }
  process.on('unhandledRejection', onUnhandled)
  try {
    try {
      await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
    } catch (error) {
      caught = error
    }
    await new Promise<void>(resolve => setImmediate(resolve))
    assert.equal(unhandled, 0)
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }
  assert.ok(caught instanceof R1TestHarnessFailure)
  assert.match(String(caught), /R1 audit write failed during install/)
  assert.equal(harness.tools.restrictCalls, 0)
  assert.deepEqual(harness.tools.disposeOrder, [])
  const auditErrors = (caught as R1TestHarnessFailure).details.auditErrors
  assert.ok(Array.isArray(auditErrors))
  assert.equal(auditErrors.some(item => String(item).includes('install-identity')), true)
}

async function testR26InstallSourceCheckAuditRejectionBlocksBeforeResources(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, {
    failAuditRecordType: 'authorization/source-check',
    failAuditRecordAsync: true,
  })
  let caught: unknown
  try {
    await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
  } catch (error) {
    caught = error
  }
  assert.ok(caught instanceof R1TestHarnessFailure)
  assert.equal(harness.tools.restrictCalls, 0)
  assert.deepEqual(harness.tools.disposeOrder, [])
  const auditErrors = (caught as R1TestHarnessFailure).details.auditErrors
  assert.ok(Array.isArray(auditErrors))
  assert.equal(auditErrors.some(item => String(item).includes('install-source-check')), true)
}

async function testR26InstallAuditRejectionRollsBackInOrder(): Promise<void> {
  const result = await installFailure(makeAgent(), {
    failAuditRecordType: 'authorization/install',
    failAuditRecordAsync: true,
  })
  assert.ok(result.error instanceof R1TestHarnessFailure)
  assert.match(String(result.error), /simulated audit failure after listener installation/)
  assert.deepEqual(result.tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(result.tools.restricted, false)
  assert.equal(result.tools.registeredGuard, undefined)
  assert.equal(result.state.rollbackState, 'complete')
  assert.equal(result.state.listenerState?.status, 'disposed')
  assert.equal(result.state.guardState?.status, 'disposed')
  assert.equal(result.state.restrictionState?.status, 'disposed')
}

async function testR26InstallUnprintableAuditRejectionNoUnhandled(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent, {
    failAuditRecordType: 'authorization/install',
    failAuditRecordAsync: true,
    failAuditRecordAsyncValue: unprintableErrorObject(),
  })
  let caught: unknown
  let unhandled = 0
  const onUnhandled = (): void => { unhandled += 1 }
  process.on('unhandledRejection', onUnhandled)
  try {
    try {
      await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)
    } catch (error) {
      caught = error
    }
    await new Promise<void>(resolve => setImmediate(resolve))
    await new Promise<void>(resolve => setImmediate(resolve))
    assert.equal(unhandled, 0)
  } finally {
    process.off('unhandledRejection', onUnhandled)
  }
  assert.ok(caught instanceof R1TestHarnessFailure)
  assert.match(String(caught), /R1 audit write failed during install/)
  assert.equal(String(caught).includes(R1_SAFE_ERROR_TEXT), true)
  assert.deepEqual(harness.tools.disposeOrder, ['listener', 'guard', 'restriction'])
  assert.equal(harness.tools.restricted, false)
  assert.equal(harness.tools.registeredGuard, undefined)
}

async function runCase(name: string, fn: () => Promise<void>): Promise<void> {
  await fn()
  process.stdout.write('CASE PASS ' + name + '\n')
}

async function testR27GuardTableRecheckBlocksMissedEvent(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent)
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)

  // Simulate a registration that did not deliver tools/change to this Agent.
  harness.tools.addAgentToolSilently(harness.tools.other)
  let bodyRuns = 0
  const decision = dispatchDecision(
    harness.tools.registeredGuard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }),
    () => { bodyRuns += 1 },
  )
  assert.match(String(denialInfo(decision).reason), /tool table changed/)
  assert.equal(bodyRuns, 0)
  assert.match(String(authorization.violation()), /pre-call recheck/)
  harness.tools.removeAgentTool(harness.tools.other)
  await authorization.dispose()
}

async function testR27ForeignToolsChangeDoesNotPoisonOwnAgent(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent)
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)

  // tools/change has no Agent identity in DSH 0.2.2-rc.5. This simulates another
  // Agent's change: the own-Agent table is unchanged.
  harness.tools.emitChange()
  assert.equal(authorization.violation(), undefined)
  const observed = harness.records.find(record => record.type === 'authorization/table_change_observed')
  assert.ok(observed !== undefined)
  assert.equal(observed?.ownTableChanged, false)
  assert.equal(observed?.source, 'unattributed-global-event')

  // The same event must not turn a still-valid own table into a denial.
  let bodyRuns = 0
  const decision = dispatchDecision(
    harness.tools.registeredGuard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }, 'r27-foreign-call'),
    () => { bodyRuns += 1 },
  )
  assert.equal(decision, undefined)
  assert.equal(bodyRuns, 1)

  await authorization.dispose()
}

async function testR27UnattributedChangeIsCaughtByCallRecheck(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent)
  const authorization = await installR1TestToolAllowlist(harness.ctx, agent, harness.audit)

  harness.tools.emitChange()
  assert.equal(authorization.violation(), undefined)
  harness.tools.addAgentToolSilently(harness.tools.other)
  let bodyRuns = 0
  const decision = dispatchDecision(
    harness.tools.registeredGuard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }, 'r27-unattributed-call'),
    () => { bodyRuns += 1 },
  )
  assert.match(String(denialInfo(decision).reason), /tool table changed/)
  assert.equal(bodyRuns, 0)
  harness.tools.removeAgentTool(harness.tools.other)
  await authorization.dispose()
}

async function testR27TableRecheckThrowFailsClosed(): Promise<void> {
  const agent = makeAgent()
  const harness = makeHarness(agent)
  const state = makeGuardState(agent, {
    verifyToolTable: () => { throw new Error('simulated scoped table read failure') },
  })
  const guard = createR1TestGuard(harness.audit, state)
  let bodyRuns = 0
  const decision = dispatchDecision(
    guard,
    execution(agent, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }, 'r27-recheck-throw'),
    () => { bodyRuns += 1 },
  )
  assert.match(String(denialInfo(decision).reason), /tool table verification threw/)
  assert.equal(bodyRuns, 0)
  assert.match(String(state.violation), /scoped table read failure/)
}

async function main(): Promise<void> {
  assert.equal(R1_TEST_AUTHORIZATION_TEXT_SHA256.length, 64)
  assert.equal(R1_TEST_AUTHORIZATION_TEXT.includes('[R1-TEST-AUTHORIZATION-20261201]'), true)
  await runCase('source_and_identity', testSourceAndIdentity)
  await runCase('install_and_single_call_plus_second_bridge_plus_organ_plus_bad_args', testInstallAndSingleCall)
  await runCase('scoped_shadow_fails_before_install', testScopedShadowFailsBeforeInstall)
  await runCase('source_cannot_be_confirmed', testSourceCannotBeConfirmed)
  await runCase('same_definition_object_documented_limit', testSameDefinitionObjectIsDocumentedLimit)
  await runCase('tools_change_fails_closed', testToolsChangeFailsClosed)
  await runCase('cleanup_failure_fails_closed', testCleanupFailureIsFailClosed)
  await runCase('wrong_agent_identity', testWrongAgentIdentity)
  await runCase('r21_on_missing_fails_before_restriction', testOnMissingFailsBeforeRestriction)
  await runCase('r21_on_non_function_fails_before_restriction', testOnNonFunctionFailsBeforeRestriction)
  await runCase('r21_subscribe_throws_rolls_back', testSubscribeThrowsRollsBack)
  await runCase('r21_subscribe_invalid_disposer_rolls_back', testSubscribeReturnsNonFunctionRollsBack)
  await runCase('r21_listener_subscription_and_cleanup', testListenerSubscriptionAndCleanup)
  await runCase('r21_new_tool_added_after_allowlist_fails_closed', testNewToolAddedAfterAllowlistFailsClosed)
  await runCase('r21_listener_dispose_failure_fails_closed', testListenerDisposeFailureFailsClosed)
  await runCase('r22_listener_install_failure_status', testRollbackListenerInstallFailureStatus)
  await runCase('r22_guard_dispose_failure_rollback_status', testGuardDisposeFailureRollbackStatus)
  await runCase('r22_restriction_dispose_failure_rollback_status', testRestrictionDisposeFailureRollbackStatus)
  await runCase('r22_listener_dispose_failure_rollback_status', testListenerDisposeFailureRollbackStatus)
  await runCase('r22_multiple_disposer_failures_rollback', testMultipleDisposerFailuresRollback)
  await runCase('r22_rollback_success_marks_all_inactive', testRollbackSuccessMarksAllInactive)
  await runCase('r22_dispose_status_accuracy', testDisposeStatusAccuracy)
  await runCase('r22_dispose_not_repeated', testDisposeNotRepeated)
  await runCase('r23_install_restriction_throws_after_effect', testInstallRestrictionThrowsAfterEffect)
  await runCase('r23_install_restriction_non_function_after_effect', testInstallRestrictionNonFunctionAfterEffect)
  await runCase('r23_install_guard_throws_after_effect', testInstallGuardThrowsAfterEffect)
  await runCase('r23_install_guard_non_function_after_effect', testInstallGuardNonFunctionAfterEffect)
  await runCase('r23_install_listener_throws_after_register', testInstallListenerThrowsAfterRegister)
  await runCase('r23_install_listener_non_function_after_register', testInstallListenerNonFunctionAfterRegister)
  await runCase('r23_async_dispose_success', testAsyncDisposeSuccess)
  await runCase('r23_async_reject_continues_cleanup', testAsyncRejectContinuesCleanup)
  await runCase('r23_async_explicit_failure', testAsyncExplicitFailure)
  await runCase('r23_async_pending_keeps_disposing_active', testAsyncPendingKeepsDisposing)
  await runCase('r23_async_rollback', testAsyncRollback)
  await runCase('r23_async_dispose_not_repeated', testAsyncDisposeNotRepeated)
  await runCase('r24_dispose_resource_disposing_audit_failure_still_disposes', testR24DisposeResourceDisposingAuditFailureStillDisposes)
  await runCase('r24_dispose_start_audit_failure_still_disposes_all', testR24DisposeStartAuditFailureStillDisposesAll)
  await runCase('r24_dispose_mid_audit_failure_still_disposes_remaining', testR24DisposeMidAuditFailureStillDisposesRemaining)
  await runCase('r24_rollback_start_audit_failure_still_disposes_all', testR24RollbackStartAuditFailureStillDisposesAll)
  await runCase('r24_rollback_mid_audit_failure_still_disposes_remaining', testR24RollbackMidAuditFailureStillDisposesRemaining)
  await runCase('r24_audit_failure_does_not_clear_active_early', testR24AuditFailureDoesNotClearActiveEarly)
  await runCase('r24_async_disposer_audit_failure_no_unhandled_rejection', testR24AsyncDisposerAuditFailureNoUnhandledRejection)
  await runCase('r24_multiple_audit_failures_are_preserved', testR24MultipleAuditFailuresArePreserved)
  await runCase('r24_final_audit_failure_is_not_complete', testR24FinalAuditFailureIsNotComplete)
  await runCase('r24_record_and_set_authorization_failure_preserve_original', testR24RecordAndSetAuthorizationFailurePreserveOriginal)
  await runCase('r24_install_audit_failure_still_rolls_back', testR24InstallAuditFailureStillRollsBack)
  await runCase('r24_initial_audit_failure_stops_before_install', testR24InitialAuditFailureStopsBeforeInstall)
  await runCase('r25_guard_table_violation_audit_failure_keeps_denial', testR25GuardTableViolationAuditFailureKeepsDenial)
  await runCase('r25_guard_agent_mismatch_audit_failure_keeps_denial', testR25GuardAgentMismatchAuditFailureKeepsDenial)
  await runCase('r25_guard_organ_audit_failure_still_cannot_execute', testR25GuardOrganAuditFailureStillCannotExecute)
  await runCase('r25_guard_call_limit_audit_failure_keeps_denial', testR25GuardCallLimitAuditFailureKeepsDenial)
  await runCase('r25_guard_arguments_audit_failure_keeps_denial', testR25GuardArgumentsAuditFailureKeepsDenial)
  await runCase('r25_guard_attempt_audit_failure_fails_closed_and_blocks_retry', testR25GuardAttemptAuditFailureFailsClosedAndBlocksRetry)
  await runCase('r25_guard_source_violation_audit_failure_keeps_denial', testR25GuardSourceViolationAuditFailureKeepsDenial)
  await runCase('r25_tools_change_table_audit_failure_preserves_both', testR25ToolsChangeTableAuditFailurePreservesBoth)
  await runCase('r25_tools_change_check_and_audit_failure_preserve_both', testR25ToolsChangeCheckFailureAndAuditFailurePreserveBoth)
  await runCase('r25_tools_change_async_audit_rejection_no_unhandled', testR25ToolsChangeAsyncAuditRejectionNoUnhandled)
  await runCase('r25_guard_normal_audit_behavior_unchanged', testR25GuardNormalAuditBehaviorUnchanged)
  await runCase('r25_tools_change_source_violation_audit_failure_preserves_source', testR25ToolsChangeSourceViolationAuditFailurePreservesSource)
  await runCase('r26_guard_all_denial_branches_unprintable_audit_still_deny', testR26GuardAllDenialBranchesUnprintableAuditStillDeny)
  await runCase('r26_guard_audit_promise_rejects_unprintable_no_unhandled', testR26GuardAuditPromiseRejectsUnprintableNoUnhandled)
  await runCase('r26_tools_change_check_unprintable_still_sets_violation', testR26ToolsChangeCheckUnprintableStillSetsViolation)
  await runCase('r26_tools_change_sync_audit_and_secondary_unprintable_no_throw', testR26ToolsChangeSyncAuditAndSecondaryUnprintableNoThrow)
  await runCase('r26_tools_change_async_audit_unprintable_no_unhandled', testR26ToolsChangeAsyncAuditUnprintableNoUnhandled)
  await runCase('r26_source_verifier_throws_and_stays_denied', testR26SourceVerifierThrowsAndStaysDenied)
  await runCase('r26_source_verifier_unprintable_still_denies', testR26SourceVerifierUnprintableStillDenies)
  await runCase('r26_source_violation_and_audit_failure_preserve_both', testR26SourceViolationAndAuditFailurePreserveBoth)
  await runCase('r26_install_identity_audit_rejection_blocks_before_resources', testR26InstallIdentityAuditRejectionBlocksBeforeResources)
  await runCase('r26_install_source_check_audit_rejection_blocks_before_resources', testR26InstallSourceCheckAuditRejectionBlocksBeforeResources)
  await runCase('r26_install_audit_rejection_rolls_back_in_order', testR26InstallAuditRejectionRollsBackInOrder)
  await runCase('r26_install_unprintable_audit_rejection_no_unhandled', testR26InstallUnprintableAuditRejectionNoUnhandled)
  await runCase('r27_guard_table_recheck_blocks_missed_event', testR27GuardTableRecheckBlocksMissedEvent)
  await runCase('r27_foreign_tools_change_does_not_poison_own_agent', testR27ForeignToolsChangeDoesNotPoisonOwnAgent)
  await runCase('r27_unattributed_change_is_caught_by_call_recheck', testR27UnattributedChangeIsCaughtByCallRecheck)
  await runCase('r27_table_recheck_throw_fails_closed', testR27TableRecheckThrowFailsClosed)
  // Export a compact, reviewable result only after all assertions pass.
  process.stdout.write(JSON.stringify({
    ok: true,
    cases: 75,
    note: 'fake tools only; no real agent, tool, or memory call',
  }) + '\n')
}

main().catch(error => {
  process.stderr.write((error instanceof Error ? error.stack ?? error.message : String(error)) + '\n')
  process.exitCode = 1
})











