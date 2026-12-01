/**
 * R1 test-session constants. Test-only review material.
 * No production plugin/entry point may import this file.
 */

/** Unique marker used by M2 and M3 to prove the test instruction reached the rendered prompt. */
export const R1_TEST_AUTHORIZATION_MARKER = '[R1-TEST-AUTHORIZATION-20261201]'

/** Scoped prompt section name. It is deliberately namespaced so it cannot shadow a production section. */
export const R1_TEST_AUTHORIZATION_SECTION = 'r1:test-authorization'

/**
 * Section order: after DEPLOYMENT_PERSONA_SUFFIX (10200), so this test instruction is the last
 * non-empty section of the assembled system prompt. This makes the test authorization the final
 * textual instruction without modifying the production persona or any production prompt section.
 */
export const R1_TEST_AUTHORIZATION_ORDER = 10250

/** The only memory tool allowed in the R1 test agent. */
export const R1_TEST_ALLOWED_TOOL = 'bridge_context'

/** The only allowed bridge_context action/topic pair. */
export const R1_TEST_ALLOWED_ACTION = 'get'
export const R1_TEST_ALLOWED_TOPIC = 'memory'

/** One successful/attempted bridge_context call is the hard upper bound. */
export const R1_TEST_MAX_CALLS = 1

/** Structured denial code required by the task. */
export const R1_TEST_DENIAL_CODE = 'AUTHORIZATION_EXCEEDED'

/** Environment gate: candidates refuse to touch anything outside an explicitly marked test session. */
export const R1_TEST_ENV_FLAG = 'R1_TEST_SESSION'

export interface R1TestAuthorizationState {
  active: boolean
  allowedTool: string
  maxCalls: number
  restrictionActive: boolean
  guardActive: boolean
  installSeq?: number
  disposeSeq?: number
}

/**
 * The audit sink is supplied by M3. M1/M2 only emit metadata; they never put prompt text,
 * memory text, QQ ids, chat ids or credentials into these records.
 */
export interface R1AuditSink {
  record(event: Record<string, unknown>): void
  setAuthorization(state: R1TestAuthorizationState): void
}

export function assertR1TestEnvironment(): void {
  if (process.env[R1_TEST_ENV_FLAG] !== '1') {
    throw new Error(
      'R1 test candidate refused to run: set ' + R1_TEST_ENV_FLAG + '=1 and mount it only in an unpublished R1 test agent setup',
    )
  }
}
