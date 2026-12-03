# 受控部署手册（未来路径，当前不得执行）

## 0. 当前状态

**NO-GO。** 本手册只是未来受控部署的操作草案，不代表部署授权。当前 `BLK-01` 未解决，`DEPLOY.ps1` 预检会失败关闭。

本阶段没有执行本手册中的任何步骤。

## 1. 前置条件

全部满足才可进入部署：

| 条件 | 要求 |
|---|---|
| 龙娘审查 | 对 `BLK-01` 给出书面处理决定 |
| 用户授权 | 明确批准本次生产变更 |
| 部署清单 | 仍为 `index.js` + `console.html`；如新增第三文件，必须有新清单和新授权 |
| 备份 | `production-snapshot` 可读，哈希与生产基线一致 |
| 服务窗口 | 已批准短暂停止 DSH |
| 回滚 | `ROLLBACK.ps1` 和备份可用 |
| 当前生产哈希 | 与基线完全一致；任何漂移先停止 |

## 2. 部署前只读核对

```powershell
$expected = @{
  'D:\iT\dsh-im-bridge\index.js'   = '865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A'
  'D:\iT\dsh-im-bridge\console.html' = 'EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126'
}
foreach ($p in $expected.Keys) {
  $h = (Get-FileHash -Algorithm SHA256 -LiteralPath $p).Hash
  "$p`n  actual=$h`n  expect=$($expected[$p])`n  match=$($h -eq $expected[$p])"
}
```

要求：

- 两个 `match=True`。
- `settings.json` 哈希为 `1B509BE5...2515B`；不改。
- `local-persona-state.js` 仍是 `DAE3...` 时，`BLK-01` 仍存在，脚本会拒绝。
- 不存在第二个 DSH 实例。
- DSH 监听的 `55003/54998/19483` 和 8787 归属清楚；不要把 8787 当作插件重载入口。

## 3. 停止 DSH（需另行授权）

本阶段不执行。未来由获授权操作人执行。建议使用既有 `一键启动iT.lnk` 的“双击=重启”流程，或按 `launcher.ps1` 的受控流程停止 DSH 进程树。

停止后检查：

```powershell
Get-CimInstance Win32_Process |
  Where-Object { $_.Name -eq 'DeepSeek Harness.exe' } |
  Select-Object ProcessId,ParentProcessId,CommandLine
```

要求：与 `D:\iT\dsh-home\profiles\desktop` 相关的 DSH 主进程已退出；无残留占用生产文件的进程。

## 4. 执行部署脚本

```powershell
powershell -NoProfile -ExecutionPolicy Bypass `
  -File "D:\iT\dsh-recall-readonly-predeploy-20261203\scripts\DEPLOY.ps1" `
  -ConfirmProductionDeployment
```

脚本必须：

1. 缺少 `-ConfirmProductionDeployment` 时直接退出，不写任何文件。
2. 校验当前生产哈希 = 基线；不等则失败关闭。
3. 校验候选哈希 = 固定值；不等则失败关闭。
4. 检测 `local-persona-state.js` 是否满足候选语义；当前不满足则报 `BLK-01` 并退出。
5. 创建 `deployment-backup-<timestamp>`，备份并校验。
6. 逐文件从候选复制到生产，复制后逐个校验候选哈希。
7. 任一文件失败，立即用备份恢复两个文件，并再次校验原始基线。
8. 不启动、不停止、不重启任何服务。

当前脚本因 `BLK-01` 预期不会完成第 5 步之后。

## 5. 重启 DSH（需另行授权）

由获授权操作人通过一键启动入口重启。不要由助手启动第二个实例。

重启后检查：

```powershell
Get-CimInstance Win32_Process |
  Where-Object { $_.Name -eq 'DeepSeek Harness.exe' } |
  Select-Object ProcessId,ParentProcessId,CommandLine
Get-NetTCPConnection -State Listen |
  Where-Object { $_.LocalPort -in 55003,54998,19483,8787 } |
  Select-Object LocalAddress,LocalPort,OwningProcess
```

要求：

- 只有一个 DSH 主进程树，profile 指向 `desktop`。
- `55003/54998/19483` 恢复监听。
- 8787 恢复监听（digital-life-core 数据桥，独立于插件）。

## 6. 部署后验证

| 项目 | 通过标准 |
|---|---|
| `index.js` | 981,561 B，`AFF1C5E6...C862` |
| `console.html` | 630,095 B，`25175210...1B88` |
| `settings.json` | 未变，12,868 B，`1B509BE5...2515B` |
| 未认证访问 | `/im-bridge/features` 返回 401/403，不返回 200 |
| 已登录 console | 正常打开，features 可读 |
| memory-hub | snapshot 正常；search/consolidate/forget/clear 写后刷新正常；无效结构显示错误与重试，不显示旧 facts |
| 聊天 | 无插件加载失败、认证 503、重复实例 |
| 日志 | 无 `feature authentication failed closed` 的异常高频刷屏 |

## 7. 失败处理

任一验证失败：

1. 停止继续操作，保留日志和现场。
2. 由获授权操作人停止 DSH。
3. 执行 `ROLLBACK.ps1`。
4. 重启并验证原始基线。
5. 把失败现象、哈希、日志时间写入下一轮审计。

## 8. 当前禁止

- 不得直接运行 `DEPLOY.ps1`。
- 不得绕过 `BLK-01` 或自行加入 `local-persona-state.js`。
- 不得在服务运行时直接覆盖文件后假设插件已重载。
- 不得以 8787 的健康检查替代 DSH 插件验收。
