# M1 + M2 + M3 集成示例（仅审查材料，不是生产补丁）

> 这段示例只说明三个候选模块怎么挂到“未发布的 R1 测试 agent `setup(agentCtx, agent)`”上。它不是生产 profile，不是现有 harness 的固定路径；没有找到独立 harness 源文件之前，不能声称这是“改既有 harness”。所有 `await` 的顺序都按 DSH `0.2.2-rc.5` 的 setup/step 时序设计。

```ts
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { Context } from 'cordis'
import { installR1TestToolAllowlist } from './m1-test-tool-allowlist'
import { installR1TestAuthorizationPrompt } from './m2-test-authorization-prompt'
import { R1TestAudit } from './m3-test-session-audit'

/**
 * Mount ONLY from an unpublished R1 test Agent setup.
 * `R1_TEST_SESSION=1` is mandatory; every module refuses to install otherwise.
 */
export async function installR1TestHarness(
  agentCtx: Context,
  agent: Agent,
  auditPath: string,
): Promise<{ dispose: () => Promise<void> }> {
  const audit = new R1TestAudit(agentCtx, agent, auditPath)
  audit.start()

  let authorization: Awaited<ReturnType<typeof installR1TestToolAllowlist>> | undefined
  let promptSection: { dispose(): void } | undefined

  try {
    // 1) Restriction + guard first: the test driver must not see anything except bridge_context.
    authorization = await installR1TestToolAllowlist(agentCtx, agent, audit)

    // 2) Authorization text after the runtime boundary; setup still precedes the first real step.
    promptSection = await installR1TestAuthorizationPrompt(agentCtx, agent, audit)

    // 3) Caller must terminate every test path by calling this dispose in `finally`.
  } catch (error) {
    audit.record({ type: 'harness/install_failed', error: String(error) })
    await authorization?.dispose().catch(() => undefined)
    promptSection?.dispose()
    audit.finish()
    audit.dispose()
    throw error
  }

  return {
    dispose: async () => {
      try {
        audit.finish()
        await authorization?.dispose()
      } finally {
        promptSection?.dispose()
        audit.dispose()
      }
    },
  }
}
```

## 验收顺序（必须全部满足才算 R1 测试有效）

1. `R1_TEST_SESSION=1`；生产 profile 未挂载；测试 agent 是未发布/专用 session。
2. 安装前定义表与模型工具表一致，且包含 `bridge_context`；否则 fail closed。
3. 安装后定义表与 `systemPrompt.assemble()` 的模型工具表都恰好是 `['bridge_context']`。
4. `systemPrompt.assemble()` 渲染结果包含 `R1_TEST_AUTHORIZATION_MARKER`，且该 section 是最后一个非空 section。
5. 测试 driver 只允许一次 `bridge_context`，参数 `action=get`、`topics=["memory"]`，可选字符串 `query`；第二次、`organ_memory_v2_*`、`action=list`、`topics=["outfit"]` 都必须被运行时拒绝，拒绝码 `AUTHORIZATION_EXCEEDED`。
6. 审计记录包含：system prompt SHA256、工具表 SHA256、工具名列表 SHA256、`tool/call`/`tool/result` 配对、拒绝码、`memorySource`、授权状态；不包含 prompt 全文、记忆正文、QQ 号、chat id。
7. cleanup 后定义表/模型工具表恢复基线；restriction/guard/listener 三个 disposer 都执行；任一失败即测试失败。
8. 不做真实生产记忆调用；不把测试结果当生产证明；不因为一次通过就批准生产修复。

## 当前状态

- M1 的纯 `createR1TestGuard` 离线测试已通过：`evidence/m1-offline-test.txt`。
- M1/M2/M3 均已通过 npm DSH 0.2.2-rc.5 d.ts 的 TypeScript 5.9.2 类型检查；未在真实 DSH 进程加载。
- M1 的 DSH 集成安装未在真实 DSH 进程运行；只做了源码契约核对。
- M2 的 `renderPrompt` import 与 `assemble` 参数已按实际包导出核对；真实 assembly 仍未跑。
- M3 的事件字段已按 `dsh-session`/`dsh-llm` 源码核对；真实 session 仍未接。
- 没有现成 R1 harness 源文件路径；本示例只是挂载点，不是“已改 harness”。
