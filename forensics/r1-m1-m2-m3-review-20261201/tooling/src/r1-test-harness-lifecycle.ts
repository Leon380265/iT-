/**
 * R1 test-harness lifecycle candidate.
 *
 * Purpose: provide one explicit place that orders M1/M2/M3 installation and teardown.
 * The real DSH test driver does not exist yet; this module is verified only with fake
 * components. It never starts an agent, never touches a session, and never calls a tool.
 *
 * Contract:
 * - install M1, then M2, then M3;
 * - on any setup failure, clean up whatever was already installed in reverse order,
 *   including partial cleanups registered by a factory before it threw;
 * - on normal teardown, dispose M1 first, then M2, then write M3's final summary,
 *   then release M3's listener/runtime (summary before release);
 * - a cleanup exception is recorded and does not stop later cleanup steps;
 * - cleanupSuccess can only become true after every teardown step completed without error;
 * - never catch an error and pass true.
 *
 * The M3 summary's `cleanupSuccess` covers M1/M2 disposal results available before the
 * summary is written. M3's own release result is tracked separately and also gates final
 * verification; it cannot be known before the summary because the summary must precede
 * listener release.
 */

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
}

interface RegisteredCleanup {
  label: string
  cleanup: R1LifecycleCleanup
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

async function runCleanup(
  label: string,
  cleanup: R1LifecycleCleanup,
  order: string[],
  errors: string[],
): Promise<boolean> {
  order.push(label)
  try {
    const result = cleanup()
    if (isThenable(result)) await result
    return true
  } catch (error) {
    errors.push(label + ': ' + errorMessage(error))
    return false
  }
}

/**
 * Run the fixed lifecycle. All operations are injected so the only real implementation
 * in this round is the ordering/cleanup control flow.
 */
export async function runR1TestLifecycle(
  factories: R1TestLifecycleFactories,
): Promise<R1TestLifecycleResult> {
  const order: string[] = []
  const errors: string[] = []
  const failedPhases: string[] = []
  const partials: RegisteredCleanup[] = []
  let m1: R1LifecycleDisposable | undefined
  let m2: R1LifecycleDisposable | undefined
  let m3: R1LifecycleSummarySink | undefined

  const register: R1LifecycleCleanupRegistry = (label, cleanup) => {
    partials.push({ label, cleanup })
  }

  try {
    m1 = await factories.installM1(register)
    m2 = await factories.installM2(register)
    m3 = await factories.startM3(register)
  } catch (error) {
    const phase = m1 === undefined
      ? 'm1-install'
      : m2 === undefined
        ? 'm2-install'
        : 'm3-start'
    failedPhases.push(phase + ': ' + errorMessage(error))
    // Reverse order: partials registered by a throwing factory, then full handles.
    for (const partial of [...partials].reverse()) {
      await runCleanup(partial.label, partial.cleanup, order, errors)
    }
    if (m3 !== undefined) await runCleanup('m3.dispose', () => m3!.dispose(), order, errors)
    if (m2 !== undefined) await runCleanup('m2.dispose', () => m2!.dispose(), order, errors)
    if (m1 !== undefined) await runCleanup('m1.dispose', () => m1!.dispose(), order, errors)
    return {
      installOk: false,
      cleanupSuccess: false,
      cleanupErrors: errors,
      cleanupOrder: order,
      summaryWritten: false,
      m1DisposeSuccess: m1 !== undefined ? order.includes('m1.dispose') && !errors.some(e => e.startsWith('m1.dispose:')) : false,
      m2DisposeSuccess: m2 !== undefined ? order.includes('m2.dispose') && !errors.some(e => e.startsWith('m2.dispose:')) : false,
      m3ReleaseSuccess: m3 !== undefined ? order.includes('m3.dispose') && !errors.some(e => e.startsWith('m3.dispose:')) : false,
      verificationPassed: false,
      failedPhases,
    }
  }

  const m1Ok = await runCleanup('m1.dispose', () => m1!.dispose(), order, errors)
  const m2Ok = await runCleanup('m2.dispose', () => m2!.dispose(), order, errors)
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
    m3ReleaseSuccess = await runCleanup('m3.dispose', () => m3!.dispose(), order, errors)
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
  }
}
