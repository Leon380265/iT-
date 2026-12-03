# SETTINGS_ACL_AUDIT（settings.json 独立 ACL 审计）

## 0. 边界

- 对象：`D:\iT\dsh-home\im-bridge\settings.json`
- 方式：只读 `Get-Acl`、`Get-FileHash`、`Get-ChildItem` 名称级检查；
- **未读取 settings.json 正文**；
- 未修改 ACL、未写入 settings、未复制 settings 到交付目录；
- 未读取真实记忆/会话内容。

原始证据：

- `evidence/ACL_PARENT_RAW.json`
- `evidence/ACL_PARENT_ACES.csv`
- `evidence/ACL_PARENT_ICACLS.txt`
- `evidence/STAGE14_BASELINE.csv`（仅哈希）

## 1. 当前 ACL

`settings.json`：12,868 B / `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B`

| 主体 | 权限 | 继承 | 说明 |
|---|---|---|---|
| `BUILTIN\Administrators` | `FullControl` | 是 | DSH/部署账户当前以管理员运行 |
| `NT AUTHORITY\SYSTEM` | `FullControl` | 是 | 系统服务/备份 |
| `NT AUTHORITY\Authenticated Users` | `Modify, Synchronize` | 是 | 普通已认证账户可改写/删除 |
| `BUILTIN\Users` | `ReadAndExecute, Synchronize` | 是 | 普通读取 |
| Deny | 无 | — | 没有任何拒绝 ACE |

父目录 `D:\iT\dsh-home\im-bridge`：

- 自身没有直接 ACE；
- 8 条继承 ACE，与 `D:\iT` 相同；
- `Authenticated Users` 仍有 `Modify`，因此目录对象和 settings 文件都可被普通已认证账户改写；
- 目录内还有多项运行时状态/记忆数据；本报告不读取、不列举其内容。

## 2. settings 是否必须独立保护

**必须独立保护。** 理由：

1. `settings.json` 不在 `D:\iT\dsh-im-bridge` 插件目录内，插件目录 ACL 完全不覆盖它；
2. 文件中的配置可能包含凭据、账号、模型、通道等敏感值；本报告不读取正文，但按敏感性按最高等级处理；
3. 文件级 ACL 可以阻止对 `settings.json` 的直接写入/删除，但不能阻止父目录被改名/删除；
4. 父目录 `D:\iT\dsh-home\im-bridge` 还包含运行时状态；只保护一个文件不等于保护整个目录。

## 3. 建议的最小权限方案（仅提案）

### 3.1 `settings.json` 文件级显式 DACL

| 主体 | 建议权限 | 继承 | 说明 |
|---|---|---|---|
| `BUILTIN\Administrators` | `FullControl` | 文件 | 管理员运维与 ACL 修复 |
| `NT AUTHORITY\SYSTEM` | `FullControl` | 文件 | 系统服务/备份 |
| `SK-20260803JBVI\Administrator` | 经 `BUILTIN\Administrators` 获得 FullControl | — | 当前 DSH/部署账户 |
| 未来专用 DSH 服务账户 | `Modify`（仅该文件） | 文件 | 插件 `saveSettings()` 需要写临时文件和 rename；服务账户需能写 |
| `NT AUTHORITY\Authenticated Users` | **移除 `Modify`/`Delete`** | — | 不再允许普通账户改写 |
| `BUILTIN\Users` | **无访问**（或仅 `Read`，若业务确需非敏感读取） | — | settings 含敏感配置，默认不给读 |

关键：

1. `settings.json` 是插件 `saveSettings()` 的目标：该函数写 `settings.json.tmp` 后 `renameSync` 到 `settings.json`；因此服务账户不仅要对文件有写权限，还要对**父目录**有创建临时文件和 rename 所需权限；
2. 若只给文件写权限、不给父目录创建/删除子项权限，`saveSettings()` 会失败；
3. 不应把 `Authenticated Users` 的 `Modify` 保留在文件或父目录上；
4. 不建议使用 `Deny Authenticated Users`，因为它会同时命中管理员令牌；应使用显式 protected DACL 删除不需要的 Allow ACE。

### 3.2 父目录对象保护

`D:\iT\dsh-home\im-bridge` 当前可被普通已认证账户删除/改名。只保护 `settings.json` 文件，路径仍可能被父目录改名破坏。

