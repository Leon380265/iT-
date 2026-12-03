# LAUNCHER_IDENTITY_CHAIN（launcher 自提权与 DSH 身份链）

生成时间：2026-12-04（Asia/Shanghai）
审计对象：`D:\iT\launcher\launcher.ps1`、`launcher.json`、桌面一键快捷方式、`启动iT.vbs`。
性质：只读源码 + 文件 ACL + 日志；未修改 launcher，未启动 DSH。

## 0. 结论先行

| 问题 | 结论 | 证据 |
|---|---|---|
| 一键启动入口是否还是唯一入口 | **是**；桌面快捷方式直接跑 `launcher.ps1`，VBS 是备用入口 | `evidence/STARTUP_ENTRY.txt` |
| launcher 是否自提权为管理员 | **是**；`Test-Admin` + `RunAs` | `launcher.ps1:71-85` |
| DSH 是否由 launcher 启动 | **是**；`Start-Member ... $cfg.dsh.exe` | `launcher.ps1:388` |
| DSH 是否继承 launcher 管理员令牌 | **按 Windows 语义 YES**；实际 token 未采样 | `DSH_PROCESS_TOKEN_AUDIT.md` |
| launcher 代码是否可被普通账户改 | **YES**；`launcher.ps1` / `启动iT.vbs` / `launcher.json` 都 AU Modify | `evidence/ACL_STAGE16_FILE_ACES.csv` |
| 是否构成管理员代码执行面 | **YES**；标准用户改脚本 → 用户双击 → `RunAs` 管理员执行 | 静态 |
| 本阶段是否修改 launcher | **NO** | 只读 |

一句话：一键入口没变，但入口脚本对普通账户是可写的，而脚本又会自提权；这等于给标准用户留了一条“改脚本等管理员执行”的提权路径。这个问题比事务目录的继承缺陷更靠前，必须先解决。

## 1. 文件与哈希

| 文件 | 字节 | SHA256 | ACL 现状 |
|---|---:|---|---|
| `D:\iT\launcher\launcher.ps1` | 22,127 | `E71EFFCFCAACC7E07293E9D6884F78AD9CD9870B994D90D9691CD1FCED7F3882` | Owner BA，Protected=False，AU Modify 继承 |
| `D:\iT\launcher\launcher.json` | 1,279 | `E0369098691030D708AE3B5AAD2776D06D3BA2B0B5D3AADFB0EE0E3839ABFE79` | 同上 |
| `D:\iT\launcher\启动iT.vbs` | 510 | `0FB0BEFBBD48BA37549F4C152E888F16640005C02B2E411C53D8DFFFA7FADB76` | 同上 |
| `D:\iT\launcher\生成一键启动快捷方式.ps1` | 5,544 | `3B0694CEDD095A1A99B6DA2B42197C51732E5B5C9698B189371FD0DFF15E285C` | 未单独采样；父目录 AU Modify |

证据：`evidence/STAGE16_BASELINE.csv`、`evidence/ACL_STAGE16_FILE_ACES.csv`。

## 2. 启动链（按实际文件）

```text
用户双击 桌面\一键启动iT.lnk
  -> powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden
       -File "D:\iT\launcher\launcher.ps1"
  -> launcher.ps1: Test-Admin
       -> 不是管理员：构造 ProcessStartInfo
          FileName = System32\WindowsPowerShell\v1.0\powershell.exe
          Arguments = -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$PSCommandPath"
          Verb = 'RunAs'
          Process.Start(psi)
          exit 0
       -> UAC 同意后：新的高完整性 powershell.exe 重新执行 launcher.ps1
  -> 新 launcher 进程（管理员/高完整性）
       -> Start-Member NapCat（第 349 行）
       -> Start-Process 面板 bat（第 368 行）
       -> 等 8787
       -> Start-Member DSH（第 388 行）
```

关键行号：

| 行 | 内容 |
|---|---|
| 42–50 | `DSH_HOME=D:\iT\dsh-home`、`DL_IM_DIR=...`、`DL_SETTINGS=...` 等环境变量 |
| 71–85 | `Test-Admin` + `RunAs` 自提权 |
| 210 | `# ★ 双击=重启 补丁结束`（第十五阶段建议的恢复门插入点之前） |
| 212 | `Add-Type -TypeDefinition @'`（恢复门插入点之后） |
| 323–335 | `Start-Member`，内部 `Start-Process @sp` |
| 349 | 启动 NapCat |
| 368 | 启动面板 bat |
| 388 | 启动 DSH |
| 389 | `DSH 已启动 pid=...` |

证据：`evidence/LAUNCHER_CHAIN_EVIDENCE.csv`。

## 3. 令牌继承链

### 3.1 自提权

