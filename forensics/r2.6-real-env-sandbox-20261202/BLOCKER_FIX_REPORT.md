# BLOCKER_FIX_REPORT

本轮处理三个阻塞项：A 跨 Agent `tools/change` 污染、B M1/M2/M3 失败处理、C 独立测试环境。结论按“已完成 / 部分完成 / BLOCKED”分开写，不把计划当成结果。

## A. 跨 Agent `tools/change` 污染

### A1. 重新核实源码结论

DSH `0.2.2-rc.5` 的 `ToolsService` 用 `ScopedLayers` 管理工具层，构造时传入的变更回调是：

```ts
private readonly layers = new ScopedLayers(scope => new ToolLayer(scope), () => { this.ctx.emit('tools/change') })
```

路径：`...\@deepseek-ai\dsh-tools\src\index.ts:106`。

`ScopedLayers.effect()` 在任何层变更和撤销时调用 `this.onChange()`，路径 `...\@deepseek-ai\dsh-scope\src\store.ts:226-263`。`onChange` 的签名是 `() => void`，没有 scope 参数；`createLayer` 才有 scope。因此事件发布点拿不到“是哪一个 Agent 的层变了”。

Cordis 侧：

- `emit(...args)` 调用 `_resolve('emit', args)`，然后同步执行全部匹配 listener，路径 `...\cordis\src\events.ts:203-206`。
- `_resolve()` 只有第一个参数是对象/函数时才把它当 `thisArg`，再用 `thisArg?.[Context.filter]` 过滤；`tools/change` 调用没有传 `thisArg`，所以没有 `Context.filter`，所有 listener 都会收到，路径 `...\cordis\src\events.ts:162-170`。
- `ctx.on()` 把 listener 注册到该 fiber 的 `_hooks[name]`，没有 Agent/session 作用域参数，路径 `...\cordis\src\events.ts:294-306`。

结论：

1. `tools/change` 是**全局广播**，事件 payload 为空，没有 Agent/session 身份。
2. DSH 公共 API 没有提供“事件属于哪个 Agent”的字段。
3. 不能假设全局事件天然属于当前测试 Agent。
4. 不能从公共 API 可靠区分“自己的工具表变了”“其他 Agent 的工具表变了”“来源不明的全局变化”。

### A2. 候选修订

修订文件：`candidates/m1-test-tool-allowlist.ts`。

修改前：`onChange` 收到全局事件后，直接比较“当前 agent 表与 allowlist”，一有差异就设置 `state.violation`。其他 Agent 的变更可能被当成当前 Agent 的违规，造成授权状态污染。

修改后：

1. `onChange` 只重读**当前 Agent** 的工具表。
2. 当前 Agent 表未变化时，只记录：

```ts
type: 'authorization/table_change_observed'
source: 'unattributed-global-event'
ownTableChanged: false
```

不设置 violation，不改变授权状态。

3. 当前 Agent 表变化时，仍设置 violation 并拒绝。
4. 新增 `GuardState.verifyToolTable?: (() => readonly string[])`，安装时设为 `() => toolNames(agentCtx, agent)`。
5. guard 在 agent 身份检查之后、`sourceVerifier` 之前执行每次调用前的表复读：
   - 表变化：记录 `authorization/table_recheck` + `authorization/table_violation`，phase `guard-table-recheck`，拒绝；
   - 复读抛错：记录 `guard-table-recheck-throw`，设置 violation，拒绝；
   - 表未变：记录 `authorization/table_recheck`，phase `guard-table-recheck-ok`，继续原 sourceVerifier/body。

关键行号：

| 位置 | 行号 | 作用 |
|---|---:|---|
| `GuardState.verifyToolTable` 类型 | 407 | 新增可注入的调用前复读 |
| `createR1TestGuard()` | 419 | guard 入口 |
| guard 复读分支 | 555-600 | 变化/抛错/正常三条路径 |
| 安装时绑定 | 924 | `() => toolNames(agentCtx, agent)` |
| `onChange` | 1207 | 只重读当前 Agent 表 |
| 未归因事件记录 | 1225 | `authorization/table_change_observed` |

