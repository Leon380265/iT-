/**
 * Offline tests for M1-IDENTITY: `isSeeded` must be explicitly `false`.
 *
 * Fake Agent objects only. No real agent, DSH session, tool, or memory call.
 */

import assert from 'node:assert/strict'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { verifyR1TestAgentIdentity } from './m1-test-tool-allowlist'
import { R1_TEST_AGENT_PRESET } from './r1-test-constants'

function makeAgent(header: Record<string, unknown> | undefined): Agent {
  const session = header === undefined ? {} : { header }
  return {
    id: 'r1-test-identity-is-seeded',
    session,
  } as unknown as Agent
}

function identityAgent(header: Record<string, unknown> | undefined): ReturnType<typeof verifyR1TestAgentIdentity> {
  return verifyR1TestAgentIdentity(makeAgent(header))
}

async function runCase(name: string, fn: () => Promise<void>): Promise<void> {
  await fn()
  process.stdout.write('CASE PASS ' + name + '\n')
}

async function main(): Promise<void> {
  await runCase('is_seeded_explicitly_false', async () => {
    const identity = identityAgent({
      isSeeded: false,
      meta: { agentPreset: R1_TEST_AGENT_PRESET, origin: 'user', delegationDepth: 0 },
    })
    assert.equal(identity.verified, true)
    assert.equal(identity.isSeededExplicitlyFalse, true)
    assert.equal(identity.isSeededStatus, 'explicitly_false')
    assert.equal(identity.isSeededRaw, false)
  })

  await runCase('is_seeded_true_rejected', async () => {
    const identity = identityAgent({
      isSeeded: true,
      meta: { agentPreset: R1_TEST_AGENT_PRESET, origin: 'user', delegationDepth: 0 },
    })
    assert.equal(identity.verified, false)
    assert.equal(identity.isSeededExplicitlyFalse, false)
    assert.equal(identity.isSeededStatus, 'true')
  })

  await runCase('is_seeded_undefined_rejected', async () => {
    const identity = identityAgent({
      isSeeded: undefined,
      meta: { agentPreset: R1_TEST_AGENT_PRESET, origin: 'user', delegationDepth: 0 },
    })
    assert.equal(identity.verified, false)
    assert.equal(identity.isSeededExplicitlyFalse, false)
    assert.equal(identity.isSeededStatus, 'invalid_type')
  })

  await runCase('is_seeded_null_rejected', async () => {
    const identity = identityAgent({
      isSeeded: null,
      meta: { agentPreset: R1_TEST_AGENT_PRESET, origin: 'user', delegationDepth: 0 },
    })
    assert.equal(identity.verified, false)
    assert.equal(identity.isSeededExplicitlyFalse, false)
    assert.equal(identity.isSeededStatus, 'invalid_type')
  })

  await runCase('is_seeded_string_false_rejected', async () => {
    const identity = identityAgent({
      isSeeded: 'false',
      meta: { agentPreset: R1_TEST_AGENT_PRESET, origin: 'user', delegationDepth: 0 },
    })
    assert.equal(identity.verified, false)
    assert.equal(identity.isSeededExplicitlyFalse, false)
    assert.equal(identity.isSeededStatus, 'invalid_type')
  })

  await runCase('header_missing_rejected', async () => {
    const identity = identityAgent(undefined)
    assert.equal(identity.verified, false)
    assert.equal(identity.isSeededExplicitlyFalse, false)
    assert.equal(identity.isSeededStatus, 'missing')
  })

  process.stdout.write(JSON.stringify({
    ok: true,
    cases: 6,
    note: 'fake Agent identity objects only; no real agent or session',
  }) + '\n')
}

main().catch(error => {
  process.stderr.write((error instanceof Error ? error.stack ?? error.message : String(error)) + '\n')
  process.exitCode = 1
})
