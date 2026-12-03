# STARTUP_RECOVERY_IDENTITY_DESIGN（一键启动恢复门 + DSH 身份校验设计）

生成时间：2026-12-04（Asia/Shanghai）
性质：设计；不修改 `launcher.ps1`，不启动 DSH/NapCat/panel，不创建事务目录。
目标：在保持原一键启动入口、不增加用户操作步骤的前提下，让管理员恢复门先完成恢复/校验，再以独立/受限身份启动 DSH；任何异常 fail-closed `exit 90`。

## 0. 结论先行

| 问题 | 结论 |
|---|---|
| 现有 launcher 是否有恢复门 | **NO**；第十五阶段只设计，未实现 |
| 现有门是否校验 DSH 实际令牌 | **NO**；第十五阶段伪代码只校验 ACL/事务，不读 DSH token |
| 恢复门是否应以管理员运行 | **YES**；需要读/写事务目录、恢复三份目标、校验 ACL/哈希 |
| DSH 是否应在恢复完成后以非管理员身份启动 | **YES（设计目标）**；当前是管理员，必须改启动令牌 |
| 门能否在失败时不启动 NapCat/panel/8787/DSH | **YES（设计条件）**；必须在任何服务启动前完成预检/令牌创建 |
| 门能否检测 DSH 令牌不符合设计 | **YES（设计条件）**；启动前 + 启动后两次校验 |
| 恢复失败是否 `exit 90` | **YES** |
| 是否修改 `launcher.ps1` | **NO**；本阶段只设计 |
| 是否已实现/测试 | **NO** |

一句话：恢复门要分成两段：第一段在启动任何服务之前，以管理员身份校验 ACL/事务/日志并恢复；第二段在启动 DSH 前创建/校验非管理员令牌，启动后再复核实际进程令牌。任何一段失败，都 `exit 90`，不启动 NapCat/panel/8787/DSH。

## 1. 现有 launcher 接入点

第十五阶段设计给出的插入点：

```text
210: # ★ 双击=重启 补丁结束
     <-- 恢复门在这里，内联执行
212: Add-Type -TypeDefinition @'
```

理由：旧实例清场已完成；`Add-Type`/Job/NapCat/panel/DSH 尚未开始；失败可直接 `exit`，不留半启动状态；不新增快捷方式/不拆分入口。

本阶段沿用这个插入点，但增加“DSH 令牌创建/校验”两段：

```text
[0] 路径/launcher 完整性预检
[1] 事务 ACL / Owner / Protected / 重解析预检
[2] ACTIVE / txn / journal / baseline / stage / anchors 校验 + 恢复
[3] 创建/校验 DSH 受限/独立令牌（在任何服务启动之前）
[4] 启动 NapCat / panel / 8787
[5] 以 DSH 令牌启动 DSH
[6] 启动后读取实际 DSH token，逐项复核
[7] 任何失败：停止 Job Object（如已启动）、写日志、`exit 90`
```

> 当前 launcher 先启动 NapCat/panel，再启动 DSH。为了做到“令牌失败不启动任何服务”，必须把“创建/校验 DSH 令牌”提前到第 349 行 NapCat 之前；这是启动链顺序调整，需龙娘审查。若不调整，则只能在 DSH 启动后回滚，不能满足“失败不启动 NapCat/panel”的最强要求。

## 2. 启动前预检（管理员身份）

### 2.1 launcher 完整性

| 检查 | 通过条件 | 失败码 |
|---|---|---|
| `D:\iT\launcher\launcher.ps1` ACL | Owner BA；Protected=True；AU/BU 无写 | `GATE_LAUNCHER_ACL` |
| `launcher.ps1` 哈希 | 等于批准的哈希/签名清单 | `GATE_LAUNCHER_HASH` |
| `launcher.json` ACL | Owner BA；Protected=True；AU/BU 无写 | `GATE_LAUNCHER_ACL` |
| `启动iT.vbs` / 快捷方式 | 只读；目标指向批准路径 | `GATE_LAUNCHER_ACL` |
| 当前进程 | 是管理员/高完整性；不是标准用户伪装 | `GATE_LAUNCHER_IDENTITY` |

> 注意：launcher 脚本自身的哈希自检不能替代 ACL；如果脚本可被改，自检也可被改。ACL 是主控制，哈希是纵深防御。

### 2.2 路径/事务 ACL