### A3. T6-C / T8 测试设计

| 场景 | 测试 | 预期 |
|---|---|---|
| 自己的工具表变化 | 既有 `r21_*` 表变化用例；新增 `r27_unattributed_change_is_caught_by_call_recheck` | 设置 violation，guard 拒绝，body 不执行 |
| 其他 Agent 的工具表变化 | `r27_foreign_tools_change_does_not_poison_own_agent` | 当前 Agent 表未变；不设置 violation；记录 `table_change_observed`；正常调用仍允许 |
| 来源不明的全局变化，且当前表未变 | `r27_foreign_tools_change_does_not_poison_own_agent` + `r27_guard_table_recheck_blocks_missed_event` 的前半段 | 不把事件当成当前 Agent 违规；调用前复读仍允许当前表 |
| 来源不明，且当前表已变但事件漏投递 | `r27_guard_table_recheck_blocks_missed_event` | 调用前复读发现差异，拒绝，body 不执行 |
| 调用前复读抛错 | `r27_table_recheck_throw_fails_closed` | 设置 violation，拒绝，body 不执行 |
| 未归因事件与真实表变化同时出现 | `r27_unattributed_change_is_caught_by_call_recheck` | 事件阶段不误报；调用前复读拒绝 |

测试结果：M1 套件 75/75，exit 0；新增 4 例全部 PASS。

### A4. 仍未解决/不能声称的部分

- 不能声称“事件级来源隔离已完成”。DSH 公共 API 没有事件来源字段，候选只是**功能上 fail closed**：不把全局事件当作授权信号，并在调用前复读当前 Agent 表。
- 不能排除 TOCTOU：如果工具表在“复读通过”与“body 执行”之间再次变化，且事件被漏掉/延迟，guard 无法在 body 前再次读表。当前设计把窗口压到最小，但没有真实 DSH 运行时证据证明零窗口。
- 不能排除 `tools.get()/definitions()` 在真实 DSH 中返回过期视图；离线 fake 只能证明逻辑，不能证明真实视图一致性。
- 真实 DSH 下的 listener 投递顺序、异常隔离和事件时序未实测。

状态：**A 功能修复完成；事件来源归因未解决；真实 DSH 未验证。**

## B. M1/M2/M3 失败处理

### B1. M2 安装失败

文件：`candidates/m2-test-authorization-prompt.ts`。

修改前：安装 catch 里清理、审计、抛错混在一起；审计写入失败可能覆盖原始安装错误；清理失败没有独立状态。

修改后：

- 新增 `safeMessage()`，避免异常对象的 `name/message/toString` 再抛错。
- 新增 `disposeState: 'not_attempted' | 'disposed' | 'dispose_failed'`。
- catch 中先尝试 `dispose()`，再根据 `disposeState` 设置 `cleanupConfirmed`。
- 清理失败时记录 `prompt/cleanup_unknown`，`cleanupState` 为 `dispose_failed`，不声称完整回滚。
- 审计写入失败单独记录 `prompt/audit_failed`，不覆盖原始安装错误。
- 原始安装错误上挂 `r1PromptInstallFailure` 元数据，保存 `cleanupState`、`cleanupError`、`auditErrors`、`failures`。
- 最后仍抛出原始安装错误。

关键行号：

| 位置 | 行号 |
|---|---:|
| `safeMessage` | 54 |
| `disposeState` | 184 |
| cleanup catch | 313-323 |
| `prompt/cleanup_unknown` | 342 |
| `prompt/audit_failed` | 350 |
| `r1PromptInstallFailure` | 360 |

新增/相关测试：

- `r27_install_failure_preserves_original_and_separates_audit`
- `r27_cleanup_failure_marks_uncertain_and_preserves_original`
- `r27_dispose_failure_is_not_retried_as_success`
- `r27_audit_failure_does_not_hide_cleanup_failure`

结果：M2 10/10，exit 0。

### B2. M3 监听器启动

