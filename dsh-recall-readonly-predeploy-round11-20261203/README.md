# 第十一阶段三文件部署候选审查包

- 阶段：三文件部署候选修订与独立审查准备
- 日期：2026-12-03
- 结论：**REVIEW-GO / DEPLOY-NO-GO**
- 性质：只读核验与审查材料；不是生产部署授权

## 包含内容

- `candidate/`：三份候选
  - `index.js`：981,561 B，`AFF1C5E6...`
  - `console.html`：630,095 B，`25175210...`
  - `local-persona-state.js`：6,246 B，`D92A7686...`
- `production-snapshot/`：部署前生产快照三份，只读，哈希与生产基线一致
- `reports/`：审计报告、diff、清单、ACL 审计、备份核验、部署/回滚预案、阻塞项
- `scripts/`：`DEPLOY.ps1`、`ROLLBACK.ps1`（默认拒绝执行，本阶段未运行）
- `tests/`：BLK-01 模块解析、分类器矩阵、103 项回归结果、ACL/服务原始证据

## 关键结论

1. 三文件必须作为一个不可分割部署单元；只部署 `index.js` + `console.html` 会继续加载生产旧版 `local-persona-state.js`，BLK-01 不闭合。
2. 三文件组合运行 103 项离线回归：103/103 通过，failed=0，连续 3 次 exit 0。
3. 生产/候选 `index.js` 的 129 条静态 import 与 10 条动态 import 完全一致；不需要第四个生产文件。
4. 三份生产快照已设只读，哈希一致，模拟恢复一致；`settings.json` 未修改。
5. 当前 DSH 仍在运行；部署脚本会拒绝执行。`8787` 是只读 bridge，不是插件重载入口。
6. ACL 存在高风险：`D:\` 的 `Authenticated Users Modify` 继承到三文件；生产前需收紧或书面接受。
7. 未修改任何生产文件、ACL、`settings.json`、六开关；未启停服务；未执行部署/回滚。

## 入口文档

- 完整审计：`reports/PREDEPLOY_READONLY_AUDIT.md`
- 阻塞项：`reports/DEPLOYMENT_BLOCKERS.md`
- ACL：`reports/ACL_SECURITY_AUDIT.md`
- 部署预案：`reports/DEPLOYMENT_RUNBOOK.md`
- 回滚预案：`reports/ROLLBACK_PLAN.md`
- 部署清单：`reports/DEPLOYMENT_MANIFEST.csv`
- 依赖审计：`reports/DEPENDENCY_AUDIT.csv`
- 备份核验：`reports/BACKUP_VERIFICATION.csv`
- 文件哈希：`SHA256SUMS.txt`
- GitHub 审查目录：`https://github.com/Leon380265/iT-/tree/main/dsh-recall-readonly-predeploy-round11-20261203`

## 明确不做

- 不部署、不回滚、不运行脚本。
- 不修改生产文件、ACL、`settings.json`、六开关。
- 不启停 DSH、launcher、panel、bridge 或 8787。
- 不读写真实消息、记忆、人格、会话、生活数据。
