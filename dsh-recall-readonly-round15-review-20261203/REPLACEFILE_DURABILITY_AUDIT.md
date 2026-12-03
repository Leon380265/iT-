# REPLACEFILE_DURABILITY_AUDIT（ReplaceFileW 替换与持久性边界审计）

## 0. 结论先行

| 问题 | 结论 | 证据等级 |
|---|---|---|
| `REPLACEFILE_WRITE_THROUGH` 是否可作为持久性保障 | **否** | 微软官方文档明确写为 **“This value is not supported.”** |
| `ReplaceFileW` 是否等于“断电绝对安全” | **否** | 官方文档只描述单文件替换、属性/ACL 合并与错误码，没有给出任意断电后的目录项持久性保证 |
| `ReplaceFileW` 是否可用于单文件发布 | **是，限定为正常进程语义下的单文件替换** | 微软“Alternatives to TxF”把“写新文件再替换”列为单文件文档类数据的常见原子性方案，并点名 `ReplaceFile` |
| 是否必须改写第十四阶段设计 | **是** | 第十四阶段 `TRANSACTION_RECOVERY_DESIGN.md:167` 把 `REPLACEFILE_WRITE_THROUGH` 写成“若 API 可用”；该表述必须废弃 |
| 是否存在不依赖不受支持标志的实现方案 | **是，但只能做到“可检测、可恢复”，不能宣称绝对断电安全** | 见第 6 节 |

**一句话：`ReplaceFileW` 负责“把一份已经写好的文件换到目标名字上”，不负责“保证这次换名在任意断电后仍然存在”。**

## 1. 审计对象与基线

| 项 | 值 |
|---|---|
| 固定源码 | `ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a` |
| 固定候选 `index.js` | 981,561 B / `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862` |
| 第十四阶段设计文件 | `D:\iT\dsh-recall-readonly-round14-review-20261203\TRANSACTION_RECOVERY_DESIGN.md` |
| 第十四阶段错误行 | `167`：`- 标志：包含 REPLACEFILE_WRITE_THROUGH（若当前平台/API 可用）；` |
| 本阶段性质 | 只读取证、设计修正；未改任何生产文件、候选源码、ACL、settings、launcher |

## 2. 官方文档事实（逐条引用）

### 2.1 `ReplaceFileW` 的标志

微软 `ReplaceFileW` 文档的参数表：

| 标志 | 值 | 官方含义 | 对本项目的影响 |
|---|---:|---|---|
| `REPLACEFILE_WRITE_THROUGH` | `0x00000001` | **“This value is not supported.”** | 不得传入；不得把它写成持久性保障 |
| `REPLACEFILE_IGNORE_MERGE_ERRORS` | `0x00000002` | 忽略属性/ACL 合并错误；没有 `WRITE_DAC` 时也可能成功，但 ACL 不保留 | **不得使用**；会掩盖 ACL 合并失败 |
| `REPLACEFILE_IGNORE_ACL_ERRORS` | `0x00000004` | 忽略 ACL 合并错误；没有 `WRITE_DAC` 时也可能成功，但 ACL 不保留 | **不得使用**；会让目标 ACL 可能不符合设计 |

来源：`https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-replacefilew`

### 2.2 `ReplaceFileW` 实际打开的对象与权限

官方文档写明：

- 被替换文件以 `GENERIC_READ`、`DELETE`、`SYNCHRONIZE` 打开，共享模式为 `FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE`；调用方必须对被替换文件有写访问。
- 替换文件先尝试以 `SYNCHRONIZE`、`GENERIC_READ`、`GENERIC_WRITE`、`DELETE`、`WRITE_DAC` 打开，以便保留全部属性和 ACL；失败后改为 `SYNCHRONIZE`、`GENERIC_READ`、`DELETE`、`WRITE_DAC`。
- 备份文件、被替换文件、替换文件必须位于同一卷。
- `ReplaceFile` 会保留原文件的创建时间、短文件名、对象 ID、DACL、安全资源属性、加密、压缩、命名流等属性。
- 结果文件使用替换文件的文件 ID。

