/**
 * R1 test-harness lifecycle candidate (R2.2).
 *
 * Purpose: provide one explicit place that orders M1/M2/M3 installation and teardown.
 * Fake-only verification; never starts an agent, never touches a session, never calls a tool.
 *
 * R2.2 ownership rule:
 * - every partial cleanup is registered under exactly one component (M1/M2/M3);
 * - each owner has an explicit lifecycle state: installing, installed, failed, disposed
 *   or dispose_failed;
 * - registration is accepted only while that owner is `installing`;
 * - when a component installs successfully and returns its full disposer, its pending
 *   partial registrations are transferred and the owner's registration window is closed
 *   synchronously (no await between transfer and close); the old callback is refused afterwards;
 * - only the component that failed during setup has its own pending partials executed;
 * - already-installed components are released through their full disposer only;
 * - after a full disposer succeeds the owner becomes `disposed`; a failure becomes
 *   `dispose_failed`, and registration is still closed;
 * - all cleanup actions are recorded with an id and an execution count; a second execution
 *   of the same id is an error, not a silently tolerated idempotent call.
 */

export type R1LifecycleComponent = 'm1' | 'm2' | 'm3'
export type R1LifecycleCleanup = () => void | Promise<void>
export type R1LifecycleCleanupRegistry = (label: string, cleanup: R1LifecycleCleanup) => void
export type R1LifecycleOwnerState = 'installing' | 'installed' | 'failed' | 'disposed' | 'dispose_failed'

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
  ownerStates: Record<R1LifecycleComponent, R1LifecycleOwnerState>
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
  const ownerStates: Record<R1LifecycleComponent, R1LifecycleOwnerState> = {
    m1: 'installing',
    m2: 'installing',
    m3: 'installing',
  }
  let m1: R1LifecycleDisposable | undefined
  let m2: R1LifecycleDisposable | undefined
  let m3: R1LifecycleSummarySink | undefined

  const registerFor = (owner: R1LifecycleComponent): R1LifecycleCleanupRegistry => {
    return (label, cleanup) => {
      const ownerState = ownerStates[owner]
      if (ownerState !== 'installing') {
        throw new Error(
          'partial cleanup registration refused: ' + owner + ' owner is ' + ownerState + ', not installing: ' + label,
        )
      }
      if (typeof cleanup !== 'function') {
        throw new Error('partial cleanup registration refused: cleanup is not a function: ' + owner + ':' + label)
      }
      const id = owner + ':partial:' + label
      if (partials.some(entry => entry.id === id)) {
        throw new Error('duplicate partial cleanup registration refused: ' + id)
      }
      partials.push({ id, owner, label, cleanup, state: 'pending' })
    }
  }

  /**
   * Close an owner's registration window synchronously: transfer its pending partials and
   * flip the owner state in the same turn, with no await in between.
   */
  const finalizeOwner = (owner: R1LifecycleComponent): void => {
    if (ownerStates[owner] !== 'installing') {
      throw new Error('owner finalization refused: ' + owner + ' is ' + ownerStates[owner] + ', not installing')
    }
    for (const entry of partials) {
      if (entry.owner === owner && entry.state === 'pending') {
        entry.state = 'transferred'
        transferredPartials.push(entry.id)
      }
    }
    ownerStates[owner] = 'installed'
  }

  const closeOwner = (owner: R1LifecycleComponent, state: R1LifecycleOwnerState): void => {
    if (ownerStates[owner] === 'installing') ownerStates[owner] = state
  }

  const setOwnerState = (owner: R1LifecycleComponent, state: R1LifecycleOwnerState): void => {
    ownerStates[owner] = state
  }

  const installWithOwner = <T extends R1LifecycleDisposable>(
    owner: R1LifecycleComponent,
    install: Promise<T>,
  ): Promise<T> => {
    return install.then(handle => {
      if (!handle || typeof handle.dispose !== 'function') {
        throw new Error(owner + ' install returned no complete disposer')
      }
      finalizeOwner(owner)
      return handle
    })
  }

  const startSummaryWithOwner = (
    start: Promise<R1LifecycleSummarySink>,
  ): Promise<R1LifecycleSummarySink> => {
    return start.then(sink => {
      if (!sink || typeof sink.dispose !== 'function' || typeof sink.finish !== 'function') {
        throw new Error('m3 start returned no complete summary sink')
      }
      finalizeOwner('m3')
      return sink
    })
  }

  try {
    m1 = await installWithOwner('m1', factories.installM1(registerFor('m1')))
    m2 = await installWithOwner('m2', factories.installM2(registerFor('m2')))
    m3 = await startSummaryWithOwner(factories.startM3(registerFor('m3')))
  } catch (error) {
    const failedOwner: R1LifecycleComponent = m1 === undefined
      ? 'm1'
      : m2 === undefined
        ? 'm2'
        : 'm3'
    closeOwner(failedOwner, 'failed')
    const phase = failedOwner + '-install'
    failedPhases.push(phase + ': ' + errorMessage(error))

    // Only pending partials owned by the component that failed setup run. Successful
    // components transferred theirs when their registration window closed.
    const pendingPartials = partials.filter(entry => entry.owner === failedOwner && entry.state === 'pending')
    for (const partial of [...pendingPartials].reverse()) {
      await executeCleanup(partial.id, partial.owner, partial.label, 'partial', partial.cleanup, order, errors, executions, counts, executedIds)
    }

    // Full disposers of already-installed components run in reverse install order.
    if (m3 !== undefined) {
      const ok = await executeCleanup('m3:dispose', 'm3', 'm3.dispose', 'full', () => m3!.dispose(), order, errors, executions, counts, executedIds)
      setOwnerState('m3', ok ? 'disposed' : 'dispose_failed')
    }
    if (m2 !== undefined) {
      const ok = await executeCleanup('m2:dispose', 'm2', 'm2.dispose', 'full', () => m2!.dispose(), order, errors, executions, counts, executedIds)
      setOwnerState('m2', ok ? 'disposed' : 'dispose_failed')
    }
    if (m1 !== undefined) {
      const ok = await executeCleanup('m1:dispose', 'm1', 'm1.dispose', 'full', () => m1!.dispose(), order, errors, executions, counts, executedIds)
      setOwnerState('m1', ok ? 'disposed' : 'dispose_failed')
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
      ownerStates: { ...ownerStates },
    }
  }

  // Normal teardown: M1 dispose -> M2 dispose -> M3 summary -> M3 release.
  const m1Ok = await executeCleanup('m1:dispose', 'm1', 'm1.dispose', 'full', () => m1!.dispose(), order, errors, executions, counts, executedIds)
  const m2Ok = await executeCleanup('m2:dispose', 'm2', 'm2.dispose', 'full', () => m2!.dispose(), order, errors, executions, counts, executedIds)
  setOwnerState('m1', m1Ok ? 'disposed' : 'dispose_failed')
  setOwnerState('m2', m2Ok ? 'disposed' : 'dispose_failed')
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
    setOwnerState('m3', m3ReleaseSuccess ? 'disposed' : 'dispose_failed')
    if (!m3ReleaseSuccess) failedPhases.push('m3-dispose')
  } catch (error) {
    errors.push('m3.dispose: ' + errorMessage(error))
    setOwnerState('m3', 'dispose_failed')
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
    ownerStates: { ...ownerStates },
  }
}

