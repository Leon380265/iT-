# 部署 Runbook（三文件候选）

> 本文件是未来生产部署的操作预案，不是本阶段的执行授权。
> 本阶段没有运行 `DEPLOY.ps1`，没有停止或启动 DSH，没有替换任何生产文件。

## 1. 适用范围

未来若龙娘书面批准生产部署，按本 Runbook 执行。部署对象固定为同一套三文件：

| 顺序 | 文件 | 目标 |
|---|---|---|
| 1 | `local-persona-state.js` | `D:\iT\dsh-im-bridge\local-persona-state.js` |
| 2 | `index.js` | `D:\iT\dsh-im-bridge\index.js` |
| 3 | `console.html` | `D:\iT\dsh-im-bridge\console.html` |

禁止只部署 `index.js` 或只部署 `index.js + console.html`。那会重新触发 BLK-01：候选 `index.js` 会继续加载生产旧版 `local-persona-state.js`，R7 明确换装持久化语义不成立。

## 2. 前置条件

1. 龙娘书面批准生产部署，并指定维护窗口、执行人、观察人和回滚决策人。
2. 已按获授权流程停止 DSH；`Get-CimInstance Win32_Process` 中不再有带 `D:\iT\dsh-home\profiles\desktop` 的 `DeepSeek Harness.exe`；`55003/54998/19483` 不再监听。
3. 当前生产三文件哈希仍为固定基线：
   - `index.js`：`865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A`
   - `console.html`：`EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126`
   - `local-persona-state.js`：`DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67`
4. `settings.json` 仍为 `12,868 B` / `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B`，且不会被本流程修改。
5. 三份候选哈希仍为：
   - `index.js`：`AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862`
   - `console.html`：`25175210BE548DB24E816E3DAEB9A54436BA208A4CCC5CC3B39AD6B949001B88`
   - `local-persona-state.js`：`D92A76866DAE624AF5585A9971A18990935BF0C90F1D8B3976F0E46B35E7BCD43`
6. ACL 决策已完成：要么先收紧 `Authenticated Users Modify` 继承，要么龙娘书面接受该风险。详见 `ACL_SECURITY_AUDIT.md`。
7. 本机有足够磁盘空间存放 `deployment-backup-*` 和 `deploy-stage-*`；备份目录不得放在会被部署覆盖的位置。

## 3. 执行步骤

### 3.1 冻结与通知

- 通知号主/值守人进入维护窗口。
- 停止外部写入和自动化测试，避免部署过程中产生新的记忆、消息或状态写入。
- 记录开始时间、执行人、当前 PID、端口、三文件哈希、`settings.json` 哈希。

### 3.2 停止 DSH

由获授权的服务负责人按既定生命周期方式停止 DSH。不得用 `8787` 的 `digital-life-core` 只读桥当作 DSH 插件重载入口，也不得用杀进程替代受控停止。

停止后复核：

```powershell
Get-CimInstance Win32_Process |
  Where-Object { $_.Name -eq 'DeepSeek Harness.exe' -and $_.CommandLine -like '*D:\iT\dsh-home\profiles\desktop*' }
Get-NetTCPConnection -State Listen |
  Where-Object { $_.LocalPort -in 55003,54998,19483 }
```

两条都应为空。

### 3.3 运行部署脚本

仅在书面授权后执行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass `
  -File "D:\iT\dsh-recall-readonly-predeploy-round11-20261203\scripts\DEPLOY.ps1" `
  -ConfirmProductionDeployment
```

脚本行为：

1. 再次校验三份生产基线、三份候选哈希、`settings.json` 哈希。
2. 拒绝在 DSH 运行或端口监听时继续。
3. 在 `deployment-backup-<timestamp>` 备份三文件，设置只读，并生成 `BACKUP_MANIFEST.csv`。
4. 在 `deploy-stage-<timestamp>` 暂存三份候选并校验。
5. 按 `local-persona-state.js` → `index.js` → `console.html` 顺序替换，每个文件替换后立即校验。
6. 最后校验 `settings.json` 未改。
7. 任一步失败，自动用三份备份恢复三文件；恢复失败则保留现场并退出码 2。

脚本不启动、停止或重启 DSH。

### 3.4 部署后静态核验

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath 'D:\iT\dsh-im-bridge\index.js'
Get-FileHash -Algorithm SHA256 -LiteralPath 'D:\iT\dsh-im-bridge\console.html'
Get-FileHash -Algorithm SHA256 -LiteralPath 'D:\iT\dsh-im-bridge\local-persona-state.js'
Get-FileHash -Algorithm SHA256 -LiteralPath 'D:\iT\dsh-home\im-bridge\settings.json'
```

期望：

- 三文件分别等于候选 `AFF1...`、`2517...`、`D92A...`。
- `settings.json` 仍为 `1B50...`。
- 备份目录三文件等于部署前基线，且仍为只读。
- 目标目录的 `local-persona-state.js` 存在，`index.js` 的 `./local-persona-state.js` 导入可解析到它。

### 3.5 启动 DSH 与验收

由获授权服务负责人按既定生命周期方式启动 DSH。启动后至少完成：

1. 号主账号可登录，console 可打开，无白屏、无脚本错误。
2. DSH 版本仍为 `0.2.2-rc.5` / `0.2.2.0`；端口恢复为 `127.0.0.1:55003/54998/19483`。
3. 插件通过 `D:\iT\dsh-home\profiles\desktop\node_modules\dsh-im-bridge` 符号链接加载，目标仍为 `D:\iT\dsh-im-bridge`。
4. 明确换装请求（如“换上蓝色连衣裙”）会持久化为 `owner-request`。
5. 问句/偏好/观看/状态陈述（如“我想看你穿蓝色裙子”“今天换了蓝色外套”）不得写成 `owner-request`。
6. 群聊、子 Agent、非号主私聊不得写共享服装状态。
7. `settings.json` 六个安全开关仍为有效 `false`：`agentIsolation`、`handoffMemo`、`soulDistill`、`importanceIndex`、`importanceFilter`、`unhandledGuard`。
8. 查看 `bridge.log` 与 DSH 日志，确认没有新的导入错误、未处理拒绝、持久化失败或 ACL 拒绝。
9. 观察一个完整使用周期；如需回滚，按 `ROLLBACK_PLAN.md` 执行。

## 4. 失败处理

任一条成立立即停止并评估回滚：

- 任一目标哈希不等于候选固定值。
- `settings.json` 哈希变化。
- DSH 启动失败、console 打不开、插件导入失败。
- 明确换装不持久化，或问句被错误持久化。
- 日志出现新的未处理异常、权限错误或状态写失败。

脚本自身失败时优先让脚本自动恢复；若自动恢复失败，不要手工盲目覆盖，保留 `deployment-backup-*`、`deploy-stage-*`、`deployment-log-*` 现场，按 `ROLLBACK_PLAN.md` 处理。

## 5. 明确不做

- 不修改 `settings.json`。
- 不修改六个开关。
- 不修改 ACL、Owner、Group。
- 不启停 launcher、bridge、8787 服务。
- 不读写真实消息、记忆、人格、会话或生活数据。
- 不把 `8787` 当作插件重载入口。