| 检查 | 通过条件 | 失败码 |
|---|---|---|
| `D:\iT` 存在、目录、非重解析 | 是 | `GATE_PATH_FAILED` / `GATE_REPARSE_FAILED` |
| `D:\iT` 当前 ACL | 若采用 Protected 重建：Protected=True；AU 自身无 DELETE；若未采用：记录残余风险，但门禁不得假装通过 | `GATE_ANCESTOR_ACL` |
| `D:\iT\dsh-deploy-state` 存在 | 是 | `GATE_TXN_ROOT_MISSING` |
| 事务根 Owner | BA/SYSTEM | `GATE_OWNER_FAILED` |
| 事务根 Protected | True | `GATE_ACL_FAILED` |
| 事务根 Canonical | True | `GATE_ACL_FAILED` |
| 事务根无 Deny | True | `GATE_ACL_FAILED` |
| BA/SYSTEM | 各 FullControl | `GATE_ACL_FAILED` |
| AU/BU/Everyone/Anonymous/INTERACTIVE | 无写/删/改 ACE | `GATE_ACL_FAILED` |
| DEPLOY | 不超过设计表 | `GATE_ACL_FAILED` |
| 子项 | 逐个递归：Owner/Protected/无重解析/无 AU/BU 写 | `GATE_CHILD_ACL_FAILED` |
| 符号链接/重解析 | 拒绝或按白名单校验 target | `GATE_REPARSE_FAILED` |
| 未知文件/目录 | 白名单外拒绝 | `GATE_CHILD_ACL_FAILED` |

### 2.3 事务内容

| 检查 | 通过条件 | 失败码 |
|---|---|---|
| `ACTIVE.json` | 可解析、schema 正确、txn 指针一致 | `GATE_ACTIVE_CORRUPT` |
| `txn.json` | schema/哈希/ACTIVE 一致 | `GATE_TXN_CORRUPT` |
| journal | 逐行解析、序号/前哈希链完整、头哈希匹配 anchors | `GATE_JOURNAL_CORRUPT` |
| baseline | 文件存在、哈希匹配 txn | `GATE_BACKUP_CORRUPT` |
| stage | 文件存在、候选哈希匹配批准清单 | `GATE_STAGE_CORRUPT` |
| 三份目标 | 分类为 BASELINE/CANDIDATE/MIXED，不出现 UNKNOWN/MISSING | `GATE_TARGET_UNKNOWN` |
| 恢复 | 需要回滚时逐文件恢复 + 验证 | `GATE_RECOVERY_FAILED` |

### 2.4 普通账户/DSH 可篡改检测

门禁认为异常：

1. `AreAccessRulesProtected` 从 true 变 false；
2. 出现 AU/BU/Everyone/Anonymous/INTERACTIVE 的写/删/改 ACE；
3. Owner 变成普通用户/组；
4. 子项 DACL 不继承自 protected 根，且不是显式更窄 ACL；
5. 出现重解析点（junction/symlink）；
6. ACTIVE/txn/journal/baseline/stage 哈希不符；
7. 白名单之外的未知文件/目录；
8. journal 出现“尾部追加但 anchors 未更新”的哈希不匹配；
9. `txn.json`/baseline 在封存后被写（mtime/哈希/ACE 变化）。

命中任一项：停止，不自动“修复 ACL”，不启动服务；记录现场，人工介入。

## 3. DSH 令牌创建/校验

### 3.1 方案 A（受限令牌）

在启动 DSH 前，由管理员 launcher：

1. `OpenProcessToken(GetCurrentProcess(), TOKEN_DUPLICATE|TOKEN_QUERY|TOKEN_ASSIGN_PRIMARY)`；
2. `CreateRestrictedToken`：
   - `SidsToDisable`：`BUILTIN\Administrators`；
   - `DISABLE_MAX_PRIVILEGE`；
   - `LUA_TOKEN`；
3. 如令牌完整性不是 Medium，用 `SetTokenInformation(TokenIntegrityLevel)` 设置 Medium；
4. 用 `GetTokenInformation` 校验候选 token（见 3.3）；
5. 校验通过后，用 `CreateProcessAsUser` 启动 DSH；子进程继承该 token。

### 3.2 方案 B（独立标准账户）

在启动 DSH 前，由管理员 launcher：

