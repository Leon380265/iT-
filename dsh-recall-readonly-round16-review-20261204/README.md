# 第十六阶段：事务 ACL 继承缺陷与 DSH 运行身份隔离复审

生成时间：2026-12-04（Asia/Shanghai）
阶段目录：`D:\iT\dsh-recall-readonly-round16-review-20261204`
性质：**只读取证 + ACL/身份设计复审**；未修改生产文件/候选/settings/ACL/launcher；未启动 DSH/NapCat/panel/8787；未创建事务目录。

## 0. 一页结论

| 问题 | 结论 | 等级 |
|---|---|---|
| A. 第十五阶段 journal 权限是否存在继承累加缺陷 | **YES** | 已验证（设计文本 + ACL 语义 + 当前父目录实测） |
| B. 当前 journal 是否真正只能追加 | **NO** | 设计推演（事务目录不存在） |
| C. `txn.json` / baseline 是否真正能够封存 | **NO（设计未闭环）** | 设计推演 + Owner 官方语义 |
| D. DSH 当前是否以管理员身份运行 | **按启动链 YES；实际 token NOT VERIFIED** | 静态/日志；未采样 |
| E. 当前 ACL 是否能真正隔离 DSH 与 DEPLOY | **NO（若 DSH 为管理员）** | 设计推演 |
| F. 保留一键启动入口时如何分离管理员部署/恢复与 DSH 日常运行 | **有 A/B 两案；均需改 DSH 启动令牌；未选定** | 设计 |
| G. 三套 ACL 是否已形成可实施最终设计 | **尚未**；草案已给出，缺身份选定/数据子目录枚举/链接 DACL 实测 | 设计 |
| H. 是否具备由龙娘编写下一版隔离测试代码的条件 | **部分**；矩阵已有，环境/账户/身份方案未定 | 部分 |
| I. 是否允许生产部署 | **NO** | 未关闭阻塞项 |

## 1. 本阶段做了什么

