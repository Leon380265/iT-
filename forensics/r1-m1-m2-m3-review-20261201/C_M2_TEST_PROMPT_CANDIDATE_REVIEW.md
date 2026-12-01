# C：M2 测试专用 prompt 候选审查（V1，已过时）

> **V1 REVIEW — SUPERSEDED 2026-12-02.** 本文件描述的是旧版 M2（只验证安装时 assembly，不验证最终 `system/message` 的完整文本/位置/差异）。请以 `REVISION_20261202.md` 和新版 `candidates/m2-test-authorization-prompt.ts` 为准。旧版源码/证据保留在 commit `ee1753f5de3b0d70bdd0e8a69457780d7901cdf1` 与 `history/v1/`。
>
> 文件：`candidates/m2-test-authorization-prompt.ts`、`candidates/r1-test-constants.ts`。  
> 状态：**候选代码，仅独立审查材料**；未写生产 prompt/profile，未接入真实 harness；TypeScript 5.9.2 对 `@deepseek-ai/*@0.2.2-rc.5` 的 d.ts 做 `--noEmit` 类型检查已通过，未启动真实 test agent。

## C1 目标与边界

R1 终审要求“测试授权必须进入模型上下文，而不是只在报告/测试脚本里”。M2 只负责注入**测试 session 的 system prompt section**：

- 不改生产 deployment profile；
- 不改生产 persona；
- 不改全局 prompt；
- 只在该未发布 test agent 的 `agentCtx.systemPrompt.section()` 注册；
- 文本明确“唯一允许 bridge_context、一次、action=get/topics=[memory]、禁止 organ_*、禁止重试/换工具”；
- 明确“prompt 是行为指令，不是安全边界；真正边界是 M1”。

## C2 section 位置与文本

| 项目 | 值 |
|---|---|
| section 名 | `r1:test-authorization` |
| `order` | `10250` |
| `interpolate` | `false`（避免模板插值误伤 marker/文本） |
| 相对位置 | `DEPLOYMENT_PERSONA_SUFFIX = 10200` 之后；`PLAN_POLICY = 500` 远早于它 |
| marker | `R1_TEST_AUTHORIZATION_MARKER`，文本第一行 |
| 文本长度 | 由 `R1_TEST_AUTHORIZATION_TEXT.length` 记录，不记录全文 |

文本要点：

1. 本授权只对 test session 生效，不是生产指令；
2. 唯一记忆工具 `bridge_context`；
3. 最多一次（`R1_TEST_MAX_CALLS`）；
4. 唯一参数 `action=get`、`topics=["memory"]`，可选 `query`；
5. 禁止 `organ_memory_v2_recall/detail/remember` 与任何 `organ_*` 记忆工具；
6. 禁止第二次、失败重试、失败后换工具；
7. 越界会被 runtime 拒绝并记录 `AUTHORIZATION_EXCEEDED`；
8. prompt 不是安全边界，真正边界是 M1。

## C3 安装后立即验证

`installR1TestAuthorizationPrompt()` 在 `section()` 后马上 `verify()`：

1. `systemPrompt.assemble({ agent, scope: agent })`；
2. `renderPrompt(assembly)` 渲染；
3. 在 `assembly.sections` 的非空 section 中定位 `SECTION`；
4. 必须存在；
5. 必须是最后一个非空 section；
6. 渲染文本中 marker 必须存在；
7. marker 出现次数必须恰好 1；
8. 任一失败：dispose section、写 `prompt/install_failed`、抛错，测试不继续。

安装成功写 `prompt/install`：`marker/section/order/sectionIndex/sectionCount/lastSection/markerIndex/promptTextLength`；不写 prompt 全文。

返回的 `R1TestPrompt` 有 `verify()`，测试 driver 可在真实第一轮后再次验证；`dispose()` 是 section 的精确 disposer。

## C4 为什么不改生产 profile/persona

- `section()` 注册在 `agentCtx` 的 scoped layer；agent scope 销毁即清理；
- setup 抛错/owner dispose 会回滚 scope（DSH `dsh-agent` 文档）；
- 不碰 `DEPLOYMENT_PERSONA_SUFFIX` 的既有文本，只在其后追加；
- 不改 `PLAN_POLICY`、不改全局 `SYSTEM_PROMPT`；
- 不改任何生产 profile 文件。

## C5 已知限制

1. **已做类型检查，未跑真实 assembly**：`renderPrompt` 已确认由 `@deepseek-ai/dsh-system-prompt` 导出；`assemble` 的真实类型为 `AssembleContext`（`scope?/signal?/agent?/modelSelection?`），返回 `PromptAssembly`。候选里的 `as never` 仍需在真实 profile 去掉或按实际类型改；本次只做 `--noEmit`，未执行真实 assembly。
2. **`renderPrompt` 的 assembly 形状**：`renderPrompt(assembly as never)` 依赖运行时的 `assembly.sections`；如果真实 `PromptAssembly` 还要求 `contexts`/`variables`，需要在测试 profile 里补齐。
3. **最后一个 section 的判定**：`assemble` 结果可能包含空文本 section 或内置尾部 section；代码只对 `text.length > 0` 的 sections 排序判断，真实 profile 需确认没有 order 更大的非空 section。
4. **section 重复安装**：DSH 的 `section()` 可能拒绝 duplicate name；测试只能安装一次；重复安装会失败，这是预期。
5. **未接真实 harness**：没有找到独立 R1 harness 源文件；M2 只是候选模块，必须挂到未发布 test agent setup。
6. **未跑真实模型**：没有验证“模型是否真的遵守这段文本”；M1 的 runtime 边界仍是唯一可验证的拒绝点。

## C6 审查结论

M2 的文本、位置、安装时机和验证逻辑符合 R1 终审要求：授权说明进入**测试 session 的 system prompt**，且不污染生产。但它仍是候选：

- 先编译/类型核对；
- 在测试 profile 里打印一次 `assemble` 的 section 索引、marker 索引、最后一个 section 名，确认 `10250` 确实是最后；
- 再接入 M1，跑“第一次允许、第二次拒绝、organ 拒绝”的测试；
- 不能因为 prompt 里有“禁止”就认为边界已成立。

