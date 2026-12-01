/**
 * M1 offline unit test design. It does NOT execute any real tool and does NOT touch DSH.
 * It tests the pure `createR1TestGuard` logic only:
 * - first valid bridge_context call passes,
 * - second call is denied with AUTHORIZATION_EXCEEDED,
 * - any organ memory tool is denied,
 * - action/list or topics=["outfit"] is denied.
 *
 * Run only in a test workspace, e.g. `npx tsx m1-test-tool-allowlist.test.ts`.
 */

import { strict as assert } from 'node:assert'
import type { ToolExecution } from '@deepseek-ai/dsh-tools'
import { createR1TestGuard } from './m1-test-tool-allowlist'
import { R1_TEST_DENIAL_CODE, type R1AuditSink } from './r1-test-constants'

function fakeExecution(name: string, args: unknown, callId = 'call-1'): ToolExecution {
  return {
    callId,
    name,
    arguments: args,
    agent: undefined,
    signal: new AbortController().signal,
    rootCallId: callId,
    token: Symbol('test'),
  } as unknown as ToolExecution
}

function fakeAudit(): R1AuditSink & { events: Record<string, unknown>[] } {
  const events: Record<string, unknown>[] = []
  return {
    events,
    record(event) { events.push(event) },
    setAuthorization() { /* not needed for the pure guard test */ },
  }
}

const state = { attempts: 0, violation: undefined as string | undefined, definitionIdentity: undefined as { name: string } | undefined }
const audit = fakeAudit()
const guard = createR1TestGuard(audit, state)

// 1. First valid call is allowed.
assert.equal(guard(fakeExecution('bridge_context', { action: 'get', topics: ['memory'] }, 'call-1')), undefined)

// 2. Second call is denied; the structured code is AUTHORIZATION_EXCEEDED.
const second = guard(fakeExecution('bridge_context', { action: 'get', topics: ['memory'] }, 'call-2'))
assert.ok(typeof second === 'object' && second !== null)
assert.equal((second as { info?: { code?: string } }).info?.code, R1_TEST_DENIAL_CODE)
assert.match((second as { reason: string }).reason, /call limit 1 exceeded/)

// 3. An organ memory tool is denied even if it somehow reaches the guard.
const organ = guard(fakeExecution('organ_memory_v2_recall', { query: 'x' }, 'call-3'))
assert.ok(typeof organ === 'object' && organ !== null)
assert.equal((organ as { info?: { code?: string } }).info?.code, R1_TEST_DENIAL_CODE)

// 4. A separate guard instance rejects wrong bridge_context arguments.
const badState = { attempts: 0, violation: undefined as string | undefined, definitionIdentity: undefined as { name: string } | undefined }
const badGuard = createR1TestGuard(fakeAudit(), badState)
const badArgs = badGuard(fakeExecution('bridge_context', { action: 'list', topics: ['memory'] }, 'call-4'))
assert.ok(typeof badArgs === 'object' && badArgs !== null)
assert.equal((badArgs as { info?: { code?: string } }).info?.code, R1_TEST_DENIAL_CODE)
assert.match((badArgs as { reason: string }).reason, /action=get/)

// 5. Optional query string remains allowed on the first call.
const queryState = { attempts: 0, violation: undefined as string | undefined, definitionIdentity: undefined as { name: string } | undefined }
const queryGuard = createR1TestGuard(fakeAudit(), queryState)
assert.equal(queryGuard(fakeExecution('bridge_context', { action: 'get', topics: ['memory'], query: 'last agreement' }, 'call-5')), undefined)

console.log(JSON.stringify({ ok: true, events: audit.events.length }, null, 2))
