# TRANSACTION_DIRECTORY_ACL_AUDIT（事务目录与相关路径 ACL 只读审计）

## 0. 结论先行

| 项目 | 当前事实 | 结论 |
|---|---|---|
| `D:\iT\dsh-deploy-state` 是否存在 | **不存在** | 尚无事务目录、无日志、无备份、无候选暂存 |
| 若按普通 `CreateDirectory` 在 `D:\iT` 下创建，是否会继承 `Authenticated Users: Modify` | **会（基于父目录继承规则与同类子目录实测）** | 事务日志/备份/候选默认可能被普通已认证账户修改 |
| `D:\iT` 是否可被 `Authenticated Users` 改名/删除 | **是** | 当前 `D:\iT` 继承 ACE 含 `Delete` |
| 插件目录 `D:\iT\dsh-im-bridge` 是否受保护 | **否** | `Authenticated Users: Modify` 继承仍在 |
| settings 文件/目录是否受保护 | **否** | `settings.json` 与父目录 `im-bridge` 均有 AU Modify |
| 插件入口符号链接是否受保护 | **未验证链接对象 DACL**；父目录 `node_modules` 有 AU Modify | 存在链接被替换/删除的风险，需启动门校验目标 |
| 是否已执行 ACL 修改 | **否** | 本阶段只读 |
| 是否已验证普通用户实际有效权限 | **否** | 当前会话是 `BUILTIN\Administrators`，未创建普通测试账户 |

**一句话：当前不是“事务目录 ACL 已设计好”，而是“事务目录还不存在；如果直接创建，默认会被普通已认证账户拿到 Modify”。**

## 1. 审计范围与方法

### 1.1 范围

