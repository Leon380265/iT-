# R2.5 未解决与未验证项（2026-12-02）

## 1. 真实 DSH 未验证

本轮没有启动或重启 DSH，没有创建真实 Agent，没有调用真实 `bridge_context`/`organ_memory_v2_*`，因此以下都不能声称已验证：

- 真实 DSH 是否会把 `ToolGuardDenial` 的 `info.auditFailure` 传给上层测试。
- 真实 DSH 的 `tools/change` 事件是否同步触发、监听器异常是否被宿主吞掉或导致会话失败。
- 真实审计 sink 在磁盘满、权限拒绝、序列化失败时抛出的具体异常类型。
- 真实 DSH 的 TypeScript 编译与运行时类型检查；本轮只跑了候选 `tooling` 的 `tsc -p`。

## 2. 审计 sink 的异步行为

`ToolGuard` 是同步接口。R2.5 对 `audit.record()` 返回 thenable 的处理是：

- 按“同步审计未确认”视为失败；
- 设置粘性 `auditFailureBlocked`；
- 挂 `Promise.resolve(...).catch(...)`，避免未处理 rejection；
- 不等待 Promise 完成，也不重试真实工具。

这会让“真实审计 sink 是异步实现”的场景一律 fail-closed。该行为是保守的，但不是对异步审计的完整支持；如果未来 DSH 的审计接口改为异步，需要重新设计 Guard 的同步契约，而不是依赖本补丁。

## 3. 仍然直接调用 `audit.record()` 的路径

以下路径不在本轮 A/B 范围，未做审计异常隔离：

- `install` 成功收尾的 `authorization/install`：`audit.record()` 失败只保留在 `cause`，没有独立审计失败通道。
- `sourceVerifier()` 抛异常：Guard 没有包裹该调用，异常仍按原行为向外传播；这不属于 `audit.record()` 异常，但同样是 Guard 外抛路径。
- 其他 install/rollback 的 `setAuthorization` 路径沿用 R2.4 的 `safeSetAuthorization` 语义，不在本轮修改。

R2.5 只承诺 Guard 的 6 个拒绝分支、`attempt` 分支，以及 `tools/change` 监听器内的 `audit.record()` 异常隔离。

## 4. 审计失败证据的持久性

审计失败时，`authorization/audit_failure` 本身也可能写不进去。R2.5 只能把失败保留在：

- `GuardState.auditFailures` / `state.auditFailures`
- `R1TestAuthorization.auditFailures()`
- 当前 denial 的 `info.auditErrors` / `info.auditFailureDetails`
- `tools/change` 场景下的 `authorization.violation()`

如果进程在测试读取前退出，或上层没有读取这些字段，失败证据不会自动出现在持久化审计日志中。这是“审计 sink 已经失败”的物理限制，不是通过重试可以解决的。

## 5. 计数口径

R2.4 的 `README_R2.4.md` 和 M1 JSON 写 48 例，但 R2.4 `evidence/r2.4/M1.txt` 实际只有 47 行 `CASE PASS`，R2.4 源码 `runCase` 调用数也是 47。R2.4 包未被修改；R2.5 在 47 个既有用例上新增 12 个，实际 59 个，JSON 已改为 `cases:59`。

如果龙娘认为 R2.4 应保持“48”口径，需要在 R2.5 之外单独修订 R2.4 的证据或补第 60 个用例；本轮没有自行补第 60 个用例，也没有改 R2.4。

## 6. 未覆盖的异常类型

本轮 fake 注入只覆盖：

- `audit.record()` 同步抛 `Error`。
- `audit.record()` 返回 rejected Promise。
- `tools/change` 的表检查同步抛 `Error`。

未覆盖：

- `audit.record()` 返回一个永远 pending 的 Promise（同步接口下同样会被判失败，但没有专门测试）。
- `audit.record()` 返回 thenable 但 `.then` getter 抛异常。
- `String(error)` 本身抛异常（例如恶意 `toString`）。
- 事件监听器被宿主异步调用、并发调用、或在 dispose 过程中调用。

这些不改变本轮结论，但不能声称“所有异常模式都已覆盖”。

## 7. 生产与部署

- 未修改 DSH 生产源码、配置、prompt、记忆、运行数据。
- 未部署，未覆盖 R2.3/R2.4，未运行 TLS 上传脚本。
- 未接入真实 DSH 或生产环境。
- 本包是候选修正，不是已批准补丁；等待龙娘静态终审。
