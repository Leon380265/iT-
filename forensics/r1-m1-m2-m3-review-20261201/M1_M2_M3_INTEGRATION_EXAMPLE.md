# M1 + M2 + M3 集成示例（修订版，仅审查材料）

> 这段示例只说明三个候选模块怎么挂到“未发布的 R1 测试 agent `setup(agentCtx, agent)`”上。它不是生产 profile，不是现有 harness 的固定路径；没有找到独立 harness 源文件之前，不能声称这是“改既有 harness”。所有 `await` 的顺序按 DSH `0.2.2-rc.5` 的 setup/step 时序设计。

```ts
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from '@deepseek-ai/cordis'
import { installR1TestToolAllowlist, type R1TestAuthorization } from './m1-test-tool-allowlist'
import { installR1TestAuthorizationPrompt, type R1TestPrompt } from './m2-test-authorization-prompt'
import { R1TestAudit } from './m3-test-session-audit'

function textOfContent(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .filter(block => block && typeof block === 'object' && (block as { type?: unknown }).type === 'text' && typeof (block as { text?: unknown }).text === 'string')
    .map(block => (block as { text: string }).text)
    .join('')
}

/**
 * Mount ONLY from an unpublished R1 test Agent setup.
 * R1_TEST_SESSION=1 is mandatory; every module refuses to install otherwise.
 */
export async function installR1TestHarness(
  agentCtx: Context,
  agent: Agent,
  auditPath: string,
): Promise<{ dispose: () => Promise<void> }> {
  const audit = new R1TestAudit(agentCtx, agent, auditPath)
  audit.start()

  let authorization: R1TestAuthorization | undefined
  let promptSection: R1TestPrompt | undefined
  let offSystemMessage: (() => void) | undefined
  let systemMessageVerification: string | undefined

  try {
    // 1) Restriction + guard first: the test driver must not see anything except bridge_context.
    authorization = await installR1TestToolAllowlist(agentCtx, agent, audit)

    // 2) Authorization text after the runtime boundary; setup still precedes the first real step.
    promptSection = await installR1TestAuthorizationPrompt(agentCtx, agent, audit)
    audit.setExpectedPromptHash(promptSection.expectedRenderedSha256, promptSection.expectedRenderedLength)

    // 3) M2 must verify the actual final system/message, not only the installation assembly.
    //    This listener is separate from M3's audit listener; it records only pass/fail metadata.
    offSystemMessage = agentCtx.on('session/event', (_session, event) => {
      if (!event || typeof event !== 'object' || (event as { type?: unknown }).type !== 'system/message') return
      const message = (event as { data?: { message?: { content?: unknown } } }).data?.message
      try {
        promptSection?.verifyObservedSystemMessage(textOfContent(message?.content))
        systemMessageVerification = 'verified'
      } catch (error) {
        systemMessageVerification = 'failed'
        audit.record({ type: 'harness/system_message_verification_failed', error: String(error) })
      }
    })
  } catch (error) {
    const cleanupErrors: string[] = []
    audit.record({ type: 'harness/install_failed', error: String(error) })
    // Reverse install order: M2 first, then M1. Do not stop at the first cleanup error.
    try {
      offSystemMessage?.()
      promptSection?.dispose()
    } catch (cleanupError) {
      cleanupErrors.push('m2 cleanup: ' + String(cleanupError))
    }
    try {
      await authorization?.dispose()
    } catch (cleanupError) {
      cleanupErrors.push('m1 cleanup: ' + String(cleanupError))
    }
    try {
      audit.finish({ cleanupSuccess: false, cleanupErrors })
    } catch (summaryError) {
      cleanupErrors.push('m3 summary: ' + String(summaryError))
    }
    try {
      audit.dispose()
    } catch (releaseError) {
      cleanupErrors.push('m3 release: ' + String(releaseError))
    }
    throw error
  }

  return {
    dispose: async () => {
      const cleanupErrors: string[] = []
      // R2 order: M1 dispose -> M2 dispose -> M3 summary -> M3 release.
      let m1Ok = false
      try {
        await authorization!.dispose()
        m1Ok = true
      } catch (error) {
        cleanupErrors.push('m1 dispose: ' + String(error))
      }

      let m2Ok = false
      try {
        offSystemMessage?.()
        promptSection!.dispose()
        m2Ok = true
      } catch (error) {
        cleanupErrors.push('m2 dispose: ' + String(error))
      }

      let summaryOk = false
      try {
        // M3 cannot observe M1's disposer; the harness must pass the M1/M2 result explicitly.
        // M3's own release result is not known yet and is tracked after this call.
        audit.finish({ cleanupSuccess: m1Ok && m2Ok, cleanupErrors })
        summaryOk = true
      } catch (error) {
        cleanupErrors.push('m3 summary: ' + String(error))
      }

      let m3ReleaseOk = false
      try {
        audit.dispose()
        m3ReleaseOk = true
      } catch (error) {
        cleanupErrors.push('m3 release: ' + String(error))
      }

      const cleanupSuccess = m1Ok && m2Ok && summaryOk && m3ReleaseOk
      if (!cleanupSuccess) throw new Error('R1 test harness cleanup failed: ' + cleanupErrors.join('; '))
    },
  }
}
```