| 路径 | 作用 | 本阶段访问方式 |
|---|---|---|
| `D:\` | 卷根，所有路径的最终父级 | `Get-Acl` 只读 |
| `D:\iT` | 项目根，事务目录的父目录 | `Get-Acl` 只读 |
| `D:\iT\dsh-im-bridge` | 生产插件目录 | `Get-Acl`、哈希只读 |
| `D:\iT\dsh-home` | DSH 数据根 | `Get-Acl` 只读 |
| `D:\iT\dsh-home\im-bridge` | settings 父目录 | `Get-Acl` 只读 |
| `D:\iT\dsh-home\im-bridge\settings.json` | 运行配置 | **只核哈希/ACL，不读正文** |
| `D:\iT\dsh-home\profiles\desktop\node_modules\dsh-im-bridge` | 插件入口符号链接 | `Get-Item`、`fsutil reparsepoint` 只读 |
| `D:\iT\dsh-deploy-state` | 计划中的事务目录 | `Test-Path` 只读；不存在 |

### 1.2 方法

- `Get-Acl` 读取 Owner、Group、DACL、`AreAccessRulesProtected`、`AreAccessRulesCanonical`、SDDL；
- `Get-Acl.Access` 逐条读取 Identity、FileSystemRights、AccessControlType、IsInherited、InheritanceFlags、PropagationFlags；
- `icacls` 作为第二路文本证据；
- `Get-Item` / `fsutil reparsepoint query` 检查重解析点；
- 不创建目录、不写文件、不调用 `Set-Acl` / `icacls /setowner` / `/grant` / `/deny`。

## 2. 当前 ACL 原始事实

### 2.1 路径级摘要

| 路径 | Owner | Group | Protected | Canonical | 重解析点 | 关键风险 |
|---|---|---|---|---|---|---|
| `D:\` | `NT AUTHORITY\SYSTEM` | `NT AUTHORITY\SYSTEM` | False | True | 否（卷根） | AU 有直接 `Modify` + 继承 ACE |
| `D:\iT` | `BUILTIN\Administrators` | `SK-20260803JBVI\None` | False | True | 否 | AU 继承 `Modify`，可改名/删除 |
| `D:\iT\dsh-im-bridge` | `BUILTIN\Administrators` | `SK-20260803JBVI\None` | False | True | 否 | AU 继承 `Modify`，可改生产文件 |
| `D:\iT\dsh-home` | `BUILTIN\Administrators` | `SK-20260803JBVI\None` | False | True | 否 | AU 继承 `Modify`，可改名/删除 |
| `D:\iT\dsh-home\im-bridge` | `BUILTIN\Administrators` | `SK-20260803JBVI\None` | False | True | 否 | AU 继承 `Modify`，可改 settings |
| `...\settings.json` | `BUILTIN\Administrators` | `SK-20260803JBVI\None` | False | True | 否 | AU 继承 `Modify`，可改/删 |
| `...\node_modules\dsh-im-bridge` | 链接对象 DACL 未单独验证 | — | — | — | **是，SymbolicLink** | 父目录 AU Modify；链接可被替换风险 |
| `D:\iT\dsh-deploy-state` | — | — | — | — | — | **不存在** |

### 2.2 SDDL（只读快照）

| 路径 | SDDL |
|---|---|
| `D:\` | `O:SYG:SYD:(A;OICIIO;SDGXGWGR;;;AU)(A;;0x1301bf;;;AU)(A;;FA;;;SY)(A;OICIIO;GA;;;SY)(A;OICIIO;GA;;;BA)(A;;FA;;;BA)(A;;0x1200a9;;;BU)(A;OICIIO;GXGR;;;BU)` |
| `D:\iT` | `O:BAG:S-1-5-21-713698160-787917150-4291567767-513D:(A;ID;FA;;;BA)(A;OICIIOID;GA;;;BA)(A;ID;FA;;;SY)(A;OICIIOID;GA;;;SY)(A;ID;0x1301bf;;;AU)(A;OICIIOID;SDGXGWGR;;;AU)(A;ID;0x1200a9;;;BU)(A;OICIIOID;GXGR;;;BU)` |
| `D:\iT\dsh-im-bridge` | `O:BAG:S-1-5-21-713698160-787917150-4291567767-513D:(A;ID;FA;;;BA)(A;OICIIOID;GA;;;BA)(A;ID;FA;;;SY)(A;OICIIOID;GA;;;SY)(A;ID;0x1301bf;;;AU)(A;OICIIOID;SDGXGWGR;;;AU)(A;ID;0x1200a9;;;BU)(A;OICIIOID;GXGR;;;BU)` |
| `D:\iT\dsh-home\im-bridge\settings.json` | `O:BAG:S-1-5-21-713698160-787917150-4291567767-513D:(A;ID;FA;;;BA)(A;ID;FA;;;SY)(A;ID;0x1301bf;;;AU)(A;ID;0x1200a9;;;BU)` |

说明：

- `0x1301bf` 是 `icacls` 显示的 `Modify` 组合；
- `SDGXGWGR` 是继承型复合 ACE，`icacls` 显示为 `(OI)(CI)(IO)(M)`；
- `0x1200a9` 是 `ReadAndExecute`；
- 以上是**当前继承后的有效 ACE**，不是“设计目标”。

### 2.3 ACE 明细（关键路径）

| 路径 | Identity | Rights | Type | Inherited | Inheritance |
|---|---|---|---|---|---|
| `D:\` | `NT AUTHORITY\Authenticated Users` | `-536805376` (`0xE0010000`) | Allow | False | ContainerInherit, ObjectInherit, InheritOnly |
| `D:\` | `NT AUTHORITY\Authenticated Users` | `Modify, Synchronize` | Allow | False | None |
| `D:\` | `BUILTIN\Administrators` | `FullControl` | Allow | False | None |
| `D:\` | `BUILTIN\Administrators` | `268435456` (`0x10000000`) | Allow | False | ContainerInherit, ObjectInherit, InheritOnly |
| `D:\` | `NT AUTHORITY\SYSTEM` | `FullControl` | Allow | False | None |
| `D:\` | `NT AUTHORITY\SYSTEM` | `268435456` (`0x10000000`) | Allow | False | ContainerInherit, ObjectInherit, InheritOnly |
| `D:\` | `BUILTIN\Users` | `ReadAndExecute, Synchronize` | Allow | False | None |
| `D:\` | `BUILTIN\Users` | `-1610612736` (`0xA0000000`) | Allow | False | ContainerInherit, ObjectInherit, InheritOnly |
| `D:\iT` | `NT AUTHORITY\Authenticated Users` | `Modify, Synchronize` | Allow | True | None |
| `D:\iT` | `NT AUTHORITY\Authenticated Users` | `-536805376` (`0xE0010000`) | Allow | True | ContainerInherit, ObjectInherit, InheritOnly |
| `D:\iT\dsh-im-bridge` | `NT AUTHORITY\Authenticated Users` | `Modify, Synchronize` | Allow | True | None |
| `D:\iT\dsh-im-bridge` | `NT AUTHORITY\Authenticated Users` | `-536805376` (`0xE0010000`) | Allow | True | ContainerInherit, ObjectInherit, InheritOnly |
| `D:\iT\dsh-home\im-bridge\settings.json` | `NT AUTHORITY\Authenticated Users` | `Modify, Synchronize` | Allow | True | None |

**Deny ACE：** 关键路径的 `Get-Acl.Access` 未发现 `AccessControlType=Deny`；本阶段没有新增 Deny。若后续设计使用 Deny，必须单独评估“Deny 会命中管理员”的副作用；本方案明确不使用。

## 3. 当前实际风险

### 3.1 事务目录不存在时的风险

`D:\iT\dsh-deploy-state` 当前不存在。若未来用普通 `CreateDirectory` 创建：

1. 父目录 `D:\iT` 的 DACL 未保护（`AreAccessRulesProtected=False`）；
2. `D:\iT` 有 AU 的继承型 `Modify` ACE（`(OI)(CI)(IO)(M)`）；
3. 子目录默认继承父目录 ACE；
4. 因此新建的 `dsh-deploy-state` 会继承 `Authenticated Users: Modify`；
5. `journal.jsonl`、`baseline\`、`stage\` 默认也会继承该 ACE；
6. 普通已认证账户可以写/改/删事务日志、备份和暂存文件，除非创建时就用显式 protected DACL 并验证。

**证据等级：** 继承规则是 Windows 的既定行为；本阶段未创建该目录，所以“该目录实际继承结果”标 **NOT VERIFIED**。同类新目录 `D:\iT\dsh-recall-readonly-round14-review-20261203` 的 ACL 实测显示：`Protected=False`，且 AU `Modify` 为继承 ACE。这是强旁证，不等于事务目录实测。

### 3.2 普通账户能否改日志/备份

| 问题 | 当前状态 | 说明 |
|---|---|---|
| AU 能否修改事务日志 | **若目录按默认继承创建：能** | AU 继承 `Modify`，含写/删 |
| AU 能否修改备份 | **若目录按默认继承创建：能** | 备份文件继承 `Modify` |
| AU 能否删除候选暂存 | **若目录按默认继承创建：能** | 父目录 `Modify` + 子文件 `Delete` |
| AU 能否替换 `journal.jsonl` | **能** | 可写/删/改名；无 append-only 保护 |
| AU 能否修改 `txn.json` | **能** | 同上 |
| AU 能否修改事务目录自身 | **能** | `D:\iT` 上有 AU `Modify`，目录自身继承 `Delete` |

### 3.3 `D:\iT` 改名/删除风险

`D:\iT` 当前：

- Owner = `BUILTIN\Administrators`；
- `AreAccessRulesProtected=False`；
- AU `Modify` 为继承 ACE，含 `Delete`；
- 因此 `Authenticated Users` 可以改名或删除整个 `D:\iT`；
- 只保护 `D:\iT\dsh-im-bridge` 不能消除该风险：路径本身可以被移走，受保护的子目录也随之消失。

这是第十四阶段 `ACL_PARENT_RESIDUAL_AUDIT.md` 已记录的风险，第十五阶段继续确认。

### 3.4 `D:\` 根风险

`D:\` 当前：

- AU 有直接 `Modify, Synchronize`（`Inherited=False`，`Inheritance=None`）；
- AU 有继承型 `0xE0010000`（`ContainerInherit, ObjectInherit, InheritOnly`）；
- BU 有 `ReadAndExecute` 直接 ACE + 继承型 `0xA0000000`；
- 这意味着卷根对 AU 相当宽松；普通账户可在卷根创建顶层目录/文件；
- 本阶段**不建议修改 `D:\`**：它会影响整卷所有项目，范围远超 DSH。

### 3.5 插件入口符号链接风险

`D:\iT\dsh-home\profiles\desktop\node_modules\dsh-im-bridge`：

| 项 | 值 |
|---|---|
| 类型 | `SymbolicLink` |
| 目标 | `..\..\..\..\dsh-im-bridge` |
| 解析后 | `D:\iT\dsh-im-bridge` |
| 目标存在 | 是 |
| 父目录 `node_modules` ACL | AU `Modify` 继承 |
| 链接对象自身 DACL | **NOT VERIFIED**（`Get-Acl` 可能跟随目标；未单独打开重解析点） |

风险：

- 普通账户若能在 `node_modules` 中删除/重建链接，可能把插件入口指向其他目录；
- Windows 符号链接创建通常需要特权，但 junction 创建的限制不同；不能假定普通账户一定不能；
- 即使不能创建链接，AU 也可以删除链接，造成拒绝服务；
- 启动门必须校验链接类型、原始目标、解析后的规范路径，并且目标目录不是重解析点；发现不匹配即停止。

## 4. 逐项回答附件问题

| 附件问题 | 回答 | 证据/说明 |
|---|---|---|
| 当前父目录继承是什么 | `D:\iT` → AU `Modify` 继承；`D:\` → AU 直接 `Modify` + 继承型 ACE | 第 2 节 |
| Authenticated Users 是否能改日志/备份 | **若事务目录默认创建：能** | 第 3.1/3.2 节 |
| 如何保护全部子项 | 创建时使用显式 protected DACL；不给 AU/Users 写/删；子项继承；启动门逐项复核 | 见 `ACL_DESIGN_REVISION.md` |
| Administrators/SYSTEM 权限 | FullControl；这是恢复和运维的必要权限 | 设计表 |
| 部署账户能否创建/写入/验证/恢复 | 当前部署账户是 `BUILTIN\Administrators`，可以；未来独立部署账户需 `ReadAndExecute + Write + DeleteSubdirectoriesAndFiles + ChangePermissions`（目录）和 `Modify + ChangePermissions`（文件） | 见设计表 |
| 如何防普通账户篡改 | 移除 AU/Users 的写/删/改 ACL；不建 Deny；protected DACL；Owner/DACL/重解析点/哈希校验 | 见设计/启动门 |
| 是否验证 Owner/DACL/重解析点 | **当前未实现**；设计中要求启动门验证 | 见 `STARTUP_RECOVERY_SECURITY_GATE.md` |
| 是否不妨碍一键启动恢复门 | 设计上不妨碍：launcher 自提权到管理员，拥有 FullControl；`saveSettings()` 所需的 temp + rename 权限保留 | 见 `ACL_DESIGN_REVISION.md` 第 5 节 |
| 事务目录被普通账户修改时是否停止 | 设计中：ACL/owner/哈希任一异常即停止 | 见启动门 |
| 是否已修改 ACL | **否** | 本阶段只读 |

## 5. 当前 ACL 结论

| 项目 | 结论 |
|---|---|
| 事务目录是否已创建 | **NO** |
| 事务目录 ACL 是否已设计 | **YES（设计）** |
| 事务目录 ACL 是否已实施 | **NO** |
| 当前插件目录 ACL | **FAIL**：AU 可 Modify |
| 当前 settings ACL | **FAIL**：AU 可 Modify |
| 当前 `D:\iT` 路径 ACL | **FAIL**：AU 可改名/删除 |
| 当前 `D:\` 根 ACL | **不修改；残余风险** |
| 普通用户有效权限是否实测 | **NO / NOT VERIFIED** |
| 是否可直接上线 | **NO**；见 `DEPLOYMENT_BLOCKERS.md` |

## 6. 证据文件

| 文件 | 内容 |
|---|---|
| `evidence/ACL_STAGE15_RAW.json` | 关键路径 Owner/Group/Protected/Canonical/SDDL/ACE 原始 JSON |
| `evidence/ACL_STAGE15_ACES.csv` | 逐 ACE 明细 |
| `evidence/ACL_STAGE15_ICACLS.txt` | `icacls` 文本快照 |
| `evidence/TRANSACTION_DIR_ABSENCE.txt` | 事务目录不存在与父目录继承说明 |
| `evidence/SERVICE_STATE.txt` | 服务/端口状态 |
| `evidence/STAGE15_BASELINE.csv` | 文件哈希基线 |
