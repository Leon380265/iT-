# CRASHPAD_CAPTURE_DESIGN

## 1. 当前只读事实

| 检查项 | 结果 |
|---|---|
| DSH 安装树独立 `crashpad_handler.exe`/`chrome_crashpad_handler.exe` | **NONE_FOUND** |
| DSH 安装树 `crashpad`/`breakpad`/`minidump` 文件 | `0` |
| `%APPDATA%\@deepseek-ai\dsh-desktop` 下 Crashpad 数据库 | **NONE_FOUND** |
| DSH host crash log | 6 份 |
| DSH renderer crash log | 6 份 |
| DSH `debug.log` | `47,730 B`、`325` 行、`324` 条 `(0xEA)`、`1` 条 `not connected` |
| `not connected` 位置 | 第 298 行，`2026-12-02T15:49:17.942` |
| 当前 `CHROME_CRASHPAD_PIPE_NAME` | `\\.\pipe\crashpad_48152_WBCMIRWODWNTICWY` |
| 当前 pipe owner | PID 48152，`Doubao.exe` |
| 当前候选 handler | PID 49056，`Doubao.exe` |
| 当前独立 `crashpad_handler.exe` | PID 34392，AweSun，**与 DSH 无关** |
| 当前所有 `crashpad_*` pipe | `36804`、`39716`、`48152`、`50412`（均为当前环境） |

**关键边界：当前环境是豆包环境，不是 12-02 的 DSH 历史环境。** 不能把 48152/49056 或当前 pipe 名称写成“DSH 的真实 handler”。

## 2. `0xEA` 与 `not connected` 的定位

- `0xEA = ERROR_MORE_DATA`（234），来自 `TransactNamedPipe`；
- 含义是“pipe 存在，但返回的数据比预期多/协议不匹配”，不是“找不到 pipe”；
- 297 条/324 条是不同时间快照的计数，不是同一时刻；
- 最后 `not connected` 表示 Crashpad client 无法与 handler 建立注册连接；
- `0xFFFF7003` 是 `kTerminationCodeNotConnectedToHandler`，是次生终止码，不是原始异常码。

本文件只设计如何在下一次受控启动时**证实** handler 身份、pipe、dump 结果；不重新推断 12-02 根因。

## 3. 下一次受控启动的记录方案

### 3.1 启动前快照

在启动 DSH 前记录：

- DSH 安装树所有 `crashpad*`/`*handler*`/`*.dmp` 文件；
- `%LOCALAPPDATA%\CrashDumps` 和 DSH 数据目录中的 dump 基线；
- 当前所有 `crashpad_*` pipe；
- 当前 `CHROME_CRASHPAD_PIPE_NAME`（仅当前环境，用于对比）；
- 当前 `crashpad_handler.exe` 进程与命令行；
- 现有 `debug.log` 的字节数、行数、SHA256、最后 20 行；
- 记录时间、PID、父 PID、路径、启动时间。

### 3.2 启动后 0–60 秒高频快照

每 2–5 秒一次，持续 60 秒，记录：

1. `Get-CimInstance Win32_Process` 中：
   - `Name = DeepSeek Harness.exe`；
   - `Name = crashpad_handler.exe`；
   - `CommandLine` 包含 `--type=crashpad-handler`、`--database`、`--initial-client-data`；
   - `ParentProcessId`、`CreationDate`、`ExecutablePath`；
2. `\\.\pipe\crashpad_*` 枚举：
   - pipe 名称；
   - 从 `crashpad_<pid>_` 解析 owner PID；
   - 用 `Get-CimInstance` 反查 owner 的名称/路径/启动时间；
3. 每个候选 handler 的 PID/PPID/路径/启动时间/命令行；
4. DSH 主进程的 `CHROME_CRASHPAD_PIPE_NAME`（见 3.3）；
5. `debug.log` 新增行、`not connected` 计数、`0xEA` 计数；
6. 新出现的 `.dmp`/`.meta`/`reports` 文件。

### 3.3 记录 DSH 实际环境变量

**不能只读启动器/当前 PowerShell 的环境变量。** DSH 子进程可能由 Chromium 自行设置 `CHROME_CRASHPAD_PIPE_NAME`，启动器环境不等于目标进程环境。

未来受控启动时，采用以下**只读**方法之一：

#### 方法 A：目标进程 PEB 环境块（推荐，需单独实现/审查）

- `OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_VM_READ)`；
- `NtQueryInformationProcess(ProcessBasicInformation)` 取 PEB；
- 读取 `PEB.ProcessParameters.Environment`；
- 只允许提取以下键：
  - `CHROME_CRASHPAD_PIPE_NAME`
  - `BREAKPAD_DUMP_LOCATION`
  - `CHROME_CRASHPAD_PIPE_NAME` 的同类 Crashpad/Chromium 键
