# STARTUP_RECOVERY_SECURITY_GATE（一键启动恢复门安全设计）

## 0. 结论先行

| 项目 | 结论 |
|---|---|
| 建议插入位置 | `D:\iT\launcher\launcher.ps1` 第 210 行之后、第 212 行之前 |
| 当前第 210 行 | `# ★ 双击=重启 补丁结束` |
| 当前第 212 行 | `Add-Type -TypeDefinition @'` |
| 是否修改现有 `launcher.ps1` | **否**；本阶段只设计 |
| 是否拆分一键启动流程 | **否**；恢复门内联执行，不新增快捷方式/不新增用户确认 |
| 是否在失败时启动 NapCat / panel / 8787 / DSH | **否**；任何门禁失败都 `exit`，不进入后续启动 |
| 是否验证事务目录 ACL | **是（设计）** |
| 是否验证 Owner/DACL/重解析点 | **是（设计）** |
| 是否核对 journal/备份/候选暂存哈希 | **是（设计）** |
| 事务目录被普通账户修改时是否停止 | **是（设计）** |
| journal 损坏是否停止 | **是（设计）** |
| 恢复失败是否停止 | **是（设计）** |
| 是否已实现/已测试 | **NO**；设计条件，不是运行事实 |

## 1. 接入点与上下文

### 1.1 当前 launcher 结构（只读）

```text
200:             Write-Log ('[错误] 旧 DSH 主进程没退干净...')
201:             exit 2
202:         }
203:
204:         Write-Log '旧实例已清空，继续正常启动'
205:         Start-Sleep -Milliseconds 800
206:     }
207: } catch {
208:     Write-Log ('[警告] 双击重启清场环节异常，按原流程继续：{0}' -f $_.Exception.Message)
209: }
210: # ★ 双击=重启 补丁结束
211:
212: Add-Type -TypeDefinition @'
```

### 1.2 插入点

```text
210: # ★ 双击=重启 补丁结束
     <-- 恢复门在这里，内联执行
212: Add-Type -TypeDefinition @'
```

**为什么是这里：**

- 旧实例清场已完成；
- `Add-Type` / Job / NapCat / panel / DSH 尚未开始；
- 恢复门失败可以直接 `exit`，不会留下半启动状态；
- 不改变现有一键启动流程顺序；
- 不需要新增外部快捷方式或拆分脚本。

### 1.3 启动门的前置条件

- launcher 已自提权到管理员（当前行为）；
- `D:\iT\dsh-deploy-state` 已由部署流程创建并完成 ACL 初始化；
- `ACTIVE.json` / `txn-<id>` 结构存在或明确为空；
- 若事务根不存在，门禁按“未初始化”失败，不自动创建。

> 当前生产尚未创建事务目录；因此该门禁在当前状态下不会通过。它是“部署后启用”的门，不是本阶段可运行的门。

## 2. 门禁总体流程

```text
[1] 解析路径/环境
[2] 校验祖先路径（D:\iT 非重解析、受保护、无 AU Delete）
[3] 校验事务根 ACL / Owner / 重解析
[4] 读取 ACTIVE.json
[5] 若无活动事务：校验目标均为基线 -> 允许；否则停止
[6] 若有活动事务：校验 txn.json / ACTIVE 指向 / 哈希
[7] 校验 journal 链
[8] 校验 baseline / stage 哈希
[9] 分类三份目标实际哈希
[10] 需要回滚：逐文件恢复 + 验证 + journal
[11] 恢复完成/已提交：允许启动
[12] 任一失败：记录 + exit 90，不启动任何服务
```

## 3. 路径与 ACL 校验

### 3.1 祖先路径

