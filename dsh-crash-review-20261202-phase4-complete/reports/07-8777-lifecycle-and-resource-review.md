# 8777 辅助进程生命周期与资源占用调查

**第四阶段补充审查（只读）**

- 取证窗口：2026-12-02 20:51–20:59 +08（用户本地 19:51–19:59，UTC+07）
- 审查对象：`dsh-im-bridge` 的本地模型网关（127.0.0.1:8777）
- 审查范围：源码调用链、生命周期、历史进程/日志、资源证据、必要性与设计建议
- 当前状态：`DeepSeek Harness` 0 个、`launcher.ps1` 0 个、`local-model-server.mjs` 0 个、8777/8787 无监听、3000 有 1 个监听
- 本轮约束：未执行一键启动，未启动/停止/杀死 DSH、launcher、bridge 或 8777；未修改任何生产文件；未访问记忆正文、索引、人格数据；六开关保持 false

## 0. 结论先行

| 问题 | 结论 | 证据等级 |
|---|---|---|
| 8777 是怎么启动的 | DSH 加载桌面版 dsh-im-bridge 插件时，`ctx.effect` 探测 8777；未监听就以 `process.execPath`（即 `DeepSeek Harness.exe`）spawn `local-model-server.mjs` | A：源码 + 历史命令行 |
| 是否保存 PID/ChildProcess | **否**。只有局部变量 `const child`，随后 `child.unref()`；没有全局引用、PID 文件或状态记录 | A：源码 |
| 是否监听 exit/error/close | **否**。父插件没有挂任何子进程事件；启动后立即写“已启动”，不等待 `/health` | A：源码 |
| 是否有明确清理逻辑 | **没有代码级清理**。`ctx.effect` 的 dispose 返回 `()=>{}`；`local-model-server.mjs` 有 `close()`，但父插件从不调用 | A：源码 |
| 外部兜底 | launcher 的 `KILL_ON_JOB_CLOSE` Job Object 是唯一可靠的外部兜底；退出精确清理列表 `8787/5173/6099/3000/3001` **不含 8777** | A：launcher 源码 |
| 会不会反向调用主 DSH | **不会直接调用**。工具会话是反向轮询：8777 只挂起待执行工具，bridge 自己轮询并执行；网关不接受 callback URL | A：broker 源码 |
| 会不会创建其他子进程 | **8777 自身不会**。完整源文件与 45 个递归依赖中，`child_process/spawn/spawnSync/execFile/fork` 命中为 0。它可通过反向工具请求宿主执行 `bridge_*` 工具，子进程归属宿主工具，不归属 8777 | A：源码 + 递归扫描 |
| 是否是小鱼基本聊天必要依赖 | **当前配置下不是**。`localChat.enabled=false`，`askModel()` 直接走 API，`routeLocalTurn()` 被跳过；语音也关闭 | A：源码 + 当前 settings |
| 12 月 2 日崩溃是否是 8777 的资源压力导致 | **不能认定**。8777 是独立进程、会增加基线提交内存，但没有任何 Working Set/Private Bytes/Commit/句柄/线程数据；15:13–15:48 也没有 8777 任务日志，倾向 idle。它是低置信度、次要叠加项，不是已证实主因 | A/B 为过程证据；C 为推断；D 为未知 |

## 1. 8777 启动机制：完整调用链

### 1.1 生产插件位置

`D:\iT\dsh-home\profiles\desktop\node_modules\dsh-im-bridge` 是一个符号链接，目标为 `..\..\..\..\dsh-im-bridge`，即 `D:\iT\dsh-im-bridge`。

- `D:\iT\dsh-im-bridge\index.js`：978,578 B，SHA256 `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A`
- 桌面部署副本 `...\profiles\desktop\node_modules\dsh-im-bridge\index.js`：同字节、同 SHA256
- `D:\iT\dsh-im-bridge\local-model-server.mjs`：83,837 B，1,199 行，SHA256 `210E586406DF9C8DD58C79FC1BF3693822BC47C2F84AEDBB7FBD1A607061AC1F`
- 桌面部署副本 `...\local-model-server.mjs`：同字节、同 SHA256

