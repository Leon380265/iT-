# 第十四阶段：第十三阶段行号纠正与事务恢复设计补充

## 0. 本阶段性质

本阶段是**只读审查 + 报告修正 + 方案设计**：

- 不修改生产文件、候选源码、settings、ACL、记忆数据；
- 不执行部署/回滚脚本；
- 不启停 DSH、8787 或其他服务；
- 不修改一键启动 iT 入口；
- 不授权任何生产部署、回滚或 ACL 变更。

所有本机产物只在：

```text
D:\iT\dsh-recall-readonly-round14-review-20261203
```

## 1. 基线与本机状态

| 项 | 值 |
|---|---|
| 当前环境 | Windows 本机 `SK-20260803JBVI`，PowerShell 7.6.4 |
| 固定候选 commit | `ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a` |
| 固定候选文件 | `dsh-recall-readonly-predeploy-round11-20261203/candidate/index.js` |
| 固定 Raw 字节/SHA256 | 981,561 B / `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862` |
| Git blob | `4cfceedd3f7bbea7961449b2d6ee48f3c75e3c8e` |
| 第十三阶段 HEAD | `060cce340cf8e7c961bbec74d2dd20ced7737a45` |
| DSH 进程 | 未运行 |
| 8787/5173/其他关键端口 | 未监听 |
| 生产三文件 | 仍为基线，未修改 |

### 1.1 第十三阶段基线

| 文件 | 字节 | SHA256 |
|---|---:|---|
| `README.md` | 6,406 | `59426F...F2BB` |
| `RAW_READBACK.csv` | 14,848 | `74CC05...18C0` |
| `FILE_MANIFEST.csv` | 4,391 | `B6DBF7...3FC7` |
| `SHA256SUMS.txt` | 4,050 | `D1D28F...36E5` |

完整清单见 `evidence/STAGE13_BASELINE.csv`。

## 2. 本阶段结论 A-E

> 说明：这是第十四阶段的 A-E，不是第十三阶段历史 A-E。

| 项 | 结论 | 说明 |
|---|---|---|
| **A. 源码行号是否与固定 Raw 完全对齐** | **YES（固定 Raw 口径）**；附件 6155 组 **NO（不可复现）** | 固定 Raw 实际为 6193/6195/6216/9099/9100/9110/9136/9142；第十三阶段原报告与固定 Raw 一致。附件 6155/6157/6178/9048/9049/9059/9085/9091 无法在固定 Raw 复现，列为 P1 待澄清 |
| **B. 事务恢复是否覆盖强杀、断电、混合状态** | **YES（设计覆盖）** | 13 项要求全部有设计落点；区分自动恢复与人工介入；不把 `catch` 当断电恢复；不假设三文件整体原子 |
| **C. 回滚是否支持重复执行** | **YES（设计支持）** | 以实际 SHA256 为入口；已回基线跳过，仍为候选重试；未知/缺失/重解析停止 |
| **D. 插件目录与 settings ACL 方案是否分别明确** | **YES（设计分别明确）**；当前现状仍 **FAIL** | 插件目录：显式 protected DACL + 目录对象保护；settings：文件级显式 DACL + 父目录对象保护；未执行任何 ACL 修改 |
| **E. 是否具备由龙娘编写下一版部署/回滚补丁的条件** | **YES（设计条件）**；生产部署审批仍 **NO** | 事务恢复、失败矩阵、ACL 方案、启动接入点均已给出；但仍需真实宿主认证、隔离 ACL 验证和事务脚本实现审查，不能直接上线 |

### 2.1 与第十三阶段历史 A-E 的区别

| 阶段 | A 材料完整性 | B 三文件源码 | C 部署/回滚 | D ACL | E 进入部署审批 |
|---|---|---|---|---|---|
| 第十三阶段 | FAIL | PASS（静态/离线） | FAIL | FAIL | NO |
| 第十四阶段 | 本阶段不做同口径材料完整性重判 | 本阶段做行号对齐复核 | 本阶段只做设计，不做执行 | 本阶段只做方案 | 编写补丁 YES；部署审批 NO |

