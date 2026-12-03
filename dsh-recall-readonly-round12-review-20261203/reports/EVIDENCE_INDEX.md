# EVIDENCE_INDEX（第十二阶段证据索引）

## 1. 固定入口

| 证据 | 内容 |
|---|---|
| 仓库 | `Leon380265/iT-`，`main` |
| 固定审查 commit | `ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a` |
| 内容提交 commit | `3cb1fb665201eccc81a77e6b2b68c3269e9f29ee` |
| 固定目录 URL | `https://github.com/Leon380265/iT-/tree/ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a/dsh-recall-readonly-predeploy-round11-20261203` |
| 第十一阶段 37 文件清单 | `evidence/STAGE11_GITHUB_FILE_LIST.txt` |
| 指定文件上传状态 | `evidence/STAGE11_REQUIRED_FILE_STATUS.csv` |

## 2. 第十一阶段 Raw 回读

本机副本 `evidence/ROUND11_LOCAL_RAW_READBACK.csv`：

- 37 行数据；37/37 `match=True`；0 false。
- 说明：这是第十一阶段本地生成的 37 文件回读记录；该 CSV 本身**不在** `ac9ef2d` 的 GitHub 目录中，不能把“本地 37/37”误写成“第十一阶段目录含该回读文件”。

固定 commit 的目录文件数：37。`SERVICE_STATE.md`、`RAW_READBACK.csv` 不在该 commit。

## 3. 三份候选与 diff

| 证据 | 本机文件 | SHA256 |
|---|---|---|
| 候选 `index.js` | `D:\iT\dsh-recall-readonly-round9-patch-20261203\index.js` | `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862` |
| 候选 `console.html` | `D:\iT\dsh-recall-readonly-round9-patch-20261203\console.html` | `25175210BE548DB24E816E3DAEB9A54436BA208A4CCC5CC3B39AD6B949001B88` |
| 候选 `local-persona-state.js` | `D:\iT\dsh-recall-readonly-round9-patch-20261203\evidence\local-persona-state.js` | `D92A76866DAE624AF5585A9971A18990935BF0C90F1D8B3976F0E46B35E7BCD43` |
| `index.js` diff | `diffs/INDEX_DIFF.txt` | `B2AC24439C97C0EC7F9D6321BA6BA41007771BE2A6411603D3AAD6C7B32380C8` |
| `console.html` diff | `diffs/CONSOLE_DIFF.txt` | `6FBF1A45BD11947EE1925FCF5103DE29567E741CA912E14F02A41A091B42A986` |
| `local-persona-state.js` diff | `diffs/LOCAL_PERSONA_STATE_DIFF.txt` | `C0F8CE2449A57763F7E1B1C7CB067AE5F28D7886A3DE60A335D2C0B6C262C3E4` |

GitHub Raw 直链：

- `https://raw.githubusercontent.com/Leon380265/iT-/ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a/dsh-recall-readonly-predeploy-round11-20261203/candidate/index.js`
- `https://raw.githubusercontent.com/Leon380265/iT-/ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a/dsh-recall-readonly-predeploy-round11-20261203/candidate/console.html`
- `https://raw.githubusercontent.com/Leon380265/iT-/ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a/dsh-recall-readonly-predeploy-round11-20261203/candidate/local-persona-state.js`

## 4. 接口与调用点

| 证据 | 文件 | 用途 |
|---|---|---|
| 源码摘录 | `evidence/SOURCE_EXCERPTS.txt` | `index.js:20` import；production/candidate 四处调用；local 导出与 `explicitOutfitRequest` 原文 |
| 机器可读调用点 | `evidence/CALL_SITES.csv` | 生产/候选全部 import/call 点 |
| BLK-01 模块解析 | `evidence/BLK01_MODULE_RESOLUTION.txt` | symlink → realpath → relative import；候选包根无 local |
| 依赖审计 | `evidence/DEPENDENCY_AUDIT.csv` | 129/129 静态 import、10/10 动态 import、无第四个文件 |
| 生产/候选对比 | `evidence/CANDIDATE_VS_PRODUCTION.csv` | 三文件字节/哈希/差异计数 |
| 103 项测试 | `evidence/ROUND11_RESULTS.json`、`evidence/ROUND11_RESULTS.csv` | 103/103，failed=0 |
| 14 例矩阵 | `evidence/BLK01_CLASSIFIER_MATRIX_round11.csv` | 旧版 false positives=5，候选=0 |

## 5. 脚本静态审查

| 证据 | 文件 | 用途 |
|---|---|---|
| 静态扫描 | `evidence/SCRIPT_STATIC_SCAN.txt` | Copy-Item 行号；Move/Replace/Flush/journal/Get-Acl/LinkType 等 NOMATCH；Parser 错误 0 |
| 第十一阶段 Parser | `evidence/SCRIPT_PARSE_CHECK_round11.csv` | 两脚本语法错误记录 |
| 部署脚本 | `D:\iT\dsh-recall-readonly-predeploy-round11-20261203\scripts\DEPLOY.ps1` | 192 行；未执行 |
| 回滚脚本 | `D:\iT\dsh-recall-readonly-predeploy-round11-20261203\scripts\ROLLBACK.ps1` | 131 行；未执行 |

