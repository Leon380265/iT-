# ACL_INHERITANCE_DEFECT_AUDIT（第十六阶段 ACL 继承缺陷审计）

生成时间：2026-12-04（Asia/Shanghai）
审计对象：第十五阶段 `ACL_DESIGN_REVISION.md` 的事务目录设计，以及当前 `D:\iT` 实际 ACL。
审计性质：只读静态审计 + 目标设计复核；没有创建 `D:\iT\dsh-deploy-state`，没有修改任何生产/候选/settings/ACL/launcher。

## 0. 结论先行

| 问题 | 结论 | 证据等级 |
|---|---|---|
| 第十五阶段 journal 权限是否存在继承累加缺陷 | **YES** | 源码/设计文本 + Windows ACL 语义 + 当前父目录实测 |
| 当前 journal 是否真正只能追加 | **NO**（按第十五阶段设计） | 设计推演；事务目录不存在，无法实测 |
| `txn.json` / baseline 是否真正能封存 | **NO（设计未闭环）** | 设计文本 + Owner 隐含权限的官方语义 |
| `D:\iT` 窄修复是否如原文所述可行 | **NO（按原文不可行）** | 当前 `D:\iT` ACL 实测：0 条显式 ACE，8 条继承 ACE |
| 当前生产插件/settings/launcher 是否可被普通已认证账户改 | **YES** | 当前 ACL 实测 |
| 是否允许据此直接改生产 ACL | **NO** | 本阶段只做设计 |

一句话：第十五阶段把“子目录给窄权限”当成了“减权限”，但 Windows 的 Allow ACE 是累加的；只要父目录的宽 ACE 还在继承，子目录再窄也盖不住。journal 的 append-only 在第十五阶段设计下没有成立。`txn.json`/baseline 的“完成后只读”也没有成立，因为 Owner 仍是 `DEPLOY` 时，Owner 自带改 DACL 的隐含权利。

## 1. 审计口径与事实来源

### 1.1 已验证事实

| 事实 | 证据 |
|---|---|
| 当前用户 `SK-20260803JBVI\Administrator`，高完整性，`BUILTIN\Administrators` Enabled | `evidence/LOCAL_IDENTITIES.txt`、`evidence/CHILD_TOKEN_PROBE.txt` |
| `D:\iT\dsh-deploy-state` 不存在 | `evidence/TRANSACTION_DIR_ABSENCE.txt` |
| `D:\iT` Owner=`BUILTIN\Administrators`，`Protected=False`，显式 ACE=0，继承 ACE=8 | `evidence/ACL_STAGE16_RAW.json`、`evidence/D_IT_ACL_SUMMARY.txt` |
| `D:\iT` 上 AU（Authenticated Users）有一条继承的 `Modify, Synchronize`，`InheritanceFlags=None`，即作用于 `D:\iT` 目录对象自身 | `evidence/D_IT_ACL_SUMMARY.txt` |
| `D:\iT\dsh-im-bridge`、`index.js`、`console.html`、`local-persona-state.js` 均 AU `Modify` 继承 | `evidence/ACL_STAGE16_ACES.csv`、`evidence/ACL_STAGE16_FILE_ACES.csv` |
| `D:\iT\dsh-home\im-bridge\settings.json` 为 AU `Modify` 继承 | `evidence/ACL_STAGE16_FILE_ACES.csv` |
| `D:\iT\launcher\launcher.ps1`、`启动iT.vbs`、`launcher.json` 均为 AU `Modify` 继承 | `evidence/ACL_STAGE16_FILE_ACES.csv`、`evidence/STARTUP_ENTRY.txt` |
| `D:\iT\dsh-home\profiles\desktop\node_modules` 为 AU `Modify` 继承；`dsh-im-bridge` 是 ReparsePoint 符号链接 | `evidence/ACL_STAGE16_RAW.json`、`evidence/ACL_STAGE16_ICACLS.txt` |
| 第十五阶段事务根设计给 `DEPLOY` `ReadAndExecute, Write, DeleteSubdirectoriesAndFiles, ChangePermissions`，并要求文件继承 `Modify, ChangePermissions` | `round15/ACL_DESIGN_REVISION.md:192,197` |
| 第十五阶段 journal 设计只写 `ReadAndExecute, Write`、不含 Delete，但没有声明独立 Protected DACL | `round15/ACL_DESIGN_REVISION.md:205-206,217` |
| 第十五阶段 `txn.json`/baseline 只写“完成后只读”，没有 Owner 转移 | `round15/ACL_DESIGN_REVISION.md:204,207-208` |
| 第十五阶段 `D:\iT` 窄修方案写“AU ReadAndExecute, Write, 此目录 only” + “AU Modify 子项继承” | `round15/ACL_DESIGN_REVISION.md:254-256,263` |

