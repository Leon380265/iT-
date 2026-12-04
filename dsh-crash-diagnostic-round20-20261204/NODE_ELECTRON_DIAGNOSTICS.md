# NODE_ELECTRON_DIAGNOSTICS

## 1. 当前事实

| 检查项 | 结果 |
|---|---|
| DSH Electron 版本 | `44.7.0` |
| DSH 内置 Node 版本 | `24.21.0` |
| 生产代码 `index.js` / `soul.js` 中的 `uncaughtException` 监听 | 未发现 |
| 生产代码中的 `unhandledRejection` 监听 | 未发现 |
| 生产代码中的 `process.on` 崩溃监听 | 未发现 |
| `bridge.log` / `launcher.log` 中的 `uncaughtException`/`unhandledRejection`/`FATAL ERROR` | 未发现 |
| DSH host/renderer crash log 中的 `uncaughtException` | 0 |
| DSH host/renderer crash log 中的 `unhandledRejection` | 0 |
| DSH crash log 中的 `heap out of memory`/`OOM`/`ENOMEM` | 0 |
| DSH minidump / Node diagnostic report | 无 |
| 生产代码是否被修改 | **否** |
| 是否通过启动参数改变生产 DSH | **否** |

## 2. 现有崩溃日志说明了什么

当前 `%APPDATA%\@deepseek-ai\dsh-desktop\logs` 有：

- 6 份 host crash log；
- 6 份 renderer crash log；
- 12-02 15:49:18 的 host crash log 仍存在。

这些日志是 Electron 崩溃页/宿主日志，不是 Node 异常栈，也不是 dump。它们能提供退出码、Electron 版本、部分宿主信息，但不能提供 faulting module、异常码或原始调用栈。

## 3. 三类异常要分开

| 类型 | 典型证据 | 当前状态 |
|---|---|---|
| JS 未捕获异常 | `uncaughtException`、`unhandledRejection`、Node stack | 无监听、无日志 |
| V8 heap OOM | `FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory` | 未发现 |
| 原生/Electron 崩溃 | Crashpad dump、WER、Application Error 1000、faulting module | 无 dump、无 1000/1001 |

**不能把“没有 JS 异常日志”写成“没有 JS 异常”。** 没有监听和没有 dump 时，默认进程可能直接退出，不留下栈。

## 4. 后续沙盒验证方案

> 以下全部在隔离副本/沙盒中进行；本阶段不修改生产代码，不改变生产启动参数。

### 4.1 JS 异常监听（沙盒）

在沙盒入口增加最小监听器：

```js
process.on('uncaughtException', (err, origin) => {
  // 只写沙盒日志，不吞异常
  console.error('[sandbox uncaughtException]', origin, err && err.stack || err);
  process.abort(); // 或 process.exit(1)，必须让失败可见
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('[sandbox unhandledRejection]', reason && reason.stack || reason);
  process.exit(1);
});
```

要求：

1. 不能吞掉异常后继续运行；
2. 不能把监听器加到生产 `index.js`；
3. 沙盒日志路径独立，不写生产 `bridge.log`；
4. 记录 PID、启动时间、异常类型、栈、退出码。

### 4.2 Node 运行时诊断（沙盒）

候选参数（需在 Node 24.21.0 沙盒中逐项验证，不直接用于生产）：

```text
--trace-uncaught
--report-on-fatalerror
--report-on-signal
--report-directory=<sandbox>\reports
--report-filename=dsh-diagnostic-<pid>.json
```

说明：

- `--trace-uncaught` 让未捕获异常打印栈；
- diagnostic report 可包含 JS 栈、加载模块、资源使用等；
- 这些参数会改变运行时行为/开销，只能在沙盒验证；
- Electron 主进程是否透传 Node 参数、是否影响 renderer，必须实测；
- 不建议在生产 DSH 上直接加 `--abort-on-uncaught-exception`，除非已确认它能配合 WER/ProcDump 落 dump。

### 4.3 Electron crashReporter（沙盒）

Electron 可在主进程启动早期设置 `crashReporter.start({ uploadToServer: false, ... })`，但：

- DSH 已经使用 Crashpad，重复初始化可能冲突；
- 生产代码不能改；
- 沙盒副本必须先验证 database 路径、handler 身份、dump 生成；
- 若启用 `uploadToServer: false`，只落本地，不上传。

### 4.4 进程级 dump 配合

- Node/Electron 的 JS 异常优先用 sandbox listener + diagnostic report；
- 原生崩溃用 WER LocalDumps 或 ProcDump（见对应文档）；
- 不要同时开三套 full dump，先验证链路再叠加。

## 5. 沙盒验收清单

| 项 | 通过标准 |
|---|---|
| JS 未捕获异常 | 日志含类型、栈、PID、退出码 |
| Promise rejection | 日志含 reason 栈，进程退出可见 |
| V8 OOM | 日志含 `FATAL ERROR` 与 heap limit，或 diagnostic report |
| Electron native crash | 生成可读 dump，或至少 WER/Application Error 证据 |
| 退出码 | 与生产 12-02 的 `0xFFFF7003` 区分：Node 正常退出/abort 不会等于 Crashpad 次生码 |
| 不污染生产 | 沙盒目录、独立 profile、独立日志、独立 dump |

## 6. 结论

**Node/Electron 诊断：当前只有“日志观察”，没有“异常捕获”。**

- 生产代码没有 `uncaughtException`/`unhandledRejection` 监听；
- 没有 Node diagnostic report、没有 V8 OOM 记录、没有 dump；
- 下一阶段若只采资源曲线，仍可能看不到原始异常；
- 任何监听器/启动参数都必须先在沙盒验证，不能直接改生产。