| 检查 | 通过条件 | 失败动作 |
|---|---|---|
| `D:\` 存在 | 是 | `GATE_PATH_FAILED` |
| `D:\iT` 存在且是目录 | 是 | `GATE_PATH_FAILED` |
| `D:\iT` 不是重解析点 | `Attributes` 不含 `ReparsePoint` | `GATE_REPARSE_FAILED` |
| `D:\iT` 受保护 | `AreAccessRulesProtected=true`（若采用窄修复） | `GATE_ANCESTOR_ACL` |
| `D:\iT` 对 AU 无 Delete | DACL 中 AU 无 `Delete` / `DeleteSubdirectoriesAndFiles` 作用于目录自身 | `GATE_ANCESTOR_ACL` |
| `D:\iT` 路径规范 | `GetFinalPathNameByHandle` 等于 `D:\iT`（大小写不敏感） | `GATE_PATH_FAILED` |

> 如果不采用 `D:\iT` 窄修复，AU 仍可改名/删除 `D:\iT`；门禁应失败，不能假装通过。是否接受这个残余风险，必须在部署审批中明确。

### 3.2 事务根

对 `D:\iT\dsh-deploy-state`：

| 检查 | 通过条件 | 失败码 |
|---|---|---|
| 存在且是目录 | 是 | `GATE_TXN_ROOT_MISSING` |
| 不是重解析点 | 是 | `GATE_REPARSE_FAILED` |
| Owner | `BUILTIN\Administrators` / `NT AUTHORITY\SYSTEM` / `DEPLOY` | `GATE_OWNER_FAILED` |
| DACL protected | `AreAccessRulesProtected=true` | `GATE_ACL_FAILED` |
| DACL canonical | `AreAccessRulesCanonical=true` | `GATE_ACL_FAILED` |
| 无 Deny ACE | 是 | `GATE_ACL_FAILED` |
| BA/SYSTEM | 至少各有 FullControl | `GATE_ACL_FAILED` |
| AU/BU/Everyone/Anonymous/INTERACTIVE | 无写/删/改权限 ACE | `GATE_ACL_FAILED` |
| DEPLOY（若存在） | 权限不超过设计表 | `GATE_ACL_FAILED` |
| 子项 | 逐个递归检查；无重解析；Owner 可信；无 AU/BU 写/删 | `GATE_CHILD_ACL_FAILED` |

### 3.3 “普通账户修改”检测

门禁认为“事务目录被普通账户修改”包括：

1. `AreAccessRulesProtected` 从 true 变 false；
2. 出现 AU / BU / Everyone / Anonymous / INTERACTIVE 的写/删/改 ACE；
3. Owner 变成普通用户/组；
4. 子项 DACL 不再继承自 protected 根，且不是显式的更窄 ACL；
5. 出现重解析点（junction/symlink）；
6. `ACTIVE.json` / `txn.json` / `journal.jsonl` / baseline / stage 哈希与预期不符；
7. 出现未知文件/未知目录（在白名单之外）。

命中任一项：**停止，不自动“修复 ACL”，不启动服务**。记录现场，人工介入。

## 4. 事务元数据校验

### 4.1 目录布局

```text
D:\iT\dsh-deploy-state\
  ACTIVE.json                 # 原子指针：txid / txn_sha256 / state
  txn-<txid>\
    txn.json                  # 不可变事务元数据
    journal\
      journal.jsonl           # 追加写 + 链式哈希
    baseline\                 # 三份部署前备份
      index.js
      console.html
      local-persona-state.js
    stage\                    # 三份候选暂存
      index.js
      console.html
      local-persona-state.js
    anchors\
      gate.json               # 可选：门禁配置/固定候选哈希
