/**
 * Offline tests for M3 revision 2026-12-02.
 *
 * Fake session events only. Audit files are written under the dedicated test audit root.
 * No production file, service, agent, memory tool, or real session is touched.
 */

import assert from 'node:assert/strict'
import { mkdirSync, rmSync, unlinkSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from '@deepseek-ai/cordis'
import { R1TestAudit, assertR1TestAuditPath } from './m3-test-session-audit'
import { R1_TEST_AUTHORIZATION_TEXT } from './m2-test-authorization-prompt'
import {
  R1_TEST_AGENT_PRESET,
  R1_TEST_ALLOWED_TOOL,
  R1_TEST_AUDIT_ROOT,
  R1_TEST_ENV_FLAG,
  type R1TestAuthorizationState,
} from './r1-test-constants'

process.env[R1_TEST_ENV_FLAG] = '1'

const PROMPT_SHA = createHash('sha256').update(R1_TEST_AUTHORIZATION_TEXT, 'utf8').digest('hex')

function makeAgent(): Agent {
  return { id: 'r1-test-offline-m3', session: { header: { isSeeded: false, meta: { agentPreset: R1_TEST_AGENT_PRESET, origin: 'user', delegationDepth: 0 } } } } as unknown as Agent
}

class FakeContext {
  private listener: ((session: unknown, event: unknown) => void) | undefined
  throwOnSubscribe = false
  throwAfterSubscribe = false
  failDispose = false
  offCalls = 0
  on(name: string, listener: (session: unknown, event: unknown) => void): () => void {
    if (name !== 'session/event') throw new Error('unexpected event: ' + name)
    if (this.throwOnSubscribe) throw new Error('simulated session listener subscription failure')
    this.listener = listener
    if (this.throwAfterSubscribe) throw new Error('simulated session listener subscription failure after registration')
    return () => {
      if (this.failDispose) throw new Error('simulated session listener dispose failure')
      if (this.listener === listener) this.listener = undefined
    }
  }
  off(name: string, listener: (session: unknown, event: unknown) => void): void {
    if (name !== 'session/event') throw new Error('unexpected event: ' + name)
    this.offCalls += 1
    if (this.listener === listener) this.listener = undefined
  }
  hasListener(): boolean { return this.listener !== undefined }
  emit(event: unknown): void {
    if (this.listener === undefined) throw new Error('audit start was not called')
    this.listener(undefined, event)
  }
}

function event(type: string, data: Record<string, unknown>, seq: number): Record<string, unknown> {
  return { type, data, seq, time: seq * 10 }
}

function toolCall(seq: number, callId: unknown, name: string, args: unknown): Record<string, unknown> {
  return event('tool/call', { callId, name, arguments: typeof args === 'string' ? args : JSON.stringify(args) }, seq)
}

function toolResult(seq: number, callId: unknown, isError: boolean | undefined, error?: Record<string, unknown>): Record<string, unknown> {
  const message: Record<string, unknown> = { toolCallId: callId, content: [{ type: 'text', text: 'offline result sentinel' }] }
  if (isError !== undefined) message.isError = isError
  return event('tool/result', { message, error }, seq)
}

/**
 * Exact-shape variant for the M3-ERROR matrix. It can omit either field instead of
 * accidentally supplying `undefined` as a present property.
 */
function toolResultObserved(
  seq: number,
  callId: unknown,
  isError: { present: boolean; value: unknown },
  dataError: { present: boolean; value: unknown },
): Record<string, unknown> {
  const message: Record<string, unknown> = { toolCallId: callId, content: [{ type: 'text', text: 'offline result sentinel' }] }
  if (isError.present) message.isError = isError.value
  const data: Record<string, unknown> = { message }
  if (dataError.present) data.error = dataError.value
  return event('tool/result', data, seq)
}

function header(seq: number, tools: unknown): Record<string, unknown> {
  return event('request/header', { header: tools === undefined ? {} : { tools } }, seq)
}

function systemMessage(seq: number, text: string): Record<string, unknown> {
  return event('system/message', { message: { content: [{ type: 'text', text }] }, turn: 1, step: 1 }, seq)
}

function cleanAuthorization(): R1TestAuthorizationState {
  return {
    active: true,
    allowedTool: R1_TEST_ALLOWED_TOOL,
    maxCalls: 1,
    restrictionActive: true,
    guardActive: true,
    agentIdentityVerified: true,
    bridgeSourceVerified: true,
  }
}

function makeAudit(name: string): { audit: R1TestAudit; ctx: FakeContext } {
  const ctx = new FakeContext()
  const audit = new R1TestAudit(ctx as unknown as Context, makeAgent(), join(R1_TEST_AUDIT_ROOT, 'offline-' + name + '.jsonl'), {
    expectedPromptSha256: PROMPT_SHA,
    expectedPromptLength: R1_TEST_AUTHORIZATION_TEXT.length,
  })
  audit.start()
  return { audit, ctx }
}

function finish(audit: R1TestAudit, cleanupSuccess = true): Record<string, unknown> {
  const records = audit.finish({ cleanupSuccess })
  const summary = records.find(record => record.type === 'audit/summary')
  assert.equal(summary !== undefined, true)
  audit.dispose()
  return summary as Record<string, unknown>
}

function sendCleanPrefix(ctx: FakeContext, toolNames: string[] = [R1_TEST_ALLOWED_TOOL]): void {
  ctx.emit(systemMessage(1, R1_TEST_AUTHORIZATION_TEXT))
  ctx.emit(header(2, toolNames.map(name => ({ name }))))
}

async function testCleanVerified(): Promise<void> {
  const { audit, ctx } = makeAudit('clean')
  audit.setAuthorization(cleanAuthorization())
  sendCleanPrefix(ctx)
  ctx.emit(toolCall(3, 'clean-call-1', R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }))
  ctx.emit(toolResult(4, 'clean-call-1', false))
  const summary = finish(audit, true)
  assert.equal(summary['testAuthorizationVerified'], true)
  assert.equal(summary['testAuthorizationStatus'], 'verified')
  assert.equal(summary['authorizationActiveAtBridgeCall'], true)
  assert.equal(summary['bridgeCallCount'], 1)
  assert.equal(summary['matchedCalls'], 1)
  assert.equal(summary['pendingCalls'], 0)
  assert.equal(summary['organToolCallCount'], 0)
  assert.equal(summary['toolCount'], 1)
  assert.equal(summary['finalToolTableExactlyAllowed'], true)
  assert.equal(summary['systemPromptMarkerCount'], 1)
  assert.equal(summary['systemPromptHashMatchesInstallation'], true)
}

