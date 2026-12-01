# R2.1 未解决问题与不可声称事项（2026-12-02）

> 本文件只记录 R2.1 仍未解决的问题。R2.1 不宣称两处修正已经解决所有历史审查问题。

## 1. 仍未真实验证

| 项目 | 状态 | 说明 |
|---|---|---|
| 真实 DSH runtime | 未验证 | 本轮只有 fake context/tools/Agent 测试；没有启动 DSH、没有创建真实测试 agent、没有执行真实 `bridge_context`/`organ_memory_v2_*`。 |
| `agentCtx.on('tools/change')` 真实订阅语义 | 未验证 | 单测证明“缺失/非函数/抛异常/返回非函数”会拒绝，但不能证明真实 DSH 的 `on` 一定返回可调用 disposer，也不能证明真实 listener 在工具表变化时一定同步触发。 |
| 真实工具表变化检测 | 未验证 | fake `FakeTools.addAgentTool` 故意让新增工具在 restricted 视图中可见，以触发 listener；真实 `restrict` 如何过滤新增工具仍未知。若真实 restrict 把新增工具过滤掉，listener 的 `toolNames` 可能仍只看到 `bridge_context`，需要真实 runtime 复核。 |
| 真实 cleanup 后监听器解除 | 未验证 | fake 证明 disposer 调用次数和 listener 数量；真实 `off` 是否立即移除、是否可能异步完成，未验证。 |
| 完整 disposer 资源覆盖 | 未验证 | lifecycle transfer 只保证“成功组件 partial 不执行、完整 disposer 只执行一次”，不能证明完整 disposer 覆盖其 partial 曾申请的全部资源。 |

## 2. 已知边界

### 2.1 M1 同对象 scoped re-register

R2 遗留限制未改：公开 API 下，如果 agent-scope 重新注册的是与 global 完全相同的 definition 对象，`verifyBridgeRegistrationSource()` 不能区分注册层，因此允许；文档明确不宣称“已证明注册层来源”，也不宣称“已排除所有 scoped re-register”。R2.1 未使用 private API 绕过。

### 2.2 M2 精确 hash 可能过严

M2 继续要求安装时记录 rendered prompt 的 SHA256/长度，最终 `system/message` 完整全文一致；任何格式、换行、尾部空白变化都会 fail closed。这是有意保守，不作为“兼容所有 provider 格式”的证明。

### 2.3 Lifecycle 正常 teardown 顺序

R2.1 只修 setup 失败路径的 partial 与完整 disposer 重复。正常 teardown 仍为 M1 dispose → M2 dispose → M3 finish → M3 dispose；没有改成 M1/M2/M3 全部逆序。原因是 M3 必须先写 final summary 再释放，且 R2 的既有测试/文档采用该顺序。若龙娘要求正常 teardown 也改为完整逆序，需要另行裁定并重写测试。

## 3. 测试与证据边界

- M1 16 例、Lifecycle 16 例为 fake-only；M1 isSeeded 6 例、M2 6 例、M3 18 例沿用 R2 语义并复跑。
- `tsc` 3 套配置 exit 0 只证明类型检查，不证明 runtime 行为。
- 没有执行 R1，没有部署，没有运行 TLS 上传脚本，没有修改生产源码/配置/prompt/记忆。
- 没有真实 DSH 日志、真实 agent id、真实会话、真实工具调用或真实记忆读取。
- 本轮新增的 `history/v3/` 只保存 R2 基线 4 个变更文件，不是完整 R2 包；完整 R2 包仍以 commit `f04c82cd...` 为准。

## 4. 结论

R2.1 的两处修正可以在离线 fake 层面复核：

1. M1 `agentCtx.on` 缺失/非函数/订阅失败/无效 disposer 均 fail closed；
2. Lifecycle 成功组件的 partial 转交后不执行，失败组件 partial 最多一次，已成功组件完整 disposer 最多一次，并记录次数/结果。

但上述真实 runtime 语义、真实工具表过滤行为、真实完整 disposer 资源覆盖仍未验证；不能把 R2.1 离线通过当作真实 DSH 测试通过或生产可用证明。
