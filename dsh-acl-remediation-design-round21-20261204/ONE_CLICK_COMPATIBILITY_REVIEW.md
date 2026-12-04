# 一键启动兼容性审查

## 1. 结论

- **方案一（入口/代码精确隔离）预期保持一键启动**：入口、UAC、launcher 管理员编排、NapCat/panel/DSH 启动顺序不需要拆开；用户仍然只双击一个入口。
- **方案二（账户分离）不能直接保持一键启动**：它会触碰 `Test-Admin`/`RunAs`、`taskkill`、端口清理、Job Object、DSH exe 位置、NapCat GUI、settings 写者和 8777/ComfyUI/语音启动父进程。必须先做 PoC/重写编排，不能把“改成标准账户”当作直接替换。
- 本轮只做设计判断，不实施。

## 2. 当前一键启动链

```text
用户双击 启动iT.vbs
  → wscript.exe
  → ShellExecute powershell.exe -File launcher.ps1, verb=runas, window=0
  → UAC 提权
  → launcher.ps1
      → Test-Admin（非管理员会再次 RunAs）
      → 读取 launcher.json
      → Local\iT_Launcher_Singleton mutex
      → 检测既有 DSH：taskkill /PID <pid> /T /F（双击=重启）
      → 创建 Job Object（KILL_ON_JOB_CLOSE）
      → 清理端口 6099,3000,3001,8787,5173,8777
      → 启动 NapCatWinBootMain.exe
      → 启动 panel.bat（cmd，隐藏，stdout/stderr 重定向）
      → 等 8787 健康检查
      → 启动 DeepSeek Harness.exe
      → 守护 DSH，退出时清理 Job/端口/NapCat
```

## 3. 方案一的兼容性

| 检查点 | 影响 | 设计结论 |
|---|---|---|
| VBS 读取/执行 launcher.ps1 | 只读不改变 | 保持；`BUILTIN\Users` Read/Execute |
| UAC `runas` | 不需要改 | 保持 UAC；不隐藏 |
| launcher 自提权 | 不需要改 | 保持；launcher 仍为管理员编排 |
| `taskkill /PID /T /F` | 仍由管理员执行 | 保持；脚本只读 |
| Job Object | 仍由管理员创建/纳管 | 保持；脚本只读 |
| 端口清理 | 仍由管理员执行 | 保持；launcher.ps1 只读 |
| NapCat 启动 | 仍由管理员启动 | 功能保持；exe/versions 只读，DB/log/config 可写 |
| panel 启动 | 仍由管理员启动 | 功能保持；web-ui 代码只读，构建缓存例外 |
| DSH 启动 | 仍由管理员启动 | 功能保持；DSH exe 当前已签名 |
| `settings.json` 写入 | 仍由管理员链写 | 功能保持；双写者竞争仍存在，不在 ACL 层解决 |
| 记忆/人格数据 | 管理员链仍可写 | 功能保持；普通用户被阻断 |
| 8777/ComfyUI/语音 | 当前启动路径不变 | 功能保持；但运行账户/端口证据仍 `UNKNOWN` |

**方案一残余风险**：launcher、panel、DSH、NapCat 仍以管理员运行；如果其中任一被利用，仍可写记忆/配置。方案一只解决“普通用户先改代码”的入口风险，不解决管理员运行时被攻破的风险。

## 4. 方案二的兼容性断点

### 4.1 `Test-Admin` / `RunAs`

当前 launcher 的语义是“非管理员自动提权”。如果 orchestrator 改为标准账户：

- 要么保留一个管理员 bootstrap，再把子进程降权；
- 要么改成计划任务/服务，由用户确认后触发；
- 不能简单删掉 `Test-Admin`，否则 `taskkill`/端口清理会失败。

### 4.2 `taskkill /PID <pid> /T /F`

- 现有 DSH 是管理员启动；标准账户不能杀高完整性进程。
- 即使在同一个用户账户下，UAC 提升后的进程也处于高完整性；标准 launcher 不能直接结束。
- 需要一个管理员 helper/服务，或让 orchestrator 保持管理员，只把 DSH/panel 降权。
- 如果 helper 是长期服务，必须设计 IPC 授权、调用者校验和失败回退，不能变成新的提权面。

