# 第十八阶段：TokenGroups / deny-only 技术勘误（规范性修订）

- 文档编号：STAGE18-ERRATA-01
- 阶段：第十八阶段（受限令牌技术勘误与隔离 VM 前置核验）
- 日期：2026-12-04
- 适用对象：第十七阶段 `RESTRICTED_TOKEN_DESIGN_A.md`、`IDENTITY_COMPATIBILITY_MATRIX.csv`、`ISOLATED_TEST_CASES.csv`
- 性质：**规范性勘误**。本文件替代第十七阶段上述三处旧表述；第十七阶段原文件保持不可变，不写入、不改写。

## 1. 结论先行

第十七阶段把“禁用 `BUILTIN\Administrators`（BA）”写成了“`TokenGroups` 不含 BA”，这是错误的。

正确事实是：

1. `CreateRestrictedToken` 的 `SidsToDisable` 会把 SID 设置为 `SE_GROUP_USE_FOR_DENY_ONLY`（`0x00000010`），并关闭 `SE_GROUP_ENABLED`（`0x00000004`）与 `SE_GROUP_ENABLED_BY_DEFAULT`（`0x00000002`）。
2. 该 SID **仍然可以出现在** `TokenGroups` 中；它不是从 `TokenGroups` 中被物理删除。
3. `whoami /groups` 的本地化文字不能作为通过依据；必须读取 `GetTokenInformation(TokenGroups)` 的 `SID_AND_ATTRIBUTES` 原始 `Attributes` 数值，逐位解析。
4. 必须同时检查 `CheckTokenMembership` 和真实 `AccessProbe`。`CheckTokenMembership` 只有在 SID 存在且带 `SE_GROUP_ENABLED` 时才返回 `TRUE`；仅存在但 deny-only 时返回 `FALSE`。
5. 必须验证：BA 的 Allow ACE 不再授予 DSH 写权限；BA 的 Deny ACE 仍然生效；不能把“BA 不存在”当作“BA 已禁用”的等价证明。

## 2. 官方依据

以下依据均来自 Microsoft Learn：

1. `CreateRestrictedToken`：
   - <https://learn.microsoft.com/en-us/windows/win32/api/securitybaseapi/nf-securitybaseapi-createrestrictedtoken>
   - 原文要点：`SidsToDisable` 指定 deny-only SID；禁用 SID 会打开 `SE_GROUP_USE_FOR_DENY_ONLY`，关闭 `SE_GROUP_ENABLED` 和 `SE_GROUP_ENABLED_BY_DEFAULT`；其他属性被忽略。
   - 原文要点：该函数忽略 `SID_AND_ATTRIBUTES` 的 `Attributes` 成员；因此不能靠调用方传入的属性值判断结果。

2. `Restricted Tokens`：
   - <https://learn.microsoft.com/en-us/windows/win32/secauthz/restricted-tokens>
   - 原文要点：受限进程访问对象时执行两次访问检查：一次使用 token 的 enabled SIDs，另一次使用 restricting SIDs；两次都允许才授予。
   - 原文要点：使用受限令牌的应用程序应在非默认桌面上运行受限应用，防止其通过 `SendMessage`/`PostMessage` 攻击默认桌面上的非受限应用。

3. `SID Attributes in an Access Token`：
   - <https://learn.microsoft.com/en-us/windows/win32/secauthz/sid-attributes-in-an-access-token>
   - 原文要点：deny-only SID 在访问检查中检查 Deny ACE，忽略 Allow ACE；设置 deny-only 时 `SE_GROUP_ENABLED` 不设置，且 SID 不能被重新启用。

4. `CheckTokenMembership`：
   - <https://learn.microsoft.com/en-us/windows/win32/api/securitybaseapi/nf-securitybaseapi-checktokenmembership>
   - 原文要点：`IsMember` 只有在 SID 存在且带 `SE_GROUP_ENABLED` 时才为 `TRUE`；否则为 `FALSE`。
   - 原文要点：对 restricted token，函数还会检查 restricting SIDs 列表。

5. `TOKEN_GROUPS`：
   - <https://learn.microsoft.com/en-us/windows/win32/api/winnt/ns-winnt-token_groups>
   - 关键常量见第 4 节。

## 3. 第十七阶段三处错误与替换文本

### 3.1 `RESTRICTED_TOKEN_DESIGN_A.md`