1. 用 `LogonUser`（`LOGON32_LOGON_INTERACTIVE` 或 `LOGON32_LOGON_BATCH`，按桌面需求）取得 `iT-DSH` 的 primary token；
2. 用 `CreateProcessAsUser` 启动 DSH（需要 `SeAssignPrimaryToken`/`SeIncreaseQuota`，管理员可启用；或使用计划任务）；
3. 确保进程在用户交互 session（否则桌面/托盘不显示）；
4. 用 `GetTokenInformation` 校验候选/实际 token。

### 3.3 Token 校验规则

| 字段 | 方案 A 通过条件 | 方案 B 通过条件 | 失败码 |
|---|---|---|---|
| `TokenUser` | `Administrator`（受限令牌） | `iT-DSH` | `GATE_DSH_TOKEN_USER` |
| `TokenOwner` | BA | BA 或 SYSTEM | `GATE_DSH_TOKEN_OWNER` |
| `TokenGroups` 中的 BA | **不存在或 `SE_GROUP_USE_FOR_DENY_ONLY`**；不能 Enabled | **不存在** | `GATE_DSH_TOKEN_GROUPS` |
| `TokenIntegrityLevel` | Medium（`S-1-16-8192`）或更低 | Medium 或更低 | `GATE_DSH_TOKEN_INTEGRITY` |
| `TokenElevationType` | `TokenElevationTypeLimited` | `TokenElevationTypeLimited`/Default（非 Full） | `GATE_DSH_TOKEN_ELEVATION` |
| `TokenElevation` | 0 | 0 | `GATE_DSH_TOKEN_ELEVATION` |
| `TokenIsRestricted` | true（方案 A） | false/true 均可；以组为准 | `GATE_DSH_TOKEN_RESTRICTED` |
| `TokenPrivileges` | 只有 `SeChangeNotifyPrivilege`（最多） | 无 SeDebug/SeImpersonate/SeAssignPrimaryToken/SeTakeOwnership/SeBackup/SeRestore/SeSecurity | `GATE_DSH_TOKEN_PRIVILEGE` |
| `TokenSessionId` | 当前交互 session | 当前交互 session | `GATE_DSH_TOKEN_SESSION` |
| `TokenLinkedToken` | 不可用/不可读，或明确不可利用 | 不适用 | `GATE_DSH_TOKEN_LINKED` |

> `whoami` 输出不能替代上述字段；必须对 DSH 进程句柄 `OpenProcessToken` + `GetTokenInformation`。

### 3.4 启动后复核

- DSH 启动后 3–5 秒内，按 PID 打开进程 token；
- 重复 3.3 全部字段；
- 如果 `TokenGroups` 出现 Enabled BA，或 Integrity=High，立即：
  1. 终止 DSH 进程；
  2. 关闭 Job Object（`KILL_ON_JOB_CLOSE`）终止 NapCat/panel；
  3. 关闭 8787/5173/6099 等端口；
  4. 写 `GATE_DSH_POSTSTART`；
  5. `exit 90`；
  6. 不进入守护循环。

### 3.5 子进程/插件身份

| 检查 | 通过条件 | 失败动作 |
|---|---|---|
| DSH 主进程 token | 符合 3.3 | 停止全部 |
| DSH 子进程（Node/插件/本地模型） | 继承 DSH token；无 BA Enabled、Medium | 停止子进程/全部 |
| NapCat/panel | 由 launcher/BA 启动，或按设计独立；不与 DSH 共享管理员 token | 记录；按设计 |
| 8787/5173/6099 | 仅本地监听；无未授权远程 | 记录/停止 |

## 4. 失败码

沿用第十五阶段 `GATE_*`，新增：

