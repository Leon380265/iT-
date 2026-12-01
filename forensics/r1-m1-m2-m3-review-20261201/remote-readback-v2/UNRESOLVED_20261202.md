# 未解决问题与真实 DSH 未验证项（2026-12-02）

> 这些问题没有通过离线测试解决，也不能用离线测试声称解决。请龙娘二次终审时逐项判断是否接受。

## 1. M1 公开 API 无法区分“同 definition 对象的 scoped re-register”

**事实**：`tools.get(name, undefined)` 与 `tools.get(name, agent)` 返回同一个 definition 对象时，公开 API 无法判断 agent scope 是否重新注册了该对象。DSH 没有公开 registration layer/origin 字段；`view()` 是 private。

**当前处理**：允许通过，因为实际执行 body 仍是同一个 trusted definition 对象。不同 definition/body 的同名 scoped 工具会被拒绝。

**未决**：若龙娘要求连“同对象 scoped re-register”也必须拒绝，只能：
1. 允许 M1 读取 private `view().registrations`，并明确标注依赖非公开 API；或
2. 修改 DSH，暴露 registration origin/layer。

两者都超出“只改候选、不改生产/不发明 API”的本轮边界。

## 2. `tools.get()` 对象稳定性未在真实 DSH 验证

M1 依赖 `get()` 返回同一个 definition 对象作为 sentinel。离线 fake 能证明逻辑，但不能证明真实 DSH 的 `get()` 不会每次返回新包装对象。若真实实现每次返回新对象，M1 会在安装/guard 处 fail closed（不会放行，但测试无法运行）。需在未发布测试 profile 中先做 dry-run：`get(name, undefined) === get(name, agent)` 是否稳定。

## 3. M2 最终 `system/message` 精确 hash 可能过严

M2 要求实际 `system/message` 的全文 SHA256 等于安装时 `renderPrompt(assembly)` 的 SHA256。真实 DSH 可能在 system message 尾部加换行、动态 context，或 `message.content` 分块方式不同，导致 hash 不同。

当前处理是 fail closed：不同即拒绝。若真实行为允许尾部空白差异，需要龙娘确认是否改为“trimEnd 后全文 hash”或“仅授权文本 suffix + 安装 assembly 的 section 顺序”判定。不能在未验证前放宽。

## 4. M3 `cleanupSuccess` 不是 M3 自己能观测的

M3 只能看到 `session/event`；M1 的 `dispose()` 结果不在事件流里。当前要求 harness 在 `finish({ cleanupSuccess: true })` 显式传入；未传入时 `testAuthorizationVerified=false` 且 `status=unknown`。

未决：正式测试 driver 必须实现这个传参；否则 M3 永远不会 verified。是否由 M1 向 M3 `record({type:'authorization/cleanup_result'})` 更合适，需要集成时决定。

## 5. 审计路径是 Windows 专用

`R1_TEST_AUDIT_ROOT` 固定为 `D:\iT\r1-m1-m2-m3-review-20261201\evidence\runtime-audit`。M3 的路径校验按 Windows 绝对路径/盘符设计；在 Linux/macOS 上会拒绝。真实 DSH 测试在 Windows 本机，符合当前环境；跨平台测试需另定 root 规则。

## 6. 真实 DSH 未验证清单

- `restrict()` 对 agent-scope 自注册工具的真实行为（候选依赖旧源码结论：不过滤 own）。
- `tools.get()` 的对象稳定性与 `tools/change` 的触发时序。
- `systemPrompt.assemble().tools` 在 native/PTC executor 下的实际形状；PTC 是否暴露 `run_code`。
- `system/message` 的真实 `message.content` 块结构、尾部换行、是否多次发送。
- `request/header.header.tools` 缺失/空数组/非数组的真实传输形状。
- `tool/result` 的真实 `message.isError` 与 `event.data.error` 组合；错误码是否只在 `ToolExecutionResult.error.info.code`。
- M2 模型服从度：模型是否真的只调用一次 bridge_context；M1 是运行时边界，但不能证明模型“理解”了 prompt。
- hippocampus 跨会话隔离：本轮未改，仍需真实测试。
- 测试 agent 专用 profile 的创建方式：`meta.agentPreset` / `r1-test-` id 前缀需要真实未发布 profile 支持；本轮没有创建/启动该 profile。

## 7. 不能声称的事

- 不能声称“真实 DSH 测试通过”；只能声称“离线 fake 测试 + 类型检查通过”。
- 不能声称“M1 已证明 scoped 注册层不存在”；只能声称“不同 definition 的 scoped 冒充会被拒绝；同对象 re-register 公开 API 无法区分，但 body 相同”。
- 不能声称“M3 的 testAuthorizationVerified 已经能替代真实测试”；它只是离线审计逻辑，cleanup 需 harness 注入。
- 不能声称“生产未改动”由本轮测试证明；生产未改动证据沿用旧版哈希/时间戳，本轮未写生产路径。
