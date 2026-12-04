# 第十八阶段：受限令牌技术勘误与隔离 VM 前置核验

- 阶段：第十八阶段
- 日期：2026-12-04
- 环境：`SK-20260803JBVI`，Windows 11 专业版，Build 26100；PowerShell 只读核验
- 性质：**设计/勘误/前置核验**；不实施、不修改生产、不创建 VM/账户/交换机、不编译/运行测试工具
- A/B 状态：均未选定；第十八阶段不替龙娘选择

## 1. 本阶段完成什么

1. 修订第十七阶段方案 A 的 `CreateRestrictedToken` / `TokenGroups` 误述：BA 不是从 `TokenGroups` 删除，而是变成 `SE_GROUP_USE_FOR_DENY_ONLY`；必须保存 Raw `Attributes`、逐位解析、`CheckTokenMembership`、AccessProbe。
2. 审查方案 A 的 `winsta0\default` 与官方“受限应用应在非默认桌面运行”的冲突；结论为 **YES，冲突未解决**；Medium Integrity 不能替代非默认桌面要求。
3. 把 A/B 执行顺序改为 **先 B 后 A**；测试顺序不等于方案选定。
4. 对 Windows 主机做只读 VM 前置核验；结论为 **当前不具备创建隔离 VM 的条件**：Hyper-V 全 Disabled、固件虚拟化 No、无 Internal Switch、防火墙全关、资源紧张。
5. 审查 `TokenProbe`/`AccessProbe`/`StartupGateProbe` 等工具；当前无源码/二进制/SHA，设计不足以支撑 A-TOK-02/权限矩阵/fail-closed，结论 **NO**。
6. 复核生产未变化：Stage17 13/13 SHA PASS；生产 `index.js`/候选/launcher/settings/panel/VBS/DSH exe 哈希一致；无 `iT-DSH`、无新事务、无 DSH/8787/NapCat/panel 服务。

## 2. A–K 结论

| 问题 | 结论 | 关键依据 |
|---|---|---|
| A. A-TOK-02 是否已按 deny-only 正确修订？ | **YES（Stage18 规范性修订）；Stage17 原文件仍含旧错误** | `TOKEN_GROUPS_DENY_ONLY_CORRECTION.md`：BA SID 可存在；`0x10` set、`0x04/0x02` clear；`CheckTokenMembership=FALSE`；BA-only Allow ACE=DENIED；Deny ACE 保留 |
| B. 是否能区分 BA 不存在、BA deny-only、BA enabled？ | **YES（设计上）；实测 NO/未验证** | `BA_ABSENT`/`BA_DENY_ONLY`/`BA_ENABLED`/`BA_OTHER_DISABLED`/`BA_INCONSISTENT` 分类器 + Raw Attributes + `CheckTokenMembership` + AccessProbe；但 TokenProbe 尚无源码/二进制 |
| C. 方案 A 是否存在无法满足 DSH GUI 默认桌面需求的安全冲突？ | **YES** | 官方 `Restricted Tokens` 要求受限应用跑非默认桌面；A 使用 `winsta0\default`；Medium 不能替代 |
| D. 非默认桌面是否具有可接受的 DSH 用户体验？ | **NO / NOT VERIFIED（当前不可接受）** | `WinSta0\DSH` 需切换；同一时刻只有一个输入桌面；托盘/剪贴板/拖放/IME/通知/语音未验证；独立 Window Station 不能显示 UI |
| E. 是否应先测 B 再测 A？ | **YES** | `ROUND18_TEST_ORDER.md`；B 先建立标准账户/兼容性基线，A 再验 deny-only/桌面/启动门 |
| F. Windows 主机是否具备建立隔离 VM 的条件？ | **NO（当前）** | Hyper-V 功能族全 Disabled；`HypervisorPresent=False`；`vmms/vmcompute` 不存在；固件虚拟化 No；无 Internal Switch；资源紧张 |
| G. VM 网络是否能做到不连接生产环境？ | **YES（设计）；NOT PROVEN（当前）** | Internal Switch + 无 NAT + 无共享 + 无生产映射 + 主机防火墙；当前防火墙全关、无交换机/VM |
| H. TokenProbe、AccessProbe、StartupGateProbe 的设计是否可靠？ | **NO（当前不可批准）** | 无源码/SHA/编译产物；TokenProbe 缺 Raw Attributes/bit decode/CheckTokenMembership；AccessProbe 缺逐权利；StartupGateProbe 缺 fail-closed 证明 |
| I. 是否具备下一阶段创建隔离 VM 的条件？ | **NO** | F 的阻断项未解决；工具未实现；A 桌面方案未定；无启用 Hyper-V/BIOS 授权 |
| J. 是否允许生产 ACL 修改？ | **NO** | 本阶段明确禁止；未修改 |
| K. 是否允许生产部署？ | **NO** | 无隔离 VM、无 A/B 选定、无工具验证、无启动门实现、无回滚验证 |

## 3. 交付文件（固定 14 份）