来源同上。

### 2.3 `ReplaceFileW` 的失败状态

| 错误码 | 值 | 官方描述的现场 |
|---|---:|---|
| `ERROR_UNABLE_TO_REMOVE_REPLACED` | 1175 | 被替换文件未能删除；被替换文件与替换文件仍保留原名 |
| `ERROR_UNABLE_TO_MOVE_REPLACEMENT` | 1176 | 替换文件未能改名；指定备份时两者保留原名；未指定备份时被替换文件已不存在、替换文件仍在原名 |
| `ERROR_UNABLE_TO_MOVE_REPLACEMENT_2` | 1177 | 替换文件仍在原名，但已继承被替换文件的流和属性；被替换文件以另一个名字存在；指定备份时备份名就是被替换文件 |

来源同上。

**这组错误码说明：`ReplaceFileW` 不是“要么全做、要么全不做”的绝对事务。它可能在失败后留下原文件、替换文件、备份文件的不同组合。** 因此调用方必须用事务日志和实际 SHA256 判定现场，不能把返回值当成完整事实。

### 2.4 微软对“写新文件再替换”的定位

微软“Alternatives to using Transactional NTFS”文档在“Applications updating a single file with document-like data”一节写道：

> “A common approach is to write the document to a new file, then replace the original file with the new one. One method to do this is with the ReplaceFile API.”

来源：`https://learn.microsoft.com/en-us/windows/win32/fileio/deprecation-of-txf`

这段文档支持的是**正常进程语义下的单文件原子性/一致性**，不是“断电后目录项必定持久”的承诺。文档没有出现 `power loss`、`crash durability`、`directory entry durability` 的保证语句。

### 2.5 `MoveFileExW` 的 `MOVEFILE_WRITE_THROUGH`

官方文档对 `MOVEFILE_WRITE_THROUGH` 的原文是：

> “The function does not return until the file is actually moved on the disk. Setting this value guarantees that a move performed as a copy and delete operation is flushed to disk before the function returns. The flush occurs at the end of the copy operation.”

来源：`https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-movefileexw`

关键限定：

1. 它说“函数返回前文件已在磁盘上移动”；
2. 它明确把“保证刷新”的措辞限定在 **copy and delete** 的移动上；
3. 它没有单独定义同卷 rename/replace 在系统崩溃或断电后的目录项恢复语义。

因此，`MOVEFILE_WRITE_THROUGH` 可以作为“同卷替换的较强文档化返回语义”，但不能被写成“任意断电后目录项必在”的证明。

## 3. 第十四阶段错在哪里

### 3.1 错误原文

第十四阶段第 6.2 节曾写：

```text
- 标志：包含 REPLACEFILE_WRITE_THROUGH（若当前平台/API 可用）；
```

这句话有三个问题：

| 问题 | 说明 |
|---|---|
| 事实错误 | 该标志不是“平台可能不支持”，而是官方明确 **not supported** |
| 语义错误 | 即使某些旧资料或封装库接受该常量，也不等于获得写穿持久性 |
| 设计误导 | 让后续实现者以为“传入该标志即可获得断电安全”，从而弱化 journal、备份和恢复门 |

### 3.2 修正后的写法

```text
- 标志：0（不传入 REPLACEFILE_WRITE_THROUGH；不使用 IGNORE_MERGE_ERRORS / IGNORE_ACL_ERRORS）
- 替换前：临时文件已写穿并 Flush(true)，关闭句柄后重新读取校验 SHA256
- 替换后：重新读取目标 SHA256，并写 journal；不把 ReplaceFileW 返回值当作断电证明
```

## 4. 单文件替换与持久性的分层

