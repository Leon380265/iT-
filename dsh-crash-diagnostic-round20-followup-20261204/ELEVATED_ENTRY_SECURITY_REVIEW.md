# ELEVATED_ENTRY_SECURITY_REVIEW

## 1. 结论

**FAIL / NO-GO。当前不能创建或启用任何“管理员运行”的诊断入口。**

直接证据：

- `D:\` 的 DACL 直接授予 `NT AUTHORITY\Authenticated Users:Modify`；
- `D:\iT` 继承该 ACE，且 `D:\iT` 自身也显示 `Authenticated Users:Modify`；
- `D:\iT\launcher`、`launcher.ps1`、`启动iT.vbs`、`launcher.json`、`panel.bat`、`RESOURCE_MONITOR.ps1` 都带同一个 `Authenticated Users:Modify` ACE；
- 这些对象 DACL 的 `AreAccessRulesProtected` 都是 `False`；
- 所有检查对象都不是重解析点；
- 现有 `启动iT.vbs` 用 `Shell.Application.ShellExecute(..., "runas", 0)` 提权执行 `launcher.ps1`；
- `launcher.ps1` 没有 Authenticode/哈希校验，VBS 也没有启动前完整性校验；
- 结果是：任意已认证的普通用户都可以在管理员双击前替换脚本/配置，随后以管理员权限执行。

这不是“未来诊断目录可能有问题”，而是**当前生产启动链已经是普通用户可写的管理员执行链**。

## 2. ACL 取证摘要

完整逐 ACE 记录见 `DIAGNOSTIC_DIRECTORY_ACL_AUDIT.csv`；原始 JSON 见 `evidence/ACL_RAW.json`。

| 对象 | Owner | DACL Protected | `Authenticated Users` 直接 Modify | 结论 |
|---|---|---|---:|---|
| `D:\` | `NT AUTHORITY\SYSTEM` | False | 是 | 整个 D 盘根已对已认证用户可写 |
| `D:\iT` | `BUILTIN\Administrators` | False | 是 | 继承 + 直接 ACE；FAIL |
| 原第二十阶段目录 | `BUILTIN\Administrators` | False | 是 | 目录可被替换/删除；FAIL |
| 补充审查目录 | `BUILTIN\Administrators` | False | 是 | 同样可写；FAIL |
| `D:\iT\launcher` | `BUILTIN\Administrators` | False | 是 | 启动入口所在目录可写；FAIL |
| `RESOURCE_MONITOR.ps1` | `BUILTIN\Administrators` | False | 是 | 管理员将执行的采集脚本可替换；CRITICAL |
| `launcher.ps1` | `BUILTIN\Administrators` | False | 是 | 提权后执行的脚本可替换；CRITICAL |
| `启动iT.vbs` | `BUILTIN\Administrators` | False | 是 | 双击入口本身可替换；CRITICAL |
| `launcher.json` | `BUILTIN\Administrators` | False | 是 | 可改 DSH 路径/工作目录/端口/进程名；CRITICAL |
| `panel.bat` | `BUILTIN\Administrators` | False | 是 | 可替换为任意命令；CRITICAL |

ACL 审计统计：

- 64 条 ACL 明细行；
- 10 条 `CRITICAL_USER_WRITABLE`；
- 其中 5 个是文件：`RESOURCE_MONITOR.ps1`、`launcher.ps1`、`启动iT.vbs`、`launcher.json`、`panel.bat`；
- 5 个目录：`D:\`、`D:\iT`、原第二十阶段目录、补充审查目录、`D:\iT\launcher`；
- 所有检查对象 `ReparsePoint = False`；
- 所有对象 `AreAccessRulesProtected = False`。

> 说明：当前会话身份是 `SK-20260803JBVI\Administrator`（高完整性、Administrators 组）。上述结论不是依赖当前管理员身份推测，而是 ACE 本身对 `Authenticated Users` 的 `Allow Modify`；标准本地/域已认证用户也在该 SID 范围内。由于没有独立标准测试账户，**“标准账户实际写入”标记为 NOT_VERIFIED；但 ACL Allow 证据已足以判定 FAIL。**

## 3. 未来 `runs` / `dumps` 目录

- 原目录和补充目录下的 `runs`、`dumps` 当前都不存在。
- 它们一旦在 `D:\iT\...` 下创建，将继承父目录 DACL；父目录已对 `Authenticated Users:Modify` 开放。
- 因此当前没有证据证明未来的诊断输出目录会是管理员独占；默认继承是**可写**，不是隔离。
- 如果未来把 `runs`、`dumps` 放在 `D:\iT` 下，普通用户可以预创建、替换、删除、伪造 CSV/证据文件，破坏证据完整性。

## 4. 攻击路径

```text
已认证普通用户
  -> 写入/替换 D:\iT\launcher\启动iT.vbs 或 launcher.ps1
  -> 管理员双击原一键入口
  -> 启动iT.vbs 通过 ShellExecute "runas" 提权
  -> 以管理员权限执行被替换的 PowerShell 脚本
  -> 本地权限提升 / 任意管理员代码执行
