/**
 * Offline tests for M2 revision 2026-12-02.
 *
 * Uses a fake systemPrompt implementation and the real renderPrompt/join semantics. It never
 * assembles a production prompt, never starts an agent, and never sends a model request.
 */

import assert from 'node:assert/strict'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from '@deepseek-ai/cordis'
import { renderPrompt } from '@deepseek-ai/dsh-system-prompt'
import {
  R1_TEST_AUTHORIZATION_TEXT,
  R1_TEST_AUTHORIZATION_TEXT_SHA256,
  installR1TestAuthorizationPrompt,
} from './m2-test-authorization-prompt'
import {
  R1_TEST_AUTHORIZATION_MARKER,
  R1_TEST_AUTHORIZATION_SECTION,
  R1_TEST_ENV_FLAG,
  type R1AuditSink,
} from './r1-test-constants'

process.env[R1_TEST_ENV_FLAG] = '1'

interface FakeSection {
  name: string
  order: number
  interpolate: false
  text: string
}

class FakeSystemPrompt {
  readonly sections: FakeSection[] = [
    { name: 'persona', order: 100, interpolate: false, text: 'PERSONA\n' },
    { name: 'deployment-suffix', order: 10200, interpolate: false, text: 'DEPLOYMENT SUFFIX\n' },
  ]

  section(section: FakeSection): () => void {
    this.sections.push(section)
    return () => {
      const index = this.sections.indexOf(section)
      if (index >= 0) this.sections.splice(index, 1)
    }
  }

  async assemble(_context: Record<string, unknown>): Promise<{ sections: readonly FakeSection[] }> {
    return { sections: [...this.sections].sort((left, right) => left.order - right.order) }
  }

  appendTrailing(): void {
    this.sections.push({ name: 'trailing-production-like-section', order: 20000, interpolate: false, text: 'TRAILING\n' })
  }

  setAuthorizationText(text: string): void {
    const section = this.sections.find(candidate => candidate.name === R1_TEST_AUTHORIZATION_SECTION)
    if (section === undefined) throw new Error('authorization section missing in fake')
    section.text = text
  }
}

function makeAgent(): Agent {
  return { id: 'r1-test-offline-m2', session: { header: { isSeeded: false, meta: { agentPreset: 'r1-test-unpublished', origin: 'user', delegationDepth: 0 } } } } as unknown as Agent
}

function makeHarness(): { ctx: Context; prompt: FakeSystemPrompt; audit: R1AuditSink; records: Record<string, unknown>[] } {
  const prompt = new FakeSystemPrompt()
  const records: Record<string, unknown>[] = []
  const audit: R1AuditSink = {
    record(event) { records.push(event) },
    setAuthorization() { /* M2 does not own authorization state */ },
  }
  const ctx = { systemPrompt: prompt } as unknown as Context
  return { ctx, prompt, audit, records }
}

async function testInstallAndObservedExact(): Promise<void> {
  const agent = makeAgent()
  const { ctx, prompt, audit } = makeHarness()
  const installed = await installR1TestAuthorizationPrompt(ctx, agent, audit)
  assert.equal(installed.expectedRenderedSha256.length, 64)
  assert.equal(installed.expectedAuthorizationTextSha256, R1_TEST_AUTHORIZATION_TEXT_SHA256)
  assert.equal(prompt.sections.some(section => section.name === R1_TEST_AUTHORIZATION_SECTION), true)

  const assembly = await prompt.assemble({})
  const rendered = renderPrompt(assembly as never)
  assert.equal(rendered.endsWith(R1_TEST_AUTHORIZATION_TEXT), true)
  const observed = installed.verifyObservedSystemMessage(rendered)
  assert.equal(observed.matchesInstallationRenderedSha256, true)
  assert.equal(observed.markerCount, 1)
  assert.equal(observed.fullTextPresent, true)
  assert.equal(observed.endsWithAuthorizationText, true)
  assert.equal(observed.firstMismatchIndex, -1)
  installed.dispose()
}

async function testMarkerMissing(): Promise<void> {
  const agent = makeAgent()
  const { ctx, prompt, audit } = makeHarness()
  const installed = await installR1TestAuthorizationPrompt(ctx, agent, audit)
  prompt.setAuthorizationText(R1_TEST_AUTHORIZATION_TEXT.replace(R1_TEST_AUTHORIZATION_MARKER, '[REDACTED]'))
  await assert.rejects(() => installed.verify(), /authorization marker appears 0 times/)
  installed.dispose()
}

async function testMarkerDuplicate(): Promise<void> {
  const agent = makeAgent()
  const { ctx, prompt, audit } = makeHarness()
  const installed = await installR1TestAuthorizationPrompt(ctx, agent, audit)
  prompt.setAuthorizationText(R1_TEST_AUTHORIZATION_TEXT + '\n' + R1_TEST_AUTHORIZATION_MARKER)
  await assert.rejects(() => installed.verify(), /authorization marker appears 2 times/)
  installed.dispose()
}

async function testSectionNotLast(): Promise<void> {
  const agent = makeAgent()
  const { ctx, prompt, audit } = makeHarness()
  const installed = await installR1TestAuthorizationPrompt(ctx, agent, audit)
  prompt.appendTrailing()
  await assert.rejects(() => installed.verify(), /not the last non-empty prompt section/)
  installed.dispose()
}

async function testObservedMissingAndTrailingText(): Promise<void> {
  const agent = makeAgent()
  const { ctx, prompt, audit } = makeHarness()
  const installed = await installR1TestAuthorizationPrompt(ctx, agent, audit)
  const assembly = await prompt.assemble({})
  const rendered = renderPrompt(assembly as never)

  assert.throws(() => installed.verifyObservedSystemMessage('M2 marker missing'), /authorization marker appears 0 times/)
  assert.throws(() => installed.verifyObservedSystemMessage(rendered + '\n\nTRAILING SENTINEL'), /not the final suffix/)
  installed.dispose()
}

async function testObservedDiffersFromInstall(): Promise<void> {
  const agent = makeAgent()
  const { ctx, prompt, audit } = makeHarness()
  const installed = await installR1TestAuthorizationPrompt(ctx, agent, audit)
  const assembly = await prompt.assemble({})
  const rendered = renderPrompt(assembly as never)
  const changed = 'PREFIX WHICH IS NOT IN THE INSTALL ASSEMBLY\n\n' + rendered

  // The authorization suffix is still present, but the actual full prompt hash differs from install.
  assert.throws(() => installed.verifyObservedSystemMessage(changed), /differs from the installation assembly/)
  installed.dispose()
}

async function runCase(name: string, fn: () => Promise<void>): Promise<void> {
  await fn()
  process.stdout.write('CASE PASS ' + name + '\n')
}

async function main(): Promise<void> {
  assert.equal(R1_TEST_AUTHORIZATION_TEXT_SHA256.length, 64)
  await runCase('install_and_observed_exact', testInstallAndObservedExact)
  await runCase('marker_missing', testMarkerMissing)
  await runCase('marker_duplicate', testMarkerDuplicate)
  await runCase('section_not_last', testSectionNotLast)
  await runCase('observed_missing_and_trailing_text', testObservedMissingAndTrailingText)
  await runCase('observed_differs_from_install', testObservedDiffersFromInstall)
  process.stdout.write(JSON.stringify({
    ok: true,
    cases: 6,
    note: 'fake systemPrompt only; real renderPrompt formatting; no model request',
  }) + '\n')
}

main().catch(error => {
  process.stderr.write((error instanceof Error ? error.stack ?? error.message : String(error)) + '\n')
  process.exitCode = 1
})


