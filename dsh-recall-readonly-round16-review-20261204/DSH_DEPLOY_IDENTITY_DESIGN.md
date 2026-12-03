# DSH_DEPLOY_IDENTITY_DESIGN（DSH 与 DEPLOY 运行身份隔离方案比较）

生成时间：2026-12-04（Asia/Shanghai）
性质：设计比较；不实施、不修改 launcher、不建账户、不启停 DSH。
目标：在保持原“一键启动 iT”入口不变的前提下，把管理员部署/恢复身份与 DSH 日常运行身份分开。

## 0. 结论先行

| 问题 | 结论 | 证据等级 |
|---|---|---|
| 当前 DSH 是否以管理员运行 | **按启动链推断 YES；实际 token NOT VERIFIED** | 静态/日志 |
| 当前 ACL 能否隔离 DSH 与 DEPLOY | **NO（若 DSH 为管理员）** | 设计推演 |
| 保留一键入口能否实现身份分离 | **YES，但必须改启动链的“创建 DSH 进程”这一步** | 设计 |
| 是否有至少两种可比较方案 | **YES：A 受限令牌；B 独立标准账户** | 设计 |
| 是否已有可实施最终方案 | **NO**；需龙娘审查 + 隔离测试 | 设计 |
| 本阶段是否选择实施 | **NO** | 只读 |

一句话：一键入口可以不变，但“launcher 管理员启动 DSH”这一步必须变。要么给 DSH 一个去掉 Administrators 的受限令牌（方案 A），要么给 DSH 一个独立标准账户（方案 B）。只改 ACL 不改启动令牌，隔离不了。

## 1. 真实身份与组成员关系

### 1.1 当前本机事实

| 身份 | SID/组成员 | 当前状态 |
|---|---|---|
| `SK-20260803JBVI\Administrator` | S-1-5-21-713698160-787917150-4291567767-500；`BUILTIN\Administrators` 成员 | 当前交互用户；高完整性 |
| `BUILTIN\Administrators` | S-1-5-32-544 | 当前只有 Administrator 一个成员 |
| `NT AUTHORITY\SYSTEM` | S-1-5-18 | 服务/系统 |
| `BUILTIN\Users` | S-1-5-32-545 | 标准用户组 |
| `NT AUTHORITY\Authenticated Users` | S-1-5-11 | 所有已认证用户 |
| `DEPLOY` | **当前不存在** | 设计角色；建议独立标准本地账户 |
| `DSH` | **当前不存在** | 设计角色；方案 A 为受限令牌，方案 B 为独立标准账户 |

证据：`evidence/LOCAL_IDENTITIES.txt`。

### 1.2 设计身份定义

| 代号 | 建议真实身份 | 必须满足 |
|---|---|---|
| `BA` | `BUILTIN\Administrators` | 只用于管理员/恢复门；不用于 DSH 日常运行 |
| `SYSTEM` | `NT AUTHORITY\SYSTEM` | 服务/系统；可用于恢复 |
| `DEPLOY` | 独立标准本地账户，例如 `SK-20260803JBVI\iT-Deploy` | 只在 `BUILTIN\Users`，不在 Administrators；无调试/备份/还原/取得所有权特权 |
| `DSH` | 方案 A：Administrator 的受限令牌；方案 B：独立标准账户 `SK-20260803JBVI\iT-DSH` | 不能有 Enabled 的 `BUILTIN\Administrators`；中完整性；无危险特权 |
| `BU` | `BUILTIN\Users` | 普通用户；对敏感目录无写 |
| `AU` | `NT AUTHORITY\Authenticated Users` | 不再作为写权限来源 |

> 关键：`DEPLOY` 不能是管理员。如果部署必须用 Administrator，那么 `DEPLOY` 就是 BA，和 DSH 的隔离就回到“DSH 是否管理员”的问题，ACL 无法区分。

## 2. 方案 A：管理员 launcher + DSH 受限令牌

### 2.1 机制

1. launcher 仍自提权为管理员（现有行为不变）。
2. 在启动 DSH 前，launcher 用 `OpenProcessToken(GetCurrentProcess())` 取得自己的管理员令牌。
3. 用 `CreateRestrictedToken` 创建受限令牌：
   - `SidsToDisable` 包含 `BUILTIN\Administrators`（设为 deny-only）；
   - `DISABLE_MAX_PRIVILEGE` 删除除 `SeChangeNotifyPrivilege` 外的特权；
   - `LUA_TOKEN` 生成 LUA 令牌；
   - 通过 `SetTokenInformation(TokenIntegrityLevel)` 把完整性设为 Medium（如果 LUA_TOKEN 没有自动做到，必须显式设并校验）。
4. 用 `CreateProcessAsUser` 以该受限令牌启动 DSH；子进程/插件/Node 继承受限令牌。
5. 启动后用 `OpenProcessToken` 读取 DSH 实际 token，逐项校验；不符则终止 DSH 和 Job Object，`exit 90`。