```

### 4.2 `ACTIVE.json`

字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| `schema` | string | `dsh-deploy-gate/v1` |
| `state` | string | `IDLE` / `ACTIVE` / `RECOVERING` / `CLEAN` |
| `txid` | string | 当前事务 ID；`IDLE` 时为空 |
| `txn_sha256` | string | `txn.json` 的 SHA256；`IDLE` 时为空 |
| `updated_at` | string | ISO 时间 |
| `writer` | string | 写入者身份（`DEPLOY`/`BA`） |

校验：

- JSON 必须可解析，无重复键；
- `state=ACTIVE` 时 `txid`/`txn_sha256` 非空；
- `state=IDLE` 时 `txid` 为空；
- 不允许 `state=UNKNOWN`；
- 文件 ACL/Owner 必须符合事务根设计；
- 与实际 `txn-<txid>` / `txn.json` 一致。

### 4.3 `txn.json`

至少字段：

| 字段 | 说明 |
|---|---|
| `schema` | `dsh-deploy-txn/v1` |
| `txid` | 与目录/ACTIVE 一致 |
| `phase` | `DEPLOY` / `ROLLBACK` |
| `created_at` | ISO 时间 |
| `volume` | `D:\` |
| `files[]` | 三份目标：`name`、`target_path`、`baseline_path`、`baseline_bytes`、`baseline_sha256`、`candidate_path`、`candidate_bytes`、`candidate_sha256`、`backup_path` |
| `journal_anchor` | journal 第一条记录的 `record_hash` |
| `target_acl_fingerprint` | 目标 ACL SDDL 的 SHA256（可选） |
| `tool_version` | 部署工具版本 |

校验：

- 文件列表必须恰好三份，路径必须等于：
  - `D:\iT\dsh-im-bridge\index.js`
  - `D:\iT\dsh-im-bridge\console.html`
  - `D:\iT\dsh-im-bridge\local-persona-state.js`
- 不允许路径穿越、UNC、备用数据流、尾随空格/点；
- 所有哈希必须 64 位十六进制大写；
- bytes 必须与哈希对应文件实际大小一致；
- `txn.json` 的 SHA256 必须等于 `ACTIVE.json.txn_sha256`；
- `txn.json` 不可变：门禁只读；若需要修正，必须新建事务，不得原地改。

## 5. Journal 校验

### 5.1 记录格式

每行一个 JSON 对象：

```json
{
  "schema": "dsh-deploy-journal/v1",
  "txid": "20261203T...",
  "seq": 1,
  "event": "TEMP_VERIFIED",
  "file": "index.js",
  "state": "TEMP_READY",
  "hash": "AFF1...",
  "timestamp": "2026-12-03T...",
  "prev_hash": "0000...0000",
  "record_hash": "..."
}
```

### 5.2 链式哈希

定义：

```text
payload = canonical_json({
  schema, txid, seq, event, file, state, hash, timestamp, prev_hash
})
record_hash = SHA256(UTF8(prev_hash + "\n" + payload))
```

规则：

- `seq` 从 1 开始，严格 `+1`；
- 第一条 `prev_hash` 必须是 64 个 `0`；
- 后续 `prev_hash` 必须等于上一条 `record_hash`；
- `txn.journal_anchor` 必须等于第一条 `record_hash`；
- 每条 `record_hash` 必须可按上式重算；
- 不允许空行、重复键、非 UTF-8、超长行；
- 尾部只允许“最后一行完整”或“没有尾部”；**出现截断行即失败**，不忽略、不猜测。

### 5.3 事件白名单

| 事件 | 含义 |
|---|---|
| `TXN_CREATED` | 事务创建 |
| `BASELINE_VERIFIED` | 基线备份已验证 |
| `STAGE_VERIFIED` | 候选暂存已验证 |
| `TEMP_VERIFIED` | 同目录临时文件已验证 |
| `REPLACE_INTENT` | 即将替换 |
| `TARGET_VERIFIED` | 目标实际哈希等于候选 |
| `TARGET_NOT_APPLIED` | 目标仍是基线 |
| `TARGET_UNKNOWN` | 目标哈希未知 |
| `COMMITTED` | 三份都到候选并验证 |
| `ROLLBACK_INTENT` | 即将回滚 |
| `ROLLBACK_VERIFIED` | 某份已回到基线 |
| `ROLLED_BACK` | 三份都回到基线 |
| `RECOVERY_FAILED` | 恢复失败 |
| `ABORTED` | 人工/脚本中止 |
| `TXN_ARCHIVED` | 事务归档 |

不允许未知事件。事件与 `file`/`state` 的组合必须符合状态机；例如 `COMMITTED` 前必须三份都有 `TARGET_VERIFIED`。

### 5.4 损坏处理

| 损坏 | 动作 |
|---|---|
| 空 journal 但 `ACTIVE` 指向活动事务 | `GATE_JOURNAL_CORRUPT`，停止 |
| 最后一行截断 | `GATE_JOURNAL_CORRUPT`，停止；保留现场 |
| seq 跳号/重复 | `GATE_JOURNAL_CORRUPT`，停止 |
| prev_hash 不匹配 | `GATE_JOURNAL_CORRUPT`，停止 |
| record_hash 不匹配 | `GATE_JOURNAL_CORRUPT`，停止 |
| txid 不匹配 | `GATE_JOURNAL_CORRUPT`，停止 |
| 未知事件 | `GATE_JOURNAL_CORRUPT`，停止 |
| 文件大小在读取期间变化 | 重新读取；仍变化则停止 |

## 6. 备份 / 候选暂存校验

### 6.1 备份

对每份 `baseline_path`：

- 存在，普通文件；
- 不是重解析点；
- 字节数 = `baseline_bytes`；
- SHA256 = `baseline_sha256`；
- ACL/Owner 符合事务目录设计；
- 如果备份文件被标记只读，仍可读取；
- 任一失败：`GATE_BACKUP_CORRUPT`，停止；不尝试“猜”备份。

### 6.2 候选暂存

对每份 `candidate_path`：

- 存在，普通文件；
- 不是重解析点；
- 字节数 = `candidate_bytes`；
- SHA256 = `candidate_sha256`；
- 与固定候选哈希一致：
  - `index.js` = `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862`
  - `console.html` = `25175210BE548DB24E816E3DAEB9A54436BA208A4CCC5CC3B39AD6B949001B88`
  - `local-persona-state.js` = `D92A76866DAE624AF5585A997A18990935BF0C90F1D8B3976F0E46B35E7BCD43`
- 任一失败：`GATE_STAGE_CORRUPT`，停止。

> 三份候选哈希来自第十四阶段基线；如果后续候选变更，必须新建事务并更新 `txn.json`，不能在旧事务里改 stage。

## 7. 目标状态分类

对每份生产目标计算实际 SHA256：

| 实际哈希 | 分类 | 自动动作 |
|---|---|---|
| 等于 `baseline_sha256` | `BASELINE` | 部署可继续；回滚跳过 |
| 等于 `candidate_sha256` | `CANDIDATE` | 若未 `COMMITTED`，回滚；若已 `COMMITTED`，允许 |
| 等于已知临时哈希（journal 记录） | `TEMP_OR_PARTIAL` | 不直接当候选；按 journal/临时文件处理 |
| 其他 | `UNKNOWN` | `GATE_TARGET_UNKNOWN`，停止，人工介入 |
| 缺失 | `MISSING` | `GATE_TARGET_UNKNOWN`，停止，人工介入 |

### 7.1 状态组合决策

| 三份状态 | journal 状态 | 动作 |
|---|---|---|
| 全 BASELINE | 无活动事务 / `ROLLED_BACK` | 允许启动 |
| 全 BASELINE | `ACTIVE` / `REPLACE_INTENT` 等 | 清理/归档活动事务；允许（需记录） |
| 全 CANDIDATE | `COMMITTED` | 允许启动 |
| 全 CANDIDATE | 未 `COMMITTED` | **回滚到基线**；不得直接当成功 |
| 部分 CANDIDATE / 部分 BASELINE | 任意 | **逐文件回滚到基线** |
| 任一 UNKNOWN/MISSING | 任意 | **停止**；不自动覆盖 |
| 全 BASELINE | `COMMITTED` | **不一致，停止** |
| 全 CANDIDATE | `ROLLED_BACK` | **不一致，停止** |

**原则：没有完整 `COMMITTED` 就不承认候选状态为成功；默认回滚，而不是默认前进。**

## 8. 恢复流程

### 8.1 回滚单文件

1. 目标已是基线：跳过；
2. 目标是候选：用 `ReplaceFileW(target, baseline_copy, recovery_backup, 0, ...)` 恢复；
   - `baseline_copy` 来自事务目录 `baseline\`；
   - `recovery_backup` 保存当前候选，便于审计；
   - 不传 `REPLACEFILE_WRITE_THROUGH`；
   - 不使用 `IGNORE_ACL_ERRORS`；
3. 恢复后重新读取目标 SHA256，必须等于基线；
4. 追加 `ROLLBACK_VERIFIED` + `Flush(true)`；
5. 失败：追加 `RECOVERY_FAILED`，停止，不启动服务。

### 8.2 三份完成

- 三份都等于基线；
- journal 追加 `ROLLED_BACK` + `Flush(true)`；
- `ACTIVE.json` 更新为 `CLEAN` 或移入归档（原子替换，flags=0）；
- 保留 journal/backup/stage 作为审计证据，不立即删除；
- 允许启动。

### 8.3 已提交

- 三份都等于候选；
- journal 最后有 `COMMITTED`；
- 不写生产文件；
- 允许启动；
- 可选：追加 `STARTUP_VERIFIED` 到独立 `audit\startup.jsonl`，不修改活动 journal。

### 8.4 恢复失败

任何一步失败：

- 记录 `RECOVERY_FAILED`（如果 journal 仍可写）；
- 写 launcher 日志（不把敏感内容写入）；
- 显示最小错误提示；
- `exit 90`；
- 不启动 NapCat、panel、8787、DSH；
- 不自动重试超过 1 次；不自动“跳过”恢复。

## 9. 启动门伪代码

> 仅设计示意，不是生产代码；本阶段不写入 `launcher.ps1`。

```powershell
function Invoke-DshRecoveryGate {
    $ErrorActionPreference = 'Stop'
    $root = 'D:\iT\dsh-deploy-state'

    # 1. 路径/祖先
    Assert-PathAndAncestors

    # 2. 事务根 ACL
    Assert-ProtectedAcl -Path $root -TrustedOwners @('BUILTIN\Administrators','NT AUTHORITY\SYSTEM')
    Assert-NoBroadWriteAcl -Path $root -Principals @('NT AUTHORITY\Authenticated Users','BUILTIN\Users','Everyone','NT AUTHORITY\ANONYMOUS LOGON')
    Assert-NoReparseRecursive -Path $root

    # 3. ACTIVE
    $active = Read-JsonStrict (Join-Path $root 'ACTIVE.json')
    if (-not $active) {
        Assert-TargetsAllBaseline
        return
    }

    # 4. txn
    $txnDir = Join-Path $root ("txn-" + $active.txid)
    Assert-Exists $txnDir
    $txn = Read-JsonStrict (Join-Path $txnDir 'txn.json')
    Assert-TxnSchema $txn
    Assert-HashEquals (Join-Path $txnDir 'txn.json') $active.txn_sha256

    # 5. journal
    $journal = Read-JournalChain (Join-Path $txnDir 'journal\journal.jsonl') $txn.journal_anchor

    # 6. baseline/stage
    Assert-Backups $txn
    Assert-Stage $txn

    # 7. targets
    $states = Get-TargetStates $txn
    if ($states -contains 'UNKNOWN' -or $states -contains 'MISSING') { throw 'GATE_TARGET_UNKNOWN' }

    # 8. recover/allow
    if ($states -all 'BASELINE') { Complete-Archive; return }
    if ($states -all 'CANDIDATE' -and $journal.HasCommitted) { return }
    Invoke-Rollback $txn $journal
    Assert-TargetsAllBaseline
}
```

## 10. 失败码与行为

| 失败码 | 含义 | 服务是否启动 |
|---|---|---|
| `GATE_PATH_FAILED` | 路径不存在/规范路径不对 | 否 |
| `GATE_REPARSE_FAILED` | 路径/子项是重解析点 | 否 |
| `GATE_ANCESTOR_ACL` | `D:\iT` 未受保护/AU 可删 | 否 |
| `GATE_TXN_ROOT_MISSING` | 事务根不存在（未初始化） | 否 |
| `GATE_OWNER_FAILED` | Owner 不是可信主体 | 否 |
| `GATE_ACL_FAILED` | DACL 未保护/有 Deny/缺 Admin/有 AU 写 | 否 |
| `GATE_CHILD_ACL_FAILED` | 子项 ACL/owner 异常 | 否 |
| `GATE_ACTIVE_CORRUPT` | `ACTIVE.json` 损坏/不一致 | 否 |
| `GATE_TXN_CORRUPT` | `txn.json` 损坏/哈希不符 | 否 |
| `GATE_JOURNAL_CORRUPT` | journal 链/格式损坏 | 否 |
| `GATE_BACKUP_CORRUPT` | 备份缺失/哈希不符 | 否 |
| `GATE_STAGE_CORRUPT` | 暂存缺失/哈希不符 | 否 |
| `GATE_TARGET_UNKNOWN` | 目标未知/缺失 | 否 |
| `GATE_RECOVERY_FAILED` | 回滚失败 | 否 |
| `GATE_INTERNAL_ERROR` | 未捕获异常 | 否 |

**输出：**

- 写 launcher 日志：时间、失败码、路径、哈希（不写 settings 正文、不写记忆/会话）；
- 显示简短错误提示；
- `exit 90`；
- 不调用 NapCat/panel/8787/DSH 启动代码。

## 11. 不修改现有 launcher

| 项目 | 当前值 | 本阶段 |
|---|---|---|
| `D:\iT\launcher\launcher.ps1` | 22,127 B / `E71EFFCFCAACC7E07293E9D6884F78AD9CD9870B994D90D9691CD1FCED7F3882` | **未改** |
| `启动iT.vbs` | 510 B / `0FB0BEFBBD48BA37549F4C152E888F16640005C02B2E411C53D8DFFFA7FADB76` | **未改** |
| `launcher.json` | 1,279 B / `E0369098691030D708AE3B5AAD2776D06D3BA2B0B5D3AADFB0EE0E3839ABFE79` | **未改** |
| `生成一键启动快捷方式.ps1` | 5,544 B / `3B0694CEDD095A1A99B6DA2B42197C51732E5B5C9698B189371FD0DFF15E285C` | **未改** |

## 12. 门禁设计结论

| 项目 | 结论 |
|---|---|
| 插入点是否正确 | **YES**：210 后、212 前 |
| 是否拆分一键启动 | **NO** |
| 是否验证事务目录 ACL | **YES（设计）** |
| 是否验证 Owner/DACL/重解析点 | **YES（设计）** |
| 是否核对 journal/备份/候选哈希 | **YES（设计）** |
| 是否在普通账户修改时停止 | **YES（设计）** |
| 是否在 journal 损坏时停止 | **YES（设计）** |
| 是否在恢复失败时停止 | **YES（设计）** |
| 是否阻止 NapCat/panel/8787/DSH | **YES（设计）** |
| 是否已实现 | **NO** |
| 是否已测试 | **NO / NOT VERIFIED** |
| 是否可直接上线 | **NO** |