1. 只读采集当前身份、组、特权、DSH 进程/端口、launcher 日志、DSH 二进制/候选/launcher 哈希。
2. 只读采集 `D:\`、`D:\iT`、生产插件、settings、launcher、`node_modules`、符号链接、事务目录缺失的 ACL。
3. 逐项复核第十五阶段 `ACL_DESIGN_REVISION.md` 的事务根/journal/txn.json/baseline/stage/anchors 设计。
4. 复核 `D:\iT` 窄修方案；实测发现 `D:\iT` 是 0 显式/8 继承，AU `Modify` 直接作用于目录自身。
5. 复核 launcher 自提权链、DSH 启动方式、子进程令牌继承；做 `cmd.exe` 子进程探针（不是 DSH）。
6. 设计修订版三套 ACL、journal append-only、txn/baseline 封存、启动门 token 校验、隔离测试计划。
7. 生成证据、哈希、清单；未上传前未做 GitHub 操作。

## 2. 关键发现

### 2.1 journal 继承缺陷（A=YES，B=NO）

第十五阶段事务根给 `DEPLOY`：

```text
ReadAndExecute, Write, DeleteSubdirectoriesAndFiles, ChangePermissions
```

并给文件继承 `Modify, ChangePermissions`（`round15/ACL_DESIGN_REVISION.md:192,197`）。

Windows Allow ACE 是累加的；子目录上的窄 Allow 不会抵消父级宽 Allow。因此：

- `journal\` 会继承 `FILE_DELETE_CHILD`，DEPLOY 可以删除 `journal.jsonl`；
- `journal.jsonl` 会继承 `Modify, ChangePermissions`，DEPLOY 可以有 `FILE_WRITE_DATA`（覆盖）、`DELETE`、`WRITE_DAC`；
- 第十五阶段又写 `journal: ReadAndExecute, Write`、不含 Delete（`:205-206`），但没有 Protected DACL；这条窄 ACE 不能减掉继承位；
- 第 217 行“journal 子目录不给 DeleteSubdirectoriesAndFiles，DEPLOY 只能写/追加”不成立。

结论：A=YES，B=NO。修订版要求 journal 独立 Protected DACL、Owner=BA、DEPLOY 只 `FILE_APPEND_DATA`，且应用必须用 `FILE_APPEND_DATA` 打开，不能用 `GENERIC_WRITE`。

### 2.2 txn.json / baseline 封存未闭环（C=NO）

第十五阶段只写“创建时 Modify/ChangePermissions；完成后 ReadAndExecute”。但：

- 如果文件由 DEPLOY 创建，Owner 是 DEPLOY；
- Owner 无论 DACL 怎么设，都能改权限（官方语义）；
- 所以“完成后只读”不能阻止 Owner DEPLOY 重新给自己 `WRITE_DAC`/`FILE_WRITE_DATA`；
- baseline 还给了 `DeleteSubdirectoriesAndFiles`，DEPLOY 可以删备份。

修订版要求：BA/SYSTEM 创建/封存，Owner=BA，DEPLOY 只读；封存后 BA 唯一写；anchors 独立 Protected DACL。

### 2.3 DSH 身份（D=推断 YES，实际 NOT VERIFIED；E=NO）

`launcher.ps1:71-85` 先 `RunAs` 自提权；`:323-335` 用 `Start-Process`；`:388` 启动 DSH。`Start-Process` 没有 token/credential 参数，子进程继承父进程 primary token。按语义 DSH 应为高完整性管理员；但当前 DSH 未运行，实际 `TokenUser/TokenGroups/IntegrityLevel/ElevationType` 未采样，标 `NOT VERIFIED`。

`evidence/CHILD_TOKEN_PROBE.txt` 只是 `cmd.exe` 子进程探针，证明继承机制，不是 DSH token。

如果 DSH 的 `BUILTIN\Administrators` 是 Enabled，BA FullControl 直接适用；给 DSH 单独 ReadAndExecute 不会抵消。因此当前 ACL 不能隔离 DSH 与 DEPLOY（E=NO）。

### 2.4 launcher 本身是更靠前的提权面

当前：

- `D:\iT\launcher\launcher.ps1`：AU Modify 继承；
- `D:\iT\launcher\launcher.json`：AU Modify；
- `D:\iT\launcher\启动iT.vbs`：AU Modify；
- 桌面快捷方式直接 `powershell.exe ... -File launcher.ps1`；
- launcher 发现不是管理员就 `RunAs`。

标准用户可以改脚本，等用户双击一键启动时以管理员执行。这个问题必须在事务 ACL 之前解决。当前只是记录，未修改。

### 2.5 `D:\iT` 窄修原文不可行

实测 `D:\iT`：

```text
Owner=BUILTIN\Administrators
Protected=False
ExplicitAceCount=0
InheritedAceCount=8
```

其中继承的 `AU: Modify, Synchronize` 的 `InheritanceFlags=None`，作用于 `D:\iT` 目录对象自身，含 `DELETE`。第十五阶段 `:254-256` 的“加一条 AU ReadAndExecute, Write this-folder-only”不能移除继承的 AU Modify；`:263` 的“父级 AU 没有 FILE_DELETE_CHILD 作用于 D:\iT”也不准确。

要真正让 `D:\iT` 自身不可删，只能：

1. `D:\iT` Protected=True + 显式重建 BA/SY/BU/AU ACE；会影响所有未保护子项的继承源；
2. 对 AU 加 Deny DELETE；广泛 Deny，会误伤管理员，不可接受。

本阶段只做影响分析，不实施。

## 3. 交付物

| 文件 | 内容 |
|---|---|
| `README.md` | 本文件；A–I 结论、关键发现、交付索引 |
| `ACL_INHERITANCE_DEFECT_AUDIT.md` | 第十五阶段 ACL 继承缺陷逐项审计 |
| `JOURNAL_APPEND_ONLY_ACL_AUDIT.md` | journal append-only 的 ACL/应用层分析 |
| `TRANSACTION_CHILD_DACL_MATRIX.csv` | 事务根/txn/txn.json/journal/baseline/stage/anchors/ACTIVE 的 12 行 DACL 矩阵 |
| `DSH_PROCESS_TOKEN_AUDIT.md` | DSH 进程/token 事实与证据边界 |
| `LAUNCHER_IDENTITY_CHAIN.md` | 一键入口/自提权/DSH 启动链/提权面 |
| `DSH_DEPLOY_IDENTITY_DESIGN.md` | 方案 A 受限令牌 vs 方案 B 独立账户比较 |
| `ACL_DESIGN_REVISION_R16.md` | 三套 ACL 修订草案 + 示意 SDDL + `D:\iT` 影响分析 |
| `STARTUP_RECOVERY_IDENTITY_DESIGN.md` | 恢复门 + DSH token 校验 + 失败码 |
| `ISOLATED_PERMISSION_TEST_PLAN.md` | 隔离 VM/标准账户/测试矩阵 |
| `DEPLOYMENT_BLOCKERS.md` | 10 + 14 + 14 项阻塞项 |
| `EVIDENCE_INDEX.md` | 证据文件索引/哈希 |
| `RAW_READBACK.csv` | GitHub 逐文件 Raw 回读（上传后生成） |
| `SHA256SUMS.txt` | 内容文件哈希 |
| `FILE_MANIFEST.csv` | 全文件清单 |

## 4. 证据与验证

### 4.1 已验证事实

- 当前环境：Windows 11 26100，PowerShell 7.6.4，`SK-20260803JBVI\Administrator`，高完整性，BA Enabled。
- DSH 未运行；`Get-CimInstance Win32_Process` 无 `DeepSeek Harness.exe`；关键端口 `NOT_LISTENING`。
- `D:\iT\dsh-deploy-state` 不存在。
- `D:\iT` 0 显式/8 继承；AU Modify 作用于自身。
- 生产插件、settings、launcher、`node_modules` 均 AU Modify。
- 事务目录/符号链接对象 DACL 未实测（`Get-Acl` 可能跟随符号链接）。

### 4.2 源码/候选固定点

| 项 | 值 |
|---|---|
| 固定 commit | `ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a` |
| 候选 `index.js` | 981,561 B |
| 候选 SHA256 | `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862` |
| Git blob | `4cfceedd3f7bbea7961449b2d6ee48f3c75e3c8e` |
| 生产 `index.js` | 978,578 B / `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` |
| `launcher.ps1` | 22,127 B / `E71EFFCFCAACC7E07293E9D6884F78AD9CD9870B994D90D9691CD1FCED7F3882` |

证据：`evidence/SOURCE_VERSION_PROOF.txt`、`evidence/STAGE16_BASELINE.csv`。

## 5. 本阶段没有做什么

| 禁止项 | 状态 |
|---|---|
| 修改生产文件/候选/settings | **未做** |
| 修改 ACL/Owner/继承 | **未做** |
| 创建 `D:\iT\dsh-deploy-state` | **未做** |
| 修改/运行 launcher | **未做** |
| 启停 DSH/8787/NapCat/panel | **未做** |
| 部署/回滚/真实事务恢复 | **未做** |
| 读真实记忆/会话/settings 正文/Cookie/Token/私钥 | **未做** |
| 生产目录注入强杀/断电 | **未做** |
| 生产部署 | **未做** |

## 6. 结论与下一步

### 6.1 A–I

| 项 | 结论 |
|---|---|
| A | **YES**；第十五阶段 journal 存在继承累加缺陷 |
| B | **NO**；按第十五阶段设计，journal 不是真正 append-only |
| C | **NO**；txn.json/baseline 封存未闭环；必须 Owner 转 BA/SYSTEM |
| D | **按启动链 YES；实际 token NOT VERIFIED** |
| E | **NO**；若 DSH 为管理员，BA FullControl 绕过只读 |
| F | **A/B 两案可比较；均需改 DSH 启动令牌；未选定** |
| G | **尚未**；三套 ACL 草案已给出，缺身份/数据子目录/链接 DACL/测试 |
| H | **部分**；测试矩阵已有，环境/账户/身份方案未定 |
| I | **NO**；10 + 14 + 14 项阻塞未关闭 |

### 6.2 下一步（只建议，不实施）

1. 先处理 launcher 保护（BLK-16-01），否则任何门禁都可被改脚本绕过。
2. 处理生产代码/settings/插件 AU Modify（BLK-16-02/03/04）。
3. 由龙娘审查方案 A/B；选定后建独立 VM/标准账户，采 DSH 实际 token。
4. 按 `TRANSACTION_CHILD_DACL_MATRIX.csv` + `ACL_DESIGN_REVISION_R16.md` 在隔离卷实施/测试。
5. 按 `ISOLATED_PERMISSION_TEST_PLAN.md` 写测试代码；全 PASS 后才谈生产审批。
6. 生产部署仍需单独审批；本阶段不授权。

## 7. 一句话大白话

这次查出来的核心就三句：第一，第十五阶段给 journal 的“窄权限”盖不住父目录继承下来的“宽权限”，所以日志并不是只能追加；第二，`txn.json`/baseline 只改 DACL 不换 Owner，等于没封死，因为 Owner 自己就能改权限；第三，launcher 会自提权，而 launcher 脚本现在普通账户都能改，DSH 又是管理员启动的，所以当前 ACL 根本隔不开 DSH 和 DEPLOY。先把 launcher、生产代码、settings、插件的写权限收掉，再谈事务目录和 DSH 身份，不然做了也白做。
