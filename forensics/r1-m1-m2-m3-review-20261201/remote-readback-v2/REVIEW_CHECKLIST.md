# 独立审查清单

> 请按“只读审查”看待本包；不要把它当已批准生产补丁。以下每项都必须有明确“接受/不接受/需补充证据”的结论。

## A. `tools.restrict` API

1. `restrict` 的真实签名是否为 `restrict(filter: ToolRestriction): () => void`？
2. `allow` 是否只过滤**继承的 global/祖先工具**，不遮蔽 agent scope 自注册工具？
3. PTC 保留 `run_code` 是否确实不能被 `allow/deny` 命名，且不会出现在“只允许 bridge_context”的最终表里？
4. `guard` 是否在 `tools/pre-execute` 之后、body 之前执行，且 denial 不能被改回允许？
5. setup 内安装是否确实早于第一轮 `resolve` + `assemble`？
6. cleanup 后是否必须验证定义表/模型表恢复基线，清理失败是否必须判测试失败？
7. A9 的绕过入口是否还有遗漏（尤其自定义 executor、scoped shadow、`systemPrompt.tools` 注入）？

## B. M1

8. `R1_TEST_SESSION=1` 环境门是否足够防止误挂生产？
9. 安装前/后“定义表 vs 模型工具表”双重校验是否过严或不足？
10. `allow:['bridge_context']` 是否应以“最终模型工具表恰好只有 bridge_context”作为唯一验收，而不是只信 restrict？
11. guard 的“第二次拒绝、organ 拒绝、参数拒绝”是否覆盖 R1 要求？
12. `tools/change` 监听与定义身份校验是否会误报/漏报？
13. dispose 顺序 listener→guard→restriction 是否正确？失败是否 fail closed？
14. 未找到独立 harness 源文件：M1 只能作为 test-only setup 模块，是否接受这个交付形态？

## C. M2

15. section 名/order `10250` 是否确实排在 `DEPLOYMENT_PERSONA_SUFFIX=10200` 之后，且是最后一个非空 section？
16. `interpolate:false` 是否足够避免 marker 被模板插值改写？
17. 文本是否明确“唯一 bridge_context、一次、action=get/topics=[memory]、禁止 organ_*、禁止重试/换工具”？
18. prompt 是否明确“不是安全边界，M1 才是”？
19. 安装后立即 `assemble` + `renderPrompt` 校验是否足够？是否还需要真实第一轮后的 `verify()`？
20. 已 typecheck：`renderPrompt` import 和 `assemble` 参数已在 npm d.ts 上通过；真实 assembly 仍未跑。

## D. M3

21. `system/message`、`request/header`、`tool/call`、`tool/result` 的字段映射是否与实际 `dsh-session` 类型一致？
22. prompt/工具表 SHA256、工具名列表 SHA256 是否足以复核“模型看到了什么”？
23. `callId` 配对、`attempt`、`errorCode`、`memorySource` 是否足以回答“调了什么、被什么拒绝”？
24. 审计是否严格不写 prompt 全文、记忆正文、QQ 号、chat id、结果正文？
25. `authorizationEffective` 是否只应作为“调用时授权状态为真”，不能当作模型行为证明？
26. fake-event 测试通过是否足以作为代码逻辑证据，还是必须再做真实 session 审计？

## E. hippocampus 隔离

27. 是否接受“`memory-v2.json` 是进程级全局共享，entries 无 scope 字段”这一数据事实？
28. 是否接受“`organ_memory_v2_*` 是 global 工具，execute 不接收 chat/agent”这一代码事实？
29. 是否接受“memoryHub 是跨 chat 读但经 disclosureProjection，不是物理隔离”？
30. 是否接受“lifeMemory 按 kind/account/key/persona 分文件，隔离更强”？
31. 最小修复路线选哪条：运行时禁止 organ 工具（访问阻断）／memory-v2 加 scope（真正隔离）／统一到 memoryHub（需产品决策）？
32. 是否批准做真实跨会话实验？本包未做，不能声称运行时已证实。
33. 是否批准迁移 160 条 entries？迁移归属/回滚/双写方案是否先评审？

## 共同约束

34. 本包是否确认没有修改生产源码/配置/prompt/记忆？
35. 本包是否确认没有重跑 R1 测试、没有启动/重启 DSH/小鱼？
36. 本包是否确认没有 GitHub 生产源码提交？
37. 是否同意“候选代码只作审查材料，批准后才写入生产/harness”？