建议：

| 层级 | 方案 | 影响 |
|---|---|---|
| 最低 | `settings.json` 文件级显式 DACL | 保护文件内容，不保护父目录改名/删除 |
| 推荐 | 父目录 `D:\iT\dsh-home\im-bridge` 显式 protected DACL：Administrators/SYSTEM FullControl；`Authenticated Users` 只读；服务账户按需 Modify/Read | 保护目录对象和子项；会同时影响目录内其他状态文件 |
| 更外层 | `D:\iT\dsh-home` 目录对象的 folder-only 保护 | 防止 `dsh-home` 被整体改名；不影响兄弟项目内容，但需隔离验证 |
| 更外层 | `D:\iT` 目录对象的 folder-only 保护 | 防止整个 iT 根被改名；这是所有项目共同的父路径 |

如果不想扩大范围到整个 `im-bridge` 目录，可以：

1. `settings.json` 文件级显式 DACL；
2. 对 `D:\iT\dsh-home\im-bridge` 目录对象增加一条**只作用于本目录对象**的保护 ACE，移除 `Authenticated Users` 的 `Delete`，但不改变子项继承；
3. 接受目录内其他状态文件仍按现有继承权限由普通账户可写的残余风险，另立范围处理。

### 3.3 为什么不能只做目录级

- 目录级保护可以阻止 `settings.json` 被改写/删除，但会把目录内其他文件一起改了；
- 如果目录内有 DSH 需要写的状态文件，目录级 ACL 可能影响插件运行；
- 所以建议**文件级是必需，目录级是路径保护补充**，两者分开评估。

## 4. 避免影响 `D:\iT` 其他项目

| 措施 | 说明 |
|---|---|
| 不改 `D:\` 根 | 避免影响所有卷内项目 |
| 只改 `D:\iT\dsh-im-bridge` 和 `D:\iT\dsh-home\im-bridge` 两个子树 | 不动其他项目 |
| 若改 `D:\iT`/`D:\iT\dsh-home`，只用 folder-only ACE | 只保护目录对象，不改变子项继承 |
| 先导出 ACL/Owner/Sddl | 变更前保留快照 |
| 隔离卷先做有效权限测试 | 测试普通账户读/写/删除、DSH 账户读写、管理员恢复 |
| 分批实施 | 不一次性修改多个父级 |

## 5. 必须保留的权限

| 主体 | settings.json | 父目录 | 说明 |
|---|---|---|---|
| `BUILTIN\Administrators` | `FullControl` | `FullControl` | 必须保留 |
| `NT AUTHORITY\SYSTEM` | `FullControl` | `FullControl` | 必须保留 |
| 当前 DSH/部署账户（Administrator） | 经 Administrators 获得 FullControl | 经 Administrators 获得 FullControl | 当前启动器以管理员运行 |
| 未来专用 DSH 服务账户 | `Modify` | `Modify`（至少创建临时文件 + rename） | 需实际测试 `saveSettings()` |
| `BUILTIN\Users` | 默认无访问 | `ReadAndExecute`/遍历 | 不给写 |
| `Authenticated Users` | 无写/无删除 | 无写/无删除 | 普通已认证账户不再有 Modify |

## 6. 对插件 `saveSettings()` 的影响

候选 `index.js:2162-2176` 的 `saveSettings()`：

- `2168` 创建 `settings.json.tmp`；
- `2169` 写入临时文件；
- `2170` `renameSync(tmp, settingsFile)`；
- 失败只记录 `settings save failed`，不抛出。

因此 ACL 方案必须保证服务账户对父目录有：

- 创建文件（临时文件）；
- 删除/改名子项（rename 覆盖）；
- 对 `settings.json` 的写/读。

若这些权限不足，不会导致 DSH 崩溃，但会导致设置保存失败；必须在隔离环境用 `saveSettings()` 的实际写入路径验证。本阶段不执行该测试。

## 7. 结论

**D（settings ACL）：现状 FAIL，方案只到设计。**

- settings 必须独立于插件目录保护；
- 文件级显式 DACL 是必需项；
- 父目录改名/删除是独立残留风险，需目录对象保护或书面接受；
- 当前 `Authenticated Users` 的 `Modify` 仍未移除；
- 本阶段未改 ACL、未读 settings 正文、未上传 settings 副本。