### 4.3 端口清理 `Remove-StaleByPort`

- 6099/3000/3001/8787/5173/8777 的监听进程可能属于其他账户/高完整性。
- 标准账户通常不能结束其他账户的进程；需要管理员编排器或按端口归属精确授权。
- 如果只清自己的端口而不清别家，可能留下旧进程，破坏“双击=重启”。

### 4.4 Job Object `KILL_ON_JOB_CLOSE`

- 低完整性 orchestrator 不能把高完整性子进程加入 Job；Windows 的 Job 赋值受完整性和权限约束。
- 如果保留高完整性 launcher 创建 Job，再把标准子进程加入 Job，通常可行；但需要验证跨完整性赋值。
- 如果反过来让标准 orchestrator 管理高完整性子进程，不能成立。

### 4.5 DSH exe 位置与 ACL

- DSH exe 当前在 `C:\Users\[LOCAL_USER]\AppData\Local\Programs\DeepSeek Harness\DeepSeek Harness.exe`。
- ACL 只继承 `SYSTEM`、`BUILTIN\Administrators`、`SK-...\Administrator` 的 FullControl；没有看到 `BUILTIN\Users` Read/Execute。
- 标准 DSH 运行账户默认不能读/执行该 exe；方案二必须：
  1. 把 DSH 安装到所有运行账户可读的目录；或
  2. 给该安装目录精确 Read/Execute；但仍在 Administrator profile 下，跨用户访问需要验证。
- 该路径在 `C:\Users\[LOCAL_USER]` 下，标准账户还可能被用户 profile ACL 阻挡；仅改 DSH exe ACL 不一定够。

### 4.6 NapCat GUI / QQ

- NapCatWinBootMain.exe 可能需要桌面会话、QQ 客户端、用户配置。
- 标准账户 + 无交互桌面/服务会话可能无法启动 GUI 或登录；需要 PoC。
- 如果 NapCat 必须保持管理员/交互桌面，方案二就不能把所有服务统一降权。

### 4.7 `settings.json` 双写者

- panel `bridge.mjs` 和 `dsh-im-bridge` 都可能写 `settings.json`，一个直接覆盖、一个 `.tmp` + rename。
- 账户分离不会自动解决并发写；需要单写者/锁/队列，否则可能丢配置。
- 如果 `DSH_RUN` 也需要写 settings，问题更复杂；当前没有证据。

### 4.8 8777/ComfyUI/语音父进程

- `launcher.ps1` 只显式启动 NapCat、panel、DSH；`local-model-server` 可能是 DSH 子进程，ComfyUI/语音可能由 bridge/DSH 启动。
- 当前这些进程全部未运行，Token/父进程/端口归属均为 `UNKNOWN`。
- 方案二必须先把启动父进程和端口归属查清，否则会把“分离账户”变成“服务起不来”。

### 4.9 记忆/人格唯一所有者

- DSH 和 bridge 都可能写 memory-hub/agent-memory；方案二需要确定唯一所有者。
- 如果 DSH 必须通过 bridge API 才能写记忆，就要改调用链；本轮禁止改代码。
- 不能以迁移/删除记忆来实现权限分离；本轮明确禁止。

## 5. 建议的兼容性 PoC 顺序（未来，不是本轮）

1. 只读确认 8777/ComfyUI/语音的父进程、端口、账户、写路径。
2. 在隔离环境复制一键启动链，验证管理员 orchestrator + 标准 DSH 子进程的 Job Object 赋值。
3. 验证 `taskkill`/端口清理在混合完整性下是否仍工作。
4. 验证 DSH exe/用户 profile 的标准账户读权限。
5. 验证 NapCat 标准账户 GUI/QQ 登录。
6. 验证 settings 单写者/锁。
7. 验证记忆唯一所有者与回滚。
8. 全部通过后，才允许讨论生产变更。

## 6. 设计判断

- 现在直接实施方案二会破坏一键启动的概率高。
- 方案一可以作为低变更 containment，但不能宣称“彻底解决”。
- 任何一个方案都必须保留：一个用户入口、UAC、管理员编排能力、现有服务顺序、现有数据路径、现有回滚能力。

