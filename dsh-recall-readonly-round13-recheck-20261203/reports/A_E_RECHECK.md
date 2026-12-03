# A_E_RECHECK（第十二阶段 A–E 结论独立复核）

## 0. 复核口径

第十二阶段 README 的 A–E 是：

- A：第十一阶段审查材料完整性（PASS / FAIL）
- B：三文件候选源码审查（PASS / FAIL / NOT VERIFIED）
- C：部署脚本及回滚安全性（PASS / FAIL / NOT VERIFIED）
- D：ACL 风险及最小权限方案（PASS / FAIL / NOT VERIFIED）
- E：是否具备进入部署审批阶段的条件（YES / NO）

本阶段将“第十二阶段审查包自身完整性”与“第十二阶段原 A 项结论”分开，避免把新包完整性误当成第十一阶段历史包已补齐。

## 1. 总结论

| 项目 | 第十二阶段原结论 | 第十三阶段复核 | 是否维持 |
|---|---|---|---|
| 第十二阶段官方包完整性 | 未单列 | **PASS**（官方 38/38 对固定 HEAD） | 新增复核项 |
| A. 第十一阶段审查材料完整性 | **FAIL** | **FAIL** | 维持 |
| B. 三文件候选源码审查 | **PASS（静态/离线）** | **PASS（静态/离线）；真实宿主仍 NOT VERIFIED** | 维持，范围更明确 |
| C. 部署脚本及回滚安全性 | **FAIL** | **FAIL** | 维持 |
| D. ACL 风险及最小权限方案 | **FAIL** | **FAIL** | 维持 |
| E. 是否具备进入部署审批条件 | **NO** | **NO** | 维持 |

## 2. A：第十一阶段材料完整性

第十二阶段原结论为 FAIL，原因是固定审查 commit `ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a` 的目录只有 37 个文件，缺少：

- `SERVICE_STATE.md`
- `RAW_READBACK.csv`

本阶段复核：

| 检查 | 结果 | 证据 |
|---|---|---|
| 固定 commit `ac9ef2d...` 目录文件数 | 37 | 第十二阶段 `evidence/STAGE11_GITHUB_FILE_LIST.txt`；Git tree 可复核 |
| 指定文件 `SERVICE_STATE.md` | 不在该 commit | 第十二阶段 `README.md`、`STAGE11_REQUIRED_FILE_STATUS.csv` |
| 指定文件 `RAW_READBACK.csv` | 不在该 commit | 同上 |
| 第十二阶段是否伪造补齐 | 否；第十二阶段自己的 `SERVICE_STATE.md` 是当前快照，并明确声明不补写历史 | `reports/SERVICE_STATE.md` |

**A 仍为 FAIL。** 第十二阶段新包完整，不等于第十一阶段历史包已完整。

## 3. B：三文件候选源码

### 3.1 哈希与接口

| 文件 | 字节 | SHA256 | 结果 |
|---|---:|---|---|
| `index.js` | 981,561 | `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862` | 与固定值一致 |
| `console.html` | 630,095 | `25175210BE548DB24E816E3DAEB9A54436BA208A4CCC5CC3B39AD6B949001B88` | 与固定值一致 |
| `local-persona-state.js` | 6,246 | `D92A76866DAE624AF5585A9971A18990935BF0C90F1D8B3976F0E46B35E7BCD43` | 与固定值一致 |

静态接口复核：

- `index.js:20` 的 import 原文与生产/候选相同；
- 候选 `local-persona-state.js` 导出 7 个函数，生产导出 6 个；多出的 `explicitOutfitRequest` 是候选新增，不破坏旧接口；
- 调用点 `index.js:6195、6216、6360、6408` 均存在；持久化门控 `6229` 仍为 `source==='owner-request'`；
- 候选 `index.js` 中 `requestRejection`、`rejectFeatureRequest`、`ctx.connection` 均存在；生产旧版中三者计数均为 0。

证据：`evidence/SOURCE_INTERFACE_RECHECK.txt`。

### 3.2 离线测试

| 测试 | 次数 | 结果 | 证据 |
|---|---:|---|---|
| 103 项离线测试 | 3 轮 | 每轮 103/103，failed=0 | `evidence/ROUND13_OFFLINE_103_RUNS.txt`、`ROUND13_RESULTS_run1..3.json` |
| R7 八条精确换装矩阵 | 1 轮 | 8/8 PASS | `evidence/ROUND13_R7_MATRIX.json`、`.csv` |
| `rejectFeatureRequest` 包装器单元模拟 | 1 轮 | 6/6 PASS | `evidence/ROUND13_AUTH_WRAPPER_UNIT.json` |

103 项测试前后，隔离环境三份候选哈希均未变：

- `index.js`：`AFF1C5...C862`
- `console.html`：`251752...1B88`
- `local-persona-state.js`：`D92A76...BCCD43`

### 3.3 认证包装器单元模拟的边界

6 个用例覆盖：

