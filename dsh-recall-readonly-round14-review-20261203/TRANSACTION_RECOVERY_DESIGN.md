# TRANSACTION_RECOVERY_DESIGN（三文件部署事务与恢复设计）

本文件是**设计文档**，不包含可执行脚本，不修改任何生产文件、候选源码、settings、ACL、记忆数据或一键启动入口。所有路径均为提案，未实施。

## 1. 设计目标与硬约束

| 目标 | 设计约束 |
|---|---|
| 三份文件替换可恢复 | 单文件原子替换；三文件不做“整体原子事务”假设 |
| 强杀/断电可识别 | 替换前写持久化意图；恢复时以实际 SHA256 为准 |
| 混合状态可回滚 | 任一份、两份或三份为候选状态均可逐文件恢复 |
| 回滚可重复执行 | 已回基线跳过；候选重试；未知停止 |
| 不盲目覆盖 | 目标哈希不属于基线/候选/已知临时哈希时停止 |
| 备份可用 | 备份必须逐个 SHA256 验证，不以“文件存在”代替可用 |
| 异常捕获不冒充断电恢复 | PowerShell `catch` 只能处理进程内异常，不能代替 journal/启动恢复 |
| 完成后才清日志 | 三份都到目标状态并通过验证，才清除活动 journal |

## 2. 建议目录布局

```text
D:\iT\dsh-deploy-state\
  txn\
    <txid>\
      txn.json                 # 不可变事务元数据：目标、基线、候选、卷、创建时间
      journal.jsonl            # 追加写、逐条 flush 的持久化事务日志
      baseline\                # 三份部署前备份（同卷）
        index.js
        console.html
        local-persona-state.js
      stage\                   # 候选暂存（从固定候选复制并校验）
        index.js
        console.html
        local-persona-state.js
      states\                  # 每份文件的人可读状态快照（可选，不作为唯一依据）
        index.js.json
        console.html.json
        local-persona-state.js.json
      completed\               # 完成后归档 journal 副本（不是活动日志）
```

目标临时文件必须放在目标文件所在目录：

```text
D:\iT\dsh-im-bridge\.__dsh_txn_<txid>_index.js.tmp
D:\iT\dsh-im-bridge\.__dsh_txn_<txid>_console.html.tmp
D:\iT\dsh-im-bridge\.__dsh_txn_<txid>_local-persona-state.js.tmp
```

理由：

1. 目标三文件都在 `D:\iT\dsh-im-bridge`，临时文件与目标同卷、同目录；
2. `ReplaceFile` 的原子替换在同一卷内完成；
3. 不把 `deploy-stage-*` 放在审查根目录再跨目录复制，避免“暂存区同卷但目标替换仍非原子”的旧问题；
4. 备份放 `D:\iT\dsh-deploy-state`，与目标同卷，便于恢复时校验和替换。

## 3. 事务元数据

`txn.json` 在任何替换前一次性写入并 flush，至少包含：

| 字段 | 内容 |
|---|---|
| `schema` | `dsh-deploy-txn/v1` |
| `txid` | 唯一事务 ID（时间戳 + 随机后缀） |
| `phase` | `DEPLOY` 或 `ROLLBACK` |
| `created_at` | ISO 时间 |
| `volume` | `D:\` |
| `files[]` | 每份文件的逻辑名、目标绝对路径、基线字节/SHA256、候选字节/SHA256、备份路径、临时路径 |
| `settings_guard` | `settings.json` 的只读哈希基线（只校验，不替换） |
| `service_guard` | DSH/8787 不在运行的快照要求 |
| `allowed_hashes` | 基线、候选、已知临时哈希的白名单 |

`txn.json` 本身用同目录临时文件 + `ReplaceFile` 原子落盘；若创建失败，整个事务在第一步就停止，不触碰目标文件。

## 4. 每份文件的独立状态

每份文件必须有独立的**替换前、替换中、替换后**状态。状态分两层：

1. **journal 记录**：事实上的持久化状态机；
2. **states/<file>.json**：供人工查看的快照，不能替代 journal，也不能替代实际哈希。

### 4.1 单文件状态机

```text
BASELINE_VERIFIED
  -> BACKUP_VERIFIED
  -> STAGE_VERIFIED
  -> REPLACE_INTENT          （写 journal 并 flush，尚未替换）
  -> TEMP_WRITTEN_VERIFIED   （同目录临时文件已写、已 flush、哈希等于候选）
  -> REPLACE_STARTED         （即将调用原子替换）
  -> TARGET_REPLACED         （原子替换返回成功）
  -> TARGET_VERIFIED         （目标实际 SHA256 = 候选）
  -> COMMITTED               （三份都到目标状态后才允许）
