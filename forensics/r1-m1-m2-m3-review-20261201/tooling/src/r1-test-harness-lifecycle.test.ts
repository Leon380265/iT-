/**
 * Offline lifecycle tests for the R1 test-harness driver.
 *
 * Fake M1/M2/M3 components only. No real agent, session, tool, memory, or DSH runtime.
 */

import assert from 'node:assert/strict'
import { runR1TestLifecycle } from './r1-test-harness-lifecycle'
import type {
  R1LifecycleCleanupRegistry,
  R1LifecycleDisposable,
  R1LifecycleSummarySink,
  R1TestLifecycleFactories,
} from './r1-test-harness-lifecycle'

interface FakeOptions {
  m1InstallFail?: boolean
  m2InstallFail?: boolean
  m3StartFail?: boolean
  m1PartialOnFail?: boolean
  m2PartialOnFail?: boolean
  m3PartialOnFail?: boolean
  m1DisposeFail?: boolean
  m2DisposeFail?: boolean
  m3FinishFail?: boolean
  m3DisposeFail?: boolean
}

interface FakeHarness {
  factories: R1TestLifecycleFactories
  order: string[]
  summaryOptions: { cleanupSuccess: boolean; cleanupErrors: string[] } | undefined
}

function makeFakeHarness(order: string[], options: FakeOptions = {}): FakeHarness {
  let summaryOptions: FakeHarness['summaryOptions']
  const factories: R1TestLifecycleFactories = {
    async installM1(register: R1LifecycleCleanupRegistry): Promise<R1LifecycleDisposable> {
      order.push('m1.install')
      if (options.m1InstallFail) {
        if (options.m1PartialOnFail) register('m1.partial.dispose', () => { order.push('m1.partial.dispose') })
        throw new Error('m1 install failed')
      }
      return {
        dispose: async () => {
          order.push('m1.dispose')
          if (options.m1DisposeFail) throw new Error('m1 dispose failed')
        },
      }
    },
    async installM2(register: R1LifecycleCleanupRegistry): Promise<R1LifecycleDisposable> {
      order.push('m2.install')
      if (options.m2InstallFail) {
        if (options.m2PartialOnFail) register('m2.partial.dispose', () => { order.push('m2.partial.dispose') })
        throw new Error('m2 install failed')
      }
      return {
        dispose: async () => {
          order.push('m2.dispose')
          if (options.m2DisposeFail) throw new Error('m2 dispose failed')
        },
      }
    },
    async startM3(register: R1LifecycleCleanupRegistry): Promise<R1LifecycleSummarySink> {
      order.push('m3.start')
      if (options.m3StartFail) {
        if (options.m3PartialOnFail) register('m3.partial.dispose', () => { order.push('m3.partial.dispose') })
        throw new Error('m3 start failed')
      }
      return {
        finish: async (input) => {
          order.push('m3.finish')
          summaryOptions = { cleanupSuccess: input.cleanupSuccess, cleanupErrors: [...input.cleanupErrors] }
          if (options.m3FinishFail) throw new Error('m3 finish failed')
        },
        dispose: async () => {
          order.push('m3.dispose')
          if (options.m3DisposeFail) throw new Error('m3 dispose failed')
        },
      }
    },
  }
  return {
    factories,
    order,
    get summaryOptions() {
      return summaryOptions
    },
  }
}

const observedOrders: Record<string, string[]> = {}

function recordOrder(name: string, order: string[]): void {
  observedOrders[name] = [...order]
  process.stdout.write('CLEANUP ORDER ' + name + ' ' + JSON.stringify(order) + '\n')
}

async function runCase(name: string, fn: () => Promise<void>): Promise<void> {
  await fn()
  process.stdout.write('CASE PASS ' + name + '\n')
}

async function testNormalSuccess(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order)
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('normal_success', order)
  assert.equal(result.installOk, true)
  assert.equal(result.cleanupSuccess, true)
  assert.deepEqual(result.cleanupErrors, [])
  assert.equal(result.summaryWritten, true)
  assert.deepEqual(order, ['m1.install', 'm2.install', 'm3.start', 'm1.dispose', 'm2.dispose', 'm3.finish', 'm3.dispose'])
  assert.equal(harness.summaryOptions?.cleanupSuccess, true)
  assert.equal(result.verificationPassed, true)
}

async function testM1DisposeFailure(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m1DisposeFail: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('m1_dispose_failure', order)
  assert.equal(result.installOk, true)
  assert.equal(result.cleanupSuccess, false)
  assert.equal(result.m1DisposeSuccess, false)
  assert.equal(result.m2DisposeSuccess, true)
  assert.equal(result.summaryWritten, true)
  assert.equal(harness.summaryOptions?.cleanupSuccess, false)
  assert.match(result.cleanupErrors.join('|'), /m1.dispose: m1 dispose failed/)
  assert.equal(result.verificationPassed, false)
  assert.deepEqual(order, ['m1.install', 'm2.install', 'm3.start', 'm1.dispose', 'm2.dispose', 'm3.finish', 'm3.dispose'])
}

