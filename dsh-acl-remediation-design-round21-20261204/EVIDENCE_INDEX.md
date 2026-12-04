# 证据索引

## 1. 公开交付文件

公开上传目录：`dsh-acl-remediation-design-round21-20261204`

| 文件 | 类型 | 内容 | 敏感处理 |
|---|---|---|---|
| `README.md` | 报告 | 总览、A–J、关键数据 | 已脱敏 |
| `ACL_INHERITANCE_CHAIN.md` | 报告 | 根 ACE、继承链、统计口径 | SDDLSid 脱敏；无完整 SID |
| `ACL_ACE_EFFECTIVE_MATRIX.csv` | 数据 | 548 条 ACE 的路径/身份/掩码/位/风险标签 | 仅标准身份名；无 SID |
| `ACL_BASELINE_SDDL.csv` | 数据 | 84 路径 Owner/Group/DACL/保护位/ACE 数/SDDL 哈希 | SID=`S-1-REDACTED`；本机名=`LOCAL_MACHINE` |
| `PATH_ROLE_MAP.csv` | 数据 | 84 路径的代码/数据/写角色/敏感性 | 路径为产品相对结构；无凭据内容 |
| `PROCESS_ACCOUNT_DEPENDENCY.csv` | 数据 | 进程、父进程、账户、端口、读写、验证状态 | 无完整 SID；未知标 `UNKNOWN` |
| `SERVICE_WRITE_REQUIREMENTS.md` | 报告 | 服务写权限与原子替换 | 无凭据内容 |
| `LEAST_PRIVILEGE_ROLE_MATRIX.csv` | 数据 | 15 角色 × 12 资源类 | 设计值；无真实 ACL |
| `REMEDIATION_OPTIONS.md` | 报告 | 方案一/二比较 | 不实施 |
| `ELEVATED_ENTRY_SECURITY_PLAN.md` | 报告 | 入口完整性设计 | 无实现代码 |
| `ONE_CLICK_COMPATIBILITY_REVIEW.md` | 报告 | 一键启动兼容性 | 无实现 |
| `ROLLBACK_DESIGN.md` | 报告 | 回滚设计 | 不执行 |
| `MEMORY_METRIC_SEMANTIC_CORRECTION.md` | 报告 | 内存指标勘误 | 不修改脚本 |
| `BLOCKERS_AND_NO_GO.md` | 报告 | 阻塞项与 NO-GO | 无凭据内容 |
| `PRODUCTION_UNCHANGED.txt` | 证据 | 生产文件/ACL/服务不变复核 | 本机名=`LOCAL_MACHINE`；用户目录=`[LOCAL_USER]` |
| `EVIDENCE_INDEX.md` | 索引 | 本文件 | 已脱敏 |
| `RAW_READBACK.csv` | 证据 | GitHub Raw 回读结果：16 内容 MATCH、2 元数据 FINAL_METADATA、1 SELF | 已脱敏 |
| `SHA256SUMS.txt` | 证据 | 17 条运行哈希（16 内容 + RAW_READBACK）；元数据哈希见 FILE_MANIFEST | 已脱敏 |
| `FILE_MANIFEST.csv` | 索引 | 19 文件清单/大小/类别/逐文件哈希；自身为 SELF | 已脱敏 |

## 2. 本地证据（不上传）

| 路径 | 大小/规模 | 内容 | 保留原因 |
|---|---|---|---|
| `evidence\ACL_RAW.json` | 430,681 B | 84 路径的完整 Owner/Group/SID、原始 DACL SDDL、548 条 ACE | 含完整 SID/本机路径，公开会泄露 |
| 本机 `ACL_RAW.json` 的原始导出 | 同上 | 原始 SDDL/SID | 供未来回滚/复核 |
| `PRODUCTION_UNCHANGED_RAW.txt`（可选本地副本） | 本地保留 | 本机名/用户目录未脱敏的生产不变复核 | 仅本地审计；公开版为 `PRODUCTION_UNCHANGED.txt` |

## 3. 采集工具（本地）

| 路径 | 用途 |
|---|---|
| `Collect-ACL.ps1` | 只读 `Get-Acl` 采集；无 `Set-Acl`/`icacls` |
| `Build-PathRoleMap.ps1` | 由 ACL 基线生成路径角色图 |
| `Build-RoleMatrix.ps1` | 生成最小权限角色矩阵 |
| `Build-ProductionUnchanged.ps1` | 只读生成生产不变复核 |