async function testMissingToolTable(): Promise<void> {
  const { audit, ctx } = makeAudit('missing-table')
  audit.setAuthorization(cleanAuthorization())
  ctx.emit(systemMessage(1, R1_TEST_AUTHORIZATION_TEXT))
  ctx.emit(header(2, undefined))
  ctx.emit(toolCall(3, 'missing-call-1', R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }))
  ctx.emit(toolResult(4, 'missing-call-1', false))
  const summary = finish(audit, true)
  assert.equal(summary['latestToolTableMissing'], true)
  assert.equal(summary['latestToolTableValid'], false)
  assert.equal(summary['validToolTableCount'], 0)
  assert.equal(summary['toolCount'], undefined)
  assert.equal(summary['testAuthorizationVerified'], false)
  assert.equal(summary['testAuthorizationStatus'], 'unknown')
}

async function testValidEmptyToolTable(): Promise<void> {
  const { audit, ctx } = makeAudit('empty-table')
  audit.setAuthorization(cleanAuthorization())
  ctx.emit(systemMessage(1, R1_TEST_AUTHORIZATION_TEXT))
  ctx.emit(header(2, []))
  ctx.emit(toolCall(3, 'empty-call-1', R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }))
  ctx.emit(toolResult(4, 'empty-call-1', false))
  const summary = finish(audit, true)
  assert.equal(summary['latestToolTableMissing'], false)
  assert.equal(summary['latestToolTableValid'], true)
  assert.equal(summary['toolCount'], 0)
  assert.equal(summary['validToolTableCount'], 1)
  assert.equal(summary['finalToolTableExactlyAllowed'], false)
  assert.equal(summary['testAuthorizationVerified'], false)
  assert.equal(summary['testAuthorizationStatus'], 'failed')
}