| 用例 | 状态码 | 包装器返回 handled | 结论 |
|---|---:|---|---|
| `connection` 缺失 | 503 | true | fail-closed |
| `requestRejection` 抛异常 | 403 | true | fail-closed |
| 返回 401 | 401 | true | 原样映射 |
| 返回 403 | 403 | true | 原样映射 |
| 返回 `undefined` | 0（不写响应） | false | 放行给路由 |
| 返回 Promise | 403 | true | 静态契约 caveat：Promise 被当作非 `undefined` |

这证明候选包装器在**给定 `ctx`/`req`/`res`** 下的分支行为，不证明真实 DSH 宿主会把 `ctx.connection` 解析为 `ConnectionService`，也不证明真实登录态与未认证请求的行为。真实宿主仍为 **NOT VERIFIED**。

### 3.4 B 的结论

**B：PASS（静态/离线）。** 但该 PASS 只覆盖源码、接口、离线测试和包装器单元模拟；真实宿主认证路径未验证，不能升级为运行时 PASS。

## 4. C：部署及回滚脚本

复核的两个脚本哈希与第十二阶段完全一致：

| 脚本 | 字节 | 行数 | SHA256 |
|---|---:|---:|---|
| `DEPLOY.ps1` | 9,058 | 192 | `C4ED47549F1D951F123F9E5EC73A84358A37109BE7B2581D0654DBECFB5101DB` |
| `ROLLBACK.ps1` | 5,666 | 131 | `7F16E853BACA8CDB528D519E2C72A513462DA2E44F8C58EF9EF2955428D64FCE` |

独立静态复核结果：

| 检查 | 结果 | 关键事实 |
|---|---|---|
| 同目录临时文件 + 原子替换 | **FAIL** | `DEPLOY.ps1:164,168,172` 与 `ROLLBACK.ps1:117,120,123` 均为直接 `Copy-Item -Force` 到生产文件 |
| `Move-Item` / `Rename-Item` / `File.Replace` / `[IO.File]::Replace` | 0 命中 | 两脚本都没有原子替换调用 |
| 持久化事务日志 / `journal` / `resume` | 0 命中 | 进程被杀或断电后不能识别“部署中/部分成功” |
| `FileStream` / `Flush` / `fsync` | 0 命中 | 没有显式写盘刷新 |
| 回滚处理部分部署 | **FAIL** | `ROLLBACK.ps1:101-114` 只接受完整候选或完整基线；混合状态直接 throw |
| 回滚前检查当前哈希 | PASS | `ROLLBACK.ps1:97-114` |
| 异常 catch 恢复 | PASS（有 caveat） | `DEPLOY.ps1:181-190`；仅捕获 PowerShell 异常，不覆盖断电/强杀 |
| ACL / reparse point 预检 | 未实现 | 两脚本 `Get-Acl`、`Set-Acl`、`icacls`、`LinkType`、`ReparsePoint` 均 0 命中 |

证据：`evidence/SCRIPT_STATIC_RECHECK.txt`；原始第十二阶段证据见 `reports/DEPLOY_SCRIPT_AUDIT.md`。

**C 仍为 FAIL。**

## 5. D：ACL

本阶段重新采集 `Get-Acl`，当前继承链与第十二阶段一致：

- `D:\` 有 `NT AUTHORITY\Authenticated Users` 的直接 `Modify, Synchronize` ACE（`Inherited=False`，`Inheritance=None`）；
- 另有 `Authenticated Users` 的 `ContainerInherit, ObjectInherit` + `InheritOnly` 复合 ACE；
- `D:\iT`、`D:\iT\dsh-im-bridge` 及三份生产文件均无直接写 ACE，继承的 `Authenticated Users` `Modify, Synchronize` 仍在；
- 三份生产文件均无 Deny ACE；
- 部署账户属于 `BUILTIN\Administrators`，通过继承的 `FullControl` 具备写/改 ACL 权限。

最小权限方案仍只是提案，未实施。**D 仍为 FAIL（现状风险未收敛）。**

证据：`evidence/ACL_RAW.txt`；原始报告见 `reports/ACL_INHERITANCE_AUDIT.md`。

## 6. E：部署审批条件

E 仍为 **NO**，理由：

1. A（第十一阶段历史包完整性）仍 FAIL；
2. C（部署/回滚原子性与断电恢复）仍 FAIL；
3. D（ACL 现状）仍 FAIL；
4. B 的真实宿主 `connection.requestRejection` 认证路径仍 NOT VERIFIED；
5. 本阶段快照显示 DSH 与 8787 均未运行，无法在不启停服务的前提下做真实宿主请求验证；本阶段也没有授权启动服务。

## 7. 复核结论

第十二阶段 A–E 结论没有被本轮证据推翻；新增的 103×3、R7 8/8、包装器 6/6 只加强静态/离线证据，不改变 C/D/E。**A FAIL / B PASS（静态/离线）/ C FAIL / D FAIL / E NO 维持。**
