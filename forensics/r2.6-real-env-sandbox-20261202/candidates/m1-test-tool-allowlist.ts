/**
 * M1 candidate: test-only allowlist + single-call guard for the R1 authorization test.
 *
 * Revision 2026-12-02 closes the same-name scoped `bridge_context` gap as far as
 * the public DSH 0.2.2-rc.5 API allows:
 *
 * - before installation, the public global view (`tools.get(name, undefined)`) and
 *   the agent view (`tools.get(name, agent)`) must resolve to the exact same
 *   definition object; a scoped shadow with a different body fails before any
 *   restriction/guard is installed;
 * - this comparison is repeated after restriction, on every `tools/change`, on
 *   every guarded call, and after cleanup;
 * - the pre-install global definition object is the sentinel; the post-install
 *   scoped object is never accepted as its own baseline;
 * - a dedicated test-agent profile (`meta.agentPreset`), test-id namespace
 *   (`r1-test-` prefix), and non-fork/non-subagent session header are required in
 *   addition to `R1_TEST_SESSION=1`.
 *
 * Public-API limitation: DSH does not expose a public registration-layer/origin
 * tag. If an agent scope re-registers the *same definition object* under the same
 * name, it is indistinguishable from the global registration by public API, but
 * the executing body is the same trusted object. If the definition object differs
 * in any way, the identity check fails closed. There is no type assertion claiming
 * that a private API proves more than this.
 *
 * IMPORTANT
 * - This file is review material, not a production patch.
 * - It must be mounted only from an unpublished R1 test Agent `setup(agentCtx, agent)`.
 *
 * R2.2 adds resource-level rollback evidence: a resource is marked released only after
 * its disposer returns normally. A throwing or explicitly failing disposer is recorded as
 * `dispose_failed`; an unavailable/non-function disposer is `dispose_unknown`.
 *
 * R2.3 tightens the evidence semantics:
 * - a resource `Active` boolean means "this resource may still be active", not "install was
 *   proven successful"; it becomes true when installation starts and stays true through
 *   `installing`, `installed`, `disposing`, `dispose_failed`, and `dispose_unknown`;
 * - only `not_attempted` (never touched) and a confirmed `disposed` result clear it;
 * - a disposer may return a promise even where the public DSH type declares `() => void`
 *   (Cordis effect disposers are typed as awaitable); release therefore awaits sync and
 *   async results, and leaves the resource in `disposing`/Active while a promise is pending.
 *
 * There is intentionally no forced timeout: an unsettled disposer leaves the resource in
 * `disposing`/Active so the caller cannot mistake it for a completed release. A real
 * disposer that never settles therefore leaves cleanup in progress rather than falsely
 * reporting success.
 *
 * R2.4 separates audit write failures from disposer results:
 * - `setAuthorization()` is wrapped on every cleanup path; an exception is recorded as an
 *   independent audit failure and never skips listener/guard/restriction cleanup;
 * - audit failures never enter `cleanupErrors` / `rollbackErrors` and never change a
 *   resource's status or Active flag;
 * - cleanup still fails the test when every disposer succeeded but a critical audit write
 *   failed; final `disposeState` / `rollbackState` becomes `partial_failure`, not `complete`;
 * - if a later audit write or result record fails after `complete` was set, the state is
 *   changed back to `partial_failure` and written again.
 *
 * R2.5 isolates the remaining guard/listener audit writes:
 * - every `audit.record()` in `createR1TestGuard()` is fail-closed; a failing sink cannot
 *   replace the authorization denial or execute the tool;
 * - a guard audit failure is sticky (`auditFailureBlocked`), so a retry is denied even if
 *   the policy branch would otherwise have allowed it;
 * - `tools/change` sets the irreversible violation before auditing; an audit failure is
 *   kept separately and can never clear that violation;
 * - listener check errors and audit errors are preserved in separate channels;
 * - audit failure reasons stay in `auditErrors` / `auditFailureDetails`, while the policy
 *   reason stays in the denial `info.reason`.
 *
 * R2.6 hardens the remaining exception boundaries:
 * - every error-message conversion goes through a formatter that never calls a throwing
 *   getter/`toString()` unguarded; an unreadable error becomes a fixed safe placeholder,
 *   while the original audit failure and any formatter failure stay separate;
 * - `sourceVerifier()` throwing is a sticky source violation, denied fail-closed;
 * - `authorization/identity`, `authorization/source-check`, and `authorization/install`
 *   audit writes are awaited/fail-closed during install; a rejecting thenable cannot be
 *   mistaken for a completed install, and rollback still uses listener -> guard -> restriction.
 */

