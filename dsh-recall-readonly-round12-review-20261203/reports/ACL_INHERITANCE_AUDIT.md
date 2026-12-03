# ACL_INHERITANCE_AUDIT（ACL 继承链与最小权限方案）

## 0. 取证边界

- 方式：只读 `Get-Acl`、`whoami /user`、`whoami /groups`、`Get-Item`；未修改 Owner/Group/ACE/继承标志。
- 原始证据：`evidence/ACL_RAW.txt`（第十二阶段重新采集）。
- 历史对照：第十一阶段 `reports/ACL_SECURITY_AUDIT.md`、`tests/ACL_RAW.txt`。
- 本阶段**不执行**任何 `Set-Acl`、`icacls`、`takeown` 或等价操作。

## 1. `D:\` 根目录直接 ACE

`D:\` Owner/Group 均为 `NT AUTHORITY\SYSTEM`。`Get-Acl` 显示 8 条直接 Allow ACE，0 条继承 ACE：

| Identity | AccessControlType | FileSystemRights | IsInherited | InheritanceFlags | PropagationFlags |
|---|---|---|---|---|---|
| `NT AUTHORITY\Authenticated Users` | Allow | `-536805376`（复合继承掩码；PowerShell 显示为继承专用项） | False | `ContainerInherit, ObjectInherit` | `InheritOnly` |
| `NT AUTHORITY\Authenticated Users` | Allow | `Modify, Synchronize` | False | None | None |
| `NT AUTHORITY\SYSTEM` | Allow | `FullControl` | False | None | None |
| `NT AUTHORITY\SYSTEM` | Allow | `268435456`（继承专用） | False | `ContainerInherit, ObjectInherit` | `InheritOnly` |
| `BUILTIN\Administrators` | Allow | `268435456`（继承专用） | False | `ContainerInherit, ObjectInherit` | `InheritOnly` |
| `BUILTIN\Administrators` | Allow | `FullControl` | False | None | None |
| `BUILTIN\Users` | Allow | `ReadAndExecute, Synchronize` | False | None | None |
| `BUILTIN\Users` | Allow | `-1610612736`（继承专用） | False | `ContainerInherit, ObjectInherit` | `InheritOnly` |

关键点：

- `Authenticated Users` 在 `D:\` 上有一条**直接** `Modify, Synchronize` ACE，`InheritanceFlags=None`，作用于 `D:\` 目录本身。
- 另有一条 `-536805376` 的 `ContainerInherit, ObjectInherit` + `InheritOnly` ACE，作用于 `D:\` 的子目录和子文件。
- 因而 `D:\` 下的子项会收到 `Authenticated Users` 的写/改权限，除非子项显式阻断继承。

## 2. 继承到 `D:\iT`、插件目录与三份文件

| 路径 | Owner | Group | 直接 ACE | 继承 ACE | 关键有效权限 |
|---|---|---|---|---|---|
| `D:\` | `NT AUTHORITY\SYSTEM` | `NT AUTHORITY\SYSTEM` | 8 | 0 | `Authenticated Users` `Modify, Synchronize`；`Administrators`/`SYSTEM` FullControl；`Users` ReadAndExecute |
| `D:\iT` | `BUILTIN\Administrators` | `SK-20260803JBVI\None` | 0 | 8 | 与 `D:\` 相同的 8 条，全部 `IsInherited=True` |
| `D:\iT\dsh-im-bridge` | `BUILTIN\Administrators` | `SK-20260803JBVI\None` | 0 | 8 | 与 `D:\iT` 相同的 8 条，全部继承 |
| `index.js` | `BUILTIN\Administrators` | `SK-20260803JBVI\None` | 0 | 4 | `Administrators`/`SYSTEM` FullControl；`Authenticated Users` Modify；`Users` ReadAndExecute |
| `console.html` | 同上 | 同上 | 0 | 4 | 同上 |
| `local-persona-state.js` | 同上 | 同上 | 0 | 4 | 同上 |

### 2.1 继承链

```text
D:\  (AU Modify, Synchronize；AU inherit-only ContainerInherit,ObjectInherit)
  -> D:\iT  (8 inherited ACEs; no direct ACE)
    -> D:\iT\dsh-im-bridge  (8 inherited ACEs; no direct ACE)
      -> index.js  (4 inherited ACEs; no direct ACE; no Deny)
      -> console.html  (4 inherited ACEs; no direct ACE; no Deny)
      -> local-persona-state.js  (4 inherited ACEs; no direct ACE; no Deny)