- 其他环境变量一律不落盘；
- 需要管理员/同一位数；读取失败写 `UNAVAILABLE`，不得猜测；
- 该 helper 只在受控启动沙盒中使用，不修改目标进程。

#### 方法 B：启动包装器继承环境（低保证）

- 诊断包装器在自己的进程里记录 `CHROME_CRASHPAD_PIPE_NAME`；
- 若 DSH 继承该变量，可作为“继承环境”证据；
- 但 DSH/Chromium 可能在子进程中重新设置，不能证明目标进程实际值；
- 必须标注 `INHERITED_ONLY`，不能写成 `DSH_ACTUAL`。

#### 方法 C：只记录 pipe + handler 命令行

- 从 `\\.\pipe\crashpad_*` 与 `--type=crashpad-handler`/`--database` 命令行反推；
- 不读取环境块；
- 证据强度中等，但隐私风险最低。

**推荐组合：C 作为基础，A 在批准后补充；B 仅作旁证。**

### 3.4 handler 身份判定

对每个候选进程记录：

| 字段 | 来源 |
|---|---|
| PID | `Win32_Process.ProcessId` |
| 父 PID | `ParentProcessId` |
| 映像路径 | `ExecutablePath` |
| 启动时间（本地/UTC） | `CreationDate` |
| 命令行（脱敏） | `CommandLine`，只保留 `--type`、`--database`、`--no-rate-limit` 等参数；`--initial-client-data` 数值串可截断/哈希 |
| 是否 `--type=crashpad-handler` | 命令行匹配 |
| 是否持有/关联 `crashpad_*` pipe | pipe owner/名称匹配 |
| 数据库路径 | `--database` 或默认路径 |
| 是否与 DSH 同映像名 | 路径/名称对比 |

判定规则：

- **强证据**：进程命令行含 `--type=crashpad-handler`，且其数据库路径与 DSH 数据目录/新 dump 目录一致；
- **中证据**：进程是 `DeepSeek Harness.exe` 的同一映像，且其 PPID 指向 DSH 主进程；
- **弱证据**：仅同名/同路径，不能认定；
- **反证**：AweSun/Doubao 等无关进程，必须排除。

### 3.5 pipe 连接验证

只做非破坏性验证：

1. `Get-ChildItem -Path '\\.\pipe\'` 枚举 `crashpad_*`；
2. 解析 `crashpad_<pid>_<random>` 的 owner PID；
3. `Get-CimInstance Win32_Process -Filter "ProcessId=<pid>"` 反查名称/路径/启动时间；
4. `Get-Item -LiteralPath '\\.\pipe\<name>'` 只确认存在；
5. 不调用 `TransactNamedPipe`/不发送注册消息/不消费 handler 数据。

**不要为了“验证连接”而向 handler 发送伪造注册协议**：可能干扰 DSH，也可能改变崩溃路径。真实连接验证只能在隔离沙盒中进行。

### 3.6 dump 生成检查

启动后监控以下位置：

```text
D:\iT\dsh-crash-diagnostic-round20-20261204\dumps\crashpad
%LOCALAPPDATA%\CrashDumps
%APPDATA%\@deepseek-ai\dsh-desktop\Crashpad
%APPDATA%\@deepseek-ai\dsh-desktop\logs
```

检查：

- 新 `.dmp` 文件；
- `.meta`/`reports`/`attachments`；
- 时间、大小、SHA256；
- 是否可由调试器打开；
- 是否与 DSH PID/时间对应；
- 若没有 dump，记录 `NO_DUMP`，不能写“未发生崩溃”。

## 4. 历史 Crashpad 数据为何不能补回

- DSH 安装树没有独立 handler 二进制；
- 没有 DSH Crashpad 数据库；
- 没有 DSH minidump；
- 12-02 只有 host crash log 和 `debug.log` 的 `not connected`；
- 当前豆包 pipe/handler 不能反推历史；
- 历史 `CHROME_CRASHPAD_PIPE_NAME` 未记录，无法恢复。

## 5. 结论

**Crashpad handler 身份：当前 UNKNOWN / NOT VERIFIED。**

- 不能声称“DSH 没有 Crashpad handler”；只能说安装树没有独立二进制、没有数据库；
- 不能声称“当前 pipe 就是 DSH 的 pipe”；
- 下一次受控启动必须同时记录：进程、父 PID、命令行、启动时间、pipe、环境变量（allowlist）、dump 文件；
- 本阶段不修改 Crashpad 配置、不创建/删除数据库、不 attach、不启动 DSH。