官方依据：

- `CreateRestrictedToken` 可以禁用 SID、删除特权、设置 restricting SIDs；访问检查是两遍，只有两遍都允许才允许。
- `CreateRestrictedToken` 生成受限令牌后，可用 `CreateProcessAsUser` 启动进程；如果用自己令牌的受限版本，调用者不需要 `SeAssignPrimaryTokenPrivilege`。
- `TokenElevationType` / `TokenIntegrityLevel` 可用 `GetTokenInformation` 读取。

### 2.2 优点

| 维度 | 评价 |
|---|---|
| 一键入口 | 不变；launcher 内部处理 |
| 新增账户/密码 | 不需要 |
| 凭据管理 | 不需要 |
| 子进程继承 | DSH 及其 Node/插件子进程继承受限令牌 |
| ACL 区分 | 可用“BA 组” vs “BU/DSH 受限”区分；但 TokenUser 仍是 Administrator |
| 桌面/模型/语音/QQ | DSH 仍在当前会话、Medium 完整性，桌面交互大概率可用；需实测 |
| 程序目录 | 当前 DSH 程序目录给 Administrator FullControl，受限令牌的 TokenUser 仍是 Administrator，能读/执行；不需改程序目录 ACL |
| 启动链改动 | 只改“创建 DSH 进程”这一段，改动较小 |
| 最小权限 | 去掉 BA、危险特权；比当前管理员令牌小很多 |

### 2.3 缺点/风险

| 风险 | 说明 |
|---|---|
| TokenUser 仍是 Administrator | ACL 不能只靠“用户 SID”区分 DSH 和 Administrator；必须确保敏感路径没有给 `Administrator` 用户的 ACE，只用 BA 组 ACE |
| 受限令牌仍可能带 linked token | `TokenElevationTypeLimited` 可能关联高完整性令牌；必须校验 `TokenLinkedToken` 不可用/不可利用，且移除 `SeAssignPrimaryToken` 等 |
| 重新提权 | 如果 DSH 能找到 UAC/计划任务/服务等路径，可能重新提权；需测试 |
| 子进程 | Electron/Node/插件可能启动 `cmd/powershell`；它们继承受限令牌，需逐个验证 |
| ACL 设计更绕 | 需要把“DSH 专用写”授予 `Administrator` 用户 SID（仅 settings/data），而不是授予 BA 组；否则 DSH 拿不到 |
| 程序目录 | 当前 `Administrator` FullControl 对 DSH 可用；但这也意味着 DSH 可写程序目录（如果目录 ACL 没改）。需要把程序目录改为 BA/SYSTEM Full + `Administrator` ReadAndExecute，避免 DSH 改自己的 exe |
| 无法真正 SID 隔离 | DSH 和 Administrator 仍是同一个用户 SID；审计/日志上难区分 |

### 2.4 方案 A 的 ACL 前提

- 敏感路径（插件、事务、launcher、生产代码）**不能**有 `SK-20260803JBVI\Administrator` 用户的 Allow ACE；只能有 BA 组 ACE（DSH 的 BA 是 deny-only，不会命中）。
- DSH 需要读插件：给 `BUILTIN\Users` ReadAndExecute（DSH 令牌有 BU Enabled）。
- DSH 需要写 settings/data：给 `SK-20260803JBVI\Administrator` 用户 Modify（仅这些路径），不给 BA 组。
- DSH 不能写事务：事务目录没有 Administrator 用户 ACE，也没有 BU/AU ACE；DSH 的 BA 是 deny-only，进不去。
- 启动门校验 BA 是 deny-only；如果发现 Enabled，立即失败。

### 2.5 方案 A 的结论

**可作为低改动原型**：不新增账户，一键入口不变，能去掉管理员组和危险特权。但它不是“真正 SID 隔离”，ACL 必须非常小心地避免 `Administrator` 用户 ACE 泄漏到敏感路径。是否可用于生产，需要龙娘审查 + 隔离测试。

## 3. 方案 B：管理员 launcher + 独立标准账户 DSH

### 3.1 机制

1. launcher 仍自提权为管理员。
2. 管理员 launcher 完成恢复门/事务准备。
3. 用以下任一方式以独立标准账户 `iT-DSH` 启动 DSH：
   - `LogonUser` + `CreateProcessAsUser`（需要 `SeAssignPrimaryToken`/`SeIncreaseQuota`，管理员可启用）；
   - 计划任务（以 `iT-DSH` 运行，Medium，交互式）；
   - 专用服务/代理（以 `iT-DSH` 运行，受托启动）。
4. DSH 子进程/插件继承 `iT-DSH` 标准令牌。
5. 启动后读取实际 token，校验 `TokenUser=iT-DSH`、无 BA、Medium、Limited；不符则停止。

