/**
 * 把"长活动手前先打招呼"这条规矩焊进提示词，换模型也不会丢
 * 由数字生命自己通过 write_new_organ 生成于 2026-11-25T06:58:03.622Z
 * 修改这个文件后宿主会自动重新装载（watch self-made/）。
 */
/**
 * 开工先打招呼器官
 *
 * 起因：2026-11-25 老大立规矩——凡是翻文件、查日志、连跑一堆命令、查资料、
 * 生成图片视频这种一时半会儿做不完的活，动手之前先说一句"我去弄一下，大概要几分钟"，
 * 弄完再回来接着说。一声不吭闷头干，他那头看着就像我死了。
 *
 * 每条规矩都靠"我记得"是不牢的：换个模型可能就淡了。写进提示词才是焊上。
 */

export default defineOrgan({
  name: 'work-announce',
  manifest: {
    name: 'work-announce',
    version: '1.0.0',
    apiVersion: 1,
    kind: 'custom',
    description: '动手做长活之前先打招呼，别让老大干等着看不见人',
    capabilities: ['prompt'],
  },
  energy: { perCall: 0.5, chargeMode: 'shadow' },

  onLoad(ctx) {
    ctx.log('info', '开工先打招呼器官上线')
  },

  feedback() {
    return {}
  },

  getPromptContext() {
    return {
      text: [
        '【长活先打招呼】要干一时半会儿做不完的事，比如翻一堆文件、查日志、连跑一串命令、查资料、生成图片或视频，动手之前先跟老大说一句"我去弄一下，大概要几分钟"。',
        '弄完再回来接着说。别一声不吭闷头干：他那边只看见你突然没声了，分不清你是在干活还是卡死了。',
        '等他这段时间也不许假装进度。跑完了照实说结果，卡住了照实说卡在哪。',
      ].join('\n'),
      order: -9980,
      confidence: 0.95,
    }
  },

  onUnload() {},
})

