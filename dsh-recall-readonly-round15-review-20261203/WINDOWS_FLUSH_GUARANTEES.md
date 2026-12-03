# WINDOWS_FLUSH_GUARANTEES（Windows 刷新/写穿 API 的保证边界）

## 0. 结论先行

| 问题 | 结论 |
|---|---|
| `FileStream.Flush(true)` 能否证明“任意断电后数据在物理介质上” | **否**；官方只保证流缓冲区和中间文件缓冲区写入磁盘，操作系统 I/O 缓冲也刷新；未覆盖所有硬件缓存/控制器缓存 |
| `FileOptions.WriteThrough` 能否单独证明目录项持久 | **否**；它影响文件句柄的写缓存，不能证明父目录名字绑定在断电后仍在 |
| `CreateFileW` 的 `FILE_FLAG_WRITE_THROUGH` 能否用于 `ReplaceFileW` | **否直接适用**；`ReplaceFileW` 不接受该标志，内部打开句柄的缓存策略不由调用方控制 |
| `FlushFileBuffers` 能否刷新父目录项 | **不能据此宣称**；公开文档描述的是“指定文件的缓冲信息写入设备”，没有给出父目录项持久性保证 |
| 是否存在“官方保证任意断电目录项持久”的用户态 API | **未找到**；本阶段标记 `NOT VERIFIED` |
| 是否因此不能做可靠部署 | **不是**；可做“写入端 flush + 备份 + journal + 启动恢复”的可恢复方案，但不能宣称绝对断电安全 |

## 1. API 逐项拆解

### 1.1 `FileStream.Flush()` 与 `Flush(true)`

官方文档：

| 方法 | 官方描述 | 保证范围 | 不保证 |
|---|---|---|---|
| `Flush()` | 清除流缓冲区并把缓冲数据写入文件；同时刷新操作系统 I/O 缓冲 | 应用层流缓冲 + OS I/O 缓冲 | 硬件缓存、目录项、断电后元数据 |
| `Flush(true)` | 清除流缓冲区并把缓冲数据写入文件，同时清除所有中间文件缓冲区 | 应用层流缓冲 + 中间文件缓冲 + OS I/O 缓冲 | 硬件缓存/控制器缓存、父目录名字绑定、任意断电 |

来源：`https://learn.microsoft.com/en-us/dotnet/api/system.io.filestream.flush?view=net-8.0`

**正确表述：**

> `Flush(true)` 是“把该文件句柄能看到的数据尽量推到磁盘”的强刷新；它不是“任意断电后该文件及其目录项一定存在”的证明。

**错误表述（不得使用）：**

> ~~`Flush(true)` 保证断电安全。~~

### 1.2 `FileOptions.WriteThrough`

官方 `FileOptions` 枚举：

> `WriteThrough = -2147483648` — “Indicates that the system should write through any intermediate cache and go directly to disk.”

来源：`https://learn.microsoft.com/en-us/dotnet/api/system.io.fileoptions?view=net-8.0`

它与 Win32 `FILE_FLAG_WRITE_THROUGH` 语义对应，但官方没有给出“所有硬件都支持”的保证。结合 `CreateFileW` 文档：

- 只有 `FILE_FLAG_WRITE_THROUGH`、没有 `FILE_FLAG_NO_BUFFERING`：数据仍进入系统缓存，但会立即刷新到磁盘；
- 同时使用 `FILE_FLAG_WRITE_THROUGH` 和 `FILE_FLAG_NO_BUFFERING`：数据绕过 Windows 系统缓存，操作系统还会请求硬盘本地硬件缓存写穿；
- **“Not all hard disk hardware supports this write-through capability.”**

来源：`https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-createfilew`

### 1.3 `CreateFileW` 的 `FILE_FLAG_WRITE_THROUGH`

官方文档的关键句：

