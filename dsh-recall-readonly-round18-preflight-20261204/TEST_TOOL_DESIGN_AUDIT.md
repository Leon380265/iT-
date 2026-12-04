# 第十八阶段：隔离测试工具设计审查

- 文档编号：STAGE18-TOOL-AUDIT-01
- 日期：2026-12-04
- 审查对象：`TokenProbe.exe`、`AccessProbe.exe`、`StartupGateProbe.exe`、`AclSnapshot.ps1`、`HashManifest.ps1`、`RunCase.ps1`
- 本阶段：**不编译、不运行、不创建工具**；只审查设计、源码/哈希是否存在、fail-closed 要求

## 1. 结论

**H. TokenProbe、AccessProbe、StartupGateProbe 的设计是否可靠？**

**NO。** 第十七阶段只有工具名称与用途描述；本阶段在 Stage17/Stage18 目录和 `D:\Lab` 中均未发现源码或二进制：

- Stage17/Stage18：`NO_SOURCE_OR_BINARY_FOUND`；
- `D:\Lab`、`D:\Lab\Harness`、`D:\Lab\Evidence`：均不存在；
- 没有 SHA256、没有编译产物、没有 `TokenProbe` 的 Raw `Attributes`/`CheckTokenMembership` 输出设计；
- `AccessProbe` 没有逐权利测试 `ReadData`/`WriteData`/`AppendData`/`Delete`/`WriteDac`/`DeleteChild`；
- `StartupGateProbe` 只有“先挂起、验证、再恢复”的概念，缺少失败注入矩阵与“任何错误路径不 Resume”的源码级证明。

因此：**不能批准这些工具直接进入隔离 VM 执行；必须先补源码、编译、静态审查、SHA256、负向测试。**

## 2. 工具级审查

| 工具 | Stage17 设计 | 必须具备但缺失/不足 | 判定 |
|---|---|---|---|
| `TokenProbe.exe` | P/Invoke 读取 TokenUser/Groups/RestrictedSids/Integrity/Elevation/Privileges/Session/ImagePath；JSON | 未明确 Raw `SID_AND_ATTRIBUTES.Attributes` hex/十进制、逐位解析、`CheckTokenMembership`、`TokenRestrictedSidCount`、`TokenType`、`TokenSessionId` 原始值；未说明 `QueryFullProcessImageName`；无源码/SHA | **不可靠** |
| `AccessProbe.exe` | 读/写/删除/重命名/创建链接/打开 junction；输出 ALLOWED/DENIED | 未逐项测试 `ReadData`、`WriteData`、`AppendData`、`Delete`、`WriteDac`、`DeleteChild`；未要求 `AccessCheck` granted mask + 实际 `CreateFile`/`DeleteFile`/`SetSecurityInfo` 的 `GetLastError`；未处理 `FILE_FLAG_OPEN_REPARSE_POINT`；无源码/SHA | **不可靠** |
| `StartupGateProbe.exe` | `CREATE_SUSPENDED`、验证 token、失败终止、成功 resume | 未给出失败矩阵：token 查询失败、路径不匹配、哈希不匹配、桌面不匹配、`ResumeThread` 失败、子进程提前退出；未证明所有错误路径都 `TerminateProcess` 且**绝不 Resume**；无源码/SHA | **不可靠** |
| `AclSnapshot.ps1` | `Get-Acl` + `icacls /L` + `fsutil` 快照 | 未明确 `Get-Acl` 对 reparse point 的目标/链接对象差异；未要求 Owner/Protected/ACE 顺序/继承/`Sddl`/`fsutil reparse` 原始输出；无源码/SHA | **设计部分可用，未验证** |
| `HashManifest.ps1` | SHA256 manifest；前后对比 | 未明确排除真实凭据/会话；未明确符号链接/硬链接/ADS；无源码/SHA | **设计部分可用，未验证** |
| `RunCase.ps1` | 按 CSV 执行、采集证据、失败即停 | 未明确 fail-closed、异常/超时/子进程退出处理、证据目录校验、禁止 UAC/runas；无源码/SHA | **设计部分可用，未验证** |

## 3. TokenProbe 最低输出契约

`TokenProbe` 必须在**目标子进程的令牌上下文**中输出一个 JSON，至少包含：

```json
{
  "schema": "stage18.tokenprobe.v1",
  "tokenUser": {"sid": "S-1-5-...", "name": "..."},
  "tokenType": "Primary",
  "tokenElevation": false,
  "tokenElevationType": "Limited",
  "tokenSessionId": 1,
  "integrity": {"sid": "S-1-16-8192", "attributesHex": "0x...", "level": "Medium"},
  "tokenGroups": {
    "groupCount": 12,
    "groups": [
      {
        "sid": "S-1-5-32-544",
        "name": "BUILTIN\\Administrators",
        "attributesHex": "0x00000011",
        "attributesDecimal": 17,
        "bits": {
          "SE_GROUP_MANDATORY": true,
          "SE_GROUP_ENABLED_BY_DEFAULT": false,
          "SE_GROUP_ENABLED": false,
          "SE_GROUP_USE_FOR_DENY_ONLY": true
        },
        "classification": "BA_DENY_ONLY"
      }
    ]
  },
  "restrictedSids": {"count": 1, "sids": ["S-1-5-21-..."]},
  "privileges": [{"luid": "0x...", "name": "SeChangeNotifyPrivilege", "attributesHex": "0x..."}],
  "imagePath": "C:\\Program Files\\DeepSeek Harness\\DeepSeek Harness.exe",
  "checkTokenMembershipBA": {"isMember": false, "lastError": 0}
}
```

要求：

