# 第十二阶段：第十一阶段审查包补充与独立复核材料

- 阶段性质：只读取证、源码核对、脚本静态审查、证据整理；不部署、不启停服务、不修改生产文件。
- 审查主机：`SK-20260803JBVI`，Windows 本机。
- 审查时间：2026-12-03（宿主本地时钟 UTC+8；用户当前时区 UTC+7）。
- 本机审查目录：`D:\iT\dsh-recall-readonly-round12-review-20261203`
- 生产插件目录：`D:\iT\dsh-im-bridge`
- 生产配置：`D:\iT\dsh-home\im-bridge\settings.json`（本阶段未读取正文、未修改）

## 结论摘要

| 项目 | 结论 | 说明 |
|---|---|---|
| A. 第十一阶段审查材料完整性 | **FAIL** | 固定审查 commit 下目录共 37 个文件；`SERVICE_STATE.md`、`RAW_READBACK.csv` 不在该 commit 的 GitHub 目录中。其余指定主体、候选、diff、测试报告均在。 |
| B. 三文件候选源码审查 | **PASS（静态/离线）** | 三份候选哈希与固定值一致；import/export 兼容；全部调用点已列；ESM 解析与符号链接路径已核对；103/103 离线测试通过；不需要第四个生产文件。真实宿主认证运行未验证，另列。 |
| C. 部署及回滚脚本安全性 | **FAIL** | 直接 `Copy-Item` 覆盖、非原子替换；无持久化事务日志；断电/强杀不能识别部分成功；`ROLLBACK.ps1` 拒绝部分部署状态而不能处理。基线/候选哈希、备份校验、catch 恢复等部分为 PASS。 |
| D. ACL 风险及最小权限方案 | **FAIL** | `D:\` 的 `Authenticated Users` `Modify` 继承到三份生产文件；普通已认证本机账户可改。最小权限方案已提出，但本阶段未实施，现状风险未收敛。 |
| E. 是否具备进入部署审批阶段的条件 | **NO** | A、C、D 未通过；真实宿主 `connection.requestRejection` 认证路径未验证。只能提交独立复核，不授权部署。 |

## 第十一阶段 GitHub 入口

- 仓库：`Leon380265/iT-`
- 分支：`main`
- 固定审查 commit：`ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a`
- 内容提交 commit：`3cb1fb665201eccc81a77e6b2b68c3269e9f29ee`
- 第十二阶段写入前的当前 HEAD：`ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a`
- 固定目录 URL：`https://github.com/Leon380265/iT-/tree/ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a/dsh-recall-readonly-predeploy-round11-20261203`
- 目录文件数：37
- 37 个文件完整清单：`evidence/STAGE11_GITHUB_FILE_LIST.txt`
- 指定交付文件逐项状态：`evidence/STAGE11_REQUIRED_FILE_STATUS.csv`

`3cb1fb...` 与 `ac9ef2d...` 都包含 37 个文件；`ac9ef2d...` 是 `3cb1fb...` 的后续报告/校验刷新提交，二者是父子关系。固定审查入口使用 `ac9ef2d...`。

### 指定文件是否已上传

已在固定 commit `ac9ef2d...` 中：

- `PREDEPLOY_READONLY_AUDIT.md`
- `DEPLOYMENT_BLOCKERS.md`
- `ACL_SECURITY_AUDIT.md`
- `DEPLOYMENT_MANIFEST.csv`
- `DEPENDENCY_AUDIT.csv`
- `BACKUP_VERIFICATION.csv`
- `ROLLBACK_PLAN.md`
- `DEPLOYMENT_RUNBOOK.md`
- `DEPLOY.ps1`
- `ROLLBACK.ps1`
- `SHA256SUMS.txt`
- 三份候选源码、三份 diff、测试结果、BLK-01 证据、ACL/SERVICE 原始证据

**不在固定 commit `ac9ef2d...` 中：**

- `SERVICE_STATE.md`
- `RAW_READBACK.csv`

因此，第十一阶段“全部文件均已上传”的答案是 **NO**。本目录提供第十二阶段当前 `SERVICE_STATE.md` 与本地第十一阶段回读副本，但不伪造为已存在于第十一阶段固定 commit。

## 本目录结构

```text
D:\iT\dsh-recall-readonly-round12-review-20261203\
├─ README.md
├─ .gitattributes
├─ SHA256SUMS.txt
├─ FILE_MANIFEST.csv
├─ RAW_READBACK.csv
├─ reports\
│  ├─ SOURCE_INTERFACE_AUDIT.md
│  ├─ DEPLOY_SCRIPT_AUDIT.md
│  ├─ ACL_INHERITANCE_AUDIT.md
│  ├─ EXPLICIT_OUTFIT_REQUEST_AUDIT.md
│  ├─ CONNECTION_AUTH_AUDIT.md
│  ├─ DEPLOYMENT_BLOCKERS.md
│  ├─ EVIDENCE_INDEX.md
│  └─ SERVICE_STATE.md
├─ diffs\
│  ├─ INDEX_DIFF.txt
│  ├─ CONSOLE_DIFF.txt
│  └─ LOCAL_PERSONA_STATE_DIFF.txt
├─ tests\
│  ├─ explicit_outfit_matrix.mjs
│  ├─ EXPLICIT_OUTFIT_MATRIX.json
│  ├─ EXPLICIT_OUTFIT_MATRIX.csv
│  └─ EXPLICIT_OUTFIT_MATRIX.err.txt
└─ evidence\
   ├─ ACL_RAW.txt
   ├─ SERVICE_STATE_RAW.txt
   ├─ SCRIPT_STATIC_SCAN.txt
   ├─ SOURCE_EXCERPTS.txt
   ├─ CALL_SITES.csv
   ├─ MANIFEST_RAW.csv
   ├─ BLK01_MODULE_RESOLUTION.txt
   ├─ BLK01_SUMMARY.txt
   ├─ BLK01_CLASSIFIER_MATRIX_round11.csv
   ├─ DEPENDENCY_AUDIT.csv
   ├─ CANDIDATE_VS_PRODUCTION.csv
   ├─ ROUND11_RESULTS.json
   ├─ ROUND11_RESULTS.csv
   ├─ ROUND11_LOCAL_RAW_READBACK.csv
   ├─ SCRIPT_PARSE_CHECK_round11.csv
   ├─ SECURITY_SCAN.txt
   ├─ STAGE11_GITHUB_FILE_LIST.txt
   └─ STAGE11_REQUIRED_FILE_STATUS.csv
```

## 固定候选值

| 文件 | 字节 | SHA256 |
|---|---:|---|
| `index.js` | 981,561 | `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862` |
| `console.html` | 630,095 | `25175210BE548DB24E816E3DAEB9A54436BA208A4CCC5CC3B39AD6B949001B88` |
| `local-persona-state.js` | 6,246 | `D92A76866DAE624AF5585A9971A18990935BF0C90F1D8B3976F0E46B35E7BCD43` |

三份候选的实际本机路径见 `evidence/MANIFEST_RAW.csv`；与第十一阶段候选副本逐字节一致。

## 边界声明

- 未修改生产文件、候选源码、`settings.json`、ACL、记忆数据或生产配置。
- 未启停 DSH、launcher、8787 或其他服务。
- 未执行 `DEPLOY.ps1`、`ROLLBACK.ps1`，未运行生产装配器。
- 未向生产接口发送请求，未读取真实记忆正文、会话内容或人格数据。
- 本阶段不授权部署；即使静态审查通过，也只能提交龙娘独立复核。