| 层次 | 要解决的问题 | `ReplaceFileW` 是否负责 | 证据 |
|---|---|---|---|
| 文件内容完整 | 替换文件内容是否是完整候选 | 否；调用方必须先写临时文件并校验 | 官方文档不提供内容校验 |
| 单文件发布原子性 | 正常读者是否看到半写文件 | 是，作为“写新文件再替换”的单文件方案 | TxF alternatives 文档 |
| 属性/ACL 保留 | 替换后是否保留原文件 DACL 等 | 是，但需要 `WRITE_DAC`；忽略错误标志会破坏该保证 | `ReplaceFileW` 文档 |
| 失败现场可识别 | 1175/1176/1177 后现场如何判定 | 否；调用方必须用 journal + 实际哈希 | `ReplaceFileW` 文档 |
| 文件数据断电持久 | 断电后候选内容是否在盘上 | 不保证；需写入端 flush + 硬件配合 | `FlushFileBuffers`/`Flush(true)` 文档的边界 |
| 目录项断电持久 | 断电后目标名字绑定是否仍在 | **没有官方保证** | 见第 5 节 |
| 多文件整体原子 | 三份文件是否一起成功/一起失败 | 否；必须 journal + 逐文件恢复 | 第十四阶段设计已明确 |

## 5. 断电时 NTFS 各层可能处于什么状态

以下不是“保证表”，而是“恢复设计必须能分类的现场表”。标记 `NOT VERIFIED` 的格子，是本阶段没有证据支持绝对结论的部分。

| 对象 | 断电后可能状态 | 是否有官方绝对保证 | 恢复设计如何处理 |
|---|---|---|---|
| 候选临时文件数据 | 完整候选 / 旧内容 / 截断 / 0 字节 / 文件不存在 | 否；取决于写入端 flush、硬件缓存、掉电时序 | 重新计算 SHA256；不等于候选即停止或回滚 |
| 目标文件数据 | 旧基线 / 新候选 / 其他已知临时内容 / 缺失 | 否；`ReplaceFileW` 只描述替换语义，不描述掉电后的内容 | 按基线/候选/临时白名单分类；未知停止 |
| 目标目录项 | 旧名字 / 新名字 / 两者之一 / 目标缺失 / 替换文件仍在原名 | **NOT VERIFIED**；公开文档没有给出同卷 rename 的断电目录项保证 | 不假设“返回成功=目录项永久在”；以实际路径 + 哈希为准 |
| 备份文件 | 完整旧文件 / 缺失 / 截断 / 与替换文件混淆 | 否；1175/1176/1177 已说明可能组合 | 备份必须逐个 SHA256 验证；不把“存在”当可用 |
| `journal.jsonl` | 最后一条完整 / 最后一条截断 / 尾部丢失 / 整个文件缺失 | 否；应用层 flush 只能降低概率 | 逐行解析；序号、前哈希、记录哈希任一不连续即停止 |
| `txn.json` | 完整 / 缺失 / 旧版本 / 被替换成临时文件 | 否 | 与 journal、备份、实际目标哈希交叉校验；不一致停止 |
| NTFS 文件系统日志 | 元数据恢复到某个一致点 | NTFS 日志保证的是文件系统元数据一致性，不是用户数据持久性 | 不能替代应用 journal；不据此宣称业务事务已提交 |
| 磁盘硬件缓存 | 数据可能仍在缓存 / 已落盘 / 丢失 | **NOT VERIFIED**；并非所有硬盘支持 write-through | 只能在隔离卷上实测；生产需 UPS/受控硬件或接受风险 |

### 5.1 为什么“NTFS 日志”不能当业务事务日志

NTFS 日志（`$LogFile`）用于文件系统元数据的一致性恢复，典型目标是“卷结构不崩”。它不负责：

- 你的候选文件内容是否完整；
- 你的三份文件是否同时处于同一业务版本；
- 你的备份是否可用；
- 你的 `txn.json` 与 `journal.jsonl` 是否匹配。

因此，应用层必须有自己的 journal、备份哈希和启动恢复门。