import { createHash } from 'node:crypto'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from '@deepseek-ai/cordis'
import type { ToolExecution, ToolGuard, ToolGuardDenial, ToolRestriction } from '@deepseek-ai/dsh-tools'
import {
  R1_TEST_AGENT_ID_PREFIX,
  R1_TEST_AGENT_PRESET,
  R1_TEST_ALLOWED_ACTION,
  R1_TEST_ALLOWED_TOOL,
  R1_TEST_ALLOWED_TOPIC,
  R1_TEST_DENIAL_CODE,
  R1_TEST_MAX_CALLS,
  assertR1TestEnvironment,
  type R1AuditSink,
  type R1TestAgentIdentityEvidence,
  type R1TestAuditFailure,
  type R1TestAuthorizationState,
  type R1TestResourceErrorCategory,
  type R1TestResourceState,
  type R1TestResourceStatus,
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

/** Fixed text used when an exception object cannot be inspected safely. */
export const R1_SAFE_ERROR_TEXT = '<unreadable error>'

interface SafeErrorDescriptor {
  text: string
  formatFailure?: string
}

/**
 * Convert an arbitrary thrown value to text without letting a throwing
 * `name`/`message` getter, `toString`, or primitive conversion escape.
 * The original audit failure is stored separately from this formatter failure.
 */
function safeErrorDescriptor(value: unknown): SafeErrorDescriptor {
  const failures: string[] = []
  const addFailure = (code: string): void => {
    if (!failures.includes(code)) failures.push(code)
  }
  const finish = (text: string): SafeErrorDescriptor => {
    const result: SafeErrorDescriptor = { text }
    if (failures.length > 0) result.formatFailure = failures.join('; ')
    return result
  }

  if (value === null) return finish('null')
  if (value === undefined) return finish('undefined')
  const kind = typeof value
  if (kind === 'string') return finish(value as string)
  if (kind === 'number' || kind === 'boolean' || kind === 'bigint' || kind === 'symbol') {
    try {
      return finish(String(value))
    } catch {
      addFailure('primitive conversion threw')
      return finish(R1_SAFE_ERROR_TEXT)
    }
  }
  if (kind === 'object' || kind === 'function') {
    const candidate = value as { name?: unknown; message?: unknown }
    let name: string | undefined
    let message: string | undefined
    try {
      const raw = candidate.name
      if (typeof raw === 'string' && raw.length > 0) name = raw
    } catch {
      addFailure('name getter threw')
    }
    try {
      const raw = candidate.message
      if (typeof raw === 'string' && raw.length > 0) message = raw
    } catch {
      addFailure('message getter threw')
    }
    if (message !== undefined) return finish(name === undefined ? message : name + ': ' + message)
    if (name !== undefined) return finish(name)
    try {
      const text = String(value)
      if (text.length > 0) return finish(text)
    } catch {
      addFailure('toString threw')
    }
    return finish(R1_SAFE_ERROR_TEXT)
  }
  return finish(R1_SAFE_ERROR_TEXT)
}

/** Safe text conversion for error paths; never throws. */
export function safeErrorText(value: unknown): string {
  return safeErrorDescriptor(value).text
}

function appendFormatFailure(
  failures: R1TestAuditFailure[],
  phase: string,
  descriptor: SafeErrorDescriptor,
): void {
  if (descriptor.formatFailure === undefined) return
  failures.push({
    operation: 'record',
    phase: phase + '-format',
    message: 'error formatting failed: ' + descriptor.formatFailure,
  })
}

interface R1ToolDefinition {
  name: string
  description?: string
  parameters?: unknown
}

export interface R1ToolsLike {
  definitions(scope?: unknown): readonly R1ToolDefinition[]
  restrict(filter: ToolRestriction): () => void
  guard(guard: ToolGuard): () => void
  get(name: string, scope?: unknown): R1ToolDefinition | undefined
}

interface R1SystemPromptLike {
  assemble(context: Record<string, unknown>): Promise<{ tools: readonly { name: string }[] }>
}

interface AgentSessionLike {
  id?: unknown
  session?: {
    header?: {
      isSeeded?: unknown
      parentSession?: unknown
      meta?: {
        agentPreset?: unknown
        origin?: unknown
        delegationDepth?: unknown
      }
    }
  }
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

function toolNames(agentCtx: Context, agent: Agent): string[] {
  const tools = agentCtx.tools as unknown as R1ToolsLike
  if (typeof tools?.definitions !== 'function') fail('tools.definitions() is unavailable; cannot verify the test tool table')
  return [...tools.definitions(agent)].map(definition => definition.name).sort()
}

function globalToolNames(agentCtx: Context): string[] {
  const tools = agentCtx.tools as unknown as R1ToolsLike
  if (typeof tools?.definitions !== 'function') fail('tools.definitions() is unavailable; cannot verify the global tool table')
  return [...tools.definitions(undefined)].map(definition => definition.name).sort()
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

function denial(
  reason: string,
  detail: string,
  auditFailures: readonly R1TestAuditFailure[] = [],
): ToolGuardDenial {
  const info: Record<string, unknown> = {
    name: DENIAL_CODE,
    code: DENIAL_CODE,
    reason: detail,
  }
  if (auditFailures.length > 0) {
    // The authorization reason stays in `info.reason`. Audit failures are a
    // separate channel so a sink problem is never misread as the policy reason.
    info.auditFailure = true
    info.auditErrors = auditFailures.map(formatAuditFailure)
    info.auditFailureDetails = auditFailures.map(failure => ({ ...failure }))
  }
  return {
    reason: DENIAL_CODE + ': ' + reason,
    info: info as unknown as ToolGuardDenial['info'],
  }
}

/**
 * Verify the session carries the dedicated unpublished test profile and test-id
 * namespace. Environment variables are deliberately not the only gate.
 */
export function verifyR1TestAgentIdentity(agent: Agent): R1TestAgentIdentityEvidence {
  const candidate = agent as unknown as AgentSessionLike
  const id = typeof candidate.id === 'string' ? candidate.id : ''
  const header = candidate.session?.header
  const headerObject = header !== null && typeof header === 'object' ? header : undefined
  const hasIsSeededField = headerObject !== undefined
    && Object.prototype.hasOwnProperty.call(headerObject, 'isSeeded')
  const isSeededRaw = hasIsSeededField
    ? (headerObject as { isSeeded?: unknown }).isSeeded
    : undefined
  const isSeededStatus: R1TestAgentIdentityEvidence['isSeededStatus'] = !headerObject || !hasIsSeededField
    ? 'missing'
    : isSeededRaw === false
      ? 'explicitly_false'
      : isSeededRaw === true
        ? 'true'
        : 'invalid_type'
  const isSeededExplicitlyFalse = isSeededStatus === 'explicitly_false'
  const meta = headerObject?.meta
  const preset = typeof meta?.agentPreset === 'string' ? meta.agentPreset : ''
  const parentSessionPresent = headerObject?.parentSession !== undefined
  const origin = typeof meta?.origin === 'string' ? meta.origin : ''
  const delegationDepth = typeof meta?.delegationDepth === 'number' && Number.isFinite(meta.delegationDepth)
    ? meta.delegationDepth
    : -1
  const agentIdPrefixMatched = id.startsWith(R1_TEST_AGENT_ID_PREFIX)
  const presetMatched = preset === R1_TEST_AGENT_PRESET
  const verified = agentIdPrefixMatched
    && presetMatched
    && isSeededExplicitlyFalse
    && !parentSessionPresent
    && origin !== 'subagent'
    && delegationDepth === 0

  return {
    verified,
    agentIdSha256: sha256(id),
    agentIdPrefixMatched,
    agentPreset: preset,
    presetMatched,
    isSeededRaw,
    isSeededExplicitlyFalse,
    isSeededStatus,
    parentSessionPresent,
    origin,
    delegationDepth,
  }
}

export interface BridgeSourceEvidence {
  verified: boolean
  globalDefinition: R1ToolDefinition | undefined
  agentDefinition: R1ToolDefinition | undefined
  globalPresent: boolean
  agentPresent: boolean
  sameDefinitionIdentity: boolean
  reason: string
}

/**
 * Public-API source check:
 * - the global bridge_context must exist in the global view;
 * - the agent view must resolve to the exact same definition object.
 *
 * This rejects a scoped shadow with a different definition/body before install.
 * It cannot distinguish a same-object re-registration, because DSH exposes no
 * public registration-origin tag; that case executes the same trusted body.
 */
export function verifyBridgeRegistrationSource(
  tools: R1ToolsLike,
  agent: Agent,
): BridgeSourceEvidence {
  const globalDefinition = tools.get(R1_TEST_ALLOWED, undefined)
  const agentDefinition = tools.get(R1_TEST_ALLOWED, agent)
  const globalPresent = globalDefinition !== undefined
  const agentPresent = agentDefinition !== undefined
  const sameDefinitionIdentity = globalPresent && agentPresent && globalDefinition === agentDefinition

  let reason = ''
  if (!globalPresent) reason = 'global bridge_context is absent'
  else if (!agentPresent) reason = 'agent-scope bridge_context is absent'
  else if (!sameDefinitionIdentity) {
    reason = 'agent scope resolves a different bridge_context definition object (scoped shadow or unknown origin)'
  }

  return {
    verified: globalPresent && agentPresent && sameDefinitionIdentity,
    globalDefinition,
    agentDefinition,
    globalPresent,
    agentPresent,
    sameDefinitionIdentity,
    reason,
  }
}

export interface GuardState {
  attempts: number
  violation: string | undefined
  globalDefinitionIdentity: R1ToolDefinition | undefined
  expectedAgent: Agent | undefined
  sourceVerifier: (() => string | undefined) | undefined
  // R2.7: re-read the Agent-scoped tool table immediately before every guarded call.
  // `tools/change` is a global broadcast without an Agent identity payload, so the
  // event is only an audit trigger; it is never treated as proof of this Agent's table.
  verifyToolTable?: (() => readonly string[]) | undefined
  // R2.5: guard/listener audit failures are kept outside the authorization
  // reason. `auditFailureBlocked` is sticky for this guard lifetime so a sink
  // failure cannot be retried into an allowed call.
  auditFailures?: R1TestAuditFailure[]
  auditFailureBlocked?: boolean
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
    const guardAuditFailures = state.auditFailures ?? (state.auditFailures = [])

    const markAuditBlocked = (): void => {
      state.auditFailureBlocked = true
    }

    const noteGuardAuditFailure = (
      phase: string,
      error: unknown,
    ): void => {
      const descriptor = safeErrorDescriptor(error)
      guardAuditFailures.push({ operation: 'record', phase, message: descriptor.text })
      appendFormatFailure(guardAuditFailures, phase, descriptor)
      // Best effort: keep the original audit failure even if the failure record
      // itself fails or returns a rejecting promise.
      try {
        const result = audit.record({
          type: 'authorization/audit_failure',
          operation: 'record',
          phase,
          message: descriptor.text,
          ...(descriptor.formatFailure === undefined ? {} : { formatFailure: descriptor.formatFailure }),
        }) as unknown
        if (isThenable(result)) {
          guardAuditFailures.push({
            operation: 'record',
            phase: phase + '-audit_failure_record_promise',
            message: 'audit.record returned a promise; synchronous completion was not confirmed',
          })
          void Promise.resolve(result).catch(secondary => {
            const secondaryDescriptor = safeErrorDescriptor(secondary)
            guardAuditFailures.push({
              operation: 'record',
              phase: phase + '-audit_failure_record_rejection',
              message: secondaryDescriptor.text,
            })
            appendFormatFailure(guardAuditFailures, phase + '-audit_failure_record_rejection', secondaryDescriptor)
            markAuditBlocked()
          })
        }
      } catch (secondary) {
        const secondaryDescriptor = safeErrorDescriptor(secondary)
        guardAuditFailures.push({
          operation: 'record',
          phase: phase + '-audit_failure_record',
          message: secondaryDescriptor.text,
        })
        appendFormatFailure(guardAuditFailures, phase + '-audit_failure_record', secondaryDescriptor)
      }
      markAuditBlocked()
    }

    const safeGuardRecord = (event: Record<string, unknown>, phase: string): boolean => {
      try {
        const result = audit.record(event) as unknown
        if (isThenable(result)) {
          // ToolGuard is synchronous. A thenable audit result cannot be
          // confirmed before the tool would run, so treat it as failure and
          // attach a rejection handler to avoid an unhandled rejection.
          markAuditBlocked()
          guardAuditFailures.push({
            operation: 'record',
            phase: phase + '-promise',
            message: 'audit.record returned a promise; synchronous completion was not confirmed',
          })
          void Promise.resolve(result).catch(secondary => {
            const secondaryDescriptor = safeErrorDescriptor(secondary)
            guardAuditFailures.push({
              operation: 'record',
              phase: phase + '-promise-rejection',
              message: secondaryDescriptor.text,
            })
            appendFormatFailure(guardAuditFailures, phase + '-promise-rejection', secondaryDescriptor)
            markAuditBlocked()
          })
          return false
        }
        return true
      } catch (error) {
        noteGuardAuditFailure(phase, error)
        return false
      }
    }

    if (state.violation) {
      safeGuardRecord(
        { type: 'authorization/table_violation', detail: state.violation },
        'guard-table-violation',
      )
      return denial(
        'tool table changed after the allowlist was installed: ' + state.violation,
        state.violation,
        guardAuditFailures,
      )
    }

    if (state.auditFailureBlocked) {
      safeGuardRecord({
        type: 'authorization/deny',
        code: DENIAL_CODE,
        tool: safeErrorText(exec.name),
        reason: 'audit_failure_blocked',
        attempt: state.attempts,
        limit: MAX_CALLS,
      }, 'guard-audit-failure-blocked')
      return denial(
        'a previous audit write failed; refusing all further calls',
        'audit_failure_blocked',
        guardAuditFailures,
      )
    }

    if (state.expectedAgent !== undefined && exec.agent !== state.expectedAgent) {
      safeGuardRecord({
        type: 'authorization/deny',
        code: DENIAL_CODE,
        tool: safeErrorText(exec.name),
        reason: 'agent_mismatch',
        attempt: state.attempts + 1,
      }, 'guard-agent-mismatch')
      return denial(
        'the call is not from the expected test agent',
        'agent_mismatch',
        guardAuditFailures,
      )
    }

    // R2.7: do not trust the global `tools/change` event as an Agent-scoped signal.
    // Re-read the table bound to this Agent immediately before every guarded call.
    // This closes the register-return -> call path even if the listener is missed,
    // delayed, or delivered because a different Agent changed its table.
    if (state.verifyToolTable !== undefined) {
      let currentToolNames: readonly string[]
      try {
        currentToolNames = state.verifyToolTable()
      } catch (error) {
        const descriptor = safeErrorDescriptor(error)
        const detail = 'tool table verification threw before a guarded call: ' + descriptor.text
        state.violation = detail
        appendFormatFailure(guardAuditFailures, 'guard-table-recheck-throw', descriptor)
        safeGuardRecord({
          type: 'authorization/table_violation',
          detail,
          cause: descriptor.text,
          phase: 'guard-table-recheck-throw',
          source: 'agent-scoped-recheck',
          ...(descriptor.formatFailure === undefined ? {} : { formatFailure: descriptor.formatFailure }),
        }, 'guard-table-recheck-throw')
        return denial(
          'tool table could not be re-verified before the guarded call',
          detail,
          guardAuditFailures,
        )
      }
      if (!sameNames(currentToolNames, [R1_TEST_ALLOWED])) {
        const detail = 'tool table changed after the allowlist (pre-call recheck): ' + currentToolNames.join(',')
        state.violation = detail
        safeGuardRecord({
          type: 'authorization/table_violation',
          detail,
          phase: 'guard-table-recheck',
          source: 'agent-scoped-recheck',
          toolNames: [...currentToolNames],
        }, 'guard-table-recheck')
        return denial(
          'tool table changed after the allowlist was installed',
          detail,
          guardAuditFailures,
        )
      }
      const recheckAudited = safeGuardRecord({
        type: 'authorization/table_recheck',
        phase: 'guard-table-recheck',
        source: 'agent-scoped',
        toolCount: currentToolNames.length,
        toolNames: [...currentToolNames],
      }, 'guard-table-recheck-ok')
      if (!recheckAudited) {
        return denial(
          'tool table recheck audit failed; refusing the guarded call',
          'audit_failure',
          guardAuditFailures,
        )
      }
    }

    let sourceResult: unknown
    try {
      sourceResult = state.sourceVerifier?.()
    } catch (error) {
      const descriptor = safeErrorDescriptor(error)
      const detail = 'bridge_context source verifier threw: ' + descriptor.text
      state.violation = detail
      appendFormatFailure(guardAuditFailures, 'guard-source-verifier-throw', descriptor)
      safeGuardRecord(
        {
          type: 'authorization/table_violation',
          detail,
          cause: descriptor.text,
          ...(descriptor.formatFailure === undefined ? {} : { formatFailure: descriptor.formatFailure }),
        },
        'guard-source-verifier-throw',
      )
      return denial(
        'bridge_context registration source verification threw; refusing the call',
        detail,
        guardAuditFailures,
      )
    }
    if (sourceResult !== undefined) {
      const descriptor = typeof sourceResult === 'string'
        ? { text: sourceResult } as SafeErrorDescriptor
        : safeErrorDescriptor(sourceResult)
      const detail = typeof sourceResult === 'string'
        ? sourceResult
        : 'bridge_context source verifier returned a non-string violation: ' + descriptor.text
      state.violation = detail
      appendFormatFailure(guardAuditFailures, 'guard-source-violation', descriptor)
      safeGuardRecord(
        {
          type: 'authorization/table_violation',
          detail,
          ...(descriptor.formatFailure === undefined ? {} : { formatFailure: descriptor.formatFailure }),
        },
        'guard-source-violation',
      )
      return denial(
        'bridge_context registration source is not the pre-install global definition',
        detail,
        guardAuditFailures,
      )
    }

    if (exec.name !== R1_TEST_ALLOWED) {
      safeGuardRecord({
        type: 'authorization/deny',
        code: DENIAL_CODE,
        tool: safeErrorText(exec.name),
        reason: 'tool_not_allowed',
        attempt: state.attempts + 1,
      }, 'guard-tool-not-allowed')
      return denial(
        'only ' + R1_TEST_ALLOWED + ' is allowed in this R1 test session',
        'tool_not_allowed',
        guardAuditFailures,
      )
    }

    state.attempts += 1
    const attemptAudited = safeGuardRecord({
      type: 'authorization/attempt',
      code: DENIAL_CODE,
      tool: R1_TEST_ALLOWED,
      attempt: state.attempts,
      limit: MAX_CALLS,
    }, 'guard-attempt')
    if (!attemptAudited) {
      return denial(
        'authorization audit write failed; refusing the call',
        'audit_failure',
        guardAuditFailures,
      )
    }

    if (state.attempts > MAX_CALLS) {
      safeGuardRecord({
        type: 'authorization/deny',
        code: DENIAL_CODE,
        tool: R1_TEST_ALLOWED,
        reason: 'call_limit_exceeded',
        attempt: state.attempts,
        limit: MAX_CALLS,
      }, 'guard-call-limit')
      return denial(
        'bridge_context call limit ' + MAX_CALLS + ' exceeded',
        'call_limit_exceeded',
        guardAuditFailures,
      )
    }

    if (!isBridgeArguments(exec.arguments)) {
      safeGuardRecord({
        type: 'authorization/deny',
        code: DENIAL_CODE,
        tool: R1_TEST_ALLOWED,
        reason: 'arguments_not_authorized',
        attempt: state.attempts,
      }, 'guard-arguments-not-authorized')
      return denial(
        'bridge_context arguments must be action=get, topics=["memory"] with optional string query',
        'arguments_not_authorized',
        guardAuditFailures,
      )
    }

    return undefined
  }
}

export interface R1TestAuthorization {
  readonly allowedTool: string
  readonly maxCalls: number
  readonly agentIdentity: R1TestAgentIdentityEvidence
  readonly bridgeSource: BridgeSourceEvidence
  attempts(): number
  /** R2.5 guard/listener audit failures, separate from authorization reasons. */
  auditFailures(): R1TestAuditFailure[]
  /** R2.5 sticky table/source violation, if any. */
  violation(): string | undefined
  dispose(): Promise<void>
}

export interface R1TestCleanupError {
  resource: 'listener' | 'guard' | 'restriction'
  phase: 'listener-rollback' | 'guard-rollback' | 'restriction-rollback' | 'listener-dispose' | 'guard-dispose' | 'restriction-dispose'
  errorCategory: R1TestResourceErrorCategory
  message: string
}

function resourceState(status: R1TestResourceStatus, phase: R1TestResourceState['phase']): R1TestResourceState {
  return { status, phase }
}

function isFailureReturn(value: unknown): boolean {
  if (value === false) return true
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (record.ok === false || record.success === false || record.disposed === false) return true
  }
  return false
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  if (value === null) return false
  const kind = typeof value
  if (kind !== 'object' && kind !== 'function') return false
  try {
    return typeof (value as { then?: unknown }).then === 'function'
  } catch {
    // A throwing `then` getter is treated as a broken disposer result, not a success.
    return true
  }
}

function formatAuditFailure(failure: R1TestAuditFailure): string {
  try {
    return 'audit.' + safeErrorText(failure.operation) + '[' + safeErrorText(failure.phase) + ']: ' + safeErrorText(failure.message)
  } catch {
    return 'audit.<unreadable failure>'
  }
}

function bridgeDefinitionHash(definition: R1ToolDefinition | undefined): string {
  if (definition === undefined) return ''
  return sha256(JSON.stringify({
    name: definition.name,
    description: definition.description ?? '',
    parameters: definition.parameters ?? null,
  }))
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

  const installAuditFailures: R1TestAuditFailure[] = []
  const recordAuditFailure = (
    failures: R1TestAuditFailure[],
    operation: R1TestAuditFailure['operation'],
    phase: string,
    error: unknown,
  ): void => {
    const descriptor = safeErrorDescriptor(error)
    failures.push({ operation, phase, message: descriptor.text })
    appendFormatFailure(failures, phase, descriptor)
    // Best effort: a failing audit sink must not replace the original failure. If this
    // record also fails or returns a rejecting thenable, keep the secondary error too.
    try {
      const result = audit.record({
        type: 'authorization/audit_failure',
        operation,
        phase,
        message: descriptor.text,
        ...(descriptor.formatFailure === undefined ? {} : { formatFailure: descriptor.formatFailure }),
      }) as unknown
      if (isThenable(result)) {
        failures.push({
          operation: 'record',
          phase: phase + '-audit_failure_record_promise',
          message: 'audit.record returned a promise; synchronous completion was not confirmed',
        })
        void Promise.resolve(result).catch(secondary => {
          const secondaryDescriptor = safeErrorDescriptor(secondary)
          failures.push({
            operation: 'record',
            phase: phase + '-audit_failure_record_rejection',
            message: secondaryDescriptor.text,
          })
          appendFormatFailure(failures, phase + '-audit_failure_record_rejection', secondaryDescriptor)
        })
      }
    } catch (secondary) {
      const secondaryDescriptor = safeErrorDescriptor(secondary)
      failures.push({
        operation: 'record',
        phase: phase + '-audit_failure_record',
        message: secondaryDescriptor.text,
      })
      appendFormatFailure(failures, phase + '-audit_failure_record', secondaryDescriptor)
    }
  }
  const auditErrorMessages = (failures: R1TestAuditFailure[]): string[] =>
    failures.map(formatAuditFailure)

  const strictInstallAudit = async (
    event: Record<string, unknown>,
    phase: string,
  ): Promise<void> => {
    try {
      const result = audit.record(event) as unknown
      if (isThenable(result)) {
        // Installation is asynchronous, so await the sink here. A rejecting
        // thenable is not a completed audit write and must not permit success.
        await Promise.resolve(result)
      }
    } catch (error) {
      const descriptor = safeErrorDescriptor(error)
      recordAuditFailure(installAuditFailures, 'record', phase, error)
      throw new R1TestHarnessFailure(
        'R1 audit write failed during install; refusing to continue: ' + descriptor.text,
        {
          cause: descriptor.text,
          auditErrors: auditErrorMessages(installAuditFailures),
          auditFailureDetails: installAuditFailures.slice(),
        },
      )
    }
  }

  const identity = verifyR1TestAgentIdentity(agent)
  await strictInstallAudit({ type: 'authorization/identity', ...identity }, 'install-identity')
  if (!identity.verified) {
    fail('the current Agent is not the dedicated unpublished R1 test agent', identity as unknown as Record<string, unknown>)
  }

  const tools = agentCtx.tools as unknown as R1ToolsLike
  if (!tools || typeof tools.restrict !== 'function' || typeof tools.guard !== 'function' || typeof tools.get !== 'function') {
    fail('DSH 0.2.2-rc.5 tools.restrict/tools.guard/tools.get are unavailable; refusing to invent an alternative boundary')
  }
  if (typeof (agentCtx as unknown as { on?: unknown }).on !== 'function') {
    fail('agentCtx.on is required for the tools/change fail-closed listener; refusing to install without it')
  }

  const backingSource = verifyBridgeRegistrationSource(tools, agent)
  await strictInstallAudit({
    type: 'authorization/source-check',
    phase: 'pre-install',
    verified: backingSource.verified,
    globalPresent: backingSource.globalPresent,
    agentPresent: backingSource.agentPresent,
    sameDefinitionIdentity: backingSource.sameDefinitionIdentity,
    reason: backingSource.reason,
  }, 'install-source-check')
  if (!backingSource.verified) {
    fail('cannot prove bridge_context comes from the pre-install global registration; refusing to install', {
      reason: backingSource.reason,
    })
  }

  const baselineGlobalDefinitions = globalToolNames(agentCtx)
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

  let restrictionDispose: (() => unknown) | undefined
  let guardDispose: (() => unknown) | undefined
  let offToolsChange: (() => unknown) | undefined
  let disposeTask: Promise<void> | undefined
  const state: GuardState = {
    attempts: 0,
    violation: undefined,
    globalDefinitionIdentity: backingSource.globalDefinition,
    expectedAgent: agent,
    sourceVerifier: undefined,
    verifyToolTable: () => toolNames(agentCtx, agent),
    auditFailures: [],
    auditFailureBlocked: false,
  }

  const sourceVerifier = (): string | undefined => {
    const now = verifyBridgeRegistrationSource(tools, agent)
    if (!now.verified) return now.reason
    if (now.globalDefinition !== state.globalDefinitionIdentity) {
      return 'the global bridge_context definition object changed after installation'
    }
    return undefined
  }
  state.sourceVerifier = sourceVerifier

  const stateView: R1TestAuthorizationState = {
    active: true,
    allowedTool: R1_TEST_ALLOWED,
    maxCalls: MAX_CALLS,
    restrictionActive: false,
    guardActive: false,
    listenerActive: false,
    restrictionState: resourceState('not_attempted', 'install'),
    guardState: resourceState('not_attempted', 'install'),
    listenerState: resourceState('not_attempted', 'install'),
    rollbackState: 'not_started',
    disposeState: 'not_started',
    agentIdentityVerified: true,
    bridgeSourceVerified: true,
  }

  const safeSetAuthorization = (
    phase: string,
    failures: R1TestAuditFailure[],
  ): void => {
    try {
      audit.setAuthorization(stateView)
    } catch (error) {
      recordAuditFailure(failures, 'setAuthorization', phase, error)
    }
  }

  const safeRecord = (
    event: Record<string, unknown>,
    phase: string,
    failures: R1TestAuditFailure[],
  ): void => {
    try {
      const result = audit.record(event) as unknown
      if (isThenable(result)) {
        failures.push({
          operation: 'record',
          phase: phase + '-promise',
          message: 'audit.record returned a promise; synchronous completion was not confirmed',
        })
        void Promise.resolve(result).catch(secondary => {
          const descriptor = safeErrorDescriptor(secondary)
          failures.push({
            operation: 'record',
            phase: phase + '-promise-rejection',
            message: descriptor.text,
          })
          appendFormatFailure(failures, phase + '-promise-rejection', descriptor)
        })
      }
    } catch (error) {
      recordAuditFailure(failures, 'record', phase, error)
    }
  }

  const strictSetAuthorization = (phase: string): void => {
    try {
      audit.setAuthorization(stateView)
    } catch (error) {
      recordAuditFailure(installAuditFailures, 'setAuthorization', phase, error)
      throw new R1TestHarnessFailure('R1 audit state write failed during install; refusing to continue', {
        auditErrors: auditErrorMessages(installAuditFailures),
        auditFailureDetails: installAuditFailures.slice(),
        state: stateView,
      })
    }
  }

  const initialAuditFailures: R1TestAuditFailure[] = []
  safeSetAuthorization('install-initial', initialAuditFailures)
  if (initialAuditFailures.length > 0) {
    stateView.active = false
    safeSetAuthorization('install-initial-failure', initialAuditFailures)
    throw new R1TestHarnessFailure('R1 audit state write failed before install; refusing to continue', {
      auditErrors: auditErrorMessages(initialAuditFailures),
      auditFailureDetails: initialAuditFailures.slice(),
      state: stateView,
    })
  }

  const markResource = (
    resource: 'listener' | 'guard' | 'restriction',
    status: R1TestResourceStatus,
    phase: R1TestResourceState['phase'],
    error?: { category: R1TestResourceErrorCategory; message: string },
  ): void => {
    const next: R1TestResourceState = { status, phase }
    if (error !== undefined) {
      next.errorCategory = error.category
      next.error = error.message
    }
    if (resource === 'listener') {
      stateView.listenerState = next
      stateView.listenerActive = status !== 'not_attempted' && status !== 'disposed'
    } else if (resource === 'guard') {
      stateView.guardState = next
      stateView.guardActive = status !== 'not_attempted' && status !== 'disposed'
    } else {
      stateView.restrictionState = next
      stateView.restrictionActive = status !== 'not_attempted' && status !== 'disposed'
    }
  }

  const disposeResource = async (
    resource: 'listener' | 'guard' | 'restriction',
    phase: R1TestCleanupError['phase'],
    disposer: (() => unknown) | undefined,
    details: R1TestCleanupError[],
    auditFailures: R1TestAuditFailure[],
  ): Promise<boolean> => {
    const current = resource === 'listener'
      ? stateView.listenerState
      : resource === 'guard'
        ? stateView.guardState
        : stateView.restrictionState
    const operationPhase: R1TestResourceState['phase'] = phase.includes('rollback') ? 'rollback' : 'dispose'
    if (typeof disposer !== 'function') {
      if (current !== undefined && (current.status === 'installed' || current.status === 'installing')) {
        const message = disposer === undefined
          ? 'disposer is unavailable; release cannot be confirmed'
          : 'disposer is not a function; release cannot be confirmed'
        const category: R1TestResourceErrorCategory = disposer === undefined ? 'unknown' : 'invalid_return'
        markResource(resource, 'dispose_unknown', operationPhase, { category, message })
        details.push({ resource, phase, errorCategory: category, message })
        return false
      }
      return true
    }
    if (current !== undefined && (current.status === 'disposed' || current.status === 'not_attempted')) {
      return true
    }
    markResource(resource, 'disposing', operationPhase)
    // Expose the in-flight state before awaiting so a pending disposer is never
    // mistaken for a completed release. An audit write failure only adds an independent
    // audit error; it never skips the disposer below.
    safeSetAuthorization(phase, auditFailures)
    try {
      const raw = disposer()
      const result = isThenable(raw) ? await Promise.resolve(raw) : raw
      if (isFailureReturn(result)) {
        const message = 'disposer returned an explicit failure result'
        markResource(resource, 'dispose_failed', operationPhase, { category: 'invalid_return', message })
        details.push({ resource, phase, errorCategory: 'invalid_return', message })
        return false
      }
      markResource(resource, 'disposed', operationPhase)
      return true
    } catch (error) {
      const message = safeErrorText(error)
      markResource(resource, 'dispose_failed', operationPhase, { category: 'throw', message })
      details.push({ resource, phase, errorCategory: 'throw', message })
      return false
    }
  }

  try {
    markResource('restriction', 'installing', 'install')
    restrictionDispose = tools.restrict({ allow: [R1_TEST_ALLOWED] })
    if (typeof restrictionDispose !== 'function') {
      fail('tools.restrict did not return a valid disposer; refusing to claim the restriction is installed')
    }
    markResource('restriction', 'installed', 'install')
    strictSetAuthorization('install-restriction')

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

    const sourceAfterRestriction = verifyBridgeRegistrationSource(tools, agent)
    if (!sourceAfterRestriction.verified || sourceAfterRestriction.globalDefinition !== state.globalDefinitionIdentity) {
      fail('bridge_context registration source changed while installing the restriction', {
        reason: sourceAfterRestriction.reason,
      })
    }

    const guard = createR1TestGuard(audit, state)
    markResource('guard', 'installing', 'install')
    guardDispose = tools.guard(guard)
    if (typeof guardDispose !== 'function') {
      fail('tools.guard did not return a valid disposer; refusing to claim the guard is installed')
    }
    markResource('guard', 'installed', 'install')
    strictSetAuthorization('install-guard')

    // Any later scoped registration/shadows must fail closed. The guard also rechecks the source per call.
    // The listener is mandatory: a missing/non-function `on`, a throwing subscribe, or an invalid
    // disposer is an installation failure, never an optional degradation.
    const changeAuditFailures = state.auditFailures ?? (state.auditFailures = [])

    const noteChangeAuditFailure = (phase: string, error: unknown): void => {
      const descriptor = safeErrorDescriptor(error)
      changeAuditFailures.push({ operation: 'record', phase, message: descriptor.text })
      appendFormatFailure(changeAuditFailures, phase, descriptor)
      state.auditFailureBlocked = true
      try {
        const result = audit.record({
          type: 'authorization/audit_failure',
          operation: 'record',
          phase,
          message: descriptor.text,
          ...(descriptor.formatFailure === undefined ? {} : { formatFailure: descriptor.formatFailure }),
        }) as unknown
        if (isThenable(result)) {
          changeAuditFailures.push({
            operation: 'record',
            phase: phase + '-audit_failure_record_promise',
            message: 'audit.record returned a promise; synchronous completion was not confirmed',
          })
          void Promise.resolve(result).catch(secondary => {
            const secondaryDescriptor = safeErrorDescriptor(secondary)
            changeAuditFailures.push({
              operation: 'record',
              phase: phase + '-audit_failure_record_rejection',
              message: secondaryDescriptor.text,
            })
            appendFormatFailure(changeAuditFailures, phase + '-audit_failure_record_rejection', secondaryDescriptor)
            state.auditFailureBlocked = true
          })
        }
      } catch (secondary) {
        const secondaryDescriptor = safeErrorDescriptor(secondary)
        changeAuditFailures.push({
          operation: 'record',
          phase: phase + '-audit_failure_record',
          message: secondaryDescriptor.text,
        })
        appendFormatFailure(changeAuditFailures, phase + '-audit_failure_record', secondaryDescriptor)
      }
    }

    const safeChangeRecord = (event: Record<string, unknown>, phase: string): void => {
      try {
        const result = audit.record(event) as unknown
        if (isThenable(result)) {
          state.auditFailureBlocked = true
          changeAuditFailures.push({
            operation: 'record',
            phase: phase + '-promise',
            message: 'audit.record returned a promise; synchronous completion was not confirmed',
          })
          void Promise.resolve(result).catch(secondary => {
            const secondaryDescriptor = safeErrorDescriptor(secondary)
            changeAuditFailures.push({
              operation: 'record',
              phase: phase + '-promise-rejection',
              message: secondaryDescriptor.text,
            })
            appendFormatFailure(changeAuditFailures, phase + '-promise-rejection', secondaryDescriptor)
            state.auditFailureBlocked = true
          })
        }
      } catch (error) {
        noteChangeAuditFailure(phase, error)
      }
    }

    const onChange = (): void => {
      try {
        const current = toolNames(agentCtx, agent)
        if (!sameNames(current, [R1_TEST_ALLOWED])) {
          // Set the irreversible violation before any audit attempt. An audit
          // failure below cannot clear it or let a later guard call pass.
          state.violation = 'tool table changed after allowlist: ' + current.join(',')
          safeChangeRecord(
            { type: 'authorization/table_violation', detail: state.violation },
            'tools-change-table-violation',
          )
          return
        }
        // R2.7: `tools/change` has no Agent identity payload in DSH 0.2.2-rc.5.
        // The own-Agent table is unchanged here, so the event may belong to another
        // Agent or an unattributed global change. Record it, but do not turn it into
        // this Agent's violation. The per-call guard recheck above is the boundary.
        safeChangeRecord({
          type: 'authorization/table_change_observed',
          phase: 'tools-change-unattributed',
          source: 'unattributed-global-event',
          ownTableChanged: false,
          toolNames: [...current],
          toolCount: current.length,
        }, 'tools-change-unattributed')
        let currentSource: unknown
        try {
          currentSource = sourceVerifier()
        } catch (error) {
          const descriptor = safeErrorDescriptor(error)
          const detail = 'bridge_context source verifier threw during tools/change: ' + descriptor.text
          state.violation = detail
          appendFormatFailure(changeAuditFailures, 'tools-change-source-verifier-throw', descriptor)
          safeChangeRecord(
            {
              type: 'authorization/table_violation',
              detail,
              cause: descriptor.text,
              ...(descriptor.formatFailure === undefined ? {} : { formatFailure: descriptor.formatFailure }),
            },
            'tools-change-source-verifier-throw',
          )
          return
        }
        if (currentSource !== undefined) {
          const descriptor = typeof currentSource === 'string'
            ? { text: currentSource } as SafeErrorDescriptor
            : safeErrorDescriptor(currentSource)
          const detail = typeof currentSource === 'string'
            ? currentSource
            : 'bridge_context source verifier returned a non-string violation: ' + descriptor.text
          state.violation = detail
          appendFormatFailure(changeAuditFailures, 'tools-change-source-violation', descriptor)
          safeChangeRecord(
            {
              type: 'authorization/table_violation',
              detail,
              ...(descriptor.formatFailure === undefined ? {} : { formatFailure: descriptor.formatFailure }),
            },
            'tools-change-source-violation',
          )
        }
      } catch (error) {
        // The table check itself failed. Preserve that original failure first;
        // the audit failure below is a separate channel and cannot overwrite it.
        const descriptor = safeErrorDescriptor(error)
        const message = 'tool table verification failed during tools/change: ' + descriptor.text
        state.violation = message
        appendFormatFailure(changeAuditFailures, 'tools-change-check-failure', descriptor)
        safeChangeRecord(
          {
            type: 'authorization/table_violation',
            detail: message,
            cause: descriptor.text,
            ...(descriptor.formatFailure === undefined ? {} : { formatFailure: descriptor.formatFailure }),
          },
          'tools-change-check-failure',
        )
      }
    }
    markResource('listener', 'installing', 'install')
    const changeDisposer = agentCtx.on('tools/change', onChange)
    offToolsChange = changeDisposer as unknown as (() => unknown) | undefined
    if (typeof changeDisposer !== 'function') {
      fail('agentCtx.on("tools/change") did not return a valid disposer; refusing to install')
    }
    markResource('listener', 'installed', 'install')
    strictSetAuthorization('install-listener')

    await strictInstallAudit({
      type: 'authorization/install',
      allowedTool: R1_TEST_ALLOWED,
      maxCalls: MAX_CALLS,
      baselineDefinitionCount: baselineDefinitions.length,
      baselineGlobalDefinitionCount: baselineGlobalDefinitions.length,
      organBaselinePresent,
      restrictedDefinitionCount: restrictedDefinitions.length,
      restrictedModelToolCount: restrictedModelTools.length,
      bridgeDefinitionSha256: bridgeDefinitionHash(backingSource.globalDefinition),
      sourceIdentityVerified: true,
      agentIdPrefixMatched: identity.agentIdPrefixMatched,
      agentPresetMatched: identity.presetMatched,
      agentIdSha256: identity.agentIdSha256,
    }, 'install-audit')

    const authorization: R1TestAuthorization = {
      allowedTool: R1_TEST_ALLOWED,
      maxCalls: MAX_CALLS,
      agentIdentity: identity,
      bridgeSource: backingSource,
      attempts: () => state.attempts,
      auditFailures: () => state.auditFailures?.slice() ?? [],
      violation: () => state.violation,
      dispose: () => {
        if (disposeTask !== undefined) return disposeTask
        disposeTask = (async () => {
          const cleanupDetails: R1TestCleanupError[] = []
          const cleanupErrors: string[] = []
          const disposeAuditFailures: R1TestAuditFailure[] = []
          stateView.disposeState = 'in_progress'
          safeSetAuthorization('dispose-start', disposeAuditFailures)

          const listenerOk = await disposeResource('listener', 'listener-dispose', offToolsChange, cleanupDetails, disposeAuditFailures)
          if (listenerOk) offToolsChange = undefined
          const guardOk = await disposeResource('guard', 'guard-dispose', guardDispose, cleanupDetails, disposeAuditFailures)
          if (guardOk) guardDispose = undefined
          const restrictionOk = await disposeResource('restriction', 'restriction-dispose', restrictionDispose, cleanupDetails, disposeAuditFailures)
          if (restrictionOk) restrictionDispose = undefined

          for (const detail of cleanupDetails) {
            cleanupErrors.push(detail.resource + ' ' + detail.phase + ' [' + detail.errorCategory + ']: ' + detail.message)
          }

          // The authorization itself is ended only after every cleanup await has
          // settled. Per-resource Active flags above remain true when release was
          // failed or unknown; this flag is not a substitute for them.
          stateView.active = false
          safeSetAuthorization('dispose-active-false', disposeAuditFailures)

          try {
            const restoredDefinitions = toolNames(agentCtx, agent)
            const restoredModelTools = await modelToolNames(agentCtx, agent)
            if (!sameNames(restoredDefinitions, baselineDefinitions) || !sameNames(restoredModelTools, baselineModelTools)) {
              cleanupErrors.push('tool table was not restored after cleanup')
            }
            const restoredSource = verifyBridgeRegistrationSource(tools, agent)
            if (!restoredSource.verified || restoredSource.globalDefinition !== state.globalDefinitionIdentity) {
              cleanupErrors.push('bridge_context registration source was not restored after cleanup: ' + restoredSource.reason)
            }
          } catch (error) {
            cleanupErrors.push('post-cleanup tool table verification failed: ' + safeErrorText(error))
          }

          stateView.disposeState = cleanupErrors.length > 0 || disposeAuditFailures.length > 0
            ? 'partial_failure'
            : 'complete'
          safeSetAuthorization('dispose-final', disposeAuditFailures)
          if (stateView.disposeState === 'complete' && disposeAuditFailures.length > 0) {
            stateView.disposeState = 'partial_failure'
            safeSetAuthorization('dispose-final-after-audit-failure', disposeAuditFailures)
          }

          if (cleanupErrors.length > 0 || disposeAuditFailures.length > 0) {
            safeRecord({
              type: 'authorization/cleanup_failed',
              errors: cleanupErrors,
              details: cleanupDetails,
              auditErrors: auditErrorMessages(disposeAuditFailures),
              auditFailureDetails: disposeAuditFailures.slice(),
            }, 'cleanup-failed-record', disposeAuditFailures)
            if (stateView.disposeState === 'complete' && disposeAuditFailures.length > 0) {
              stateView.disposeState = 'partial_failure'
              safeSetAuthorization('dispose-final-after-record-failure', disposeAuditFailures)
            }
            throw new R1TestHarnessFailure('R1 authorization cleanup failed; the test must not be treated as passed', {
              cleanupErrors,
              cleanupErrorDetails: cleanupDetails,
              auditErrors: auditErrorMessages(disposeAuditFailures),
              auditFailureDetails: disposeAuditFailures.slice(),
              state: stateView,
            })
          }

          safeRecord({ type: 'authorization/dispose', restored: true }, 'dispose-success-record', disposeAuditFailures)
          if (disposeAuditFailures.length > 0) {
            if (stateView.disposeState === 'complete') {
              stateView.disposeState = 'partial_failure'
              safeSetAuthorization('dispose-final-after-success-record-failure', disposeAuditFailures)
            }
            throw new R1TestHarnessFailure('R1 authorization dispose audit failed; the test must not be treated as passed', {
              cleanupErrors,
              cleanupErrorDetails: cleanupDetails,
              auditErrors: auditErrorMessages(disposeAuditFailures),
              auditFailureDetails: disposeAuditFailures.slice(),
              state: stateView,
            })
          }
        })()
        return disposeTask
      },
    }

    return authorization
  } catch (error) {
    // Rollback order is listener, guard, restriction. A failed disposer is recorded but
    // never causes the remaining cleanup to be skipped, and a resource is marked inactive
    // only after its disposer confirms release.
    const rollbackErrors: string[] = []
    const rollbackDetails: R1TestCleanupError[] = []
    const rollbackAuditFailures: R1TestAuditFailure[] = installAuditFailures.slice()
    const rollbackAuditBaseline = rollbackAuditFailures.filter(
      item => item.phase === 'install-audit' || item.phase === 'install-audit-format',
    ).length
    const rollbackAuditFailureCount = (): number => rollbackAuditFailures.length - rollbackAuditBaseline
    stateView.rollbackState = 'in_progress'
    safeSetAuthorization('rollback-start', rollbackAuditFailures)

    await disposeResource('listener', 'listener-rollback', offToolsChange, rollbackDetails, rollbackAuditFailures)
    await disposeResource('guard', 'guard-rollback', guardDispose, rollbackDetails, rollbackAuditFailures)
    await disposeResource('restriction', 'restriction-rollback', restrictionDispose, rollbackDetails, rollbackAuditFailures)

    for (const detail of rollbackDetails) {
      rollbackErrors.push(detail.resource + ' ' + detail.phase + ' [' + detail.errorCategory + ']: ' + detail.message)
    }

    // The install as a whole is failed. Resource flags follow the evidence above: a failed
    // or unknown disposer leaves its resource flag set instead of pretending it was released.
    stateView.active = false
    stateView.rollbackState = rollbackDetails.length > 0 || rollbackAuditFailureCount() > 0
      ? 'partial_failure'
      : 'complete'
    safeSetAuthorization('rollback-final', rollbackAuditFailures)
    if (stateView.rollbackState === 'complete' && rollbackAuditFailureCount() > 0) {
      stateView.rollbackState = 'partial_failure'
      safeSetAuthorization('rollback-final-after-audit-failure', rollbackAuditFailures)
    }

    const errorDescriptor = safeErrorDescriptor(error)
    const errorText = errorDescriptor.text
    const causeText = error instanceof R1TestHarnessFailure && typeof error.details?.cause === 'string'
      ? error.details.cause
      : errorText
    if (!(error instanceof R1TestHarnessFailure && typeof error.details?.cause === 'string')) {
      appendFormatFailure(rollbackAuditFailures, 'rollback-install-failed-cause', errorDescriptor)
    }
    safeRecord({
      type: 'authorization/install_failed',
      error: errorText,
      rollbackErrors,
      rollbackErrorDetails: rollbackDetails,
      auditErrors: auditErrorMessages(rollbackAuditFailures),
      auditFailureDetails: rollbackAuditFailures.slice(),
    }, 'rollback-install-failed-record', rollbackAuditFailures)
    if (stateView.rollbackState === 'complete' && rollbackAuditFailureCount() > 0) {
      stateView.rollbackState = 'partial_failure'
      safeSetAuthorization('rollback-final-after-record-failure', rollbackAuditFailures)
    }

    throw new R1TestHarnessFailure('R1 authorization install failed; refusing to continue: ' + errorText, {
      cause: causeText,
      rollbackErrors,
      rollbackErrorDetails: rollbackDetails,
      auditErrors: auditErrorMessages(rollbackAuditFailures),
      auditFailureDetails: rollbackAuditFailures.slice(),
      state: stateView,
    })
  }
}



