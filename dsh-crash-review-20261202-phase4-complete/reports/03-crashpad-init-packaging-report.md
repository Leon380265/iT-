# 第四阶段：Crashpad 初始化、打包与 0xFFFF7003 终止调查

- 调查对象：2026-12-02 15:49:17 DSH 宿主退出码 `4294930435`（`0xFFFF7003`）
- 调查方式：只读源码/安装树/日志/进程环境取证；未启动 DSH，未改 Crashpad/WER/注册表/系统配置
- 关键结论：`0xFFFF7003` 不是原始异常码，而是 Crashpad 在“请求 dump 时从未连上 handler”时使用的**次生终止码**

## 0. 结论摘要

| 问题 | 结论 | 置信度 |
|---|---|---|
| `0xFFFF7003` 是什么 | Crashpad `kTerminationCodeNotConnectedToHandler`；`DumpAndCrash` 发现 `g_signal_exception` 无效后自杀 | 高（源码 + 终止码表 + 日志三方一致） |
| DSH 有没有初始化 Crashpad | 宿主以 `ELECTRON_RUN_AS_NODE` 启动；Electron 44.7.0 `NodeMain` 在 Windows **无条件** `InitializeCrashpad(false,"node")`，不依赖 `crashReporter.start()` | 高（Electron 源码 + 启动链） |
| DSH 打包有没有 handler | 安装树无独立 `crashpad_handler.exe`；未观察到 DSH 自己的 handler 进程 | 高（全目录扫描 + 进程表） |
| 为什么注册失败 | `debug.log` 297 条 `TransactNamedPipe 0xEA`；`SendToCrashHandlerServer` 返回 false，注册失败，`g_signal_exception` 保持无效 | 高（Crashpad 源码 + 日志） |
| 为什么是 0xEA | 命名管道消息模式响应长度与客户端缓冲区不匹配，`TransactNamedPipe` 返回 `ERROR_MORE_DATA`（0xEA） | 高（Crashpad 协议源码） |
| 12-02 是不是刚出现 | 不是。`0xEA` 首条 11-22 14:45:19，末条 12-02 15:47:33；这是长期存在的注册失败 | 高（debug.log 全量统计） |
| 原始异常是什么 | 未知。没有 Application Error、WER 1001、BugCheck、Kernel-Power 41、DSH minidump；宿主内部异常栈未落盘 | 未知 |
| 与 bridge 五文件是否有关 | 无因果证据。只存在时间相邻与长期静态风险 | 低 |

## 1. 问题定义：0xFFFF7003 是次生码

Crashpad `util/win/termination_codes.h` 定义：

- `kTerminationCodeCrashNoDump = 0xFFFF7001`
- `kTerminationCodeSnapshotFailed = 0xFFFF7002`
- `kTerminationCodeNotConnectedToHandler = 0xFFFF7003`

`client/crashpad_client_win.cc` 的 `DumpAndCrash`：

```cpp
void CrashpadClient::DumpAndCrash(EXCEPTION_POINTERS* exception_pointers) {
  if (g_signal_exception == INVALID_HANDLE_VALUE) {
    LOG(ERROR) << "not connected";
    SafeTerminateProcess(GetCurrentProcess(),
                         kTerminationCodeNotConnectedToHandler);
    return;
  }
  UnhandledExceptionHandler(exception_pointers);
}
```

所以：

- `0xFFFF7003` 只说明“请求 dump 时没有连上 handler”，**不说明原始异常类型**。
- `debug.log` 最后一行 `15:49:17.942 ... crashpad_client_win.cc:867] not connected` 正是这个分支。
- 父壳 host log 的 `4294930435` 只是把子进程退出码原样上报；`ChildProcess close` 栈是父壳的，不是宿主内部异常栈。

## 2. DSH 启动链与 Crashpad 初始化

### 2.1 宿主是 Node mode

`app.asar/lib/main.js` 的 `DesktopHostProcess.start()`：

```js
const child = spawn(this.node, [
  "--expose-internals",
  ...
  entry,
  this.runtimeDir,
  this.projectDir,
  ...
], {
  cwd: this.projectDir,
  env: desktopNodeEnvironment(this.node, void 0, this.environment),
  ...
});
```

`desktopNodeEnvironment`：

```js
function desktopNodeEnvironment(executable, bin, environment) {
  return {
    ...environment,
    ELECTRON_RUN_AS_NODE: "1",
    ...
  };
}
```