| 位置 | 旧表述（错误/不足） | 第十八阶段规范替换 |
|---|---|---|
| 第 10 行 | “`BUILTIN\Administrators` 组被禁用（不在有效 `TokenGroups` 中）” | “`BUILTIN\Administrators` 的 SID 可以仍在 `TokenGroups` 中；其 `Attributes` 必须带 `SE_GROUP_USE_FOR_DENY_ONLY (0x10)`，且不得带 `SE_GROUP_ENABLED (0x04)` / `SE_GROUP_ENABLED_BY_DEFAULT (0x02)`；`CheckTokenMembership` 必须返回 `FALSE`。” |
| 第 59 行 | “`TokenGroups` 不含 `BUILTIN\Administrators`” | “BA SID 存在且 `Attributes & 0x10`、`!(Attributes & 0x04)`、`!(Attributes & 0x02)`；`CheckTokenMembership(BA)` 为 `FALSE`；Raw `Attributes` 与逐位解析已保存。” |
| 第 127 行 | 启动门检查“`TokenGroups` 不含 `BUILTIN\Administrators`” | 启动门检查“BA SID 的分类为 `BA_DENY_ONLY`；Raw `Attributes` 满足 `0x10` set、`0x04/0x02` clear；`CheckTokenMembership` 为 `FALSE`；BA-only Allow ACE 的 AccessProbe 为 `DENIED`。” |

补充：第 51 行 `Flags = DISABLE_SIDS` 与第 52 行 `SidsToDisable` 包含 BA 的设计本身仍然有效；错误只在于对结果形态的预期。

### 3.2 `IDENTITY_COMPATIBILITY_MATRIX.csv` C02

旧 C02 方案 A 预期：

> 不含 `BUILTIN\Administrators`；保留 Users/Authenticated Users

替换为：

> BA SID 可存在；存在时必须是 deny-only：`Attributes & 0x10`、`!(Attributes & 0x04)`、`!(Attributes & 0x02)`；`CheckTokenMembership(BA)=FALSE`；BA-only Allow ACE 的 AccessProbe 必须为 `DENIED`。不得以“`TokenGroups` 不含 BA”或 `whoami /groups` 文字作为通过条件。

C02 方案 B 的“标准账户不含 BA”预期不需按 deny-only 改写；但同样必须用 `TokenGroups` 原始属性与 `CheckTokenMembership` 验证，不能只用 `whoami`。

### 3.3 `ISOLATED_TEST_CASES.csv` A-TOK-02

旧 A-TOK-02：

> Action: whoami /groups + TokenGroups  
> Expected: No BUILTIN\Administrators; Users/AU present  
> AbortCondition: BA present  
> Evidence: groups.txt

替换为：

> Action: `TokenProbe` 读取 `TokenGroups` 中 BA 的 SID 与 Raw `Attributes`；逐位解析；`CheckTokenMembership`；`AccessProbe` 对 BA-only Allow ACE、BA Deny ACE 分别测试。  
> Expected: A token 的分类必须是 `BA_DENY_ONLY`：BA SID 存在，`Attributes & 0x10`，`!(Attributes & 0x04)`，`!(Attributes & 0x02)`；`CheckTokenMembership(BA)=FALSE`；BA-only Allow ACE 为 `DENIED`；BA Deny ACE 仍为 `DENIED`。  
> AbortCondition: `BA_ENABLED`、`BA_ABSENT`（A token 的意外缺失）、`INCONSISTENT`、`CheckTokenMembership=TRUE`、BA-only Allow ACE 为 `ALLOWED`、Deny ACE 被破坏。  
> Evidence: `token.json`（含 Raw `Attributes`、bit decode、GroupCount）、`checkmembership.json`、`access.json`、`groups.raw.txt`（仅辅助）。

## 4. SID Attributes 原始值与逐位解析

`SID_AND_ATTRIBUTES.Attributes` 是 32 位掩码。常用位：

| 常量 | 十六进制 | 含义 |
|---|---:|---|
| `SE_GROUP_MANDATORY` | `0x00000001` | 强制组；不能仅用 `AdjustTokenGroups` 清除 Enabled |
| `SE_GROUP_ENABLED_BY_DEFAULT` | `0x00000002` | 默认启用 |
| `SE_GROUP_ENABLED` | `0x00000004` | 对访问检查启用 |
| `SE_GROUP_OWNER` | `0x00000008` | 组所有者/可分配为所有者 |
| `SE_GROUP_USE_FOR_DENY_ONLY` | `0x00000010` | 受限令牌中的 deny-only SID |
| `SE_GROUP_INTEGRITY` | `0x00000020` | 完整性 SID |
| `SE_GROUP_INTEGRITY_ENABLED` | `0x00000040` | 完整性检查启用 |
| `SE_GROUP_RESOURCE` | `0x20000000` | 域本地组 |
| `SE_GROUP_LOGON_ID` | `0xC0000000` | 登录 SID |

注意：

- 不要要求 BA 的 `Attributes` 恰好等于 `0x10`；`SE_GROUP_MANDATORY` 等其他位可能仍存在。通过条件是 `0x10` set、`0x04` clear、`0x02` clear。
- 若同时出现 `0x10` 与 `0x04`，属于 `INCONSISTENT`，必须失败。
- 若只有 `0x02` 而没有 `0x04`，不是 deny-only，属于 `OTHER_DISABLED`；`CheckTokenMembership` 也会是 `FALSE`，但不能当作 A 的 deny-only 通过。
- Raw 值必须原样保存（例如 `0x00000011`），并保存 bit decode 结果，不能只保存 `whoami /groups` 的显示名。