| 文件 | 内容 |
|---|---|
| `README.md` | 本文件；阶段范围、A–K、清单 |
| `TOKEN_GROUPS_DENY_ONLY_CORRECTION.md` | deny-only 规范勘误；Raw Attributes/三态分类/AccessProbe |
| `RESTRICTED_DESKTOP_SECURITY_REVIEW.md` | 默认桌面冲突、非默认桌面/UI broker/Medium 分析、D-01..D-07 标准 |
| `RESTRICTED_TOKEN_TEST_CASES_REVISION.csv` | A-TOK-02 及 token 测试修订；BA 三态/Allow/Deny fixture |
| `ROUND18_TEST_ORDER.md` | B→A 顺序、轮次目标、准入/禁止、非最终选定 |
| `VM_HOST_PREFLIGHT.md` | Windows 主机只读核验；Hyper-V/固件/资源/网络/SMB |
| `VM_RESOURCE_BUDGET.csv` | vCPU/RAM/VHDX/证据/快照预算与 fit 状态 |
| `VM_NETWORK_ISOLATION_REVIEW.md` | Internal Switch/无外网/无共享/无生产映射设计与现状 |
| `TEST_TOOL_DESIGN_AUDIT.md` | 六工具设计审查、最低输出契约、fail-closed 矩阵、放行条件 |
| `ROUND18_REMAINING_BLOCKERS.md` | 剩余阻塞项、生产回归、允许/禁止、下一阶段准入 |
| `EVIDENCE_INDEX.md` | 本地证据与官方文档索引 |
| `RAW_READBACK.csv` | GitHub Raw 回读结果（13 个非自身文件） |
| `SHA256SUMS.txt` | 11 个内容文件 SHA256（不含 SHA/RAW/清单） |
| `FILE_MANIFEST.csv` | 12 个文件长度/SHA256（不含 RAW/清单自身） |

## 4. 关键事实

### 4.1 deny-only

- `CreateRestrictedToken` 禁用 SID 时：打开 `0x10`，关闭 `0x04`/`0x02`；其他属性被忽略；`SID_AND_ATTRIBUTES.Attributes` 输入被忽略。
- BA 可以仍在 `TokenGroups`；`whoami /groups` 文字不是判定。
- `CheckTokenMembership` 只在 SID 存在且 `SE_GROUP_ENABLED` 时返回 TRUE；deny-only 返回 FALSE。
- 必须用 AccessProbe 验证 BA-only Allow ACE 被拒绝、BA Deny ACE 仍生效。

### 4.2 桌面

- 官方要求受限应用在非默认桌面；A 当前用 `winsta0\default`，冲突。
- `WinSta0` 是唯一交互窗口站；`WinSta0\DSH` 可切换显示，但同一时刻只有一个输入桌面；独立 Window Station 不能显示 UI。
- UIPI 不干预同完整性级别窗口消息；Explorer shell 是 Medium 标准用户；Medium 不是非默认桌面的替代方案。

### 4.3 主机

- Windows 11 Pro 10.0.26100；Ryzen 5 5600 6C/12T；15.91 GiB RAM；空闲 7.51 GiB；D: 空闲 266.97 GiB。
- Hyper-V 全 Disabled；`HypervisorPresent=False`；`vmms/vmcompute` 不存在；`Get-VMHost/Get-VMSwitch/Get-VM` 不可用。
- `Virtualization Enabled In Firmware: No`；BIOS/AMD-V 未确认启用。
- 主机防火墙 Domain/Private/Public 全关；1 个外部 NIC 192.168.1.4；`D$` 默认共享存在。
- 最低 VM 预算 250 GiB，余 16.97 GiB；8 GiB RAM 不 fit。

### 4.4 工具

- Stage17/18 与 `D:\Lab` 无 TokenProbe/AccessProbe/StartupGateProbe 源码或二进制。
- 当前设计无法支撑 A-TOK-02（缺 Raw Attributes/bit decode/CheckTokenMembership）与逐权利访问矩阵。
- 必须先补源码、编译、SHA256、负向测试；本阶段禁止编译/运行。

## 5. 生产回归

| 项 | 结果 |
|---|---|
| Stage17 `SHA256SUMS.txt` 13 项 | 13/13 PASS |
| 生产 `index.js` | 978,578 B；`865B23D1...AB086A` 一致 |
| 候选 `index.js` | 981,561 B；`AFF1C5E6...50C862` 一致 |
| `launcher.ps1` / `launcher.json` / `panel.bat` / `启动iT.vbs` | 哈希一致 |
| `settings.json` | 12,868 B；`1B509BE5...62515B` 一致；`settings.json.tmp` 不存在 |
| `DeepSeek Harness.exe` | 246,341,104 B；`96062A66...D3029A` 一致 |
| `D:\iT` ACL | Owner BA；Protected False；AU Modify 含 DELETE；BU RX；未改 |
| `iT-DSH` 用户/组 | 不存在 |
| DSH/8787/NapCat/panel | 无 DSH 进程/无相关监听/无相关服务 |
| 生产部署 | 未执行 |

## 6. 官方依据

- <https://learn.microsoft.com/en-us/windows/win32/api/securitybaseapi/nf-securitybaseapi-createrestrictedtoken>
- <https://learn.microsoft.com/en-us/windows/win32/secauthz/restricted-tokens>
- <https://learn.microsoft.com/en-us/windows/win32/secauthz/sid-attributes-in-an-access-token>
- <https://learn.microsoft.com/en-us/windows/win32/api/securitybaseapi/nf-securitybaseapi-checktokenmembership>
- <https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-token_groups>
- <https://learn.microsoft.com/en-us/windows/win32/winstation/window-stations>
- <https://learn.microsoft.com/en-us/windows/win32/winstation/desktops>
- <https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-switchdesktop>
- <https://learn.microsoft.com/en-us/previous-versions/dotnet/articles/bb625963(v=msdn.10)>

## 7. 边界

- 不修改 Stage17（保持不可变）；本阶段勘误是替代性规范。
- 不修改生产 ACL/Owner/继承、launcher、settings、源码。
- 不创建生产/VM 账户、组、事务目录、VM、VHDX、虚拟交换机。
- 不启用 Hyper-V、不改 BIOS、不改网络/防火墙/共享。
- 不启动 DSH/8787/NapCat/panel；不部署/回滚。
- 不读取真实记忆/会话/Cookie/Token/私钥。
- 不替龙娘选 A/B；测试顺序不等于最终选定。