历史 launcher 日志中的 8777 命令行确认实际进程形态：

```text
"C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\DeepSeek Harness.exe" D:\iT\dsh-im-bridge\local-model-server.mjs
```

这说明 `process.execPath` 在 DSH 进程内就是 `DeepSeek Harness.exe`，不是 `node.exe`。

### 1.2 调用链

```text
DSH 加载桌面版 dsh-im-bridge/index.js
  └─ ctx.effect(...) 注册时执行一次（index.js:1280）
       ├─ isDesktop = process.platform === 'win32'（device-platform.js:8）
       ├─ TCP connect 127.0.0.1:8777，500 ms 超时（index.js:1281）
       ├─ 若已监听：直接 return，不启动、不接管、不记录身份
       └─ 若未监听：
            ├─ here = dirname(fileURLToPath(import.meta.url))
            ├─ 检查 here/local-model-server.mjs 存在
            ├─ spawn(process.execPath, [local-model-server.mjs], {
            │     detached: true,
            │     stdio: 'ignore',
            │     cwd: here
            │   })（index.js:1285）
            ├─ child.unref()（index.js:1286）
            └─ log('本地模型网关已启动…')（index.js:1287）
```

**关键点：** `ctx.effect` 的回调在插件注册时运行，不是“每次有本地请求时才运行”。因此只要桌面版插件被加载，即使 `localChat.enabled=false`、语音关闭，也会尝试启动 8777。

### 1.3 spawn 实际参数

| 参数 | 实际值 | 说明 |
|---|---|---|
| executable | `process.execPath` | 在 DSH 内即 `DeepSeek Harness.exe`；历史命令行已证实 |
| args | `[join(here,'local-model-server.mjs')]` | 只传脚本路径，无其他参数 |
| `cwd` | `here` | 插件目录；因符号链接，实际可解析到 `D:\iT\dsh-im-bridge` |
| `env` | **未显式传入** | 继承 DSH 进程环境；没有覆盖 |
| `stdio` | `'ignore'` | 子进程 stdout/stderr 被丢弃；启动日志只写在父 bridge |
| `detached` | `true` | Windows 上创建独立进程组/控制台语义；不随父进程控制台关闭 |
| `windowsHide` | **未设置** | Node 默认 `false`；没有显式隐藏窗口 |
| `shell` | 未设置 | 默认 `false`，不经过 cmd.exe |
| `uid/gid` | 未设置 | 不适用 Windows |

### 1.4 子进程对象、PID 与事件

`index.js:1285-1288` 中：

- `const child` 只存在于该异步 IIFE 的局部作用域；
- 只执行 `child.unref()`，没有 `child.pid` 保存；
- 没有 `child.on('exit')`、`child.on('error')`、`child.on('close')`；
- 没有 `child.kill()`、没有 PID 文件、没有状态文件、没有 `child.send()` IPC；
- 没有等待 `/health` 或端口真正 listen；spawn 成功后立即写“已启动”。

因此父插件对 8777 的生命周期是“发后不管”（fire-and-forget）。

### 1.5 8777 服务自身

`local-model-server.mjs` 是独立 HTTP 服务，不是 DSH 的模块内服务：

- 起点：`startLocalModelServer()` → `createLocalModelServer()` → `server.listen(port, '127.0.0.1')`（1181-1190）
- 默认端口 8777；可用 `LOCAL_AI_PORT` 覆盖（1182）
- 只监听 127.0.0.1，不对外网卡开放
- 暴露 `/health`、`/v1/models`、`/v1/chat/completions`、`/v1/local/turn`、`/v1/local/tools/*`、`/v1/audio/speech`、`/v1/local/capabilities`、`/v1/local/status` 等
- `close()` 存在（1173-1177），但只有调用方能关闭；父插件从未调用
- 没有 `process.on('SIGTERM')` / `SIGINT` / `exit` 处理；被外部杀死时直接退出
- 完整文件没有 `child_process` 导入，也没有 `spawn/spawnSync/execFile/fork`

### 1.6 8777 是否反向调用主 DSH 或创建其他子进程

**不直接调用主 DSH。**