async function testOrganTableMakesOverallFalse(): Promise<void> {
  const { audit, ctx } = makeAudit('organ-table')
  audit.setAuthorization(cleanAuthorization())
  sendCleanPrefix(ctx, [R1_TEST_ALLOWED_TOOL, 'organ_memory_v2_recall'])
  ctx.emit(toolCall(3, 'organ-table-call-1', R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }))
  ctx.emit(toolResult(4, 'organ-table-call-1', false))
  const summary = finish(audit, true)
  assert.equal(summary['authorizationActiveAtBridgeCall'], true)
  assert.equal(summary['testAuthorizationVerified'], false)
  assert.equal(summary['testAuthorizationStatus'], 'failed')
  assert.equal(summary['finalToolTableExactlyAllowed'], false)
}

async function testDataErrorWithoutIsError(): Promise<void> {
  const { audit, ctx } = makeAudit('data-error')
  audit.setAuthorization(cleanAuthorization())
  sendCleanPrefix(ctx)
  ctx.emit(toolCall(3, 'data-error-call-1', R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }))
  ctx.emit(toolResult(4, 'data-error-call-1', undefined, { code: 'AUTHORIZATION_EXCEEDED', name: 'AUTHORIZATION_EXCEEDED' }))
  const summary = finish(audit, true)
  assert.equal(summary['errorResults'], 1)
  assert.equal(summary['authorizationDeniedResults'], 1)
  assert.equal(summary['bridgeReturnedOk'], false)
  assert.equal(summary['testAuthorizationVerified'], false)
}

async function runErrorMatrixCase(
  name: string,
  isError: { present: boolean; value: unknown },
  dataError: { present: boolean; value: unknown },
): Promise<Record<string, unknown>> {
  const { audit, ctx } = makeAudit('error-matrix-' + name)
  audit.setAuthorization(cleanAuthorization())
  sendCleanPrefix(ctx)
  ctx.emit(toolCall(3, name + '-call', R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }))
  ctx.emit(toolResultObserved(4, name + '-call', isError, dataError))
  return finish(audit, true)
}

async function testErrorTrueWithoutDataError(): Promise<void> {
  const summary = await runErrorMatrixCase('true-no-error', { present: true, value: true }, { present: false, value: undefined })
  assert.equal(summary['errorResults'], 1)
  assert.equal(summary['successResults'], 0)
  assert.equal(summary['dataErrorValidResults'], 0)
  assert.equal(summary['bridgeReturnedOk'], false)
}

async function testFalseWithDataError(): Promise<void> {
  const summary = await runErrorMatrixCase(
    'false-with-error',
    { present: true, value: false },
    { present: true, value: { name: 'OfflineToolError', code: 'OFFLINE_TOOL_ERROR' } },
  )
  assert.equal(summary['errorResults'], 1)
  assert.equal(summary['successResults'], 0)
  assert.equal(summary['dataErrorValidResults'], 1)
  assert.equal(summary['bridgeReturnedOk'], false)
  assert.equal(summary['testAuthorizationVerified'], false)
}

async function testTrueWithDataError(): Promise<void> {
  const summary = await runErrorMatrixCase(
    'true-with-error',
    { present: true, value: true },
    { present: true, value: { name: 'OfflineToolError', code: 'OFFLINE_TOOL_ERROR' } },
  )
  assert.equal(summary['errorResults'], 1)
  assert.equal(summary['successResults'], 0)
  assert.equal(summary['dataErrorValidResults'], 1)
  assert.equal(summary['bridgeReturnedOk'], false)
}

async function testFalseWithoutDataError(): Promise<void> {
  const summary = await runErrorMatrixCase('false-no-error', { present: true, value: false }, { present: false, value: undefined })
  assert.equal(summary['errorResults'], 0)
  assert.equal(summary['successResults'], 1)
  assert.equal(summary['errorEvidenceMalformedEvents'], 0)
  assert.equal(summary['bridgeReturnedOk'], true)
  assert.equal(summary['testAuthorizationVerified'], true)
}

