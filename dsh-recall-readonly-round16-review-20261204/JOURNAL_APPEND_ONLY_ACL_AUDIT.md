# JOURNAL_APPEND_ONLY_ACL_AUDIT（journal 只追加 ACL 审计）

生成时间：2026-12-04（Asia/Shanghai）
审计对象：第十五阶段 `journal\` / `journal.jsonl` ACL 设计，以及第十六阶段修订设计。
性质：只读设计审计；事务目录不存在，未创建、未改 ACL。

## 0. 结论先行

| 问题 | 结论 | 证据等级 |
|---|---|---|
| 第十五阶段 journal 是否 append-only | **NO** | 设计文本 + ACL 语义推演 |
| 原因 | 父级 `DeleteSubdirectoriesAndFiles` / 文件 `Modify, ChangePermissions` 继承；`Write` 含 `WriteData`；无 Protected DACL | 静态 |
| 第十六阶段修订能否做到 ACL 层 append-only | **YES（设计条件）** | 设计；未实施、未测试 |
| ACL 层 append-only 是否等于“日志不可伪造” | **NO** | ACL 只防覆盖/删除/改 DACL；不防追加伪造记录 |
| 是否需要额外锚点/哈希链 | **YES** | 设计 |
| 当前是否有真实 journal 可实测 | **NO**；事务目录不存在 | 实测 |

一句话：第十五阶段的 journal 不是“只能追加”，而是“能追加、能覆盖、能删、能改 DACL”。第十六阶段的修订版可以做到“只能追加”，但还要靠 BA/SYSTEM 锚点和应用层校验，才能发现“追加了假记录”。

## 1. “append-only”要分三层

| 层 | 目标 | 不是同一件事 |
|---|---|---|
| ACL 层 | `DEPLOY` 只能对已有日志文件追加字节；不能覆盖旧字节、截断、删除、改名、替换、改 DACL | 不能防“追加一条伪造记录” |
| 文件格式层 | 每条记录带序号、前一条哈希、时间、事务 ID；启动门校验链 | 不能防 DEPLOY 用合法格式追加伪造内容 |
| 信任层 | BA/SYSTEM 在 `anchors` 记录 journal 头哈希；每次提交后封存 | 没有锚点时，DEPLOY 追加后无人发现 |

所以本审计的“append-only”指 ACL 层；不要把 ACL 层结论夸大为“日志可信”。

## 2. 第十五阶段设计的有效权限

第十五阶段 `ACL_DESIGN_REVISION.md:192,197,205-206,217` 的设计组合：

| 来源 | 给 DEPLOY 的位 | 继承到 journal 后 |
|---|---|---|
| 事务根 `DEPLOY: ReadAndExecute, Write, DeleteSubdirectoriesAndFiles, ChangePermissions` | `FILE_DELETE_CHILD`、`Write`（含 `FILE_WRITE_DATA`/`FILE_APPEND_DATA`）、`WRITE_DAC` | `journal\` 拿到 `FILE_DELETE_CHILD`、`WriteData`、`WRITE_DAC` |
| 事务根文件继承 `DEPLOY: Modify, ChangePermissions` | `Modify`（含 `FILE_WRITE_DATA`、`DELETE`）+ `WRITE_DAC` | `journal.jsonl` 拿到 `WriteData`、`DELETE`、`WRITE_DAC` |
| `journal\` 显式 `DEPLOY: ReadAndExecute, Write` | 不含 `DELETE`、不含 `DeleteSubdirectoriesAndFiles` | 但父级继承的 `FILE_DELETE_CHILD` 仍在；有效权限是并集 |
| `journal.jsonl` 显式 `DEPLOY: ReadAndExecute, Write` | 不含 `DELETE` | 但父级继承的 `DELETE`/`WRITE_DAC` 仍在；有效权限是并集 |

### 2.1 有效权限表（第十五阶段设计）

| 访问操作 | 需要的位 | 第十五阶段 DEPLOY 是否可做 | 说明 |
|---|---|---|---|
| 追加一条记录 | `FILE_APPEND_DATA` | **YES** | `Write` 含 append |
| 覆盖旧字节/随机写 | `FILE_WRITE_DATA` | **YES** | `Write` 含 `FILE_WRITE_DATA`；`Modify` 也含 |
| 截断文件 | `FILE_WRITE_DATA`（`SetEndOfFile`） | **YES** | 同上 |
| 删除 `journal.jsonl` | `DELETE`（文件）或父目录 `FILE_DELETE_CHILD` | **YES** | 两者都有继承来源 |
| 删除 `journal\` 目录 | `DELETE`（目录）或父目录 `FILE_DELETE_CHILD` | **YES** | 父级 `DeleteSubdirectoriesAndFiles`；根 `Write` 也可能给目录 DELETE |
| 删除/替换 journal 内其他文件 | 父目录 `FILE_DELETE_CHILD` | **YES** | 继承 |
| 在 journal 内新建文件/子目录 | `FILE_ADD_FILE`/`FILE_ADD_SUBDIRECTORY` | **YES（按根 `Write` 继承）** | 根 `Write` 是 `CI`，会给 journal 目录 `Write`，其中目录写包含 add file/add subdir |
| 改名/移动 journal 文件 | `DELETE` + 目标目录 `FILE_ADD_FILE` | **YES** | 两者都有 |
| 用 `ReplaceFileW` 替换 journal | `DELETE` + `WRITE_DAC`（替换文件） | **YES** | 继承链提供 |
| 改 journal 的 DACL | `WRITE_DAC` | **YES** | 根 `ChangePermissions` 继承 |
| 改 journal 的 Owner | `WRITE_OWNER` | **NO（未给）** | 但 Owner 仍是创建者时可用隐含权利；见 C |
| 读取日志 | `FILE_READ_DATA`/`READ_CONTROL` | **YES** | `ReadAndExecute` |

结论：第十五阶段设计下，journal 的“无 Delete”只存在于显式 ACE 文本里；有效权限不是这样。B=NO 是确定的。

## 3. 第十六阶段修订设计

### 3.1 目录 ACE

`journal\`：

| 主体 | 权限 | 继承 | 说明 |
|---|---|---|---|
| `BA` | FullControl | CI, OI | 管理员/启动门 |
| `SYSTEM` | FullControl | CI, OI | 系统 |
| `DEPLOY` | ReadAndExecute | **This folder only** | 只读/遍历；不能建文件、不能删子项、不能改 DACL |
| `BU` | 无 ACE | — | 普通用户无访问 |
| `AU` | 无 ACE | — | 不继承 |

`Protected DACL=True`。这样父级事务根的 DEPLOY 宽 ACE 被切断，不会出现在 journal 上。

### 3.2 文件 ACE

`journal\journal.jsonl`：

| 主体 | 权限 | 说明 |
|---|---|---|
| `BA` | FullControl | 管理员/启动门；封存/清理 |
| `SYSTEM` | FullControl | 系统 |
| `DEPLOY` | `FILE_READ_DATA`, `FILE_READ_ATTRIBUTES`, `READ_CONTROL`, `SYNCHRONIZE`, `FILE_APPEND_DATA` | 只读 + 只追加 |
| 不含 | `FILE_WRITE_DATA`, `FILE_WRITE_EA`, `FILE_WRITE_ATTRIBUTES`, `DELETE`, `WRITE_DAC`, `WRITE_OWNER` | 关键否定项 |
| `BU`/`AU` | 无 ACE | 无访问 |

`Protected DACL=True`；Owner=`BA`。

### 3.3 有效权限表（修订设计）

| 访问操作 | 修订设计 DEPLOY | 说明 |
|---|---|---|
| 追加 | **YES** | 只给 `FILE_APPEND_DATA`；应用必须用 `FILE_APPEND_DATA` 打开 |
| 覆盖旧字节/随机写 | **NO** | 无 `FILE_WRITE_DATA` |
| 截断 | **NO** | `SetEndOfFile` 需要 `FILE_WRITE_DATA`；未给 |
| 删除文件 | **NO** | 无 `DELETE`；父目录无 `FILE_DELETE_CHILD` |
| 删除目录 | **NO** | 目录无 `DELETE`；父目录无 `FILE_DELETE_CHILD` |
| 新建文件/子目录 | **NO** | 目录无 `FILE_ADD_FILE`/`FILE_ADD_SUBDIRECTORY` |
| 改名/移动 | **NO** | 无 `DELETE`；目录无 `FILE_ADD_FILE` |
| `ReplaceFileW` | **NO** | 需要 `DELETE`+`WRITE_DAC`；未给 |
| 改 DACL | **NO** | 无 `WRITE_DAC`；Owner=BA |
| 改 Owner | **NO** | 无 `WRITE_OWNER`；无 `SeTakeOwnershipPrivilege` |
| 读取 | **YES** | 读数据/属性/安全描述符 |
| 用 `GENERIC_WRITE` 打开 | **NO** | `GENERIC_WRITE` 映射到 `FILE_WRITE_DATA` + `FILE_APPEND_DATA` 等；`FILE_WRITE_DATA` 缺失，打开会失败 |

> 关键陷阱：如果应用用 `GENERIC_WRITE` 或 `FILE_WRITE_DATA` 打开 journal，即使 ACL 只给 `FILE_APPEND_DATA`，`CreateFile` 的访问检查也会失败。必须把写入 API 改为显式 `FILE_APPEND_DATA`（例如 `CreateFileW` 的 `dwDesiredAccess` 只带 `FILE_APPEND_DATA`，或 `.NET FileStream` 以 `FileMode.Append` 打开，但仍要验证底层 access mask）。本阶段不写生产代码。

### 3.4 需要预创建

| 对象 | 谁创建 | 谁写 | 谁封存 |
|---|---|---|---|
| `journal\` | BA/启动门 | 无（目录不写） | BA 设 Protected DACL + Owner |
| `journal.jsonl` | BA/启动门（空文件/头部） | DEPLOY 只 append | BA 在事务结束时写 `anchors` 头哈希 |
| `anchors\` | BA/启动门 | BA | BA 设 Protected DACL + Owner |
| `anchors\<txn>.json` | BA | BA | BA 写 head/baseline hash |

`DEPLOY` 不能创建 journal 文件；否则“只追加”就没有意义（它可以先创建一个自己的文件，再把旧文件替换掉）。所以必须由 BA/启动门预创建，DEPLOY 只打开已有文件。

## 4. 攻击矩阵（修订设计）

| 攻击 | 需要的权限/API | 修订设计结果 | 检测点 |
|---|---|---|---|
| 覆盖旧记录 | `FILE_WRITE_DATA` + `WriteFile` | 拒绝（打开失败） | 应用日志/门禁 |
| `SetEndOfFile` 截断 | `FILE_WRITE_DATA` | 拒绝 | 打开失败 |
| 删除日志文件 | `DELETE` 或父 `FILE_DELETE_CHILD` | 拒绝 | 门禁日志缺失/哈希 |
| 删除 journal 目录 | `DELETE` 或父 `FILE_DELETE_CHILD` | 拒绝 | 门禁路径 |
| 在 journal 内新建文件 | `FILE_ADD_FILE` | 拒绝 | 门禁未知文件 |
| 改名/移动日志 | `DELETE` + `FILE_ADD_FILE` | 拒绝 | 门禁路径/哈希 |
| `ReplaceFileW` 替换 | `DELETE` + `WRITE_DAC` | 拒绝 | 门禁 ACL/哈希 |
| 改 DACL 给自己写 | `WRITE_DAC` | 拒绝（无位；Owner=BA） | 门禁 ACL 比对 |
| 改 Owner | `WRITE_OWNER`/`SeTakeOwnership` | 拒绝（未给；标准账户无特权） | 门禁 Owner |
| 硬链接日志到可写目录 | `FILE_ADD_FILE`（目标目录）+ 可能 `FILE_WRITE_ATTRIBUTES` | 拒绝（journal 目录无 add file；目标目录不应可写） | 门禁重解析/链接/哈希 |
| 追加伪造记录 | `FILE_APPEND_DATA` | **允许追加**；ACL 不防伪造 | BA anchor + 记录哈希链 + 语义校验 |
| 日志洪泛 | `FILE_APPEND_DATA` | **允许**；需应用层限额 | 大小上限/速率/磁盘配额 |
| 用备份语义绕过 | `SeBackupPrivilege`/`SeRestorePrivilege` | 标准 DEPLOY 不应有；门禁检查特权 | 令牌特权审计 |

## 5. 为什么“Owner=BA”是必要条件

即使 ACL 只给 `FILE_APPEND_DATA`，如果 `journal.jsonl` 的 Owner 是 `DEPLOY`，DEPLOY 仍可以：

- 用 Owner 隐含权利改 DACL，给自己 `FILE_WRITE_DATA`/`DELETE`；
- 改 Owner（如果也有 `WRITE_OWNER` 或 Owner 权利）；
- 通过 `ReplaceFileW`/改名绕过 append-only。

因此修订设计必须：

1. `journal.jsonl` 由 BA 创建，Owner=BA；
2. `journal\` 由 BA 创建，Owner=BA；
3. `anchors` 由 BA 创建，Owner=BA；
4. 封存后不再由 DEPLOY 写 Owner/DACL；
5. 启动门逐项验证 Owner/Protected/ACE。

## 6. 残余风险

| 风险 | 是否存在 | 说明 |
|---|---|---|
| DEPLOY 追加伪造记录 | **YES** | ACL 只保证“只追加”，不保证“内容真实”；需 BA 锚点/哈希链/语义校验 |
| 日志洪泛/磁盘满 | **YES** | 需应用层大小上限、速率限制、磁盘配额 |
| 管理员/BA 改日志 | **YES** | BA 是信任主体；本设计防普通账户/DEPLOY，不防管理员 |
| SYSTEM 改日志 | **YES** | SYSTEM 是信任主体 |
| 备份/还原特权绕过 | **条件性** | 标准 DEPLOY 不应有 `SeBackupPrivilege`/`SeRestorePrivilege`；需令牌审计 |
| 应用用错 access mask | **YES** | 必须用 `FILE_APPEND_DATA`，不能用 `GENERIC_WRITE`；需测试 |
| 文件系统/过滤驱动绕过 | **NOT VERIFIED** | 不在本阶段范围 |

## 7. 结论

| 项 | 结论 |
|---|---|
| 第十五阶段 journal 是否 append-only | **NO** |
| 修订设计是否能做到 ACL 层 append-only | **YES（设计条件；未实施）** |
| 是否只靠 ACL 就够 | **NO**；还要 BA anchor + 哈希链 + 语义校验 |
| 是否可以给 DEPLOY `Write` 代替 `FILE_APPEND_DATA` | **NO**；`Write` 含 `FILE_WRITE_DATA` |
| 是否可以用广泛 Deny 补救 | **NO**；会误伤管理员，且不是最小权限 |