## 3. 源码行号结论

### 3.1 固定 Raw 实测

| 符号/锚点 | 固定 Raw 行 | 函数范围/说明 |
|---|---:|---|
| `import` | 20 | 导入行 |
| `localCurrentPersonaState` | **6193** | 函数 6193-6247 |
| `personaStateId` | **6195** | 函数内第 2 行 |
| `sharedPersonaOutfit` | **6216** | 参数块 6216-6224 |
| 持久化门控 | 6229 | `persistableSource` |
| `personaStateHint` | 6360 | 邻近函数 |
| `alignOutfitReply` | 6408 | 邻近函数 |
| `rejectFeatureRequest` | **9099** | 函数 9099-9127 |
| `const connection = ctx.connection` | **9100** | 认证对象 |
| `connection.requestRejection(req)` | **9110** | 拒绝调用 |
| `/im-bridge/features` 主路由认证 | **9136** | 路由 9132-9140 |
| `features/*` 子路由认证 | **9142** | 路由 9141-9148 |
| `registerFeatureRoutes` | 9129-9149 | 路由注册函数 |

### 3.2 附件声称值

附件声称：

```text
localCurrentPersonaState 6155
personaStateId 6157
sharedPersonaOutfit 6178
rejectFeatureRequest 9048
ctx.connection 9049
requestRejection 9059
features 路由认证 9085 / 9091
```

与固定 Raw 差异：

| 段 | 差值 |
|---|---:|
| 前半段 | -38 行 |
| 后半段 | -51 行 |

固定 Raw 第 6155 行是 `localPersonaReferenceDiagnostics` 内部返回语句；第 9048 行是 `}`。两者都不是对应函数起点。详细见 `SOURCE_LINE_CORRECTION.md`。

### 3.3 版本证明

- `git rev-parse ac9ef2d:.../candidate/index.js` = `4cfceed...`；
- `git cat-file -s` = 981,561；
- `git cat-file blob 4cfceed` 的输出与下载 Raw 字节完全一致，SHA256 都是 `AFF1...`；
- 本机 round9/round11/stage10 候选同样是 `4cfceed...` / `AFF1...` / 6193/9099；
- 生产版是 `865B...` / 6191，且没有 `rejectFeatureRequest`；
- 没有把生产版或其他候选混入固定 Raw 审查。

## 4. 交付文件

| 文件 | 内容 |
|---|---|
| `README.md` | 本文件：总览、A-E、交付索引 |
| `SOURCE_LINE_CORRECTION.md` | 行号重算、差异解释、版本证明 |
| `SOURCE_LINE_EVIDENCE.csv` | 每个符号的旧行/附件声称/固定 Raw 实测/片段 |
| `SOURCE_LINE_REFERENCES.csv` | 第十二、十三阶段 27 处引用逐条核对 |
| `TRANSACTION_RECOVERY_DESIGN.md` | 三文件部署事务与恢复设计（13 项要求） |
| `DEPLOYMENT_FAILURE_MATRIX.csv` | 22 个失败/恢复场景矩阵 |
| `ACL_PARENT_RESIDUAL_AUDIT.md` | 插件目录父级继承与残余风险 |
| `SETTINGS_ACL_AUDIT.md` | settings 文件级/目录级 ACL 方案 |
| `ONE_CLICK_STARTUP_RECOVERY_DESIGN.md` | 一键启动恢复门插入点与顺序 |
| `EVIDENCE_INDEX.md` | 证据文件索引 |
| `RAW_READBACK.csv` | 上传后逐文件 Raw 回读记录 |
| `SHA256SUMS.txt` | 本地文件哈希清单 |
| `FILE_MANIFEST.csv` | 交付文件清单（相对路径、字节、SHA256） |

`evidence/` 解释：