### 3.2 优点

| 维度 | 评价 |
|---|---|
| 一键入口 | 不变；launcher 内部处理 |
| 真正 SID 隔离 | DSH 有独立 SID；ACL 可精确授予/拒绝 |
| ACL 清晰 | 敏感路径只给 BA/SYSTEM；DSH 无 ACE；settings/data 只给 DSH |
| 审计 | 进程/文件 Owner 可区分 DSH 与 DEPLOY/BA |
| 管理员组 | DSH 不在 Administrators，BA ACE 不适用 |
| 凭据 | 可用本地账户 + DPAPI/计划任务；不需要用户每次输入 |
| 最小权限 | 标准用户 + 只给必要目录写 |

### 3.3 缺点/风险

| 风险 | 说明 |
|---|---|
| 新增账户/密码 | 需要创建 `iT-DSH` 标准账户；密码/凭据要管理 |
| 程序目录 ACL | 当前 `DeepSeek Harness` 程序目录只给 BA/SYSTEM/Administrator；`iT-DSH` 不能读/执行。必须给 `iT-DSH` ReadAndExecute（或把程序移到 `D:\iT` 并授权） |
| 用户配置文件/AppData | DSH 可能把缓存/配置写到 `%APPDATA%`；独立账户的 profile 不同，可能丢配置或需要迁移；`DSH_HOME` 已指向 D 盘，但 Electron/Chromium 缓存仍可能在用户 profile |
| 桌面交互 | 需要 `CreateProcessAsUser` 在同一 session 或计划任务“交互式”；否则 DSH 窗口/托盘可能不显示 |
| QQ/NapCat/模型/语音 | DSH 以标准用户启动后，能否访问 NapCat 端口、模型服务、语音设备、桌面 API，需要逐项测试；NapCat 当前由管理员 launcher 启动，DSH 通过 localhost 连接通常可以，但桌面控制/语音可能受 session/权限影响 |
| 重启/故障恢复 | 需要重新 `LogonUser`/计划任务；凭据不可用时要 fail-closed |
| 启动链改动 | 比方案 A 大：账户、凭据、计划任务/服务、profile、程序目录 ACL 都要动 |
| 一键启动 | 仍可一键，但 launcher 内部要处理账户登录和失败提示；不能新增用户步骤 |

### 3.4 方案 B 的 ACL 前提

- `D:\iT\dsh-im-bridge`：BA/SYSTEM Full；DEPLOY `Modify, ChangePermissions`（三文件）；`iT-DSH` ReadAndExecute；BU read；AU none。
- `D:\iT\dsh-home\im-bridge`：BA/SYSTEM Full；`iT-DSH` `ReadAndExecute, Write, DeleteSubdirectoriesAndFiles`（无目录 DELETE）；DEPLOY none；BU/AU none。
- `settings.json`：BA/SYSTEM Full；`iT-DSH` Modify；DEPLOY none；BU/AU none。
- 事务目录：BA/SYSTEM Full；DEPLOY 受限；`iT-DSH` 无 ACE；BU/AU none。
- `D:\iT\launcher`：BA/SYSTEM Full；BU/`iT-DSH` ReadAndExecute；DEPLOY ReadAndExecute；AU none。
- 程序目录：BA/SYSTEM Full；`iT-DSH` ReadAndExecute；`Administrator` 用户不再 Full（改为 ReadAndExecute）；AU/BU none。
- 数据子目录清单需要枚举；不能只保护 `im-bridge` 而让 `dsh-home\sessions` 仍 AU Modify。

### 3.5 方案 B 的结论

**真正的 SID 隔离，适合作为生产目标**；但改动面大，程序目录、profile、桌面/QQ/模型/语音都要实测。不是本阶段能实施的。

## 4. 两案逐项比较（按用户要求）

