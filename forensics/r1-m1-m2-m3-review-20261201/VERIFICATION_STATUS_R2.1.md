# R2.1 验证状态（2026-12-02）

## 1. 环境与工具链

- 执行环境：Windows 本地 `D:\iT\r1-m1-m2-m3-review-20261201`。
- Node 工具链：`D:\iT\r1-m1-m2-m3-review-20261201\tooling`；`node_modules\.bin\tsx.cmd`、`tsc.cmd`。
- `tooling/src` 已同步 R2.1 的 4 个变更文件。
- 没有启动 DSH，没有启动测试 agent，没有执行真实工具/记忆调用。

## 2. 已运行的测试

| 编号 | 命令 | 结果 | 输出 |
|---|---|---|---|
| T1 | `tsx src/m1-test-tool-allowlist.test.ts` | 16/16 CASE PASS，exit 0 | `evidence/r2.1/r21-m1-test-output.txt` |
| T2 | `tsx src/m1-test-identity-is-seeded.test.ts` | 6/6 CASE PASS，exit 0 | `evidence/r2.1/r21-m1-identity-is-seeded-output.txt` |
| T3 | `tsx src/m2-test-authorization-prompt.test.ts` | 6/6 CASE PASS，exit 0 | `evidence/r2.1/r21-m2-test-output.txt` |
| T4 | `tsx src/m3-test-session-audit.test.ts` | 18/18 CASE PASS，exit 0 | `evidence/r2.1/r21-m3-test-output.txt` |
| T5 | `tsx src/r1-test-harness-lifecycle.test.ts` | 16/16 CASE PASS，exit 0 | `evidence/r2.1/r21-lifecycle-test-output.txt` |

## 3. 已运行的类型检查

| 编号 | 命令 | 结果 | 输出 |
|---|---|---|---|
| C1 | `tsc -p tsconfig-m1m2.json --noEmit` | exit 0，无输出 | `evidence/r2.1/r21-tsc-m1m2-output.txt` |
| C2 | `tsc -p tsconfig-m3.json --noEmit` | exit 0，无输出 | `evidence/r2.1/r21-tsc-m3-output.txt` |
| C3 | `tsc -p tsconfig-tests.json --noEmit` | exit 0，无输出 | `evidence/r2.1/r21-tsc-tests-output.txt` |

## 4. R2.1 新覆盖点

### M1

- [x] `agentCtx.on` 缺失 → 安装前拒绝，restrict/guard 未创建。
- [x] `agentCtx.on` 非函数 → 安装前拒绝。
- [x] 订阅抛异常 → guard/restrict 回滚。
- [x] 订阅返回非函数 → 回滚并拒绝。
- [x] 正常订阅 → listener 1；cleanup → listener 0，disposer 调用 1。
- [x] `tools/change` 新增工具 → violation，guard 拒绝，body 不执行。
- [x] cleanup 监听器 disposer 抛异常 → dispose 判失败。
- [x] 替换 `bridge_context` 的旧路径仍覆盖。

### Lifecycle

- [x] 成功组件 partial 转交，后续失败不执行。
- [x] 失败组件 pending partial 执行一次。
- [x] 多个 partial 逆序执行。
- [x] 单个 partial 失败不阻断其余 cleanup。
- [x] 已成功组件完整 disposer 逆序执行。
- [x] 每个 cleanup id 的执行次数记录；重复 id 拒绝。
- [x] 正常 teardown 的 M3 summary 先于 M3 释放。

## 5. 未验证

- 真实 DSH `on`/`off`/`tools/change` 语义；
- 真实 `restrict` 对新增工具的过滤行为；
- 真实完整 disposer 资源覆盖；
- 真实 agent、真实 session、真实 memory、真实 bridge_context；
- 生产环境部署与回滚。

## 6. 判定

R2.1 的离线 fake 测试与类型检查通过；这只是静态/离线复核结果，不是真实 DSH 测试通过，不是生产可用证明。