| 失败码 | 含义 | 服务是否启动 |
|---|---|---|
| `GATE_LAUNCHER_ACL` | launcher 目录/文件 ACL 异常 | 否 |
| `GATE_LAUNCHER_HASH` | launcher 哈希不符 | 否 |
| `GATE_LAUNCHER_IDENTITY` | 当前不是管理员/高完整性 | 否 |
| `GATE_DSH_TOKEN_CREATE` | 受限令牌/登录令牌创建失败 | 否 |
| `GATE_DSH_TOKEN_USER` | TokenUser 不符 | 否 |
| `GATE_DSH_TOKEN_OWNER` | TokenOwner 不符 | 否 |
| `GATE_DSH_TOKEN_GROUPS` | BA Enabled 或组不符 | 否 |
| `GATE_DSH_TOKEN_INTEGRITY` | 完整性不是 Medium/更低 | 否 |
| `GATE_DSH_TOKEN_ELEVATION` | ElevationType/Elevation 不符 | 否 |
| `GATE_DSH_TOKEN_RESTRICTED` | 受限标志不符 | 否 |
| `GATE_DSH_TOKEN_PRIVILEGE` | 含危险特权 | 否 |
| `GATE_DSH_TOKEN_SESSION` | Session 不符 | 否 |
| `GATE_DSH_TOKEN_LINKED` | linked token 可利用 | 否 |
| `GATE_DSH_POSTSTART` | 启动后实际 token 不符 | 是（随后停止） |
| `GATE_DSH_STOP_FAILED` | 停止 DSH/NapCat/panel 失败 | 是（记录并人工介入） |

原有：

`GATE_PATH_FAILED`、`GATE_REPARSE_FAILED`、`GATE_ANCESTOR_ACL`、`GATE_TXN_ROOT_MISSING`、`GATE_OWNER_FAILED`、`GATE_ACL_FAILED`、`GATE_CHILD_ACL_FAILED`、`GATE_ACTIVE_CORRUPT`、`GATE_TXN_CORRUPT`、`GATE_JOURNAL_CORRUPT`、`GATE_BACKUP_CORRUPT`、`GATE_STAGE_CORRUPT`、`GATE_TARGET_UNKNOWN`、`GATE_RECOVERY_FAILED`、`GATE_INTERNAL_ERROR`。

## 5. 一键启动流程（设计）

```text
用户双击 一键启动iT
 -> launcher 自提权为管理员（现有行为）
 -> 旧实例清场（现有）
 -> 恢复门：
     - 路径/launcher ACL/哈希
     - 事务根/子项 ACL/Owner/Protected/重解析
     - ACTIVE/txn/journal/baseline/stage/anchors
     - 需要时恢复三份目标 + 验证
     - 创建/校验 DSH 令牌（方案 A/B）
 -> 启动 NapCat
 -> 启动 panel/8787
 -> 以 DSH 令牌启动 DSH
 -> 启动后复核 DSH token
 -> 进入守护循环
```

任何失败：

```text
写 launcher 日志（不写 settings 正文/记忆/会话/Cookie/Token/私钥）
关闭 Job Object / 停止已启动服务
exit 90
不启动后续服务
```

## 6. 关键设计判断

| 项 | 结论 |
|---|---|
| 恢复门是否合理 | **YES**；管理员身份合理，因为要读/写事务目录、恢复文件、校验 ACL/哈希 |
| DSH 是否应在恢复后以非管理员启动 | **YES**；否则 BA FullControl 绕过所有 ACL |
| 恢复门能否读取事务目录/恢复文件/校验哈希 | **YES**（BA 身份） |
| DSH 是否完全不需要访问事务目录 | **YES**；无 ACE，门禁可验证 |
| 普通账户能否篡改 ACTIVE/txn/journal/baseline/stage | **NO（设计条件）**；Protected + 无 AU/BU ACE；stage 只有 DEPLOY 写 |
| 管理员与部署账户权限是否清晰分离 | **设计上 YES**；实际账户未建立 |
| 门能否检测 DSH 令牌不符合设计 | **YES（设计）**；启动前 + 启动后 |
| 恢复失败是否 fail-closed | **YES**；`exit 90`，不启动服务 |
| 是否修改 launcher.ps1 | **NO** |
| 是否已实现/测试 | **NO** |

## 7. 残余风险

1. 当前 `launcher.ps1` 是 AU Modify；不先保护 launcher，门禁可被改脚本绕过。
2. 当前 `D:\iT` 是 AU Modify；门禁的 `GATE_ANCESTOR_ACL` 会失败；不修 `D:\iT` 则无法通过（或必须书面接受 DoS 风险）。
3. 方案 A 的受限令牌仍可能有 linked token；必须实测。
4. 方案 B 的 `LogonUser`/计划任务需要凭据；凭据不可用要 fail-closed。
5. 当前 DSH 未运行；实际 token 未采样；所有“DSH 是管理员”的结论仍是启动链推断。
6. 没有隔离 VM/标准账户；门禁未实现/未测试。
7. 启动顺序调整（令牌校验在 NapCat 前）会改变 launcher 结构；本阶段不改，交龙娘审查。
