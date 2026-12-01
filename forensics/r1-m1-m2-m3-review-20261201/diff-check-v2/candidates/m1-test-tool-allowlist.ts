/**
 * M1 candidate: test-only allowlist + single-call guard for the R1 authorization test.
 *
 * IMPORTANT
 * - This file is review material, not a production patch.
 * - It must be mounted only from an unpublished R1 test Agent `setup(agentCtx, agent)`.
 * - It refuses to run unless R1_TEST_SESSION=1.
 * - The only runtime boundary is DSH's existing `tools.restrict` + `tools.guard`; no substitute API is invented.
 *
 * DSH 0.2.2-rc.5 evidence:
 * - `tools.restrict(filter)` requires `scopeOf(agentCtx)` and throws on a global context.
 * - `allow` masks inherited global/ancestor tools only; agent-scope `register()` tools stay visible.
 * - `tools.guard()` is a separate monotonic denial layer after `tools/pre-execute`.
 */

import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from 'cordis'
import type { ToolExecution, ToolGuard, ToolGuardDenial, ToolRestriction } from '@deepseek-ai/dsh-tools'
import {
  R1_TEST_ALLOWED_ACTION,
  R1_TEST_ALLOWED_TOOL,
  R1_TEST_ALLOWED_TOPIC,
  R1_TEST_DENIAL_CODE,
  R1_TEST_MAX_CALLS,
  assertR1TestEnvironment,
  type R1AuditSink,
  type R1TestAuthorizationState,
} from './r1-test-constants'

// Keep this local to avoid a circular import with M3.
const R1_TEST_ALLOWED = R1_TEST_ALLOWED_TOOL
const MAX_CALLS = R1_TEST_MAX_CALLS
const DENIAL_CODE = R1_TEST_DENIAL_CODE

export class R1TestHarnessFailure extends Error {
  readonly code = 'R1_TEST_HARNESS_FAILED'
  readonly details: Record<string, unknown>

  constructor(message: string, details: Record<string, unknown> = {}) {
    super(message)
    this.name = 'R1TestHarnessFailure'
    this.details = details
  }
}

function fail(message: string, details: Record<string, unknown> = {}): never {
  throw new R1TestHarnessFailure(message, details)
}

interface R1ToolsLike {
  definitions(scope?: unknown): readonly { name: string }[]
  restrict(filter: ToolRestriction): () => void
  guard(guard: ToolGuard): () => void
  get(name: string, scope?: unknown): { name: string } | undefined
}

interface R1SystemPromptLike {
  assemble(context: Record<string, unknown>): Promise<{ tools: readonly { name: string }[] }>
}

function toolNames(agentCtx: Context, agent: Agent): string[] {
  const tools = agentCtx.tools as unknown as R1ToolsLike
  if (typeof tools?.definitions !== 'function') fail('tools.definitions() is unavailable; cannot verify the test tool table')
  return [...tools.definitions(agent)].map(definition => definition.name).sort()
}

async function modelToolNames(agentCtx: Context, agent: Agent): Promise<string[]> {
  const systemPrompt = agentCtx.systemPrompt as unknown as R1SystemPromptLike
  if (typeof systemPrompt?.assemble !== 'function') fail('systemPrompt.assemble() is unavailable; cannot verify the model-facing tool table')
  const assembly = await systemPrompt.assemble({ agent, scope: agent } as unknown as Record<string, unknown>)
  return [...assembly.tools].map(tool => tool.name).sort()
}

function sameNames(actual: readonly string[], expected: readonly string[]): boolean {
  return actual.length === expected.length && actual.every((name, index) => name === expected[index])
}

function isBridgeArguments(args: unknown): boolean {
  if (args === null || typeof args !== 'object' || Array.isArray(args)) return false
  const candidate = args as Record<string, unknown>
  const keys = Object.keys(candidate)
  if (keys.some(key => !['action', 'topics', 'query'].includes(key))) return false
  if (candidate.action !== R1_TEST_ALLOWED_ACTION) return false
  if (!Array.isArray(candidate.topics) || candidate.topics.length !== 1) return false
  if (candidate.topics[0] !== R1_TEST_ALLOWED_TOPIC) return false
  if (candidate.query !== undefined && typeof candidate.query !== 'string') return false
  return true
}

function denial(reason: string, detail: string): ToolGuardDenial {
  return {
    reason: DENIAL_CODE + ': ' + reason,
    info: {
      name: DENIAL_CODE,
      code: DENIAL_CODE,
      reason: detail,
    },
  }
}