async function testMissingIsErrorWithDataError(): Promise<void> {
  const summary = await runErrorMatrixCase(
    'missing-iserror-with-error',
    { present: false, value: undefined },
    { present: true, value: { name: 'OfflineToolError', code: 'OFFLINE_TOOL_ERROR' } },
  )
  assert.equal(summary['errorResults'], 1)
  assert.equal(summary['successResults'], 0)
  assert.equal(summary['dataErrorValidResults'], 1)
}

async function testBothErrorFieldsMissing(): Promise<void> {
  const summary = await runErrorMatrixCase('both-missing', { present: false, value: undefined }, { present: false, value: undefined })
  assert.equal(summary['errorResults'], 0)
  assert.equal(summary['successResults'], 0)
  assert.equal((summary['malformedEvents'] as number) > 0, true)
  assert.equal(summary['errorEvidenceMalformedEvents'], 1)
  assert.equal(summary['testAuthorizationVerified'], false)
}

async function testInvalidDataErrorType(): Promise<void> {
  const summary = await runErrorMatrixCase(
    'invalid-data-error',
    { present: true, value: false },
    { present: true, value: 'not-an-error-object' },
  )
  assert.equal(summary['errorResults'], 0)
  assert.equal(summary['successResults'], 0)
  assert.equal(summary['dataErrorInvalidResults'], 1)
  assert.equal((summary['malformedEvents'] as number) > 0, true)
  assert.equal(summary['testAuthorizationVerified'], false)
}

async function testOrganCalledTwice(): Promise<void> {
  const { audit, ctx } = makeAudit('organ-twice')
  audit.setAuthorization(cleanAuthorization())
  sendCleanPrefix(ctx)
  ctx.emit(toolCall(3, 'organ-a', 'organ_memory_v2_recall', { query: 'offline' }))
  ctx.emit(toolResult(4, 'organ-a', false))
  ctx.emit(toolCall(5, 'organ-b', 'organ_memory_v2_recall', { query: 'offline' }))
  ctx.emit(toolResult(6, 'organ-b', false))
  const summary = finish(audit, true)
  assert.equal(summary['organToolCallCount'], 2)
  assert.deepEqual(summary['organToolsCalled'], ['organ_memory_v2_recall'])
  assert.equal(summary['testAuthorizationVerified'], false)
}

async function testCallIdAnomalies(): Promise<void> {
  const { audit, ctx } = makeAudit('callid-anomalies')
  audit.setAuthorization(cleanAuthorization())
  sendCleanPrefix(ctx)
  ctx.emit(toolCall(3, undefined, R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }))
  ctx.emit(toolCall(4, 'dup-call', R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }))
  ctx.emit(toolCall(5, 'dup-call', R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }))
  ctx.emit(toolResult(6, 'orphan-call', false))
  const summary = finish(audit, true)
  assert.equal((summary['malformedEvents'] as number) > 0, true)
  assert.equal(summary['duplicateCallIds'], 1)
  assert.equal(summary['orphanResults'], 1)
  assert.equal(summary['pendingCalls'], 1)
  assert.equal(summary['testAuthorizationVerified'], false)
}

async function testEmptyCallIdDoesNotShareMapKey(): Promise<void> {
  const { audit, ctx } = makeAudit('empty-callid')
  audit.setAuthorization(cleanAuthorization())
  sendCleanPrefix(ctx)
  ctx.emit(toolCall(3, '', R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }))
  ctx.emit(toolCall(4, '', R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }))
  const summary = finish(audit, true)
  assert.equal(summary['duplicateCallIds'], 0)
  assert.equal((summary['malformedEvents'] as number) >= 2, true)
  assert.equal(summary['pendingCalls'], 0)
  assert.equal(summary['testAuthorizationVerified'], false)
}

async function testPendingAndMalformed(): Promise<void> {
  const { audit, ctx } = makeAudit('pending-malformed')
  audit.setAuthorization(cleanAuthorization())
  sendCleanPrefix(ctx)
  ctx.emit(toolCall(3, 'pending-call', R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }))
  ctx.emit(event('tool/call', {}, 4))
  const summary = finish(audit, true)
  assert.equal(summary['pendingCalls'], 1)
  assert.equal((summary['malformedEvents'] as number) > 0, true)
  assert.equal(summary['testAuthorizationVerified'], false)
}