`local-tool-broker.js:8-10` 原文：

```text
Reverse requests: only the initiating host polls and executes its own tools.
The gateway never accepts a callback URL or executes a host command itself.
```

实际流程是：

1. bridge 调 `/v1/local/tools/session` 注册工具描述；
2. 8777 在本地 turn 中需要工具时，把调用放入 session 队列；
3. bridge 自己轮询 `/v1/local/tools/poll`；
4. bridge 在自己的宿主进程里执行 `bridge_*` 工具；
5. bridge 把结果回传 `/v1/local/tools/result`。

因此 8777 没有 DSH 的地址、没有 callback URL、没有直接执行宿主命令。它可以请求宿主工具，但执行者和子进程归属是宿主 bridge。

**递归依赖扫描结果：**

- 以 `local-model-server.mjs` 为起点，递归解析 45 个相对导入文件；
- `child_process` / `spawn` / `spawnSync` / `execFile` / `fork` 命中：**0**；
- `8787` / `127.0.0.1:3000` / `app.relaunch` / `CHROME_CRASHPAD` 命中：**0**；
- 唯一出现“DeepSeek Harness”的 `tone-routing.js` 只是错误文案和提示词，不是网络回调。

结论：**8777 自身不创建其他子进程，也不直接回调主 DSH。**

## 2. 生命周期与清理逻辑

### 2.1 三个层级

| 层级 | 发生什么 | 8777 是否被清理 | 证据 |
|---|---|---|---|
| 插件卸载/重载 | `ctx.effect` 的 dispose 执行 `return ()=>{}` | **否**；没有 kill、没有 close | `index.js:1288` |
| bridge 进程异常退出 | 没有 `process.on('exit')`、没有 supervisor、没有 watchdog | **否**；8777 可能继续监听 | 源码；历史 6 个 DSH 进程 |
| DSH shell / launcher 退出 | launcher `CloseHandle(job)` 触发 `KILL_ON_JOB_CLOSE` | **是，但只靠 Job Object** | `launcher.ps1:478` |
| DSH 直接在 Job 外启动 | 没有 Job 兜底 | **否**；detached + unref 可成孤儿 | 代码风险，未观测到 |

`launcher.ps1` 的退出精确兜底：

```text
Remove-StaleByPort ([int[]]@(8787, 5173, 6099, 3000, 3001))
```

**不包含 8777。** 这意味着正常退出完全依赖 Job Object；如果 Job 未生效、launcher 被异常终止但句柄未关、或 DSH 在 Job 外启动，8777 没有第二道清理。

### 2.2 12 月 2 日的实际时序

| 时间 | 事实 | 证据 |
|---|---|---|
| 15:12:51 | launcher 启动，创建 Job | `launcher.log` L597-598；PID 46448 |
| 15:12:58 | DSH shell 启动，PID 43432 | `launcher.log` L603；crash host log `shell pid: 43432` |
| 15:13:10.520 | 一个 DSH 进程 33672 创建 | 15:32 探针 |
| 15:13:10.536 | bridge 记录“本地模型网关已启动” | `bridge.log` L9306 |
| 15:32:54 | 7 个 DSH 进程：32372、33672、34724、38664、43432、46876、48212 | `probe-hourly-20261202-153254.json` |
| 15:47:45 | System Application Popup 26：虚拟内存不足 | System 事件 |
| 15:48:23 | bridge.log 最后一行 | `bridge.log` |
| 15:48:54 | launcher WMI 查询失败：内存不足；未进入退出清理 | `launcher.log` L606 |
| 15:49:18 | DSH crash host log 创建；desktop host 退出码 0xFFFF7003 | phase4 crashpad 报告 |
| 16:05:02 | 6 个 DSH 进程；48212 消失；33672 仍在；launcher 46448 仍在 | 探针 |
| 17:05:02 | 6 个 DSH 进程；33672 仍在；launcher 46448 仍在 | 探针 |
| 18:05:02 | DSH 0 个；launcher 46448 消失 | 探针 |
| 20:05:02 | DSH 0 个；launcher 0 个 | 最新小时探针 |
| 20:59 | 当前 DSH 0、launcher 0、8777 0、8787 0 | 本轮只读检查 |

