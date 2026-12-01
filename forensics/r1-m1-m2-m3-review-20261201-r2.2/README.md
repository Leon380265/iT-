# R1 M1/M2/M3 审查交付包（R2.2，2026-12-02）

> 可独立审查的候选修正包，不是已批准的生产补丁，不是 R1 真实测试通过证明。
> R2.2 基线：R2.1 最终 commit `78f93fc775c776f7ab7a4d4cd0160d5f869d459d`。
> R2.2 只处理两处：Lifecycle 成功组件的注册窗口必须封闭；M1 安装失败回滚状态必须真实反映 disposer 解除结果。
> 只修改独立候选源码、离线测试、审查文档和证据；不修改生产源码/配置/prompt/记忆，不启动 DSH/小鱼/任何测试 agent，不执行真实 `bridge_context`/`organ_memory_v2_*`，不重跑 R1，不部署，不运行 TLS 上传脚本。

## 先看哪里

1. `REVISION_20261202_R2.2.md`：两处修正、状态机、测试矩阵、代码审查结论。
2. `UNRESOLVED_20261202_R2.2.md`：仍未解决/未真实验证项、不能声称的事。
3. `REVIEW_CHECKLIST_R2.2.md`：逐项接受/不接受清单。
4. `VERIFICATION_STATUS_R2.2.md`：哪些已离线验证、哪些没有。
5. 新版源码：`candidates/` 10 个 TS；R2.2 实际变更 5 个。
6. R2.2 diff：`diff-v5/` 5 个 patch；R2.1 基线 5 个变更文件：`history/v4/`。
7. 原始输出：`evidence/r2.2/`（5 个测试 stdout + 3 个 tsc stdout/空输出 + 退出码记录）。

## 本包内容

| 文件 | 内容 | 状态 |
|---|---|---|
| `REVISION_20261202_R2.2.md` | R2.2 两处修正、状态机、测试结果 | 新版 |
| `UNRESOLVED_20261202_R2.2.md` | 未解决问题、真实 DSH 未验证项 | 新版 |
| `REVIEW_CHECKLIST_R2.2.md` | R2.2 审查清单 A/B/C/D | 新版 |
| `VERIFICATION_STATUS_R2.2.md` | R2.2 验证状态 | 新版 |
| `BASELINE_R2.1_FILES.csv` | 修改前 R2.1 原始文件的路径/大小/行数/MD5/SHA256，及与 `history/v4` 的逐字节一致性 | 修改前记录 |
| `history/v4/*.ts` | R2.1 的 5 个变更文件基线 | 基线保留 |
| `candidates/r1-test-constants.ts` | 资源状态/回滚状态类型；向后兼容的 optional 字段 | R2.2 源码 |
| `candidates/m1-test-tool-allowlist.ts` | 资源级 disposer 证据、失败/未知状态、逆序回滚、完整 `rollbackErrors` | R2.2 源码 |
| `candidates/m1-test-tool-allowlist.test.ts` | M1 主测试 24 例（R2.1 16 + R2.2 8） | 已运行，exit 0 |
| `candidates/r1-test-harness-lifecycle.ts` | owner 生命周期状态、注册窗口同步关闭、旧回调拒绝 | R2.2 源码 |
| `candidates/r1-test-harness-lifecycle.test.ts` | Lifecycle 24 例（R2.1 16 + R2.2 8） | 已运行，exit 0 |
| `candidates/m1-test-identity-is-seeded.test.ts` | M1 isSeeded 专项 6 例 | 已运行，exit 0 |
| `candidates/m2-test-authorization-prompt.ts/.test.ts` | M2 精确 prompt hash（冻结） | 6 例通过 |
| `candidates/m3-test-session-audit.ts/.test.ts` | M3 error OR/配对/审计（冻结） | 18 例通过 |
| `diff-v5/*.patch` | R2.2 相对 `history/v4` 的 5 个 unified diff | 新版 |
| `evidence/r2.2/*.txt` | 测试 stdout；tsc 无输出时为空文件，退出码见 `EXIT_CODES.txt` | 原始输出 |
| `tooling/src/*` | 与 `candidates/` 同步的源码/测试副本 | 本轮同步 |
| `hashes.txt` | R2.2 最终交付集字节数/行数/MD5/SHA256 | 已更新 |

R2、R2.1 的 GitHub 目录与 commit 保留，本包不覆盖；旧报告不在本包重复，按 commit 读取。

## 一句话结论

**M1：** 每个资源有独立状态；disposer 成功才标记 `disposed`/inactive，抛异常或返回显式失败结果标记 `dispose_failed`，disposer 不可用标记 `dispose_unknown`；状态字段、资源名、操作阶段、错误类别和完整 `rollbackErrors` 一起保留；一个 disposer 失败不跳过其余 cleanup。
**Lifecycle：** 每个 owner 有 `installing`/`installed`/`failed`/`disposed`/`dispose_failed`；只有 `installing` 接受登记；完整 disposer 校验通过后同步转交 pending partial 并关闭注册入口；成功转交、失败、已 disposed 后的旧回调都明确拒绝；拒绝发生在入队前，不污染其他 owner 队列。
**边界：** fake/离线通过不等于真实 DSH 通过；真实 disposer 是否同步、是否完整覆盖资源、真实 `tools/change` 订阅语义仍未验证。详见 `UNRESOLVED_20261202_R2.2.md`。

## 本包不是什么

- 不是已批准的生产修复；
- 不是 R1 专项测试通过证明；
- 不是生产源码提交；
- 不是可直接复制到生产 profile 的配置；
- 不是真实 DSH/真实 agent/真实记忆的验证。