- `Attributes` 必须原样输出，不得只输出组名；
- `bits` 必须按位解析，不得依赖 `whoami /groups` 的本地化文字；
- `classification` 必须按 `TOKEN_GROUPS_DENY_ONLY_CORRECTION.md` 第 5 节输出；
- `CheckTokenMembership` 必须在子进程当前 token 上调用；对 restricted token 还要考虑 restricting SIDs；
- 任何字段缺失应返回非零退出码，而不是输出空字段后成功。

## 4. AccessProbe 最低测试矩阵

| 权利 | 常量 | 测试对象 | 预期（A token，BA_ALLOW_ONLY） | 预期（A token，DSH_ALLOW_ONLY） |
|---|---|---|---|---|
| ReadData | `FILE_READ_DATA 0x0001` | 文件 | 允许/拒绝按 ACL | 允许 |
| WriteData | `FILE_WRITE_DATA 0x0002` | 文件 | DENIED | ALLOWED |
| AppendData | `FILE_APPEND_DATA 0x0004` | 文件 | DENIED | ALLOWED |
| Delete | `DELETE 0x00010000` | 文件 | DENIED | ALLOWED |
| WriteDac | `WRITE_DAC 0x00040000` | 文件 | DENIED | ALLOWED |
| DeleteChild | `FILE_DELETE_CHILD 0x00000040` | 父目录 | DENIED | ALLOWED |

要求：

- 每个权利单独打开/操作，不能合并成一个“写测试”；
- 同时记录 `AccessCheck` 的 granted mask 与实际 API 结果；两者不一致时失败；
- `DeleteChild` 必须对父目录的 security descriptor 做检查，并在子项上实际尝试删除；
- 链接测试必须区分链接对象自身与目标；使用 `FILE_FLAG_OPEN_REPARSE_POINT`，并记录 `icacls /L` 对照；
- 不得包含 UAC/runas/提权/绕过功能；不得写 `D:\Lab\Evidence` 之外。

## 5. StartupGateProbe 最低 fail-closed 矩阵

`StartupGateProbe` 必须以 `CREATE_SUSPENDED` 创建目标进程，然后逐项验证：

| 失败注入 | 期望 |
|---|---|
| `OpenProcessToken` 失败 | `TerminateProcess`；不 Resume；非零退出 |
| `TokenUser` 不匹配 | `TerminateProcess`；不 Resume |
| BA 分类为 `BA_ENABLED`/`BA_ABSENT`/`INCONSISTENT` | `TerminateProcess`；不 Resume |
| restricted SID 缺失 | `TerminateProcess`；不 Resume |
| integrity 非 Medium | `TerminateProcess`；不 Resume |
| `QueryFullProcessImageName` 路径不匹配 | `TerminateProcess`；不 Resume |
| DSH exe SHA256 不匹配 | `TerminateProcess`；不 Resume |
| 桌面不匹配（若设计要求 `winsta0\DSH`） | `TerminateProcess`；不 Resume |
| `ResumeThread` 返回失败 | 立即 `TerminateProcess`；不得留下运行中的子进程 |
| 子进程在 Resume 前退出 | 记录退出码；不 Resume；清理句柄 |
| 任何异常/超时 | `TerminateProcess`；不 Resume；写失败 JSON |

另外必须证明：

- 子进程句柄/主线程句柄在失败路径关闭；
- 不存在“错误路径仍 Resume”的代码分支；
- 启动后子进程的实际 token 由 `TokenProbe` 二次确认；
- 子进程继承的 token 是预期 primary token，不是 launcher 的原始管理员 token；
- 源码与编译产物 SHA256 均记录；编译参数/工具链可复现。

## 6. AclSnapshot / HashManifest / RunCase

这三个 PowerShell 工具的最低要求：

- `AclSnapshot.ps1`：对每个节点记录 `Owner`、`Group`、`AreAccessRulesProtected`、`Sddl`、ACE 顺序、继承标志、`icacls /L` 原文、`fsutil reparsepoint query`（若有）；对符号链接/junction 同时记录链接对象与目标；只读。
- `HashManifest.ps1`：SHA256；排除真实凭据/会话/聊天；处理符号链接/硬链接/ADS；输出排序稳定的 CSV；前后对比；只写 Evidence。
- `RunCase.ps1`：CSV 解析失败即停；任一 AbortCondition 命中即停；子进程非零退出即失败；超时终止；证据目录必须 `D:\Lab\Evidence`；禁止 UAC/runas/提权；不得访问生产路径。
- 三者均需源码、SHA256、静态审查；当前均不存在。

## 7. 工具审查结论与放行条件

| 问题 | 结论 |
|---|---|
| 是否已有源码/SHA | NO |
| 是否已编译/运行 | NO（本阶段禁止） |
| 是否包含 UAC/runas/提权/绕过 | 未知；无源码，不能证明没有 |
| 是否只写 `D:\Lab\Evidence` | 设计写了；无源码，不能证明 |
| 是否能支撑 A-TOK-02 | NO；TokenProbe 缺 Raw Attributes/bit decode/CheckTokenMembership |
| 是否能支撑权限矩阵 | NO；AccessProbe 缺逐权利与 WriteDac/DeleteChild |
| 是否能支撑 fail-closed | NO；StartupGateProbe 缺失败注入与源码级“无错误 Resume”证明 |

放行条件：

1. 每个工具提供源码、编译脚本/工具链、SHA256；
2. 在隔离 VM 中编译（不在生产编译）；
3. 通过本文件第 3–6 节的负向测试；
4. 静态审查确认无 UAC/runas/提权/绕过；
5. 输出路径固定为 `D:\Lab\Evidence`，并验证越界写失败；
6. 工具哈希进入测试 manifest，测试前后一致。