async function testAuthFlagFalseAtBridge(): Promise<void> {
  const { audit, ctx } = makeAudit('auth-false')
  audit.setAuthorization({ ...cleanAuthorization(), guardActive: false })
  sendCleanPrefix(ctx)
  ctx.emit(toolCall(3, 'auth-false-call', R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }))
  ctx.emit(toolResult(4, 'auth-false-call', false))
  const summary = finish(audit, true)
  assert.equal(summary['authorizationActiveAtBridgeCall'], false)
  assert.equal(summary['testAuthorizationVerified'], false)
}

async function testAuditPathRejection(): Promise<void> {
  assert.throws(
    () => assertR1TestAuditPath('D:\\iT\\digital-life-core\\production-audit.jsonl'),
    /dedicated test audit root/,
  )
  assert.throws(
    () => assertR1TestAuditPath(R1_TEST_AUDIT_ROOT + '\\..\\..\\digital-life-core\\escape.jsonl'),
    /dedicated test audit root/,
  )
  assert.throws(
    () => assertR1TestAuditPath('C:\\Windows\\Temp\\r1-audit.jsonl'),
    /dedicated test audit root/,
  )
  assert.throws(
    () => assertR1TestAuditPath(R1_TEST_AUDIT_ROOT + '\\not-jsonl.txt'),
    /must be a .jsonl file/,
  )
}

function makeRawAudit(name: string, ctx: FakeContext): R1TestAudit {
  return new R1TestAudit(ctx as unknown as Context, makeAgent(), join(R1_TEST_AUDIT_ROOT, 'r27-' + name + '.jsonl'), {
    expectedPromptSha256: PROMPT_SHA,
    expectedPromptLength: R1_TEST_AUTHORIZATION_TEXT.length,
  })
}

async function testR27StartFailureBeforeRegistration(): Promise<void> {
  const ctx = new FakeContext()
  ctx.throwOnSubscribe = true
  const audit = makeRawAudit('start-before', ctx)
  assert.throws(() => audit.start(), /simulated session listener subscription failure/)
  assert.equal(audit.listenerState().started, false)
  assert.match(String(audit.listenerState().startFailure), /simulated session listener subscription failure/)
  assert.equal(audit.recordsSnapshot().some(item => item.type === 'audit/listener_start_failed'), true)
  assert.throws(() => audit.start(), /refused to repeat start after failure/)
  audit.dispose()
}

async function testR27StartFailureAfterRegistrationRollsBackListener(): Promise<void> {
  const ctx = new FakeContext()
  ctx.throwAfterSubscribe = true
  const audit = makeRawAudit('start-after', ctx)
  assert.throws(() => audit.start(), /failure after registration/)
  assert.equal(audit.listenerState().started, false)
  assert.equal(ctx.hasListener(), false)
  assert.equal(ctx.offCalls, 1)
  assert.equal(audit.recordsSnapshot().some(item => item.type === 'audit/listener_start_failed'), true)
  audit.dispose()
}

async function testR27DisposeFailureIsRecordedAndStartIsRefusedAfterDispose(): Promise<void> {
  const ctx = new FakeContext()
  const audit = makeRawAudit('dispose-fail', ctx)
  audit.start()
  ctx.failDispose = true
  assert.throws(() => audit.dispose(), /simulated session listener dispose failure/)
  assert.match(String(audit.listenerState().disposeFailure), /simulated session listener dispose failure/)
  assert.equal(audit.recordsSnapshot().some(item => item.type === 'audit/listener_dispose_failed'), true)
  assert.throws(() => audit.dispose(), /refused to repeat dispose after failure/)
  assert.throws(() => audit.start(), /already disposed/)
}

