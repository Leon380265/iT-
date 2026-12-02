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
  failSection = false
  failDispose = false
  failAssemble = false

  section(section: FakeSection): () => void {
    if (this.failSection) throw new Error('simulated prompt section registration failure')
    this.sections.push(section)
    return () => {
      if (this.failDispose) throw new Error('simulated prompt section dispose failure')
      const index = this.sections.indexOf(section)
      if (index >= 0) this.sections.splice(index, 1)
    }
  }

  async assemble(_context: Record<string, unknown>): Promise<{ sections: readonly FakeSection[] }> {
    if (this.failAssemble) throw new Error('simulated prompt assemble failure after registration')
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

async function testR27InstallFailurePreservesOriginalAndSeparatesAuditFailure(): Promise<void> {
  const agent = makeAgent()
  const prompt = new FakeSystemPrompt()
  prompt.failSection = true
  const records: Record<string, unknown>[] = []
  const audit: R1AuditSink = {
    record(event) {
      records.push(event)
      if (event.type === 'prompt/install_failed') throw new Error('simulated audit write failure')
    },
    setAuthorization() { /* M2 does not own authorization state */ },
  }
  let caught: unknown
  try {
    await installR1TestAuthorizationPrompt({ systemPrompt: prompt } as unknown as Context, agent, audit)
  } catch (error) {
    caught = error
  }
  assert.equal(caught instanceof Error, true)
  assert.match((caught as Error).message, /simulated prompt section registration failure/)
  const metadata = (caught as Error & { r1PromptInstallFailure?: { auditFailures?: string[] } }).r1PromptInstallFailure
  assert.ok(metadata !== undefined)
  assert.equal(metadata?.auditFailures?.some(item => item.includes('prompt-install-failed-record')), true)
  assert.equal(records.some(record => record.type === 'prompt/audit_failed'), true)
}

async function testR27CleanupFailureMarksUncertainAndPreservesOriginal(): Promise<void> {
  const agent = makeAgent()
  const { ctx, prompt, audit, records } = makeHarness()
  prompt.failDispose = true
  prompt.failAssemble = true
  let caught: unknown
  try {
    await installR1TestAuthorizationPrompt(ctx, agent, audit)
  } catch (error) {
    caught = error
  }
  assert.equal(caught instanceof Error, true)
  assert.match((caught as Error).message, /simulated prompt assemble failure after registration/)
  const metadata = (caught as Error & { r1PromptInstallFailure?: { cleanupState?: string; cleanupError?: string } }).r1PromptInstallFailure
  assert.equal(metadata?.cleanupState, 'dispose_failed')
  assert.match(String(metadata?.cleanupError), /simulated prompt section dispose failure/)
  assert.equal(records.some(record => record.type === 'prompt/cleanup_unknown'), true)
  const cleanupRecord = records.find(record => record.type === 'prompt/cleanup_unknown')
  assert.equal(cleanupRecord?.reason, 'prompt section removal was not confirmed; resource state is uncertain')
}

async function testR27DisposeFailureIsNotRetriedAsSuccess(): Promise<void> {
  const agent = makeAgent()
  const { ctx, prompt, audit } = makeHarness()
  const installed = await installR1TestAuthorizationPrompt(ctx, agent, audit)
  prompt.failDispose = true
  assert.throws(() => installed.dispose(), /simulated prompt section dispose failure/)
  assert.throws(() => installed.dispose(), /refused to repeat dispose/)
}

async function testR27AuditFailureDoesNotHideCleanupFailure(): Promise<void> {
  const agent = makeAgent()
  const prompt = new FakeSystemPrompt()
  prompt.failDispose = true
  prompt.failAssemble = true
  const records: Record<string, unknown>[] = []
  const audit: R1AuditSink = {
    record(event) {
      records.push(event)
      if (event.type === 'prompt/cleanup_unknown') throw new Error('simulated cleanup audit failure')
    },
    setAuthorization() { /* M2 does not own authorization state */ },
  }
  let caught: unknown
  try {
    await installR1TestAuthorizationPrompt({ systemPrompt: prompt } as unknown as Context, agent, audit)
  } catch (error) {
    caught = error
  }
  assert.match((caught as Error).message, /simulated prompt assemble failure/)
  const metadata = (caught as Error & { r1PromptInstallFailure?: { auditFailures?: string[]; cleanupState?: string } }).r1PromptInstallFailure
  assert.equal(metadata?.cleanupState, 'dispose_failed')
  assert.equal(metadata?.auditFailures?.some(item => item.includes('prompt-cleanup-unknown-record')), true)
  assert.equal(records.some(record => record.type === 'prompt/audit_failed'), true)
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
  await runCase('r27_install_failure_preserves_original_and_separates_audit', testR27InstallFailurePreservesOriginalAndSeparatesAuditFailure)
  await runCase('r27_cleanup_failure_marks_uncertain_and_preserves_original', testR27CleanupFailureMarksUncertainAndPreservesOriginal)
  await runCase('r27_dispose_failure_is_not_retried_as_success', testR27DisposeFailureIsNotRetriedAsSuccess)
  await runCase('r27_audit_failure_does_not_hide_cleanup_failure', testR27AuditFailureDoesNotHideCleanupFailure)
  process.stdout.write(JSON.stringify({
    ok: true,
    cases: 10,
    note: 'fake systemPrompt only; real renderPrompt formatting; no model request',
  }) + '\n')
}

main().catch(error => {
  process.stderr.write((error instanceof Error ? error.stack ?? error.message : String(error)) + '\n')
  process.exitCode = 1
})


