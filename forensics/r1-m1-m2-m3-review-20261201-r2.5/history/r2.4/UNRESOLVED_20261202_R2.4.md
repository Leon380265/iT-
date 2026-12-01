# R2.4 未解决问题与未验证项

生成：2026-12-02

## 1. 仍然是 fake-only

- R2.4 全部新增测试使用 fake Context / fake Tools / fake audit sink；没有启动 DSH、没有创建真实 Agent、没有调用真实工具或记忆插件。
- 没有验证真实 `restrict` / `guard` / `agentCtx.on` 返回的 disposer 在真实 DSH 生命周期中的执行时机、重复释放行为或上下文销毁顺序。
- 不能声称“真实 DSH 测试通过”。

## 2. 真实审计 sink 的失败模式未验证

- R2.4 只注入 `setAuthorization` / `record` 抛异常；没有用真实 M3 审计 sink 制造磁盘满、只读目录、路径不存在、文件句柄耗尽、append 权限拒绝。
- M3 `record()` 的实现顺序是：先 push 到内存 `records`，再 `appendFileSync`。如果 append 抛异常，内存里已有该事件、磁盘没有；`setAuthorization()` 会先更新 `this.auth` 再调用 `record`，所以真实 sink 的内部 auth 可能已经领先于持久化文件。
- 这个差异不会被 M1 的 fake 观察到；M1 只按调用抛异常处理。真实场景需要单独验证。
- 没有测试“审计写入永久阻塞/不返回”的情况。`safeSetAuthorization` 只能捕获同步/Promise 拒绝，不能给同步阻塞的 `appendFileSync` 加超时；如果真实磁盘 I/O 卡住，清理仍可能卡住。R2.3 也没有超时，R2.4 未扩大处理范围。

## 3. 持久化快照的极限

R2.4 的做法是：

1. 最终状态写入失败后，把内存 `stateView` 改为 `partial_failure`，再尝试写一次；
2. 清理结果记录失败后同样改状态并再尝试写；
3. 抛出的 `details.state` 是内存中的最终对象。

但如果真实 sink 对每一次 `setAuthorization` 都失败，外部持久化文件里最后一次成功的快照可能仍是 `complete`。R2.4 不能凭空把状态写进一个完全不可写的 sink；它能保证的是：

- 测试仍然失败；
- 内存状态和 `details.state` 为 `partial_failure`；
- `auditErrors` 保留所有失败。

这条限制已写入 `REVISION_20261202_R2.4.md` 和 `README.md`，不能声称“任何情况下磁盘上的最后一行一定是 partial_failure”。

## 4. 新审计事件类型

- `authorization/audit_failure` 是 R2.4 新增事件类型；M3 的 `record()` 接受任意 `Record<string, unknown>`，没有按 type 白名单校验，因此会原样写入 JSONL。
- 还没有审查该事件是否应加入 M3 的公开 schema、字段是否会被下游日志消费者接受。
- 如果后续要求 M3 对事件类型做严格白名单，本事件需要同步登记；本轮不修改 M3。

## 5. 安装阶段行为的小范围扩展

- R2.4 除了清理路径，还给安装阶段的 `setAuthorization` 增加了 `strictSetAuthorization`：失败时记录独立 audit failure 并进入 rollback。
- 这超出了“只在清理路径不阻断 disposer”的字面最小范围，但没有改变成功路径；新增两个用例覆盖安装阶段与初始阶段。
- 如果审查要求严格只改清理路径，可回退安装阶段的 strict/initial 处理；清理路径的修正不依赖它们。

## 6. 未覆盖的旁路

- `onChange` 内部的 `audit.record({type:'authorization/table_violation'})` 仍是 R2.3 的直接调用；如果该记录抛异常，可能从 `tools/change` 监听器向外传播。该路径不属于资源清理，R2.4 未改。
- `installR1TestToolAllowlist` 末尾的 `audit.record({type:'authorization/install'})` 仍是直接调用；失败会进入 rollback，但失败记录本身不会作为独立 `auditErrors` 保留（只保留在 `cause`）。新增用例 `r24_install_audit_failure_still_rolls_back` 覆盖的是 `setAuthorization` 失败，不是 install 记录失败。
- `String(error)` 若遇到恶意 `toString` / Proxy 抛异常，`recordAuditFailure` 自身可能抛错；本轮未做防御，fake 错误对象均为普通 `Error`。

## 7. 不能声称

- 不能声称真实 DSH 的 disposer 行为已经验证。
- 不能声称真实审计磁盘写入失败已复现。
- 不能声称所有 `setAuthorization` 失败都能在外部持久化文件中留下 `partial_failure`。
- 不能声称 R1 真实测试通过。
- 不能声称生产源码/配置/prompt/记忆未被修改是由本轮测试证明；本轮只是没有修改它们。