## 6. 修正后的可靠实现方案（适用于当前 Windows 环境）

### 6.1 设计目标

不追求“任意断电绝对安全”这一无法用公开文档证明的目标，改为：

1. **单文件发布原子**：正常进程下不出现半写目标；
2. **失败可检测**：任何不确定现场都能用实际 SHA256 分类；
3. **失败可恢复**：有备份、有 journal、有启动门；
4. **不依赖不受支持标志**：不传 `REPLACEFILE_WRITE_THROUGH`；
5. **不掩盖 ACL 错误**：不使用 `IGNORE_MERGE_ERRORS` / `IGNORE_ACL_ERRORS`。

### 6.2 推荐写入顺序

对每一份目标文件：

1. 在目标同目录创建唯一临时文件（例如 `.<name>.<txid>.<random>.tmp`）。
2. 用 `FileStream` 打开临时文件，启用 `FileOptions.WriteThrough`。
3. 写入候选字节。
4. 调用 `FileStream.Flush(true)`。
5. 关闭句柄。
6. 重新打开临时文件，计算 SHA256；必须等于候选。
7. 追加 journal 记录 `TEMP_VERIFIED`，写入后 `Flush(true)`。
8. 追加 journal 记录 `REPLACE_INTENT`，写入后 `Flush(true)`。
9. 调用 `ReplaceFileW(target, temp, backup, 0, NULL, NULL)`：
   - 不传 `REPLACEFILE_WRITE_THROUGH`；
   - 不传 `IGNORE_MERGE_ERRORS` / `IGNORE_ACL_ERRORS`；
   - 备份路径与目标同卷。
10. 无论返回值如何，重新读取目标并计算 SHA256：
    - 等于候选：记录 `TARGET_VERIFIED`；
    - 等于基线：记录 `REPLACE_NOT_APPLIED`；
    - 等于已知临时哈希：记录 `TEMP_OR_PARTIAL`；
    - 其他/缺失：记录 `TARGET_UNKNOWN`，停止后续替换。
11. 三份文件都到候选并验证后，追加 `COMMITTED` 记录并 `Flush(true)`。
12. 删除临时文件、清理旧备份前，必须先完成最终一致性校验。

### 6.3 为什么这样能成立

| 风险 | 该方案如何覆盖 | 仍不能覆盖的部分 |
|---|---|---|
| 临时文件只写了一半就被替换 | 替换前重新读取并校验 SHA256 | 如果硬件缓存谎报 flush，校验可能读到“看似正确”的缓存内容；`NOT VERIFIED` |
| `ReplaceFileW` 返回成功但目标实际未变 | 替换后重新读取实际 SHA256 | 如果断电发生在读取之后、目录项丢失之前，仍可能回到旧状态；靠 journal + 启动门分类 |
| 只成功一份/两份 | journal 记录每份状态；启动门按实际哈希逐文件恢复 | 三份不是整体原子；这是设计前提，不是缺陷 |
| 备份损坏 | 备份逐个 SHA256 验证；失败停止 | 备份与目标同时损坏的极端场景需要人工介入 |
| ACL 合并失败被忽略 | 不使用 `IGNORE_*` 标志；替换前预检 ACL；失败停止 | `ReplaceFileW` 内部合并细节不可完全观测；`NOT VERIFIED` |
| 断电后目录项未知 | 不假设“成功=持久”；启动门以实际路径/哈希恢复 | 没有公开 API 能证明任意断电后的目录项持久；只能实测 + 接受残余风险 |

### 6.4 绝对断电安全的证据缺口

以下项目在本阶段标记 **NOT VERIFIED**：

