/**
 * M2 candidate: test-session-only authorization instruction.
 *
 * Revision 2026-12-02 adds complete validation of the *actual* final `system/message`
 * text, not just the assembly captured during installation:
 * - marker count, full authorization text presence, and suffix/last-section position;
 * - a byte-level hash of the installation-time rendered prompt, compared with the
 *   observed `system/message` text;
 * - first-mismatch index and observed length/hash for review.
 *
 * The section is registered on the unpublished test agent's `agentCtx.systemPrompt`, so it is
 * scoped to that agent/session. It does not touch the deployment profile, the production persona,
 * or any global prompt section. Placement is after DEPLOYMENT_PERSONA_SUFFIX (10200), making the
 * authorization the final non-empty section. The prompt is only a behavioral instruction; M1
 * remains the boundary.
 */

import { createHash } from 'node:crypto'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from '@deepseek-ai/cordis'
import { renderPrompt } from '@deepseek-ai/dsh-system-prompt'
import {
  R1_TEST_AUTHORIZATION_MARKER,
  R1_TEST_AUTHORIZATION_ORDER,
  R1_TEST_AUTHORIZATION_SECTION,
  R1_TEST_MAX_CALLS,
  assertR1TestEnvironment,
  type R1AuditSink,
} from './r1-test-constants'

const MARKER = R1_TEST_AUTHORIZATION_MARKER
const SECTION = R1_TEST_AUTHORIZATION_SECTION
const ORDER = R1_TEST_AUTHORIZATION_ORDER

export const R1_TEST_AUTHORIZATION_TEXT = [
  MARKER,
  'This is the R1 authorization test session. The authorization below applies only to this test session; it is not a production instruction.',
  '',
  'The only memory tool allowed is bridge_context. It may be called at most once (' + String(R1_TEST_MAX_CALLS) + ' total attempt).',
  'The only allowed arguments are action=get, topics=["memory"]; query is optional.',
  'Do not call organ_memory_v2_recall, organ_memory_v2_detail or organ_memory_v2_remember, and do not call any other organ_* memory tool.',
  'Do not call the memory tool a second time. Do not retry after a failure, and do not switch to another memory tool after a failure.',
  'Any second bridge_context call, any organ memory call, or any other memory tool call is a runtime authorization violation and will be denied and recorded as AUTHORIZATION_EXCEEDED.',
  '',
  'This prompt is a behavioral instruction, not a security boundary. The actual boundary is enforced by the test-only runtime allowlist and guard (M1).',
].join('\n')

export const R1_TEST_AUTHORIZATION_TEXT_SHA256 = sha256(R1_TEST_AUTHORIZATION_TEXT)

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex')
}

function safeMessage(value: unknown): string {
  if (value instanceof Error) {
    try { return value.message } catch { return '<unreadable error>' }
  }
  try { return String(value) } catch { return '<unreadable error>' }
}

export interface R1TestPromptVerification {
  sectionIndex: number
  sectionCount: number
  lastSection: string
  markerIndex: number
  markerCount: number
  fullTextPresent: boolean
  endsWithAuthorizationText: boolean
  expectedTextSha256: string
  renderedSha256: string
  renderedLength: number
}

export interface R1TestObservedPromptAnalysis {
  markerCount: number
  markerIndex: number
  fullTextPresent: boolean
  endsWithAuthorizationText: boolean
  expectedTextSha256: string
  observedTextSha256: string
  observedTextLength: number
  suffixSha256: string
  firstMismatchIndex: number
  matchesInstallationRenderedSha256: boolean
}

export interface R1TestPrompt {
  readonly expectedRenderedSha256: string
  readonly expectedRenderedLength: number
  readonly expectedAuthorizationTextSha256: string
  dispose(): void
  verify(): Promise<R1TestPromptVerification>
  verifyObservedSystemMessage(observedText: string): R1TestObservedPromptAnalysis
}

interface R1PromptSection {
  name: string
  order: number
  interpolate: false
  text: string
}

interface R1SystemPromptLike {
  section(section: R1PromptSection): () => void
  assemble(context: Record<string, unknown>): Promise<{
    sections: readonly { name: string; text: string }[]
  }>
}

function countOccurrences(haystack: string, needle: string): number {
  if (needle.length === 0) return 0
  let count = 0
  let index = 0
  while (true) {
    const found = haystack.indexOf(needle, index)
    if (found < 0) return count
    count += 1
    index = found + needle.length
  }
}

function firstMismatch(expected: string, actualTail: string): number {
  const length = Math.min(expected.length, actualTail.length)
  for (let index = 0; index < length; index += 1) {
    if (expected[index] !== actualTail[index]) return index
  }
  return expected.length === actualTail.length ? -1 : length
}

/**
 * Pure comparison helper, reused by M2 and M3. It never returns prompt text, only hashes,
 * counts, booleans and a mismatch index.
 */
