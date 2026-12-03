# ACL_PARENT_RESIDUAL_AUDIT（插件目录父级残留风险）

## 0. 边界

本文件只分析 A 类：`D:\iT\dsh-im-bridge` 插件目录及其父目录的 ACL 残留风险。B 类 `settings.json` 单独见 `SETTINGS_ACL_AUDIT.md`。

- 方式：只读 `Get-Acl`、`icacls`、`Get-Item`；
- 未执行 `Set-Acl`、`icacls /set`、`takeown` 或任何 ACL 修改；
- 未打开生产文件的写句柄；
- 未读取 `settings.json` 正文。

原始证据：

- `evidence/ACL_PARENT_RAW.json`
- `evidence/ACL_PARENT_ACES.csv`
- `evidence/ACL_PARENT_ICACLS.txt`

## 1. 当前父目录继承链

| 路径 | Owner | 直接 ACE | 继承 ACE | 关键事实 |
|---|---|---|---|---|
| `D:\` | `NT AUTHORITY\SYSTEM` | 8 | 0 | `Authenticated Users` 有直接 `Modify, Synchronize`；另有 `ContainerInherit, ObjectInherit` + `InheritOnly` 复合 ACE |
| `D:\iT` | `BUILTIN\Administrators` | 0 | 8 | 继承 `Authenticated Users` `Modify`（`Inherited=True`，`Inheritance=None`）和继承专用 ACE |
| `D:\iT\dsh-im-bridge` | `BUILTIN\Administrators` | 0 | 8 | 与 `D:\iT` 相同的 8 条继承 ACE |
| `index.js` | `BUILTIN\Administrators` | 0 | 4 | 继承 `Authenticated Users` `Modify`；无 Deny |
| `console.html` | 同上 | 0 | 4 | 同上 |
| `local-persona-state.js` | 同上 | 0 | 4 | 同上 |

### 1.1 关键 ACE

`D:\` 的 `NT AUTHORITY\Authenticated Users`：

- 直接 `Modify, Synchronize`，`Inherited=False`，`Inheritance=None`；
- 继承专用 `-536805376`（`ContainerInherit, ObjectInherit` + `InheritOnly`）。

`D:\iT`、`D:\iT\dsh-im-bridge` 和三份文件：

- 都没有直接 ACE；
- 都继承 `Authenticated Users` 的 `Modify, Synchronize`；
- 都没有 Deny ACE。

### 1.2 `Modify` 的实际含义

`FileSystemRights.Modify` 的数值为 `197055`，包含：

- `ReadAndExecute`
- `Write`
- `Delete`

它**不包含** `DeleteSubdirectoriesAndFiles`（`64`）。这意味着：

- `D:\iT` 自身的 `Delete` 允许对 `D:\iT` 这个目录对象执行删除/改名；
- 但 `D:\iT` 是否能把 `dsh-im-bridge` 子目录一并删除，还要看子目录自身的 `Delete` 或父目录的 `DeleteSubdirectoriesAndFiles`；
- 当前子目录 `dsh-im-bridge` 自身也继承 `Modify`，因此它自身有 `Delete`，风险成立。

## 2. 只保护插件目录能解决什么

如果只对 `D:\iT\dsh-im-bridge` 设置显式 protected DACL，并阻断来自 `D:\`/`D:\iT` 的 `Authenticated Users` 写继承：

### 2.1 能解决

1. 普通已认证账户不能改写 `index.js`、`console.html`、`local-persona-state.js`；
2. 普通已认证账户不能在插件目录内新建/替换文件（取决于显式 DACL 是否保留 `Write`/`CreateFiles`）；
3. 目录对象若同时移除 `Authenticated Users` 的 `Delete`，静态上可阻止对该目录的直接删除/改名；
4. 不影响 `D:\iT` 下其他项目的内容权限，因为只改这一个子树的显式 DACL。

### 2.2 不能解决

1. **`D:\iT` 自身可被改名/删除**：`D:\iT` 仍有 `Authenticated Users` `Modify`（含 `Delete`），路径前缀可能被改掉；
2. **`D:\iT` 的父级仍可创建/改名其他目录**：如果攻击者能改 `D:\iT` 名称，插件路径整体失效；
3. **settings 不在插件目录内**：插件目录 ACL 完全不覆盖 `D:\iT\dsh-home\im-bridge\settings.json`；
4. **同目录外的其他数据**：`D:\iT\dsh-home` 下记忆/状态文件仍有继承写权限，插件目录 ACL 不覆盖；
5. **管理员/SYSTEM 仍可改**：这是受信任的高权限，不是普通账户风险，但意味着“ACL 不能防管理员误操作”。

## 3. 父目录是否仍有删除/重命名风险

### 3.1 `D:\iT\dsh-im-bridge` 目录对象

- 当前：继承 `Authenticated Users` `Modify`，自身有 `Delete`；
- 只保护文件、不保护目录对象：普通账户仍可能删除/改名目录；
- 保护目录对象（显式 DACL、移除 `Authenticated Users` 的 `Delete`、保留管理员/SYSTEM FullControl）：静态上可阻断对目录的直接删除/改名；
- 仍需在隔离卷验证：`ReplaceFile`/`MoveFileEx` 的父级 `FILE_DELETE_CHILD` 行为、以及 `D:\iT` 父级 ACE 是否仍允许目录项变更。

### 3.2 `D:\iT` 目录对象

- 当前：`Authenticated Users` 继承 `Modify`，含 `Delete`；
- 风险：普通已认证账户可删除/改名整个 `D:\iT`；
- 只保护 `D:\iT\dsh-im-bridge` 不能阻止 `D:\iT` 被改名；
- 若要关闭，需要一条**只作用于 `D:\iT` 目录对象本身**的 `Deny Delete`（`This folder only`，不继承），或接受该残余风险；
- 该 ACE 不应改变 `D:\iT` 下其他项目的内容权限；但它会改变 `D:\iT` 目录对象的删除/改名能力，必须在隔离环境验证。

### 3.3 `D:\iT\dsh-home` 目录对象

- 同理，`D:\iT\dsh-home` 自身也继承 `Authenticated Users` `Modify`，可被删除/改名；
- 这会使 settings 路径整体失效；
- 需要在 `SETTINGS_ACL_AUDIT.md` 中单独给出文件夹对象保护方案。

## 4. 建议的最小权限方案（仅提案）

### 4.1 插件目录 `D:\iT\dsh-im-bridge`

| 主体 | 建议权限 | 继承 | 说明 |
|---|---|---|---|
| `BUILTIN\Administrators` | `FullControl` | 目录 + 子项 | 管理员运维、ACL 修复 |
| `NT AUTHORITY\SYSTEM` | `FullControl` | 目录 + 子项 | 系统服务、备份、安全软件 |
| `BUILTIN\Users` | `ReadAndExecute, Synchronize` | 目录 + 子项 | 普通读取/执行；不写 |
| `NT AUTHORITY\Authenticated Users` | `ReadAndExecute`；**移除 `Modify` 和 `Delete`** | 目录 + 子项 | 阻断普通写/删除 |
| `SK-20260803JBVI\Administrator` | 不额外加 ACE | — | 已属 `BUILTIN\Administrators`；再加显式 ACE 反而扩大攻击面 |
| 未来专用部署账户 | `Modify`（目录 + 子项） | 目录 + 子项 | 需创建临时文件/原子替换；不给 `FullControl` |

关键：

1. 显式 DACL 必须保护**目录对象本身**，不能只保护三个文件；
2. 继承标志用 `ContainerInherit, ObjectInherit`；
3. 移除 `Authenticated Users` 的 `Delete`，否则目录仍可被改名/删除；
4. 保留 `BUILTIN\Users` 只读，不要用 `Authenticated Users` 的宽泛写权限替代。

### 4.2 `D:\iT` 目录对象（可选但关键）

若要关闭“`D:\iT` 被整体改名/删除”的残余风险：

- 在 `D:\iT` 上加一条 `Authenticated Users` 的 `Deny Delete`；
- 作用范围：`This folder only`；
- 不继承到子项；
- 不影响其他项目的文件内容权限；
- 必须在隔离环境验证不会阻止 `D:\iT` 下正常的子项创建/改名。

如果龙娘选择不改 `D:\iT`，则必须书面接受“普通已认证账户可改名/删除整个 iT 根目录”的残余风险。

## 5. 如何避免影响 `D:\iT` 其他项目

| 措施 | 说明 |
|---|---|
| 不改 `D:\` 根 | 保留卷根现有 ACE，避免影响所有卷内项目 |
| 不改 `D:\iT` 的继承 ACE | 只对 `D:\iT` 加 `This folder only` 的 `Deny Delete`（若采用） |
| 只对 `D:\iT\dsh-im-bridge` 建显式 DACL | 不动兄弟目录 |
| 变更前导出 ACL | `Get-Acl` / `icacls` 快照，记录 Owner、Group、Sddl |
| 变更后做有效权限测试 | 用普通测试账户尝试读/写/删除/改名，确认只读可读、写被拒、其他项目不受影响 |
| 分批实施 | 先隔离卷，再生产维护窗口；不一次改多个目录 |

## 6. 管理员、SYSTEM、Users、部署账户保留权限

| 主体 | 插件目录 | 说明 |
|---|---|---|
| `BUILTIN\Administrators` | `FullControl` | 必须保留 |
| `NT AUTHORITY\SYSTEM` | `FullControl` | 必须保留 |
| `BUILTIN\Users` | `ReadAndExecute` | 仅读/遍历；不写 |
| `NT AUTHORITY\Authenticated Users` | `ReadAndExecute` | 不保留 `Modify`/`Delete` |
| `SK-20260803JBVI\Administrator` | 经 Administrators 获得 FullControl | 当前部署账户 |
| 未来专用部署账户 | `Modify` | 只给替换/回滚所需；不给改 ACL |

## 7. 结论

**D（插件目录 ACL）：现状仍 FAIL，方案只到设计。**

- 只保护插件目录可以阻断普通账户改写三份文件，但**不能阻断 `D:\iT` 自身被改名/删除**；
- 要关闭目录项风险，需要保护 `D:\iT\dsh-im-bridge` 目录对象，并评估 `D:\iT` 的 folder-only `Deny Delete`；
- settings 不在插件目录内，必须独立处理，不能假设插件 ACL 覆盖；
- 本阶段未执行任何 ACL 修改；所有方案都需要隔离环境验证后再谈生产实施。
