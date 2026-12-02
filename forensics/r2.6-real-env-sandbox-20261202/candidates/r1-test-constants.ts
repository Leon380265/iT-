/**
 * R1 test-session constants. Test-only review material.
 * No production plugin/entry point may import this file.
 *
 * Revision 2026-12-02: adds dedicated test-agent profile/id constraints and a
 * dedicated audit root for M3. These are test-only guards; they do not modify
 * production profiles or production paths.
 *
 * R2.4 adds `R1TestAuditFailure` so M1 can keep audit sink failures separate from
 * resource disposer failures and from `cleanupErrors` / `rollbackErrors`.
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

/**
 * Dedicated unpublished test profile. The agent Session header must carry this
 * exact `meta.agentPreset` value; an environment variable alone is not accepted
 * as proof of test identity.
 */
export const R1_TEST_AGENT_PRESET = 'r1-test-unpublished'

/**
 * Test-only Session id namespace. This is a second, independent identity
 * requirement, not a substitute for the profile check. A real R1 test agent must
 * be created with an id beginning with this prefix; production ids do not use it.
 */
export const R1_TEST_AGENT_ID_PREFIX = 'r1-test-'

/**
 * The only directory M3 may write test audit JSONL files into. A caller-supplied
 * path outside this root (including `..`, absolute escapes, symlink escapes, or
 * any production file) is rejected before the file is opened.
 */
export const R1_TEST_AUDIT_ROOT = 'D:\\iT\\r2.6-real-env-sandbox\\round3-20261202\\evidence\\runtime-audit'

export type R1TestResourceStatus =
  | 'not_attempted'
  | 'installing'
  | 'installed'
  | 'disposing'
  | 'disposed'
  | 'dispose_failed'
  | 'dispose_unknown'

export type R1TestResourceErrorCategory = 'throw' | 'invalid_return' | 'unknown'

export interface R1TestResourceState {
  status: R1TestResourceStatus
  phase: 'install' | 'rollback' | 'dispose'
  errorCategory?: R1TestResourceErrorCategory
  error?: string
}

export type R1TestRollbackState = 'not_started' | 'in_progress' | 'complete' | 'partial_failure' | 'unknown'

export interface R1TestAuthorizationState {
  /**
   * Overall authorization gate. `false` means the authorization is failed/ended;
   * it is not evidence that individual resources were released.
   */
  active: boolean
  allowedTool: string
  maxCalls: number
  /**
   * Resource-level "may still be active" flags. They are true from installation
   * start through `installing`, `installed`, `disposing`, `dispose_failed`, and
   * `dispose_unknown`; only `not_attempted` and confirmed `disposed` clear them.
   * A false value is never used to paper over an unknown release.
   */
  restrictionActive: boolean
  guardActive: boolean
  listenerActive?: boolean
  restrictionState?: R1TestResourceState
  guardState?: R1TestResourceState
  listenerState?: R1TestResourceState
  rollbackState?: R1TestRollbackState
  disposeState?: R1TestRollbackState
  agentIdentityVerified?: boolean
  bridgeSourceVerified?: boolean
  installSeq?: number
  disposeSeq?: number
}

/** Non-sensitive evidence about the test-agent identity. */
export interface R1TestAgentIdentityEvidence {
  verified: boolean
  agentIdSha256: string
  agentIdPrefixMatched: boolean
  agentPreset: string
  presetMatched: boolean
  /** Raw `session.header.isSeeded`; undefined means the field was absent. */
  isSeededRaw: unknown
  /** True only when the raw field is explicitly the boolean false. */
  isSeededExplicitlyFalse: boolean
  /** Audit-friendly classification of the raw field. */
  isSeededStatus: 'explicitly_false' | 'true' | 'missing' | 'invalid_type'
  parentSessionPresent: boolean
  origin: string
  delegationDepth: number
}

/**
 * Non-sensitive evidence about a failed audit write. Audit failures are kept separate
 * from resource disposer failures so a sink problem can never be misread as a release
 * result.
 */
export interface R1TestAuditFailure {
  operation: 'setAuthorization' | 'record'
  phase: string
  message: string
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