`Verb='RunAs'` 让 shell 通过 UAC 创建新的高完整性进程。`launcher.ps1` 没有调用 `CreateRestrictedToken`、`CreateProcessAsUser`、`LogonUser`、`runas /trustlevel`。所以新 launcher 进程的 token 是管理员/高完整性。

### 3.2 DSH 子进程

`Start-Member` 使用 `Start-Process`，没有 `-Credential`、没有 `-Verb`、没有自定义 token。`Start-Process` 创建子进程时默认继承当前进程的 primary token。按 Windows 语义，DSH 应得到与 launcher 相同的高完整性管理员 token。

### 3.3 替代探针

`evidence/CHILD_TOKEN_PROBE.txt` 从当前高完整性 PowerShell 启动 `cmd.exe`，输出：

```text
SK-20260803JBVI\Administrator
BUILTIN\Administrators: Enabled group, Group owner
Mandatory Label\High Mandatory Level
SeDebugPrivilege: Enabled
SeImpersonatePrivilege: Enabled
```

这证明“高完整性父进程的普通子进程继承管理员/高完整性令牌”；但它是 `cmd.exe`，不是 DSH。不能拿它代替 DSH 的实际 token 采样。

## 4. 日志证据

`launcher.log` 中 DSH 均由 Launcher 启动：

| 时间 | PID | 行 |
|---|---|---|
| 2026-11-28 00:16:11 | 28388 | 544–545 |
| 2026-11-28 10:38:18 | 25520 | 553–554 |
| 2026-11-28 18:18:58 | 31628 | 563–564 |
| 2026-11-30 12:09:43 | 27376 | 578–579 |
| 2026-11-30 14:05:53 | 37940 | 594–595 |
| 2026-12-02 15:12:58 | 43432 | 603–604 |
| 2026-12-03 12:04:22 | 30288 | 615–616 |

证据：`evidence/DSH_START_LOG.csv`。当前这些 PID 都不在运行；实际 token 仍未采样。

## 5. 提权面分析

### 5.1 直接路径

1. 标准用户对 `D:\iT\launcher\launcher.ps1` 有 AU `Modify` 继承（含 `FILE_WRITE_DATA`、`DELETE`、`WRITE_DAC`）。
2. 标准用户可以改脚本内容，或替换成自己的脚本；`launcher.json` 也可改。
3. 用户双击“一键启动iT”；快捷方式直接跑 `launcher.ps1`。
4. `launcher.ps1` 发现不是管理员，用 `RunAs` 启动新的高完整性 powershell，重新执行被改过的 `launcher.ps1`。
5. 被改过的脚本以管理员身份执行任意代码。

这条路径不需要用户再点“以管理员运行”；UAC 弹窗只显示 PowerShell 提权，用户很可能同意。它是实际的管理员代码执行面。

### 5.2 为什么不能只靠脚本内哈希自检

如果 `launcher.ps1` 本身可被改，脚本内的“校验自己的哈希”也可以被改成跳过。哈希自检只能是纵深防御，不能替代 ACL/代码签名。首要修复是：

- `D:\iT\launcher` 目录和文件设为 Protected DACL；
- `BA/SYSTEM` FullControl；
- `BU` 只读/执行；
- `AU` 无写；
- `DEPLOY` 只读；
- 不放 `Administrator` 用户的 FullControl ACE（否则受限令牌 DSH 仍会命中）。

### 5.3 备用 VBS

`启动iT.vbs` 也在同一目录、同样 AU Modify。虽然当前快捷方式不直接用它，但它仍是可执行入口；保护 launcher 目录时必须一并覆盖。

## 6. 对 DSH 身份的影响

- 当前 launcher 没有任何“以另一个用户/受限令牌启动 DSH”的代码；
- `Start-Process` 只接受文件路径/参数/工作目录/窗口样式，不接受 token；
- 因此当前 DSH 的身份完全取决于 launcher 的身份：launcher 是管理员，DSH 就是管理员；
- 要实现“DSH 非管理员”，必须在启动 DSH 这一步改为 `CreateProcessAsUser`（受限令牌或独立账户），而不是在 ACL 上给 DSH 加只读 ACE；
- 这个改动不能只改 ACL，必须改启动链；本阶段不实施。

## 7. 结论

| 项 | 结论 |
|---|---|
| 一键入口是否保持 | **是**（当前快捷方式直接跑 launcher.ps1） |
| launcher 是否自提权 | **是** |
| DSH 是否继承管理员 | **按启动链推断 YES；实际 token NOT VERIFIED** |
| launcher 是否可被标准用户改 | **YES**；AU Modify |
| 是否构成提权面 | **YES** |
| 本阶段是否修改 launcher | **NO** |
| 修复优先级 | **最高**；先保护 launcher 目录/文件，再谈事务 ACL/身份隔离 |
