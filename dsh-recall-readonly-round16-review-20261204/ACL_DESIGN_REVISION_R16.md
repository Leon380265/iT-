# ACL_DESIGN_REVISION_R16（第十六阶段三套 ACL 修订设计）

生成时间：2026-12-04（Asia/Shanghai）
性质：设计草案；没有创建事务目录、没有改任何生产/候选/settings/ACL。
范围：三套 ACL + launcher 完整性 + `D:\iT` 影响分析。
原则：Protected DACL、显式最小 Allow、Owner 封存、目录自身 DELETE 与子项 DELETE 分开、不使用广泛 Deny。

## 0. 结论先行

| 问题 | 结论 |
|---|---|
| 第十五阶段事务 ACL 是否有继承缺陷 | **YES**；见 `ACL_INHERITANCE_DEFECT_AUDIT.md` |
| 第十六阶段是否已形成“可实施最终设计” | **尚未**；本文件是修订草案，需龙娘审查/隔离测试 |
| 是否已实施 | **NO** |
| 是否使用广泛 Deny | **NO**；改用 Protected DACL 切断继承 |
| 是否给 DSH 单独 ReadAndExecute 但保留 BA FullControl | **NO**；BA Allow 会叠加，必须先解决 DSH 令牌 |
| 是否保留 `settings.json.tmp + rename` | **YES**；改为受控目录 + Owner BA |
| 是否保留 ReplaceFileW 所需 DELETE/WRITE_DAC | **YES**；只给三份生产目标文件，不给 journal/baseline |
| 是否改 `D:\iT`/`D:\` | **NO**；只做影响分析，不实施 |

## 1. 身份与前提

| 代号 | 真实身份（设计） | 关键约束 |
|---|---|---|
| `BA` | `BUILTIN\Administrators` | 只用于管理员/恢复门；不作为 DSH 日常身份 |
| `SYSTEM` | `NT AUTHORITY\SYSTEM` | 服务/恢复 |
| `DEPLOY` | 独立标准本地账户（建议 `SK-20260803JBVI\iT-Deploy`） | 只在 `BUILTIN\Users`；不在 Administrators；无调试/备份/还原/取得所有权 |
| `DSH` | 方案 A 受限令牌 / 方案 B 独立标准账户 `iT-DSH` | 不能有 Enabled 的 BA；中完整性；无危险特权 |
| `BU` | `BUILTIN\Users` | 普通用户；敏感目录只读或无 |
| `AU` | `NT AUTHORITY\Authenticated Users` | 不再作为任何敏感目录的写来源 |

> 如果 `DEPLOY` 实际是 Administrator/BA，则 DEPLOY 与 DSH 的隔离不成立；必须先建独立标准账户，或明确接受“无隔离”。

## 2. 三套 ACL 总览

| 套 | 覆盖路径 | 目标 |
|---|---|---|
| A. 生产代码 + 启动器 + 插件 | `D:\iT\dsh-im-bridge`、`D:\iT\launcher`、`D:\iT\dsh-home\profiles\desktop\node_modules`（含符号链接） | 普通用户/DSH/DEPLOY 不能改代码/启动器/插件；DEPLOY 只能改三份目标文件；BU/DSH 只读 |
| B. DSH 数据 + settings | `D:\iT\dsh-home` 数据子目录、`D:\iT\dsh-home\im-bridge`、`settings.json`、`D:\iT\digital-life-state` 等 | DSH 可读写自己的数据/settings；DEPLOY/BU/AU 不能改；插件子目录保持只读 |
| C. 部署事务 | `D:\iT\dsh-deploy-state` 及 `txn-`、`txn.json`、`journal`、`baseline`、`stage`、`anchors`、`ACTIVE.json` | BA/SYSTEM 管理/恢复；DEPLOY 受限；DSH/BU/AU 无访问；journal 只追加；txn/baseline 封存 |

## 3. 套 A：生产代码 + 启动器 + 插件

### 3.1 `D:\iT\dsh-im-bridge`（生产代码目录）

| 主体 | 权限 | 继承 | 说明 |
|---|---|---|---|
| `BA` | FullControl | CI, OI | 管理员/恢复 |
| `SYSTEM` | FullControl | CI, OI | 系统 |
| `DEPLOY` | `ReadAndExecute`, `FILE_ADD_FILE` | **This folder only** | 允许在目录内创建替换临时文件；不允许删子项/改 DACL |
| `DSH` / `BU` | `ReadAndExecute` | This folder only/CI? | 读/执行；DSH 通过 BU 或专用 ACE 读 |
| `AU` | 无 ACE | — | 不继承 |
| `Administrator` 用户 ACE | **无** | — | 避免方案 A 的 DSH 命中用户 SID |

`Protected DACL=True`，Owner=`BA`。

### 3.2 三份生产目标文件

`index.js`、`console.html`、`local-persona-state.js`：

| 主体 | 权限 | 说明 |
|---|---|---|
| `BA` | FullControl | 管理员/恢复 |
| `SYSTEM` | FullControl | 系统 |
| `DEPLOY` | `Modify`, `ChangePermissions` | `ReplaceFileW` 需要目标文件 `DELETE` + `WRITE_DAC`；只给这三份，不给目录其他文件 |
| `DSH` / `BU` | `ReadAndExecute` | DSH 只读 |
| `AU` | 无 ACE | 不继承 |
| `Administrator` 用户 ACE | **无** | 防方案 A 的 DSH 用用户 SID 取得写 |

> 说明：`DEPLOY` 对目标文件的 `ChangePermissions` 只允许改这三份文件的 DACL；不给 `WRITE_OWNER`，不能改 Owner。启动门仍要校验目标文件 Owner/ACL/哈希。

### 3.3 `D:\iT\launcher`（启动器目录/文件）

| 主体 | 权限 | 说明 |
|---|---|---|
| `BA` | FullControl | 管理员 |
| `SYSTEM` | FullControl | 系统 |
| `DEPLOY` | `ReadAndExecute` | 只读，不能改启动器 |
| `BU` / `DSH` | `ReadAndExecute` | 用户需要读/执行 launcher.ps1；DSH 不需要写 |
| `AU` | 无 ACE | 不继承 |
| `Administrator` 用户 ACE | **无** | 防方案 A 的 DSH 命中 |

`launcher.ps1`、`launcher.json`、`启动iT.vbs`、`生成一键启动快捷方式.ps1` 全部按文件级同样处理；目录 `Protected DACL=True`，Owner=`BA`。

> 这是最高优先级修复：当前 launcher 是 AU Modify，标准用户可改脚本，等一键启动时以管理员执行。

### 3.4 `D:\iT\dsh-home\profiles\desktop\node_modules`（插件目录）

| 主体 | 权限 | 说明 |
|---|---|---|
| `BA` | FullControl | 管理员 |
| `SYSTEM` | FullControl | 系统 |
| `DEPLOY` | `ReadAndExecute` | 部署只读 |
| `DSH` / `BU` | `ReadAndExecute` | DSH 读插件 |
| `AU` | 无 ACE | 不继承 |

`Protected DACL=True`，Owner=`BA`。

符号链接 `node_modules\dsh-im-bridge`：

- `Attributes=Directory, ReparsePoint`；
- `LinkType=SymbolicLink`；
- `Target=..\..\..\..\dsh-im-bridge`（解析到 `D:\iT\dsh-im-bridge`）；
- `fsutil reparsepoint query` Tag `0xa000000c`；
- `Get-Acl` 可能跟随目标，**链接对象自身 DACL 未验证**。

设计要求：

1. 链接对象自身也必须 Protected DACL，Owner=BA，BA/SYSTEM Full，DSH/BU ReadAndExecute，AU 无写；
2. 启动门必须用 `FILE_FLAG_OPEN_REPARSE_POINT` 打开链接对象，校验 reparse tag/target，不能用 `Get-Acl` 跟随目标的结果代替链接 ACL；
3. 目标必须是 `D:\iT\dsh-im-bridge` 的规范路径；target 被改则 fail-closed；
4. 父目录 `node_modules` 必须不可被普通用户写，否则可替换链接。

### 3.5 `D:\iT` 父目录影响

当前 `D:\iT` 实测：

```text
Owner=BUILTIN\Administrators
Protected=False
ExplicitAceCount=0
InheritedAceCount=8
SDDL=O:BAG:S-1-5-21-713698160-787917150-4291567767-513D:
  (A;ID;FA;;;BA)(A;OICIIOID;GA;;;BA)
  (A;ID;FA;;;SY)(A;OICIIOID;GA;;;SY)
  (A;ID;0x1301bf;;;AU)(A;OICIIOID;SDGXGWGR;;;AU)
  (A;ID;0x1200a9;;;BU)(A;OICIIOID;GXGR;;;BU)
