# 回滚方案

## 1. 回滚目标

恢复到部署前的生产基线：

| 文件 | 字节 | SHA256 |
|---|---:|---|
| `D:\iT\dsh-im-bridge\index.js` | 978,578 | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` |
| `D:\iT\dsh-im-bridge\console.html` | 615,903 | `EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126` |

`settings.json` 不在部署/回滚变更范围；其基线为 12,868 B / `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B`，仅作证据。

## 2. 备份目录与方式

### 2.1 预部署固定快照

`D:\iT\dsh-recall-readonly-predeploy-20261203\production-snapshot`

- 三份文件已设置 ReadOnly。
- 模拟恢复到 `restore-test` 后，三文件字节和 SHA256 全部一致。
- 该快照是最后兜底，不直接用于日常回滚，除非部署时备份损坏。

### 2.2 部署时自动备份

未来 `DEPLOY.ps1` 在替换前创建：

`D:\iT\dsh-recall-readonly-predeploy-20261203\deployment-backup-<UTC+8时间戳>`

备份内容：

- `index.js`
- `console.html`
- `BACKUP_MANIFEST.csv`（源路径、字节、SHA256、备份 SHA256、时间）

脚本在写入前必须校验备份哈希与源文件一致；不一致直接失败，不替换生产。

## 3. 回滚触发条件

满足任一条即触发：

1. DSH 重启后插件加载失败、启动报错或 console 无法打开。
2. `/im-bridge/features` 未认证请求不是 401/403，或已登录桌面端无法读取 features。
3. memory-hub snapshot/search/consolidate/forget/clear 出现结构错误、空列表误判或写后刷新失败。
4. 候选 `index.js` 或 `console.html` 的部署后哈希与候选固定值不一致。
5. 服务出现无法在 10 分钟内定位的异常，且影响正常聊天/面板。
6. 龙娘或用户明确要求回滚。

## 4. 回滚前检查

```powershell
# 只读检查，不执行替换
Get-CimInstance Win32_Process |
  Where-Object { $_.Name -eq 'DeepSeek Harness.exe' } |
  Select-Object ProcessId,ParentProcessId,CommandLine
Get-NetTCPConnection -State Listen |
  Where-Object { $_.LocalPort -in 55003,54998,19483,8787 } |
  Select-Object LocalAddress,LocalPort,OwningProcess
Get-FileHash -Algorithm SHA256 -LiteralPath 'D:\iT\dsh-im-bridge\index.js'
Get-FileHash -Algorithm SHA256 -LiteralPath 'D:\iT\dsh-im-bridge\console.html'
```

要求：

- 确认当前生产文件是候选哈希（否则可能已经被其他版本覆盖，不能盲目回滚）。
- 确认最新 `deployment-backup-*` 的 `BACKUP_MANIFEST.csv` 存在且哈希校验通过。
- 服务是否已停止必须由获授权的操作人确认；脚本本身不停止/启动服务。

## 5. 回滚步骤

### 步骤 1：停止 DSH（需另行授权）

本阶段不执行。未来由获授权操作人按 `launcher.ps1` 的“双击=重启”流程或等价受控流程停止 DSH 进程树；不要只停 8787。

### 步骤 2：执行回滚脚本

```powershell
powershell -NoProfile -ExecutionPolicy Bypass `
  -File "D:\iT\dsh-recall-readonly-predeploy-20261203\scripts\ROLLBACK.ps1" `
  -ConfirmProductionDeployment
```

脚本行为：

1. 默认拒绝执行；缺少 `-ConfirmProductionDeployment` 直接退出。
2. 找到最新 `deployment-backup-*` 或使用 `-BackupDir` 指定目录。
3. 校验备份 `index.js` / `console.html` 的 SHA256 必须等于原始基线。
4. 校验当前生产文件是候选哈希；不是则失败关闭。
5. 逐文件从备份恢复，恢复后再次校验哈希。
6. 任一步失败即停止并保留现场，不继续覆盖。
7. 不启动、不停止服务。

### 步骤 3：重启 DSH（需另行授权）

回滚文件写完后，由获授权操作人通过一键启动入口重启 DSH。不得由助手自行启动第二个实例。

### 步骤 4：回滚验证

| 项目 | 通过标准 |
|---|---|
| `index.js` | 978,578 B，`865B23D1...AB086A` |
| `console.html` | 615,903 B，`EA10BDF2...7A6126` |
| `settings.json` | 未被修改，12,868 B，`1B509BE5...2515B` |
| DSH 进程 | 只有一个主进程树，profile 为 `D:\iT\dsh-home\profiles\desktop` |
| DSH 端口 | `55003/54998/19483` 可监听，未认证 HEAD `/` 为 401 |
| console | 可打开，features 读取正常，memory-hub 页面无结构错误 |
| 聊天 | 不出现插件加载失败、重复实例或认证 503 |

## 6. 回滚失败升级

若回滚后哈希仍不一致、DSH 无法启动或生产文件被其他进程占用：

1. 停止继续写入，保留 `deployment-backup-*` 和日志。
2. 用固定快照 `production-snapshot` 作为第二兜底，但必须先确认源快照哈希。
3. 若仍失败，交由龙娘/用户决定是否使用系统还原点或离线备份。
4. 不得在未确认的情况下反复覆盖生产文件。

## 7. 当前状态

本阶段未执行回滚，未启停服务，未修改生产。`ROLLBACK.ps1` 只是生成物，尚未运行。
