# 第十八阶段：证据索引

- 文档编号：STAGE18-EVIDENCE-01
- 日期：2026-12-04
- 说明：本索引只列出本阶段实际生成/读取的本地证据与官方依据；未读取真实记忆、会话、Cookie、Token、私钥或聊天正文。

## 1. 本阶段证据文件

| 文件 | 用途 | 关键结论 |
|---|---|---|
| `evidence/HOST_PREFLIGHT_RAW.txt` | 首次只读主机核验原始输出 | OS/Build、CPU、内存、D:、Hyper-V 功能、服务、命令、SMB、网络、进程 |
| `evidence/HOST_PREFLIGHT_FOCUSED.txt` | 聚焦 Hyper-V/资源/防火墙/SMB 的可读输出 | Hyper-V 全 Disabled；无 vmms/vmcompute；固件虚拟化 No；防火墙全关 |
| `evidence/HOST_PREFLIGHT_SUMMARY.json` | 机器可读摘要 | 资源/功能/共享/网卡状态 |
| `evidence/SYSTEMINFO_HYPERV_CHECK.txt` | `systeminfo` + `bcdedit` 交叉核验 | `Virtualization Enabled In Firmware: No`；无 hypervisorlaunchtype |
| `evidence/PRODUCTION_REGRESSION_AND_STAGE17_IMMUTABILITY.txt` | 生产回归 + Stage17 不变性 | Stage17 13/13 PASS；生产哈希一致；ACL/账户/服务未变 |
| `evidence/TOOL_PRESENCE_CHECK.txt` | 测试工具存在性 | Stage17/18 无源码/二进制；`D:\Lab` 不存在 |
| `evidence/OFFICIAL_DOC_EXCERPTS.txt` | 官方文档要点摘录 | deny-only/桌面/UIPI/窗口站关键原文 |

## 2. 官方文档

| 主题 | URL |
|---|---|
| `CreateRestrictedToken` | <https://learn.microsoft.com/en-us/windows/win32/api/securitybaseapi/nf-securitybaseapi-createrestrictedtoken> |
| `Restricted Tokens` | <https://learn.microsoft.com/en-us/windows/win32/secauthz/restricted-tokens> |
| `SID Attributes in an Access Token` | <https://learn.microsoft.com/en-us/windows/win32/secauthz/sid-attributes-in-an-access-token> |
| `CheckTokenMembership` | <https://learn.microsoft.com/en-us/windows/win32/api/securitybaseapi/nf-securitybaseapi-checktokenmembership> |
| `TOKEN_GROUPS` | <https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-token_groups> |
| `Window Stations` | <https://learn.microsoft.com/en-us/windows/win32/winstation/window-stations> |
| `Desktops` | <https://learn.microsoft.com/en-us/windows/win32/winstation/desktops> |
| `SwitchDesktop` | <https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-switchdesktop> |
| `Window Station and Desktop Creation` | <https://learn.microsoft.com/en-us/windows/win32/winstation/window-station-and-desktop-creation> |
| UIPI | <https://learn.microsoft.com/en-us/previous-versions/dotnet/articles/bb625963(v=msdn.10)> |

## 3. 第十七阶段引用

- 目录：`D:\iT\dsh-recall-readonly-round17-review-20261204`
- 关键文件：
  - `RESTRICTED_TOKEN_DESIGN_A.md`（旧“TokenGroups 不含 BA”表述；本阶段勘误）
  - `IDENTITY_COMPATIBILITY_MATRIX.csv`（C02 旧预期；本阶段勘误）
  - `ISOLATED_TEST_CASES.csv`（A-TOK-02 旧预期；本阶段勘误）
  - `ISOLATED_VM_TEST_ARCHITECTURE.md`（旧 A→B 顺序；本阶段改为 B→A）
  - `ROUND17_REMAINING_BLOCKERS.md`（生产基线/阻塞项）
- Stage17 的 13 个 SHA256SUMS 条目在本阶段复核为 13/13 PASS；Stage17 内容未被改写。

## 4. 未读取/未导出的内容

- 未读取真实 `.credentials.yaml`、`.env`、settings 正文、sessions、messages、Cookie、Token、私钥；
- 未读取 QQ/NapCat 聊天内容；
- 未复制生产 `D:\iT` 数据到 VM；
- 未编译/运行测试工具；
- 未创建 VM/账户/交换机/VHDX。
