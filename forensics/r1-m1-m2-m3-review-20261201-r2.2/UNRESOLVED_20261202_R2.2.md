# R2.2 未解决问题与不可声称事项

生成时间：2026-12-02（UTC+9）
基线：R2.1 `78f93fc775c776f7ab7a4d4cd0160d5f869d459d`

## 仍未验证

1. **真实 DSH disposer 语义**：R2.2 用 fake `restrict`/`guard`/`on` 的 disposer 验证状态机。真实 DSH 0.2.2-rc.5 的 disposer 是否同步返回、是否可能返回 Promise、是否完整释放资源，未在真实运行环境验证。
2. **真实 `agentCtx.on('tools/change')`**：fake 的订阅/退订行为不代表真实 cordis/DSH 事件系统；真实监听器是否可重复注册、disposer 是否幂等，未验证。
3. **真实资源覆盖**：fake disposer 只改 fake 布尔；真实 `tools.restrict` 是否只恢复工具表、`tools.guard` 是否完整撤销 guard，未用真实 API 证明。
4. **真实 DSH/agent/记忆**：本轮没有启动 DSH、没有启动小鱼或任何测试 agent、没有调用真实 `bridge_context`/`organ_memory_v2_*`；真实授权、真实 session、真实审计文件未产生。
5. **生产环境**：生产源码、配置、prompt、记忆、profile、运行环境均未修改；本轮测试不能证明生产环境未变化，只能证明工作包内未改。
6. **R1 整体**：R2.2 不重跑 R1，不构成 R1 专项测试通过；M2/M3 仍是 R2.1 冻结行为，只做了兼容性编译/回归。

## 仍存在的设计边界

1. **Lifecycle owner 状态**：未启动的 owner（例如 M1 失败后 M2/M3）在结果中仍是 `installing`，表示“未完成安装”，不是 `failed`；审查时需结合 `failedPhases` 和 `cleanupOrder` 判断。
2. **M1 `active=false`**：表示安装整体失败、没有返回 authorization，不代表资源已解除；资源解除看 `guardState`/`restrictionState`/`listenerState` 与 boolean。
3. **disposer 返回值判定**：R2.2 把 `false`、`{ok:false}`、`{success:false}`、`{disposed:false}` 视为显式失败；其他非 `undefined` 返回值目前视为成功。真实 disposer 若返回其他失败结构，需要后续补充契约。
4. **异步 disposer**：当前 M1 `disposeResource` 是同步调用；若真实 disposer 返回 Promise，当前实现不会 await，可能把“未完成”当成功。R2.2 未改这一点，保留为真实环境验证项。
5. **M1 scoped re-register 同对象**：R2.1 已文档化的公开 API 限制仍在；R2.2 未扩大证明范围。
6. **M3 OR 错误语义**：仍按 R2.1 冻结，未在 R2.2 重新设计。

## 不可声称

- 不可声称“真实 DSH 测试通过”；
- 不可声称“所有 disposer 在真实环境都能正确解除”；
- 不可声称“Lifecycle 已消除所有异步竞态”；只证明同步转交/关窗路径；
- 不可声称“生产环境未改动由本轮测试证明”；
- 不可声称“M1 已证明注册层来源/已排除所有 scoped re-register”；
- 不可声称“R2.2 已替代 R1 专项测试”。
