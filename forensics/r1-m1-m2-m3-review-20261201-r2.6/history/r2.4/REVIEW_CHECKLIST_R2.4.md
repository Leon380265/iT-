# R2.4 审查清单

生成：2026-12-02
基线：R2.3 最终 commit `ead3198d664fca092b9e4dd34f36e598f177de74`

## A. 清理路径：审计异常不得阻断 disposer

- [x] A1 `disposeResource` 标记 `disposing` 后，`setAuthorization` 失败不会跳过 disposer。
  - 测试：`r24_dispose_resource_disposing_audit_failure_still_disposes`
  - 证据：`evidence/r2.4/M1.txt`
- [x] A2 正常 `dispose()` 开始阶段 `setAuthorization` 失败，listener→guard→restriction 三个 disposer 仍按顺序执行。
  - 测试：`r24_dispose_start_audit_failure_still_disposes_all`
- [x] A3 正常 `dispose()` 中途 `setAuthorization` 失败，后续 disposer 继续执行。
  - 测试：`r24_dispose_mid_audit_failure_still_disposes_remaining`
- [x] A4 安装失败 rollback 开始阶段 `setAuthorization` 失败，三个 disposer 仍按顺序执行。
  - 测试：`r24_rollback_start_audit_failure_still_disposes_all`
- [x] A5 rollback 中途 `setAuthorization` 失败，后续 disposer 继续执行。
  - 测试：`r24_rollback_mid_audit_failure_still_disposes_remaining`
- [x] A6 一个审计失败不跳过后续资源；所有测试都断言 `disposeOrder` 为完整顺序。
- [x] A7 审计失败不被记成 `dispose_failed` / `dispose_unknown`，资源状态只按 disposer 结果。
  - 代码：`disposeResource()` 只在 disposer 返回值/抛异常/缺失时 `markResource`。

## B. 状态与失败语义

- [x] B1 `setAuthorization` 失败时资源 Active 不得提前 false。
  - 测试：`r24_audit_failure_does_not_clear_active_early`
  - fake 先 push 快照再抛，`states[5]` 仍是 `disposing` + Active=true。
- [x] B2 资源为 `disposed` 才 Active=false；`dispose_failed` / `dispose_unknown` 保持 true。
- [x] B3 审计失败作为独立 `auditErrors` / `auditFailureDetails` 保留，不进入 `cleanupErrors` / `cleanupErrorDetails`。
- [x] B4 多次审计失败不丢失、不覆盖。
  - 测试：`r24_multiple_audit_failures_are_preserved`
- [x] B5 `audit.record` 与 `setAuthorization` 同时失败时，保留原始安装错误、rollback 错误、审计错误。
  - 测试：`r24_record_and_set_authorization_failure_preserve_original`
- [x] B6 `audit.record` 自身在记录 audit failure 时失败，原始错误和第二条错误都保留。
  - 代码：`recordAuditFailure()` 的 `catch (secondary)`；测试 B5 覆盖。
- [x] B7 最终 `disposeState` / `rollbackState` 不得在审计失败时错误标 `complete`。
  - 测试：`r24_final_audit_failure_is_not_complete`
  - 代码：最终写入/结果记录失败后改为 `partial_failure` 并再次尝试写入。
- [x] B8 即使所有 disposer 成功，只要关键审计写入失败，测试必须失败。
  - 测试 1 与 9 都断言 `cleanupErrors` 为空且 dispose 抛 `R1TestHarnessFailure`。
- [x] B9 `rollbackState='complete'` 只在 rollbackDetails 与 rollbackAuditFailures 都为空时成立。

## C. 回归

- [x] C1 M1 主测试 48/48，exit 0。
- [x] C2 M1 重复性 3/3，每次 48/48，exit 0。
- [x] C3 M1 isSeeded 6/6，exit 0。
- [x] C4 M2 6/6，exit 0。
- [x] C5 M3 18/18，exit 0。
- [x] C6 Lifecycle 24/24，exit 0。
- [x] C7 tsc m1m2 / m3 / tests 均 exit 0。
- [x] C8 R2.3 的 Active 语义、同步/异步 disposer、重复 dispose、pending 状态、安装 rollback 测试全部保留并通过。
- [x] C9 R2.3 本地目录未覆盖；R2.4 使用独立目录、独立 commit。

## D. 反证与边界

- [x] D1 R2.4 测试在 R2.3 源码上会失败。
  - 证据：`evidence/r2.4/R2.3_SOURCE_WITH_R24_TESTS.txt`
  - 首个 R2.4 用例失败：`dispose failure must be an R1TestHarnessFailure`
- [x] D2 反证不是只检查“抛出异常”：R2.3 的原始审计异常路径被区分出来。
- [x] D3 未启动 DSH/小鱼/真实 Agent；未调用真实 `bridge_context`/`organ_memory_v2_*`。
- [x] D4 未修改生产源码/配置/prompt/记忆；未部署；未运行 TLS 上传脚本。
- [ ] D5 真实 DSH disposer 行为未验证。
- [ ] D6 真实审计磁盘满/权限拒绝/阻塞未复现。
- [ ] D7 所有 `setAuthorization` 永久失败时，外部持久化文件最后一行不保证为 `partial_failure`。
- [ ] D8 新增 `authorization/audit_failure` 事件尚未登记到 M3 公开 schema。
- [x] D9 GitHub 独立目录已上传；最终树无临时 workflow。
- [x] D10 上传后逐文件 Raw 回读 60/60 OK，0 mismatch，0 error。

## 结论

R2.4 清理路径的 10 类最低覆盖 + 安装阶段/初始阶段 2 个补充用例全部通过；R2.3 行为回归通过。剩余未验证项集中在真实 DSH、真实审计 I/O 与持久化极限，不作为“已真实验证”结论。