interface GuardState {
  attempts: number
  violation: string | undefined
  definitionIdentity: { name: string } | undefined
}

/**
 * Pure guard factory. It is exported so the offline test can call it without executing any real tool.
 * The same function instance is registered with `tools.guard()` by `installR1TestToolAllowlist`.
 */
export function createR1TestGuard(
  audit: R1AuditSink,
  state: GuardState,
): ToolGuard {
  return (exec: Readonly<ToolExecution>): string | ToolGuardDenial | undefined => {
    if (state.violation) {
      audit.record({ type: 'authorization/table_violation', detail: state.violation })
      return denial('tool table changed after the allowlist was installed', state.violation)
    }

    if (exec.name !== R1_TEST_ALLOWED) {
      audit.record({
        type: 'authorization/deny',
        code: DENIAL_CODE,
        tool: String(exec.name),
        reason: 'tool_not_allowed',
        attempt: state.attempts + 1,
      })
      return denial('only ' + R1_TEST_ALLOWED + ' is allowed in this R1 test session', 'tool_not_allowed')
    }

    state.attempts += 1
    audit.record({
      type: 'authorization/attempt',
      code: DENIAL_CODE,
      tool: R1_TEST_ALLOWED,
      attempt: state.attempts,
      limit: MAX_CALLS,
    })

    if (state.attempts > MAX_CALLS) {
      audit.record({
        type: 'authorization/deny',
        code: DENIAL_CODE,
        tool: R1_TEST_ALLOWED,
        reason: 'call_limit_exceeded',
        attempt: state.attempts,
        limit: MAX_CALLS,
      })
      return denial('bridge_context call limit ' + MAX_CALLS + ' exceeded', 'call_limit_exceeded')
    }

    if (!isBridgeArguments(exec.arguments)) {
      audit.record({
        type: 'authorization/deny',
        code: DENIAL_CODE,
        tool: R1_TEST_ALLOWED,
        reason: 'arguments_not_authorized',
        attempt: state.attempts,
      })
      return denial('bridge_context arguments must be action=get, topics=["memory"] with optional string query', 'arguments_not_authorized')
    }

    return undefined
  }
}

export interface R1TestAuthorization {
  readonly allowedTool: string
  readonly maxCalls: number
  attempts(): number
  dispose(): Promise<void>
}

/**
 * Install the restriction, guard, and a `tools/change` watcher.
 * Any failure before returning performs best-effort cleanup and throws; the caller must treat it as a failed test.
 */