脚本哈希：

- `DEPLOY.ps1`：`C4ED47549F1D951F123F9E5EC73A84358A37109BE7B2581D0654DBECFB5101DB`
- `ROLLBACK.ps1`：`7F16E853BACA8CDB528D519E2C72A513462DA2E44F8C58EF9EF2955428D64FCE`

## 6. ACL 证据

| 证据 | 文件 | 用途 |
|---|---|---|
| 当前 ACL 原始 | `evidence/ACL_RAW.txt` | `D:\`、`D:\iT`、插件目录、三文件；whoami；SDDL；继承/传播标志 |
| 第十一阶段 ACL 审计 | `D:\iT\dsh-recall-readonly-predeploy-round11-20261203\reports\ACL_SECURITY_AUDIT.md` | 历史对照 |
| 第十二阶段方案 | `reports/ACL_INHERITANCE_AUDIT.md` | 最小权限提案，未执行 |

关键事实：

- `D:\` 直接 `Authenticated Users` `Modify, Synchronize`；另有 `ContainerInherit, ObjectInherit` + `InheritOnly` 复合 ACE。
- 目标目录/三文件无直接 ACE、无 Deny；全部继承。
- 部署账户 `SK-20260803JBVI\Administrator` 属于 Administrators/Users/Authenticated Users，High Mandatory Level；经 Administrators 获得 FullControl。

## 7. 服务状态

| 证据 | 文件 | 用途 |
|---|---|---|
| 当前快照 | `reports/SERVICE_STATE.md` | DSH PID/端口/版本、插件 symlink、生产哈希 |
| 原始采集 | `evidence/SERVICE_STATE_RAW.txt` | 进程命令行、监听端口、文件哈希 |

## 8. 显式换装

| 证据 | 文件 | 用途 |
|---|---|---|
| 测试脚本 | `tests/explicit_outfit_matrix.mjs` | 直接 import 原候选 local；8 条输入 |
| JSON 输出 | `tests/EXPLICIT_OUTFIT_MATRIX.json` | 逐条 `direct_result` / `shared_source` / `pass` |
| CSV 输出 | `tests/EXPLICIT_OUTFIT_MATRIX.csv` | 同上的表格 |
| 报告 | `reports/EXPLICIT_OUTFIT_REQUEST_AUDIT.md` | 完整源码、允许/拒绝规则、8/8 PASS |

候选 local 哈希：`D92A76866DAE624AF5585A9971A18990935BF0C90F1D8B3976F0E46B35E7BCD43`（与测试时一致）。

## 9. connection / requestRejection 证据

| 证据 | 位置 | 用途 |
|---|---|---|
| 候选认证函数 | `candidate/index.js:9099-9127` | `ctx.connection`、503/401/403、异常 fail-closed |
| 候选路由 | `candidate/index.js:9132-9148` | `/im-bridge/features` 与 `features/*` 调用点 |
| 生产旧版 | `production/index.js` 全文 | 无 `requestRejection` / `rejectFeatureRequest` / `ctx.connection` |
| Cordis Context 代理 | `app.asar:331313-331318` | 属性读取走 service resolver |
| Host `requestRejection` | `app.asar:469036-469049` | `admit` 映射 401/403 |
| Host `isTrusted` | `app.asar:469077-469079` | Host/Origin fence |
| Host `connection` 文档 | `app.asar:1608426-1608454` | 认证前拒绝、浏览器认证 |
| 测试缺口 | `run-tests.mjs` / `ROUND11_RESULTS.json` | 无 401/403/connection 测试命中 |

## 10. 第十二阶段新增文件

- `README.md`
- `reports/SOURCE_INTERFACE_AUDIT.md`
- `reports/DEPLOY_SCRIPT_AUDIT.md`
- `reports/ACL_INHERITANCE_AUDIT.md`
- `reports/EXPLICIT_OUTFIT_REQUEST_AUDIT.md`
- `reports/CONNECTION_AUTH_AUDIT.md`
- `reports/DEPLOYMENT_BLOCKERS.md`
- `reports/EVIDENCE_INDEX.md`
- `reports/SERVICE_STATE.md`
- `SHA256SUMS.txt`
- `FILE_MANIFEST.csv`
- `RAW_READBACK.csv`
- `diffs/` 三份
- `tests/` 四份
- `evidence/` 十八份

最终第十二阶段 GitHub commit、目录 URL 与逐文件 Raw 回读结果，以本轮最终答复和 `RAW_READBACK.csv` 为准。
