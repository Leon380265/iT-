# EVIDENCE_INDEX（第十五阶段证据索引）

## 0. 说明

本索引列出第十五阶段交付包内的正式文件与证据文件。稳定交付文件的字节数和 SHA256 以 `SHA256SUMS.txt` / `FILE_MANIFEST.csv` 为准；`STAGE15_FILE_LIST.txt`、`STAGE15_LOCAL_HASHES.txt`、`evidence/RAW_READBACK_LOCAL.csv` 是辅助清单，最终以 `RAW_READBACK.csv` 的逐文件回读为准。

本阶段为**只读取证 + 设计修正**，没有生产变更、ACL 变更、服务启停。

## 1. 主文档

| 文件 | 作用 | 关键结论 |
|---|---|---|
| `README.md` | 总览、A–F、基线、交付索引 | A/B 设计 YES；C/D/E/F 设计条件；当前不可上线 |
| `REPLACEFILE_DURABILITY_AUDIT.md` | `ReplaceFileW` 持久性边界审计 | `REPLACEFILE_WRITE_THROUGH` 不受支持；单文件原子≠断电持久 |
| `WINDOWS_FLUSH_GUARANTEES.md` | Windows 刷新/写穿 API 保证矩阵 | `Flush(true)`/`WriteThrough`/`FlushFileBuffers` 不能证明任意断电目录项持久 |
| `TRANSACTION_DIRECTORY_ACL_AUDIT.md` | 事务目录与相关路径 ACL 只读审计 | 事务目录不存在；默认会继承 AU Modify；当前 ACL FAIL |
| `ACL_DESIGN_REVISION.md` | 插件/settings/事务三套 ACL 修正方案 | 无 Deny；protected DACL；职责分离；保留 `saveSettings` temp+rename |
| `STARTUP_RECOVERY_SECURITY_GATE.md` | 一键启动恢复门设计 | 插入 210/212 之间；ACL/Owner/重解析/journal/备份/暂存/目标校验；失败不启动 |
| `POWER_FAILURE_TEST_PLAN.md` | 强杀/断电/重启恢复测试计划 | 隔离卷、普通测试账户、VM/物理断电分层；未执行 |
| `DEPLOYMENT_BLOCKERS.md` | 部署阻塞项 | 历史 10 项未关闭 + 新增 14 项；不可部署 |
| `P1_LINE_CONFLICT.md` | 固定 Raw 行号冲突 | 6155/9048 不可复现；保留 P1 |
| `STAGE14_MISSTATEMENT.md` | 第十四阶段错误表述修正 | 禁止 `REPLACEFILE_WRITE_THROUGH`；以第十五阶段为准 |

## 2. 证据文件

| 文件 | 内容 | 用途 |
|---|---|---|
| `evidence/OFFICIAL_DOC_FACTS.csv` | 22 条官方文档引文/URL | 证明 `ReplaceFileW`/`Flush`/`WriteThrough` 边界 |
| `evidence/ACL_STAGE15_RAW.json` | 10 个路径的 Owner/Group/Protected/Canonical/SDDL/ACE | ACL 原始证据 |
| `evidence/ACL_STAGE15_ACES.csv` | 68 条 ACE 明细 | 逐 ACE 复核 |
| `evidence/ACL_STAGE15_ICACLS.txt` | `icacls` 文本快照 | 第二路 ACL 证据 |
| `evidence/TRANSACTION_DIR_ABSENCE.txt` | 事务目录不存在 + 父目录继承 + 同类子目录实测 | 证明“默认会继承 AU Modify” |
| `evidence/STAGE15_BASELINE.csv` | 生产/候选/settings/launcher/stage14/stage13 before 快照 | 只读基线 |
| `evidence/POST_RUN_BASELINE.csv` | 收尾 after 快照 | 证明未变 |
| `evidence/NO_PRODUCTION_CHANGE.csv` | 生产/settings/候选/launcher 未变对照 | 只读边界 |
| `evidence/ONE_CLICK_STARTUP_UNCHANGED.csv` | 一键启动四文件未变 | 未改 launcher |
| `evidence/ACL_COMPARE.csv` | ACL before/after SDDL 对照 | 未改 ACL |
| `evidence/SERVICE_STATE.txt` | 进程/端口 before | DSH 未运行 |
| `evidence/SERVICE_STATE_AFTER.txt` | 进程/端口 after | 未启停服务 |
| `evidence/SOURCE_VERSION_PROOF.txt` | 固定 commit/blob/候选哈希 | 候选版本证明 |
| `evidence/REPO_STATE.txt` | 本地 GitHub 仓库 before | 上传基线 |
| `evidence/SECURITY_SCAN.txt` | 上传前安全扫描 | 无高风险敏感模式 |
| `evidence/RAW_READBACK_LOCAL.csv` | 上传前本地回读模板（可选） | 本地哈希 |
| `evidence/STAGE15_FILE_LIST.txt` | 交付文件清单 | 文件计数 |
| `evidence/STAGE15_LOCAL_HASHES.txt` | 本地哈希快照 | 与 SHA256SUMS 交叉 |

## 3. 复现命令（只读/隔离环境）

```powershell
# 文件哈希
Get-FileHash -Algorithm SHA256 -LiteralPath <path>

# ACL
Get-Acl -LiteralPath <path> | Format-List Owner,Group,AreAccessRulesProtected,AreAccessRulesCanonical,Sddl
(Get-Acl -LiteralPath <path>).Access |
  Select-Object IdentityReference,FileSystemRights,AccessControlType,IsInherited,InheritanceFlags,PropagationFlags
icacls <path>

# 重解析点
Get-Item -LiteralPath <path> -Force | Select-Object FullName,Attributes,LinkType,Target
fsutil reparsepoint query <path>

# 服务/端口
Get-Process | Where-Object { $_.ProcessName -match 'node|dsh|napcat|panel' }
Get-NetTCPConnection -LocalPort 8787 -ErrorAction SilentlyContinue
```

## 4. 敏感数据边界

| 类型 | 是否读取/复制 |
|---|---|
| `settings.json` 正文 | **否**；只核哈希/ACL |
| 真实记忆/会话内容 | **否** |
| Cookie / Token / 私钥 / 密码 | **否** |
| 生产源码正文 | **只读局部片段**（`saveSettings` 与候选行号证明） |
| 候选源码正文 | **只读局部片段**（`saveSettings` / 行号证明） |
| 事务目录内容 | **不存在**；未创建 |

## 5. 证据等级说明

| 标记 | 含义 |
|---|---|
| `Official` | 微软官方文档原文 |
| `Protocol reference` | 文件系统协议规范；仅背景，不当作 Win32 用户态保证 |
| `本地实测` | 本机只读命令输出 |
| `NOT VERIFIED` | 本阶段没有证据，不能当事实 |
| `设计` | 方案/伪代码；未实施 |

## 6. 已知限制

1. 事务目录不存在，其实际继承 ACL 未实测；用同类新目录作旁证。
2. 普通测试账户未创建，普通用户有效权限未实测。
3. 启动门未实现，未运行。
4. 强杀/断电测试未执行。
5. 绝对断电安全无官方保证；标 `NOT VERIFIED`。
6. P1 行号冲突未定论。
7. `D:\iT` 根窄修复未实施；不实施则启动门应失败。
8. `D:\` 根未修改；残余风险。
9. 插件 symlink 链接对象 DACL 未单独验证。
10. 第十四阶段文件保留原文；本阶段新文档覆盖错误表述。
