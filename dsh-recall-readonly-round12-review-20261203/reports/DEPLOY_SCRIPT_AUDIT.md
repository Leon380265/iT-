# DEPLOY_SCRIPT_AUDIT（部署与回滚脚本静态审查）

## 0. 审查边界

- 审查对象：
  - `D:\iT\dsh-recall-readonly-predeploy-round11-20261203\scripts\DEPLOY.ps1`，192 行，SHA256 `C4ED47549F1D951F123F9E5EC73A84358A37109BE7B2581D0654DBECFB5101DB`
  - `D:\iT\dsh-recall-readonly-predeploy-round11-20261203\scripts\ROLLBACK.ps1`，131 行，SHA256 `7F16E853BACA8CDB528D519E2C72A513462DA2E44F8C58EF9EF2955428D64FCE`
- 方式：只读源码、PowerShell Parser 语法检查、静态字符串检索；**未执行任何脚本**。
- Parser 语法错误：两脚本均为 0。
- 静态扫描原始证据：`evidence/SCRIPT_STATIC_SCAN.txt`。
- 第十一阶段 Parser 结果：`evidence/SCRIPT_PARSE_CHECK_round11.csv`。

## 1. 逐项结论

| # | 审查项 | 结论 | 行号与证据 | 说明 |
|---:|---|---|---|---|
| 1 | 是否检查 DSH 仍在运行，并在运行时拒绝替换 | **PASS** | `DEPLOY.ps1:33-50,81`；`ROLLBACK.ps1:27-44,71` | 按 `DeepSeek Harness.exe` + `D:\iT\dsh-home\profiles\desktop` 命令行匹配进程，并检查 `55003/54998/19483` 监听；有进程或端口即 throw。`8787` 不在检查列表，但当前 `8787` 不是 DSH 宿主进程。 |
| 2 | 替换前是否检查三份生产文件原始 SHA256 | **PASS** | `DEPLOY.ps1:83-86`；`expectedProd*` 在 `64-67` | 三份生产文件 + `settings.json` 基线哈希；不一致即 throw。 |
| 3 | 替换前是否验证三份候选 SHA256 | **PASS** | `DEPLOY.ps1:87-89`；暂存校验 `156-161` | 候选源哈希先验，再复制到 `deploy-stage-*` 后再次校验。 |
| 4 | 是否先完成三份备份并验证备份哈希 | **PASS** | `DEPLOY.ps1:112-124,150-154` | `Backup-And-Verify` 复制、设只读、源/备份哈希均比对；三份备份完成后写 `BACKUP_MANIFEST.csv`。未做 `fsync`/落盘刷新，见第 7 项。 |
| 5 | 每个文件是否通过同目录临时文件及原子替换完成 | **FAIL** | `DEPLOY.ps1:164,168,172`；`ROLLBACK.ps1:117,120,123` | 三处生产替换均为直接 `Copy-Item -Destination <生产文件> -Force`。`stageDir` 位于 `D:\iT\...\deploy-stage-*`，不是生产目录内的临时文件；脚本中没有 `Move-Item`、`Rename-Item`、`[IO.File]::Replace`、`File.Replace`。因此不是“同目录临时文件 + 原子替换”。 |
| 6 | 第一份成功、第二/第三份失败时，是否自动恢复已替换文件 | **PASS（有 caveat）** | `DEPLOY.ps1:181-190`；`Restore-FromBackup:126-147` | catch 会按 local、index、console 三份从备份恢复，并校验基线哈希。若恢复本身失败，脚本 `exit 2` 并保留现场；恢复不是事务，可能中途失败。 |
| 7 | 脚本中途崩溃或系统断电，是否能识别部分成功状态 | **FAIL** | 静态扫描：`transaction`、`journal`、`resume`、`FileStream`、`Flush`、`fsync` 均 **NOMATCH**；脚本无启动恢复入口 | 没有持久化事务日志、没有启动时扫描“部署中”状态、没有写盘刷新。`catch` 只在 PowerShell 异常时执行；进程被强杀、断电或宿主崩溃时不会执行，无法自动识别“一份/两份已替换”。 |
| 8 | 回滚是否检查当前文件哈希，避免覆盖部署后未知修改 | **PASS** | `ROLLBACK.ps1:97-114` | 读取当前三文件哈希；只接受“完整候选三文件”或“完整原始基线”。混合/未知状态直接 throw，不盲目覆盖。 |
| 9 | 回滚是否能处理只替换成功一份或两份的部分部署状态 | **FAIL** | `ROLLBACK.ps1:101-114` | `allCandidate` 要求三份全部候选；`allBaseline` 要求三份全部基线；两者都不满足即 throw。部分部署状态被拒绝，但没有“逐文件恢复到基线”的路径。 |
| 10 | ACL 是否可能阻止备份、临时文件创建、替换或回滚 | **NOT VERIFIED** | `DEPLOY.ps1:26-31` 仅检查 `IsReadOnly`；两脚本 `Get-Acl`/`Set-Acl`/`icacls` 均 **NOMATCH** | 没有显式 ACL 预检。当前 ACL 下部署账户可写、可建目录（见 `ACL_INHERITANCE_AUDIT.md`）；若未来收紧 ACL 或改用非管理员账户，`Copy-Item`/`New-Item` 可能在备份、暂存、替换或恢复阶段失败。失败后 catch 也可能因 ACL 无法恢复，最终 `exit 2`。 |
| 11 | 是否存在覆盖错误文件、路径逃逸或误操作其他插件目录的风险 | **NOT VERIFIED** | 硬编码路径 `DEPLOY.ps1:52-62`、`ROLLBACK.ps1:46-52,88-90`；`LinkType`/`ReparsePoint` 均 **NOMATCH** | 当前三份目标与插件目录均不是 symlink/junction（`Get-Item` 无 `LinkType`/`Target`），路径为固定绝对路径，无 `.`/`..`/通配符；当前无误覆盖证据。但脚本没有重解析点检查；若未来目标目录/文件被替换为 junction/symlink，`Copy-Item` 可能跟随到非预期位置。`ROLLBACK.ps1 -BackupDir` 又允许调用者指定备份目录，虽有基线哈希约束，仍应增加路径/重解析点校验。 |

