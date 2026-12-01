# 未解决问题与真实 DSH 未验证项（R2，2026-12-02）

> 基线：第一轮最终 commit `739e4766c707862faa554e0410d29d3107832267`。  
> 本文件只列仍然存在、不能由离线测试解决的事项。R2 已修复 M1 `isSeeded` 缺失放行和 M3 `isError=false + data.error` 误判，但不代表真实 DSH 已验证。

## 1. M1 同 definition 对象的 scoped re-register 仍无法由公开 API 区分

**事实**：当 `tools.get(name, undefined)` 与 `tools.get(name, agent)` 返回同一个 definition 对象时，公开 API 无法判断 agent scope 是否重新注册了该对象。DSH 没有公开 registration layer/origin 字段；`view()` 是 private。

**R2 处理**：保留该能力边界。不同 definition 对象、global 缺失、global/agent 对象不同均在安装前拒绝；同一对象允许安装，因为实际执行 body 是同一个 trusted definition 对象。

**不能声称**：

- 不能声称 R2 已证明 `bridge_context` 的注册层来源；
- 不能声称已排除所有 scoped re-register；
- 不能声称 private API 已参与证明；
- 不能声称 same-object 情况下“注册历史”可信。

若龙娘要求连同一对象 re-register 也必须拒绝，只能允许读取 private `view().registrations` 并明确标注非公开依赖，或修改 DSH 暴露 registration origin/layer；两者都超出本轮“只改候选、不发明 API”的边界。

## 2. M1 `isSeeded` 严格判定已修复，但真实 header 形状未验证

R2 只有在 `header.isSeeded === false` 时通过；`missing/invalid_type/true` 均拒绝。该逻辑由 fake Agent 对象 6 例验证。

仍需真实 DSH 验证：

- 真实 `agent.session.header` 是否总是存在；
- `isSeeded` 是否确实以布尔字段出现，而不是 `0/1`、字符串或其他序列化形式；
- `meta.agentPreset`、`parentSession`、`origin`、`delegationDepth` 的真实形状；
- `tools.get()` 是否稳定返回同一 definition 对象。

若真实字段形状与候选不同，M1 会 fail closed，不会放行；但测试可能无法启动。

## 3. M2 最终 `system/message` 精确 hash 仍可能过严

M2 要求实际 `system/message` 全文 SHA256 等于安装时 `renderPrompt(assembly)` 的 SHA256。真实 DSH 可能在尾部加换行、动态 context，或 `message.content` 分块方式不同，导致 hash 不同。

R2 按龙娘裁定未放宽：不一致即 fail closed，保留 `firstMismatchIndex`；没有改成 `trimEnd` 后全文 hash，也没有只看授权文本 suffix。

仍需真实 DSH 确认：

- `system/message` 的真实 content 块结构与尾部换行；
- 是否多次发送 system message；
- `renderPrompt(assembly)` 与真实 loop 的 system message 是否字节级一致。

## 4. M3 `data.error` 有效形状是候选假设，真实形状未验证

R2 只把 `{ name: string; code: string; reason?: string }` 认作有效错误对象。若真实 DSH 的 `event.data.error` 是 `Error` 实例、`ToolExecutionResult.error.info.code` 嵌套结构、字符串或其他形状，当前实现会把它当成 invalid/malformed，结果不会计成功，但可能把真实错误与 malformed 混淆。

仍需真实 DSH 验证：

- `tool/result` 的真实 `message.isError` 与 `event.data.error` 组合；
- 错误码是否只在 `ToolExecutionResult.error.info.code`；
- `message.isError` 是否可能缺失或为非布尔；
- 成功结果是否可能同时带 `data.error` 元数据。

## 5. Lifecycle driver 只由 fake 组件验证，真实接线未验证

R2 新增 `candidates/r1-test-harness-lifecycle.ts`，定义 M1→M2→M3 安装、M1/M2 dispose、M3 summary、M3 release 的顺序，并用 10 个 fake 场景验证。

仍未验证：

- 真实 M1 `dispose()` 的行为和异常；
- 真实 M2 `dispose()` 是否幂等；
- 真实 M3 `finish()` 是否确实在监听器释放前写入最终 summary；
- 真实 M3 `dispose()` 是否会抛错；
- 真实安装中途失败时，各模块是否按约定注册 partial cleanup；
- 真实 driver 是否会把 M1/M2 的 dispose 结果传给 `finish({cleanupSuccess})`。

R2 的 lifecycle driver 是候选控制流，不是已接入现有 harness。没有找到独立 harness 源文件，不能声称“已改既有 harness”。

## 6. M3 summary 的 `cleanupSuccess` 与 M3 自身释放

为满足“最终 summary 必须先于 M3 停止监听/释放”，M3 `finish({cleanupSuccess})` 只能覆盖写 summary前已完成的 M1/M2 清理。M3 自身 `dispose()` 的结果由 lifecycle driver 的 `m3ReleaseSuccess` 单独记录，并参与最终 `verificationPassed`。

这意味着：若 M3 释放失败，summary 里的 `cleanupSuccess` 可能已经是 true，但最终 `cleanupSuccess`/`verificationPassed` 为 false。该语义已写入 driver 注释和测试；真实 driver 是否接受这种“summary 先写、release 后验”的顺序，需要集成时确认。

## 7. 审计路径是 Windows 专用

`R1_TEST_AUDIT_ROOT` 固定为 `D:\iT\r1-m1-m2-m3-review-20261201\evidence\runtime-audit`。M3 路径校验按 Windows 绝对路径/盘符设计；Linux/macOS 会拒绝。真实 DSH 测试在 Windows 本机时符合当前环境；跨平台需另定 root 规则。

## 8. 真实 DSH 未验证清单

- `restrict()` 对 agent-scope 自注册工具的真实行为；
- `tools.get()` 的对象稳定性与 `tools/change` 触发时序；
- `systemPrompt.assemble().tools` 在 native/PTC executor 下的实际形状；
- `system/message` 的真实 content 块结构、尾部换行、是否多次发送；
- `request/header.header.tools` 缺失/空数组/非数组的真实传输形状；
- `tool/result` 的真实 `message.isError` 与 `event.data.error` 组合；
- M2 模型服从度：模型是否真的只调用一次 `bridge_context`；
- hippocampus 跨会话隔离：本轮未改，仍需真实测试；
- 专用 test agent profile 的创建方式：`meta.agentPreset` / `r1-test-` id 前缀需要真实未发布 profile 支持；本轮没有创建/启动该 profile；
- 真实 lifecycle driver 的接线、异常传播、幂等性和清理顺序。

## 9. 不能声称的事

- 不能声称“真实 DSH 测试通过”；只能声称“离线 fake 测试 + tsc 通过”。
- 不能声称“M1 已证明 scoped 注册层不存在”或“已排除所有 scoped re-register”；只能声称“不同 definition 的冒充会被拒绝；同对象公开 API 无法区分，但 body 相同”。
- 不能声称“M3 的 `testAuthorizationVerified` 已能替代真实测试”；它只是离线审计逻辑，cleanup 由 harness 注入。
- 不能声称“生产未改动由本轮测试证明”；生产未改动证据沿用旧版哈希/时间戳，本轮未写生产路径。
- 不能声称“M3 `data.error` 形状已在真实 DSH 验证”；当前只是按公开类型和 DSH `tool/result` 形状做的候选校验。