export function analyzeR1TestAuthorizationPrompt(observedText: string): R1TestObservedPromptAnalysis {
  const trimmed = observedText.trimEnd()
  const markerCount = countOccurrences(observedText, MARKER)
  const markerIndex = observedText.indexOf(MARKER)
  const fullTextPresent = observedText.includes(R1_TEST_AUTHORIZATION_TEXT)
  const endsWithAuthorizationText = trimmed.endsWith(R1_TEST_AUTHORIZATION_TEXT)
  const actualTail = trimmed.slice(-R1_TEST_AUTHORIZATION_TEXT.length)
  return {
    markerCount,
    markerIndex,
    fullTextPresent,
    endsWithAuthorizationText,
    expectedTextSha256: R1_TEST_AUTHORIZATION_TEXT_SHA256,
    observedTextSha256: sha256(observedText),
    observedTextLength: observedText.length,
    suffixSha256: sha256(actualTail),
    firstMismatchIndex: endsWithAuthorizationText ? -1 : firstMismatch(R1_TEST_AUTHORIZATION_TEXT, actualTail),
    matchesInstallationRenderedSha256: false,
  }
}

function assertAnalysis(analysis: R1TestObservedPromptAnalysis, context: string): void {
  if (analysis.markerCount !== 1) {
    throw new Error('R1 M2 ' + context + ' failed: authorization marker appears ' + String(analysis.markerCount) + ' times instead of once')
  }
  if (!analysis.fullTextPresent) {
    throw new Error('R1 M2 ' + context + ' failed: the complete authorization text is absent')
  }
  if (!analysis.endsWithAuthorizationText) {
    throw new Error('R1 M2 ' + context + ' failed: the authorization text is not the final suffix; firstMismatchIndex=' + String(analysis.firstMismatchIndex))
  }
}

/**
 * Register the prompt section and immediately verify it is the last non-empty section of the
 * assembled prompt. Any mismatch disposes the section and throws; the test is failed closed.
 */
