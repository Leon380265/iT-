# DSH_PROCESS_TOKEN_AUDIT（DSH 实际运行身份与令牌审计）

生成时间：2026-12-04（Asia/Shanghai）
审计对象：`DeepSeek Harness.exe` 的实际启动链、进程令牌、以及“DSH 是否以管理员身份运行”的证据边界。
性质：只读静态取证 + 子进程继承机制探针；**没有启动 DSH**。

## 0. 结论先行

| 问题 | 结论 | 证据等级 |
|---|---|---|
| DSH 当前是否在运行 | **NO**；`Get-CimInstance Win32_Process` 无结果 | 实测 |
| launcher 是否先自提权为管理员再启动 DSH | **YES**；`launcher.ps1:71-85`、`:388` | 源码静态 |
| DSH 是否由 launcher 启动 | **YES（日志）**；多次 `DSH 已启动 pid=...` | 日志 |
| DSH 子进程是否继承管理员令牌（按 Windows 语义） | **YES（按启动链推断）** | 静态/语义 |
| 实际 DSH TokenUser/TokenGroups/IntegrityLevel/ElevationType | **NOT VERIFIED**；DSH 未运行，未采样 | 未采样 |
| 当前 ACL 能否隔离 DSH 与 DEPLOY | **NO（若 DSH 为管理员）** | 设计推演 |
| 是否可用当前 PowerShell 的 `whoami` 代替 DSH 令牌 | **NO**；不是同一进程 | 证据边界 |

一句话：从启动链看，DSH 几乎肯定是管理员/高完整性；但“几乎”不是实测。当前 DSH 没运行，所以实际 token 是 `NOT VERIFIED`。只要 DSH 的令牌里 `BUILTIN\Administrators` 是 Enabled，事务目录/插件上的 BA FullControl 就直接生效，单给 DSH 一条 ReadAndExecute 不会把它变成只读。

## 1. 当前进程事实

```text
OS: Microsoft Windows 11 专业版 10.0.26100
PowerShell: 7.6.4
Current user: SK-20260803JBVI\Administrator (S-1-5-21-713698160-787917150-4291567767-500)
Integrity: High Mandatory Level
BUILTIN\Administrators: Enabled group, Group owner
```

证据：`evidence/LOCAL_IDENTITIES.txt`、`evidence/CHILD_TOKEN_PROBE.txt`。

### 1.1 DSH 进程

| 检查 | 结果 |
|---|---|
| `Get-CimInstance Win32_Process -Filter "Name='DeepSeek Harness.exe'"` | 空（未运行） |
| 历史 PID 30288 / 43432 / 37940 | 均已 `NOT_RUNNING`（当前快照无进程） |
| 关键端口 8787/5173/55003/54998/19483 | `NOT_LISTENING` |
| `launcher.log` 最近 DSH 启动 | 2026-12-03 12:04:22 `DSH 已启动 pid=30288` |

证据：`evidence/SERVICE_STATE.txt`、`evidence/DSH_START_LOG.csv`。

## 2. DSH 二进制

| 字段 | 值 |
|---|---|
| Path | `C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\DeepSeek Harness.exe` |
| Bytes | 246,341,104 |
| SHA256 | `96062A66A78BAA8A4E8DDBF16F21057F9719043C37C8DE8C05D04FA062D3029A` |
| FileVersion | `0.2.2-rc.5` |
| ProductVersion | `0.2.2.0` |
| Company | Hangzhou DeepSeek Artificial Intelligence Co., Ltd. |
| LastWriteTime | 2026-11-18 19:34:12 |

证据：`evidence/DSH_BINARY.csv`。

程序目录 `C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness` 的 DACL：

```text
Owner=BUILTIN\Administrators
Protected=False
SDDL=O:BAG:S-1-5-21-713698160-787917150-4291567767-513D:
  (A;OICIID;FA;;;SY)(A;OICIID;FA;;;BA)(A;OICIID;FA;;;LA)
```

