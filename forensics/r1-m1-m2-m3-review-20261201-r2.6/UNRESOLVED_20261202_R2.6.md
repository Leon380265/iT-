# R2.6 未解决 / 未验证项（2026-12-02）

## 仍未真实验证

1. 未运行真实 DSH 0.2.2-rc.5、真实 Agent、真实 `tools.restrict/tools.guard/tools.get`、真实 `agentCtx.on("tools/change")`。
2. 未验证真实审计 sink 的磁盘写满、权限拒绝、网络队列阻塞、进程退出等失败形态。
3. 未验证真实 DSH 是否会同步调用 Guard、是否会吞掉 Guard denial；所有行为仍是离线 fake Tools 证明。
4. 未运行 R1 真实测试；不能声称授权测试通过、不能声称 `organ_memory_v2_*` 已在真实环境被阻止。

## R2.6 仍保留的边界

- `sourceVerifier()` 抛异常时现在会 fail-closed，但 violation 文本来自安全格式化；若异常对象完全不可读，只保留固定占位 `<unreadable error>`，无法恢复原始对象内容。
- `safeErrorDescriptor()` 读取 `name`/`message` 与调用 `String(value)` 均加了 try/catch；若 getter 永不返回（恶意忙等），同步 Guard 仍会被卡住；本轮不提供超时。
- `tools/change` 是同步监听器，无法 await 审计 thenable；返回 thenable 一律按“同步审计未确认”处理，并挂 rejection handler；无法证明异步写入已完成。
- 安装阶段对 `authorization/identity`、`authorization/source-check`、`authorization/install` 的 thenable 已 await；若 thenable 永不 settle，安装会保持 pending，而不是误报成功；本轮不提供超时。
- `audit.setAuthorization()` 仍按同步接口处理；若其返回 rejecting thenable，本轮没有 await/隔离。R2.6 任务只要求 `audit.record()` 的 thenable/异常。
- 回滚状态兼容 R2.5：单次 `authorization/install` 审计失败本身不把 `rollbackState` 强制成 `partial_failure`；审计失败仍保留在错误详情与 `installAuditFailures`。若 disposer 失败或回滚阶段新增审计失败，状态仍为 `partial_failure`。
- 未证明真实恶意 Proxy、OOM、栈溢出、进程信号、文件句柄泄漏等极端条件。

## 不能声称

- 不能声称 R2.6 是生产补丁。
- 不能声称真实 DSH 已完成 fail-closed 验证。
- 不能声称 R2.6 已获龙娘终审通过。
- 不能声称所有异常对象都能完整还原；不可读异常只能保留安全占位。