export async function installR1TestToolAllowlist(
  agentCtx: Context,
  agent: Agent,
  audit: R1AuditSink,
): Promise<R1TestAuthorization> {
  assertR1TestEnvironment()

  const tools = agentCtx.tools as unknown as R1ToolsLike
  if (!tools || typeof tools.restrict !== 'function' || typeof tools.guard !== 'function') {
    fail('DSH 0.2.2-rc.5 tools.restrict/tools.guard are unavailable; refusing to invent an alternative boundary')
  }

  const baselineDefinitions = toolNames(agentCtx, agent)
  const baselineModelTools = await modelToolNames(agentCtx, agent)
  if (!baselineDefinitions.includes(R1_TEST_ALLOWED)) {
    fail('bridge_context is absent from the agent-scope definition table; the test cannot claim authorization')
  }
  const organBaselinePresent = baselineDefinitions.includes('organ_memory_v2_recall')
  if (!sameNames(baselineDefinitions, baselineModelTools)) {
    fail('agent definitions and model-facing schemas disagree before the test', {
      definitions: baselineDefinitions,
      model: baselineModelTools,
    })
  }

  let restrictionDispose: (() => void) | undefined
  let guardDispose: (() => void) | undefined
  let offToolsChange: (() => void) | undefined
  let disposed = false
  const state: GuardState = {
    attempts: 0,
    violation: undefined,
    definitionIdentity: undefined,
  }

  const stateView: R1TestAuthorizationState = {
    active: true,
    allowedTool: R1_TEST_ALLOWED,
    maxCalls: MAX_CALLS,
    restrictionActive: false,
    guardActive: false,
  }
  audit.setAuthorization(stateView)

  try {
    restrictionDispose = tools.restrict({ allow: [R1_TEST_ALLOWED] })
    stateView.restrictionActive = true
    audit.setAuthorization(stateView)

    const restrictedDefinitions = toolNames(agentCtx, agent)
    if (!sameNames(restrictedDefinitions, [R1_TEST_ALLOWED])) {
      fail('allowlist did not reduce the agent definition table to exactly bridge_context', {
        before: baselineDefinitions,
        after: restrictedDefinitions,
      })
    }

    const restrictedModelTools = await modelToolNames(agentCtx, agent)
    if (!sameNames(restrictedModelTools, [R1_TEST_ALLOWED])) {
      fail('allowlist did not reduce the actual model-facing tool table to exactly bridge_context', {
        definitions: restrictedDefinitions,
        model: restrictedModelTools,
      })
    }

    state.definitionIdentity = tools.get(R1_TEST_ALLOWED, agent)
    if (!state.definitionIdentity) fail('bridge_context cannot be read back after restriction')

    const guard = createR1TestGuard(audit, state)
    guardDispose = tools.guard(guard)
    stateView.guardActive = true
    audit.setAuthorization(stateView)

    // Any later scoped registration/shadows must fail closed. The guard checks this flag on every call.
    if (typeof agentCtx.on === 'function') {
      const onChange = (): void => {
        try {
          const current = toolNames(agentCtx, agent)
          if (!sameNames(current, [R1_TEST_ALLOWED])) {
            state.violation = 'tool table changed after allowlist: ' + current.join(',')
            audit.record({ type: 'authorization/table_violation', detail: state.violation })
            return
          }
          if (tools.get(R1_TEST_ALLOWED, agent) !== state.definitionIdentity) {
            state.violation = 'bridge_context definition identity changed after allowlist'
            audit.record({ type: 'authorization/table_violation', detail: state.violation })
          }
        } catch (error) {
          state.violation = 'tool table verification failed during tools/change: ' + String(error)
          audit.record({ type: 'authorization/table_violation', detail: state.violation })
        }
      }
      offToolsChange = agentCtx.on('tools/change', onChange)
    }

    audit.record({
      type: 'authorization/install',
      allowedTool: R1_TEST_ALLOWED,
      maxCalls: MAX_CALLS,
      baselineDefinitionCount: baselineDefinitions.length,
      organBaselinePresent,
      restrictedDefinitionCount: restrictedDefinitions.length,
      restrictedModelToolCount: restrictedModelTools.length,
    })

    const authorization: R1TestAuthorization = {
      allowedTool: R1_TEST_ALLOWED,
      maxCalls: MAX_CALLS,
      attempts: () => state.attempts,
      dispose: async () => {
        if (disposed) return
        disposed = true
        const cleanupErrors: string[] = []
        try { offToolsChange?.() } catch (error) { cleanupErrors.push('tools/change listener: ' + String(error)) }
        try { guardDispose?.() } catch (error) { cleanupErrors.push('tools.guard disposer: ' + String(error)) }
        try { restrictionDispose?.() } catch (error) { cleanupErrors.push('tools.restrict disposer: ' + String(error)) }

        stateView.active = false
        stateView.guardActive = false
        stateView.restrictionActive = false
        audit.setAuthorization(stateView)

        try {
          const restoredDefinitions = toolNames(agentCtx, agent)
          const restoredModelTools = await modelToolNames(agentCtx, agent)
          if (!sameNames(restoredDefinitions, baselineDefinitions) || !sameNames(restoredModelTools, baselineModelTools)) {
            cleanupErrors.push('tool table was not restored after cleanup')
          }
        } catch (error) {
          cleanupErrors.push('post-cleanup tool table verification failed: ' + String(error))
        }

        if (cleanupErrors.length > 0) {
          audit.record({ type: 'authorization/cleanup_failed', errors: cleanupErrors })
          throw new R1TestHarnessFailure('R1 authorization cleanup failed; the test must not be treated as passed', { cleanupErrors })
        }

        audit.record({ type: 'authorization/dispose', restored: true })
      },
    }

    return authorization
  } catch (error) {
    // Best-effort rollback: order is watcher, guard, restriction. Any rollback error is attached to the failure.
    const rollbackErrors: string[] = []
    try { offToolsChange?.() } catch (rollbackError) { rollbackErrors.push(String(rollbackError)) }
    try { guardDispose?.() } catch (rollbackError) { rollbackErrors.push(String(rollbackError)) }
    try { restrictionDispose?.() } catch (rollbackError) { rollbackErrors.push(String(rollbackError)) }
    stateView.active = false
    stateView.guardActive = false
    stateView.restrictionActive = false
    audit.setAuthorization(stateView)
    audit.record({ type: 'authorization/install_failed', error: String(error), rollbackErrors })
    throw new R1TestHarnessFailure('R1 authorization install failed; refusing to continue', {
      cause: String(error),
      rollbackErrors,
    })
  }
}
