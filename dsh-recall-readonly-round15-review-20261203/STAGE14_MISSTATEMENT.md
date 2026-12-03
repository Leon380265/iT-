# STAGE14_MISSTATEMENT（第十四阶段 REPLACEFILE_WRITE_THROUGH 表述修正记录）

## 0. 目的

记录第十四阶段 `TRANSACTION_RECOVERY_DESIGN.md` 中一处与微软官方文档冲突的表述，并说明第十五阶段如何覆盖它。

**本阶段不改写第十四阶段文件**；第十四阶段目录仍作为历史证据保留。

## 1. 原文

| 项 | 值 |
|---|---|
| 文件 | `D:\iT\dsh-recall-readonly-round14-review-20261203\TRANSACTION_RECOVERY_DESIGN.md` |
| 行 | `167` |
| 原文 | `- 标志：包含 REPLACEFILE_WRITE_THROUGH（若当前平台/API 可用）；` |
| 上下文 | 第 6.2 节“Windows 原子替换” |

## 2. 官方事实

微软 `ReplaceFileW` 参数表：

| 标志 | 值 | 官方含义 |
|---|---:|---|
| `REPLACEFILE_WRITE_THROUGH` | `0x00000001` | **“This value is not supported.”** |

来源：`https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-replacefilew`

## 3. 为什么错

1. 它不是“平台可能不支持”，而是官方明确 **not supported**；
2. 它不能作为断电持久性保障；
3. 它会让实现者误以为“传标志即可写穿”，从而放松 journal、备份和启动门；
4. `ReplaceFileW` 不接受调用方的 `FILE_FLAG_WRITE_THROUGH`，内部句柄缓存策略不可控。

## 4. 修正

| 原表述 | 修正表述 |
|---|---|
| `ReplaceFileW` + `REPLACEFILE_WRITE_THROUGH` | `ReplaceFileW` flags=0；临时文件 `FileOptions.WriteThrough` + `Flush(true)`；journal + 备份 + 启动门 |
| “单文件原子替换由 ReplaceFileW 保证” | “正常进程语义下的单文件发布；断电目录项持久性不保证” |
| “若平台/API 可用” | **删除；不要保留这个条件句** |

## 5. 对第十四阶段的影响

| 项目 | 影响 |
|---|---|
| 单文件替换语义 | 仍可用 `ReplaceFileW`，但 flags=0 |
| 三文件事务 | 仍不假设整体原子；journal 仍是核心 |
| 断电恢复 | 继续按实际 SHA256；不得宣称绝对安全 |
| ACL 保留 | 不使用 `IGNORE_ACL_ERRORS` / `IGNORE_MERGE_ERRORS` |
| 第十四阶段文件 | 不改；第十五阶段 `REPLACEFILE_DURABILITY_AUDIT.md` 作为覆盖说明 |

## 6. 结论

**第十四阶段该行是错误表述；第十五阶段已修正并在新文档中覆盖。后续实现以第十五阶段为准。**