这些脚本不是 19 份正式交付，不应作为生产部署脚本使用。

## 4. 上游固定参考

| 参考 | 用途 | 状态 |
|---|---|---|
| C2 `dee1b9a3770919a58dbf2ccf095a5a09f7448f5a` | 第二十阶段补充审查固定 commit | 未修改 |
| 原第二十阶段 `63079176183195f8e208902985028778f81e578c` | 第二十阶段固定 commit | 未修改 |
| `D:\iT\dsh-crash-diagnostic-round20-followup-20261204` | 15 个 C2 文件；14 MATCH + 1 SELF | 只读参考 |
| `D:\iT\dsh-crash-diagnostic-round20-20261204` | 19 个原第二十阶段文件 | 只读参考 |

## 5. 生产源码/入口证据

| 路径 | 已核验内容 |
|---|---|
| `D:\iT\launcher\启动iT.vbs` | `ShellExecute` + `runas`；无签名 |
| `D:\iT\launcher\launcher.ps1` | `Test-Admin`/`RunAs`、mutex、taskkill、Job Object、启动顺序 |
| `D:\iT\launcher\launcher.json` | DSH/NapCat/panel 路径、端口、日志、超时 |
| `D:\iT\launcher\panel.bat` | `cd web-ui` + `npm run dev:all` |
| `D:\iT\digital-life-core\web-ui\server\bridge.mjs` | state/settings/genome 写入；非原子；8787 |
| `D:\iT\dsh-im-bridge\index.js` | dataDir、settings 原子写、memory/transaction/device-sync 等 |
| `D:\iT\dsh-im-bridge\tools\start-local-stack.ps1` | 8777 手动栈；写 `D:\CodexData`/`%LOCALAPPDATA%` |
| `C:\Users\[LOCAL_USER]\...\DeepSeek Harness.exe` | 246,341,104 B；SHA256 `96062A...`；Authenticode `Valid` |

## 6. 运行时证据

- 采集时 DSH 进程 0；`local-model-server` 0；8777/8787 未监听。
- WER LocalDumps DSH 键不存在；WERSVC `Stopped/Manual`；`procdump.exe` 不存在。
- 未启动任何服务；DSH 运行账户/子进程/插件令牌均 `UNKNOWN`。
- 未创建独立标准账户，不能做标准账户实际写入测试；相关结论只能是 `NOT_VERIFIED`。

## 7. 脱敏说明

- 公开 `ACL_BASELINE_SDDL.csv` 原 SID → `S-1-REDACTED`；本机名 → `LOCAL_MACHINE`。
- `PRODUCTION_UNCHANGED.txt` 本机名 → `LOCAL_MACHINE`；`C:\Users\[LOCAL_USER]` → `C:\Users\[LOCAL_USER]`。
- `ACL_ACE_EFFECTIVE_MATRIX.csv` 只保留 `Authenticated Users`、`BUILTIN\Users`、`BUILTIN\Administrators`、`SYSTEM` 等标准身份名，无用户 SID。
- `D:\iT\dsh-home\.credentials.yaml` 只作为路径角色标记，未读取内容，未在公开文件中输出凭据内容。
- 原始 `ACL_RAW.json` 不上传；如需复核，走本地受控审阅。

## 8. 复核入口

1. `README.md` → A–J 结论。
2. `ACL_INHERITANCE_CHAIN.md` → 根 ACE 和传播链。
3. `ACL_ACE_EFFECTIVE_MATRIX.csv` → 548 条 ACE 明细。
4. `PATH_ROLE_MAP.csv` → 84 路径角色。
5. `PROCESS_ACCOUNT_DEPENDENCY.csv` → 进程/账户/端口。
6. `LEAST_PRIVILEGE_ROLE_MATRIX.csv` → 15 角色 × 12 资源类。
7. `REMEDIATION_OPTIONS.md` → 方案一/二。
8. `BLOCKERS_AND_NO_GO.md` → 为什么 NO-GO。
9. `PRODUCTION_UNCHANGED.txt` → 生产不变。
10. `RAW_READBACK.csv` / `SHA256SUMS.txt` → 上传后完整性。