```

### 2.2 是否存在其他父目录或显式 ACE

- `D:\iT`、`D:\iT\dsh-im-bridge`、三份文件均**没有直接 ACE**；所有 Allow 均标记 `IsInherited=True`。
- 三份文件均**没有 Deny ACE**。
- 当前没有发现 `D:\iT` 下其他目录或文件对三份生产文件设置显式覆盖；继承源只有 `D:\` 的直接 ACE 链。
- `settings.json` 位于 `D:\iT\dsh-home\im-bridge\settings.json`，不在插件目录内；其 ACL 未在本表内重新展开，但其所在卷同样受 `D:\` 的 `Authenticated Users` 继承影响。该文件本阶段未读取正文、未修改。

## 3. 普通本机账户能否修改三份生产文件

**可以（继承权限范围内）。**

理由：

1. `D:\` 的 `Authenticated Users` 有 `Modify, Synchronize` 直接 ACE，并以 `ContainerInherit, ObjectInherit` 向子项传播。
2. `D:\iT`、插件目录、三份文件没有显式 Deny 或阻断继承的直接 ACE。
3. 任何通过本机认证、属于 `Authenticated Users` 的普通账户，在获得目录/文件遍历后，可覆盖三份生产文件；`BUILTIN\Users` 单独的 `ReadAndExecute` 不构成保护，因为普通账户通常同时属于 `Authenticated Users`。
4. 这是静态 ACL 结论；本阶段没有打开写句柄、没有实际写测试。

风险评级：

| 维度 | 评级 | 说明 |
|---|---|---|
| 完整性影响 | 高 | 可篡改生产插件代码与共享状态模块 |
| 触发可能性 | 中 | 单管理员工作站，但不能排除其他登录账户或凭据泄露 |
| 本轮阻断性 | 中 | 不阻断候选静态审查；部署前应处理或书面接受 |
| 检测难度 | 中 | 哈希基线可发现漂移，但不能阻止写入 |

## 4. 部署账户通过 Administrators 获得 FullControl 的证据

`whoami /user`：

```text
sk-20260803jbvi\administrator  S-1-5-21-713698160-787917150-4291567767-500
```

`whoami /groups` 关键成员：

- `BUILTIN\Administrators`（Enabled，Group owner）
- `BUILTIN\Users`（Enabled）
- `NT AUTHORITY\Authenticated Users`（Enabled）
- `Mandatory Label\High Mandatory Level`

`D:\iT`、`D:\iT\dsh-im-bridge` 与三份文件均继承 `BUILTIN\Administrators` 的 `FullControl`；部署账户属于 `BUILTIN\Administrators`，因此静态上具备读、写、改 ACL 的权限。另因属于 `Authenticated Users`，也通过 `Modify` 获得写权限。

注意：这是 ACL 静态判断；本阶段未做实际写句柄测试，未创建/覆盖/重命名任何生产文件。

## 5. 最小权限方案（仅提案，未执行）

### 5.1 目标

- 只收紧 `D:\iT\dsh-im-bridge` 子树，不修改 `D:\` 根和其他项目目录。
- 保留管理员、SYSTEM、部署账户、普通读取所需的最小权限。
- 阻断 `Authenticated Users` 对三份生产文件的 `Modify` 继承。

### 5.2 建议保留/移除的权限

| 主体 | 建议权限 | 继承 | 说明 |
|---|---|---|---|
| `BUILTIN\Administrators` | `FullControl` | `ContainerInherit, ObjectInherit` | 保留管理员运维与 ACL 修复能力 |
| `NT AUTHORITY\SYSTEM` | `FullControl` | `ContainerInherit, ObjectInherit` | 保留系统服务/备份/安全软件访问 |
| `SK-20260803JBVI\Administrator` | 不额外加 ACE，依赖 `BUILTIN\Administrators` 的 FullControl | 继承 | 当前部署账户已在 Administrators；再加显式 ACE 反而扩大攻击面 |
| 专用部署账户（如未来改用非管理员） | `Modify`（目录 + 子项），另给 `settings.json` 只读 | `ContainerInherit, ObjectInherit` | 只在确实改用专用账户时添加；`Modify` 足够创建临时文件、替换、恢复 |
| `BUILTIN\Users` | `ReadAndExecute, Synchronize` | `ContainerInherit, ObjectInherit` | 保留本机普通读取/执行；不授予写 |
| `NT AUTHORITY\Authenticated Users` | **移除 `Modify`**；如确需远程读取，仅保留 `ReadAndExecute` | — | 这是当前风险的核心；如果业务不需要，连读取也可移除 |

### 5.3 实施要点（提案）

1. 在 `D:\iT\dsh-im-bridge` 上建立显式 DACL，启用“保护此对象，不继承父级权限”，把需要的 ACE 复制到显式 DACL；不要直接改 `D:\` 根。
2. 设置 `ContainerInherit, ObjectInherit`，让三份文件继承新的显式子项权限。
3. 确认 `settings.json` 不在该目录；它需要单独评估，不能假设插件目录 ACL 覆盖它。
4. 变更前导出 ACL、Owner、Group 和继承标志；变更后用 `Get-Acl` 回读并做只读验证。
5. 变更后先做静态 ACL 对比，再做隔离环境读取/写入测试；不得在未授权生产环境直接改 ACL。

### 5.4 只保护插件目录是否可行

- **可以做到不修改 `D:\` 根**：对 `D:\iT\dsh-im-bridge` 设置显式 protected DACL，阻断来自 `D:\`/`D:\iT` 的 `Authenticated Users` 写继承；`D:\` 根和其他项目目录不动。
- **但“只保护子目录”不等于覆盖所有父级风险**：`D:\iT` 自身仍有 `Authenticated Users` 的 `Modify`；如果该 ACE 包含对子目录的删除/重命名能力，攻击者可能不改文件内容而改目录项。要完全关闭目录级风险，可能需要在 `D:\iT` 上对该子目录做一条最小 ACE 调整，或由龙娘书面接受“目录可被重命名/删除”的残余风险。
- 因此建议的最小范围是：**`D:\iT\dsh-im-bridge` 子树显式 DACL + 视需要一条 `D:\iT` 父级最小 ACE**；仍不需要改 `D:\` 根。

## 6. 本项结论

**D. ACL 风险及最小权限方案：FAIL（现状风险未收敛）。**

- 风险事实已核实：`D:\` 的 `Authenticated Users` `Modify` 继承到三份生产文件；普通已认证本机账户可改；部署账户经 Administrators 获得 FullControl。
- 最小权限方案已提出，但本阶段按约束**未实施**；因此不能把现状判为安全通过。
- 方案本身是“只收紧插件目录”的方向，不改 `D:\` 根；若要求阻断目录级删除/重命名，需额外评估 `D:\iT` 的父级最小 ACE。
- 未做写测试、未改 ACL、未读取真实记忆或会话内容。
