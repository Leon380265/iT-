# P1_LINE_CONFLICT（第十五阶段仍保留的行号冲突）

## 0. 结论

| 项 | 结论 |
|---|---|
| 固定 Raw commit | `ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a` |
| 固定候选 `index.js` | 981,561 B / `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862` / Git blob `4cfceedd3f7bbea7961449b2d6ee48f3c75e3c8e` |
| 固定 Raw 实际行号 | `localCurrentPersonaState=6193`、`personaStateId=6195`、`sharedPersonaOutfit=6216`、`rejectFeatureRequest=9099`、`ctx.connection=9100`、`requestRejection(req)=9110`、主路由认证 `9136`、子路由认证 `9142` |
| 附件声称 | `6155/6157/6178/9048/9049/9059/9085/9091` |
| 本机能否复现附件数字 | **否**；没有 `index.js` 同时满足 6155 与 9048 |
| 固定 Raw 6155 实际内容 | `localPersonaReferenceDiagnostics` 内部的 `return` 语句 |
| 固定 Raw 9048 实际内容 | `}` |
| 本阶段处理 | **不把 6155/9048 写成事实；不覆盖第十四阶段结论；保留 P1** |

## 1. 为什么不是简单的 1 行偏移

| 解释 | 验证 | 是否成立 |
|---|---|---|
| 0-based / 1-based | 只差 1 行，不可能差 38/51 | 否 |
| CRLF/LF | 固定 Raw CRLF=12,432、LF=12,432、bare CR=0 | 否 |
| BOM/编码 | 只能解释 1 行级差异 | 否 |
| 生产版行号 | 生产 `localCurrentPersonaState=6191`，且没有 `rejectFeatureRequest` | 否 |
| 其他候选版本 | round9/round11/stage10/旧 Git 候选均为 6193/9099 | 否 |
| 统一文件头裁剪 | 两段偏移不一致（-38 / -51） | 否 |

## 2. 需要对方提供什么

若龙娘确实在另一份“固定 Raw”上看到 6155/9048，需要提供：

1. 该源码的 commit SHA；
2. 该文件的 SHA256；
3. 该文件的字节数；
4. 该函数起点的带行号原文（至少 5 行上下文）。

在拿到这些之前，本阶段仍以 `ac9ef2d` / `AFF1C5...C862` 为准，不把附件数字写成事实。

## 3. 对第十五阶段的影响

本阶段主题是持久性与 ACL，不是行号审计；P1 不阻塞 A-F 的设计结论，但会影响“后续部署代码以哪份源码为准”的装配校验：

- 候选哈希必须来自固定 commit；
- 如果附件使用的是另一份源码，三份候选哈希、stage 校验、部署脚本的期望值都要重新对齐；
- 在 P1 未决前，不允许把 6155/9048 作为生产补丁的行号锚点。
