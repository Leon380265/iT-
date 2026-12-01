/**
 * M2 candidate: test-session-only authorization instruction.
 *
 * This section is registered on the unpublished test agent's `agentCtx.systemPrompt`, so it is
 * scoped to that agent/session. It does not touch the deployment profile, the production persona,
 * or any global prompt section.
 *
 * Placement is deliberately after DEPLOYMENT_PERSONA_SUFFIX (10200). That makes the marker the
 * final non-empty section in the rendered prompt, which is the position M3 verifies from the actual
 * `system/message` event. The prompt is only a behavioral instruction; M1 remains the boundary.
 */

import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from 'cordis'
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

export interface R1TestPrompt {
  dispose(): void
  verify(): Promise<R1TestPromptVerification>
}

export interface R1TestPromptVerification {
  sectionIndex: number
  sectionCount: number
  lastSection: string
  markerIndex: number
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
  let disposed = false
  const dispose = (): void => {
    if (disposed) return
    disposed = true
    disposeSection?.()
  }

  const verify = async (): Promise<R1TestPromptVerification> => {
    const assembly = await systemPrompt.assemble({ agent, scope: agent } as unknown as Record<string, unknown>)
    const rendered = renderPrompt(assembly as never)
    const nonEmpty = assembly.sections.filter(section => section.text.length > 0)
    const sectionIndex = nonEmpty.findIndex(section => section.name === SECTION)
    const lastSection = nonEmpty.at(-1)?.name ?? ''
    const markerIndex = rendered.indexOf(MARKER)

    if (sectionIndex < 0) {
      throw new Error('R1 M2 verification failed: the test authorization section is absent from the assembled prompt')
    }
    if (lastSection !== SECTION) {
      throw new Error('R1 M2 verification failed: the test authorization section is not the last non-empty prompt section; last=' + lastSection)
    }
    if (markerIndex < 0) {
      throw new Error('R1 M2 verification failed: the authorization marker is absent from the rendered prompt')
    }
    const markerCount = rendered.split(MARKER).length - 1
    if (markerCount !== 1) {
      throw new Error('R1 M2 verification failed: the authorization marker appears ' + String(markerCount) + ' times instead of once')
    }

    return {
      sectionIndex,
      sectionCount: nonEmpty.length,
      lastSection,
      markerIndex,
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
      promptTextLength: R1_TEST_AUTHORIZATION_TEXT.length,
    })

    return {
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
        })
        return current
      },
    }
  } catch (error) {
    try { dispose() } catch { /* best effort; the original error is the test failure */ }
    audit.record({ type: 'prompt/install_failed', error: String(error) })
    throw error
  }
}