**关键推断（不是命令级确认）：**

- 33672 创建于 15:13:10.520，bridge 在 15:13:10.536 记录网关启动，相差 16 ms；它是 7 个 DSH 进程中唯一一个在该毫秒窗口创建的。
- 因此 **33672 是 8777 helper 的可能性很高**，但没有历史命令行/父 PID 证据，不能写成“已确认”。
- 48212 在 15:32 之后消失，16:05 不再出现；它更可能是 DSH 的 desktop host 子进程，而不是 8777。因为 crash log 说 desktop host 在 15:49 退出，而 48212 是唯一一个在 16:05 消失的 DSH PID。这也是推断。
- 33672 在 16:05、17:05 仍然存在，说明 8777（如果是 33672）在 desktop host 退出、bridge 停止后仍然存活；但它没有在 DSH shell 43432 退出后继续存活——43432 在 17:05 仍在，18:05 与 33672 一起消失。
- launcher 46448 在 16:05、17:05 仍在，18:05 消失。它很可能是因内存压力/外部终止/自身异常而结束；没有新的 `DSH 已确认退出` 日志。它一消失，Job 句柄关闭，整个 DSH 进程组（含 33672）被内核清空。

### 2.3 历史启动与清理记录

- `bridge.log` 共 8 次“本地模型网关已启动”，从 11-27 到 12-02，每次 DSH 会话一次；没有“启动失败”，没有 `EADDRINUSE`，没有同一会话内重复启动。
- `launcher.log` 当前 28 条、旧日志 37 条，共 65 条“清理端口 8777 残留”。这些集中在手动“双击=重启”清场和旧版同关清理，不能单独作为孤儿证据；它们证明 8777 经常在 launcher 清场时还活着，而不是证明它脱离了所有 Job。
- 当前版本正常启动路径（12-02 15:12、11-28 18:18、11-28 10:38）没有在“Launcher 启动”前出现 8777 残留清理；这与 Job 在正常退出时成功清空进程组一致。

### 2.4 当前状态

- `DeepSeek Harness`：0
- `launcher.ps1`：0
- `local-model-server.mjs`：0
- 8777 listener：0
- 8787 listener：0
- 3000 listener：1（NapCat/QQ 侧）
- 最新 20:05 探针：DSH 0、launcher 0、alerts 0

## 3. 资源占用分析

### 3.1 可用的历史资源数据

**没有 8777 的逐进程资源数据。** 现有快照只记录 PID、名称、创建时间，`Cmd` 为空；没有 Working Set、Private Bytes、Commit、线程数、句柄数。

| 指标 | 主 DSH | 8777 helper | 数据来源 |
|---|---|---|---|
| 进程数量 | 7 → 6 → 0 | 无法确认（疑似 33672） | 小时探针 |
| Working Set | **无** | **无** | 无 |
| Private Bytes | **无** | **无** | 无 |
| Commit | **无** | **无** | 无 |
| 线程数 | **无** | **无** | 无 |
| 句柄数 | **无** | **无** | 无 |
| 启动前后资源变化 | **无** | **无** | 无 |
| 是否持续增长 | **无时间序列** | **无时间序列** | 无 |

系统级旁证（来自既有 phase3/4 报告，不是本轮新采样）：

- 15:47:45 System `Application Popup` 26：“Windows - 虚拟内存不足”
- 15:48:54 launcher：“主进程查询失败，状态不重置: 内存不足”
- 15:53:19、15:56:11 WMI 5858 `0x8007000E`（E_OUTOFMEMORY）
- 18:35:07 崩溃后基线：物理内存约 15.9 GiB，空闲约 8.9 GiB；提交 13.3 GiB / 上限 30.9 GiB；页面文件 PeakUsage 2,490 MB；页面文件当前使用 373 MB
- 没有 Resource-Exhaustion-Detector 事件、没有 WER 1001、没有 BugCheck、没有 DSH minidump

**不能把 18:35 的恢复基线反推为 15:47 的瞬时状态。** 18:35 时 DSH 已退出，页面文件峰值仅 2.49 GB；因此“虚拟内存不足”弹窗不能直接等同于页面文件耗尽，也不能直接认定 OOM。