### 1.2 Windows ACL 语义（官方口径）

| 语义 | 官方说明 | 对本审计的意义 |
|---|---|---|
| 子对象继承父容器的可继承 ACE | “This feature automatically causes objects within a container to inherit all the inheritable permissions of that container.”（Microsoft Learn, Access control） | journal 目录/文件会拿到事务根的 DEPLOY 宽 ACE，除非使用 Protected DACL 切断 |
| Allow ACE 是累加的；窄 Allow 不会抵消宽 Allow | DACL 访问检查按顺序匹配 ACE；同一主体存在多条 Allow 时，允许位取并集；没有“减法”语义 | `journal: ReadAndExecute, Write` 不能减掉父级 `DeleteSubdirectoriesAndFiles` / `Modify` / `ChangePermissions` |
| `FILE_APPEND_DATA` 只有在不带 `FILE_WRITE_DATA` 时才不覆盖旧数据 | “For local files, write operations will not overwrite existing data if this flag is specified without FILE_WRITE_DATA.”（Microsoft Learn, File Access Rights Constants） | 只给 `Write` 不等于只给 append；`Write` 含 `FILE_WRITE_DATA` |
| `FILE_DELETE_CHILD` 允许删除目录内子项 | “For a directory, the right to delete a directory and all the files it contains, including read-only files.”（同上） | 父目录继承的 `DeleteSubdirectoriesAndFiles` 会让 DEPLOY 删除 journal 内的日志 |
| `WRITE_DAC` 是改 DACL 的权利 | “The right to modify the discretionary access control list (DACL).”（Microsoft Learn, Standard Access Rights） | 只要继承 ACE 里有 `ChangePermissions`，DEPLOY 就能改 journal 的 DACL |
| Owner 无论 DACL 怎么设，都能改权限 | “No matter what permissions are set on an object, the owner of the object can always change the permissions.”（Microsoft Learn, Access control） | `txn.json`/baseline 若 Owner 仍是 DEPLOY，事后“降为只读”不封存 |
| Owner 的隐含权利不能被撤回 | “The owner has an implied right to allow or deny other users permission to use the object, and this right cannot be withdrawn.”（Microsoft Learn, How Owners Are Assigned and Changed） | 必须转移 Owner 到 BA/SYSTEM，不能只改 DACL |
| `ReplaceFileW` 会尝试用 `DELETE` + `WRITE_DAC` 打开替换文件 | “attempts to open this file with SYNCHRONIZE, GENERIC_READ, GENERIC_WRITE, DELETE, and WRITE_DAC access rights... If this fails... SYNCHRONIZE, GENERIC_READ, DELETE, and WRITE_DAC.”（Microsoft Learn, ReplaceFileW） | 三文件替换需要保留目标文件的 DELETE/WRITE_DAC；但不能把这两个权限扩散到 journal/baseline |

> 说明：上述官方语义用于解释 ACL 行为，不代表本机已做过这些操作的实测；本机只做了 ACL 读取和静态推演。

## 2. 第十五阶段设计逐项拆解

### 2.1 事务根（`D:\iT\dsh-deploy-state`）

第十五阶段原文（`ACL_DESIGN_REVISION.md:192`）：

```text
DEPLOY | ReadAndExecute, Write, DeleteSubdirectoriesAndFiles, ChangePermissions, Synchronize | 此目录 + 子目录
```

第 197 行进一步要求：

```text
根目录需要两条 DEPLOY ACE：一条目录继承（CI）负责创建/删除子目录，一条文件继承（OI）给文件 Modify, ChangePermissions
```

这两条意味着：

