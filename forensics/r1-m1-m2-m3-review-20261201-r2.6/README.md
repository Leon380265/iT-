# R1 M1/M2/M3 审查交付包（R2.6，2026-12-02）

> 可独立审查的最小修正候选包，不是已批准的生产补丁，不是 R1 真实测试通过证明。
> R2.6 基线：R2.5 最终文档 commit `52239a63c4e127e64e8499f987096d1a93524795`。
> R2.6 只处理三类异常边界：任意异常对象的安全格式化、`sourceVerifier` 抛异常时的 Guard fail-closed、安装阶段 `audit.record()` 的 thenable/异常处理。
> 只修改独立候选源码、离线测试、审查文档和证据；不修改 DSH 生产源码/配置/prompt/记忆/运行数据，不启动或重启 DSH，不创建真实 Agent，不调用真实工具或记忆插件，不运行 TLS 上传脚本，不部署，不覆盖 R2.3/R2.4/R2.5。

## 先看哪里

1. `REVISION_20261202_R2.6.md`：缺陷路径、A/B/C 三项修正、状态语义、测试矩阵和回归证明。
2. `UNRESOLVED_20261202_R2.6.md`：仍未解决/未真实验证项、不能声称的事。
3. `REVIEW_CHECKLIST_R2.6.md`：逐项接受/不接受清单，等待龙娘静态终审。
4. `VERIFICATION_STATUS_R2.6.md`：哪些已离线验证、哪些没有。
5. `FINGERPRINTS_AFTER_EDIT_R2.6.csv`：修改后 4 个代码文件指纹；`BACKUP_BEFORE_EDIT_R2.6.csv` 为修改前指纹与逐字节比对。
6. `diff-r2.6/`：R2.6 相对 R2.5 的完整 unified diff；`history/r2.4/`、`history/r2.5/` 保留更早基线。
7. `evidence/r2.6/`：M1/回归/重复性/tsc/退出码/逐新增用例/敏感扫描原始输出。

## 本包内容

| 路径 | 内容 | 状态 |
|---|---|---|
| `candidates/m1-test-tool-allowlist.ts` | 安全异常格式化、sourceVerifier fail-closed、安装审计 fail-closed | R2.6 源码，已修改 |
| `candidates/m1-test-tool-allowlist.test.ts` | M1 主测试 71 例（R2.5 59 + R2.6 12） | 已运行，exit 0 |
| `candidates/r1-test-constants.ts` | 审计 sink / 失败类型 / 状态类型 | 未修改 |
| `candidates/r1-test-harness-lifecycle.ts/.test.ts` | Lifecycle 24 例 | 未修改，回归 exit 0 |
| `candidates/m1-test-identity-is-seeded.test.ts` | M1 isSeeded 专项 6 例 | 未修改，回归 exit 0 |
| `candidates/m2-test-authorization-prompt.ts/.test.ts` | M2 冻结 prompt hash 6 例 | 未修改，回归 exit 0 |
| `candidates/m3-test-session-audit.ts/.test.ts` | M3 审计/错误语义 18 例 | 未修改，回归 exit 0 |
| `tooling/src/m1-test-tool-allowlist.ts/.test.ts` | 与 candidates 同字节的 tooling 副本 | 已同步 |
| `history/r2.3/*.ts` | R2.3 三个变更文件基线 | 保留 |
| `history/r2.4/` | R2.4 文档、证据、diff、备份、候选基线归档 | 字节原样归档 |
| `history/r2.5/` | R2.5 文档、证据、diff、备份、回读 CSV 归档 | 字节原样归档，不覆盖 R2.5 本地包 |
| `diff-r2.6/*.patch` | 4 个 unified diff + `all-r2.6.patch` | 新版 |
| `evidence/r2.6/*` | 测试 stdout、退出码、逐用例输出、敏感扫描 | 原始输出 |
| `backup-r2.6-before-edit/` | 修改前 4 个文件原样备份 | 原样备份 |

## 本地验证摘要

| 检查 | 结果 |
|---|---|
| M1 主测试 | 71/71 `CASE PASS`，exit 0，JSON `cases:71` |
| M1 重复性（3 次） | 3/3 exit 0，输出 SHA256 均与主 M1 相同 |
| M1 严格未处理 rejection 模式 | exit 0，输出与主 M1 同 SHA256 |
| M1 isSeeded | 6/6，exit 0 |
| M2 | 6/6，exit 0 |
| M3 | 18/18，exit 0 |
| Lifecycle | 24/24，exit 0 |
| tsc m1m2 / m3 / tests | 3/3 exit 0（无诊断输出，仅记录 `EXITCODE=0`） |

### 计数口径说明

R2.5 实际为 59 例（47 个既有 + 12 个 R2.5 新增）。R2.6 保留全部 59 例，新增 12 个异常边界用例，实际 71 个，JSON 改为 `cases:71`。没有删除旧用例，没有修改旧断言来迁就实现。

## 边界

- 只改异常边界；不改授权策略、工具白名单、参数规则、调用上限、M2 prompt、M3 审计/错误语义、Lifecycle、dispose/rollback 主流程。
- 安全格式化失败时返回固定占位 `<unreadable error>`；原始审计失败与格式化失败分别记录，不互相覆盖。
- `sourceVerifier()` 抛异常时先写粘性 violation，再审计；审计失败不能清除 violation。
- 安装阶段 `authorization/identity`、`authorization/source-check`、`authorization/install` 的 thenable 会被 await；拒绝视为安装失败，不能返回成功。`authorization/install` 失败时仍按 listener -> guard -> restriction 回滚。
- 未运行真实 DSH、真实 Agent、真实工具/记忆插件；未验证真实磁盘满、权限拒绝、真实审计 sink 的实际行为。不得声称 R1 真实测试通过。