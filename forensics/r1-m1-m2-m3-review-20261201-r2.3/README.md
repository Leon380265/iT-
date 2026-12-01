# R1 M1/M2/M3 审查交付包（R2.3，2026-12-02）

> 可独立审查的候选修正包，不是已批准的生产补丁，不是 R1 真实测试通过证明。
> R2.3 基线：R2.2 最终 commit `bf4d0213fec1a62040577fd4ee57f2c4f4c07f34`。
> R2.3 只处理两件事：M1 安装阶段资源 Active 必须保守；M1 释放必须正确处理同步与异步 disposer。
> 只修改独立候选源码、离线测试、审查文档和证据；不修改生产源码/配置/prompt/记忆，不启动 DSH/小鱼/任何测试 agent，不执行真实 `bridge_context`/`organ_memory_v2_*`，不重跑 R1，不部署，不运行 TLS 上传脚本或历史上传工具。

## 先看哪里

1. `REVISION_20261202_R2.3.md`：两处修正、状态语义、DSH 证据、测试矩阵、审查结论。
2. `UNRESOLVED_20261202_R2.3.md`：仍未解决/未真实验证项、不能声称的事。
3. `REVIEW_CHECKLIST_R2.3.md`：逐项接受/不接受清单。
4. `VERIFICATION_STATUS_R2.3.md`：哪些已离线验证、哪些没有。
5. `DSH_DISPOSER_EVIDENCE_R2.3.md`：`restrict`、`guard`、`agentCtx.on` 的公开类型与已安装源码证据。
6. 新版源码：`candidates/` 10 个 TS；R2.3 实际变更 3 个。
7. R2.3 diff：`diff-r2.3/` 3 个 patch；R2.2 基线 3 个变更文件：`history/r2.2/`。
8. 原始输出：`evidence/r2.3/`（5 个测试 stdout + 3 个 tsc stdout/空输出 + 退出码记录）。

## 本包内容

| 文件 | 内容 | 状态 |
|---|---|---|
| `REVISION_20261202_R2.3.md` | R2.3 两处修正、状态机、DSH 证据、测试结果 | 新版 |
| `UNRESOLVED_20261202_R2.3.md` | 未解决问题、真实 DSH 未验证项 | 新版 |
| `REVIEW_CHECKLIST_R2.3.md` | R2.3 审查清单 A/B/C/D | 新版 |
| `VERIFICATION_STATUS_R2.3.md` | R2.3 验证状态 | 新版 |
| `DSH_DISPOSER_EVIDENCE_R2.3.md` | 公开类型声明 + 已安装源码的 disposer 契约证据 | 新版 |
| `BACKUP_BEFORE_EDIT_R2.3.csv` | 修改前 3 个文件的路径/字节/行数/MD5/SHA256/逐字节验证 | 修改前记录 |
| `history/r2.2/*.ts` | R2.2 的 3 个变更文件基线 | 基线保留 |
| `history/r2.2/archive/` | R2.2 旧文档/旧证据/旧 diff，仅作历史，不代表 R2.3 | 历史归档 |
| `candidates/r1-test-constants.ts` | 资源状态/回滚状态类型；补充 Active 语义注释 | R2.3 源码 |
| `candidates/m1-test-tool-allowlist.ts` | 安装即 Active=true；同步/异步 disposer；失败/未知保持 Active；完整回滚记录 | R2.3 源码 |
| `candidates/m1-test-tool-allowlist.test.ts` | M1 主测试 36 例（R2.2 24 + R2.3 12） | 已运行，exit 0 |
| `candidates/r1-test-harness-lifecycle.ts` | owner 生命周期状态、注册窗口同步关闭、旧回调拒绝 | R2.2 源码（回归） |
| `candidates/r1-test-harness-lifecycle.test.ts` | Lifecycle 24 例（R2.1 16 + R2.2 8） | 已运行，exit 0 |
| `candidates/m1-test-identity-is-seeded.test.ts` | M1 isSeeded 专项 6 例 | 已运行，exit 0 |
| `candidates/m2-test-authorization-prompt.ts/.test.ts` | M2 精确 prompt hash（冻结） | 6 例通过 |
| `candidates/m3-test-session-audit.ts/.test.ts` | M3 error OR/配对/审计（冻结） | 18 例通过 |
| `diff-r2.3/*.patch` | R2.3 相对 R2.2 的 3 个 unified diff | 新版 |
| `evidence/r2.3/*.txt` | 测试 stdout；tsc 无输出时为空文件，退出码见 `EXIT_CODES.txt` | 原始输出 |
| `tooling/src/*` | 与 `candidates/` 同步的源码/测试副本 | 本轮同步 |
| `hashes.txt` | R2.3 最终交付集字节数/行数/MD5/SHA256 | 已更新 |

R2、R2.1、R2.2 的 GitHub 目录与 commit 保留，本包不覆盖；旧报告按各自 commit 读取。

## 一句话结论

**修正 A：** 资源从 `installing` 开始 Active=true；只有 `not_attempted` 和确认 `disposed` 才 Active=false；`dispose_failed`、`dispose_unknown`、安装中断/不确定时保持 Active=true。`state.active` 只表示整体授权失败/结束，不代替资源级状态。
**修正 B：** `disposeResource` 支持同步返回、Promise resolve、Promise reject、异步显式失败和缺失/非函数 disposer；异步未完成时保持 `disposing`/Active；listener→guard→restriction 顺序保留；一个失败继续清理其余资源；正常 dispose 与安装失败 rollback 都 await；重复 dispose 复用同一个 Promise。
**边界：** fake/离线通过不等于真实 DSH 通过；真实 disposer 是否同步、`agentCtx.on` 运行时返回形状、真实 `tools/change` 订阅语义仍未验证。详见 `UNRESOLVED_20261202_R2.3.md`。

## 本包不是什么

- 不是已批准的生产修复；
- 不是 R1 专项测试通过证明；
- 不是生产源码提交；
- 不是可直接复制到生产 profile 的配置；
- 不是真实 DSH/真实 agent/真实记忆的验证。