### 3.2 8777 的资源画像（定性）

- 它是一个独立的 Node/Electron 进程，加载 `local-model-server.mjs` 及其 45 个依赖模块；会有一个 Node 堆、HTTP server、若干定时器/队列和临时文件句柄。
- 它默认不加载模型权重。默认配置 `backend=comfyui`、`chatWorkflow=''`、`workflowLibrary=[]`；真正的模型/显存压力在 ComfyUI 8188 或外部 modelBaseUrl，不在 8777 进程内。
- 15:13–15:48 期间，两份 `local-ai.log` 都没有 `07:xx` 条目；`local-ai.log` 和 `Temp\local-ai.log` 的最后写入都停在 13:50。没有证据表明 8777 在崩溃窗口内处理过本地任务。
- 因此它更像“空转的 HTTP 网关”，而不是“正在跑本地模型的进程”。空转仍有基线内存，但没有增长证据。

### 3.3 能不能判断资源持续增长

**不能。** 没有 15:32–15:47 的逐进程时间序列，也没有线程/句柄采样。只能确认：

- 15:32 有 7 个 DSH 进程；
- 16:05、17:05 有 6 个；
- 18:05 为 0；
- 没有看到同一会话内反复启动 8777。

这既不能证明 8777 泄漏，也不能证明它没有泄漏。

## 4. 必要性与影响评估

### 4.1 当前配置

来自 `D:\iT\dsh-home\im-bridge\settings.json`（只读、已脱敏）：

| 字段 | 值 |
|---|---|
| `autoStart` | false |
| `localChat.enabled` | **false** |
| `localChat.apiComplement` | false |
| `localChat.baseUrl` | `http://127.0.0.1:8777` |
| `voice.enabled` | **false** |
| `voice.engine` | **none** |
| `voice.localai.baseUrl` | `http://127.0.0.1:8777` |
| `comfyui.enabled` | true |
| `comfyui.baseUrl` | `http://127.0.0.1:8188` |

`settings.json` SHA256 `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B`。

### 4.2 基础聊天是否依赖 8777

**当前配置下不依赖。**

- `index.js:2680`：`if(!settings.localChat?.enabled) return askApiModel(...)`
- `index.js:6550`：`if(settings.localChat?.enabled===true && await routeLocalTurn(...)) return;`
- 当前 `localChat.enabled=false`，所以基础 QQ 聊天走 `apiModelScope` / `askApiModel`，不会调用 8777。
- 语音 `enabled=false`、`engine=none`；基础聊天也不依赖 8777 的语音接口。

**什么时候依赖：**

- 把 `localChat.enabled` 打开，切到本地模式；
- 在 DSH 模型目录中选择 `local-xiaoxiaoyu` 这类指向 8777 的本地 OpenAI 兼容 provider；
- 使用面板里的“本地模型”试聊/状态/工作流管理；
- 使用本地语音（`voice.engine=localai`）；
- 走 `/v1/local/turn` 的本地视觉/媒体/工具编排。

`bridge.log` 的模型目录确实包含 `local-xiaoxiaoyu: xiaoxiaoyu`，但同一条日志的默认模型是 `volcengine / deepseek-v4.1-flash`。所以“本地 provider 存在”不等于“当前基础聊天在用”。

### 4.3 暂时不启动 8777 会影响什么

| 功能 | 影响 | 说明 |
|---|---|---|
| 基础 QQ 聊天（当前 API 模式） | **不受影响** | `askModel` 直接走 API；`routeLocalTurn` 被跳过 |
| OneBot / NapCat 连接 | **不受影响** | 3000 侧独立；当前仍有 1 个监听 |
| 8787 面板 / web-ui | **不受影响** | 与 8777 是两个服务 |
| 本地模式聊天 | **失败/降级** | `localChat=true` 时才会请求 8777 |
| 本地 provider `local-xiaoxiaoyu` | **失败** | 该 provider 的 baseUrl 指向 8777 |
| 本地语音（localai） | **失败** | 当前 voice 关闭，但配置 baseUrl 是 8777 |
| 面板本地模型状态/试聊/工作流 | **不可用** | 依赖 8777 的 `/v1/local/*` |
| 本地视觉/媒体编排 | **不可用/降级** | 取决于是否走 `/v1/local/turn` |