```

要点：

- `D:\iT` 自身没有显式 ACE，全部继承自 `D:\`；
- 继承的 `AU: Modify, Synchronize` 的 `InheritanceFlags=None`，作用于 `D:\iT` 目录对象自身，含 `DELETE`；
- 只加一条更窄的 AU Allow 不能移除它；必须 Protected DACL + 显式重建，或 Deny（不接受）；
- 因此第十五阶段“窄修复”按原文不可行；如果改成 Protected，会影响 `D:\iT` 下所有未保护子项的继承源；
- 本阶段**不实施**，只做影响分析；任何改动必须隔离卷验证所有子项目。

## 4. 套 B：DSH 数据 + settings

### 4.1 目录分层

| 路径 | 主体 | 权限 | 说明 |
|---|---|---|---|
| `D:\iT\dsh-home` | `BA`/`SYSTEM` | FullControl | 根只读/管理 |
| | `DSH` | `ReadAndExecute` | 只 traverse/list；不直接写根 |
| | `DEPLOY` | 无 ACE | 不需要 |
| | `BU`/`AU` | 无 ACE | 不继承 |
| `D:\iT\dsh-home\im-bridge` | `BA`/`SYSTEM` | FullControl | 数据/设置目录 |
| | `DSH` | `ReadAndExecute`, `Write`, `DeleteSubdirectoriesAndFiles`（**无目录 DELETE**） | 可建/删子项、写 settings/记忆/日志；不能删目录本身 |
| | `DEPLOY` | 无 ACE | 不需要 |
| | `BU`/`AU` | 无 ACE | 不继承 |
| `D:\iT\dsh-home\im-bridge\settings.json` | `BA`/`SYSTEM` | FullControl | Owner BA |
| | `DSH` | `Modify` | 读/写/删除/替换；不含 WRITE_DAC |
| | `DEPLOY` | 无 ACE | 不需要 |
| | `BU`/`AU` | 无 ACE | 不继承 |
| `D:\iT\dsh-home\profiles` | `BA`/`SYSTEM` | FullControl | |
| | `DSH` | `ReadAndExecute`, `Write`, `DeleteSubdirectoriesAndFiles`（无目录 DELETE） | 可写 profile 配置 |
| | `node_modules` 子目录 | Protected 只读 | 切断父级写，插件只读 |
| `D:\iT\digital-life-state` | `BA`/`SYSTEM` | FullControl | |
| | `DSH` | `ReadAndExecute`, `Write`, `DeleteSubdirectoriesAndFiles`（无目录 DELETE） | 状态文件 |
| | `DEPLOY`/`BU`/`AU` | 无 ACE | |
| `D:\iT\dsh-home\agents`、`sessions`、`storages`、`dsh-cache` | `BA`/`SYSTEM` | FullControl | 需要逐目录枚举 |
| | `DSH` | 读写（无目录 DELETE） | 记忆/会话/缓存 |
| | `DEPLOY`/`BU`/`AU` | 无 ACE | |

> 本阶段没有把 `dsh-home` 所有子目录逐项读完；上表是设计分层，不是最终清单。实施前必须枚举 `dsh-home` 下所有目录，确认哪些是 DSH 可写、哪些只读、哪些是插件/代码。

### 4.2 `settings.json.tmp + rename`

现有代码：

- 生产 `index.js:2164-2168`：
  ```js
  mkdirSync(dirname(settingsFile), { recursive: true });
  const tmp = `${settingsFile}.tmp`;
  writeFileSync(tmp, JSON.stringify(settings, null, 2));
  renameSync(tmp, settingsFile);
  ```
- 固定候选 `index.js:2166-2170` 同样逻辑。

设计前提：

1. `im-bridge` 目录给 DSH `FILE_ADD_FILE`（通过 `Write`）和 `FILE_DELETE_CHILD`（通过 `DeleteSubdirectoriesAndFiles`），但不给目录 `DELETE`；
2. `settings.json` 给 DSH `Modify`（含 `DELETE`，允许 rename 替换）；不给 `WRITE_DAC`；
3. `settings.json` Owner=BA；如果 DSH 创建的新 `settings.json` Owner 变成 DSH，需在测试中确认是否可接受；若要求 Owner 始终 BA，应改用 `ReplaceFileW` 保留目标安全描述符，或由 BA 在写入后重新封存 Owner；
4. 不允许 DSH 改 `settings.json` 的 DACL；`Modify` 不含 `WRITE_DAC`；
5. `settings.json.tmp` 固定名可被预测/抢占；应在应用层用唯一临时名 + `FILE_FLAG_OPEN_REPARSE_POINT`/拒绝符号链接；本阶段只设计 ACL，不改代码。

### 4.3 DSH 程序目录

`C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness` 当前：

```text
Owner=BUILTIN\Administrators
Protected=False
SDDL=... (A;OICIID;FA;;;SY)(A;OICIID;FA;;;BA)(A;OICIID;FA;;;LA)
```

- 方案 A：DSH TokenUser 仍是 Administrator，`LA`（Administrator 用户）FullControl 可用；但应把 `LA` 从 FullControl 改为 ReadAndExecute，防止 DSH 改自己的 exe；
- 方案 B：必须给 `iT-DSH` ReadAndExecute；否则 DSH 无法读/执行 exe；
- 两案都不应给 DSH 写程序目录；更新/安装由 BA 做。

## 5. 套 C：部署事务目录

### 5.1 目录树

```text
D:\iT\dsh-deploy-state\
  ACTIVE.json
  txn-<id>\
    txn.json
    journal\
      journal.jsonl
    baseline\
      index.js
      console.html
      local-persona-state.js
    stage\
      index.js
      console.html
      local-persona-state.js
    anchors\
      <txn>.json
