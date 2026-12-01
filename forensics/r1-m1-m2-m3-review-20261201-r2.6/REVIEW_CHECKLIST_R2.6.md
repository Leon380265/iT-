# R2.6 龙娘静态终审清单

## 基线

- [x] 基线为 R2.5 最终文档 commit `52239a63c4e127e64e8499f987096d1a93524795`。
- [x] R2.6 是独立目录 `D:\iT\r1-m1-m2-m3-review-20261201-r2.6`。
- [x] R2.3/R2.4/R2.5 本地包、zip、远端目录未被覆盖。
- [x] 修改前 4 个文件已备份，记录大小/行数/MD5/SHA256，`byte_identical=True`。

## A. 任意异常对象安全格式化

- [x] `String(error)` / `String(secondary)` 在 M1 源码中为 0。
- [x] `name`/`message` getter 抛异常时不会逃出。
- [x] `toString()` 抛异常时不会逃出。
- [x] 不可读异常返回固定 `<unreadable error>`。
- [x] 原始审计失败保留在原 phase。
- [x] 格式化失败单独保留为 `<phase>-format`。
- [x] Guard 所有拒绝分支不因格式化失败而执行工具。
- [x] `tools/change` 检查异常时先设置 violation。
- [x] 审计同步失败且二次审计也失败时，监听器不外抛。

## B. `sourceVerifier` fail-closed

- [x] `sourceVerifier()` 抛普通 Error 时 Guard 拒绝。
- [x] `sourceVerifier()` 抛不可格式化对象时 Guard 仍拒绝。
- [x] 第一次失败后再次调用仍拒绝。
- [x] sourceVerifier 失败与审计失败同时发生时，原始 violation 不丢。
- [x] `tools/change` 监听器的 sourceVerifier 异常不再被外层 catch 误记为 table check failure。

## C. 安装阶段审计 thenable/异常

- [x] `authorization/identity` 审计 thenable rejection 时不安装任何资源。
- [x] `authorization/source-check` 审计 thenable rejection 时不安装任何资源。
- [x] `authorization/install` 审计 thenable rejection 时按 listener -> guard -> restriction 回滚。
- [x] install 审计 rejection 对象不可格式化时无未处理 rejection。
- [x] 安装审计失败不误报安装成功。
- [x] 二次审计失败不会产生未处理 rejection。
- [x] 回滚错误与原始审计失败分别保留。

## 测试与回归

- [x] M1 71/71 `CASE PASS`，exit 0，JSON `cases:71`。
- [x] M1 重复 1/2/3 输出 SHA256 相同。
- [x] M1 strict unhandled rejection 模式 exit 0，输出同 SHA。
- [x] isSeeded 6/6。
- [x] M2 6/6。
- [x] M3 18/18。
- [x] Lifecycle 24/24。
- [x] tsc m1m2 / m3 / tests 均 exit 0。
- [x] 12 项运行时退出码全 0。
- [x] 未删除 R2.5 的 59 个用例。
- [x] 未修改 R2.5 既有断言来迁就实现。
- [x] 新增 12 个用例逐项输出并建立矩阵。

## 不应接受的说法

- [ ] 不能把本包称为生产补丁。
- [ ] 不能声称真实 DSH / 真实 Agent / 真实工具已验证。
- [ ] 不能声称 R2.6 已获龙娘终审通过。
- [ ] 不能声称不可读异常对象被完整还原。

## 最终结论

静态终审结论：待龙娘确认。当前证据只支持“离线 fake Tools 下 R2.6 三类异常边界修正通过”。