| 维度 | 方案 A：受限令牌 | 方案 B：独立标准账户 |
|---|---|---|
| 一键启动入口 | 不变 | 不变（launcher 内部登录/计划任务） |
| 是否需要逐个启动插件 | 不需要；DSH 自己拉插件，子进程继承受限令牌 | 不需要；DSH 自己拉插件，子进程继承标准令牌 |
| DSH 读 settings | 需要：给 `Administrator` 用户（仅 settings/data）读/写；或给 BU 读 + 专用写 | 需要：给 `iT-DSH` 读/写 |
| DSH 写 settings | 可以；`Administrator` 用户 Modify（仅 settings） | 可以；`iT-DSH` Modify |
| DSH 读插件 | 可以；BU ReadAndExecute | 可以；`iT-DSH` ReadAndExecute |
| DSH 写插件 | 不可以（敏感路径无 Administrator/BU 写 ACE；BA deny-only） | 不可以（只读 ACE） |
| DSH 读/写记忆/日志 | 需要：`Administrator` 用户 Modify 仅数据目录；日志在数据目录 | 需要：`iT-DSH` Modify 仅数据目录 |
| DSH 访问事务目录 | 不可以（无 ACE；BA deny-only） | 不可以（无 ACE） |
| 桌面/窗口/托盘 | Medium + 当前 session，大概率可用；需实测 | 需交互式登录/同 session；需实测 |
| 模型/语音/QQ 依赖 | 子进程继承受限令牌；localhost 连接通常可用；需实测 | 标准账户；端口可连；桌面/语音需实测 |
| 子进程身份继承 | 继承受限令牌（无 BA、Medium） | 继承 `iT-DSH` 标准令牌 |
| 重启/故障恢复 | launcher 重新创建受限令牌；无凭据问题 | 需要重新登录/计划任务；凭据不可用则 fail-closed |
| 凭据管理 | 无新增密码 | 需要本地账户密码/DPAPI/计划任务凭据 |
| 权限最小化 | 去掉 BA/危险特权；但 TokenUser 仍是 Administrator | 标准用户；SID 隔离最干净 |
| ACL 区分能力 | 依赖“BA 组 vs Administrator 用户”区分；敏感路径不能有 Administrator 用户 ACE | 直接按 `iT-DSH` SID 区分，最清晰 |
| 启动链改动范围 | 小：只改 DSH 启动那一步 | 大：账户/凭据/计划任务/程序目录/profile |
| 程序目录 | 当前 Administrator FullControl 可用；需改为 ReadAndExecute 防 DSH 改 exe | 必须给 `iT-DSH` ReadAndExecute；可能还要迁移/复制程序 |
| 审计/可观测 | DSH 与 Administrator 同一 User SID，难区分 | 进程/文件 Owner 可区分 |
| 测试成本 | 中 | 高 |
| 生产风险 | 中；linked token/ACL 漏 ACE 风险 | 中高；桌面/QQ/模型/profile 兼容风险 |
| 适合阶段 | 低改动原型/过渡 | 生产目标（若兼容性测试通过） |

## 5. 共同前提（两案都必须）

1. **先保护 launcher**：`D:\iT\launcher` 及 `launcher.ps1`/`launcher.json`/`启动iT.vbs` 必须 Protected DACL，BA/SYSTEM Full，BU ReadAndExecute，AU 无写。否则任何方案都能被改启动脚本绕过。
2. **先保护生产代码/settings/插件**：当前 AU Modify 必须去掉；否则标准用户可直接改代码/settings/插件，不需要 DSH。
3. **DSH 令牌必须校验**：不能只看 `whoami`；必须读实际进程 token。
4. **DSH 不能访问事务目录**：事务目录无 DSH/BU/AU ACE；DSH 的 BA 必须 deny-only（方案 A）或不存在（方案 B）。
5. **DEPLOY 必须是标准账户**：如果 DEPLOY 是 BA，DSH/DEPLOY 隔离没有意义。
6. **一键入口不变**：不新增快捷方式、不要求用户逐个启动插件；所有身份切换在 launcher 内部完成。
7. **失败 fail-closed**：令牌创建/校验失败，`exit 90`，不启动 NapCat/panel/8787/DSH。
8. **隔离测试**：普通账户、DSH 身份、DEPLOY 身份、BA/SYSTEM 四类主体逐项测试；生产不测试。

## 6. 建议（供龙娘审查，不实施）

| 项 | 建议 |
|---|---|
| 短期原型 | **方案 A**：改动小、无账户/密码；先验证 DSH 在受限令牌下能否正常启动、桌面/QQ/模型/语音是否可用 |
| 生产目标 | **方案 B**：如果方案 A 出现 linked token/ACL 漏 ACE/子进程提权问题，转独立标准账户；真正 SID 隔离 |
| 不能做 | 只改 ACL、不改启动令牌；或继续让 DSH 以管理员运行 |
| 不能做 | 给 DSH 单独 ReadAndExecute 但保留 BA FullControl；BA Allow 会覆盖 |
| 不能做 | 给事务目录加广泛 Deny 来挡 DSH；会误伤管理员 |
| 下一步 | 龙娘审查两案；选择一案写隔离测试代码；先在独立 VM/隔离卷验证，再谈生产 |

## 7. 结论

| 项 | 结论 |
|---|---|
| F. 保留一键入口时如何实现管理员部署/恢复与 DSH 日常运行身份分离 | **有两条可比较路径：A 受限令牌，B 独立标准账户；均需改 DSH 启动那一步，不能只改 ACL** |
| 是否已选定 | **NO**；交龙娘审查 |
| 是否已实施 | **NO** |
| 当前 DSH 是否管理员 | **按启动链 YES；实际 token NOT VERIFIED** |
| 当前 ACL 是否能隔离 | **NO** |