| 场景 | 官方行为 |
|---|---|
| 仅 `FILE_FLAG_WRITE_THROUGH` | 数据写入系统缓存，但“flushed to disk without delay” |
| `FILE_FLAG_WRITE_THROUGH` + `FILE_FLAG_NO_BUFFERING` | 数据不经过 Windows 系统缓存，立即写盘；OS 还请求硬盘硬件缓存写穿 |
| 硬件写穿 | “Not all hard disk hardware supports this write-through capability.” |
| 元数据 | `FILE_FLAG_WRITE_THROUGH` 会让 NTFS 刷新处理该请求产生的元数据变更，例如时间戳更新或 rename 操作 |
| 仅 `FILE_FLAG_NO_BUFFERING` | 文件元数据仍可能被缓存（例如创建空文件）；要确保元数据落盘需 `FlushFileBuffers` |
| `FILE_FLAG_NO_BUFFERING` 的边界 | 不影响硬盘缓存或内存映射文件 |

来源同上。

**关键陷阱：**

1. `FILE_FLAG_WRITE_THROUGH` 是 `CreateFileW` 的打开标志，不是 `ReplaceFileW` 的参数；
2. `ReplaceFileW` 内部如何打开目标/替换文件，由 API 决定，调用方不能给它加 `FILE_FLAG_WRITE_THROUGH`；
3. 因此不能用“我给临时文件加了 `WriteThrough`”推导“`ReplaceFileW` 的 rename 目录项也写穿”。

### 1.4 `FlushFileBuffers`

官方文档：

> “Flushes the buffers of a specified file and causes all buffered data to be written to a file.”

要点：

- 句柄必须有 `GENERIC_WRITE`；
- 把指定文件的缓冲信息写到设备/管道；
- 对关键数据，官方建议用 `FILE_FLAG_NO_BUFFERING` + `FILE_FLAG_WRITE_THROUGH` 打开文件，而不是每次写后频繁 `FlushFileBuffers`；
- 要刷新卷上所有打开文件，可用卷句柄调用，调用方必须有管理员权限。

来源：`https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers`

**边界：**

- 它描述“指定文件”的缓冲信息；没有明确说会刷新父目录的名字绑定；
- 对目录句柄调用是否受支持、是否能刷新目录项，公开文档没有给出用户态 API 契约；本阶段标记 `NOT VERIFIED`；
- MS-FSA 2.1.5.7 在协议层写到“flush file system metadata”“ensure directory structure is persisted to stable storage”，但这是文件系统协议规范，不是 Win32 用户态 API 的保证；不能直接拿来证明 `FlushFileBuffers` 对父目录有效。

来源：`https://learn.microsoft.com/en-us/openspecs/Windows_protocols/ms-fsa/0de7dc40-9627-437e-a4df-c4696cdc3d02`

### 1.5 `ReplaceFileW`

官方 `ReplaceFileW`：

- `REPLACEFILE_WRITE_THROUGH` = **not supported**；
- 不提供“写穿”参数；
- 保留目标 DACL 需要替换文件有 `WRITE_DAC`；
- 失败可能留下 1175/1176/1177 的不同组合；
- 没有“断电后目录项必在”的文档承诺。

来源：`https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-replacefilew`

### 1.6 `MoveFileExW` 的 `MOVEFILE_WRITE_THROUGH`

官方文档：

> “The function does not return until the file is actually moved on the disk. Setting this value guarantees that a move performed as a copy and delete operation is flushed to disk before the function returns.”

来源：`https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-movefileexw`

可用的正确表述：

- 它可以作为同卷替换的“较强返回语义”；
- 它的“guarantee”措辞限定在 **copy and delete** 的移动；
- 它没有单独定义同卷 rename/replace 在系统崩溃/断电后的目录项恢复；
- 不能把它写成“目录项绝对持久”。

## 2. 保证矩阵