```

### 5.2 逐项 ACL

| 对象 | Owner | Protected | BA | SYSTEM | DEPLOY | DSH | BU | AU |
|---|---|---|---|---|---|---|---|---|
| 事务根 | BA | True | Full | Full | ReadAndExecute | 无 | 无 | 无 |
| `txn-<id>\` | BA | True | Full | Full | ReadAndExecute | 无 | 无 | 无 |
| `txn.json` | BA | True | Full | Full | ReadAndExecute | 无 | 无 | 无 |
| `journal\` | BA | True | Full | Full | ReadAndExecute | 无 | 无 | 无 |
| `journal.jsonl` | BA | True | Full | Full | Read + `FILE_APPEND_DATA` only | 无 | 无 | 无 |
| `baseline\` | BA | True | Full | Full | ReadAndExecute | 无 | 无 | 无 |
| baseline 文件 | BA | True | Full | Full | ReadAndExecute | 无 | 无 | 无 |
| `stage\` | BA | True | Full | Full | Read + Write + `FILE_DELETE_CHILD` | 无 | 无 | 无 |
| stage 文件 | BA | True | Full | Full | Read + Write | 无 | 无 | 无 |
| `anchors\` | BA | True | Full | Full | ReadAndExecute | 无 | 无 | 无 |
| anchors 文件 | BA | True | Full | Full | ReadAndExecute | 无 | 无 | 无 |
| `ACTIVE.json` | BA | True | Full | Full | ReadAndExecute | 无 | 无 | 无 |

详细矩阵（含“有效权限/能否写旧日志/追加/删日志/改 DACL/删备份/篡改 stage”）见 `TRANSACTION_CHILD_DACL_MATRIX.csv`。

### 5.3 目录自身 DELETE 与子项 DELETE

| 对象 | 目录自身 DELETE | 子项 DELETE | 说明 |
|---|---|---|---|
| 事务根 | 无（DEPLOY 只有 ReadAndExecute） | 无（无 FILE_DELETE_CHILD） | DEPLOY 不能删 txn 目录 |
| `txn-<id>\` | 无 | 无 | DEPLOY 只读 |
| `journal\` | 无 | 无 | 不给 `FILE_DELETE_CHILD`；日志文件也不能删 |
| `journal.jsonl` | 不适用（文件） | 不适用 | 不给 DELETE |
| `baseline\` | 无 | 无 | 备份只读 |
| `stage\` | 无 | **有**（`FILE_DELETE_CHILD`） | DEPLOY 可清理 stage 子项；不能删 stage 目录 |
| `anchors\` | 无 | 无 | 锚点只读 |

### 5.4 生命周期

1. `launcher`（BA）创建 `dsh-deploy-state` 及 `txn-<id>\` 骨架；
2. BA 创建 `txn.json`、`journal\journal.jsonl`、`baseline\*`、`anchors\*`、`ACTIVE.json`；
3. BA 对每个对象设置 Protected DACL + Owner=BA；
4. BA 启动 DEPLOY 执行器（标准账户），DEPLOY 只读 txn/baseline/anchors，写 stage，替换三份生产目标，追加 journal；
5. DEPLOY 不能写 txn.json/anchors/baseline/journal 旧内容；完成后 BA 写 `txn.json` 封存状态、写 `anchors` 头哈希；
6. 启动门以 BA 运行，校验 ACL/Owner/Protected/哈希/重解析；失败 `exit 90`。

> 如果 DEPLOY 必须自己创建 txn 目录/写 txn.json，则本设计不成立；应改为 BA 预创建，或明确接受 DEPLOY 的写权限扩散。本阶段建议 BA 预创建。

## 6. 示意 SDDL（设计示例，未应用）

> 以下只用于表达 ACE 组合，SID 占位符 `DEPLOY_SID`、`DSH_SID` 需替换为真实 SID；不要在未验证前直接 `icacls /set`。

### 6.1 事务根

```text
O:BAG:BAD:P
(A;OICI;FA;;;BA)
(A;OICI;FA;;;SY)
(A;;0x1200a9;;;DEPLOY_SID)
```

- `D:P` = Protected DACL；
- BA/SY Full 可继承到子项；
- DEPLOY 只有 ReadAndExecute，`This folder only`（无 `CI/OI`）。

### 6.2 journal 目录

```text
O:BAG:BAD:P
(A;OICI;FA;;;BA)
(A;OICI;FA;;;SY)
(A;;0x1200a9;;;DEPLOY_SID)
```

- 与事务根类似，但 DEPLOY 不继承；没有 `FILE_ADD_FILE`/`FILE_DELETE_CHILD`/`DELETE`。

### 6.3 journal 文件

```text
O:BAG:BAD:P
(A;;FA;;;BA)
(A;;FA;;;SY)
(A;;0x120085;;;DEPLOY_SID)
```

`0x120085` 示意：`FILE_READ_DATA(0x1)` + `FILE_APPEND_DATA(0x4)` + `FILE_READ_ATTRIBUTES(0x80)` + `READ_CONTROL(0x20000)` + `SYNCHRONIZE(0x100000)`；不含 `FILE_WRITE_DATA(0x2)`、`DELETE(0x10000)`、`WRITE_DAC(0x40000)`。

### 6.4 `txn.json` / baseline 文件 / anchors 文件

```text
O:BAG:BAD:P
(A;;FA;;;BA)
(A;;FA;;;SY)
(A;;0x1200a9;;;DEPLOY_SID)
```

### 6.5 stage 目录

```text
O:BAG:BAD:P
(A;OICI;FA;;;BA)
(A;OICI;FA;;;SY)
(A;;0x1201ff;;;DEPLOY_SID)
```

`0x1201ff` 示意：ReadAndExecute + Write + `FILE_DELETE_CHILD`；不含 `DELETE(0x10000)`，所以 DEPLOY 不能删 stage 目录自身。

### 6.6 生产目标文件

```text
O:BAG:BAD:P
(A;;FA;;;BA)
(A;;FA;;;SY)
(A;;0x1701bf;;;DEPLOY_SID)
(A;;0x1200a9;;;DSH_SID)
(A;;0x1200a9;;;BU)
```

`0x1701bf` 示意：`Modify` + `WRITE_DAC`；`0x1200a9` = ReadAndExecute。

## 7. 三套 ACL 的“可实施性”评估

| 项 | 状态 | 说明 |
|---|---|---|
| 身份定义 | **部分** | `DEPLOY`/`DSH` 账户尚未建立；方案 A/B 未选定 |
| 生产/launcher/插件 | **设计完整** | 表已给出；但符号链接对象 DACL 未实测 |
| DSH 数据/settings | **部分** | `dsh-home` 子目录未全部枚举；`settings.json.tmp` Owner 行为未实测 |
| 事务 ACL | **设计完整** | 12 行矩阵 + 示意 SDDL；但未创建/未实测 |
| `D:\iT` | **仅影响分析** | 当前 0 显式/8 继承；窄修原文不可行；未实施 |
| `D:\` | **不改** | 残余风险保留 |
| DSH 令牌 | **未定** | 方案 A/B 未选定；实际 token 未采样 |
| 启动门 | **设计** | 见 `STARTUP_RECOVERY_IDENTITY_DESIGN.md`；未实现 |
| 隔离测试 | **计划** | 见 `ISOLATED_PERMISSION_TEST_PLAN.md`；未执行 |

## 8. `D:\iT` 窄修复影响分析（不实施）

| 方案 | 做法 | 影响 | 结论 |
|---|---|---|---|
| A. 不做 | 保留 `D:\iT` 当前 ACL；启动门校验路径/失败即停 | AU 可删/改名 `D:\iT`，造成 DoS；不泄漏数据 | 可接受但未满足防篡改最高目标 |
| B. Protected + 显式重建 | `D:\iT` Protected=True；显式 BA/SY/BU/AU ACE；AU 子项继承 Modify，自身无 Delete | 会改变 `D:\iT` 下所有未保护子项的继承源；其他项目可能失去/获得权限；必须逐项验证 | 设计可行，但**影响面大**，不能直接生产 |
| C. 只加窄 Allow | 保持 Protected=False，加 `AU ReadAndExecute, Write` this-folder-only | 继承的 AU Modify 仍在，`DELETE` 仍在；无效 | **不可行** |
| D. 广泛 Deny | 对 AU Deny DELETE | 会误伤 AU 内的 BA/管理员；不可接受 | **不采用** |
| E. 改 `D:\` | 收紧卷根 | 影响整卷所有项目 | **不采用** |

结论：`D:\iT` 的问题不能靠“窄修”解决；要么接受残余风险（A），要么做 Protected 重建（B）并在隔离卷验证所有子项目。本阶段不实施。

## 9. 结论

| 项 | 结论 |
|---|---|
| 三套 ACL 是否已形成可实施最终设计 | **尚未**；本文件是草案，缺身份选定、数据子目录枚举、符号链接 DACL 实测 |
| 是否可进入生产实施 | **NO** |
| 是否可作为龙娘写测试代码的输入 | **YES（有条件）**；测试码需按本草案 + 隔离测试计划编写 |
| 是否改生产 ACL | **NO** |
