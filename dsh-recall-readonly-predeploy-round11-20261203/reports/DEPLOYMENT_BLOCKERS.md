# 部署阻塞项与独立审查结论（第十一阶段）

## 1. 总结论

**独立审查结论：REVIEW-GO。** 三文件候选材料、diff、运行时依赖证据、103 项回归、ACL 审计、备份核验、部署/回滚脚本已齐备，可以提交龙娘独立审查。

**生产部署结论：NO-GO。** 本阶段仍不是生产部署授权；且存在授权、服务生命周期和 ACL 完整性三类未关闭事项。技术层面的 BLK-01 已由三文件组合闭合，但只对“三文件同时部署”成立。

| 结论项 | 状态 |
|---|---|
| 三文件候选提交独立审查 | GO |
| 三文件技术依赖闭合 | GO（仅三文件同时部署） |
| 生产部署 | NO-GO |
| 修改生产文件 / ACL / settings | 未执行 |
| 启停 DSH / launcher / bridge | 未执行 |
| 运行 DEPLOY/ROLLBACK 脚本 | 未执行 |

## 2. 阻塞项清单

| ID | 类型 | 状态 | 是否阻断生产部署 | 说明 / 处置 |
|---|---|---|---|---|
| BLK-01 | 运行时依赖 | CLOSED（仅三文件） | 否，前提是三文件同时部署 | 候选 `index.js` 的 `./local-persona-state.js` 必须解析到候选证据版；只部署 index/console 会加载生产旧版，R7 语义不成立。证据见 `DEPENDENCY_AUDIT.csv` 与 `BLK01_MODULE_RESOLUTION.txt`。 |
| AUTH-01 | 授权 | OPEN | 是 | 本阶段没有生产部署授权；必须由龙娘书面批准维护窗口、执行人、观察人与回滚决策人。 |
| ACL-01 | 安全完整性 | OPEN | 条件阻断 | `D:\` 的直接 ACE 允许 `Authenticated Users` 以 `Modify` 继承到三文件；任何已认证本机账户都能改生产插件。生产前应收紧 ACL，或由龙娘书面接受风险。 |
| OPS-01 | 服务生命周期 | OPEN | 是 | DSH 当前仍在运行；脚本会拒绝执行。必须由获授权服务负责人按既定生命周期停止/启动 DSH；`8787` 是只读 bridge，不是插件重载入口。 |
| REV-01 | 独立审查 | OPEN | 是 | 本文件所在阶段只是准备材料，龙娘尚未给出独立审查结论。 |
| ACC-01 | 部署后验收 | PLANNED | 否（部署前） | 登录、console、持久化语义、六开关、日志观察尚未执行；需在获授权部署后完成。 |
| SET-01 | 安全开关 | CLOSED | 否 | 六个开关当前均为有效 `false`；原始 `settings.json` 缺少这些键，运行时按默认/false 解析。见 `SAFETY_SWITCHES.csv`。 |
| BKP-01 | 备份 | CLOSED | 否 | 三份快照与生产基线哈希一致，已设只读，模拟恢复到临时目录后哈希一致。见 `BACKUP_VERIFICATION.csv`。 |
| DEP-01 | 第四文件 | CLOSED | 否 | 生产/候选 `index.js` 的 129 条静态 import 与 10 条动态 import 完全一致；除 `local-persona-state.js` 外没有新增依赖，不需要第四个生产文件。 |

## 3. BLK-01 闭合证据摘要

- 生产与候选 `index.js` 第 20 行 import 原文完全相同：
  `import {personaStateId,sharedPersonaOutfit,personaStateHint,alignOutfitReply} from './local-persona-state.js';`
- 生产/候选 `index.js` 都没有本地 `function sharedPersonaOutfit` 定义；真实定义在 `local-persona-state.js`。
- 生产 `index.js` 第 6202 行、候选第 6216 行调用 `sharedPersonaOutfit`。
- 生产 `local-persona-state.js` 第 24 行只有 `sharedPersonaOutfit`，没有 `explicitOutfitRequest`。
- 候选 `local-persona-state.js` 第 24 行新增 `explicitOutfitRequest`，第 38 行定义 `sharedPersonaOutfit`，第 45 行在 owner 分支调用 `explicitOutfitRequest`。
- 从生产目标目录解析 `./local-persona-state.js` 得到 `D:\iT\dsh-im-bridge\local-persona-state.js`，存在。
- 从候选包根解析得到 `D:\iT\dsh-recall-readonly-round9-patch-20261203\local-persona-state.js`，不存在；候选只在 `evidence\local-persona-state.js`。
- 生产导出 6 个，候选导出 7 个；生产导出是候选导出的子集，候选多出 `explicitOutfitRequest`，不破坏候选 index 所需 4 个导入。
- 103/103 离线测试通过，连续 3 次 exit 0；测试环境 `local-persona-state.js` 与候选字节一致。
- 分类器矩阵：4 个明确换装命令新旧均 `owner-request`；5 个问句/偏好/观看/状态旧版误判、候选正确；4 个假设/否定/评价两版均 `unknown`；`今天换了蓝色外套` 两版均 `unknown`。旧版 false positives=5，候选=0。

## 4. 仍需龙娘决定的事项

1. 是否批准进入生产部署窗口；若批准，指定服务生命周期执行人。
2. ACL-01：先收紧 `Authenticated Users Modify`，还是书面接受该风险。
3. 是否接受“三文件必须作为一个不可分割部署单元”；不接受则 BLK-01 重新成为阻断项。
4. 部署后观察期长度与回滚决策阈值。
5. 是否需要把 `settings.json` 中六个开关的“缺失即 false”改成显式 `false`。本轮按约束未改 settings；技术上缺失已等价 false，但显式化更利于审计。

## 5. 明确未做

- 未修改 `D:\iT\dsh-im-bridge\index.js`、`console.html`、`local-persona-state.js`。
- 未修改 `D:\iT\dsh-home\im-bridge\settings.json`。
- 未修改任何 ACL、Owner、Group、继承标志。
- 未启停 DSH、launcher、panel、digital-life-core bridge 或 8787。
- 未运行 `DEPLOY.ps1` / `ROLLBACK.ps1`。
- 未读取真实消息、记忆、人格、会话或生活数据；只读取文件哈希、大小、时间、ACL 元数据和必要源码行。
