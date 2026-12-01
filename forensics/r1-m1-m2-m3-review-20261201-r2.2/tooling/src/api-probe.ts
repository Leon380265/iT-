import type { Context } from 'cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-system-prompt'
import type {} from '@deepseek-ai/dsh-tools'
import { renderPrompt } from '@deepseek-ai/dsh-system-prompt'

declare const ctx: Context
declare const agent: Agent

async function probe(): Promise<void> {
  const stopRestrict: () => void = ctx.tools.restrict({ allow: ['bridge_context'] })
  const stopGuard: () => void = ctx.tools.guard(() => undefined)
  const definitions = ctx.tools.definitions(agent)
  const stopSection: () => void = ctx.systemPrompt.section({
    name: 'r1:test-authorization', order: 10250, interpolate: false, text: 'x',
  })
  const assembly = await ctx.systemPrompt.assemble({ agent, scope: agent })
  const schemas = assembly.tools
  const rendered: string = renderPrompt(assembly)
  const firstToolName: string | undefined = schemas[0]?.name
  stopSection(); stopGuard(); stopRestrict()
  void definitions; void rendered; void firstToolName
}
void probe