### 4.4 是否可按需启动、结束后回收

**可以，且建议未来做。** 当前实现有两个浪费点：

1. `localChat.enabled=false` 时仍然启动 8777；
2. 启动后没有任何所有者、健康检查、退出事件或回收逻辑。

最小改动点（仅设计建议，本轮未实施）：

| 改动点 | 建议 | 目的 |
|---|---|---|
| `index.js:1279-1288` | 把 fire-and-forget 改为模块级 `localGateway` 管理器：保存 `child`/`pid`/`owned`，挂 `exit`、`error`、`close` | 让父插件知道子进程是谁、何时死 |
| 同处 | spawn 后等待 `/health` 200 再写“已启动”；失败则清状态并记录真实错误 | 消除“端口冲突/子进程秒退但日志说成功”的假成功 |
| 同处 | `ctx.effect` 的 dispose 返回 `stopOwnedLocalGateway()`，只杀自己拥有的 PID，且校验命令行含 `local-model-server.mjs` | 插件卸载/重载时回收，避免误杀外部 8777 |
| `launcher.ps1:469` | 在退出精确兜底中加入 8777（作为 Job 之外的第二道保险） | 防止 Job 失效或 launcher 卡死时残留 |
| 新逻辑 | 首次本地请求/首次本地 provider 选择时启动；空闲 TTL（如 10–15 分钟）后关闭；下一次需要时再启动 | 真正按需，避免 `localChat=false` 空转 |
| 新逻辑 | `/health` 返回实例 ID/启动时间；父插件只接管自己启动的实例，端口被外部占用时不冒认 | 防止把别的服务当 8777 |

不建议把 8777 的启动从“一键启动”里拆出来，也不建议要求用户逐个启动插件。上述改动都在 dsh-im-bridge 插件内部或 launcher 的退出兜底，不改变一键启动的对外流程。

## 5. 风险登记

| 风险 | 机制 | 可能性 | 现有证据 | 严重度 |
|---|---|---|---|---|
| 孤儿进程 | `detached:true` + `unref` + 无 cleanup；Job 外启动/Job 失效时无第二道清理 | 中 | 当前未观测到；Job 正常时被清空；launcher 退出列表不含 8777 | 中 |
| 重复启动/端口竞争 | 先探测端口再 spawn，存在 TOCTOU；两个宿主同时启动时都可能 spawn；一个 bind 成功，另一个 EADDRINUSE 退出 | 中 | 历史 8 次启动均未见 EADDRINUSE；但没有并发启动测试 | 中 |
| 冒认外部服务 | 只判断端口是否 open，不校验实例身份 | 中 | 源码 | 中 |
| 假成功 | spawn 后立即写“已启动”，不等 health；子进程可能秒退 | 高 | 源码；本次没有该窗口的失败日志，但机制存在 | 中 |
| launcher 卡死时长期占用 | WMI OOM 时 launcher 不退出，Job 继续持有；8777 与其余 DSH 进程继续存活 | 已在 12-02 发生 | 16:05/17:05 6 个 DSH；18:05 才清空 | 中 |
| 子进程崩溃后无自愈 | 没有 exit/error 监听、没有 retry；插件下次加载才会再探测 | 高 | 源码 | 低/中 |
| 隐藏窗口/控制台 | `windowsHide` 未设置，默认 false；`stdio:ignore` 通常无输出 | 低 | 源码 | 低 |

## 6. 12 月 2 日资源压力：证据、推测、未知

### 6.1 已有证据（A/B）