结论：宿主是 Electron 可执行文件以 Node 模式启动，环境变量**整体继承** `this.environment`；而 `this.environment` 来自 `hostEnvironment`，初始为 `process.env`，之后可能被 `loginShell` 替换。也就是说，DSH 父进程环境里如果有 `CHROME_CRASHPAD_PIPE_NAME`，宿主会继承。

### 2.2 Electron 44.7.0 的 NodeMain

Electron v44.7.0 `shell/app/node_main.cc` 在 Windows 分支：

```cpp
#if BUILDFLAG(IS_WIN)
v8_crashpad_support::SetUp();
#endif
...
#elif BUILDFLAG(IS_WIN) || (BUILDFLAG(IS_MAC) && !IS_MAS_BUILD())
  ElectronCrashReporterClient::Create();
  crash_reporter::InitializeCrashpad(false, "node");
  ...
#endif
```

结论：**Node mode 下无条件初始化 Crashpad**，无论 JS 是否调用 `crashReporter.start()`。

### 2.3 Browser 主进程不同

Electron v44.7.0 `shell/app/electron_main_delegate.cc`：

```cpp
#if BUILDFLAG(IS_WIN) || (BUILDFLAG(IS_MAC) && !IS_MAS_BUILD())
// In the main process, we wait for JS to call crashReporter.start() before
// initializing crashpad. If we're in the renderer, we want to initialize it
// immediately at boot.
if (!IsBrowserProcess()) {
  ElectronCrashReporterClient::Create();
  crash_reporter::InitializeCrashpad(false, process_type);
}
#endif
```

结论：Browser 主进程会等 JS 调 `crashReporter.start()`；Node mode 不会。DSH `app.asar` 全量没有 `crashReporter`，对 browser 模式意味着“没启用”，但对宿主 Node mode 不构成“没初始化”的证据。**不能把“app.asar 没有 crashReporter”直接写成“DSH 忘了初始化 Crashpad”。**

## 3. 打包扫描结果

- 安装目录：`C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness`
- 版本：`@deepseek-ai/dsh-desktop 0.2.2-rc.5`，Electron `44.7.0`，Node `24.21.0`
- 安装树 7,884 文件 / 1,129,757,301 B
- `DeepSeek Harness.exe` 246,341,104 B，SHA256 `96062A66A78BAA8A4E8DDBF16F21057F9719043C37C8DE8C05D04FA062D3029A`
- `resources\app.asar` 209,083,008 B，SHA256 `5EC8ACD9E72B93B6680C953C1BE44A729FD3A5170E472E8025690A1713D20F69`
- `resources\version` = `44.7.0`
- 全目录无文件名匹配 `crashpad|crashpad_handler|chrome_crashpad` 的文件；无独立 `crashpad_handler.exe`
- `app.asar` 全量扫描 16,676 个 `.js/.cjs/.mjs/.ts/.json` 文件（>8MB 跳过）：
  - `crashReporter` 0 命中
  - `CHROME_CRASHPAD_PIPE_NAME` 0 命中
  - `crashpad_handler` 0 命中
  - `crashpad_client_win` 0 命中
- `app.asar/lib/main.js` 中 `crashReporter` / `crashpad` / `process.on` / `uncaughtException` / `unhandledRejection` / `app.setPath` / `crashDumps` 均 0 命中
- 宿主入口 `dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/index.js` 无 `crashReporter` / `process.crash` / `uncaughtException`；`main` 捕获异常后 `process.exitCode=1`，不是 `process.crash()`

**打包结论：**

- DSH 没有自己的 Crashpad handler 可执行文件。
- DSH 主进程/Browser 也没有 JS 侧 `crashReporter.start()`。
- 宿主 Node mode 的 Crashpad 初始化完全依赖 Electron `NodeMain` 与外部管道/handler 选择。
- 没有证据表明 DSH 打包时把 `crashpad_handler.exe` 放进了 `app.asar` 或安装树。

## 4. 当前进程环境的决定性证据

当前取证 shell（不是 12-02 崩溃瞬间）存在：

```text
CHROME_CRASHPAD_PIPE_NAME=\\.\pipe\crashpad_48152_WBCMIRWODWNTICWY
owner:   Doubao.exe pid 48152
handler: Doubao.exe --type=crashpad-handler pid 49056, parent 48152
database: C:\Users\Administrator\AppData\Local\Doubao\User Data\Crashpad
product:  Doubao
```

这说明：

- 本机 Doubao 桌面进程正在运行自己的 Crashpad handler。
- 当前 shell 继承了 Doubao 的管道变量。
- 如果 DSH 是从带同一变量的父进程启动，宿主 `InitializeCrashpad(false,"node")` 会尝试注册到 **Doubao 的 handler**，而不是 DSH 自己的 handler。
- 跨应用 Crashpad 注册协议/响应长度不匹配，会产生 `TransactNamedPipe 0xEA`，注册返回 false。

