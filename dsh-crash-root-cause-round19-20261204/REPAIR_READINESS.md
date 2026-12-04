# 修复准备度

## 1. 结论

**H（是否具备编写最小修复补丁条件）= NO（针对根因）。**  
当前没有原始异常、没有 dump、没有稳定复现路径。任何声称“修根因”的补丁都只能是猜测，不能部署。

但有三类**非根因**工作已经具备条件：

1. **诊断加固**：只加日志/采样，不改业务；
2. **生命周期加固**：8777 的 PID/退出/清理/重复启动防护；
3. **权限回归修复**：`bridge_context` 在 `agentIsolation` 关闭时对群聊非号主恢复只读。

这三类都不是“崩溃根因修复”，不能混称。

## 2. 根因修复的前置条件

| 条件 | 当前 | 说明 |
|---|---|---|
| 原始异常类型/异常码 | 否 | 只有 `0xFFFF7003` 次生码 |
| faulting module / 线程 / 地址 | 否 | 无 dump、无栈 |
| 可复现步骤 | 否 | 12-02 一次；11-22/25 有同类 host 退出但码不同 |
| 逐进程资源曲线 | 否 | 无 15:47 Working Set/Private Bytes/Commit |
| Crashpad handler/pipe 身份 | 否 | 历史环境 UNKNOWN |
| 变更前后对照 | 部分 | 五文件有 diff，但没有调用级证据 |
| 隔离环境 | 否 | 当前 Hyper-V 不可用；未创建 VM |

**没有以上 1–4，不应写“根因补丁”。**

## 3. 可以先做的诊断性加固（需批准，非生产直接部署）

### D-1 原始异常记录

- 在 DSH 启动前/插件内记录 `uncaughtException`、`unhandledRejection`、`process.on('exit')`；
- 记录 `process.memoryUsage()`、V8 heap、活跃句柄/请求数；
- 只读日志，不改变业务分支；
- 在隔离环境验证后再考虑受控生产窗口。

### D-2 Crashpad 身份记录

- 记录 DSH 启动时的 `CHROME_CRASHPAD_PIPE_NAME`（脱敏）；
- 记录 handler PID/命令行/pipe 名/database 路径；
- 不要假设当前豆包 pipe 就是 12-02 DSH 的 pipe；
- 目标：确认 `0xEA` 到底是哪个 handler 返回的。

### D-3 转储

- WER LocalDumps 或 ProcDump，仅对 `DeepSeek Harness.exe`；
- 需要修改注册表/额外工具，属于生产配置变更，必须单独批准；
- 优先在隔离环境验证转储路径和磁盘空间。

### D-4 资源采样

- 30–60 秒采集 DSH/Electron/Node/豆包/8777 的 Working Set、Private Bytes、Commit、Handle、Thread；
- 同时采集系统 Commit Limit、Committed Bytes、Pool Paged/Nonpaged；
- 目标：确认 15:47 是“系统 commit 压力”还是“单进程 native 分配失败”。

## 4. 可独立于根因的生命周期加固

### L-1 8777 PID 与退出监听

当前 `index.js:1285-1287`：

```js
const child=spawn(process.execPath,[...],{detached:true,stdio:'ignore',cwd:here});
child.unref();
log('本地模型网关已启动...');
```

缺口：

- 没有保存 `child.pid`；
- 没有 `exit/error/close` 监听；
- 没有 `kill`/dispose；
- 端口探测与 spawn 之间没有并发保护。

建议（隔离环境验证后）：

1. 记录 `child.pid` 到 bridge 日志/状态；
2. 加 `error`/`exit` 监听（只记录，不重启）；
3. `ctx.effect` 的 dispose 里做 `child.kill()`（仅在确认它是本插件启动的实例时）；
4. 加一个“启动中”标志/互斥，避免两个 apply 同时 spawn；
5. 不要在未确认 Job 归属前假设 `detached` 会 breakaway。

**这不是本次崩溃的根因修复**；它解决的是“无法确认 8777 PID/退出/残留”的取证缺陷。

### L-2 `bridge_context` 只读回归

当前 `index.js:11273`：

```js
const recallReadOnly=settings.agentIsolation?.enabled===true&&(Boolean(recallAgent?.agentId)||!privateOwner);
```

旧语义是：

```js
const recallReadOnly=Boolean(recallAgent?.agentId)||!privateOwner;
```

差异：`agentIsolation` 关闭时，群聊非号主的 `recallReadOnly` 从 true 变 false，可能导致 expression uses/applications 写入。  
建议恢复旧语义，或在 `privateOwner` 判定处单独处理；这是**权限回归修复**，不是崩溃修复。

### L-3 `soul.collectEvents` 有界化

当前 `index.js:11019` 会遍历所有 scope、`snapshot` 所有 events，再 `out.push`。若未来开启 `soulDistill`，建议：

- 先按 `lastAt`/`maxEvents` 过滤，再物化；
- 限制单次 `eventsAll` 数量；
- 避免在 tick 内对全部 scope 做完整 snapshot。

当前 `soulDistill` 关闭，不需要立即改。

### L-4 `importance.save` 异步/有界化

当前 `importance-index.js:119-133` 是同步全量读写；`memory-hub.js:50-52` 已有 500ms 去抖。若未来开启 `importanceIndex`，建议：

- 用异步写/队列，避免阻塞事件循环；
- 限制单次序列化大小；
- 保留原子 rename 与 `.bak`。

当前 `importanceIndex` 未开启，不需要立即改。

## 5. 不建议做的事

- 不要因为“五文件在崩溃前改过”就回滚五文件；没有因果证据，回滚可能引入新风险。
- 不要因为“8777 可疑”就杀 8777 或改 launcher 清理列表；先确认 PID/Job 归属。
- 不要为了拿 dump 直接改生产 Crashpad 配置；先在隔离环境验证。
- 不要在生产上启用 `unhandledGuard`/`soulDistill`/`importanceIndex` 来“顺便采集”；这些会改变行为。
- 不要把 `0xFFFF7003` 当根因去写补丁。

## 6. 建议的下一步顺序

1. **批准受控下一次启动**（隔离环境优先）；
2. 采集原始异常 + 逐进程资源 + Crashpad 身份；
3. 若仍无 dump，申请 WER LocalDumps/ProcDump；
4. 拿到原始异常后，再判断是 DSH/Electron 上游问题、插件问题还是资源问题；
5. 只有确认代码路径后，才写最小修复补丁；
6. 修复补丁先在隔离环境回归，再谈生产部署。

**当前生产保持原样；本阶段未启停任何服务。**