1. 8777 在 15:13:10 启动，是当时 7 个 `DeepSeek Harness` 进程之一；`33672` 与启动日志时间相差 16 ms，疑似 8777。
2. 15:47:45 系统弹出“虚拟内存不足”；15:48:54 launcher WMI 查询报内存不足；15:53/15:56 WMI 仍 E_OUTOFMEMORY。
3. 15:32 有 7 个 DSH 进程；16:05、17:05 有 6 个；18:05 为 0。
4. 15:13–15:48 没有 8777 的任务日志；两份 local-ai 日志最后写入都在 13:50。
5. 没有 8777 的 Working Set/Private Bytes/Commit/线程/句柄数据；没有 Resource-Exhaustion 事件；没有 dump。

### 6.2 合理推测（C）

- 8777 是一个额外的 Node/Electron 进程，必然占用一部分基线提交内存；在系统已经出现“虚拟内存不足”的环境里，任何额外进程都是叠加压力。
- 但它默认不加载模型权重，且窗口内没有本地任务日志，倾向 idle；因此它的增量更可能是“基线占用”，而不是“持续增长/模型加载”。
- 12-02 的 DSH shell 本身是 Electron 多进程结构（7 个进程），加上 ComfyUI/其他应用，系统级压力来源不止 8777。把 8777 单独当成主因，证据不足。
- 16:05/17:05 的 6 个 DSH 进程说明 launcher 卡住时整窝进程（可能含 8777）会继续存活；这会延长资源占用时间，但不等于它是崩溃起点。

### 6.3 未知（D）

- 8777 在 15:47:45 的实际 Working Set / Private Bytes / Commit；
- 33672 是否 100% 是 8777（没有命令行/父 PID 证据）；
- 8777 在 15:47–15:48 是否仍存活、是否已退出；
- 是否有内存持续增长、句柄/线程泄漏；
- 15:47 的“虚拟内存不足”具体由哪个进程/哪类提交触发；
- launcher 46448 在 17:05–18:05 之间如何结束（无日志、无事件）；
- 8777 对崩溃的因果贡献度。

### 6.4 最终判断

**8777 有可能成为资源压力的“叠加项”，但没有证据证明它是 12 月 2 日 DSH 崩溃的资源压力主因。**

- 若问题问“是否可能”：**是，理论上可能**，因为它是独立进程，会增加提交内存。
- 若问题问“是否有证据”：**没有足够证据**。缺少逐进程资源数据，且窗口内没有本地任务日志。
- 置信度：**低**（作为次要叠加项）；**不能**列为已证实原因。
- 更合理的优先级：先查 DSH/Electron 多进程、ComfyUI/模型服务、系统提交压力；8777 作为“可控的额外进程”做生命周期修复，而不是先当做崩溃元凶。

## 7. 下一步验证设计（不实施）

若龙娘和老大批准下一次受控运行，建议只做观测，不启动生产服务：

1. 启动前记录父进程 PID、命令行、完整环境变量（脱敏保存）。
2. DSH 启动后每 30–60 秒抓一次进程快照：PID、PPID、CommandLine、WorkingSet、PrivateBytes、Commit、Threads、Handles。
3. 以 15:13:10 的 8777 启动点为分界，比较前后 5 分钟的增量。
4. 在 `localChat=false` 与 `localChat=true` 两种配置下各跑一次空转/一次本地请求，分离“基线占用”和“任务占用”。
5. 记录 8777 的 `/health`、`/v1/local/status`、`local-ai.log`，确认是否 idle。
6. 不修改 settings/index/local-model-server/launcher；不启动 8777；不杀进程。

## 8. 交付物与指纹

本目录：

`D:\iT\dsh-crash-review-20261202-phase4-8777-supplement`