**边界：** 这只证明“当前 shell 有该变量”，不能证明 12-02 当天 DSH 父进程也有。需要下一次观测在启动前抓 `launch env` 才能闭合。

## 5. 0xEA 的协议机制

Crashpad `util/win/registration_protocol_win.cc` 的 `SendToCrashHandlerServer()`：

```cpp
DWORD bytes_read = 0;
BOOL result = TransactNamedPipe(
    pipe.get(),
    const_cast<ClientToServerMessage*>(&message),
    sizeof(message),
    response,
    sizeof(*response),
    &bytes_read,
    nullptr);
if (!result) {
  PLOG(ERROR) << "TransactNamedPipe";
  return false;
}
if (bytes_read != sizeof(*response)) {
  LOG(ERROR) << "TransactNamedPipe: expected " << sizeof(*response)
             << ", observed " << bytes_read;
  return false;
}
return true;
```

- 管道是 `PIPE_READMODE_MESSAGE`。
- 当服务端响应大于客户端 `response` 缓冲区时，`TransactNamedPipe` 返回 false，`GetLastError()` 为 `ERROR_MORE_DATA`（0xEA）。
- `SendToCrashHandlerServer` 直接返回 false，`SetHandlerIPCPipe` 返回 false，`g_signal_exception` 保持 `INVALID_HANDLE_VALUE`。
- 后续 `DumpAndCrash` 就打印 `not connected`，并用 `0xFFFF7003` 自杀。

因此因果链是：

```text
0xEA（响应长度/协议不匹配）
  → SendToCrashHandlerServer false
  → CrashpadClient::SetHandlerIPCPipe false
  → g_signal_exception 无效
  → DumpAndCrash 打印 not connected
  → SafeTerminateProcess(0xFFFF7003)
```

这条链解释的是“为什么没有 dump、为什么退出码是 0xFFFF7003”，**不解释最初是什么异常触发了 dump 请求**。

## 6. 12-02 时间线与日志

`debug.log`（`C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\debug.log`，298 行，SHA256 `E933DA89...`）：

- 297 行 `TransactNamedPipe 0xEA`
- 1 行 `not connected`
- 首条 `0xEA`：11-22 14:45:19.992
- 12-02 启动阶段：15:12:59.781、15:13:xx、15:14:xx、15:18:xx、15:19:xx 均有 0xEA
- 12-02 15:47:33.547 / 15:47:33.709 仍有 0xEA
- 12-02 15:49:17.942 `crashpad_client_win.cc:867] not connected`

补充对照：`D:\iT\dsh-home\electron\debug.log` 是另一份 352 行日志，352 行全部为 `0xEA`，无 `not connected`，最后一条 15:13:10.512；它是 Electron 运行时目录的启动期日志，不是最终 15:49 的宿主日志。两份日志同时存在说明本机不止一个 Electron 上下文在写 `debug.log`；最终 0xFFFF7003 对应的是安装根 `debug.log` 的 15:49 行。

host log：`D:\iT\dsh-cache\roaming\@deepseek-ai\dsh-desktop\logs\crash-2026-12-02T07-49-18-027Z-host.log`（27,277 B / 41 行）

- L12：`Error: dsh desktop host exited with 4294930435: [1202/151259.781 ... 0xEA]`
- L23：`[1202/154917.942 ...] not connected`
- L24–L30：父壳 `ChildProcess close` 栈，`app.asar/lib/main.js:11845:64`；不是宿主内部异常栈
- L13–L22 含私人文本，未纳入公开摘录；公开脱敏摘录只有 L1–L12、L23–L30

其他证据：

- 15:47:45.7429477 System `Application Popup` 26：“Windows - 虚拟内存不足”，PID 820 `csrss.exe` 只是弹窗宿主
- 15:47:45.891 bridge `bridge_life_share len=782`
- 15:47:46.376 `settings.json hot-reloaded from disk`（空重载）
- 15:48:54.879 launcher “主进程查询失败，状态不重置: 内存不足”
- 15:49:04.605 SCM 7009/7000
- 15:53/15:56 WMI 5858 `0x8007000E` E_OUTOFMEMORY
- 当前没有 Application Error、WER 1001、BugCheck、Kernel-Power 41、Resource-Exhaustion、DSH minidump

**没有 dump 是预期结果：** Crashpad 从未成功注册，`DumpAndCrash` 不会产生 minidump；WER 也没有被注册为 dump 通道。