| 对象/层次 | `FileStream.Flush(true)` | `FileOptions.WriteThrough` / `FILE_FLAG_WRITE_THROUGH` | `FlushFileBuffers(file)` | `ReplaceFileW` | `MoveFileExW(MOVEFILE_WRITE_THROUGH)` |
|---|---|---|---|---|---|
| 应用层 `FileStream` 缓冲 | 是 | 否（写穿不替代流缓冲刷新） | 否 | 否 | 否 |
| OS 文件数据缓存 | 是（官方说 OS I/O buffer 也刷新） | 是（立即刷新） | 是 | 否 | 否 |
| 文件数据到设备 | 官方表述为“写入磁盘” | 是（请求写穿；硬件不一定支持） | 是 | 否 | 复制+删除移动时刷新 |
| 文件元数据 | 不明确/不保证 | `WRITE_THROUGH` 会让 NTFS 刷新请求产生的元数据 | 部分/未明确 | 保留属性与 ACL；不保证断电 | 不明确 |
| 父目录名字绑定/rename | 不保证 | 仅当 rename 由该句柄的写请求产生时，文档说 NTFS 会刷新元数据；`ReplaceFileW` 内部句柄不受控 | 公开文档未给出目录项保证 | 不保证 | 文档未单独保证同卷 rename 的断电恢复 |
| 硬件缓存/控制器缓存 | 不保证 | OS 请求写穿；**并非所有硬盘支持** | 不保证 | 不保证 | 不保证 |
| 任意断电后绝对持久 | **NO** | **NO** | **NO** | **NO** | **NO** |

图例：`是` = 官方文档有明确描述；`不保证` = 文档未承诺或只描述部分场景；`NO` = 不能作为该层证明。

## 3. 为什么“文件 flush”不等于“目录项 flush”

Windows 的文件和目录在 NTFS 上是不同对象：

- 文件句柄的 flush 主要覆盖该文件的数据/元数据；
- rename/replace 改变的是父目录的名字绑定；
- `ReplaceFileW` 内部会打开被替换文件、替换文件、备份文件，并执行多步 rename/delete；
- 调用方拿不到 `ReplaceFileW` 内部句柄，无法给它们加 `FILE_FLAG_WRITE_THROUGH`；
- 公开文档没有提供“打开父目录并 flush 目录项”的用户态标准流程；
- 因此：**不能从“临时文件已 Flush(true)”推导“ReplaceFileW 后的目录项在断电后一定存在”。**

本阶段不把任何“目录句柄 `FlushFileBuffers`”写成已验证方案。若后续实现使用该方式，必须：

1. 在隔离卷上做真实断电测试；
2. 记录 Windows 版本、文件系统、磁盘型号、缓存策略；
3. 对结果标注 `NOT VERIFIED`，直到有可重复证据。

## 4. 当前项目应采用的最小可靠栈

### 4.1 写入端

| 步骤 | 动作 | 目的 |
|---|---|---|
| 1 | 同目录唯一临时文件 | 保证替换源与目标同卷 |
| 2 | `FileStream` + `FileOptions.WriteThrough` | 请求写穿，减少系统缓存延迟 |
| 3 | 写入候选字节 | 完整内容 |
| 4 | `Flush(true)` | 刷新流缓冲 + 中间文件缓冲 + OS I/O 缓冲 |
| 5 | 关闭句柄 | 避免句柄缓存/共享问题 |
| 6 | 重新读取并 SHA256 | 确认实际文件内容等于候选 |
| 7 | journal `TEMP_VERIFIED` + `Flush(true)` | 记录“临时文件已可替换” |
| 8 | journal `REPLACE_INTENT` + `Flush(true)` | 动作前先落盘意图 |

### 4.2 替换端

| 步骤 | 动作 | 目的 |
|---|---|---|
| 9 | `ReplaceFileW(target, temp, backup, 0, NULL, NULL)` | 单文件发布；保留目标 DACL；不传 unsupported 标志 |
| 10 | 重新读取目标 SHA256 | 不信任返回值 |
| 11 | 写 `TARGET_VERIFIED` / `TARGET_UNKNOWN` | 让恢复门有事实依据 |
| 12 | 三份都成功后写 `COMMITTED` + `Flush(true)` | 业务提交标记 |

### 4.3 为什么不用 `REPLACEFILE_IGNORE_ACL_ERRORS`

如果替换文件没有 `WRITE_DAC`，`ReplaceFileW` 可能无法把目标 DACL 合并到替换文件。使用 `IGNORE_ACL_ERRORS` 会让函数成功但 ACL 不保留，导致：

- 目标文件可能落回父目录的继承 ACL；
- 如果父目录仍有 `Authenticated Users: Modify`，普通用户可能重新获得写权限；
- 安全设计被静默破坏。

因此：