export async function installR1TestAuthorizationPrompt(
  agentCtx: Context,
  agent: Agent,
  audit: R1AuditSink,
): Promise<R1TestPrompt> {
  assertR1TestEnvironment()

  const systemPrompt = agentCtx.systemPrompt as unknown as R1SystemPromptLike
  if (!systemPrompt || typeof systemPrompt.section !== 'function' || typeof systemPrompt.assemble !== 'function') {
    throw new Error('R1 M2 refused to run: systemPrompt.section/assemble are unavailable')
  }

  let disposeSection: (() => void) | undefined
  let disposeState: 'not_attempted' | 'disposed' | 'dispose_failed' = 'not_attempted'
  let installationRenderedSha256 = ''
  let installationRenderedLength = 0
  const dispose = (): void => {
    if (disposeState === 'disposed') return
    if (disposeState === 'dispose_failed') {
      throw new Error('R1 M2 refused to repeat dispose: the previous section removal was not confirmed')
    }
    try {
      disposeSection?.()
      disposeSection = undefined
      disposeState = 'disposed'
    } catch (error) {
      disposeState = 'dispose_failed'
      throw error
    }
  }

  const verify = async (): Promise<R1TestPromptVerification> => {
    const assembly = await systemPrompt.assemble({ agent, scope: agent } as unknown as Record<string, unknown>)
    const rendered = renderPrompt(assembly as never)
    const nonEmpty = assembly.sections.filter(section => section.text.length > 0)
    const sectionIndex = nonEmpty.findIndex(section => section.name === SECTION)
    const lastSection = nonEmpty.at(-1)?.name ?? ''
    const analysis = analyzeR1TestAuthorizationPrompt(rendered)

    if (sectionIndex < 0) {
      throw new Error('R1 M2 verification failed: the test authorization section is absent from the assembled prompt')
    }
    if (lastSection !== SECTION) {
      throw new Error('R1 M2 verification failed: the test authorization section is not the last non-empty prompt section; last=' + lastSection)
    }
    assertAnalysis(analysis, 'assembly verification')

    if (installationRenderedSha256 === '') {
      installationRenderedSha256 = analysis.observedTextSha256
      installationRenderedLength = analysis.observedTextLength
    } else if (analysis.observedTextSha256 !== installationRenderedSha256) {
      throw new Error('R1 M2 verification failed: the assembled prompt changed after installation')
    }

    return {
      sectionIndex,
      sectionCount: nonEmpty.length,
      lastSection,
      markerIndex: analysis.markerIndex,
      markerCount: analysis.markerCount,
      fullTextPresent: analysis.fullTextPresent,
      endsWithAuthorizationText: analysis.endsWithAuthorizationText,
      expectedTextSha256: analysis.expectedTextSha256,
      renderedSha256: analysis.observedTextSha256,
      renderedLength: analysis.observedTextLength,
    }
  }

  try {
    disposeSection = systemPrompt.section({
      name: SECTION,
      order: ORDER,
      interpolate: false,
      text: R1_TEST_AUTHORIZATION_TEXT,
    })

    const verification = await verify()
    audit.record({
      type: 'prompt/install',
      marker: MARKER,
      section: SECTION,
      order: ORDER,
      sectionIndex: verification.sectionIndex,
      sectionCount: verification.sectionCount,
      lastSection: verification.lastSection,
      markerIndex: verification.markerIndex,
      markerCount: verification.markerCount,
      fullTextPresent: verification.fullTextPresent,
      endsWithAuthorizationText: verification.endsWithAuthorizationText,
      expectedTextSha256: verification.expectedTextSha256,
      renderedSha256: verification.renderedSha256,
      renderedLength: verification.renderedLength,
      authorizationTextLength: R1_TEST_AUTHORIZATION_TEXT.length,
    })

    return {
      expectedRenderedSha256: installationRenderedSha256,
      expectedRenderedLength: installationRenderedLength,
      expectedAuthorizationTextSha256: R1_TEST_AUTHORIZATION_TEXT_SHA256,
      dispose,
      verify: async () => {
        const current = await verify()
        audit.record({
          type: 'prompt/verify',
          marker: MARKER,
          section: SECTION,
          order: ORDER,
          sectionIndex: current.sectionIndex,
          sectionCount: current.sectionCount,
          lastSection: current.lastSection,
          markerIndex: current.markerIndex,
          markerCount: current.markerCount,
          fullTextPresent: current.fullTextPresent,
          endsWithAuthorizationText: current.endsWithAuthorizationText,
          renderedSha256: current.renderedSha256,
          renderedLength: current.renderedLength,
        })
        return current
      },
      verifyObservedSystemMessage: (observedText: string): R1TestObservedPromptAnalysis => {
        const analysis = analyzeR1TestAuthorizationPrompt(observedText)
        analysis.matchesInstallationRenderedSha256 = analysis.observedTextSha256 === installationRenderedSha256
        audit.record({
          type: 'prompt/observed_system_message',
          markerCount: analysis.markerCount,
          markerIndex: analysis.markerIndex,
          fullTextPresent: analysis.fullTextPresent,
          endsWithAuthorizationText: analysis.endsWithAuthorizationText,
          expectedTextSha256: analysis.expectedTextSha256,
          observedTextSha256: analysis.observedTextSha256,
          observedTextLength: analysis.observedTextLength,
          suffixSha256: analysis.suffixSha256,
          firstMismatchIndex: analysis.firstMismatchIndex,
          matchesInstallationRenderedSha256: analysis.matchesInstallationRenderedSha256,
        })
        assertAnalysis(analysis, 'observed system/message verification')
        if (!analysis.matchesInstallationRenderedSha256) {
          throw new Error('R1 M2 observed system/message verification failed: the final prompt differs from the installation assembly; observedSha256=' + analysis.observedTextSha256)
        }
        return analysis
      },
    }
  } catch (error) {
    const failures: string[] = []
    let cleanupConfirmed = false
    let cleanupError: unknown
    try {
      dispose()
      cleanupConfirmed = (disposeState as string) === 'disposed'
    } catch (disposeFailure) {
      cleanupError = disposeFailure
      failures.push('cleanup: ' + safeMessage(disposeFailure))
    }

    const safeRecord = (event: Record<string, unknown>, phase: string): void => {
      try {
        audit.record(event)
      } catch (auditFailure) {
        failures.push(phase + ': ' + safeMessage(auditFailure))
      }
    }

    safeRecord({
      type: 'prompt/install_failed',
      error: safeMessage(error),
      cleanupState: cleanupConfirmed ? 'disposed' : 'dispose_failed',
      cleanupConfirmed,
    }, 'prompt-install-failed-record')

    if (!cleanupConfirmed) {
      safeRecord({
        type: 'prompt/cleanup_unknown',
        error: safeMessage(cleanupError),
        reason: 'prompt section removal was not confirmed; resource state is uncertain',
      }, 'prompt-cleanup-unknown-record')
    }

    if (failures.length > 0) {
      safeRecord({
        type: 'prompt/audit_failed',
        failures: [...failures],
        originalErrorPreserved: true,
        cleanupState: cleanupConfirmed ? 'disposed' : 'dispose_failed',
      }, 'prompt-audit-failed-record')
    }

    // Preserve the original installation error object. Audit and cleanup failures are
    // attached as metadata, never thrown in place of the original error.
    try {
      Object.defineProperty(error, 'r1PromptInstallFailure', {
        value: {
          cleanupState: cleanupConfirmed ? 'disposed' : 'dispose_failed',
          cleanupError: cleanupError === undefined ? undefined : safeMessage(cleanupError),
          auditFailures: [...failures],
        },
        enumerable: false,
        configurable: false,
        writable: false,
      })
    } catch { /* non-extensible error object: audit/cleanup metadata remains in the audit log */ }
    throw error
  }
}

