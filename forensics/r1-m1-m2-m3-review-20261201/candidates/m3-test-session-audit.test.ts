/**
 * M3 offline test: fake session events only. No real DSH tool, no real memory call.
 * It verifies the audit's hash/field logic, not a live session.
 */

import { strict as assert } from 'node:assert'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from 'cordis'
import { R1TestAudit } from './m3-test-session-audit'

process.env.R1_TEST_SESSION = '1'

const auditPath = 'D:\\iT\\r1-stage3-candidates-20261201\\evidence\\m3-offline-audit.jsonl'
let listener: ((session: unknown, event: unknown) => void) | undefined

const fakeCtx = {
  on(name: string, fn: (session: unknown, event: unknown) => void) {
    assert.equal(name, 'session/event')
    listener = fn
    return () => { listener = undefined }
  },
} as unknown as Context

const audit = new R1TestAudit(fakeCtx, {} as Agent, auditPath)
audit.start()
audit.setAuthorization({
  active: true,
  allowedTool: 'bridge_context',
  maxCalls: 1,
  restrictionActive: true,
  guardActive: true,
})

function emit(event: unknown) {
  assert.ok(listener)
  listener!(undefined, event)
}

emit({
  type: 'system/message', seq: 1, time: 1000,
  data: { turn: 0, step: 0, message: { role: 'system', content: 'prefix\n[R1-TEST-AUTHORIZATION-20261201]\nsuffix' } },
})
emit({
  type: 'request/header', seq: 2, time: 1001,
  data: { header: { tools: [
    { name: 'bridge_context', description: 'x', parameters: {} },
    { name: 'organ_memory_v2_recall', description: 'y', parameters: {} },
  ] } },
})
emit({
  type: 'tool/call', seq: 3, time: 1002,
  data: { turn: 0, step: 0, callId: 'c1', name: 'bridge_context', arguments: '{"action":"get","topics":["memory"],"query":"x"}' },
})
emit({
  type: 'tool/result', seq: 4, time: 1010,
  data: { turn: 0, step: 0, message: { toolCallId: 'c1', isError: false, content: 'result body' } },
})
emit({
  type: 'tool/call', seq: 5, time: 1020,
  data: { turn: 0, step: 0, callId: 'c2', name: 'organ_memory_v2_recall', arguments: '{"query":"x"}' },
})
emit({
  type: 'tool/result', seq: 6, time: 1030,
  data: { turn: 0, step: 0, message: { toolCallId: 'c2', isError: true, content: 'denied' }, error: { code: 'AUTHORIZATION_EXCEEDED', name: 'AUTHORIZATION_EXCEEDED' } },
})

// 7. An out-of-order / unpaired tool result must be recorded as orphan, not paired to a call.
emit({
  type: 'tool/result', seq: 7, time: 1040,
  data: { turn: 0, step: 0, message: { toolCallId: 'orphan-call', isError: false, content: 'late result' } },
})

const summary = audit.summary()
assert.equal(summary.bridgeStarted, true)
assert.equal(summary.bridgeReturned, true)
assert.equal(summary.bridgeReturnedOk, true)
assert.equal(summary.bridgeAttempts, 1)
assert.equal(summary.callLimitExceeded, false)
assert.deepEqual(summary.organToolsCalled, ['organ_memory_v2_recall'])
assert.equal(summary.organToolCallCount, 1)
assert.equal(summary.deniedResults, 1)
assert.equal(summary.orphanResults, 1)
assert.equal(summary.authorizationEffective, true)
assert.equal(summary.authorizationMarkerIndex >= 0, true)
assert.equal(summary.toolCount, 2)
assert.equal(summary.toolTableCount, 1)
assert.equal(summary.systemPromptCount, 1)

const records = audit.finish()
audit.dispose()
assert.ok(records.some(r => r.type === 'audit/system-prompt' && r.markerPresent === true))
assert.ok(records.some(r => r.type === 'audit/tool-call' && r.memorySource === 'organ'))
assert.ok(records.some(r => r.type === 'audit/tool-result' && r.errorCode === 'AUTHORIZATION_EXCEEDED'))

console.log(JSON.stringify({ ok: true, records: records.length, auditPath }, null, 2))