```

回滚时使用另一组状态：

```text
BASELINE_STATE
  -> ROLLBACK_INTENT
  -> ROLLBACK_TEMP_VERIFIED
  -> ROLLBACK_REPLACED
  -> BASELINE_RESTORED
```

### 4.2 每份文件的关键记录

每个文件至少记录：

- `baseline_sha256`：部署前基线；
- `candidate_sha256`：目标候选；
- `backup_path`、`backup_sha256`；
- `temp_path`、`temp_sha256`；
- `pre_replace_target_sha256`；
- `post_replace_target_sha256`；
- `state`；
- `last_error`。

`pre_replace_target_sha256` 必须由实际读取目标文件计算，不能从旧 journal 推断。

## 5. 替换前：基线、备份、暂存

### 5.1 建立三文件基线清单

1. 读取三份生产文件的实际字节和 SHA256；
2. 与 `txn.json` 的基线值逐一比对；
3. 任一不一致：事务停止，不产生备份、不写临时文件、不替换；
4. `settings.json` 只核对 SHA256，不读取正文、不写入事务目录。

### 5.2 三份备份逐一验证

对每份文件：

1. 复制到 `baseline/<name>`；
2. 设置只读标志（作为额外保护，不作为安全边界）；
3. 重新读取备份文件计算 SHA256；
4. 同时验证源文件哈希和备份哈希都等于基线；
5. 任一失败：**立即停止**，保留事务目录和现场，不继续下一份，不触碰目标文件。

“备份存在”不等于“备份可用”；只有备份实际 SHA256 等于基线，才算通过。

### 5.3 候选暂存

1. 从固定候选目录复制到 `stage/<name>`；
2. 验证 `stage` 文件哈希等于候选；
3. 验证候选源本身哈希等于固定值；
4. 任一失败：停止，不替换目标。

## 6. 单文件原子替换

### 6.1 写入临时文件

1. 在目标文件所在目录创建唯一临时文件；
2. 用 `FileStream` 打开，启用 `FileOptions.WriteThrough`；
3. 写入候选字节；
4. 调用 `Flush(true)`，确保文件数据落盘；
5. 关闭句柄；
6. 重新读取临时文件，SHA256 必须等于候选；
7. 若不等于：删除临时文件，记录 `TEMP_WRITTEN_VERIFIED` 失败，停止。

### 6.2 Windows 原子替换

对已存在的目标文件，使用 Windows `ReplaceFileW` 系列语义：

- 源：同目录临时文件；
- 目标：生产文件；
- 备份：事务目录中的唯一备份路径（同一卷）；
- 标志：包含 `REPLACEFILE_WRITE_THROUGH`（若当前平台/API 可用）；
- 替换后重新读取目标 SHA256。

设计原则：

1. `ReplaceFile` 对**单文件**提供原子替换语义；
2. 不把三份文件当成一个原子操作；
3. `MoveFileEx` 仅作为目标不存在时的受控补充，不作为正常路径；
4. 任一单文件替换失败，目标必须仍是替换前状态；若 API 返回不确定，进入恢复分支，以实际哈希判断，不假设成功或失败。

### 6.3 替换后的验证

每份文件替换后：

1. 读取目标文件；
2. 计算 SHA256；
3. 必须等于候选；
4. 记录 `TARGET_REPLACED` 和 `TARGET_VERIFIED`；
5. 若不等：记录 `TARGET_UNKNOWN`，停止后续替换，进入人工/自动恢复判定。

## 7. 持久化事务日志

### 7.1 为什么必须有 journal

三份文件不是整体原子事务。可能出现：

- 只替换了 `local-persona-state.js`；
- 替换了 `local-persona-state.js` 和 `index.js`；
- 三份都替换了但未完成最终验证；
- 回滚只恢复了一份或两份。

没有 journal，下一次启动只能看到“当前哈希组合”，无法知道上次意图、备份路径、哪一份已经验证。`catch` 只在进程内异常时执行；强杀、断电、BSOD 不会执行 `catch`。

### 7.2 Journal 写入规则

1. `journal.jsonl` 追加写；
2. 每条记录写入前先分配单调递增 `seq`；
3. 每条记录用 `FileStream` + `WriteThrough` 写入，并 `Flush(true)`；
4. 记录格式包含 `txid`、`seq`、`event`、`file`、`state`、`hash`、`timestamp`；
5. 任何 journal 写入失败：停止当前动作，不继续替换；
6. journal 不允许“先替换、后补记”；必须是 **intent 先落盘，动作后执行**。

### 7.3 关键事件顺序

每份文件按以下顺序写 journal：

```text
BACKUP_VERIFIED
STAGE_VERIFIED
REPLACE_INTENT
TEMP_WRITTEN_VERIFIED
REPLACE_STARTED
TARGET_REPLACED
TARGET_VERIFIED
```

三份全部 `TARGET_VERIFIED` 后：

```text
ALL_TARGETS_VERIFIED
TXN_COMMITTED
```

只有 `TXN_COMMITTED` 且三份最终验证通过后，才允许清除活动 journal。

## 8. 断电/强杀后的状态识别

恢复时**不信任 journal 的最后一个状态**，而是同时读取：

1. `txn.json` 的目标/候选/备份哈希；
2. `journal.jsonl` 的意图和已知临时路径；
3. 每份目标文件的**实际 SHA256**；
4. 每份备份文件的**实际 SHA256**。

### 8.1 单文件状态映射

| 实际目标 SHA256 | 判定 | 自动动作 |
|---|---|---|
| 等于基线 | `BASELINE` | 无需替换；回滚时跳过 |
| 等于候选 | `CANDIDATE` | 部署可继续验证；回滚需恢复基线 |
| 等于已知临时哈希 | `TEMP_OR_PARTIAL` | 不直接当候选；按 journal/临时文件处理 |
| 其他 | `UNKNOWN` | **停止，人工介入** |
| 文件缺失 | `MISSING` | **停止，人工介入** |
| 重解析点/非普通文件 | `REPARSE` | **停止，人工介入** |

### 8.2 三文件组合

| 组合 | 部署恢复 | 回滚恢复 |
|---|---|---|
| 基线 + 基线 + 基线 | 无需恢复 | 完成，清理 journal |
| 候选 + 候选 + 候选 | 验证三份候选；通过则提交 | 逐份回基线 |
| 候选/基线混合 | 逐份回基线（默认安全方向） | 逐份回基线 |
| 任一 UNKNOWN/MISSING/REPARSE | 停止，人工 | 停止，人工 |
| 备份哈希不符 | 停止，人工 | 停止，人工 |

**默认恢复方向是回基线，不是自动前进到候选。** 只有“三份都已是候选且 journal 明确记录三份都已 `TARGET_VERIFIED`”时，才允许自动完成提交；否则混合状态一律先回基线。这样不会把一次未完成的部署误判为成功。

## 9. 回滚设计

### 9.1 支持混合状态

回滚对每份文件独立判断：

1. 实际 = 基线：跳过，写 `ROLLBACK_SKIP_BASELINE`；
2. 实际 = 候选：验证备份，写 `ROLLBACK_INTENT`，同目录临时文件 + 原子替换回基线；
3. 实际 = UNKNOWN/MISSING/REPARSE：停止，保留现场；
4. 任一备份损坏：停止整个回滚，不继续下一份。

因此支持：

- 一份候选、两份基线；
- 两份候选、一份基线；
- 三份候选；
- 三份基线（幂等完成）。

### 9.2 回滚中断后可重复执行

回滚的每个动作都以实际哈希为入口：

- 已回基线的文件：下次运行直接跳过；
- 仍是候选的文件：下次运行重新执行；
- 替换后但 journal 未记录：下次运行看到基线，跳过；
- journal 已记录但替换未发生：下次运行看到候选，重试。

回滚不依赖“一次性完成”，可以被强杀/断电后重复执行。

### 9.3 未知哈希不覆盖

回滚前对每份目标计算实际 SHA256。只有以下值允许继续：

- 基线；
- 候选；
- 本次事务 journal 明确记录的已知临时哈希（且仅用于清理临时文件，不作为回滚源）。

其他值一律停止，不写目标、不删除目标、不“猜”它属于哪个版本。

## 10. 自动恢复与人工介入

### 10.1 可自动恢复

| 条件 | 动作 |
|---|---|
| 无活动事务，三份都是允许的基线/候选 | 正常启动前置校验通过 |
| 活动部署事务，三份全候选且 journal 完整 | 验证三份，写 `TXN_COMMITTED`，归档 journal |
| 活动部署事务，候选/基线混合，三份备份均验证通过，无未知 | 逐份回基线，验证后归档 |
| 活动回滚事务，候选/基线混合，三份备份均验证通过，无未知 | 逐份回基线，验证后归档 |
| 回滚中断后仍为候选 | 继续逐份回滚 |

### 10.2 必须人工介入

| 条件 | 原因 |
|---|---|
| 任一目标 UNKNOWN / MISSING / REPARSE | 不能判断版本，不能盲目覆盖 |
| 任一备份 SHA256 不符 | 备份不可用；继续会扩大损坏 |
| journal 截断、seq 不连续、txid 冲突 | 事务意图不完整 |
| 多个活动事务同时存在 | 无法确定谁是当前事务 |
| 目标文件被锁定/拒绝访问 | 无法安全替换 |
| ACL/卷/路径预检失败 | 可能写到错误位置 |
| `settings.json` 哈希与基线不符 | 生产配置已漂移，停止部署 |
| 三份全候选但 journal 不完整 | 不能证明三份都经过验证；不自动提交 |

## 11. 事务完成与日志清除

顺序必须是：

1. 三份目标实际 SHA256 全部等于目标状态（部署=候选，回滚=基线）；
2. 写 `ALL_TARGETS_VERIFIED`；
3. 写 `TXN_COMMITTED` 或 `TXN_ROLLED_BACK`；
4. 再次读取三份目标，复核哈希；
5. 只有以上全部通过，才把活动 `journal.jsonl` 移到 `completed/` 或删除；
6. 若第 5 步失败，保留活动 journal；下一次启动看到 `TXN_COMMITTED` 且目标哈希正确时再完成清理。

禁止：

- 在三份验证前写“完成”；
- 以 `catch` 的正常返回代替最终验证；
- 以备份存在代替备份哈希验证；
- 在三份未全部完成时清除 journal。

## 12. 13 项要求对照

| # | 要求 | 设计落点 |
|---:|---|---|
| 1 | 部署前三文件基线清单 | `txn.json` 的 `files[]` + 实际 SHA256 |
| 2 | 三份备份逐一验证 SHA256 | 第 5.2 节；任一失败停止 |
| 3 | 每份文件替换前/中/后持久化状态 | 第 4 节状态机 + journal 事件 |
| 4 | 临时文件与目标同卷 | 第 2 节同目录临时文件 |
| 5 | 单文件 Windows 原子替换 | 第 6 节 `ReplaceFileW` + `WriteThrough` |
| 6 | 三文件非整体原子，必须有 journal | 第 7 节 |
| 7 | 强杀/断电按实际 SHA256 识别 | 第 8 节 |
| 8 | 回滚支持一份/两份/三份混合 | 第 9.1 节 |
| 9 | 回滚中断可重复执行 | 第 9.2 节 |
| 10 | 未知 SHA256 不盲目覆盖 | 第 9.3 节 |
| 11 | 备份损坏停止并保留现场 | 第 5.2、9.1 节 |
| 12 | 完成后验证三份目标 | 第 11 节 |
| 13 | 全部完成并验证后才清日志 | 第 11 节 |

## 13. 设计结论

本设计覆盖强杀、断电、混合状态、回滚重入、未知哈希阻断和备份损坏停止。它明确区分：

- **单文件原子替换**：由 `ReplaceFileW` 保证；
- **三文件事务**：由持久化 journal + 实际哈希恢复保证，不假设整体原子；
- **自动恢复**：只在已知哈希、备份可用、journal 完整时执行；
- **人工介入**：未知/缺失/重解析/备份损坏/日志损坏时停止并保留现场。

**本设计仍只是方案，未写脚本、未修改代码、未部署。**