含义：程序目录只给 `SYSTEM`、`BUILTIN\Administrators`、`SK-20260803JBVI\Administrator` 完全控制；**没有 `BUILTIN\Users` 读/执行 ACE**。这会影响“独立标准账户 DSH”的方案（见 `DSH_DEPLOY_IDENTITY_DESIGN.md`）。

## 3. 启动链

### 3.1 一键入口

桌面快捷方式 `一键启动iT.lnk` 的目标是：

```text
TargetPath: C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe
Arguments: -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "D:\iT\launcher\launcher.ps1"
WorkingDirectory: D:\iT\launcher
```

证据：`evidence/STARTUP_ENTRY.txt`。

同时存在 `D:\iT\launcher\启动iT.vbs`（510 B / `0FB0BEFBBD48BA37549F4C152E888F16640005C02B2E411C53D8DFFFA7FADB76`），但当前桌面一键快捷方式直接指向 `launcher.ps1`，不是 VBS。两者都在 `D:\iT\launcher` 下，且当前都被 AU `Modify` 继承。

### 3.2 自提权

`launcher.ps1` 第 71–85 行：

```powershell
function Test-Admin {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    $p  = New-Object Security.Principal.WindowsPrincipal($id)
    return $p.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}
if (-not (Test-Admin)) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName  = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSCommandPath`""
    $psi.Verb      = 'RunAs'
    try { [Diagnostics.Process]::Start($psi) | Out-Null; exit 0 } catch { }
    Show-AdminHint
    exit 0
}
```

要点：

- `Verb='RunAs'` 触发 UAC，新进程获得高完整性管理员令牌；
- 新进程重新执行同一个 `launcher.ps1`，此时 `Test-Admin` 通过；
- 之后所有 `Start-Process` 子进程默认继承这个高完整性令牌；
- 没有任何“降低令牌/另起用户”的代码。

### 3.3 DSH 启动

`launcher.ps1` 第 323–335 行定义 `Start-Member`：

```powershell
function Start-Member([string]$file, [string]$args_, [string]$workDir, [string]$windowStyle) {
    $sp = @{
        FilePath = $file
        WorkingDirectory = $workDir
        PassThru = $true
        WindowStyle = $windowStyle
    }
    if ($args_) { $sp.ArgumentList = $args_ }
    $p = Start-Process @sp
    Add-ToJob $p
    $script:procs += $p
    return $p
}
```

第 388 行：

```powershell
$dsh = Start-Member $cfg.dsh.exe '' $cfg.dsh.workDir 'Normal'
Write-Log ('DSH 已启动 pid={0}' -f $dsh.Id)
```

`launcher.json` 第 5–8 行：

```json
"exe": "C:\\Users\\Administrator\\AppData\\Local\\Programs\\DeepSeek Harness\\DeepSeek Harness.exe",
"lnk": "C:\\Users\\Administrator\\Desktop\\DeepSeek Harness.lnk",
"workDir": "C:\\Users\\Administrator\\AppData\\Local\\Programs\\DeepSeek Harness",
"processName": "DeepSeek Harness",
```

`Start-Process` 没有 `-Credential`、没有 `CreateProcessAsUser`、没有 `CreateRestrictedToken`、没有 `runas /trustlevel`。按 Windows 的进程令牌继承语义，子进程默认使用父进程的 primary token；因此 DSH 应继承 launcher 的高完整性管理员令牌。

### 3.4 子进程继承探针（不是 DSH）

`evidence/CHILD_TOKEN_PROBE.txt` 记录：从当前高完整性 PowerShell 启动 `cmd.exe`，输出：

```text
User Name: sk-20260803jbvi\administrator
BUILTIN\Administrators: Enabled group, Group owner
Mandatory Label\High Mandatory Level
SeDebugPrivilege: Enabled
SeImpersonatePrivilege: Enabled
```

这个探针只证明“高完整性父进程的普通子进程继承管理员/高完整性令牌”这一机制；**它不是 DSH**，不能拿来当 DSH 的实际 token 证据。它的价值是排除“Start-Process 会自动降权”的误解。

## 4. 实际 token 字段：应查什么、现在是什么

| 字段 | 若 DSH 由当前 launcher 启动的预期 | 当前实测 |
|---|---|---|
| `TokenUser` | `SK-20260803JBVI\Administrator`（S-1-5-21-...-500） | **NOT VERIFIED** |
| `TokenOwner` | `BUILTIN\Administrators`（管理员令牌默认 Owner） | **NOT VERIFIED** |
| `TokenGroups` | 含 `BUILTIN\Administrators`，Attributes 为 Enabled/Group owner | **NOT VERIFIED** |
| `TokenIntegrityLevel` | High（`S-1-16-12288`） | **NOT VERIFIED** |
| `TokenElevationType` | Full（`TokenElevationTypeFull`） | **NOT VERIFIED** |
| `TokenElevation` | 1 | **NOT VERIFIED** |
| `TokenIsRestricted` | false | **NOT VERIFIED** |
| `TokenPrivileges` | 含 `SeDebugPrivilege`、`SeImpersonatePrivilege` 等（Enabled/Disabled 取决于令牌） | **NOT VERIFIED** |
| `TokenSessionId` | 当前交互会话 | **NOT VERIFIED** |
| `TokenLinkedToken` | 不适用/可能无 | **NOT VERIFIED** |

> 这些是“按启动链推断的预期”，不是实测。必须区分“设计推测”与“实际进程令牌”。

## 5. 为什么“DSH 是管理员”会让 ACL 隔离失效

Windows 访问检查把令牌中的所有 Enabled 组 SID 与对象 DACL 匹配。若 DSH 令牌含 `BUILTIN\Administrators`（Enabled），则事务根/插件/launcher 上的 `BA FullControl` ACE 直接适用。给 DSH 单独加一条 `ReadAndExecute` 只是又一条 Allow，不会抵消 BA 的 Allow；有效权限是并集。

因此：

- 如果 DSH 是管理员，当前 ACL 设计**不能**实现 DSH 与 DEPLOY 的权限隔离（E=NO）。
- 即使把 DSH 的专用 ACE 写成只读，BA FullControl 仍然让它可写。
- 即使把事务目录的 DEPLOY ACE 收窄，DSH 仍可通过 BA 写；问题不在 DEPLOY ACE，而在 DSH 令牌。
- 反过来，如果 DSH 是标准账户/受限令牌（无 BA Enabled），事务目录没有 DSH/BU/AU ACE，DSH 就无访问；这才是隔离前提。

## 6. 需要的补充证据（未做）

要在不修改生产的前提下取得 DSH 实际 token，至少需要：

1. 在隔离 VM/隔离卷中，用与生产相同的 launcher 启动链启动 DSH（或一个使用同一令牌的测试子进程）；
2. 用 `OpenProcessToken` + `GetTokenInformation` 读取：
   - `TokenUser`
   - `TokenGroups`（逐组打印 Attributes，尤其 BA 是否 Enabled/DenyOnly）
   - `TokenIntegrityLevel`（SID + 名称）
   - `TokenElevationType`
   - `TokenElevation`
   - `TokenIsRestricted`
   - `TokenPrivileges`
   - `TokenSessionId`
   - `TokenLinkedToken`（若可读）
3. 同时记录父进程（launcher）token，证明继承关系；
4. 不把 `whoami` 输出当 DSH token；`whoami` 是当前进程，不是 DSH。

本阶段没有启动 DSH，因此这些字段全部 `NOT VERIFIED`。

## 7. 结论

| 项 | 结论 |
|---|---|
| DSH 当前是否管理员 | **按启动链推断为 YES；实际 token NOT VERIFIED** |
| 是否能仅凭 `whoami`/launcher 身份断定 DSH | **NO**；必须读 DSH 进程令牌 |
| 当前 ACL 是否能隔离 DSH 与 DEPLOY | **NO（若 DSH 为管理员）** |
| 是否需要在启动门校验 DSH 令牌 | **YES**；见 `STARTUP_RECOVERY_IDENTITY_DESIGN.md` |
| 是否已实现/测试 | **NO** |
