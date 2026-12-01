/**
 * Offline negative/positive tests for M1 revision 2026-12-02 (R2.2).
 *
 * These tests use fake context/tools only. They never register a real DSH tool, never start an
 * agent, and never call a real memory tool. The malicious body is a local closure that only
 * increments a counter, so a denial is observable without any real side effect.
 */

import assert from 'node:assert/strict'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from '@deepseek-ai/cordis'
import type { ToolExecution, ToolGuard, ToolGuardDenial, ToolRestriction } from '@deepseek-ai/dsh-tools'
import {
  installR1TestToolAllowlist,
  verifyBridgeRegistrationSource,
  verifyR1TestAgentIdentity,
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
  restrictCalls = 0
  guardCalls = 0
  changeDisposeCalls = 0
  disposeOrder: string[] = []
  registeredGuard: ToolGuard | undefined
  private readonly changeListeners = new Set<() => void>()
  private readonly extraAgentTools: ToolDef[] = []

  constructor(agent: Agent) {
    this.agent = agent
  }

  definitions(scope?: unknown): readonly ToolDef[] {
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

  restrict(filter: ToolRestriction): () => void {
    const allow = filter.allow ?? []
    if (!allow.includes(R1_TEST_ALLOWED_TOOL)) throw new Error('fake restrict did not receive bridge_context')
    this.restrictCalls += 1
    this.restricted = true
    return () => {
      this.disposeOrder.push('restriction')
      if (this.throwOnRestrictDispose) throw new Error('simulated restriction disposer failure')
      this.restricted = false
    }
  }

  guard(fn: ToolGuard): () => void {
    this.guardCalls += 1
    this.registeredGuard = fn
    return () => {
      this.disposeOrder.push('guard')
      if (this.throwOnGuardDispose) throw new Error('simulated guard disposer failure')
      this.registeredGuard = undefined
    }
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
    return () => {
      this.disposeOrder.push('listener')
      this.changeDisposeCalls += 1
      if (this.throwOnChangeDispose) throw new Error('simulated tools/change disposer failure')
      this.changeListeners.delete(listener)
    }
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

type HarnessOnMode = 'normal' | 'missing' | 'non_function' | 'throw' | 'invalid_return'

function makeHarness(agent: Agent, options: { onMode?: HarnessOnMode; failAuditRecordType?: string } = {}): {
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
  let injectedError: Error | undefined
  const audit: R1AuditSink = {
    record(event) {
      records.push(event)
      if (options.failAuditRecordType !== undefined && event.type === options.failAuditRecordType && injectedError === undefined) {
        injectedError = new Error('simulated audit failure after listener installation')
        throw injectedError
      }
    },
    setAuthorization(state: R1TestAuthorizationState) {
      states.push(JSON.parse(JSON.stringify(state)) as R1TestAuthorizationState)
    },
  }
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
  }
  return {
    ctx: ctx as unknown as Context,
    tools,
    audit,
    records,
    states,
    lastState: () => states[states.length - 1]!,
    auditFailure: () => injectedError,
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
  options: { onMode?: HarnessOnMode; failAuditRecordType?: string },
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
  assert.equal(result.state.listenerActive, false)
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

async function runCase(name: string, fn: () => Promise<void>): Promise<void> {
  await fn()
  process.stdout.write('CASE PASS ' + name + '\n')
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
  // Export a compact, reviewable result only after all assertions pass.
  process.stdout.write(JSON.stringify({
    ok: true,
    cases: 24,
    note: 'fake tools only; no real agent, tool, or memory call',
  }) + '\n')
}

main().catch(error => {
  process.stderr.write((error instanceof Error ? error.stack ?? error.message : String(error)) + '\n')
  process.exitCode = 1
})