| 项目 | 状态 | 原因 |
|---|---|---|
| `ReplaceFileW` 返回成功后，任意断电立即发生，目标名字绑定仍在 | **NOT VERIFIED** | 官方文档没有该承诺；公开资料只描述返回语义 |
| `FileStream.Flush(true)` 在任意硬盘缓存/控制器缓存下都保证物理介质 | **NOT VERIFIED** | 官方文档说写入磁盘/中间缓冲区；没有覆盖所有硬件缓存 |
| `FILE_FLAG_WRITE_THROUGH` 在所有硬盘上都能写穿 | **NOT VERIFIED** | 官方文档明确“并非所有硬盘硬件支持此写穿能力” |
| NTFS 在任意掉电时序后恢复到“新名字或旧名字之一” | **NOT VERIFIED** | 公开文档没有同卷 rename 的目录项持久性保证 |
| 在无 UPS 的消费级 SSD 上通过强杀/断电测试即可代表所有硬件 | **NOT VERIFIED** | 硬件、固件、缓存策略、文件系统过滤器均不同 |

**结论：不能写“绝对断电安全”。只能写“在已定义硬件与已执行测试范围内可恢复；未测试部分为 NOT VERIFIED”。**

## 7. 对第十四阶段设计的正式修正

| 第十四阶段原表述 | 第十五阶段修正 | 动作 |
|---|---|---|
| `ReplaceFileW` + `REPLACEFILE_WRITE_THROUGH` 作为单文件原子替换 | `ReplaceFileW` + flags=0；临时文件写穿 + `Flush(true)`；journal + 备份 + 恢复门 | 新文档覆盖旧表述；旧文档保留为历史证据，不直接改写 |
| “单文件原子替换由 ReplaceFileW 保证” | 改为“正常进程语义下的单文件发布；断电持久性不保证” | 见第 4 节 |
| “强杀/断电可识别” | 保留，但补充“仅在 journal 完整、哈希可分类、备份可用时可自动恢复；否则人工介入” | 见 `STARTUP_RECOVERY_SECURITY_GATE.md` |
| 未区分文件数据/目录元数据/硬件缓存 | 新增三层区分 | 见第 5 节 |

## 8. 本阶段结论

| 项目 | 结论 |
|---|---|
| `REPLACEFILE_WRITE_THROUGH` 是否受支持 | **NO**；官方明确 not supported |
| 单文件替换与断电持久性边界是否明确 | **YES（本文件已明确）** |
| 是否存在不依赖不受支持标志的实现方案 | **YES（第 6 节）；但不是绝对断电证明** |
| 是否可直接写“断电绝对安全” | **NO**；只能写“可检测、可恢复、测试范围内有效” |
| 是否修改了生产/候选/ACL/launcher | **NO** |

## 9. 官方文档索引

| 文档 | URL | 本文件用途 |
|---|---|---|
| `ReplaceFileW` | `https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-replacefilew` | 标志、权限、错误码、DACL 保留 |
| `MoveFileExW` | `https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-movefileexw` | `MOVEFILE_WRITE_THROUGH` 的限定语义 |
| `Alternatives to TxF` | `https://learn.microsoft.com/en-us/windows/win32/fileio/deprecation-of-txf` | 写新文件再替换的原子性定位 |
| `CreateFileW` | `https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-createfilew` | `FILE_FLAG_WRITE_THROUGH` / `NO_BUFFERING` 缓存行为 |
| `FlushFileBuffers` | `https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers` | 文件缓冲刷新边界 |
| `FileStream.Flush` | `https://learn.microsoft.com/en-us/dotnet/api/system.io.filestream.flush?view=net-8.0` | `Flush(true)` 的“中间缓冲区写盘”表述 |
| `FileOptions` | `https://learn.microsoft.com/en-us/dotnet/api/system.io.fileoptions?view=net-8.0` | `WriteThrough` 枚举语义 |
| `MS-FSA 2.1.5.7` | `https://learn.microsoft.com/en-us/openspecs/Windows_protocols/ms-fsa/0de7dc40-9627-437e-a4df-c4696cdc3d02` | 协议层 flush 定义；仅作背景，不当作 Win32 用户态保证 |
