# 回滚计划（三文件候选）

> 本文件是未来生产部署后的回滚预案，不是本阶段的执行授权。
> 本阶段没有运行 `ROLLBACK.ps1`，没有修改任何生产文件。

## 1. 回滚目标

把三份生产文件恢复为第十一阶段开始前的固定基线：

| 文件 | 回滚后字节 | 回滚后 SHA256 |
|---|---:|---|
| `index.js` | 978,578 | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` |
| `console.html` | 615,903 | `EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126` |
| `local-persona-state.js` | 5,223 | `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67` |

`settings.json` 不属于回滚对象；回滚前后都必须保持 `12,868 B` / `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B`。若它发生变化，先停止，不要用旧 settings 覆盖。

## 2. 回滚来源

优先级从高到低：

1. 部署脚本生成的 `deployment-backup-<timestamp>`，内含三文件与 `BACKUP_MANIFEST.csv`，备份文件应为只读。
2. 第十一阶段预置的 `production-snapshot`，已核验与生产基线一致、已设只读、已做模拟恢复。
3. 第十阶段交付包中的生产快照（仅作为离线复核，不优先用于覆盖）。

禁止使用来源不明、哈希不符或未只读的快照回滚。

## 3. 触发条件

任一条成立，评估立即回滚：

- 三文件任一部署后哈希不等于候选固定值。
- `settings.json` 哈希变化。
- DSH 启动失败，或插件导入/console 加载失败。
- 明确换装请求不持久化，或问句/偏好/观看/状态陈述被错误持久化。
- 群聊、子 Agent、非号主私聊出现共享服装状态写入。
- 日志出现新的未处理异常、权限拒绝、持久化失败或状态损坏。
- 观察期内出现无法用配置解释的行为回归。

## 4. 执行步骤

### 4.1 停止与冻结

1. 由获授权服务负责人按既定生命周期方式停止 DSH；不要用杀进程替代受控停止。
2. 确认 `55003/54998/19483` 不再监听，且没有带 `D:\iT\dsh-home\profiles\desktop` 的 DSH 进程。
3. 通知号主/值守人，冻结写入与自动化测试。

### 4.2 选择备份

```powershell
Get-ChildItem 'D:\iT\dsh-recall-readonly-predeploy-round11-20261203' -Directory |
  Where-Object Name -like 'deployment-backup-*' |
  Sort-Object LastWriteTime -Descending
```

默认使用最新目录；如最新目录不完整，显式传入较早的完整目录。

### 4.3 运行回滚脚本

仅在获授权后执行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass `
  -File "D:\iT\dsh-recall-readonly-predeploy-round11-20261203\scripts\ROLLBACK.ps1" `
  -ConfirmProductionDeployment `
  -BackupDir "D:\iT\dsh-recall-readonly-predeploy-round11-20261203\deployment-backup-<timestamp>"
```

脚本行为：

1. 拒绝在 DSH 运行或端口监听时继续。
2. 校验备份三文件为原始基线，校验当前三文件为“完整候选”或“完整基线”。
3. 若当前已是完整基线，直接退出 0，不重复覆盖。
4. 若当前是混合状态（例如只回滚了 index、console 仍是候选），拒绝盲目回滚。
5. 按 `local-persona-state.js` → `index.js` → `console.html` 恢复并逐项校验。
6. 校验 `settings.json` 未改。
7. 不启动、停止或重启 DSH。

### 4.4 回滚后核验

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath 'D:\iT\dsh-im-bridge\index.js'
Get-FileHash -Algorithm SHA256 -LiteralPath 'D:\iT\dsh-im-bridge\console.html'
Get-FileHash -Algorithm SHA256 -LiteralPath 'D:\iT\dsh-im-bridge\local-persona-state.js'
Get-FileHash -Algorithm SHA256 -LiteralPath 'D:\iT\dsh-home\im-bridge\settings.json'
```

期望全部等于第 1 节基线；`settings.json` 等于 `1B50...`。

### 4.5 启动与验收

由获授权服务负责人按既定生命周期方式启动 DSH，确认：

- 号主可登录，console 可打开。
- DSH 端口恢复，插件通过符号链接加载。
- 旧版 `local-persona-state.js` 的 6 个导出可被生产 `index.js` 正常导入。
- 没有新的导入错误、未处理拒绝或持久化失败。
- 六个安全开关仍为有效 `false`。
- 记录回滚时间、执行人、备份目录、回滚后哈希、观察结论。

## 5. 回滚失败处理

- 脚本自动恢复失败时，保留 `deployment-backup-*`、`deploy-stage-*`、`deployment-log-*` 现场。
- 不要手工用来源不明文件覆盖。
- 不要在 DSH 运行时替换文件。
- 不要修改 `settings.json` 或 ACL 来“绕过”回滚失败。
- 由龙娘决定下一步：重新选择完整备份、离线恢复或进入独立事故处置。

## 6. 回滚后的证据

至少保留：

- `ROLLBACK.ps1` 完整输出与退出码。
- 三文件回滚前后哈希。
- `settings.json` 回滚前后哈希。
- 备份目录与 `BACKUP_MANIFEST.csv`。
- 服务停止/启动时间与执行人。
- 回滚后 console/登录/日志验收记录。
