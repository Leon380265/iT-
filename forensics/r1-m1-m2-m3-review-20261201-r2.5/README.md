# R1 M1/M2/M3 审查交付包（R2.5，2026-12-02）

> 可独立审查的最小修正候选包，不是已批准的生产补丁，不是 R1 真实测试通过证明。
> R2.5 基线：R2.4 最终 commit `7e28b956b301d219aa80543310de530548257aed`。
> R2.5 只处理一件事：`createR1TestGuard()` 与 `tools/change` 监听器中的 `audit.record()` 异常隔离。
> 只修改独立候选源码、离线测试、审查文档和证据；不修改 DSH 生产源码/配置/prompt/记忆/运行数据，不启动或重启 DSH，不创建真实 Agent，不调用真实工具或记忆插件，不运行 TLS 上传脚本，不部署，不覆盖 R2.3/R2.4。

## 先看哪里

1. `REVISION_20261202_R2.5.md`：缺陷路径、A/B 两项修正、状态语义、测试矩阵和回归证明。
2. `UNRESOLVED_20261202_R2.5.md`：仍未解决/未真实验证项、不能声称的事。
3. `REVIEW_CHECKLIST_R2.5.md`：逐项接受/不接受清单，等待龙娘静态终审。
4. `VERIFICATION_STATUS_R2.5.md`：哪些已离线验证、哪些没有。
5. `FINGERPRINTS_AFTER_EDIT_R2.5.csv`：修改后 4 个代码文件指纹；`BACKUP_BEFORE_EDIT_R2.5.csv` 为修改前指纹与逐字节比对。
6. `diff-r2.5/`：R2.5 相对 R2.4 的完整 unified diff；`history/r2.4/candidates/` 保留 diff 基线文件。
7. `evidence/r2.5/`：M1/回归/重复性/tsc/退出码/逐新增用例/敏感扫描原始输出。

## 本包内容

| 路径 | 内容 | 状态 |
|---|---|---|
| `candidates/m1-test-tool-allowlist.ts` | Guard/listener 审计异常隔离与 fail-closed 状态 | R2.5 源码，已修改 |
| `candidates/m1-test-tool-allowlist.test.ts` | M1 主测试 59 例（既有 47 + R2.5 12） | 已运行，exit 0 |
| `candidates/r1-test-constants.ts` | 审计 sink / 失败类型 / 状态类型 | 未修改 |
| `candidates/r1-test-harness-lifecycle.ts/.test.ts` | Lifecycle 24 例 | 未修改，回归 exit 0 |
| `candidates/m1-test-identity-is-seeded.test.ts` | M1 isSeeded 专项 6 例 | 未修改，回归 exit 0 |
| `candidates/m2-test-authorization-prompt.ts/.test.ts` | M2 冻结 prompt hash 6 例 | 未修改，回归 exit 0 |
| `candidates/m3-test-session-audit.ts/.test.ts` | M3 审计/错误语义 18 例 | 未修改，回归 exit 0 |
| `tooling/src/m1-test-tool-allowlist.ts/.test.ts` | 与 candidates 同字节的 tooling 副本 | 已同步 |
| `history/r2.3/*.ts` | R2.3 三个变更文件基线 | 保留 |
| `history/r2.4/` | R2.4 文档、证据、diff、备份、候选基线归档 | 字节原样归档 |
| `diff-r2.5/*.patch` | 4 个 unified diff + `all-r2.5.patch` | 新版 |
| `evidence/r2.5/*` | 测试 stdout、退出码、逐用例输出、敏感扫描 | 原始输出 |
| `backup-r2.5-before-edit/` | 修改前 4 个文件原样备份 | 原样备份 |

## 本地验证摘要

| 检查 | 结果 |
|---|---|
| M1 主测试 | 59/59 `CASE PASS`，exit 0，JSON `cases:59` |
| M1 重复性（3 次） | 3/3 exit 0，输出 SHA256 均与主 M1 相同 |
| M1 isSeeded | 6/6，exit 0 |
| M2 | 6/6，exit 0 |
| M3 | 18/18，exit 0 |
| Lifecycle | 24/24，exit 0 |
| tsc m1m2 / m3 / tests | 3/3 exit 0（无诊断输出，仅记录 `EXITCODE=0`） |

### 计数口径说明

R2.4 的 `README_R2.4.md` 与 M1 JSON 写 `48` 例，但 R2.4 的 `evidence/r2.4/M1.txt` 实际只有 47 行 `CASE PASS`；R2.4 源码中的 `runCase` 调用数也是 47。R2.5 在 47 个既有用例上新增 12 个，实际 59 个，已把 JSON 改为 `cases:59`，以实际输出为准。R2.4 包未被修改。

## 边界

- 只改 Guard 与 `tools/change` 监听器中的审计异常路径；不改授权策略、工具白名单、参数规则、调用上限、M2 prompt、M3 审计/错误语义、Lifecycle、dispose/rollback 主流程。
- 审计失败是独立证据：`info.reason` 保留真实授权拒绝原因，`info.auditFailure/auditErrors/auditFailureDetails` 单独承载审计失败；审计失败不伪装成普通工具拒绝。
- Guard 审计失败设置粘性 `auditFailureBlocked`，后续调用一律拒绝，不重试真实工具；`tools/change` 的 tool table/source 变化先设置不可逆 `state.violation`，审计失败不能清除。
- 未运行真实 DSH、真实 Agent、真实工具/记忆插件；未验证真实磁盘满、权限拒绝、真实审计 sink 的实际行为。不得声称 R1 真实测试通过。
- `R1TestAuthorization.auditFailures()/violation()` 是本轮新增的测试读取面；审计失败本身没有单独写进审计日志（因为日志写入已失败），只保留在内存和 denial info 中。
