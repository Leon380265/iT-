# R2.4 验证状态

生成：2026-12-02
本地环境：Windows `client:582478:3950990851843482`，PowerShell，工作目录 `D:\iT`
Node：v22.23.2；TypeScript：5.9.2

## 1. 已执行

| 检查 | 命令 | 结果 | 证据 |
|---|---|---|---|
| M1 主测试 | `tooling\node_modules\.bin\tsx.cmd src\m1-test-tool-allowlist.test.ts` | 48/48，exit 0 | `evidence/r2.4/M1.txt` |
| M1 重复性 | 同一条命令，3 次 | 3/3 exit 0 | `evidence/r2.4/M1_REPEAT_1..3.txt`、`REPEATABILITY.txt` |
| M1 isSeeded | `tsx src\m1-test-identity-is-seeded.test.ts` | 6/6，exit 0 | `evidence/r2.4/M1_ISSEEDED.txt` |
| M2 | `tsx src\m2-test-authorization-prompt.test.ts` | 6/6，exit 0 | `evidence/r2.4/M2.txt` |
| M3 | `tsx src\m3-test-session-audit.test.ts` | 18/18，exit 0 | `evidence/r2.4/M3.txt` |
| Lifecycle | `tsx src\r1-test-harness-lifecycle.test.ts` | 24/24，exit 0 | `evidence/r2.4/LIFECYCLE.txt` |
| tsc m1m2 | `tsc.cmd -p tsconfig-m1m2.json` | exit 0，无输出 | `evidence/r2.4/TSC_M1M2.txt` |
| tsc m3 | `tsc.cmd -p tsconfig-m3.json` | exit 0，无输出 | `evidence/r2.4/TSC_M3.txt` |
| tsc tests | `tsc.cmd -p tsconfig-tests.json` | exit 0，无输出 | `evidence/r2.4/TSC_TESTS.txt` |
| R2.3 反证 | R2.4 测试 + R2.3 源码，隔离目录 | exit 1，首个 R2.4 用例失败 | `evidence/r2.4/R2.3_SOURCE_WITH_R24_TESTS.txt` |
| GitHub 上传与 Raw 回读 | 独立目录上传后逐文件回读 | 60/60 OK，0 mismatch，0 error | `REMOTE_READBACK_R2.4.csv`；本地回执 `DELIVERY_RECEIPT_R2.4.md` |

退出码汇总：`evidence/r2.4/EXIT_CODES.txt`。

## 2. 已静态核对

- `disposeResource` 的 `safeSetAuthorization` 位于 disposer try 之前，但函数自身捕获异常，不阻断后续 disposer。
- 正常 `dispose()` 与 rollback 的三段顺序仍为 listener→guard→restriction。
- 审计失败不写入 `cleanupDetails` / `rollbackDetails`。
- `disposeState='complete'` / `rollbackState='complete'` 都要求审计失败数组为空。
- 最终状态写入或成功记录失败后，会改回 `partial_failure` 并再次尝试写入。
- `R1TestHarnessFailure.details` 包含 `auditErrors`、`auditFailureDetails`、`state`；install failure 还包含 `cause`、`rollbackErrors`、`rollbackErrorDetails`。
- R2.4 未修改 Lifecycle、M2、M3、生产源码/配置/prompt/记忆。

## 3. 未执行/未验证

- 未启动 DSH、小鱼或真实测试 Agent。
- 未调用真实 `bridge_context` 或 `organ_memory_v2_*`。
- 未重跑 R1，未部署，未修改生产。
- 未用真实 M3 审计 sink 制造磁盘满、权限拒绝、I/O 阻塞。
- 未验证真实 disposer 的异步/同步比例与上下文销毁时序。
- 未验证外部持久化文件在“所有 setAuthorization 永远失败”时的最后一行状态；这是已知极限，见 `UNRESOLVED_20261202_R2.4.md`。

## 4. 结论边界

本轮能支持的说法：

- R2.4 候选在 fake 环境下覆盖了 10 类最低审计异常场景，并额外覆盖安装/初始阶段。
- 审计异常不再阻断清理，不再伪装成 disposer 失败。
- R2.3 的 36 个 M1 用例与 Lifecycle/isSeeded/M2/M3 回归全部通过。

本轮不能支持的说法：

- R1 真实测试通过。
- 真实 DSH disposer 行为已验证。
- 真实审计磁盘写入失败已验证。
- 生产未改动由本轮测试证明。