| 文件 | 内容 |
|---|---|
| `8777-lifecycle-and-resource-review.md` | 本报告 |
| `evidence/01-index-spawn-context.txt` | index.js spawn 上下文 |
| `evidence/02-local-model-server-boundary.txt` | 服务入口、close/listen、无子进程 |
| `evidence/03-tool-broker-reverse-only.txt` | 反向工具边界 |
| `evidence/04-launcher-8777-lifecycle.txt` | launcher 启动/退出清理与 Job |
| `evidence/05-routing-and-necessity.txt` | 基础聊天 API 路由与设置字段 |
| `evidence/06-observation-process-timeline.csv` | 5 个探针的 DSH/launcher 时间线 |
| `evidence/07-bridge-gateway-starts.csv` | 8 次网关启动记录 |
| `evidence/08-launcher-8777-cleanups.csv` | 65 条 8777 清理记录 |
| `evidence/09-local-ai-log-window.csv` | 两份 local-ai 日志的时间窗检查 |
| `evidence/10-current-state.txt` | 当前只读状态 |
| `evidence/11-source-hashes.csv` | 源码/日志/探针 SHA256 |
| `evidence/12-recursive-import-scan.txt` | 45 个依赖的递归扫描 |
| `SECURITY_SCAN.txt` | 上传前凭据与敏感信息扫描记录（PASS，0 命中） |
| `SHA256SUMS.txt` | 交付文件 SHA256（不含本地构建脚本） |
| `MANIFEST.csv` | 交付文件大小与 SHA256（不含本地构建脚本） |

`build-evidence.ps1` 为本地复现脚本，仅保留在审查目录，不纳入上传清单与 SHA256SUMS。

关键源码哈希：

- `index.js`：`865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A`
- `local-model-server.mjs`：`210E586406DF9C8DD58C79FC1BF3693822BC47C2F84AEDBB7FBD1A607061AC1F`
- `local-tool-broker.js`：`53BA56711F417C1FE9726D35A8D20C2A4FBB86FF2D6EB270A85DAA47655874AB`
- `launcher.ps1`：`E71EFFCFCAACC7E07293E9D6884F78AD9CD9870B994D90D9691CD1FCED7F3882`
- `launcher.json`：`E0369098691030D708AE3B5AAD2776D06D3BA2B0B5D3AADFB0EE0E3839ABFE79`
- `settings.json`：`1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B`
- `bridge.log`：`BBDD43A1E1B14EB6D1CA1EB3FA5AAA445D4587F043DAC983BDC143DA28A644F3`
- `launcher.log`：`5E031F957F40FDFB2DA93F103DBD3A4B152E51A7962553B3FB4BF377EDF7CB0D`

### 8.1 上传前凭据与敏感信息扫描

- 扫描对象：本地审查目录中的报告、12 份证据、构建脚本、SHA256SUMS、MANIFEST（扫描记录不扫描自身）
- 令牌/密钥规则：私钥头、OpenAI/GitHub/Slack/AWS/Google 令牌、Bearer/Authorization/Cookie 头、api_key/secret/password/access_token/refresh_token/client_secret 赋值
- 个人标识规则：`private:<QQ>`、9–11 位连续数字、邮箱、中国大陆 18 位身份证
- 结果：**0 命中**，结论 PASS
- 记录：`SECURITY_SCAN.txt`


GitHub 上传后的逐文件 Raw 回读结果见 `REMOTE_INDEX.md`（该文件在上传完成后生成，不参与本轮 SHA256SUMS）。

## 9. 大白话总结

8777 是 dsh-im-bridge 在 DSH 启动时顺手拉起来的一个本地模型小网关。代码只检查端口开没开，没开就 spawn 一个 `DeepSeek Harness.exe` 跑 `local-model-server.mjs`；spawn 完就 `unref`，既不留 PID，也不听 exit/error，也没有退出清理。正常情况靠 launcher 的 Job Object 在退出时把整窝进程杀掉；但 launcher 自己卡住时（12 月 2 日就是 WMI 报内存不足卡住了），8777 会跟着其他 DSH 进程一起多活一阵，直到 launcher 消失才被清掉。

它不直接回调主 DSH，也不会自己再造子进程；工具调用是 bridge 主动去轮询、bridge 自己执行。当前 `localChat=false`、语音也关着，所以基础聊天走云端 API，不靠 8777。只有切本地模式、选本地 provider、用本地语音或面板本地模型功能时才需要它。

资源方面，现有快照只有进程名和 PID，没有 Working Set/Private Bytes/Commit/句柄/线程数据；15:13–15:48 也没有 8777 的任务日志。因此只能说它是个“额外进程、会增加一点基线内存”，不能证明它是 12 月 2 日崩溃的资源压力主因，最多算低置信度的次要叠加项。下一步要做的是补逐进程资源采样和生命周期管理，不是现在去动生产。
