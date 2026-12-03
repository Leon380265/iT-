# R9 生产部署前只读取证与部署准备

**阶段结论：NO-GO / BLOCKED。** 本阶段没有执行部署、没有启停服务、没有修改生产文件、没有读写真实 memory-hub/features.json/人格/会话/记忆数据。

## 候选来源

- 第九轮固定提交：`e338472249cda9c745162cc430ad53bf7578a7df`
- 候选目录：`D:\iT\dsh-recall-readonly-round9-patch-20261203`
- 本阶段只允许的部署组合：`index.js` + `console.html`，两者必须同批审查、同批替换，不能只换其中一个。

## 固定值

| 角色 | 文件 | 字节 | SHA256 |
|---|---|---:|---|
| 生产 | `index.js` | 978,578 | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` |
| 生产 | `console.html` | 615,903 | `EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126` |
| 生产 | `settings.json` | 12,868 | `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B` |
| 候选 | `index.js` | 981,561 | `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862` |
| 候选 | `console.html` | 630,095 | `25175210BE548DB24E816E3DAEB9A54436BA208A4CCC5CC3B39AD6B949001B88` |

## 核心结论

1. 生产三文件当前值与历史基线一致，未发现生产文件被替换或哈希漂移。
2. 候选 `index.js` 与生产 `index.js` 差异为 166 insertions / 28 deletions；候选 `console.html` 为 225 insertions / 7 deletions。
3. 候选 `index.js` 的 117 个 `./` 本地 import 路径全部存在；但生产 `local-persona-state.js` 与候选证据副本不一致：生产 5,223 B / `DAE3...`，候选证据 6,246 B / `D92A...`。
4. 候选 `index.js` 的新 `localCurrentPersonaState` 依赖 `sharedPersonaOutfit` 的 R7 明确换装语义；生产旧版 `local-persona-state.js` 没有 `explicitOutfitRequest`，候选离线测试使用的是证据副本，不是生产版本。因此只部署两个文件无法保证生产运行语义与测试一致。这是 **BLK-01**。
5. 服务侧需要区分：DSH 主进程为 PID `30288`，宿主/Web 为 PID `31476`，监听 `55003/54998/19483`（HEAD 均返回 401）；`8787` 是 `digital-life-core` 的只读数据桥（PID `43824`，`node server/bridge.mjs`），不是 `dsh-im-bridge` 插件本身。未来部署需要经批准后重启 DSH，而不是只重启 8787。
6. 生产插件实际通过符号链接加载：`D:\iT\dsh-home\profiles\desktop\node_modules\dsh-im-bridge -> D:\iT\dsh-im-bridge`，链接内三文件哈希与生产源一致。
7. 备份副本已设置 ReadOnly，模拟恢复三文件哈希全部一致；`settings.json` 原始内容不进入 GitHub/zip 交付包，只保留哈希记录。

## 交付物

| 文件 | 用途 |
|---|---|
| `reports/PREDEPLOY_READONLY_AUDIT.md` | 只读审计总报告 |
| `reports/CANDIDATE_VS_PRODUCTION.csv` | 候选/生产逐文件对比 |
| `reports/DEPLOYMENT_MANIFEST.csv` | 精确部署文件清单 |
| `reports/DEPENDENCY_AUDIT.csv` | 依赖/路由/运行时服务核验 |
| `reports/BACKUP_VERIFICATION.csv` | 备份只读与模拟恢复记录 |
| `reports/SERVICE_STATE.md` | 服务状态证据 |
| `reports/DEPLOYMENT_BLOCKERS.md` | 阻塞项与 NO-GO 判据 |
| `reports/ROLLBACK_PLAN.md` | 回滚方案 |
| `reports/DEPLOYMENT_RUNBOOK.md` | 未来受控部署手册 |
| `scripts/DEPLOY.ps1` | 默认拒绝执行、需显式确认的部署脚本 |
| `scripts/ROLLBACK.ps1` | 默认拒绝执行、需显式确认的回滚脚本 |
| `SHA256SUMS.txt` | 交付包完整哈希清单 |
| `production-snapshot/` | 三份生产快照（settings 仅本地，不入包） |
| `candidate/` | 两份候选副本 |

## 明确未做

- 未修改生产 `index.js` / `console.html` / `settings.json`。
- 未启停 DSH、8787、Vite 或任何插件。
- 未读写真实 `features.json`、memory-hub、人格、会话、记忆索引、生活状态、情绪/表达状态。
- 未运行 `DEPLOY.ps1` / `ROLLBACK.ps1`。
- 未把 `settings.json` 原文上传 GitHub 或打进 zip。

**下一步：等待龙娘独立审查 BLK-01 并给出书面处理决定；在决定前不部署。**