文件：`candidates/m3-test-session-audit.ts`。

修改前：注册监听器后立即 `started=true`；注册失败没有明确回滚记录；重复 start/stop 行为不够确定。

修改后：

- `start()` 先调用 `ctx.on('session/event', listener)`，确认返回 disposer 后才 `started=true`。
- 注册抛错时，如果已经产生注册或 `ctx.off` 可用，调用 `ctx.off('session/event', listener)` 回滚。
- 回滚失败写入 `startFailure`，并记录 `audit/listener_start_failed`，字段包含 `listenerRollbackAttempted`、`listenerRollbackFailure`。
- 重复 `start()`：已 started 时幂等返回；start after failure 明确抛出“refused to repeat start after failure”；start after dispose 明确抛出“already disposed”。
- `dispose()` 失败记录 `audit/listener_dispose_failed`，设置 `disposeFailure`，抛原错误；再次 `dispose()` 明确抛出“refused to repeat dispose after failure”，不静默当成成功。

关键行号：

| 位置 | 行号 |
|---|---:|
| `startFailure` / `disposeFailure` | 206-207 |
| 重复 start 拒绝 | 293-300 |
| 注册与 `started=true` | 313-322 |
| 回滚 | 323-345 |
| `recordsSnapshot()` | 352 |
| `listenerState()` | 356 |
| dispose 重复失败拒绝 | 896-919 |

测试：

- `r27_start_failure_before_registration`
- `r27_start_failure_after_registration_rolls_back_listener`
- `r27_dispose_failure_recorded_and_start_refused`
- `r27_repeated_start_and_stop_deterministic`

结果：M3 24/24，exit 0。

### B3. M3 审计异常

修改前：审计写入直接在 session listener 中调用 `record()`，写入失败可能从 listener 冒泡；没有独立失败状态；`record` 在 disposed 后静默 return。

修改后：

- 新增 `auditWriteFailures: R1TestAuditWriteFailure[]`。
- 监听器内的审计写入改为 `appendRecord` + `recordSafely`。
- 写入失败不再从 session listener 冒泡；失败项进入 `auditWriteFailures`。
- 尝试写一条 `audit/write_failed` 记录；如果这条也失败，仍把失败保存在数组，不吞掉。
- 原始事件记录和审计失败信息分开保存。
- `record` 在 disposed 后不再静默 return，而是抛错。
- summary 增加 `auditWriteFailureCount`、`auditWriteFailures`、`listenerStarted`、`listenerStartFailure`、`listenerDisposeFailure`；存在审计写入失败时整体 `testAuthorizationVerified=false`。

关键行号：

| 位置 | 行号 |
|---|---:|
| `auditWriteFailures` | 208 |
| `auditFailures()` | 348 |
| `recordsSnapshot()` | 352 |
| `recordSafely` 失败路径 | 409-441 |
| summary 失效 | 805 |
| summary 字段 | 857-861 |

测试：

- `r27_audit_write_failure_does_not_bubble_from_listener`
- `r27_record_after_dispose_not_silently_dropped`
- 既有 `r26_*` 审计失败用例继续通过

结果：M3 24/24，exit 0。

### B4. 外层 setup 失败与 disposer

Lifecycle 套件 24/24，exit 0。覆盖的清理顺序包括：

- `m1_install_partial_failure`：`m1.install → m1.partial.dispose`
- `m2_install_partial_failure`：`m1.install → m2.install → m2.partial.dispose → m1.dispose`
- `m3_start_failure`：`m1.install → m2.install → m3.start → m3.partial.dispose → m2.dispose → m1.dispose`
- `multiple_cleanup_failures`：仍执行 `m1.dispose → m2.dispose → m3.finish → m3.dispose`
- `r21_m1_m2_success_m3_fail`：`m3.partial.dispose → m2.dispose → m1.dispose`

这些用例证明：在 fake 组件的安装顺序/逆序清理模型里，M2 安装失败、M3 start 失败时 M1 disposer 会被调用；清理失败也会被记录并继续执行剩余清理。