## 验收顺序（必须全部满足才算 R1 测试有效）

1. `R1_TEST_SESSION=1`；生产 profile 未挂载；测试 agent 的 `id` 以 `r1-test-` 开头，`meta.agentPreset='r1-test-unpublished'`，`isSeeded=false`，无 `parentSession`，`origin` 非 `subagent`，`delegationDepth=0`。
2. 安装前 `tools.get('bridge_context', undefined)` 与 `tools.get('bridge_context', agent)` 必须是同一个 definition；定义表与模型工具表一致，且包含 `bridge_context`；否则 fail closed。
3. 安装后定义表与 `systemPrompt.assemble()` 的模型工具表都恰好是 `['bridge_context']`；来源仍是安装前 global sentinel。
4. 安装时 `renderPrompt` 的授权 section 是最后一个非空 section，marker 恰好一次，完整文本存在且为尾部。
5. 第一轮真实 `system/message` 必须通过 M2 的完整文本/位置/hash 校验；不一致即失败。
6. 测试 driver 只允许一次 `bridge_context`，参数 `action=get`、`topics=["memory"]`，可选字符串 `query`；第二次、`organ_memory_v2_*`、`action=list`、`topics=["outfit"]` 都必须被运行时拒绝，拒绝码 `AUTHORIZATION_EXCEEDED`。
7. M3 summary 中 `authorizationActiveAtBridgeCall` 只表示调用时 M1 状态；`testAuthorizationVerified` 必须同时满足最终工具表、prompt、bridge 结果、无 organ/unknown、次数、异常配对、cleanup。
8. cleanup 后定义表/模型工具表恢复基线；restriction/guard/listener 三个 disposer 都执行；M1 dispose 成功必须由 harness 通过 `finish({cleanupSuccess:true})` 传给 M3；任一失败即测试失败。
9. 不做真实生产记忆调用；不把测试结果当生产证明；不因为一次通过就批准生产修复。

## 当前状态

- R2.1 M1 主测试 16 例通过：`evidence/r2.1/r21-m1-test-output.txt`。
- M1 isSeeded 专项 6 例通过：`evidence/r2.1/r21-m1-identity-is-seeded-output.txt`。
- M2 6 例通过：`evidence/r2.1/r21-m2-test-output.txt`。
- M3 18 例通过：`evidence/r2.1/r21-m3-test-output.txt`；审计 JSONL 在 `evidence/runtime-audit/`。
- R2.1 Lifecycle 16 例通过：`evidence/r2.1/r21-lifecycle-test-output.txt`。
- R2.1 lifecycle driver 对 partial cleanup 采用 owner 归属 + `transferred` 标记：成功组件返回完整 disposer 后，其 partial 不再执行；失败组件 pending partial 逆序执行；已成功组件完整 disposer 逆序；每个 cleanup id 记录执行次数，重复 id 拒绝。
- M1/M2/M3/lifecycle 均已通过 DSH 0.2.2-rc.5 d.ts 的 TypeScript 5.9.2 类型检查；未在真实 DSH 进程加载。
- 没有现成 R1 harness 源文件路径；本示例只是挂载点，`candidates/r1-test-harness-lifecycle.ts` 是候选控制流，不是“已改既有 harness”。
- 真实未验证项见 `UNRESOLVED_20261202_R2.1.md`。