async function testM2DisposeFailure(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m2DisposeFail: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('m2_dispose_failure', order)
  assert.equal(result.cleanupSuccess, false)
  assert.equal(result.m1DisposeSuccess, true)
  assert.equal(result.m2DisposeSuccess, false)
  assert.equal(result.summaryWritten, true)
  assert.equal(harness.summaryOptions?.cleanupSuccess, false)
  assert.match(result.cleanupErrors.join('|'), /m2.dispose: m2 dispose failed/)
  assert.equal(result.verificationPassed, false)
}

async function testM1InstallPartialFailure(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m1InstallFail: true, m1PartialOnFail: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('m1_install_partial_failure', order)
  assert.equal(result.installOk, false)
  assert.equal(result.cleanupSuccess, false)
  assert.equal(result.summaryWritten, false)
  assert.equal(result.verificationPassed, false)
  assert.deepEqual(order, ['m1.install', 'm1.partial.dispose'])
  assert.match(result.failedPhases.join('|'), /m1-install: m1 install failed/)
}

async function testM2InstallPartialFailure(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m2InstallFail: true, m2PartialOnFail: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('m2_install_partial_failure', order)
  assert.equal(result.installOk, false)
  assert.equal(result.cleanupSuccess, false)
  assert.deepEqual(order, ['m1.install', 'm2.install', 'm2.partial.dispose', 'm1.dispose'])
  assert.match(result.failedPhases.join('|'), /m2-install: m2 install failed/)
}

async function testM3StartFailure(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m3StartFail: true, m3PartialOnFail: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('m3_start_failure', order)
  assert.equal(result.installOk, false)
  assert.equal(result.cleanupSuccess, false)
  assert.deepEqual(order, ['m1.install', 'm2.install', 'm3.start', 'm3.partial.dispose', 'm2.dispose', 'm1.dispose'])
}

async function testM1DisposeFailsButM2StillRuns(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m1DisposeFail: true, m2DisposeFail: true, m3FinishFail: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('multiple_cleanup_failures', order)
  assert.equal(result.cleanupSuccess, false)
  assert.equal(result.summaryWritten, false)
  assert.equal(result.m3ReleaseSuccess, true)
  assert.deepEqual(order, ['m1.install', 'm2.install', 'm3.start', 'm1.dispose', 'm2.dispose', 'm3.finish', 'm3.dispose'])
  assert.match(result.cleanupErrors.join('|'), /m1.dispose: m1 dispose failed/)
  assert.match(result.cleanupErrors.join('|'), /m2.dispose: m2 dispose failed/)
  assert.match(result.cleanupErrors.join('|'), /m3.finish: m3 finish failed/)
  assert.equal(result.verificationPassed, false)
}

async function testSummaryBeforeM3Release(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order)
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('summary_before_release', order)
  assert.equal(result.summaryWritten, true)
  assert.equal(order.indexOf('m3.finish') < order.indexOf('m3.dispose'), true)
  assert.equal(order.indexOf('m1.dispose') < order.indexOf('m3.finish'), true)
  assert.equal(order.indexOf('m2.dispose') < order.indexOf('m3.finish'), true)
}

async function testM3ReleaseFailure(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m3DisposeFail: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('m3_release_failure', order)
  assert.equal(result.summaryWritten, true)
  assert.equal(result.m3ReleaseSuccess, false)
  assert.equal(result.cleanupSuccess, false)
  assert.equal(result.verificationPassed, false)
  assert.equal(harness.summaryOptions?.cleanupSuccess, true)
}

async function testNeverTrueBeforeCleanup(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order)
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('never_true_before_cleanup', order)
  assert.equal(result.cleanupSuccess, true)
  assert.equal(order.indexOf('m3.finish'), order.lastIndexOf('m2.dispose') + 1)
  assert.equal(order.indexOf('m3.dispose'), order.lastIndexOf('m3.finish') + 1)
}

async function main(): Promise<void> {
  await runCase('normal_success', testNormalSuccess)
  await runCase('m1_dispose_failure', testM1DisposeFailure)
  await runCase('m2_dispose_failure', testM2DisposeFailure)
  await runCase('m1_install_partial_failure', testM1InstallPartialFailure)
  await runCase('m2_install_partial_failure', testM2InstallPartialFailure)
  await runCase('m3_start_failure', testM3StartFailure)
  await runCase('multiple_cleanup_failures', testM1DisposeFailsButM2StillRuns)
  await runCase('summary_before_m3_release', testSummaryBeforeM3Release)
  await runCase('m3_release_failure', testM3ReleaseFailure)
  await runCase('never_true_before_cleanup', testNeverTrueBeforeCleanup)
  process.stdout.write(JSON.stringify({
    ok: true,
    cases: 10,
    orders: observedOrders,
    note: 'fake M1/M2/M3 lifecycle components only; no real agent, session, tool, or DSH runtime',
  }) + '\n')
}

main().catch(error => {
  process.stderr.write((error instanceof Error ? error.stack ?? error.message : String(error)) + '\n')
  process.exitCode = 1
})