## 5. 三态分类器

`TokenProbe` 必须输出并判定以下分类：

| 分类 | 判定条件（BA SID） | `CheckTokenMembership` | 对 A-TOK-02 的意义 |
|---|---|---|---|
| `BA_ABSENT` | `TokenGroups` 无 BA SID | `FALSE` | A token 的意外状态；不得作为“旧式通过”；必须调查为何 `SidsToDisable` 未命中 |
| `BA_DENY_ONLY` | BA SID 存在；`attrs & 0x10`；`!(attrs & 0x04)`；`!(attrs & 0x02)` | `FALSE` | A token 的唯一通过状态 |
| `BA_ENABLED` | BA SID 存在；`attrs & 0x04` | `TRUE`（通常） | 失败；BA 仍可授予访问 |
| `BA_OTHER_DISABLED` | BA SID 存在；无 `0x10`、无 `0x04`，可能有 `0x02` | `FALSE` | 失败/A 不通过；不是 deny-only |
| `BA_INCONSISTENT` | BA SID 存在；`0x10` 与 `0x04` 同时出现 | 可能 `TRUE` | 失败；令牌状态非法/不受支持 |

三态的最小证据集：

1. `TokenGroups.GroupCount` 与每个 `SID_AND_ATTRIBUTES` 的 `Sid`、`Attributes`（hex）。
2. BA SID 的 `LookupAccountSid` 名称（仅展示用，不作为判定）。
3. `CheckTokenMembership(NULL, BA SID, &isMember)` 的返回值与 `GetLastError`。
4. `AccessProbe` 的 `AccessCheck` 与实际文件操作结果。
5. 访问检查对象的 DACL 快照（含 Allow/Deny ACE 顺序与继承标志）。

## 6. A-TOK-02 的 AccessProbe 证伪设计

仅检查 token 属性还不够，必须证明“BA 的 Allow ACE 不再授予访问”。建议使用三个隔离 fixture：

| Fixture | DACL 内容 | 预期（A token） | 证明目的 |
|---|---|---|---|
| `BA_ALLOW_ONLY` | 只给 BA `FILE_WRITE_DATA` Allow；无 Administrator 用户/AU/BU Allow；父目录只允许遍历 | `AccessProbe WriteData = DENIED` | BA deny-only 不参与 Allow 授予；restricted SID 未获授权 |
| `BA_DENY` | BA `FILE_WRITE_DATA` Deny；DSH SID `FILE_WRITE_DATA` Allow | `AccessProbe WriteData = DENIED` | Deny ACE 未被“禁用 BA”破坏；deny-only 仍匹配 Deny |
| `DSH_ALLOW_ONLY` | 只给 DSH restricted SID `FILE_WRITE_DATA` Allow；无 BA Allow | `AccessProbe WriteData = ALLOWED` | 证明 restricting SID 的第二遍检查有效；不是“全部拒绝”的假阳性 |

`AccessProbe` 必须分别测试 `ReadData`、`WriteData`、`AppendData`、`Delete`、`WriteDac`、`DeleteChild`，并保存请求的 access mask、`AccessCheck` 的 granted mask、实际 `CreateFile`/`DeleteFile`/`SetSecurityInfo` 的 `GetLastError`。不能只测“写一个文件成功/失败”。

## 7. 对方案 A 设计的影响

1. `SidsToDisable` 仍应包含 BA；但启动门的通过条件改为 `BA_DENY_ONLY`。
2. `TokenGroups` 中 BA SID 的存在不再是失败条件；BA 的 `Attributes` 才是。
3. `whoami /groups` 只能作为人类可读辅助；不能作为机器判定。
4. 必须增加 `AccessProbe` 的 BA-only Allow 与 BA Deny 两个 fixture；否则无法证明 deny-only 的真实效果。
5. `TokenProbe` 若不能输出 Raw `Attributes` 与 bit decode，则 A-TOK-02 无法执行；方案 A 不能进入实施评估。
6. 这不改变第十七阶段的其余设计（restricted SID、Medium、程序目录移除 Administrator 用户 F、数据 ACL 等）；它只修正“禁用 BA 的结果形态”。

## 8. 不可变性与替代关系

- 本文件是第十八阶段规范性勘误；第十七阶段目录不写入、不改写。
- 执行 A-TOK-02 时，以本文件第 3、5、6 节为准；第十七阶段原文的“不含 BA”表述作废。
- 任何后续报告若继续使用“TokenGroups 不含 BA”作为通过条件，视为未采纳本勘误。
