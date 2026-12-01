# R2.3 未解决问题与验证边界

生成：2026-12-02

## 1. 仍未真实验证

| 项 | 状态 | 说明 |
|---|---|---|
| 真实 DSH 0.2.2-rc.5 运行 | 未执行 | 本轮不启动 DSH/小鱼/测试 agent |
| `tools.restrict`/`tools.guard` 真实 disposer 同步/异步 | 未实测 | 只核对安装包类型与源码；Cordis effect 允许 awaitable |
| `agentCtx.on('tools/change')` 真实返回形状 | 未实测 | 公开类型 `() => boolean`；实现走 `ctx.fiber.effect`，本包只做防御性处理 |
| 真实 `tools/change` 触发时序与 listener 残留 | 未实测 | 安装失败发生在 listener 注册后时，R2.3 只能记录 `dispose_unknown`/Active=true，不能保证真实 listener 已移除 |
| 真实 disposer 是否覆盖全部副作用 | 未实测 | fake 只模拟“副作用后抛异常/返回非函数/异步” |
| 真实 promise 永不 settle 的行为 | 未实测 | R2.3 不加超时，保持 `disposing`/Active；调用方可能一直等待 |
| 真实生产未改动 | 未由本轮测试证明 | 本轮只写 `D:\iT` 独立候选包，不部署、不提交生产 |
| R1 真实专项运行 | 未重跑 | 本轮只做候选包与离线测试 |

## 2. 有意保留的限制

1. **无强制超时。** 异步 disposer 可能永久 pending。R2.3 选择保持 `disposing`/Active，避免把未知释放误报为成功。代价是清理可能一直不结束；若要在真实测试中使用超时，需要另行定义“超时后资源仍可能活动”的语义和风险，不应在本轮偷偷加入。
   - 本轮没有加入 `Promise.race`、`AbortSignal` 或计时器。
   - 真实测试若遇到永不 settle 的 disposer，应视为测试基础设施故障，而不是通过。

2. **listener 注册后抛异常无法确认移除。** `agentCtx.on` 抛异常时没有返回 disposer；即使 fake 保留了 listener，R2.3 也只能将 listener 标记为 `dispose_unknown`/Active=true。真实 DSH 是否会因 fiber 卸载自动清理该 listener，未在本轮验证。

3. **同对象 scoped re-register 的公开 API 限制仍在。** R2.2 已文档化：如果 agent scope 以同一 definition 对象重注册 `bridge_context`，公开 API 无法区分 registration layer；R2.3 不改变该结论，也不声称已排除所有 scoped re-register。

4. **`state.active` 不是资源级证据。** 整体授权结束后 `active=false`，但失败/未知资源仍可 `restrictionActive`/`guardActive`/`listenerActive=true`。审查时不能只看整体 active。

5. **`dsh-tools` 的 `() => void` 声明不一定代表运行时同步。** 公开类型是简化契约；底层 Cordis effect 可以是 awaitable。R2.3 的实现选择兼容两种，但不能把“类型声明同步”当作“真实运行同步”的证明。

## 3. 如果龙娘要求进一步收紧

可选方向（本轮未做，避免超出最小修正）：

- 为真实测试定义可配置的 disposer 超时，并在超时后保留资源 Active=true + `dispose_timeout` 新状态；
- 在真实 DSH 运行时记录 `restrict`/`guard`/`on` 返回值的 `typeof` 与 thenable 观测；
- 增加真实 listener 注册后抛异常的恢复实验；
- 对每个真实资源增加外部可观测的“副作用是否仍在”探针。

以上都需要真实 DSH/测试 agent 或额外生产观测，不属于本轮离线最小修正。