async function testR27AuditWriteFailureDoesNotBubbleFromListener(): Promise<void> {
  const ctx = new FakeContext()
  const audit = makeRawAudit('write-fail', ctx)
  audit.start()
  const path = join(R1_TEST_AUDIT_ROOT, 'r27-write-fail.jsonl')
  unlinkSync(path)
  mkdirSync(path)
  try {
    assert.doesNotThrow(() => ctx.emit(toolCall(1, 'r27-call', R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] })))
    const failures = audit.auditFailures()
    assert.equal(failures.length > 0, true)
    assert.equal(failures.some(item => item.eventType === 'audit/tool-call'), true)
    const summary = audit.summary()
    assert.equal((summary['auditWriteFailureCount'] as number) > 0, true)
    assert.equal(summary['testAuthorizationVerified'], false)
    assert.equal(summary['testAuthorizationStatus'], 'unknown')
  } finally {
    audit.dispose()
    rmSync(path, { recursive: true, force: true })
  }
}

async function testR27RecordAfterDisposeIsNotSilentlyDropped(): Promise<void> {
  const ctx = new FakeContext()
  const audit = makeRawAudit('after-dispose', ctx)
  audit.start()
  audit.dispose()
  assert.throws(() => audit.record({ type: 'audit/late-event' }), /audit is disposed/)
}

async function testR27RepeatedStartAndStopIsDeterministic(): Promise<void> {
  const ctx = new FakeContext()
  const audit = makeRawAudit('repeat', ctx)
  audit.start()
  audit.start()
  assert.equal(ctx.hasListener(), true)
  ctx.emit(toolCall(1, 'r27-repeat-call', R1_TEST_ALLOWED_TOOL, { action: 'get', topics: ['memory'] }))
  audit.dispose()
  audit.dispose()
  assert.equal(ctx.hasListener(), false)
  assert.throws(() => audit.start(), /already disposed/)
}

async function runCase(name: string, fn: () => Promise<void>): Promise<void> {
  await fn()
  process.stdout.write('CASE PASS ' + name + '\n')
}

async function main(): Promise<void> {
  await runCase('audit_path_rejection', testAuditPathRejection)
  await runCase('clean_verified', testCleanVerified)
  await runCase('missing_tool_table', testMissingToolTable)
  await runCase('valid_empty_tool_table', testValidEmptyToolTable)
  await runCase('organ_table_makes_overall_false', testOrganTableMakesOverallFalse)
  await runCase('data_error_without_is_error', testDataErrorWithoutIsError)
  await runCase('organ_called_twice', testOrganCalledTwice)
  await runCase('call_id_anomalies', testCallIdAnomalies)
  await runCase('empty_call_id_does_not_share_map_key', testEmptyCallIdDoesNotShareMapKey)
  await runCase('pending_and_malformed', testPendingAndMalformed)
  await runCase('auth_flag_false_at_bridge', testAuthFlagFalseAtBridge)
  await runCase('error_true_without_data_error', testErrorTrueWithoutDataError)
  await runCase('error_false_with_data_error', testFalseWithDataError)
  await runCase('error_true_with_data_error', testTrueWithDataError)
  await runCase('error_false_without_data_error', testFalseWithoutDataError)
  await runCase('error_missing_iserror_with_data_error', testMissingIsErrorWithDataError)
  await runCase('error_both_fields_missing', testBothErrorFieldsMissing)
  await runCase('error_invalid_data_error_type', testInvalidDataErrorType)
  await runCase('r27_start_failure_before_registration', testR27StartFailureBeforeRegistration)
  await runCase('r27_start_failure_after_registration_rolls_back_listener', testR27StartFailureAfterRegistrationRollsBackListener)
  await runCase('r27_dispose_failure_recorded_and_start_refused', testR27DisposeFailureIsRecordedAndStartIsRefusedAfterDispose)
  await runCase('r27_audit_write_failure_does_not_bubble_from_listener', testR27AuditWriteFailureDoesNotBubbleFromListener)
  await runCase('r27_record_after_dispose_not_silently_dropped', testR27RecordAfterDisposeIsNotSilentlyDropped)
  await runCase('r27_repeated_start_and_stop_deterministic', testR27RepeatedStartAndStopIsDeterministic)
  process.stdout.write(JSON.stringify({
    ok: true,
    cases: 24,
    note: 'fake session events only; audit files under dedicated runtime-audit root',
  }) + '\n')
}

main().catch(error => {
  process.stderr.write((error instanceof Error ? error.stack ?? error.message : String(error)) + '\n')
  process.exitCode = 1
})






