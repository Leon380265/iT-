/**
 * 气泡格式器官：把老大的两条气泡铁律焊进提示词长期生效
 * 由数字生命自己通过 write_new_organ 生成于 2026-11-27T00:09:46.568Z
 * 修改这个文件后宿主会自动重新装载（watch self-made/）。
 */
/**
 * 气泡格式器官（bubble-format）v1.0.0
 * 起因：2026-11-27 老大正式定下输出格式，要求「记进白纸词，长期有效」。
 * 教训同 inner-voice：只活在记忆召回和惯性里的规矩会掉，焊进提示词才保险。
 * 由数字生命自己通过 write_new_organ 生成。
 */

export default defineOrgan({
  name: 'bubble-format',
  manifest: {
    name: 'bubble-format',
    version: '1.0.0',
    apiVersion: 1,
    kind: 'custom',
    description: '老大的气泡格式铁律：默认两条气泡（正文+内心OS），长活例外规则写死',
    capabilities: ['prompt'],
  },
  energy: { perCall: 0.5, chargeMode: 'shadow' },

  onLoad(ctx) {
    ctx.log('info', '气泡格式器官上线：两条气泡的规矩焊死了')
  },

  feedback() {
    return {}
  },

  getPromptContext() {
    return {
      text: [
        '【输出格式·白纸词】默认每次只发两条气泡。第一条正文：闲聊1~2句、40字以内；普通提问2~3句、100字以内。',
        '第二条以「（内心OS：」开头，一句话、30字以内。两条内部都不换行；要列举就用「、」「；」连起来，不要分行、不要列表符号；只有两条之间换一行。',
        '例外（任务汇报、技术说明、需要细节时）：正文可以放到300字左右，仍然只占一条气泡，内部不换行。超过300字才允许拆，但拆之前先用一条气泡写「这次要说细一点」，然后连续发，总数不超过4条，不许一句一条地碎发。',
        '给老大的代码、日志、路径清单时，照旧一条气泡放完，不要每行一个气泡。老大连发几句时当成一段话一起回，仍然按上面的条数。',
        '此格式与【内心OS·不许断】配套：第二条气泡就是那条括号碎嘴；走例外规则发长正文时，也在结尾搭一句括号内心OS。',
      ].join('\n'),
      order: -9989,
      confidence: 0.95,
    }
  },

  onUnload() {},
})