不能声称的部分：这只是 fake Context/Agent/Session 的生命周期模型，不是真实 DSH 的 disposer 必然执行证据。真实 DSH 的外层 setup 失败路径、Context effect 顺序、插件卸载时序仍需在独立测试环境里验证。

状态：**B 候选修订完成；离线测试通过；真实 DSH 生命周期未验证。**

## C. 独立测试环境

### C1. 已准备

| 项目 | 位置 | 状态 |
|---|---|---|
| 独立 Node 副本 | `runtime/node/node.exe` | 已复制，v24.22.1 |
| 依赖副本 | `runtime/node_modules/` | 48,642,866 B，从 R2.5 依赖复制 |
| 测试依赖解析 | `testsrc/node_modules/` → `runtime/node_modules` | Junction，只在沙箱内解析 |
| 审计根 | `evidence/runtime-audit/` | 已建立，测试写入 22 个 jsonl |
| 临时目录 | `tmp/` | 已建立，测试后为空 |
| profile 骨架 | `home/profiles/r2.6-test/` | 仅有 README，**不是可加载 DSH profile** |
| 指纹 | `evidence/fingerprints/before-run.json`、`after-run.json` | 17 个文件，0 差异 |
| 类型检查配置 | `tsconfig-round3-tests.json` | `--noEmit` exit 0 |

### C2. 未完成/ BLOCKED

- 没有独立 VM：Windows Sandbox 功能 `Containers-DisposableClientVM` 为 `Disabled`；Hyper-V `Microsoft-Hyper-V-All` 为 `Disabled`；WSL 未安装；Docker 不在 PATH。
- 没有真实 DSH profile：`home/profiles/r2.6-test/` 未写 `cordis.yml`，未验证 DSH 可加载，未验证不继承生产插件/记忆/IM 桥接。
- 没有网络隔离：没有防火墙规则、没有默认拒绝互联网、没有生产端口阻断、没有 canary、没有隔离前后的 PID/端口基线。现有 40 个监听端口是宿主机的，不是测试环境隔离证据。
- 没有独立 OS/文件系统：runtime 仍是同一 Windows 主机上的目录副本；测试进程与生产同机。
- 没有真实 DSH 启动：任务禁止启动，且当前环境不具备安全启动条件。

### C3. 为什么不能把目录复制称为隔离

目录复制只能防止“测试文件写到生产路径”，不能防止：

- 测试进程访问本机网络、生产端口、真实 IM/记忆服务；
- 测试 profile 继承生产 DSH home 的插件、凭据、会话；
- 测试进程读取同机生产文件；
- 测试崩溃影响同机生产进程；
- 端口、进程、临时文件、缓存与生产共用。

网络隔离必须由独立网络命名空间/VM/防火墙默认拒绝规则实现，并用 canary 证明请求被阻断。本轮没有做，所以状态是 **BLOCKED**。

### C4. 替代方案与风险

优先方案：独立离线 VM（Hyper-V/VMware/VirtualBox 任一可用），无共享文件夹、无生产网卡、host-only 或完全无网络，快照后测试。风险：需要宿主管理员权限和额外磁盘；当前功能未启用。

次选方案：Windows Sandbox + `.wsb` 配置 `<Networking>Disable</Networking>`，只挂载只读测试目录。风险：当前 Sandbox 功能未启用；启用可能需要重启，不能在任务中做。

第三方案：独立 Windows 本地用户 + 出站默认拒绝防火墙 + 独立 DSH home。风险：仍是同机内核/网络栈，隔离强度低于 VM；防火墙规则需要管理员权限，误配可能影响宿主；不能证明子进程/共享内存完全隔离。

无论哪种方案，必须补：

1. 独立 DSH profile 配置并验证可加载；
2. 默认拒绝互联网；
3. 拒绝生产 IP/端口/域名；
4. 非生产 canary 域名/IP 的阻断证据；
5. 测试前后 PID、端口、文件指纹；
6. 生产目录只读挂载或完全不挂载；
7. 龙娘批准后的真实 DSH 测试窗口。