```

同类路径还包括：

- 替换 `RESOURCE_MONITOR.ps1`，让管理员在诊断时执行攻击者脚本；
- 修改 `launcher.json` 的 `dsh.exe`、`workDir`、`processName`、端口，让原 launcher 启动/清理错误对象；
- 替换 `panel.bat`，在管理员启动流程中执行任意命令；
- 预先在 `runs` 下放置伪造 CSV，污染诊断证据；
- 替换/删除 `monitor.stop`、`MONITOR_FAILED.txt`，干扰停止与失败判定。

## 5. 完整性控制现状

| 控制 | 现状 | 结论 |
|---|---|---|
| 启动前哈希校验 | `启动iT.vbs` 无；`launcher.ps1` 未发现 SHA256/Get-FileHash 校验 | 缺失 |
| Authenticode 签名校验 | 未发现 | 缺失 |
| 管理员独占写 ACL | `Authenticated Users:Modify` | 缺失 |
| 受保护目录（DACL protected） | 全部 False | 缺失 |
| 从用户可写路径提权 | `D:\iT\launcher` 可写；VBS `runas` | 高风险 |
| 诊断输出目录隔离 | 未来 `runs`/`dumps` 不存在；默认继承可写父目录 | 未建立 |
| 单实例/重复启动 | launcher 有 `Local\iT_Launcher_Singleton` mutex；但见 `ONE_CLICK_ORCHESTRATION_REVIEW.md` 的“双击=重启”行为 | 部分，未验证 |

## 6. 必须的前置修复（本轮不执行）

1. 从 `D:\` / `D:\iT` / `D:\iT\launcher` 及所有诊断目录移除 `Authenticated Users:Modify`；普通用户最多保留 Read/Execute。
2. 对 `D:\iT` 及启动/诊断目录设置 `DACL Protected=True`，切断来自 D 盘根的继承。
3. 管理员入口、脚本、配置、输出目录改为仅 `Administrators` + `SYSTEM` 可写；`Users` 只读/执行。
4. 诊断目录与生产启动目录分离；不要把可写诊断输出放在 `D:\iT` 根下。
5. 管理员执行前校验脚本 SHA256/Authenticode；校验失败即 fail-closed，不执行。
6. 不要把 `runas` 入口放在普通用户可写目录；优先使用受保护路径 + 计划任务/服务。
7. 用独立标准用户做实际写入测试，确认不能替换 `启动iT.vbs`、`launcher.ps1`、`launcher.json`、`RESOURCE_MONITOR.ps1`。
8. 在上述修复完成前，**不创建** `启动iT-诊断.vbs`、`停止诊断采集.vbs`、watchdog 或任何生产诊断入口。

## 7. 边界

- 本轮没有修改 ACL、注册表、launcher、VBS、settings，也没有新增生产入口。
- 本报告只做只读取证与设计审查。
- ACL 是当前状态；如果管理员在本轮之后修改了 ACL，需要重新取证。
