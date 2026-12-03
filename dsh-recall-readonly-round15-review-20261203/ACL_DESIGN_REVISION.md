# ACL_DESIGN_REVISION（插件 / settings / 事务目录三套 ACL 修正方案）

## 0. 结论先行

| 项目 | 结论 |
|---|---|
| 是否需要对 `Authenticated Users` 设 Deny | **不需要，也不建议**；Deny 会命中管理员，且难审计 |
| 是否正确做法 | **protected DACL + 移除不必要的继承 Allow + 只给可信主体最小权限** |
| 三套 ACL 是否在逻辑上冲突 | **设计层面不冲突；当前现状仍 FAIL** |
| 是否保留 `saveSettings()` 的临时文件 + rename | **是；设计中保留父目录创建文件与目标文件删除/改名权限** |
| 是否修改 `D:\iT` | **设计给出“窄修复”选项；本阶段不执行** |
| 是否修改 `D:\` | **不修改；单独列为残余风险** |
| 是否已实施 | **NO**；只设计 |
| 是否已验证普通用户 | **NO / NOT VERIFIED** |

## 1. 设计原则

1. **不建 Deny ACE**：不对 `Authenticated Users` / `BUILTIN\Users` 设会同时命中管理员的 Deny。
2. **protected DACL**：对三个受保护根设置 `SE_DACL_PROTECTED`，阻止父目录继承 ACE 继续进入。
3. **移除不必要的继承 Allow**：尤其是 `Authenticated Users: Modify`；不是靠 Deny 压制。
4. **最小权限**：普通用户只读插件；settings 与事务目录对普通用户无访问。
5. **保留管理员/SYSTEM FullControl**：恢复、运维、故障排查需要。
6. **区分四种动作**：写文件内容、在目录内创建文件、删除子项、删除/改名目录自身。
7. **目录容器不给 Delete**：用 `Write + DeleteSubdirectoriesAndFiles` 管理子项，避免部署/服务账户把容器本身改名或删除。
8. **文件给 Modify**：文件替换/改名需要文件上的 `DELETE`；`Modify` 含 `Delete`。
9. **`ReplaceFileW` 需要 `WRITE_DAC`**：替换文件必须有 `WRITE_DAC` 才能保留目标 DACL；临时文件由部署账户创建并显式给 `ChangePermissions`。
10. **不让 `settings.json.tmp` 成为绕过点**：父目录 ACL 与 `settings.json` 文件 ACL 必须等价；temp 继承父目录，不能有“只给 settings 文件”的额外 ACE。
11. **不扩大修改范围**：`D:\` 根不动；`D:\iT` 只做“目录对象不删除”的窄修复选项。
12. **隔离验证**：所有 ACL 变更先在隔离卷/VM + 普通测试账户验证，再谈生产。

## 2. 主体与缩写

| 缩写 | 主体 | 说明 |
|---|---|---|
| `BA` | `BUILTIN\Administrators` | 当前部署账户属于此组；FullControl |
| `SY` | `NT AUTHORITY\SYSTEM` | 系统服务；FullControl |
| `BU` | `BUILTIN\Users` | 普通本地用户；只读插件，不访问 settings/txn |
| `AU` | `NT AUTHORITY\Authenticated Users` | 当前风险来源；设计中从受保护根移除写/删 |
| `DEPLOY` | 专用部署账户（未来） | 当前可由 `BA` 代表；需要写插件/事务目录 |
| `DSH` | DSH 运行账户（未来） | 当前 launcher 自提权为管理员；需要读插件、写 settings |

**当前实际：** `whoami` = `SK-20260803JBVI\Administrator`；组含 `BUILTIN\Administrators`、`BUILTIN\Users`、`NT AUTHORITY\INTERACTIVE`、`NT AUTHORITY\Authenticated Users`、`High Mandatory Level`。因此当前 `BA` 即部署账户；未来拆分 `DEPLOY`/`DSH` 时按下表授权。

## 3. 权限语义对照

| 需求 | 需要的权限 | 说明 |
|---|---|---|
| 写文件内容 | `WriteData` / `AppendData` | `Modify`、`Write` 均含 |
| 在目录内创建文件 | `FILE_ADD_FILE`（目录上的 `WriteData`） | `Write` 含 |
| 在目录内创建子目录 | `FILE_ADD_SUBDIRECTORY`（目录上的 `AppendData`） | `Write` 含 |
| 删除子文件/子目录 | `FILE_DELETE_CHILD`（`DeleteSubdirectoriesAndFiles`） | 父目录权限；也可由子文件 `DELETE` 满足 |
| 删除/改名目录自身 | `DELETE`（目录对象上的 Delete） | `Modify` 含；本设计对容器不授予 |
| 改名文件 | 文件 `DELETE` 或父目录 `FILE_DELETE_CHILD` | 文件 `Modify` 含 `DELETE` |
| 修改 DACL | `WRITE_DAC`（`ChangePermissions`） | `ReplaceFileW` 保留 ACL 需要 |
| 修改 Owner | `WRITE_OWNER`（`TakeOwnership`） | 本设计不授予 |
| 读取/遍历 | `ReadAndExecute` | 目录遍历 + 读文件 |
| 完全控制 | `FullControl` | 仅 BA/SYSTEM |

**关键区分：**

- `Modify` = `ReadAndExecute + Write + Delete + Synchronize`（不含 `FILE_DELETE_CHILD`、不含 `WRITE_DAC`）；
- `Write` = `WriteData + AppendData + WriteAttributes + WriteExtendedAttributes`（不等于删除）；
- `DeleteSubdirectoriesAndFiles` = `FILE_DELETE_CHILD`，只删子项，不删目录自身；
- 对目录对象给 `Modify` 会允许删除/改名目录自身；本设计对三个容器根**不直接给 `Modify`**，而是给 `ReadAndExecute + Write + DeleteSubdirectoriesAndFiles`，再对文件给 `Modify`。

## 4. 三套 ACL 方案

### 4.1 插件目录 `D:\iT\dsh-im-bridge`

#### 目标

- 普通用户只能读插件代码，不能改、删、替换；
- DSH 运行时只读插件；
- 部署账户可以创建同目录临时文件、替换三份生产文件、保留目标 DACL；
- 不阻止 `ReplaceFileW` 的 `DELETE` / `WRITE_DAC` 需求。

#### 目录对象 ACE

| 主体 | 权限 | 继承 | 作用 |
|---|---|---|---|
| `BA` | FullControl | 此目录 + 子项 | 管理员运维 |
| `SY` | FullControl | 此目录 + 子项 | 系统服务 |
| `BU` | ReadAndExecute | 此目录 + 子项 | 普通用户只读 |
| `DEPLOY` | ReadAndExecute, Write, DeleteSubdirectoriesAndFiles, ChangePermissions, Synchronize | 此目录 + 子目录 | 创建临时文件/子目录、删除子项、改 DACL；**不含目录自身 Delete** |
| `DSH` | ReadAndExecute | 此目录 + 子项 | 运行时只读插件 |

#### 文件 ACE（`index.js`、`console.html`、`local-persona-state.js`、`package.json` 等）

| 主体 | 权限 | 继承 | 作用 |
|---|---|---|---|
| `BA` | FullControl | 继承 | 管理员 |
| `SY` | FullControl | 继承 | 系统 |
| `BU` | ReadAndExecute | 继承 | 普通用户只读 |
| `DEPLOY` | Modify, ChangePermissions | 继承 | 写内容、删除/改名、`WRITE_DAC` |
| `DSH` | ReadAndExecute | 继承 | 运行时只读 |

#### 为什么不给插件目录 AU

- 当前 AU 的 `Modify` 继承是风险来源；
- 插件代码不是秘密，`BU` 只读足够；
- 若某些服务以 `Authenticated Users` 身份运行但不在 `BU` 中，需要单独列出该服务 SID，不要恢复 AU 的宽泛 Modify。

#### `ReplaceFileW` 权限核对

| 对象 | 需要的权限 | 本方案 |
|---|---|---|
| 目标文件 | `GENERIC_READ`、`DELETE`、`SYNCHRONIZE`；调用方写访问 | `DEPLOY: Modify` 含 Read/Write/Delete |
| 替换临时文件 | `GENERIC_READ`、`GENERIC_WRITE`、`DELETE`、`WRITE_DAC`、`SYNCHRONIZE` | 临时文件继承 `DEPLOY: Modify, ChangePermissions`；`ChangePermissions` 提供 `WRITE_DAC` |
| 父目录 | 创建临时文件/删除子项 | `DEPLOY: Write + DeleteSubdirectoriesAndFiles` |
| 备份 | 同卷，创建备份 | 事务目录，见 4.3 |

**注意：** 如果临时文件不是由 `DEPLOY` 创建，或临时文件 Owner 是其他主体，`ReplaceFileW` 可能无法用 `WRITE_DAC` 合并 ACL；因此部署脚本必须：

1. 以 `DEPLOY` 身份创建临时文件；
2. 创建后立即验证 Owner 与 DACL；
3. 失败则停止，不替换。

### 4.2 Settings 目录与 `settings.json`

#### 目标

- 普通用户不能读/改/删 settings；
- DSH 可以写 `settings.json.tmp` 并 rename 到 `settings.json`；
- 不破坏 `saveSettings()` 的现有行为；
- 父目录与文件 ACL 等价，避免 temp 继承出更宽权限。

#### 目录 `D:\iT\dsh-home\im-bridge` ACE

| 主体 | 权限 | 继承 | 作用 |
|---|---|---|---|
| `BA` | FullControl | 此目录 + 子项 | 管理员 |
| `SY` | FullControl | 此目录 + 子项 | 系统 |
| `DSH` | ReadAndExecute, Write, DeleteSubdirectoriesAndFiles, Synchronize | 此目录 + 子目录 | 创建 temp、删除/改名子文件；**不含目录自身 Delete** |
| `DEPLOY` | ReadAndExecute（可选） | 此目录 + 子项 | 只读核查；若部署不需要读 settings，可省略 |
| `BU` | **无 ACE** | — | 普通用户无访问 |
| `AU` | **无 ACE** | — | 不继承 |

> **实现细节**：上表是“目录对象”权限。为了让 `settings.json.tmp` 继承到文件级 `Modify`，父目录还必须额外有一条 **文件对象继承（ObjectInherit, InheritOnly）** 的 `DSH: Modify` ACE；或者对 `settings.json` 与 `settings.json.tmp` 分别显式设置 `DSH: Modify`。只给目录级 `Write` 不足以让 temp 获得 `DELETE`。

#### 文件 `settings.json` ACE

| 主体 | 权限 | 继承 | 作用 |
|---|---|---|---|
| `BA` | FullControl | 显式/继承 | 管理员 |
| `SY` | FullControl | 显式/继承 | 系统 |
| `DSH` | Modify | 显式/继承 | 读、写、删除/改名 |
| `BU` | **无 ACE** | — | 普通用户无访问 |
| `AU` | **无 ACE** | — | 不继承 |

#### 为什么这样能保住 `saveSettings()`

当前生产 `index.js:2160-2174`（候选 `2162-2176`）的行为：

1. `fs.writeFileSync(settingsPath + '.tmp', json, 'utf8')`；
2. `fs.renameSync(settingsPath + '.tmp', settingsPath)`。

| 动作 | 需要的权限 | 本方案如何满足 |
|---|---|---|
| 创建 `settings.json.tmp` | 父目录 `FILE_ADD_FILE` | `DSH: Write` |
| 写 temp 内容 | temp 文件 `WriteData` | temp 继承父目录文件 ACE `DSH: Modify` |
| rename 覆盖 `settings.json` | 目标文件 `DELETE`，或父目录 `FILE_DELETE_CHILD` | `settings.json` 上 `DSH: Modify` 含 `DELETE`；父目录也有 `DeleteSubdirectoriesAndFiles` 作为后备 |
| 读取 settings | 文件 `ReadData` | `DSH: Modify` 含 Read |
| 不删除/改名 `im-bridge` 目录自身 | 目录对象无 `DELETE` | `DSH` 目录 ACE 不含 `Delete` |

**关键约束：**

1. 父目录 ACE 与 `settings.json` ACE 必须对 `DSH` 等价；不要给 `settings.json` 单独加一个 `DSH: FullControl` 而父目录只有 `Modify`，否则 temp 与目标权限不一致。
2. `settings.json.tmp` 固定名字存在被预创建/重解析点利用的风险；当前代码没有 `O_NOFOLLOW`/`lstat` 检查。ACL 只能阻止普通用户在父目录创建，不能替代代码加固。
3. 如果 `settings.json.tmp` 已存在且 Owner/DACL 异常，`writeFileSync` 可能复用；部署/启动门应删除或拒绝异常 temp。**本阶段不修改代码，只记录为阻塞项。**
4. `renameSync` 在 Windows 上可能不保留目标 DACL；由于 temp 继承父目录的安全 ACL，且父目录/文件 ACL 等价，替换后仍是同一组主体。仍需隔离测试确认。

#### 为什么不给 `DSH` 目录 `Modify`

`Modify` 含 `DELETE`，会让 DSH 能改名/删除整个 `im-bridge` 目录。用 `ReadAndExecute + Write + DeleteSubdirectoriesAndFiles` 可以管理子文件，但不能动容器本身。若隔离测试证明 `renameSync` 必须父目录 `Modify` 才能工作，再单独评估，不要默认放宽。

### 4.3 事务目录 `D:\iT\dsh-deploy-state`

#### 目标

- 普通用户/`Authenticated Users` 不能读/写/删事务日志、备份、暂存；
- `DEPLOY` 可以创建事务子目录、写 journal/backup/stage、验证哈希、恢复；
- `DSH` 不需要访问事务目录；
- 启动门以管理员身份运行，能读全部；恢复时能写；
- 事务目录被普通账户改动时，启动门能检测并停止。

#### 根目录 ACE

| 主体 | 权限 | 继承 | 作用 |
|---|---|---|---|
| `BA` | FullControl | 此目录 + 子项 | 管理员/启动门 |
| `SY` | FullControl | 此目录 + 子项 | 系统 |
| `DEPLOY` | ReadAndExecute, Write, DeleteSubdirectoriesAndFiles, ChangePermissions, Synchronize | 此目录 + 子目录 | 创建 txn 子目录/文件、删除子项、改 DACL；**不含根目录自身 Delete** |
| `DSH` | **无 ACE** | — | 不需要 |
| `BU` | **无 ACE** | — | 普通用户无访问 |
| `AU` | **无 ACE** | — | 不继承 |

> **实现细节**：根目录需要两条 `DEPLOY` ACE：一条目录继承（`CI`）负责创建/删除子目录，一条文件继承（`OI`）给文件 `Modify, ChangePermissions`。否则 `txn.json`、`stage\*` 等文件不会自动获得文件级 `DELETE`/`WRITE_DAC`。`journal\` 还需要更窄的文件 ACE：`DEPLOY: ReadAndExecute, Write`，且不含 `DELETE`。

#### 子项权限

| 子项 | 主体 | 权限 | 说明 |
|---|---|---|---|
| `txn-<id>\` | `DEPLOY` | 继承根目录 ACE | 创建事务子目录 |
| `txn.json` | `DEPLOY` | 创建阶段 `Modify, ChangePermissions`；完成后 `ReadAndExecute` | 元数据不可变；完成后降为只读 |
| `journal\` | `DEPLOY` | `ReadAndExecute, Write`（无 `Delete`、无 `DeleteSubdirectoriesAndFiles`） | 只允许写/追加，不允许删 journal 文件或目录 |
| `journal\journal.jsonl` | `DEPLOY` | `ReadAndExecute, Write`（无 `Delete`） | 追加写；Admin 可清理 |
| `baseline\` | `DEPLOY` | `ReadAndExecute, Write, DeleteSubdirectoriesAndFiles` | 创建备份；备份文件写完后降为只读 |
| `baseline\*.js/.html` | `DEPLOY` | `ReadAndExecute`（完成后） | 只能读，不可改/删；Admin 可清理 |
| `stage\` | `DEPLOY` | `ReadAndExecute, Write, DeleteSubdirectoriesAndFiles` | 候选暂存 |
| `stage\*` | `DEPLOY` | `ReadAndExecute, Write` | 写入/校验/删除由父目录 DC 支持 |
| `anchors\` | `DEPLOY` | `ReadAndExecute`（只读） | 可选：存放 `txn.json` / 备份清单的 SHA256 锚点 |

#### 为什么 journal 单独放子目录

- 根目录 `DEPLOY: DeleteSubdirectoriesAndFiles` 会允许删除子项；
- 如果把 `journal.jsonl` 放根目录，`DEPLOY` 可以通过父目录 DC 删除它；
- 把 journal 放 `journal\`，并对 `journal\` 不给 `DEPLOY` 的 `DeleteSubdirectoriesAndFiles`，`DEPLOY` 只能写/追加，不能删 journal 文件/目录；
- Admin/SYSTEM 仍可清理；这是“防普通账户 + 防误删”，不是防管理员。

#### `txn.json` 与备份的完整性

- `txn.json` 在事务创建阶段写入，完成后降为只读；任何修改都视为异常；
- `baseline\` 备份文件写完后降为只读；恢复只读；
- `stage\` 文件可写/可删；恢复时只读校验；
- 所有文件 ACL 应继承自 protected 根，或显式设置同等/更窄权限；
- 启动门要验证每个子项的 Owner、DACL、重解析点、哈希。

### 4.4 `D:\iT` 根目录的窄修复选项

> 本阶段不执行；仅作为设计选项。若不做，`D:\iT` 可被 AU 改名/删除的残余风险保留。

当前 `D:\iT` 的问题：

- `AreAccessRulesProtected=False`；
- AU 继承 `Modify` 含 `Delete`；
- 只保护子目录不能防止整个 `D:\iT` 被移走。

#### 选项 A：不做，接受残余风险

- 启动门验证 `D:\iT` 存在、不是重解析点、路径正确；
- 如果 `D:\iT` 被改名/删除，启动门停止（拒绝服务，但不执行恶意路径）；
- 缺点：普通账户可造成 DSH 无法启动；不满足“防篡改”最高目标。

#### 选项 B：窄修复 `D:\iT` 目录对象

目标：AU 仍可在 `D:\iT` 内创建/改名子项（保持其他项目行为），但不能改名/删除 `D:\iT` 本身。

设计 DACL：

| 主体 | 权限 | 继承 | 说明 |
|---|---|---|---|
| `BA` | FullControl | 此目录 + 子项 | 管理员 |
| `SY` | FullControl | 此目录 + 子项 | 系统 |
| `BU` | ReadAndExecute | 此目录 + 子项 | 普通读 |
| `AU` | ReadAndExecute, Write, Synchronize | **此目录 only（无继承）** | 可在 D:\iT 内创建/改名子项；**不含 Delete，不能改名/删除 D:\iT 自身** |
| `AU` | Modify | **ContainerInherit, ObjectInherit, InheritOnly** | 子项仍保持原有 Modify 行为；不作用于 D:\iT 自身 |

效果：

- `D:\iT` 目录对象对 AU 没有 `DELETE`；
- `D:\iT` 的子项仍继承 `Modify`（其他项目行为基本不变）；
- 受保护的插件/settings/事务目录会阻断该继承；
- `D:\` 根不需要改；`D:\iT` 的父级 AU 没有 `FILE_DELETE_CHILD` 作用于 `D:\iT`（当前 `D:\` 的 AU 直接 ACE 是 `Inheritance=None`，继承型 ACE 是 `InheritOnly`）。

**风险：**

- 这会改变 `D:\iT` 的继承源；必须在隔离环境验证所有 `D:\iT` 子项目仍可写；
- 如果其他项目依赖 `CREATOR OWNER` 或未列出的主体，可能受影响；
- 需要备份当前 SDDL，并准备回滚；
- 本阶段不执行。

### 4.5 `D:\` 根目录

| 项目 | 结论 |
|---|---|
| 是否修改 | **不改** |
| 原因 | 影响整卷所有项目；超出 DSH 范围 |
| 残余风险 | AU 可在卷根创建顶层目录/文件；现有子项是否可删取决于子项 ACL |
| 补偿 | `D:\iT` 窄修复（若采用）+ 启动门路径/ACL 校验 + 监控 |
| 证据等级 | 当前事实；未做全卷影响分析 |

## 5. `saveSettings()` 兼容性专项

### 5.1 当前代码行为

| 项 | 值 |
|---|---|
| 生产文件 | `D:\iT\dsh-im-bridge\index.js` |
| 生产行号 | `2160-2174` |
| 固定候选行号 | `2162-2176` |
| 行为 | 写 `settings.json.tmp`，然后 `renameSync` 到 `settings.json` |
| 现有 ACL | AU Modify 继承；无 protected |
| 现有临时文件保护 | 无显式 ACL、无 fsync、无重解析点检查 |

### 5.2 设计必须保留的权限

| 动作 | 权限 | 授予对象 |
|---|---|---|
| 创建 `settings.json.tmp` | 父目录 `Write`（`FILE_ADD_FILE`） | `DSH` |
| 写 temp | temp 文件 `WriteData` | `DSH`（继承 `Modify`） |
| rename 覆盖 settings | 目标 `DELETE` 或父目录 `FILE_DELETE_CHILD` | `DSH`（settings `Modify` + 父目录 DC） |
| 读 settings | `ReadData` | `DSH` |
| 不改/删父目录自身 | 父目录无 `DELETE` | `DSH` 目录 ACE 不含 Delete |

### 5.3 设计检查清单

- [ ] 父目录 `im-bridge` 与 `settings.json` 的 `DSH` 权限等价；
- [ ] `settings.json.tmp` 继承后 Owner 是 `DSH` 或 `BA`，不是 `BU`/`AU`；
- [ ] temp 不是重解析点；
- [ ] 旧 temp 不存在，或已被安全清理；
- [ ] rename 后 `settings.json` Owner/DACL 仍符合设计；
- [ ] rename 失败时 `settings.json` 仍是旧内容或可识别状态；
- [ ] 普通用户不能读/写/删 settings；
- [ ] `saveSettings()` 在隔离环境回归通过；
- [ ] 未修改生产代码（本阶段）。

## 6. 三套 ACL 冲突矩阵

| 维度 | 插件目录 | settings 目录/文件 | 事务目录 | 是否冲突 |
|---|---|---|---|---|
| `AU` 写/删 | 移除 | 移除 | 移除 | 否；统一移除 |
| `BU` | 只读 | 无 | 无 | 否；最小权限 |
| `DSH` | 只读 | 读写 + temp/rename | 无 | 否；职责分离 |
| `DEPLOY` | 读写 + 替换 + ChangePermissions | 可选只读 | 读写 + 恢复 + ChangePermissions | 否；职责分离 |
| `BA`/`SY` | FullControl | FullControl | FullControl | 否；一致 |
| Deny ACE | 无 | 无 | 无 | 否；明确禁止 |
| protected DACL | 是 | 是 | 是 | 否；一致 |
| 目录自身 Delete | 不给 DEPLOY/DSH | 不给 DSH | 不给 DEPLOY | 否；容器保护 |
| 文件 Delete | DEPLOY 有 | DSH 有 | DEPLOY 有 | 否；按职责 |
| `saveSettings` temp/rename | 不涉及 | 保留 | 不涉及 | 否 |
| 启动门读取 | 需要读 | 需要读 settings 哈希 | 需要读 | 否；BA 有 FullControl |

**结论：设计层面三套 ACL 不冲突。冲突在“当前现状”：三处都继承 AU Modify，且事务目录不存在；这不是设计冲突，是未实施 + 未验证。**

## 7. 实施顺序（未来，不是本阶段）

1. 在隔离 VM / 隔离卷创建测试目录树，复制生产文件（不含 settings 正文）；
2. 创建普通测试账户、部署测试账户、DSH 测试账户；
3. 先设置最底层目录 ACL，再设置父目录，避免继承窗口；
4. 对每个目录/文件验证 Owner、DACL、`AreAccessRulesProtected`、无重解析点；
5. 用普通账户测试读/写/删/改名全部应失败；
6. 用 DSH 账户测试 `saveSettings()` temp + rename；
7. 用部署账户测试 `ReplaceFileW` 三文件替换 + 备份 + 恢复；
8. 用启动门测试 ACL/owner/hash/journal 异常全部 fail-closed；
9. 记录 before/after SDDL、icacls、测试结果；
10. 生产实施前再次审批；本阶段不执行。

## 8. 验证命令（只读/隔离环境使用）

以下命令仅用于设计验证，不要在未授权时对生产执行：

```powershell
# 只读查看
Get-Acl -LiteralPath $path | Format-List Owner,Group,AreAccessRulesProtected,AreAccessRulesCanonical,Sddl
(Get-Acl -LiteralPath $path).Access | Select-Object IdentityReference,FileSystemRights,AccessControlType,IsInherited,InheritanceFlags,PropagationFlags
icacls $path

# 重解析点
Get-Item -LiteralPath $path -Force | Select-Object FullName,Attributes,LinkType,Target
fsutil reparsepoint query $path
```

不要在本文档之外直接复制 `Set-Acl` / `icacls /grant` 命令到生产；必须先做隔离测试和审批。

## 9. 结论

| 项目 | 结论 |
|---|---|
| 是否使用 Deny 压制 AU | **NO** |
| 是否使用 protected DACL | **YES（设计）** |
| 是否移除 AU 的 Modify | **YES（设计）** |
| 是否保留管理员/SYSTEM FullControl | **YES** |
| 是否保留 `saveSettings()` temp + rename | **YES（设计）** |
| 三套 ACL 是否无逻辑冲突 | **YES（设计）** |
| 当前是否已实施 | **NO** |
| 当前现状是否 PASS | **NO（FAIL）** |
| 是否可进入生产部署 | **NO**；见 `DEPLOYMENT_BLOCKERS.md` |
