/**
 * R1 test-harness lifecycle candidate (R2.1).
 *
 * Purpose: provide one explicit place that orders M1/M2/M3 installation and teardown.
 * Fake-only verification; never starts an agent, never touches a session, never calls a tool.
 *
 * R2.1 ownership rule:
 * - every partial cleanup is registered under exactly one component (M1/M2/M3);
 * - when a component installs successfully and returns its full disposer, its pending
 *   partial registrations are marked `transferred` and are never executed later;
 * - only the component currently failing during setup has its pending partials executed;
 * - already-installed components are released through their full disposer only;
 * - all cleanup actions are recorded with an id and an execution count; a second execution
 *   of the same id is an error, not a silently tolerated idempotent call.
 */

export type R1LifecycleComponent = 'm1' | 'm2' | 'm3'
export type R1LifecycleCleanup = () => void | Promise<void>
export type R1LifecycleCleanupRegistry = (label: string, cleanup: R1LifecycleCleanup) => void

export interface R1LifecycleDisposable {
  dispose(): void | Promise<void>
}

export interface R1LifecycleSummarySink extends R1LifecycleDisposable {
  finish(options: { cleanupSuccess: boolean; cleanupErrors: string[] }): void | Promise<void>
}

export interface R1TestLifecycleFactories {
  installM1(register: R1LifecycleCleanupRegistry): Promise<R1LifecycleDisposable>
  installM2(register: R1LifecycleCleanupRegistry): Promise<R1LifecycleDisposable>
  startM3(register: R1LifecycleCleanupRegistry): Promise<R1LifecycleSummarySink>
}

export interface R1CleanupExecution {
  id: string
  owner: R1LifecycleComponent
  label: string
  kind: 'partial' | 'full' | 'm3-summary'
  result: 'ok' | 'error'
  error?: string
}

export interface R1TestLifecycleResult {
  installOk: boolean
  cleanupSuccess: boolean
  cleanupErrors: string[]
  cleanupOrder: string[]
  summaryWritten: boolean
  m1DisposeSuccess: boolean
  m2DisposeSuccess: boolean
  m3ReleaseSuccess: boolean
  verificationPassed: boolean
  failedPhases: string[]
  cleanupExecutions: R1CleanupExecution[]
  cleanupCounts: Record<string, number>
  transferredPartials: string[]
}

interface RegisteredCleanup {
  id: string
  owner: R1LifecycleComponent
  label: string
  cleanup: R1LifecycleCleanup
  state: 'pending' | 'transferred'
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  try {
    return String(error)
  } catch {
    return '<unprintable cleanup error>'
  }
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return value !== null && typeof value === 'object' && typeof (value as { then?: unknown }).then === 'function'
}

async function executeCleanup(
  id: string,
  owner: R1LifecycleComponent,
  label: string,
  kind: R1CleanupExecution['kind'],
  cleanup: R1LifecycleCleanup,
  order: string[],
  errors: string[],
  executions: R1CleanupExecution[],
  counts: Record<string, number>,
  executedIds: Set<string>,
): Promise<boolean> {
  order.push(label)
  counts[id] = (counts[id] ?? 0) + 1
  if (executedIds.has(id)) {
    const message = 'duplicate cleanup execution refused: ' + id
    errors.push(message)
    executions.push({ id, owner, label, kind, result: 'error', error: message })
    return false
  }
  executedIds.add(id)
  try {
    const result = cleanup()
    if (isThenable(result)) await result
    executions.push({ id, owner, label, kind, result: 'ok' })
    return true
  } catch (error) {
    const message = errorMessage(error)
    errors.push(id + ': ' + message)
    executions.push({ id, owner, label, kind, result: 'error', error: message })
    return false
  }
}

/**
 * Run the fixed lifecycle. All operations are injected so this module only owns
 * ordering, ownership transfer, duplicate prevention, and cleanup accounting.
 */
