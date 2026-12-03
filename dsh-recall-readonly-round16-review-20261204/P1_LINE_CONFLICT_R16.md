# P1_LINE_CONFLICT_R16（固定 Raw 行号口径再确认）

生成时间：2026-12-04（Asia/Shanghai）
性质：只读复核；不改历史文件。

## 0. 结论

| 项 | 值 |
|---|---|
| 固定 commit | `ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a` |
| 固定候选 | `dsh-recall-readonly-predeploy-round11-20261203/candidate/index.js` |
| 字节 | 981,561 |
| SHA256 | `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862` |
| Git blob | `4cfceedd3f7bbea7961449b2d6ee48f3c75e3c8e` |

## 1. 唯一有效行号

| 语义 | 固定 Raw 行号 |
|---|---|
| `localCurrentPersonaState` | `6193` |
| `personaStateId` | `6195` |
| `sharedPersonaOutfit` | `6216` |
| `rejectFeatureRequest` | `9099` |
| `ctx.connection` | `9100` |
| `requestRejection(req)` | `9110` |
| features 主路由认证 | `9136` |
| 子路由认证 | `9142` |

## 2. 禁止再用

| 行号 | 实际内容 | 结论 |
|---|---|---|
| `6155` | `localPersonaReferenceDiagnostics` 内部返回语句 | 不能作为 `localCurrentPersonaState` 锚点 |
| `9048` | `}` | 不能作为 `rejectFeatureRequest` 锚点 |
| `6157` | 非目标语句 | 不能作为 `personaStateId` 锚点 |
| `6178` | 非目标语句 | 不能作为 `sharedPersonaOutfit` 锚点 |
| `9049` | 非目标语句 | 不能作为 `ctx.connection` 锚点 |
| `9059` | 非目标语句 | 不能作为 `requestRejection` 锚点 |
| `9085` | 非目标语句 | 不能作为 features 主路由锚点 |
| `9091` | 非目标语句 | 不能作为子路由锚点 |

## 3. 说明

- 本阶段沿用第十四阶段固定 Raw 行号结论；不再把附件中的 `6155/9048` 当作事实或补丁锚点。
- 历史第十五阶段 `P1_LINE_CONFLICT.md` 仍保留冲突说明；本文件只是在第十六阶段交付中再确认口径，不修改历史文件。
- 任何后续补丁/测试若引用行号，必须先按固定 commit 的 Git blob/字节/SHA256 重新核对；不得凭附件数字机械改写。

## 4. 证据

- `evidence/SOURCE_VERSION_PROOF.txt`
- `round14/P1_LINE_CONFLICT.md`（历史）
- 本阶段未读 settings 正文，未读真实记忆/会话。