| 文件 | 用途 |
|---|---|
| `STAGE14_BASELINE.csv` | 生产/候选/settings/launcher/stage13 的 before 快照 |
| `SOURCE_VERSION_MATRIX.csv` | 6 个候选/生产版本矩阵 |
| `SOURCE_LINE_RAW.txt` | 固定 Raw 的锚点命中行 |
| `SOURCE_LINE_CONTEXT.txt` | 关键行号上下文 |
| `SOURCE_VERSION_PROOF.txt` | Git blob 与 Raw 字节一致性证明 |
| `STAGE13_BASELINE.csv` | 第十三阶段关键文件哈希 |
| `ACL_PARENT_RAW.json` | 9 个路径的 Owner/Group/SDDL/ACE |
| `ACL_PARENT_ACES.csv` | 56 条 ACE 明细 |
| `ACL_PARENT_ICACLS.txt` | `icacls` 原始输出 |
| `SERVICE_STATE_RAW.txt` | DSH/端口/插件链接/生产哈希快照 |
| `SCRIPT_STATIC_STAGE14.txt` | 现有一键启动与 DEPLOY/ROLLBACK 静态检查 |
| `STARTUP_ENTRY_RAW.txt` | 启动入口关键行只读原文 |
| `SECURITY_SCAN.txt` | 上传前敏感信息扫描 |
| `POST_RUN_BASELINE.csv` | 收尾 after 快照 |
| `NO_PRODUCTION_CHANGE.csv` | 生产/settings/候选/ACL 未变对照 |
| `ONE_CLICK_STARTUP_UNCHANGED.csv` | 一键启动四文件未变对照 |

## 5. 关键风险与未决项

### 5.1 P1：6155/9048 行号冲突

- 固定 Raw 可验证行号是 6193/9099；
- 附件声称 6155/9048；
- 本机没有任何 `index.js` 能同时复现这两个函数起点；
- 第 6155 行实际落在另一个函数内部，第 9048 行是 `}`；
- 在拿到附件所称源码的 commit SHA + SHA256 之前，不能把这组数字写成事实，也不能覆盖已核验行号。

### 5.2 当前 ACL 仍未修复

- `Authenticated Users` 对三份生产文件、插件目录、settings 及父目录仍是继承 `Modify`；
- 本阶段只给方案，未执行 `Set-Acl`/`icacls`；
- 插件目录保护不覆盖 settings；
- settings 文件保护不覆盖父目录改名/删除。

### 5.3 事务恢复仍是设计

- 没有写脚本、没有改 DEPLOY/ROLLBACK；
- 没有在隔离卷做断电/强杀注入；
- 需要下一版补丁实现后再做真实故障注入测试；
- 真实宿主认证仍未验证（沿用第十三阶段结论）。

## 6. 边界声明

本阶段：

- 不部署、不回滚；
- 不启停 DSH/8787；
- 不修改生产三文件；
- 不修改候选源码；
- 不修改 settings；
- 不修改 ACL；
- 不修改一键启动入口；
- 不上传 settings 正文、真实记忆、Cookie、Token、密码。

## 7. 大白话总结

这次把“行号到底对不对”重新查了一遍：按我们手里这份固定源码，函数其实在 6193 和 9099，不在 6155 和 9048；第十三阶段报告的行号反而没写错。附件里那组数字在固定源码里对不上，6155 甚至落在另一个函数中间，所以先记成待确认，不硬改。

另外把三文件部署最怕的“替换到一半被强杀/断电”写成了完整方案：每份文件单独记状态、单独原子替换，恢复时看实际哈希，不猜；混合状态可以回滚，回滚可以重复跑，遇到不认识的文件就停下来人工处理。

ACL 也分开写了：插件目录一套，settings 单独一套；只保护插件目录管不到 settings，只保护 settings 文件也管不到父目录被改名。一键启动建议在“旧 DSH 已清掉、NapCat/面板还没起”的窗口加恢复检查，失败就不往下启 DSH。

但这些都是设计，不是已经改好；生产部署、回滚、ACL 修改仍然没有授权。
