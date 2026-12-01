# R1 M1/M2/M3 审查交付包（R2.1，2026-12-02）

> 可独立审查的候选交付包，不是已批准生产补丁，不是 R1 测试通过证明。  
> R2.1 基线：R2 最终 commit `f04c82cd204108b0c6cc6df886270b84621fda6a`。  
> R2.1 只修两处：M1 `tools/change` 监听器必须强制安装并 fail closed；Lifecycle 防止 partial cleanup 与完整 disposer 重复执行。  
> 只修改独立候选源码、离线测试、审查文档和证据；不修改生产源码/配置/prompt/记忆，不启动测试 agent，不执行真实 `bridge_context`/`organ_memory_v2_*`，不重跑 R1，不部署。  
> R2.1 新 commit SHA 由交付回执给出；本文件不预写。

## 先看哪里

1. **`REVISION_20261202_R2.1.md`**：R2.1 两处修正、测试矩阵、限制。
2. **`UNRESOLVED_20261202_R2.1.md`**：仍未解决/未真实验证项、不能声称的事。
3. **`REVIEW_CHECKLIST_R2.1.md`**：逐项接受/不接受清单。
4. **`VERIFICATION_STATUS_R2.1.md`**：哪些已离线验证、哪些没有。
5. 新版源码：`candidates/` 10 个 TS；R2.1 实际变更 4 个。
6. R2.1 diff：`diff-v4/`；R2 基线 4 个变更文件：`history/v3/`；第一轮基线：`history/v2/`；旧基线：`history/v1/`。
7. 原始输出：`evidence/r2.1/`（5 个测试 stdout + 3 个 tsc stdout）；R2 证据仍在 `evidence/r2/`。

## 本包内容

| 文件 | 内容 | 状态 |
|---|---|---|
| `REVISION_20261202_R2.1.md` | R2.1 两处修正、lifecycle 所有权/转交、测试结果 | 新版 |
| `UNRESOLVED_20261202_R2.1.md` | 未解决问题、真实 DSH 未验证项 | 新版 |
| `REVIEW_CHECKLIST_R2.1.md` | R2.1 审查清单 A/B/C/D | 新版 |
| `VERIFICATION_STATUS_R2.1.md` | R2.1 验证状态 | 新版 |
| `history/v1/*.ts` | 旧基线 `ee175...` 源码/测试 + 旧 hashes | 旧版保留 |
| `history/v2/*.ts` | 第一轮 `739e...` 源码/测试 + hashes | 旧版保留 |
| `history/v3/*.ts` | R2 `f04c...` 的 4 个变更文件基线 | R2.1 基线 |
| `candidates/m1-test-tool-allowlist.ts` | 强制 `agentCtx.on`、订阅/disposer 校验、cleanup 显式失败 | R2.1 源码 |
| `candidates/m1-test-tool-allowlist.test.ts` | M1 主测试 16 例（原 9 + 新 7） | 已运行，exit 0 |
| `candidates/r1-test-harness-lifecycle.ts` | owner 归属、partial transfer、pending-only、完整 disposer 逆序、计数/去重 | R2.1 源码 |
| `candidates/r1-test-harness-lifecycle.test.ts` | Lifecycle 16 例（原 10 + 新 6） | 已运行，exit 0 |
| `candidates/m1-test-identity-is-seeded.test.ts` | M1 isSeeded 专项 6 例 | 已运行，exit 0 |
| `candidates/m2-test-authorization-prompt.ts/.test.ts` | M2 精确 prompt hash（冻结） | 6 例通过 |
| `candidates/m3-test-session-audit.ts/.test.ts` | M3 error OR/配对/审计（冻结） | 18 例通过 |
| `diff-v4/*.patch` | R2.1 相对 `history/v3` 的 4 个 unified diff | 新版 |
| `evidence/r2.1/r21-*.txt` | 5 个测试 stdout + 3 个 tsc stdout | 原始输出 |
| `tooling/src/*` | 与 `candidates/` 同步的源码/测试副本 | 本轮同步 |
| `hashes.txt` | R2.1 最终交付集字节数/行数/MD5/SHA256 | 已更新 |

旧版报告 `A_DSH_RESTRICT_API_EVIDENCE.md`、`B/C/D` 保留；R2.1 以本文件与 `REVISION_20261202_R2.1.md` 为准。

## 一句话结论

**M1：** 安装前强制要求 `agentCtx.on` 可调用；订阅抛异常、返回非函数、缺失/非函数均直接拒绝并回滚 guard/restrict；cleanup 必须释放 listener 且 disposer 失败判失败。M1 isSeeded 严格检查、同对象公开 API 边界未改。  
**M2：** 安装后与最终 `system/message` 仍做完整文本/位置/精确 SHA256 比对，未放宽。  
**M3：** 继续采用 OR 错误语义；`isError=true` 或有效 `data.error` 即错误；只有两者都明确无错误才成功；freeze 未改。  
**Lifecycle：** 每个 partial 绑定 owner；成功组件的 partial 在返回完整 disposer 后标记 `transferred`，后续失败不再执行；只执行失败组件的 pending partial；已成功组件完整 disposer 逆序；每个 cleanup id 有执行计数，重复 id 拒绝；正常 teardown 仍 M1→M2→M3 finish→M3 dispose。  
**边界：** fake/离线通过不等于真实 DSH 通过；真实 `on/off`、真实 restrict 过滤、完整 disposer 资源覆盖仍未验证。详见 `UNRESOLVED_20261202_R2.1.md`。

## 本包不是什么

- 不是已批准的生产修复；
- 不是 R1 专项测试通过证明；
- 不是“QQ 唯一权威记忆源”的决定；
- 不是生产源码提交；
- 不是可直接复制到生产 profile 的配置；
- 不是真实 DSH/真实 agent/真实记忆的验证。