export async function runR1TestLifecycle(
  factories: R1TestLifecycleFactories,
): Promise<R1TestLifecycleResult> {
  const order: string[] = []
  const errors: string[] = []
  const failedPhases: string[] = []
  const executions: R1CleanupExecution[] = []
  const counts: Record<string, number> = {}
  const executedIds = new Set<string>()
  const partials: RegisteredCleanup[] = []
  const transferredPartials: string[] = []
  let m1: R1LifecycleDisposable | undefined
  let m2: R1LifecycleDisposable | undefined
  let m3: R1LifecycleSummarySink | undefined

  const registerFor = (owner: R1LifecycleComponent): R1LifecycleCleanupRegistry => {
    return (label, cleanup) => {
      const id = owner + ':partial:' + label
      if (partials.some(entry => entry.id === id)) {
        throw new Error('duplicate partial cleanup registration refused: ' + id)
      }
      partials.push({ id, owner, label, cleanup, state: 'pending' })
    }
  }

  const transfer = (owner: R1LifecycleComponent): void => {
    for (const entry of partials) {
      if (entry.owner === owner && entry.state === 'pending') {
        entry.state = 'transferred'
        transferredPartials.push(entry.id)
      }
    }
  }

  try {
    m1 = await factories.installM1(registerFor('m1'))
    transfer('m1')
    m2 = await factories.installM2(registerFor('m2'))
    transfer('m2')
    m3 = await factories.startM3(registerFor('m3'))
    transfer('m3')
  } catch (error) {
    const phase = m1 === undefined
      ? 'm1-install'
      : m2 === undefined
        ? 'm2-install'
        : 'm3-start'
    failedPhases.push(phase + ': ' + errorMessage(error))

    // Only pending partials of components that never returned a full disposer run.
    // Transfer already removed successful components' partials from this list.
    const pendingPartials = partials.filter(entry => entry.state === 'pending')
    for (const partial of [...pendingPartials].reverse()) {
      await executeCleanup(partial.id, partial.owner, partial.label, 'partial', partial.cleanup, order, errors, executions, counts, executedIds)
    }

    // Full disposers of already-installed components run in reverse install order.
    if (m3 !== undefined) {
      await executeCleanup('m3:dispose', 'm3', 'm3.dispose', 'full', () => m3!.dispose(), order, errors, executions, counts, executedIds)
    }
    if (m2 !== undefined) {
      await executeCleanup('m2:dispose', 'm2', 'm2.dispose', 'full', () => m2!.dispose(), order, errors, executions, counts, executedIds)
    }
    if (m1 !== undefined) {
      await executeCleanup('m1:dispose', 'm1', 'm1.dispose', 'full', () => m1!.dispose(), order, errors, executions, counts, executedIds)
    }

    return {
      installOk: false,
      cleanupSuccess: false,
      cleanupErrors: errors,
      cleanupOrder: order,
      summaryWritten: false,
      m1DisposeSuccess: executions.some(entry => entry.id === 'm1:dispose' && entry.result === 'ok' && (counts['m1:dispose'] ?? 0) === 1),
      m2DisposeSuccess: executions.some(entry => entry.id === 'm2:dispose' && entry.result === 'ok' && (counts['m2:dispose'] ?? 0) === 1),
      m3ReleaseSuccess: executions.some(entry => entry.id === 'm3:dispose' && entry.result === 'ok' && (counts['m3:dispose'] ?? 0) === 1),
      verificationPassed: false,
      failedPhases,
      cleanupExecutions: executions,
      cleanupCounts: counts,
      transferredPartials,
    }
  }

  // Normal teardown: M1 dispose -> M2 dispose -> M3 summary -> M3 release.
  const m1Ok = await executeCleanup('m1:dispose', 'm1', 'm1.dispose', 'full', () => m1!.dispose(), order, errors, executions, counts, executedIds)
  const m2Ok = await executeCleanup('m2:dispose', 'm2', 'm2.dispose', 'full', () => m2!.dispose(), order, errors, executions, counts, executedIds)
  if (!m1Ok) failedPhases.push('m1-dispose')
  if (!m2Ok) failedPhases.push('m2-dispose')

  let summaryWritten = false
  const summaryCleanupSuccess = m1Ok && m2Ok
  try {
    order.push('m3.finish')
    await m3!.finish({ cleanupSuccess: summaryCleanupSuccess, cleanupErrors: [...errors] })
    summaryWritten = true
  } catch (error) {
    errors.push('m3.finish: ' + errorMessage(error))
    failedPhases.push('m3-finish')
  }

  let m3ReleaseSuccess = false
  try {
    m3ReleaseSuccess = await executeCleanup('m3:dispose', 'm3', 'm3.dispose', 'full', () => m3!.dispose(), order, errors, executions, counts, executedIds)
    if (!m3ReleaseSuccess) failedPhases.push('m3-dispose')
  } catch (error) {
    errors.push('m3.dispose: ' + errorMessage(error))
    failedPhases.push('m3-dispose')
  }

  const cleanupSuccess = m1Ok && m2Ok && summaryWritten && m3ReleaseSuccess
  return {
    installOk: true,
    cleanupSuccess,
    cleanupErrors: errors,
    cleanupOrder: order,
    summaryWritten,
    m1DisposeSuccess: m1Ok,
    m2DisposeSuccess: m2Ok,
    m3ReleaseSuccess,
    verificationPassed: cleanupSuccess,
    failedPhases,
    cleanupExecutions: executions,
    cleanupCounts: counts,
    transferredPartials,
  }
}
