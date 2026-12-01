/**
 * Offline lifecycle tests for the R1 test-harness driver (R2.2).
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
  m1PartialOnSuccess?: boolean
  m2PartialOnSuccess?: boolean
  m3PartialOnSuccess?: boolean
  m1DuplicatePartial?: boolean
  m2MultiPartialFail?: boolean
  m2PartialFailure?: boolean
  m1DisposeFail?: boolean
  m2DisposeFail?: boolean
  m3FinishFail?: boolean
  m3DisposeFail?: boolean
  probeM1AfterTransfer?: boolean
  probeM2AfterTransfer?: boolean
}

interface FakeHarness {
  factories: R1TestLifecycleFactories
  order: string[]
  summaryOptions: { cleanupSuccess: boolean; cleanupErrors: string[] } | undefined
  registers: Partial<Record<'m1' | 'm2' | 'm3', R1LifecycleCleanupRegistry>>
  lateRegisterResults: string[]
}

function makeFakeHarness(order: string[], options: FakeOptions = {}): FakeHarness {
  let summaryOptions: FakeHarness['summaryOptions']
  const registers: FakeHarness['registers'] = {}
  const lateRegisterResults: string[] = []
  const probe = (owner: 'm1' | 'm2', label: string): void => {
    const holder = registers[owner]
    if (holder === undefined) return
    try {
      holder(label, () => { order.push(label) })
      lateRegisterResults.push(owner + ':accepted:' + label)
    } catch (error) {
      lateRegisterResults.push(owner + ':rejected:' + String(error))
    }
  }
  const factories: R1TestLifecycleFactories = {
    async installM1(register: R1LifecycleCleanupRegistry): Promise<R1LifecycleDisposable> {
      registers.m1 = register
      order.push('m1.install')
      if (options.m1InstallFail) {
        if (options.m1PartialOnFail) register('m1.partial.dispose', () => { order.push('m1.partial.dispose') })
        if (options.m1DuplicatePartial) {
          register('m1.partial.dup', () => { order.push('m1.partial.dup') })
          register('m1.partial.dup', () => { order.push('m1.partial.dup.second') })
        }
        throw new Error('m1 install failed')
      }
      if (options.m1PartialOnSuccess) register('m1.partial.early', () => { order.push('m1.partial.early') })
      return {
        dispose: async () => {
          order.push('m1.dispose')
          if (options.m1DisposeFail) throw new Error('m1 dispose failed')
        },
      }
    },
    async installM2(register: R1LifecycleCleanupRegistry): Promise<R1LifecycleDisposable> {
      registers.m2 = register
      if (options.probeM1AfterTransfer) probe('m1', 'm1.late.after.transfer')
      order.push('m2.install')
      if (options.m2InstallFail) {
        if (options.m2PartialOnFail) register('m2.partial.dispose', () => { order.push('m2.partial.dispose') })
        if (options.m2MultiPartialFail) {
          register('m2.partial.one', () => {
            order.push('m2.partial.one')
            if (options.m2PartialFailure) throw new Error('m2 partial one failed')
          })
          register('m2.partial.two', () => { order.push('m2.partial.two') })
        }
        throw new Error('m2 install failed')
      }
      if (options.m2PartialOnSuccess) register('m2.partial.early', () => { order.push('m2.partial.early') })
      return {
        dispose: async () => {
          order.push('m2.dispose')
          if (options.m2DisposeFail) throw new Error('m2 dispose failed')
        },
      }
    },
    async startM3(register: R1LifecycleCleanupRegistry): Promise<R1LifecycleSummarySink> {
      registers.m3 = register
      if (options.probeM2AfterTransfer) probe('m2', 'm2.late.after.transfer')
      order.push('m3.start')
      if (options.m3StartFail) {
        if (options.m3PartialOnFail) register('m3.partial.dispose', () => { order.push('m3.partial.dispose') })
        throw new Error('m3 start failed')
      }
      if (options.m3PartialOnSuccess) register('m3.partial.early', () => { order.push('m3.partial.early') })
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
    registers,
    lateRegisterResults,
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

async function testM1SuccessM2FailNoDoubleM1Partial(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m1PartialOnSuccess: true, m2InstallFail: true, m2PartialOnFail: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('r21_m1_success_m2_fail', order)
  assert.equal(result.installOk, false)
  assert.equal(result.cleanupSuccess, false)
  assert.equal(result.m1DisposeSuccess, true)
  assert.equal(result.m2DisposeSuccess, false)
  assert.deepEqual(order, ['m1.install', 'm2.install', 'm2.partial.dispose', 'm1.dispose'])
  assert.equal(order.includes('m1.partial.early'), false)
  assert.equal(order.filter(item => item === 'm1.dispose').length, 1)
  assert.equal(order.filter(item => item === 'm2.partial.dispose').length, 1)
  assert.equal(result.cleanupCounts['m1:dispose'], 1)
  assert.equal(result.cleanupCounts['m2:partial:m2.partial.dispose'], 1)
  assert.equal(result.cleanupCounts['m1:partial:m1.partial.early'], undefined)
  assert.deepEqual(result.transferredPartials, ['m1:partial:m1.partial.early'])
}

async function testM1M2SuccessM3FailNoDoubleOldPartials(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, {
    m1PartialOnSuccess: true,
    m2PartialOnSuccess: true,
    m3StartFail: true,
    m3PartialOnFail: true,
  })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('r21_m1_m2_success_m3_fail', order)
  assert.equal(result.installOk, false)
  assert.equal(result.cleanupSuccess, false)
  assert.equal(result.m1DisposeSuccess, true)
  assert.equal(result.m2DisposeSuccess, true)
  assert.deepEqual(order, ['m1.install', 'm2.install', 'm3.start', 'm3.partial.dispose', 'm2.dispose', 'm1.dispose'])
  assert.equal(order.includes('m1.partial.early'), false)
  assert.equal(order.includes('m2.partial.early'), false)
  assert.equal(order.filter(item => item === 'm2.dispose').length, 1)
  assert.equal(order.filter(item => item === 'm1.dispose').length, 1)
  assert.equal(result.cleanupCounts['m2:dispose'], 1)
  assert.equal(result.cleanupCounts['m1:dispose'], 1)
  assert.equal(result.cleanupCounts['m3:partial:m3.partial.dispose'], 1)
  assert.deepEqual(result.transferredPartials, ['m1:partial:m1.partial.early', 'm2:partial:m2.partial.early'])
}

async function testM1MidwayPartialExactlyOnce(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m1InstallFail: true, m1PartialOnFail: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('r21_m1_midway_partial_once', order)
  assert.equal(result.installOk, false)
  assert.deepEqual(order, ['m1.install', 'm1.partial.dispose'])
  assert.equal(result.cleanupCounts['m1:partial:m1.partial.dispose'], 1)
  assert.equal(result.cleanupExecutions.filter(item => item.id === 'm1:partial:m1.partial.dispose').length, 1)
  assert.equal(result.m1DisposeSuccess, false)
}

async function testM2MidwayPartialsAndM1FullOnce(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m2InstallFail: true, m2MultiPartialFail: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('r21_m2_midway_partials', order)
  assert.equal(result.installOk, false)
  assert.deepEqual(order, ['m1.install', 'm2.install', 'm2.partial.two', 'm2.partial.one', 'm1.dispose'])
  assert.equal(result.cleanupCounts['m2:partial:m2.partial.one'], 1)
  assert.equal(result.cleanupCounts['m2:partial:m2.partial.two'], 1)
  assert.equal(result.cleanupCounts['m1:dispose'], 1)
  assert.equal(order.filter(item => item === 'm1.dispose').length, 1)
  assert.equal(result.m1DisposeSuccess, true)
}

async function testOnePartialFailureDoesNotStopOthers(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m2InstallFail: true, m2MultiPartialFail: true, m2PartialFailure: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('r21_one_partial_fails', order)
  assert.equal(result.installOk, false)
  assert.equal(result.cleanupSuccess, false)
  assert.deepEqual(order, ['m1.install', 'm2.install', 'm2.partial.two', 'm2.partial.one', 'm1.dispose'])
  assert.equal(result.cleanupCounts['m2:partial:m2.partial.one'], 1)
  assert.equal(result.cleanupCounts['m2:partial:m2.partial.two'], 1)
  assert.equal(result.cleanupCounts['m1:dispose'], 1)
  assert.match(result.cleanupErrors.join('|'), /m2:partial:m2.partial.one: m2 partial one failed/)
  assert.equal(result.m1DisposeSuccess, true)
}

async function testDuplicatePartialRegistrationRejected(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m1InstallFail: true, m1DuplicatePartial: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('r21_duplicate_partial_registration', order)
  assert.equal(result.installOk, false)
  assert.deepEqual(order, ['m1.install', 'm1.partial.dup'])
  assert.equal(result.cleanupCounts['m1:partial:m1.partial.dup'], 1)
  assert.equal(result.cleanupExecutions.filter(item => item.id === 'm1:partial:m1.partial.dup').length, 1)
  assert.match(result.failedPhases.join('|'), /duplicate partial cleanup registration refused/)
  assert.equal(order.includes('m1.partial.dup.second'), false)
}

async function testLateM1RegisterAfterTransferRejected(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m1PartialOnSuccess: true, probeM1AfterTransfer: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('r22_late_m1_after_transfer', order)
  assert.equal(result.installOk, true)
  assert.equal(harness.lateRegisterResults.length, 1)
  assert.match(harness.lateRegisterResults[0]!, /m1:rejected:.*owner is installed/)
  assert.equal(order.includes('m1.late.after.transfer'), false)
  assert.equal(result.cleanupCounts['m1:partial:m1.late.after.transfer'], undefined)
  assert.equal(result.ownerStates.m1, 'disposed')
}

async function testLateM2RegisterAfterTransferRejected(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m2PartialOnSuccess: true, probeM2AfterTransfer: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('r22_late_m2_after_transfer', order)
  assert.equal(result.installOk, true)
  assert.equal(harness.lateRegisterResults.length, 1)
  assert.match(harness.lateRegisterResults[0]!, /m2:rejected:.*owner is installed/)
  assert.equal(order.includes('m2.late.after.transfer'), false)
  assert.equal(result.cleanupCounts['m2:partial:m2.late.after.transfer'], undefined)
}

async function testLateRegisterAfterM1FailureRejected(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m1InstallFail: true, m1PartialOnFail: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('r22_late_m1_after_failure', order)
  assert.equal(result.ownerStates.m1, 'failed')
  assert.throws(
    () => harness.registers.m1!('m1.late.failed', () => { order.push('m1.late.failed') }),
    /owner is failed/,
  )
  assert.equal(order.includes('m1.late.failed'), false)
  assert.equal(result.cleanupCounts['m1:partial:m1.late.failed'], undefined)
}

async function testLateRegisterAfterM2FailureRejected(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m2InstallFail: true, m2PartialOnFail: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('r22_late_m2_after_failure', order)
  assert.equal(result.ownerStates.m2, 'failed')
  assert.throws(
    () => harness.registers.m2!('m2.late.failed', () => { order.push('m2.late.failed') }),
    /owner is failed/,
  )
  assert.equal(order.includes('m2.late.failed'), false)
}

async function testLateRegisterAfterM3FailureRejected(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m3StartFail: true, m3PartialOnFail: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('r22_late_m3_after_failure', order)
  assert.equal(result.ownerStates.m3, 'failed')
  assert.throws(
    () => harness.registers.m3!('m3.late.failed', () => { order.push('m3.late.failed') }),
    /owner is failed/,
  )
  assert.equal(order.includes('m3.late.failed'), false)
}

async function testLateRegisterAfterDisposedRejected(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order)
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('r22_late_after_disposed', order)
  assert.equal(result.ownerStates.m1, 'disposed')
  assert.equal(result.ownerStates.m2, 'disposed')
  assert.equal(result.ownerStates.m3, 'disposed')
  for (const owner of ['m1', 'm2', 'm3'] as const) {
    assert.throws(
      () => harness.registers[owner]!('late.' + owner, () => { order.push('late.' + owner) }),
      /owner is disposed/,
    )
    assert.equal(order.includes('late.' + owner), false)
  }
}

async function testRejectedRegistrationDoesNotPolluteOtherOwner(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, {
    m1PartialOnSuccess: true,
    m2InstallFail: true,
    m2PartialOnFail: true,
    probeM1AfterTransfer: true,
  })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('r22_rejected_registration_isolation', order)
  assert.match(harness.lateRegisterResults[0]!, /m1:rejected:/)
  assert.deepEqual(order, ['m1.install', 'm2.install', 'm2.partial.dispose', 'm1.dispose'])
  assert.equal(result.cleanupCounts['m1:partial:m1.late.after.transfer'], undefined)
  assert.equal(result.cleanupCounts['m2:partial:m2.partial.dispose'], 1)
  assert.equal(result.ownerStates.m1, 'disposed')
  assert.equal(result.ownerStates.m2, 'failed')
}

async function testInstallingCanRegisterMultiplePartials(): Promise<void> {
  const order: string[] = []
  const harness = makeFakeHarness(order, { m2InstallFail: true, m2MultiPartialFail: true })
  const result = await runR1TestLifecycle(harness.factories)
  recordOrder('r22_multiple_partials_while_installing', order)
  assert.deepEqual(order, ['m1.install', 'm2.install', 'm2.partial.two', 'm2.partial.one', 'm1.dispose'])
  assert.equal(result.cleanupCounts['m2:partial:m2.partial.one'], 1)
  assert.equal(result.cleanupCounts['m2:partial:m2.partial.two'], 1)
  assert.equal(result.ownerStates.m2, 'failed')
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
  await runCase('r21_m1_success_m2_fail_no_double_m1_partial', testM1SuccessM2FailNoDoubleM1Partial)
  await runCase('r21_m1_m2_success_m3_fail_no_double_old_partials', testM1M2SuccessM3FailNoDoubleOldPartials)
  await runCase('r21_m1_midway_partial_exactly_once', testM1MidwayPartialExactlyOnce)
  await runCase('r21_m2_midway_partials_and_m1_full_once', testM2MidwayPartialsAndM1FullOnce)
  await runCase('r21_one_partial_failure_does_not_stop_others', testOnePartialFailureDoesNotStopOthers)
  await runCase('r21_duplicate_partial_registration_rejected', testDuplicatePartialRegistrationRejected)
  await runCase('r22_late_m1_register_after_transfer_rejected', testLateM1RegisterAfterTransferRejected)
  await runCase('r22_late_m2_register_after_transfer_rejected', testLateM2RegisterAfterTransferRejected)
  await runCase('r22_late_register_after_m1_failure_rejected', testLateRegisterAfterM1FailureRejected)
  await runCase('r22_late_register_after_m2_failure_rejected', testLateRegisterAfterM2FailureRejected)
  await runCase('r22_late_register_after_m3_failure_rejected', testLateRegisterAfterM3FailureRejected)
  await runCase('r22_late_register_after_disposed_rejected', testLateRegisterAfterDisposedRejected)
  await runCase('r22_rejected_registration_does_not_pollute_other_owner', testRejectedRegistrationDoesNotPolluteOtherOwner)
  await runCase('r22_multiple_partials_while_installing', testInstallingCanRegisterMultiplePartials)
  process.stdout.write(JSON.stringify({
    ok: true,
    cases: 24,
    orders: observedOrders,
    note: 'fake M1/M2/M3 lifecycle components only; no real agent, session, tool, or DSH runtime',
  }) + '\n')
}

main().catch(error => {
  process.stderr.write((error instanceof Error ? error.stack ?? error.message : String(error)) + '\n')
  process.exitCode = 1
})