## 7. 假设排序

| 假设 | 机制 | 支持证据 | 反证/缺口 | 置信度 |
|---|---|---|---|---|
| H1 跨应用管道继承 | DSH 父进程带 Doubao 的 `CHROME_CRASHPAD_PIPE_NAME`；NodeMain 注册到 Doubao handler；协议不匹配 0xEA；注册失败 | 当前 shell 有该变量；DSH spawn 保留 `...environment`；0xEA 机制闭合 | 未取到 12-02 DSH 父进程环境；不能证明当天变量存在 | 中高 |
| H2 DSH 无自己的 handler | 安装树无 `crashpad_handler.exe`；没有 DSH handler 进程；注册只能走外部 pipe | 全目录扫描；进程表；app.asar 无 handler 逻辑 | 若 Electron 用主 exe 自带 handler，可能自启；但未观察到 | 中 |
| H3 原始异常是内存/abort/heap | 15:47:45 虚拟内存不足弹窗；15:48–15:56 E_OUTOFMEMORY；宿主可能在内存压力下 abort/crash | 时间相邻；launcher/WMI 内存错误 | 18:35 基线空闲 8.9GB，不能反推 15:47 瞬间；无 dump/事件 | 中 |
| H4 bridge 五文件导致 | 同日下午修改；索引写盘/工作区增长 | 时间相邻；存在静态风险 | 无直接日志/调用链；白名单删除已由 operation-policy 接线，但未做运行期覆盖 trace | 低 |
| H5 organ 警告导致 | 两个旧 organ 缺 `getPromptContext` | host log 有两条警告 | 六份历史 host log 每份都有 2 条 organ 警告，退出码各不相同 | 低 |

## 8. 下一步如何证实/证伪（只设计，不实施）

1. **启动前抓父环境**：记录启动 DSH 的父进程 PID、命令行、完整环境变量（至少 `CHROME_CRASHPAD_PIPE_NAME`、`ELECTRON_RUN_AS_NODE`），并在 host spawn 后记录子进程环境。若 12-02 同类启动仍有该变量，H1 成立。
2. **干净环境对照**：在隔离环境清除 `CHROME_CRASHPAD_PIPE_NAME` 后启动 DSH；若 0xEA 消失且出现 DSH 自己的 handler 进程，说明跨应用管道是主因。此实验需要龙娘批准，本阶段不启动。
3. **抓 handler 注册结果**：在启动后检查 `crashpad_handler.exe` / `DeepSeek Harness.exe --type=crashpad-handler` 是否存在，记录其父进程和 database 路径。
4. **不改系统配置的 dump 替代**：若允许，用 ProcDump 或 WER LocalDumps 只在观察窗口抓一次；本阶段只写方案，不改注册表。
5. **原始异常取证**：在宿主进程加 `uncaughtException` / `unhandledRejection` 日志（仅设计），或在下一次崩溃时抓 `GetExitCodeProcess` 前的进程快照；当前没有原始异常栈。

## 9. 与第三阶段结论的衔接

第三阶段已确认：

- `0xFFFF7003` = `kTerminationCodeNotConnectedToHandler`
- `debug.log` 最后一行 `not connected`
- 父壳 host log 退出码 4294930435
- `0xEA` 从 11-22 就存在，不是 12-02 才出现

第四阶段新增确认：

- Electron 44.7.0 NodeMain 无条件初始化 Crashpad
- DSH `app.asar` 全量无 `crashReporter` / handler 逻辑
- 安装树无独立 `crashpad_handler.exe`
- 当前 shell 带 Doubao 的 pipe 变量，可解释跨应用 0xEA
- `0xEA` 会使注册失败，进而导致 `not connected` 与 `0xFFFF7003`

## 10. 大白话总结

这次不是“DSH 自己写了个崩溃码 0xFFFF7003”，而是它想存崩溃现场，却发现根本没连上“收尸的” Crashpad 进程，于是按 Crashpad 的规矩自杀了，留下这个“没连上”的码。DSH 是拿 Electron 当 Node 跑的，Electron 的 Node 模式一定会去注册 Crashpad；但 DSH 安装包里没有自己的 crashpad_handler，当前机器上又有一个豆包的 Crashpad 管道变量，DSH 很可能注册到了豆包的 handler 上，协议对不上，就一直报 0xEA，最后真出事时存不了 dump。这个链条能解释“为什么没 dump、为什么是这个退出码”，但解释不了“最初到底是什么异常”。内存不足弹窗时间上挨得很近，但目前没有 dump、没有 WER、没有 BugCheck，不能把内存不足直接写成原因。