- **不使用** `REPLACEFILE_IGNORE_ACL_ERRORS`；
- **不使用** `REPLACEFILE_IGNORE_MERGE_ERRORS`；
- 替换前预检 ACL，替换后复核 ACL；
- ACL 合并失败时停止，不发布。

### 4.4 为什么不在正常路径使用 `MoveFileExW`

`MoveFileExW` 可以替换目标，但：

- 它不保留目标 DACL（跨卷时明确不保留安全描述符；同卷 rename 的 ACL 行为也不是 `ReplaceFile` 的完整合并语义）；
- 它没有备份参数；
- 它对同卷 rename 的断电目录项没有单独保证；
- `ReplaceFileW` 更适合“保留 ACL + 备份 + 单文件发布”的组合。

因此：

- 正常路径用 `ReplaceFileW`；
- `MoveFileExW` 只在“目标不存在”的受控补充场景使用，并且仍要 journal + 哈希验证；
- 不把 `MOVEFILE_WRITE_THROUGH` 当作 `ReplaceFileW` 的替代证明。

## 5. 断电/强杀下的状态分类

| 场景 | 文件数据 | 目录项 | journal | 备份 | 自动恢复是否可能 |
|---|---|---|---|---|---|
| 进程强杀，OS 未掉电 | 通常完整 | 通常已提交 | 最后记录可能完整/截断 | 通常完整 | 可能；按实际哈希 |
| 进程强杀，随后正常关机 | 通常完整 | 通常已提交 | 可能截断 | 通常完整 | 可能；按实际哈希 |
| 系统硬断电，磁盘缓存有电 | 可能完整/丢失 | **NOT VERIFIED** | 可能截断 | 可能完整/缺失 | 需实测；默认人工复核 |
| 系统硬断电，磁盘缓存无电 | 可能旧/新/损坏 | **NOT VERIFIED** | 可能丢失 | 可能缺失 | 不承诺自动恢复 |
| 断电发生在 `ReplaceFileW` 多步中 | 可能旧/新/临时 | 可能 1175/1176/1177 组合 | 最后 intent 可能完整 | 可能旧/缺失 | 按 journal + 哈希；未知停止 |
| 断电发生在 journal 追加中 | 目标可能已变 | 可能已变 | 最后一行截断 | 可能完整 | 若截断即停止，不猜测 |

**规则：只要 journal 不完整、目标哈希未知、备份不可用，启动门必须停止，不自动启动服务。**

## 6. 结论

| 项目 | 结论 |
|---|---|
| 是否可以用 `REPLACEFILE_WRITE_THROUGH` | **NO** |
| 是否可以用 `FileStream.Flush(true)` 作为“文件内容已写盘”的较强证据 | **YES（有官方描述）** |
| 是否可以用它作为“任意断电绝对安全”的证明 | **NO** |
| 是否可以用 `FILE_FLAG_WRITE_THROUGH` 作为“目录项持久”的证明 | **NO**；且 `ReplaceFileW` 不接受该标志 |
| 是否可以用 `FlushFileBuffers(file)` 作为“父目录项持久”的证明 | **NO**；公开文档未给出该契约 |
| 是否有可落地的替代方案 | **YES**；写入端 flush + `ReplaceFileW` flags=0 + journal + 备份 + 启动门；但仅“可检测、可恢复”，不是绝对断电证明 |
| 生产环境是否可以直接宣称“断电安全” | **NO**；必须标注测试范围与 `NOT VERIFIED` 项 |

## 7. 官方文档索引

| 文档 | URL |
|---|---|
| `FileStream.Flush` | `https://learn.microsoft.com/en-us/dotnet/api/system.io.filestream.flush?view=net-8.0` |
| `FileOptions` | `https://learn.microsoft.com/en-us/dotnet/api/system.io.fileoptions?view=net-8.0` |
| `CreateFileW` | `https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-createfilew` |
| `FlushFileBuffers` | `https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers` |
| `ReplaceFileW` | `https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-replacefilew` |
| `MoveFileExW` | `https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-movefileexw` |
| `MS-FSA 2.1.5.7` | `https://learn.microsoft.com/en-us/openspecs/Windows_protocols/ms-fsa/0de7dc40-9627-437e-a4df-c4696cdc3d02` |
