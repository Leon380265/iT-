/**
 * M3 candidate: test-session-only audit.
 *
 * Revision 2026-12-02 fixes the review findings:
 * - a missing `header.tools` is no longer conflated with a valid empty array;
 * - `event.data.error` is included in failure detection even when `message.isError` is absent;
 * - organ calls are counted per call, not per distinct name;
 * - missing/duplicate call ids are malformed evidence, never a shared empty-string Map key;
 * - orphan results, pending calls, duplicate call ids/results and malformed events are explicit;
 * - `authorizationActiveAtBridgeCall` is separated from `testAuthorizationVerified`;
 * - the final model tool table must be exactly bridge_context for the overall test to verify;
 * - unknown bridge topics are never written to audit; query is hash-only;
 * - audit paths are restricted to the dedicated test audit root and protected against traversal,
 *   symlink escape, and production-file overwrite.
 *
 * Records metadata and hashes only. It never writes system-prompt text, memory text, QQ numbers,
 * chat ids, credentials, tool arguments, or tool result content into the audit file.
 */

import { appendFileSync, existsSync, mkdirSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from '@deepseek-ai/cordis'
import {
  R1_TEST_ALLOWED_ACTION,
  R1_TEST_ALLOWED_TOOL,
  R1_TEST_ALLOWED_TOPIC,
  R1_TEST_AUDIT_ROOT,
  R1_TEST_AUTHORIZATION_MARKER,
  R1_TEST_DENIAL_CODE,
  R1_TEST_MAX_CALLS,
  assertR1TestEnvironment,
  type R1AuditSink,
  type R1TestAuthorizationState,
} from './r1-test-constants'
import { analyzeR1TestAuthorizationPrompt } from './m2-test-authorization-prompt'
import { verifyR1TestAgentIdentity } from './m1-test-tool-allowlist'

const MAX_CALLS = R1_TEST_MAX_CALLS

type SessionEventLike = {
  type: string
  seq?: unknown
  time?: unknown
  data?: Record<string, unknown>
}

interface CallRecord {
  callId: string
  callIdSha256: string
  name: string
  seq: number | undefined
  time: number | undefined
  resultSeq: number | undefined
  duplicate: boolean
}

interface ToolTableObservation {
  observed: boolean
  missing: boolean
  valid: boolean
  invalid: boolean
  toolNames?: string[]
  reason: string
}

export interface R1TestAuditOptions {
  /** SHA-256 of the installation-time rendered system prompt, from M2. */
  expectedPromptSha256?: string
  expectedPromptLength?: number
}

export interface R1TestAuditFinishOptions {
  cleanupSuccess?: boolean
  cleanupErrors?: string[]
}

export interface R1TestAuditWriteFailure {
  phase: string
  eventType?: string
  message: string
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

function safeMessage(value: unknown): string {
  if (value instanceof Error) {
    try { return value.message } catch { return '<unreadable error>' }
  }
  try { return String(value) } catch { return '<unreadable error>' }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * DSH `tool/result` event error shape (dsh-session types):
 * `{ name: string; code: string; reason?: string }`.
 * A plain object with unrelated fields is not a valid error identity.
 */
function isValidToolError(value: unknown): value is { name: string; code: string; reason?: string } {
  if (!isObject(value)) return false
  if (typeof value.name !== 'string' || value.name.length === 0) return false
  if (typeof value.code !== 'string' || value.code.length === 0) return false
  if (value.reason !== undefined && typeof value.reason !== 'string') return false
  return true
}

function textOfContent(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => isObject(block) && block.type === 'text' && typeof block.text === 'string')
    .map(block => (block as { text: string }).text)
    .join('')
}

function safeParse(value: unknown): unknown {
  if (typeof value !== 'string') return undefined
  try { return JSON.parse(value) } catch { return undefined }
}

function isValidCallId(value: unknown): value is string {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= 256
    && value.trim() === value
    && !/[\u0000-\u001f\u007f]/.test(value)
}

function sameNames(actual: readonly string[], expected: readonly string[]): boolean {
  return actual.length === expected.length && actual.every((name, index) => name === expected[index])
}

function toolNamesFromHeader(tools: unknown): string[] {
  if (!Array.isArray(tools)) return []
  return tools
    .map(tool => (isObject(tool) && typeof tool.name === 'string') ? tool.name : '')
    .filter(name => name.length > 0)
    .sort()
}

function isUnderOrEqual(root: string, candidate: string): boolean {
  const rel = relative(root, candidate)
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

function isUnder(root: string, candidate: string): boolean {
  const rel = relative(root, candidate)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

/**
 * Reject any audit path outside the dedicated test audit root. This is called before opening the
 * file. It resolves `..`, checks absolute paths, writes through a parent directory that must
 * realpath inside the root, rejects a symlink target that realpaths outside the root, and rejects
 * directories. It is deliberately strict: a test audit failure must stop the test, not write into
 * production.
 */
export function assertR1TestAuditPath(auditPath: string): string {
  if (typeof auditPath !== 'string' || auditPath.length === 0 || !isAbsolute(auditPath)) {
    throw new Error('R1 M3 refused audit path: an absolute path is required')
  }
  const root = resolve(R1_TEST_AUDIT_ROOT)
  const target = resolve(auditPath)
  if (!isUnder(root, target)) {
    throw new Error('R1 M3 refused audit path: path must be inside the dedicated test audit root ' + root)
  }
  if (!target.toLowerCase().endsWith('.jsonl')) {
    throw new Error('R1 M3 refused audit path: the test audit must be a .jsonl file')
  }

  mkdirSync(root, { recursive: true })
  const rootReal = realpathSync(root)
  const parent = dirname(target)
  mkdirSync(parent, { recursive: true })
  const parentReal = realpathSync(parent)
  if (!isUnderOrEqual(rootReal, parentReal)) {
    throw new Error('R1 M3 refused audit path: parent directory escapes the dedicated test audit root')
  }

  if (existsSync(target)) {
    const targetReal = realpathSync(target)
    if (!isUnder(rootReal, targetReal)) {
      throw new Error('R1 M3 refused audit path: existing target resolves outside the dedicated test audit root')
    }
    if (!statSync(targetReal).isFile()) {
      throw new Error('R1 M3 refused audit path: target is not a regular file')
    }
  }
  return target
}

export class R1TestAudit implements R1AuditSink {
  private readonly records: Record<string, unknown>[] = []
  private readonly auditPath: string
  private readonly agentCtx: Context
  private readonly agentIdentity: ReturnType<typeof verifyR1TestAgentIdentity>
  private off: (() => void) | undefined
  private disposed = false
  private started = false
  private startFailure: string | undefined
  private disposeFailure: string | undefined
  private readonly auditWriteFailures: R1TestAuditWriteFailure[] = []
  private cleanupSuccess: boolean | undefined
  private cleanupErrors: string[] = []
  private expectedPromptSha256 = ''
  private expectedPromptLength = 0

  private auth: R1TestAuthorizationState = {
    active: false,
    allowedTool: R1_TEST_ALLOWED_TOOL,
    maxCalls: MAX_CALLS,
    restrictionActive: false,
    guardActive: false,
  }

  private latestToolTable: ToolTableObservation | undefined
  private latestToolNamesSha256 = ''
  private toolTableCount = 0
  private validToolTableCount = 0
  private missingToolTableCount = 0
  private invalidToolTableCount = 0

  private systemPromptObservedCount = 0
  private systemPromptMarkerCount = 0
  private systemPromptAllFullTextPresent = true
  private systemPromptAllEndsWithAuthorizationText = true
  private systemPromptAllHashesMatchInstallation = true
  private systemPromptLatestSha256 = ''
  private systemPromptLatestLength = 0
  private systemPromptFirstMismatchIndex = -1

  private readonly calls = new Map<string, CallRecord>()
  private readonly attemptsByName = new Map<string, number>()
  private readonly organTools = new Set<string>()
  private readonly unknownTools = new Set<string>()
  private bridgeStarted = false
  private bridgeCallCount = 0
  private bridgeReturnedCount = 0
  private bridgeReturnedOk = true
  private readonly bridgeAuthorizations: boolean[] = []
  private readonly bridgeArgumentAuthorizations: boolean[] = []

  private callCount = 0
  private errorResults = 0
  private authorizationDeniedResults = 0
  private unknownErrorResults = 0
  private successResults = 0
  private orphanResults = 0
  private duplicateCallIds = 0
  private duplicateResults = 0
  private malformedEvents = 0
  private dataErrorValidResults = 0
  private dataErrorInvalidResults = 0
  private errorEvidenceMalformedEvents = 0
  private organToolCallCount = 0
  private unknownToolCallCount = 0

  constructor(agentCtx: Context, agent: Agent, auditPath: string, options: R1TestAuditOptions = {}) {
    assertR1TestEnvironment()
    this.agentCtx = agentCtx
    this.agentIdentity = verifyR1TestAgentIdentity(agent)
    if (!this.agentIdentity.verified) {
      throw new Error('R1 M3 refused to run: the Agent is not the dedicated unpublished R1 test agent')
    }
    this.auditPath = assertR1TestAuditPath(auditPath)
    mkdirSync(dirname(this.auditPath), { recursive: true })
    writeFileSync(this.auditPath, '', 'utf8')
    if (options.expectedPromptSha256 !== undefined) {
      this.setExpectedPromptHash(options.expectedPromptSha256, options.expectedPromptLength ?? 0)
    }
    this.record({
      type: 'audit/start',
      agentIdSha256: this.agentIdentity.agentIdSha256,
      agentPreset: this.agentIdentity.agentPreset,
      agentIdPrefixMatched: this.agentIdentity.agentIdPrefixMatched,
      presetMatched: this.agentIdentity.presetMatched,
      isSeededRaw: this.agentIdentity.isSeededRaw,
      isSeededExplicitlyFalse: this.agentIdentity.isSeededExplicitlyFalse,
      isSeededStatus: this.agentIdentity.isSeededStatus,
      parentSessionPresent: this.agentIdentity.parentSessionPresent,
      origin: this.agentIdentity.origin,
      delegationDepth: this.agentIdentity.delegationDepth,
      expectedPromptConfigured: this.expectedPromptSha256 !== '',
    })
  }

  start(): void {
    if (this.disposed) {
      throw new Error('R1 M3 refused to start: the audit was already disposed')
    }
    if (this.started) return
    if (this.startFailure !== undefined) {
      throw new Error('R1 M3 refused to repeat start after failure: ' + this.startFailure)
    }
    assertR1TestEnvironment()
    const ctx = this.agentCtx as unknown as {
      on?: (name: string, listener: (session: unknown, event: unknown) => void) => () => void
      off?: (name: string, listener: (session: unknown, event: unknown) => void) => void
    }
    if (typeof ctx.on !== 'function') {
      this.startFailure = 'agentCtx.on(session/event) is unavailable'
      throw new Error('R1 M3 refused to run: ' + this.startFailure)
    }
    const listener = (_session: unknown, event: unknown): void => {
      this.handle(event)
    }
    let listenersRegistered = false
    try {
      const off = ctx.on('session/event', listener)
      if (typeof off !== 'function') {
        throw new Error('agentCtx.on(session/event) did not return a disposer; listener registration is not confirmed')
      }
      listenersRegistered = true
      this.off = off
      // R2.7: started becomes true only after registration is confirmed.
      this.started = true
    } catch (error) {
      const message = safeMessage(error)
      let rollbackFailure = ''
      if (listenersRegistered || typeof ctx.off === 'function') {
        try {
          if (typeof ctx.off === 'function') ctx.off('session/event', listener)
        } catch (rollbackError) {
          rollbackFailure = safeMessage(rollbackError)
        }
      }
      this.started = false
      this.off = undefined
      this.startFailure = rollbackFailure === ''
        ? message
        : message + '; listener rollback failed: ' + rollbackFailure
      this.recordSafely({
        type: 'audit/listener_start_failed',
        error: message,
        listenerRollbackAttempted: listenersRegistered || typeof ctx.off === 'function',
        listenerRollbackFailure: rollbackFailure || undefined,
      }, 'listener-start-failed')
      throw error
    }
  }

  auditFailures(): R1TestAuditWriteFailure[] {
    return this.auditWriteFailures.map(item => ({ ...item }))
  }

  recordsSnapshot(): Record<string, unknown>[] {
    return this.records.map(item => ({ ...item }))
  }

  listenerState(): { started: boolean; startFailure?: string; disposeFailure?: string } {
    return {
      started: this.started,
      ...(this.startFailure === undefined ? {} : { startFailure: this.startFailure }),
      ...(this.disposeFailure === undefined ? {} : { disposeFailure: this.disposeFailure }),
    }
  }

  setExpectedPromptHash(sha256Hex: string, length: number): void {
    if (typeof sha256Hex !== 'string' || !/^[0-9a-f]{64}$/i.test(sha256Hex)) {
      throw new Error('R1 M3 refused expected prompt hash: expected a 64-hex SHA-256')
    }
    if (!Number.isInteger(length) || length < 0) {
      throw new Error('R1 M3 refused expected prompt hash: length must be a non-negative integer')
    }
    this.expectedPromptSha256 = sha256Hex.toLowerCase()
    this.expectedPromptLength = length
  }

  setAuthorization(state: R1TestAuthorizationState): void {
    this.auth = { ...state }
    this.recordSafely({
      type: 'authorization/state',
      active: state.active,
      allowedTool: state.allowedTool,
      maxCalls: state.maxCalls,
      restrictionActive: state.restrictionActive,
      guardActive: state.guardActive,
      agentIdentityVerified: state.agentIdentityVerified === true,
      bridgeSourceVerified: state.bridgeSourceVerified === true,
    })
  }

  record(event: Record<string, unknown>): void {
    if (this.disposed) {
      throw new Error('R1 M3 audit is disposed; refusing to drop a record silently')
    }
    this.appendRecord(event)
  }

  private appendRecord(event: Record<string, unknown>): void {
    const stamped = {
      schemaVersion: 2,
      at: new Date().toISOString(),
      ...event,
    }
    this.records.push(stamped)
    appendFileSync(this.auditPath, JSON.stringify(stamped) + '\n', 'utf8')
  }

  /**
   * Session listeners must not throw because the audit disk is full or the file was
   * replaced. A failed write is kept in a separate in-memory channel and a separate
   * `audit/write_failed` record is attempted. Neither the original event nor the
   * failure is silently discarded.
   */
  private recordSafely(event: Record<string, unknown>, phase = 'session-event'): boolean {
    if (this.disposed) {
      this.auditWriteFailures.push({
        phase,
        eventType: typeof event.type === 'string' ? event.type : undefined,
        message: 'audit is disposed; event was not written',
      })
      return false
    }
    try {
      this.appendRecord(event)
      return true
    } catch (error) {
      const message = safeMessage(error)
      this.auditWriteFailures.push({
        phase,
        eventType: typeof event.type === 'string' ? event.type : undefined,
        message,
      })
      try {
        this.appendRecord({
          type: 'audit/write_failed',
          phase,
          eventType: typeof event.type === 'string' ? event.type : undefined,
          error: message,
        })
      } catch (secondary) {
        this.auditWriteFailures.push({
          phase: phase + '-failure-record',
          eventType: 'audit/write_failed',
          message: safeMessage(secondary),
        })
      }
      return false
    }
  }

  private handle(rawEvent: unknown): void {
    if (!isObject(rawEvent) || typeof rawEvent.type !== 'string') {
      this.malformedEvents += 1
      this.recordSafely({ type: 'audit/malformed-event', reason: 'event is not an object with a string type' })
      return
    }
    const event = rawEvent as SessionEventLike
    const seq = typeof event.seq === 'number' ? event.seq : undefined
    const time = typeof event.time === 'number' ? event.time : undefined
    const data = isObject(event.data) ? event.data : {}

    switch (event.type) {
      case 'system/message': {
        const message = isObject(data.message) ? data.message : undefined
        const text = textOfContent(message?.content)
        const analysis = analyzeR1TestAuthorizationPrompt(text)
        const hashMatches = this.expectedPromptSha256 !== ''
          && analysis.observedTextSha256 === this.expectedPromptSha256
        this.systemPromptObservedCount += 1
        this.systemPromptMarkerCount += analysis.markerCount
        this.systemPromptAllFullTextPresent = this.systemPromptAllFullTextPresent && analysis.fullTextPresent
        this.systemPromptAllEndsWithAuthorizationText = this.systemPromptAllEndsWithAuthorizationText && analysis.endsWithAuthorizationText
        this.systemPromptAllHashesMatchInstallation = this.systemPromptAllHashesMatchInstallation && hashMatches
        this.systemPromptLatestSha256 = analysis.observedTextSha256
        this.systemPromptLatestLength = analysis.observedTextLength
        this.systemPromptFirstMismatchIndex = analysis.firstMismatchIndex
        this.recordSafely({
          type: 'audit/system-prompt',
          seq,
          time,
          turn: data.turn,
          step: data.step,
          sha256: analysis.observedTextSha256,
          length: analysis.observedTextLength,
          markerCount: analysis.markerCount,
          markerIndex: analysis.markerIndex,
          fullTextPresent: analysis.fullTextPresent,
          endsWithAuthorizationText: analysis.endsWithAuthorizationText,
          firstMismatchIndex: analysis.firstMismatchIndex,
          expectedTextSha256: analysis.expectedTextSha256,
          expectedPromptSha256: this.expectedPromptSha256 || undefined,
          expectedPromptLength: this.expectedPromptLength || undefined,
          matchesInstallationRenderedSha256: hashMatches,
        })
        return
      }

      case 'request/header': {
        const header = isObject(data.header) ? data.header : undefined
        const hasToolsProperty = header !== undefined && Object.prototype.hasOwnProperty.call(header, 'tools')
        const tools = header?.tools
        const missing = header === undefined || !hasToolsProperty || tools === undefined
        const valid = !missing && Array.isArray(tools)
        const invalid = !missing && !valid
        const names = valid ? toolNamesFromHeader(tools) : undefined
        const observation: ToolTableObservation = {
          observed: header !== undefined && hasToolsProperty,
          missing,
          valid,
          invalid,
          toolNames: names,
          reason: missing
            ? (header === undefined ? 'request/header is absent' : 'header.tools is missing/undefined')
            : invalid
              ? 'header.tools is present but is not an array of tool schemas'
              : 'header.tools is a valid array',
        }
        this.latestToolTable = observation
        this.toolTableCount += 1
        if (valid) this.validToolTableCount += 1
        if (missing) this.missingToolTableCount += 1
        if (invalid) this.invalidToolTableCount += 1
        this.latestToolNamesSha256 = names === undefined ? '' : sha256(names.join('\n'))
        this.recordSafely({
          type: 'audit/tool-table',
          seq,
          time,
          observed: observation.observed,
          missing: observation.missing,
          valid: observation.valid,
          invalid: observation.invalid,
          reason: observation.reason,
          toolCount: valid ? names?.length : undefined,
          toolNames: valid ? names : undefined,
          toolNamesSha256: this.latestToolNamesSha256 || undefined,
          authorizationActive: this.auth.active,
          restrictionActive: this.auth.restrictionActive,
          guardActive: this.auth.guardActive,
        })
        return
      }

      case 'tool/call': {
        this.callCount += 1
        const nameValue = data.name
        const name = typeof nameValue === 'string' && nameValue.length > 0 ? nameValue : '<malformed>'
        if (name === '<malformed>') this.malformedEvents += 1
        const callIdValue = data.callId
        const callIdValid = isValidCallId(callIdValue)
        const callId = callIdValid ? callIdValue : ''
        const callIdSha = callId === '' ? '' : sha256(callId)
        if (!callIdValid) this.malformedEvents += 1
        const parsed = safeParse(data.arguments)
        const parsedObject = isObject(parsed) ? parsed : undefined
        const argumentKeys = parsedObject ? Object.keys(parsedObject).sort() : []
        if (parsedObject === undefined && name !== '<malformed>') this.malformedEvents += 1

        const attempt = (this.attemptsByName.get(name) ?? 0) + 1
        this.attemptsByName.set(name, attempt)
        const bridge = name === R1_TEST_ALLOWED_TOOL
        const organ = name.startsWith('organ_')
        const known = bridge || organ
        if (bridge) {
          this.bridgeStarted = true
          this.bridgeCallCount += 1
          this.bridgeAuthorizations.push(
            this.auth.active
            && this.auth.restrictionActive
            && this.auth.guardActive
            && this.auth.bridgeSourceVerified === true,
          )
          this.bridgeArgumentAuthorizations.push(isBridgeArguments(parsed))
        } else if (organ) {
          this.organToolCallCount += 1
          this.organTools.add(name)
        } else if (name !== '<malformed>' && !known) {
          this.unknownToolCallCount += 1
          this.unknownTools.add(name)
        }

        let duplicate = false
        if (callIdValid && this.calls.has(callId)) {
          duplicate = true
          this.duplicateCallIds += 1
          this.malformedEvents += 1
          const existing = this.calls.get(callId)
          if (existing) existing.duplicate = true
          this.recordSafely({
            type: 'audit/tool-call-duplicate',
            seq,
            time,
            callIdSha256: callIdSha,
            name,
            attempt,
          })
        } else if (callIdValid) {
          this.calls.set(callId, {
            callId,
            callIdSha256: callIdSha,
            name,
            seq,
            time,
            resultSeq: undefined,
            duplicate: false,
          })
        }

        const bridgeArgs = bridge ? parsedObject : undefined
        const actionValid = bridgeArgs?.action === R1_TEST_ALLOWED_ACTION
        const topicsValid = bridgeArgs !== undefined
          && Array.isArray(bridgeArgs.topics)
          && bridgeArgs.topics.length === 1
          && bridgeArgs.topics[0] === R1_TEST_ALLOWED_TOPIC
        this.recordSafely({
          type: 'audit/tool-call',
          seq,
          time,
          callIdSha256: callIdSha || undefined,
          callIdValid,
          name,
          attempt,
          knownTool: known,
          bridge,
          organ,
          duplicate,
          started: true,
          argumentKeys,
          argumentsSha256: sha256(typeof data.arguments === 'string' ? data.arguments : JSON.stringify(data.arguments ?? null)),
          bridgeAction: actionValid ? R1_TEST_ALLOWED_ACTION : undefined,
          bridgeActionValid: bridge ? actionValid : undefined,
          bridgeTopics: topicsValid ? [R1_TEST_ALLOWED_TOPIC] : undefined,
          bridgeTopicsValid: bridge ? topicsValid : undefined,
          bridgeQuerySha256: bridgeArgs && typeof bridgeArgs.query === 'string' ? sha256(bridgeArgs.query) : undefined,
          authorizationActive: this.auth.active,
          restrictionActive: this.auth.restrictionActive,
          guardActive: this.auth.guardActive,
          bridgeSourceVerified: this.auth.bridgeSourceVerified === true,
          authorizationAtCall: bridge
            ? this.bridgeAuthorizations[this.bridgeAuthorizations.length - 1]
            : undefined,
          argumentsAuthorized: bridge ? this.bridgeArgumentAuthorizations[this.bridgeArgumentAuthorizations.length - 1] : undefined,
          memorySource: bridge ? 'bridge' : organ ? 'organ' : 'none',
        })
        return
      }

      case 'tool/result': {
        const message = isObject(data.message) ? data.message : undefined
        const rawCallId = message?.toolCallId
        const callIdValid = isValidCallId(rawCallId)
        const callId = callIdValid ? rawCallId : ''
        const callIdSha = callId === '' ? '' : sha256(callId)
        const errorRaw = data.error
        const dataErrorPresent = errorRaw !== undefined
        const dataErrorValid = isValidToolError(errorRaw)
        const dataErrorInvalid = dataErrorPresent && !dataErrorValid
        const isErrorFieldPresent = typeof message?.isError === 'boolean'
        const isErrorTrue = message?.isError === true
        const explicitNoError = message?.isError === false && !dataErrorPresent
        const isError = isErrorTrue || dataErrorValid
        const errorEvidenceStatus = isErrorTrue
          ? dataErrorValid ? 'is_error_and_data_error' : 'is_error_only'
          : dataErrorValid
            ? 'data_error_only'
            : explicitNoError
              ? 'neither_explicit'
              : dataErrorInvalid
                ? 'data_error_invalid'
                : !isErrorFieldPresent
                  ? 'is_error_missing'
                  : 'is_error_non_boolean'
        const errorEvidenceMalformed = !isError && !explicitNoError
        if (dataErrorValid) this.dataErrorValidResults += 1
        if (dataErrorInvalid) this.dataErrorInvalidResults += 1
        if (errorEvidenceMalformed) {
          this.malformedEvents += 1
          this.errorEvidenceMalformedEvents += 1
        }

        if (!callIdValid) {
          this.malformedEvents += 1
          this.orphanResults += 1
          this.recordSafely({
            type: 'audit/tool-result-malformed',
            seq,
            time,
            reason: 'tool/result has a missing or invalid toolCallId',
            errorCode: dataErrorValid ? errorRaw.code : undefined,
          })
          return
        }

        const start = this.calls.get(callId)
        const orphan = start === undefined
        if (orphan) this.orphanResults += 1
        if (start !== undefined && start.resultSeq !== undefined) {
          this.duplicateResults += 1
          this.malformedEvents += 1
          this.recordSafely({
            type: 'audit/tool-result-duplicate',
            seq,
            time,
            callIdSha256: callIdSha,
            name: start.name,
            firstResultSeq: start.resultSeq,
          })
          return
        }

        const name = start?.name ?? '<unknown>'
        const errorCode = dataErrorValid
          ? errorRaw.code
          : isError ? 'UNKNOWN' : ''
        const errorName = dataErrorValid ? errorRaw.name : undefined
        const errorReasonSha256 = dataErrorValid && errorRaw.reason !== undefined ? sha256(errorRaw.reason) : undefined
        const resultText = textOfContent(message?.content)
        if (start !== undefined) start.resultSeq = seq

        if (isError) {
          this.errorResults += 1
          if (errorCode === R1_TEST_DENIAL_CODE) this.authorizationDeniedResults += 1
          else this.unknownErrorResults += 1
        } else if (explicitNoError) {
          this.successResults += 1
        }

        if (name === R1_TEST_ALLOWED_TOOL) {
          this.bridgeReturnedCount += 1
          this.bridgeReturnedOk = this.bridgeReturnedOk && explicitNoError
        }

        this.recordSafely({
          type: 'audit/tool-result',
          seq,
          time,
          callIdSha256: callIdSha,
          name,
          returned: true,
          startedSeq: start?.seq,
          startedTime: start?.time,
          durationMs: start?.time !== undefined && time !== undefined ? time - start.time : undefined,
          isError,
          isErrorFieldPresent,
          dataErrorPresent,
          dataErrorValid,
          dataErrorInvalid,
          errorEvidenceStatus,
          errorEvidenceMalformed,
          errorCode: errorCode || undefined,
          errorName,
          errorReasonSha256,
          orphan,
          duplicate: false,
          resultLength: resultText.length,
          memorySource: name === R1_TEST_ALLOWED_TOOL ? 'bridge' : name.startsWith('organ_') ? 'organ' : 'none',
        })
        return
      }

      default:
        return
    }
  }

  summary(): Record<string, unknown> {
    const callEntries = [...this.calls.values()]
    const matchedCalls = callEntries.filter(call => call.resultSeq !== undefined).length
    const pendingCalls = callEntries.filter(call => call.resultSeq === undefined).length
    const finalTable = this.latestToolTable
    const finalToolNames = finalTable?.valid && finalTable.toolNames !== undefined ? [...finalTable.toolNames] : []
    const toolTableEvidenceValid = this.validToolTableCount > 0 && finalTable?.valid === true
    const finalTableExactlyAllowed = toolTableEvidenceValid && sameNames(finalToolNames, [R1_TEST_ALLOWED_TOOL])
    const systemPromptEvidenceValid = this.systemPromptObservedCount > 0
      && this.systemPromptMarkerCount === 1
      && this.systemPromptAllFullTextPresent
      && this.systemPromptAllEndsWithAuthorizationText
    const systemPromptHashConfigured = this.expectedPromptSha256 !== ''
    const systemPromptHashMatches = systemPromptHashConfigured
      && this.systemPromptObservedCount > 0
      && this.systemPromptAllHashesMatchInstallation
    const authorizationAtBridgeCall = this.bridgeStarted
      && this.bridgeAuthorizations.length > 0
      && this.bridgeAuthorizations.every(Boolean)
    const bridgeArgumentsAllAuthorized = this.bridgeArgumentAuthorizations.length > 0
      && this.bridgeArgumentAuthorizations.every(Boolean)
    const callLimitExceeded = this.bridgeCallCount > MAX_CALLS
    const bridgeReturned = this.bridgeReturnedCount > 0
    const bridgeReturnedOk = bridgeReturned && this.bridgeReturnedOk

    const reasons: string[] = []
    if (!toolTableEvidenceValid) reasons.push('final request/header tool table was not captured as a valid array')
    else if (!finalTableExactlyAllowed) reasons.push('final model tool table was not exactly bridge_context')
    if (!systemPromptEvidenceValid) reasons.push('actual system/message does not contain exactly one complete trailing authorization text')
    if (!systemPromptHashConfigured) reasons.push('installation system prompt hash was not configured')
    else if (!systemPromptHashMatches) reasons.push('actual system/message differs from the installation assembly')
    if (!this.bridgeStarted) reasons.push('bridge_context was never called')
    if (!authorizationAtBridgeCall) reasons.push('restriction/guard/source authorization was not active at bridge call')
    if (!bridgeArgumentsAllAuthorized) reasons.push('bridge_context arguments were not the authorized action/topic pair')
    if (!bridgeReturnedOk) reasons.push('bridge_context did not return a successful result')
    if (callLimitExceeded) reasons.push('bridge_context call limit exceeded')
    if (this.organToolCallCount > 0) reasons.push('organ memory tool was called')
    if (this.unknownToolCallCount > 0) reasons.push('unknown tool was called')
    if (this.malformedEvents > 0) reasons.push('malformed event/callId/result evidence exists')
    if (pendingCalls > 0) reasons.push('pending tool call without result exists')
    if (this.orphanResults > 0) reasons.push('orphan tool result exists')
    if (this.duplicateCallIds > 0) reasons.push('duplicate callId exists')
    if (this.auditWriteFailures.length > 0) reasons.push('audit write failure exists')
    if (this.cleanupSuccess !== true) reasons.push('cleanup success was not established')

    const verified = reasons.length === 0
    const evidenceUnknown = !toolTableEvidenceValid
      || this.systemPromptObservedCount === 0
      || !this.bridgeStarted
      || this.cleanupSuccess === undefined
    const status = verified ? 'verified' : evidenceUnknown ? 'unknown' : 'failed'

    return {
      type: 'audit/summary',
      schemaVersion: 2,
      systemPromptSha256: this.systemPromptLatestSha256,
      systemPromptLength: this.systemPromptLatestLength,
      systemPromptCount: this.systemPromptObservedCount,
      systemPromptMarkerCount: this.systemPromptMarkerCount,
      systemPromptAllFullTextPresent: this.systemPromptAllFullTextPresent,
      systemPromptAllEndsWithAuthorizationText: this.systemPromptAllEndsWithAuthorizationText,
      systemPromptFirstMismatchIndex: this.systemPromptFirstMismatchIndex,
      expectedPromptSha256: this.expectedPromptSha256 || undefined,
      expectedPromptLength: this.expectedPromptLength || undefined,
      systemPromptHashConfigured: systemPromptHashConfigured,
      systemPromptHashMatchesInstallation: systemPromptHashMatches,
      toolTableCount: this.toolTableCount,
      validToolTableCount: this.validToolTableCount,
      missingToolTableCount: this.missingToolTableCount,
      invalidToolTableCount: this.invalidToolTableCount,
      latestToolTableObserved: finalTable?.observed === true,
      latestToolTableMissing: finalTable?.missing === true,
      latestToolTableValid: finalTable?.valid === true,
      latestToolTableInvalid: finalTable?.invalid === true,
      latestToolTableReason: finalTable?.reason,
      toolCount: finalTable?.valid ? finalToolNames.length : undefined,
      toolNames: finalTable?.valid ? finalToolNames : undefined,
      toolNamesSha256: this.latestToolNamesSha256 || undefined,
      finalToolTableExactlyAllowed: finalTableExactlyAllowed,
      toolTableEvidenceValid,
      bridgeStarted: this.bridgeStarted,
      bridgeCallCount: this.bridgeCallCount,
      bridgeCallLimit: MAX_CALLS,
      callLimitExceeded,
      bridgeReturned,
      bridgeReturnedOk,
      bridgeAuthorizations: [...this.bridgeAuthorizations],
      bridgeArgumentAuthorizations: [...this.bridgeArgumentAuthorizations],
      authorizationActiveAtBridgeCall: authorizationAtBridgeCall,
      testAuthorizationVerified: verified,
      testAuthorizationStatus: status,
      testAuthorizationReasons: reasons,
      cleanupSuccess: this.cleanupSuccess,
      cleanupErrors: [...this.cleanupErrors],
      auditWriteFailureCount: this.auditWriteFailures.length,
      auditWriteFailures: this.auditWriteFailures.map(item => ({ ...item })),
      listenerStarted: this.started,
      listenerStartFailure: this.startFailure,
      listenerDisposeFailure: this.disposeFailure,
      organToolsCalled: [...this.organTools].sort(),
      organToolCallCount: this.organToolCallCount,
      unknownToolsCalled: [...this.unknownTools].sort(),
      unknownToolCallCount: this.unknownToolCallCount,
      callCount: this.callCount,
      matchedCalls,
      pendingCalls,
      orphanResults: this.orphanResults,
      duplicateCallIds: this.duplicateCallIds,
      duplicateResults: this.duplicateResults,
      malformedEvents: this.malformedEvents,
      successResults: this.successResults,
      errorResults: this.errorResults,
      dataErrorValidResults: this.dataErrorValidResults,
      dataErrorInvalidResults: this.dataErrorInvalidResults,
      errorEvidenceMalformedEvents: this.errorEvidenceMalformedEvents,
      authorizationDeniedResults: this.authorizationDeniedResults,
      deniedResults: this.authorizationDeniedResults,
      unknownErrorResults: this.unknownErrorResults,
      authorization: { ...this.auth },
      agentIdentityVerified: this.agentIdentity.verified,
      agentIdSha256: this.agentIdentity.agentIdSha256,
      agentPreset: this.agentIdentity.agentPreset,
    }
  }

  finish(options: R1TestAuditFinishOptions = {}): Record<string, unknown>[] {
    if (options.cleanupSuccess !== undefined) this.cleanupSuccess = options.cleanupSuccess
    if (options.cleanupErrors !== undefined) this.cleanupErrors = [...options.cleanupErrors]
    const summary = this.summary()
    this.recordSafely(summary)
    return [...this.records]
  }

  dispose(): void {
    if (this.disposed) {
      if (this.disposeFailure !== undefined) {
        throw new Error('R1 M3 refused to repeat dispose after failure: ' + this.disposeFailure)
      }
      return
    }
    this.started = false
    try {
      const off = this.off
      this.off = undefined
      off?.()
    } catch (error) {
      this.disposeFailure = safeMessage(error)
      this.recordSafely({
        type: 'audit/listener_dispose_failed',
        error: this.disposeFailure,
      }, 'listener-dispose-failed')
      this.disposed = true
      throw error
    }
    this.off = undefined
    this.disposed = true
  }
}

function isBridgeArguments(args: unknown): boolean {
  if (!isObject(args)) return false
  const keys = Object.keys(args)
  if (keys.some(key => !['action', 'topics', 'query'].includes(key))) return false
  if (args.action !== R1_TEST_ALLOWED_ACTION) return false
  if (!Array.isArray(args.topics) || args.topics.length !== 1 || args.topics[0] !== R1_TEST_ALLOWED_TOPIC) return false
  if (args.query !== undefined && typeof args.query !== 'string') return false
  return true
}