1. `DEPLOY` 在事务根上有 `FILE_DELETE_CHILD`（`DeleteSubdirectoriesAndFiles`），并通过 `CI` 继承到 `journal\`、`baseline\`、`stage\`、`anchors\` 等所有子目录。
2. `DEPLOY` 在事务根上有 `WRITE_DAC`（`ChangePermissions`），并通过 `CI`/`OI` 继承到子目录和文件。
3. `DEPLOY` 的文件继承 ACE 是 `Modify, ChangePermissions`；`Modify` 含 `FILE_WRITE_DATA`（覆盖写）和 `DELETE`，不是 append-only。

因此，事务根本身就已经把“删除子项、覆盖文件、改 DACL”的能力向下扩散了。后面再给 journal 一个更窄的 ACE，不会删除这些已继承的位。

### 2.2 journal 目录（`journal\`）

第十五阶段原文（`:205-206`）：

```text
journal\        DEPLOY: ReadAndExecute, Write（无 Delete、无 DeleteSubdirectoriesAndFiles）
journal.jsonl   DEPLOY: ReadAndExecute, Write（无 Delete）
```

第 217 行的推理是：

```text
把 journal 放 journal\，并对 journal\ 不给 DEPLOY 的 DeleteSubdirectoriesAndFiles，
DEPLOY 只能写/追加，不能删 journal 文件/目录
```

这个推理在 Windows ACL 下不成立，原因有四层：

1. **父级继承**：事务根的 `DEPLOY: DeleteSubdirectoriesAndFiles` 带 `ContainerInherit`，会作为一条 Allow ACE 出现在 `journal\` 上。它授予 journal 目录 `FILE_DELETE_CHILD`，即删除 journal 目录内子项（包括 `journal.jsonl`）。`journal\` 上“没有显式给 DeleteSubdirectoriesAndFiles”不等于“没有这个权限”；继承来的 Allow 仍然在。
2. **文件继承**：事务根的文件继承 ACE `DEPLOY: Modify, ChangePermissions` 带 `ObjectInherit`，会出现在 `journal.jsonl` 上。它包含 `FILE_WRITE_DATA`、`DELETE`、`WRITE_DAC`。即使 `journal.jsonl` 上显式写 `ReadAndExecute, Write`，继承的 `Modify, ChangePermissions` 仍在，有效权限取并集。
3. **`Write` 不是 append-only**：`Write` 含 `FILE_WRITE_DATA`（覆盖/随机写），也含 `FILE_APPEND_DATA`。第 206 行“追加写”描述的是意图，不是 ACL 实际位。要只允许 append，必须显式只给 `FILE_APPEND_DATA`，并且不给 `FILE_WRITE_DATA`。
4. **没有 Protected DACL**：第十五阶段没有写 `journal\` / `journal.jsonl` 的 `AreAccessRulesProtected=true`，也没有写 `SetAccessRuleProtection` 或等价操作。只要 `Protected=False`，父级继承 ACE 就继续存在；显式窄 ACE 不能把它们“覆盖掉”。

结论：按第十五阶段设计，`journal\` 有效权限至少包含 `FILE_DELETE_CHILD`、`WriteData`、`DELETE`、`WRITE_DAC`；`journal.jsonl` 至少包含 `WriteData`、`DELETE`、`WRITE_DAC`。因此 **B=NO**。

### 2.3 `txn.json`

第十五阶段原文（`:204`）：

```text
txn.json  DEPLOY: 创建阶段 Modify, ChangePermissions；完成后 ReadAndExecute
```

问题不在“完成后 ReadAndExecute”，而在“Owner 是谁”：

- 如果 `txn.json` 由 `DEPLOY` 创建，默认 Owner 是 `DEPLOY`（或 `DEPLOY` 的默认 Owner SID）。
- Owner 对对象有隐含的改 DACL 权利，且该权利不能被 DACL 撤回（官方语义见 1.2）。
- 所以“完成后把 DACL 降为 ReadAndExecute”只能阻止普通写，不能阻止 Owner `DEPLOY` 重新给自己 `WRITE_DAC`/`FILE_WRITE_DATA`，也不能阻止 Owner 改 Owner。
- 第十五阶段没有写“Owner 转移给 BA/SYSTEM”，也没有写“由 BA/SYSTEM 创建并封存”。

结论：`txn.json` 的“封存”没有闭环；**C=NO（设计未闭环）**。

### 2.4 baseline

第十五阶段原文（`:207-208`）：

```text
baseline\        DEPLOY: ReadAndExecute, Write, DeleteSubdirectoriesAndFiles
baseline\*.js    DEPLOY: ReadAndExecute（完成后）
```

同样的问题：

- 如果 baseline 文件由 `DEPLOY` 创建，Owner 是 `DEPLOY`；事后只读 DACL 不能阻止 Owner 改 DACL/覆盖/删除。
- `baseline\` 还给了 `DeleteSubdirectoriesAndFiles`，`DEPLOY` 可以删除 baseline 子项；这与“封存备份”目标冲突。
- 没有 Protected DACL，事务根的 `ChangePermissions` 还会继续继承；即使把 baseline 文件改成只读，`DEPLOY` 仍可通过继承的 `WRITE_DAC` 改 ACL。

结论：baseline 的“写完后只读”不能防 `DEPLOY`；**C=NO**。

### 2.5 anchors

第十五阶段原文（`:211`）：

```text
anchors\  DEPLOY: ReadAndExecute（只读）
```

`anchors` 用来存 `txn.json`/备份清单的 SHA256 锚点。只要它仍继承事务根的 `ChangePermissions`，`DEPLOY` 就可以改 `anchors` 的 DACL，进而改锚点内容。第十五阶段没有给 `anchors` 独立 Protected DACL，也没有写 Owner 转移。因此锚点不能作为可信封存点。

### 2.6 stage

第十五阶段原文（`:209-210`）：

```text
stage\   DEPLOY: ReadAndExecute, Write, DeleteSubdirectoriesAndFiles
stage\*  DEPLOY: ReadAndExecute, Write
```

stage 是候选暂存区，允许 `DEPLOY` 写/删是合理的；但它不能作为“可信证据”。第十五阶段第 224 行也说“stage 文件可写/可删；恢复时只读校验”。本阶段同意这一点，但补一条：启动门必须把 stage 当作**不可信输入**，只按固定候选哈希/清单校验，不能把 stage 的 ACL 或文件存在性当作证据。

### 2.7 `D:\iT` 窄修复

第十五阶段原文（`:254-256`）设计：

```text
BU  ReadAndExecute | 此目录 + 子项
AU  ReadAndExecute, Write, Synchronize | 此目录 only（无继承）
AU  Modify | ContainerInherit, ObjectInherit, InheritOnly
```

第 263 行还写：

```text
D:\iT 的父级 AU 没有 FILE_DELETE_CHILD 作用于 D:\iT
```

本机实测与这段推理不一致：

- `D:\iT` 当前 **显式 ACE=0、继承 ACE=8**；所有 ACE 都来自 `D:\`。
- `D:\iT` 上有一条继承的 `AU: Modify, Synchronize`，`InheritanceFlags=None`。`None` 表示这条 ACE 作用于 `D:\iT` 目录对象自身，不是只给子项；`Modify` 含 `DELETE`。
- 因此 `D:\iT` 目录对象自身当前对 AU 有 `DELETE`，普通已认证账户可以删除/改名 `D:\iT`。
- 如果保持 `D:\iT` `Protected=False`，只额外加一条更窄的 `AU: ReadAndExecute, Write` 显式 Allow，**不能**移除继承来的 `AU: Modify`；有效权限仍是并集，`DELETE` 仍在。
- 如果要让 `D:\iT` 自身没有 `DELETE`，只有两条路：
  1. 把 `D:\iT` 设为 Protected DACL，移除继承 ACE，再显式重建 BA/SY/BU/AU 的 ACE；这会改变 `D:\iT` 下所有未被保护子项的继承源。
  2. 加一条针对 AU 的 Deny `DELETE`/`FILE_DELETE_CHILD`；这是广泛 Deny，会误伤管理员（AU 包含 BA），本阶段明确不使用。

所以第十五阶段“窄修复”原文的前提（父级 AU 没有作用于 `D:\iT` 的删除位）**不成立**；按原文实施不能达到“`D:\iT` 自身不可删”。这不代表不能修，而是说明它不是“只加一条 ACE”的窄修复：要么 Protected + 显式重建（影响面大），要么 Deny（不可接受）。本阶段只做影响分析，不实施。

### 2.8 生产插件 / settings / launcher 的现状（不在第十五阶段事务设计内，但同样致命）

| 路径 | 当前 Owner | Protected | AU 有效 | 后果 |
|---|---|---|---|---|
| `D:\iT\dsh-im-bridge` | BA | False | Modify 继承 | 任意已认证账户可改生产 `index.js`/`console.html`/`local-persona-state.js` |
| `D:\iT\dsh-im-bridge\index.js` | BA | False | Modify 继承 | 同上 |
| `D:\iT\dsh-home\im-bridge\settings.json` | BA | False | Modify 继承 | 任意已认证账户可改 settings（本阶段未读正文） |
| `D:\iT\launcher\launcher.ps1` | BA | False | Modify 继承 | 任意已认证账户可改启动脚本；脚本会 `RunAs` 自提权，构成管理员代码执行面 |
| `D:\iT\launcher\启动iT.vbs` | BA | False | Modify 继承 | 同上（备用入口） |
| `D:\iT\dsh-home\profiles\desktop\node_modules` | BA | False | Modify 继承 | 任意已认证账户可在插件目录创建/替换文件；`dsh-im-bridge` 符号链接目标正确，但父目录可写 |
| `D:\iT\dsh-home\profiles\desktop\node_modules\dsh-im-bridge` | BA（Get-Acl 跟随目标） | 未验证 | 未验证 | 链接对象自身 DACL 未验证；`Get-Acl` 可能读的是目标，不是链接 |

`launcher.ps1` 的 `AU Modify` 是比事务目录更严重的提权面：标准用户可以先改 `launcher.ps1`，等用户双击“一键启动iT”时，脚本以管理员 `RunAs` 运行被改过的代码。这个风险不是第十六阶段引入的，但第十六阶段必须把它列为阻塞项；只做事务 ACL 不能解决。

## 3. 第十五阶段设计 vs 第十六阶段修订（有效权限对比）

> 下表是“设计推演”，不是当前实测；当前事务目录不存在。

| 对象 | 第十五阶段设计：DEPLOY 有效 | 第十五阶段设计：DSH（若管理员） | 第十六阶段修订：DEPLOY 有效 | 第十六阶段修订：DSH（正确受限令牌） |
|---|---|---|---|---|
| 事务根 | ReadAndExecute, Write, DeleteSubdirectoriesAndFiles, ChangePermissions | BA FullControl（若 DSH 有 BA） | ReadAndExecute（无创建/删除/改 DACL） | 无 |
| `txn-<id>\` | 继承根：Write/DeleteChild/ChangePermissions | BA FullControl | ReadAndExecute | 无 |
| `txn.json` | 创建时 Modify/ChangePermissions；完成后 ReadAndExecute（Owner 仍是 DEPLOY） | BA FullControl | ReadAndExecute；Owner BA；BA 唯一写者 | 无 |
| `journal\` | ReadAndExecute, Write + 继承 DeleteChild/ChangePermissions | BA FullControl | ReadAndExecute；无 FILE_ADD_FILE/FILE_DELETE_CHILD/DELETE | 无 |
| `journal.jsonl` | ReadAndExecute, Write + 继承 WriteData/Delete/WriteDAC | BA FullControl | Read + FILE_APPEND_DATA only；无 WriteData/Delete/WriteDAC | 无 |
| baseline | ReadAndExecute, Write, DeleteChild + Owner DEPLOY | BA FullControl | ReadAndExecute；Owner BA；BA 创建/封存 | 无 |
| stage | ReadAndExecute, Write, DeleteChild | BA FullControl | Read + Write + FILE_DELETE_CHILD（stage 不可信） | 无 |
| anchors | ReadAndExecute + 继承 ChangePermissions | BA FullControl | ReadAndExecute；Owner BA；BA 写 | 无 |

“DSH（若管理员）”这一列就是 E 的核心：如果 DSH 进程令牌里 `BUILTIN\Administrators` 是 Enabled，那么 BA 的 FullControl ACE 会直接适用；给 DSH 单独加一条 ReadAndExecute 不会抵消 BA 的 Allow。当前 ACL 设计无法把 DSH 与 DEPLOY 隔离。

## 4. 根因归纳

1. **把“没有显式给”当成“没有权限”**：Windows ACL 里，继承来的 Allow 仍然有效；不写某条 ACE 不等于拒绝。
2. **把“子项 ACE 更窄”当成“覆盖父项”**：Allow 是并集；要收窄必须切断继承（Protected DACL）或显式 Deny；本阶段拒绝广泛 Deny。
3. **把“DACL 降为只读”当成“封存”**：Owner 仍有隐含改 DACL 权利；必须转移 Owner 到 BA/SYSTEM，且封存后不再由 DEPLOY 写。
4. **把“Write”当成“Append”**：`Write` 含 `FILE_WRITE_DATA`；append-only 只能给 `FILE_APPEND_DATA`，并确保应用用对应 access mask 打开。
5. **忽略父目录 `D:\iT` 的继承源**：`D:\iT` 自身 0 显式/8 继承，AU `Modify` 直接作用于目录对象；窄修原文不成立。

## 5. 结论

| 项 | 结论 |
|---|---|
| A. 第十五阶段 journal 权限是否存在继承累加缺陷 | **YES**；根 `DeleteSubdirectoriesAndFiles`、文件 `Modify/ChangePermissions` 会继承到 journal；窄 Allow 不能抵消 |
| B. 当前 journal 是否真正只能追加 | **NO**；按第十五阶段设计，DEPLOY 仍可有 `WriteData`、`DELETE`、`WRITE_DAC`、`FILE_DELETE_CHILD` |
| C. txn.json / baseline 是否真正能封存 | **NO（设计未闭环）**；必须 Owner 转 BA/SYSTEM + Protected DACL + 封存后 BA 唯一写 |
| 是否可用“广泛 Deny”补救 | **NO**；会误伤管理员/AU 内的 BA，且不符合最小权限 |
| 是否已实施修订 | **NO**；本阶段只设计 |