## 2. 关键静态事实

### 2.1 `DEPLOY.ps1`

- 默认拒绝执行：`75-78`；必须显式 `-ConfirmProductionDeployment`。
- 删除/启停：`Start-Process`、`Stop-Process`、`Start-Service`、`Stop-Service`、`Restart-Service` 均 **NOMATCH**；脚本不启停服务。
- 直接覆盖：`164`、`168`、`172`。
- 暂存复制：`156-158`；暂存目录 `98`，位于审查根目录，不在生产目录。
- 自动恢复：`181-190`；恢复函数 `126-147`。
- 没有 `Move-Item`/`Rename-Item`/`Replace`/`FileStream`/`Flush`/`fsync`/`transaction`/`journal`/`resume`。
- 没有 `Get-Acl`/`Set-Acl`/`icacls`/`robocopy`。

### 2.2 `ROLLBACK.ps1`

- 默认拒绝执行：`65-68`。
- 当前哈希门控：`97-114`。
- 三份直接覆盖：`117`、`120`、`123`。
- 没有 catch；回滚中途失败不会自动恢复已复制的文件。
- 没有 `Move-Item`/`Rename-Item`/`Replace`/`FileStream`/`Flush`/`fsync`/`transaction`/`journal`/`resume`。
- 没有 `Get-Acl`/`Set-Acl`/`icacls`/`robocopy`。
- 没有 `LinkType`/`ReparsePoint` 检查。

## 3. 失败链分析

### 3.1 部署异常（可捕获）

```text
备份三份 -> 校验备份 -> 暂存三份 -> 校验暂存
-> Copy-Item local
-> Assert local
-> Copy-Item index
-> Assert index
-> Copy-Item console
-> Assert console
-> settings 校验
```

若其中任一 PowerShell 语句 throw，`catch` 调用 `Restore-FromBackup`。三份备份都已经在 try 开头完成，因此正常情况下可恢复三份。恢复函数自身若在第二/第三份时 throw，脚本 `exit 2`，可能留下“部分恢复”状态；没有第二次自动恢复。

### 3.2 部署进程被强杀/断电（不可捕获）

`Copy-Item` 覆盖不是原子操作；在三份替换之间没有事务日志或“部署中”标记。若在第一份后断电：

- 生产目录可能已经是“候选 local + 旧 index + 旧 console”的混合状态；
- `DEPLOY.ps1` 下次启动没有“检测到上次未完成部署”的入口；
- `ROLLBACK.ps1` 会因 `allCandidate=false` 且 `allBaseline=false` 直接拒绝；
- 需要人工按备份恢复，脚本本身不自动处理。

### 3.3 回滚部分状态

`ROLLBACK.ps1` 只接受完整候选或完整基线；如果生产是“候选 local + 旧 index + 旧 console”，脚本拒绝。该设计能防止覆盖未知修改，但不能自动完成“逐文件恢复到基线”。

## 4. 本项结论

**C. 部署脚本及回滚安全性：FAIL。**

- 通过项：DSH 运行检查、生产/候选哈希基线、三份备份校验、异常 catch 自动恢复、回滚前的完整状态门控。
- 失败项：非原子替换；断电/强杀无部分成功识别；部分部署状态无法回滚。
- 未验证项：ACL 阻塞、重解析点/路径逃逸；当前路径无链接，但脚本无防御。

在任何重新审查或部署审批前，至少需要：

1. 同目录临时文件 + 原子替换（并验证替换前后的哈希）；
2. 持久化事务日志/部署状态标记 + 启动恢复；
3. 回滚支持“逐文件恢复到基线”，或明确要求人工按备份恢复；
4. 显式 ACL 预检与 reparse point 检查；
5. 以上改动后重新做静态审查与隔离测试。

本阶段未执行任何脚本，以上均为静态结论。
