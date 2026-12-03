# EVIDENCE_INDEX（第十四阶段证据索引）

## 1. 使用说明

本索引只列**本阶段官方交付文件**与 `evidence/` 证据文件。`raw_tmp/` 是临时下载目录，不属于官方交付，不上传。

所有路径均相对：

```text
D:\iT\dsh-recall-readonly-round14-review-20261203
```

## 2. 根目录交付文件

| 文件 | 证明/用途 | 关键结论 |
|---|---|---|
| `README.md` | 总览与 A-E | 本阶段只读、设计、未授权部署 |
| `SOURCE_LINE_CORRECTION.md` | 行号重算与差异解释 | 固定 Raw 6193/9099；附件 6155/9048 不可复现 |
| `SOURCE_LINE_EVIDENCE.csv` | 每个锚点的四列对照 | 旧报告、附件、固定 Raw、匹配标志 |
| `SOURCE_LINE_REFERENCES.csv` | 第十二、十三阶段引用矩阵 | 27/27 与固定 Raw 一致 |
| `TRANSACTION_RECOVERY_DESIGN.md` | 三文件事务恢复设计 | 13 项要求逐条落点 |
| `DEPLOYMENT_FAILURE_MATRIX.csv` | 失败/恢复矩阵 | 22 个场景，含强杀/断电/混合/未知 |
| `ACL_PARENT_RESIDUAL_AUDIT.md` | 插件目录父级 ACL | 只保护插件目录不能消除 `D:\iT` 改名风险 |
| `SETTINGS_ACL_AUDIT.md` | settings 文件/目录 ACL | settings 必须独立保护，父目录仍有残余风险 |
| `ONE_CLICK_STARTUP_RECOVERY_DESIGN.md` | 启动恢复门设计 | 插入点第 210 行后、第 212 行前 |
| `EVIDENCE_INDEX.md` | 本文件 | 证据导航 |
| `RAW_READBACK.csv` | 上传后 Raw 回读 | 逐文件字节/SHA256 |
| `SHA256SUMS.txt` | 本地哈希 | 官方文件完整性 |
| `FILE_MANIFEST.csv` | 交付清单 | 相对路径、字节、SHA256 |

## 3. `evidence/` 证据

### 3.1 源码与版本

| 文件 | 来源 | 证明 |
|---|---|---|
| `STAGE14_BASELINE.csv` | `Get-Item`/`Get-FileHash`/`Get-Acl` | 生产、候选、settings、launcher、stage13 的 before 快照 |
| `SOURCE_VERSION_MATRIX.csv` | 6 个版本逐行检查 | 固定 Raw/round9/round11/stage10 都是 6193/9099；生产 6191 且无 reject |
| `SOURCE_LINE_RAW.txt` | `Select-String` | 固定 Raw 的 `import`、persona、reject、features 命中行 |
| `SOURCE_LINE_CONTEXT.txt` | `Get-Content` 带行号切片 | 20、6189-6249、6355-6412、9094-9150 的原文 |
| `SOURCE_VERSION_PROOF.txt` | `git rev-parse`、`git cat-file`、`git hash-object` | blob `4cfceed...` 与 Raw 字节一致 |
| `STAGE13_BASELINE.csv` | 第十三阶段关键文件 | 第十三阶段 43 文件的基线锚点 |

### 3.2 ACL

| 文件 | 来源 | 证明 |
|---|---|---|
| `ACL_PARENT_RAW.json` | `Get-Acl` 9 路径 | Owner/Group/SDDL/ACE 原始结构 |
| `ACL_PARENT_ACES.csv` | 上述 JSON 展开 | 56 条 ACE，含 Inherited/Inheritance |
| `ACL_PARENT_ICACLS.txt` | `icacls` | 9 路径的文本输出 |

### 3.3 服务与生产

| 文件 | 来源 | 证明 |
|---|---|---|
| `SERVICE_STATE_RAW.txt` | `Get-Process`、`Get-NetTCPConnection`、`Get-Item` | DSH 未运行、关键端口未监听、插件链接、生产哈希 |
| `POST_RUN_BASELINE.csv` | 收尾重新采集 | 与 before 对照 |
| `NO_PRODUCTION_CHANGE.csv` | 对照结果 | 生产三文件/settings/候选/ACL 未变 |
| `ONE_CLICK_STARTUP_UNCHANGED.csv` | 对照结果 | 一键启动四文件未变 |

### 3.4 启动入口与脚本

| 文件 | 来源 | 证明 |
|---|---|---|
| `STARTUP_ENTRY_RAW.txt` | `Get-Content` 带行号 | `启动iT.vbs` 全文、`launcher.ps1` 111-210/337-390/409-477 关键段 |
| `SCRIPT_STATIC_STAGE14.txt` | `Select-String` + PowerShell Parser | 现有 DEPLOY/ROLLBACK 的 Copy-Item/备份/哈希/恢复/无事务日志事实 |

### 3.5 安全扫描

| 文件 | 来源 | 证明 |
|---|---|---|
| `SECURITY_SCAN.txt` | 正则扫描官方文件 | 未发现 PEM/GitHub Token/AWS Key/Bearer/Cookie 等高风险模式；未复制 settings 正文 |

## 4. 建议阅读顺序

1. `README.md`
2. `SOURCE_LINE_CORRECTION.md`
3. `TRANSACTION_RECOVERY_DESIGN.md`
4. `DEPLOYMENT_FAILURE_MATRIX.csv`
5. `ACL_PARENT_RESIDUAL_AUDIT.md`
6. `SETTINGS_ACL_AUDIT.md`
7. `ONE_CLICK_STARTUP_RECOVERY_DESIGN.md`
8. `EVIDENCE_INDEX.md`
9. `SHA256SUMS.txt` / `RAW_READBACK.csv`

## 5. 不上传/不索引

| 路径 | 原因 |
|---|---|
| `raw_tmp/` | 临时下载、旧候选副本；不属于官方交付 |
| `D:\iT\dsh-home\im-bridge\settings.json` | 只核哈希，正文敏感，未复制 |
| `D:\iT\dsh-home\im-bridge` 内其他状态/记忆文件 | 未读取、未复制 |
| Cookie/Token/密码/密钥 | 不采集、不上传 |

## 6. 复核提示

- 若要复核行号：先看 `SOURCE_LINE_CONTEXT.txt` 的 6193/6199 和 9099/9100，再看 `SOURCE_VERSION_PROOF.txt` 的 blob 一致性。
- 若要复核 ACL：先看 `ACL_PARENT_ACES.csv` 的 `Inherited` 列，再看 `ACL_PARENT_RESIDUAL_AUDIT.md` 的父目录风险。
- 若要复核启动：先看 `STARTUP_ENTRY_RAW.txt` 的 143-210 和 337-390，再看 `ONE_CLICK_STARTUP_RECOVERY_DESIGN.md` 的插入点。
- 若要复核事务：先看 `TRANSACTION_RECOVERY_DESIGN.md` 第 12 节 13 项对照，再看 `DEPLOYMENT_FAILURE_MATRIX.csv` 的 DF-09/10/11/16。
