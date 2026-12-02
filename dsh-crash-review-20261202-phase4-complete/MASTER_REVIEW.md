# DSH 崩溃故障调查与修复项目：第四阶段完整源码审查包

- 审查对象：2026-12-02 15:49:17 DSH 宿主退出 `4294930435`（`0xFFFF7003`）
- 审查性质：**只读取证 + 源码全文归档 + 风险分析**；不修改生产文件，不启动/停止/重启 DSH/launcher/bridge/8777，不装配/回滚，不访问 memory-hub 或真实记忆
- 审查目录：`D:\iT\dsh-crash-review-20261202-phase4-complete`
- 生产根：`D:\iT\dsh-im-bridge`、`D:\iT\digital-life-core`、`C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness`
- 时间基准：2026-12-02 22:19 +08（UTC+8）；`agentWriteVerdict` 勘误于 22:28 补入
- 开关基线：`agentIsolation`、`handoffMemo`、`soulDistill`、`importanceIndex`、`importanceFilter`、`unhandledGuard` 全部 false；19:34 与 22:19 两次核对一致，settings SHA256 未变

## 0. 结论速览

| 问题 | 结论 | 置信度 | 证据层 |
|---|---|---|---|
| `0xFFFF7003` 是什么 | Crashpad `kTerminationCodeNotConnectedToHandler`；请求 dump 时未连上 handler，`DumpAndCrash` 自杀 | 高 | 事实 |
| 为什么没有 dump | Crashpad 从未成功注册；`not connected` 是次生码路径，WER 也没有被注册为 dump 通道 | 高 | 事实 |
| DSH 有没有自己的 Crashpad handler | 安装树无独立 `crashpad_handler.exe`；`app.asar` 全量无 `crashReporter` / `CHROME_CRASHPAD_PIPE_NAME` / `crashpad_handler` 命中 | 高 | 事实 |
| `0xEA` 是什么 | `TransactNamedPipe` 的 `ERROR_MORE_DATA`；命名管道消息模式响应长度/协议不匹配，注册返回 false | 高 | 事实 + 源码片段 |
| `0xEA` 是否 12-02 才出现 | 不是。首条 11-22 14:45:19；12-02 15:47:33 仍有；长期存在 | 高 | 事实 |
| DSH 是否注册到了 Doubao 的 Crashpad | 当前 shell 的 pipe 指向 Doubao PID 48152/handler 49056；如果 DSH 父进程带同一变量，NodeMain 会注册到 Doubao handler | 中高（推测） | 推测 B1 |
| 原始异常是什么 | **未知**。无 minidump、无 Application Error、无 WER 1001、无 BugCheck、无宿主内部异常栈 | 未知 | 未知 C1 |
| 五个 bridge 文件是否导致崩溃 | **没有因果证据**。只有同期变更 + 静态风险；白名单改动已由 `operation-policy` 接线，但覆盖范围仍需运行时确认 | 低（作为原因） | 推测 B4 |
| 8777 是否导致崩溃 | 不能认定。它是额外进程、会增加基线提交内存；无逐进程资源数据，窗口内无本地任务 | 低（次要叠加项） | 推测 B5 |
| organ 警告是否导致崩溃 | 不能认定。六份历史 host log 每份都有同样两条警告，退出码各不相同 | 低 | 推测 B6 |
| 资源压力是否存在 | 存在：15:47:45 虚拟内存不足弹窗；15:48:54 launcher 内存不足；15:53/15:56 WMI `E_OUTOFMEMORY` | 高（现象） | 事实 |
| 资源压力是否等于 DSH OOM | **不等于**。没有 15:47 逐进程 Working Set/Private Bytes/Commit/句柄数据；18:35 基线空闲 8.9 GiB | 未知 | 未知 C3 |
| 六个新功能开关 | 全部 false；两次核对 settings SHA256 未变 | 高 | 事实 |

## 1. 任务书要求与交付映射

| 任务书要求 | 本包对应文件 | 状态 |
|---|---|---|
| 五个 bridge 生产文件全文 | `source/bridge-current/{index,agent-isolation,expression-learning,soul,importance-index}.js` | 已交付全文 |
| 五个文件前后 diff | `diffs/*.diff` | 4 份直接前后；`expression` 为 11-22 历史参照 |
| 8777 两个源码全文 | `source/bridge-8777/local-model-server.mjs`、`local-tool-broker.js` | 已交付全文 |
| 8777 调用链/生命周期/必要性 | `reports/07-8777-lifecycle-and-resource-review.md`、`source/bridge-8777/index-8777-context.txt`、`evidence/8777/01..12` | 已交付 |
| organ/watcher 源码 | `source/organs/{life-organ,organ-loader,organ-host,energy-stipend,messenger}.{js,ts}`、`index-settings-watcher-excerpt.js`；完整 watcher 宿主源码见 `source/bridge-current/index.js` | 已交付全文/摘录 |
| Crashpad 初始化/打包/管道证据 | `source/crashpad/*`、`reports/03-crashpad-init-packaging-report.md`、`evidence/phase4/crashpad-env-evidence.json` | 已交付 |
| Windows 事件日志 15:47–15:56 | `evidence/windows-events/System.json`、`System-15.40-16.00.xml`、WMI JSON/XML、`counts.json` | 已交付原始导出 |
| WER/dump/异常码/进程终止证据 | `evidence/phase3/05-wer-dump-inventory.txt`、`01-host-crash-technical-excerpt.txt`、`source/crashpad/debug.log` | 已交付 |
| DSH 及子进程 PID/创建时间/命令行 | `observation/snapshot-20261202T114547Z.json`、`evidence/8777/06-observation-process-timeline.csv`；命令行缺失 | 部分；缺口已标注 |
| 资源压力历史数据 | `evidence/phase3/03-resource-baseline.txt`、`observation/*`、`evidence/8777/06..09`、`RESOURCE_PRESSURE.md` | 已整理；无逐进程曲线 |
| 三个安装树独有器官哈希/位置 | `reports/04-deployment-drift-three-organs.md`、`source/organs/install-only-metadata.csv`、`evidence/phase4/organ-hash-compare.csv` | 已交付元数据；正文按隐私边界不复制 |
| 事实/推测/未知分开 | `FACTS_INFERENCES_UNKNOWNS.md` | 已交付 |
| 新目录、GitHub、固定 commit Raw 回读 | `REMOTE_INDEX.md`、`MANIFEST.csv`、`SHA256SUMS.txt` | 本地已生成；上传后写回读 |

## 2. 崩溃事实链（只列有原始证据的部分）

### 2.1 退出码

- 父壳 host log：`Error: dsh desktop host exited with 4294930435`
- `4294930435` 的十六进制是 `0xFFFF7003`
- Crashpad 源码定义：
  - `kTerminationCodeCrashNoDump = 0xFFFF7001`
  - `kTerminationCodeSnapshotFailed = 0xFFFF7002`
  - `kTerminationCodeNotConnectedToHandler = 0xFFFF7003`
- `DumpAndCrash` 在 `g_signal_exception == INVALID_HANDLE_VALUE` 时打印 `not connected`，然后 `SafeTerminateProcess(GetCurrentProcess(), 0xFFFF7003)`

**因此：`0xFFFF7003` 只说明“想 dump 但没连上 handler”，不说明原始异常类型。**

### 2.2 日志末尾

`source/crashpad/debug.log` 298 行：

- 297 条 `TransactNamedPipe: 有更多数据可用。 (0xEA)`
- 1 条 `crashpad_client_win.cc:867] not connected`
- 首条 `0xEA`：2026-11-22 14:45:19.992
- 12-02 启动阶段：15:12:59.781、15:13:xx、15:14:xx、15:18:xx、15:19:xx
- 崩溃前：15:47:33.547、15:47:33.709
- 最终：15:49:17.942 `not connected`

**0xEA 不是 12-02 才出现，而是长期存在。** host log L12 里的 0xEA 是启动期 stderr 聚合，不是最终崩溃时间。

### 2.3 时间线

| 时间 (+08) | 事件 |
|---|---|
| 15:12:51.084 | launcher 启动；创建 Job Object `KILL_ON_JOB_CLOSE` |
| 15:12:58.789 | DSH shell PID 43432 |
| 15:13:10.536 | bridge“本地模型网关已启动” |
| 15:32:54 | 7 个 DSH PID：32372、33672、34724、38664、43432、46876、48212 |
| 15:47:45.7429477 | System Event 26：“Windows - 虚拟内存不足” |
| 15:47:45.891 | bridge `tools/result`，tool=bridge_life_share，len=782 |
| 15:47:46.376 | `settings.json hot-reloaded from disk`；settings mtime 未变 |
| 15:47:53.494 | `energy-stipend` / `messenger` lastCallAt |
| 15:48:06.026 | dsh-pet 最后 heartbeat；下一次 15:53:06 缺失 |
| 15:48:54.879 | launcher：“主进程查询失败，状态不重置: 内存不足” |
| 15:49:04.605 | System 7009/7000：Microsoft Account Sign-in Assistant 超时/启动失败 |
| 15:49:17.942 | Crashpad `not connected` |
| 15:49:18.027 | host crash log 创建；exit `0xFFFF7003` |
| 15:53:19.075 | WMI 5858；ClientProcessId 46448；`0x8007000E` |
| 15:56:11.866 | WMI 5858；同 client；同 `0x8007000E` |
| 18:35:07 | 崩溃后基线：空闲 8.9 GiB；Commit 14.3/33.2 GB；页面文件 Peak 2,490 MB |

## 3. Crashpad：机制、打包与证据边界

### 3.1 机制链

```text
0xEA（响应长度/协议不匹配）
  → SendToCrashHandlerServer false
  → CrashpadClient::SetHandlerIPCPipe false
  → g_signal_exception 无效
  → DumpAndCrash 打印 not connected
  → SafeTerminateProcess(0xFFFF7003)
```

这条链解释“为什么没有 dump、为什么退出码是这个”，**不解释最初是什么异常触发了 dump 请求**。

### 3.2 DSH 打包事实

- 安装目录：`C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness`
- 版本：`@deepseek-ai/dsh-desktop 0.2.2-rc.5`；Electron `44.7.0`；Node `24.21.0`
- `DeepSeek Harness.exe`：246,341,104 B；SHA256 `96062A66A78BAA8A4E8DDBF16F21057F9719043C37C8DE8C05D04FA062D3029A`
- 安装树 7,884 文件 / 1,129,757,301 B
- 全目录无文件名匹配 `crashpad|crashpad_handler|chrome_crashpad`
- `app.asar` 全量扫描 16,676 个 `.js/.cjs/.mjs/.ts/.json`（>8 MB 跳过）：
  - `crashReporter` 0
  - `CHROME_CRASHPAD_PIPE_NAME` 0
  - `crashpad_handler` 0
  - `crashpad_client_win` 0
- `app.asar/lib/main.js` 的 `crashReporter` / `crashpad` / `process.on` / `uncaughtException` / `unhandledRejection` / `crashDumps` 均 0 命中
- 宿主入口 `dsh/node_modules/@deepseek-ai/dsh-desktop-host/lib/index.js` 无 `crashReporter` / `process.crash` / `uncaughtException`；`main` 捕获异常后 `process.exitCode=1`

**结论：DSH 没有自己的 Crashpad handler 可执行文件；也没有 JS 侧 `crashReporter.start()`。** 宿主 Node mode 的 Crashpad 初始化依赖 Electron `NodeMain` 与外部 pipe/handler。

### 3.3 Electron NodeMain 行为

既有调查记录中的 Electron 44.7.0 源码片段：

```cpp
#if BUILDFLAG(IS_WIN)
v8_crashpad_support::SetUp();
#endif
...
#elif BUILDFLAG(IS_WIN) || (BUILDFLAG(IS_MAC) && !IS_MAS_BUILD())
  ElectronCrashReporterClient::Create();
  crash_reporter::InitializeCrashpad(false, "node");
```

**Node mode 下 Windows 无条件 `InitializeCrashpad(false, "node")`，不依赖 JS 是否调用 `crashReporter.start()`。** Browser 主进程才等待 JS 调用；不能把“app.asar 没有 crashReporter”直接写成“DSH 忘了初始化 Crashpad”。

### 3.4 当前 Doubao Crashpad 环境

`source/crashpad/crashpad-env-evidence.json`：

```text
CHROME_CRASHPAD_PIPE_NAME=\\.\pipe\crashpad_48152_WBCMIRWODWNTICWY
owner:   Doubao.exe pid 48152, path D:\wenjian\Doubao\app\Doubao.exe
handler: Doubao.exe pid 49056, parent 48152
database: C:\Users\Administrator\AppData\Local\Doubao\User Data\Crashpad
product:  Doubao
ver:      147.0.7727.149
```

**这是 Doubao 的 Crashpad，不是 DSH 的 Crashpad。** 当前 shell 继承了该变量；如果 12-02 DSH 是从带同一变量的父进程启动，宿主 `InitializeCrashpad(false,"node")` 会尝试注册到 Doubao handler。跨应用协议/响应长度不匹配会产生 `0xEA`，注册失败。**但现有材料没有 12-02 DSH 父进程环境，不能把“当前 shell 有该变量”写成“12-02 现场已证实”。**

### 3.5 当前进程状态

`evidence/process-state-current.txt`（22:19:22，不是 15:47 现场）：

```text
DeepSeek Harness count=0
launcher count=0
local-model-server count=0
ComfyUI count=0
8777 listen=0
8787 listen=0
8188 listen=0
3000 listen=1 (127.0.0.1)
```

这份当前状态只说明“取证时没有 DSH/8777 在跑”，不能反推 15:47。

## 4. 五个 bridge 文件：变更与风险

### 4.1 指纹与时间

| 文件 | 当前字节 | 当前 SHA256 | 修改时间 (+08) | 直接前备份 |
|---|---:|---|---|---|
| `importance-index.js` | 8,126 | `1FB9BFCD569EA93BB2963430B182A191A53FB228C505054407C8E2A42F651DBB` | 13:33:53.548 | 7,797 B / `CEDD2D...` |
| `agent-isolation.js` | 8,104 | `FC7C483597529AB46F9122CD3618813D612579268AE9A4E457D6E8E9F802597E` | 13:34:01.345 | 8,094 B / `2BFC63...` |
| `expression-learning.js` | 9,658 | `32C0FE29687C18F1C0C77A5B508A0D61A1404DB99BE648FDDA831DAD5078142C` | 13:34:20.197 | **无 12-02 直接前备份** |
| `soul.js` | 9,861 | `C05CAC53B277481832235367256589B3B5BEC21ABEE0071B2901CFC2D35577E1` | 13:35:44.640 | 9,529 B / `54BFA8...` |
| `index.js` | 978,578 | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` | 13:36:54.070 | 976,526 B / `BACFE9...` |

### 4.2 逐文件结论

**`importance-index.js`**

- 改动只有 1 hunk：`load()` 的 catch 区分 `ENOENT` 与真实损坏。
- `ENOENT` → `degraded:false`，允许首次运行建索引；JSON 解析失败/schema 不符 → `degraded:true`，`set()` 拒写，避免空索引覆盖历史。
- 修复正确；但 `save()` 仍会全量 `load/sanitize` 710,873 B / 2,959 条 entry，写 `.tmp`、复制 `.bak`、rename；`memory-hub` 用 500 ms 去抖调度，最坏 500 ms 一次全量重写。
- **这是长期运行风险，不是 15:47 崩溃直接证据。**

**`agent-isolation.js`**

- 改动只有 1 hunk：从 `AGENT_ALLOW_TOOLS` / `AGENT_TOOL_ACTIONS` 删除两个记忆工具。
- **旧报告“0 个调用点 / 死代码”的结论已撤回。** 实际调用链：`operation-policy.js` L3 import `agentWriteVerdict`，L103 在 `check()` 中调用；`execution-runtime.js` L37 调用 `policy.check(...)`；`index.js` L11076 创建 `executionRuntime` 时传入 `policy:operationPolicy`。
- **“删白名单”对走 `operation-policy.check()` 的非主会话工具调用是生效的**：子 Agent 调 `organ_memory_v2_recall` / `detail` 会得到 `agent-tool-not-allowlisted`。仍需运行时 trace 确认是否覆盖所有子 Agent 工具入口。
- 既有生命周期风险：`createAgentWorkspaces` 的 `live` Map 按 `agent:<id>-<runId>` 增长；`acquire` 只在同 key 命中 TTL 时清理；全生产 `.sweep(` 0 次；`appendWork` 无大小上限。当前 `agentIsolation=false`，未启用。

**`expression-learning.js`**

- 没有 12-02 直接前备份；与 11-22 历史副本的唯一差异是 `hintDetailed` 增加 `readOnly`。
- `hintDetailed` 把 `uses`/`applications`/`save()` 包进 `if(!readOnly)`，方向正确。
- 但 `recordUsage`/`recordOutcome` 没有 `readOnly` 参数，仍会写 `state.applications` 并 `save()`；`index.js` 的 `rememberContextUsage()` 在 `trace===false` 时会调用 `recordUsage`。
- **不能称“全链路只读”。**
- 规模：`items` 上限 500、`applications` 上限 300、`pending[scope]` 每 scope 40；当前 state 13,168 B、`items=18`、`applications=3`、`pendingScopes=1`、pending 0；现网规模很小。

**`soul.js`**

- 1 hunk：证据 quote 最短 4→8；只接受 `role==='assistant'` 或 `role==='owner'`；缺失 role 丢弃。
- 方向正确，属于人格纯净度修复；`collectEvents` 仍是“先建全量再 `slice(-80)`”，但只在 `soulDistill.enabled===true` 且 `memory.enabled` 时运行，当前 false。
- 历史事件若 role 不全，可能排除部分旧证据；这是隐私收紧的预期代价，不是崩溃问题。

**`index.js`**

- 3 hunks，25 insertions / 6 deletions。
- `takeHandoffMemo`：内存取出后同步 `removeByKey(key)`，异常捕获并 log；方向正确，增加一次 unlink。
- 身份切换：新增 `identityChanged`；换人设分支删除旧 memo、清 `pendingHandoff`，不再复用旧摘要；`stored session missing` 分支没有设置 `identityChanged`，仍可能按已知 `sessionId` 读取旧 memo；这是同身份残留边界。
- `localCurrentPersonaState`：`agentIsolation` 开启且子 Agent 会话只回读服装状态，不落盘；开关关闭时保护不生效。
- `collectEvents`：新增 `role` 字段，与 soul 过滤配套。
- `bridge_context`：`privateOwner` 排除子 Agent；`recallReadOnly` 改为 `settings.agentIsolation?.enabled===true && (子 Agent || !privateOwner)`。
- **`recallReadOnly` 是 fail-open 回归**：旧版 `Boolean(recallAgent?.agentId)||!privateOwner`，任何非号主私聊都只读；新版在 `agentIsolation` 关闭时，非号主私聊 `recallReadOnly=false`，recall 可写 hits。当前 `agentIsolation` 默认 false，回归在现网生效。
- `bridge_memory_review`：新增“只能在号主私聊中审核”的硬限制；方向正确。
- 全文 `setInterval|setTimeout|.on(|watch(` 共 134 处，属于既有背景；本次 diff 未新增 timer/listener。

### 4.3 与崩溃的关系

- 五文件最后修改 13:33:53–13:36:54；崩溃 15:49:17；时间相邻，但不能据此归因。
- `importance-index` 全量写盘、`agentWorkspaces` 无上限增长、`expression` scope 键增长，是“长期运行风险”，不是 15:47 内存弹窗的直接证据。
- `agent-isolation` 白名单改动已由 `operation-policy` 接线，对走该策略的非主会话调用生效；它不是崩溃解释。`recallReadOnly` 回归是权限/写盘问题，不是宿主退出问题。
- **结论：没有因果证据；不要把五文件写成 12-02 崩溃原因。**

## 5. 8777：源码、生命周期与资源

### 5.1 启动链

`source/bridge-current/index.js` L1279–L1288：

```js
// 本地模型网关：8777 没在监听就拉起来，供 DSH 当自定义 OpenAI 兼容 provider 用。
ctx.effect(()=>{if(!isDesktop)return()=>{};void(async()=>{try{
  const open=await new Promise(done=>{const socket=connect({host:'127.0.0.1',port:8777});socket.setTimeout(500);...});
  if(open)return;
  const here=dirname(fileURLToPath(import.meta.url));
  if(!existsSync(join(here,'local-model-server.mjs')))return;
  const child=spawn(process.execPath,[join(here,'local-model-server.mjs')],{detached:true,stdio:'ignore',cwd:here});
  child.unref();
  log('本地模型网关已启动：http://127.0.0.1:8777/v1');
}catch(error){...}})();return()=>{};});
```

关键点：

- `ctx.effect` 在插件注册时运行，不是“每次本地请求才运行”；即使 `localChat.enabled=false`、语音关闭，也会探测/尝试启动 8777。
- `process.execPath` 在 DSH 内是 `DeepSeek Harness.exe`；历史命令行已证实。
- 没有保存 PID、没有 `exit/error/close` 监听、没有 `kill/close`、没有 PID/状态文件；`child` 只是局部变量，`unref()` 后发后不管。
- `ctx.effect` 的 dispose 返回 `()=>{}`；插件卸载/重载不会清理。
- 唯一可靠外部兜底是 launcher 的 Job Object `KILL_ON_JOB_CLOSE`；launcher 退出精确清理列表 `8787/5173/6099/3000/3001` **不含 8777**。

### 5.2 服务边界

`source/bridge-8777/local-model-server.mjs`：

- 起点 `startLocalModelServer()` → `createLocalModelServer()` → `server.listen(port,'127.0.0.1')`。
- 默认端口 8777；`LOCAL_AI_PORT` 可覆盖。
- 暴露 `/health`、`/v1/models`、`/v1/chat/completions`、`/v1/local/turn`、`/v1/local/tools/*`、`/v1/audio/speech`、`/v1/local/capabilities`、`/v1/local/status`。
- `close()` 存在，但父插件从不调用；没有 `SIGTERM/SIGINT/exit` 处理。
- 完整文件没有 `child_process` 导入，也没有 `spawn/spawnSync/execFile/fork`。
- `local-tool-broker.js` 是反向轮询：8777 只挂起待执行工具；bridge 自己轮询并执行；网关不接受 callback URL，不直接执行宿主命令。

### 5.3 当前配置与必要性

- `localChat.enabled=false`
- `localChat.apiComplement=false`
- `localChat.baseUrl=http://127.0.0.1:8777`
- `voice.enabled=false`；`voice.engine=none`
- `comfyui.enabled=true`；`comfyui.baseUrl=http://127.0.0.1:8188`

当前基础聊天走 API，不依赖 8777；只有切本地模式、选本地 provider、用本地语音或面板本地模型功能时才需要它。

### 5.4 资源与崩溃关系

- 15:13:10.520 有一个 DSH 进程 33672 创建；15:13:10.536 bridge 记录网关启动；相差 16 ms。**33672 是 8777 helper 的可能性很高，但没有命令行/父 PID 证据，不能写成已确认。**
- 15:32 7 个 DSH；16:05/17:05 6 个；18:05 0 个。
- 15:13–15:48 两份 `local-ai.log` 都没有任务条目；最后写入停在 13:50。倾向 idle。
- 没有 8777 逐进程 Working Set/Private Bytes/Commit/线程/句柄数据；没有 Resource-Exhaustion 事件；没有 dump。
- **结论：8777 是额外进程、会增加基线提交内存；在系统已出现内存紧张时是叠加项，但没有证据证明它是 12-02 崩溃主因。置信度低。**

## 6. organ 与 settings watcher

### 6.1 organ 全文

本包已纳入生产全文：

- `life-organ.js` 13,404 B / SHA256 `D33097C0...`
- `organ-loader.js` 30,728 B / `B73FC498...`
- `organ-host.js` 58,863 B / `8CE333AE...`
- `energy-stipend.ts` 4,623 B / `92F687B0...`
- `messenger.ts` 7,520 B / `7128B0E8...`

### 6.2 两个旧器官警告

- `energy-stipend` 的 `manifest.kind='patch'`，`capabilities:['patch:runtime','state:read']`，有 `hook`，无 `getPromptContext`。
- `messenger` 的 `kind='effector'`，`capabilities:['tools','net:webhook','state:read','fs:organ']`，注册 `send`/`can_reach`/`set_endpoint`，无 `getPromptContext`。
- host log 每次启动报两条 `def.getPromptContext is not a function`。
- 状态文件仍为 `status=loaded`、`lastError=null`、`calls=22`、`lastCallAt=15:47:53.494`；异常只进日志，没有进健康状态。
- 六份历史 host log（同一 `0.2.2-rc.5`）每份都有两条同样警告，退出码各不相同：`0x40010004`、`1`、`0xFFFFFFFF`×3、`0xFFFF7003`。
- **organ 警告是长期伴随项，不是 12-02 的特异因素；不能当作崩溃原因。**

### 6.3 settings watcher

当前逻辑（`source/organs/index-settings-watcher-excerpt.js`）：

```js
watcher = watch(dir, (_event, filename) => {
  if (filename && filename !== 'settings.json') return;
  clearTimeout(timer);
  timer = setTimeout(reload, 500);
});
```

问题：

- `filename === null/undefined` 时，`filename && ...` 为假，不 return，继续 arm reload。
- Windows `fs.watch` 在目录监听/rename/coalesce/文件被占用时可能给 null。
- `reload()` 会 `loadSettings()`、重新 assign 整个 settings 对象、写 `settings.json hot-reloaded from disk`，没有 content-hash/mtime 检查。

12-02 15:47:46.376 出现一次 settings mtime 未变的空重载；这是低成本的配置对象替换，**没有证据显示它导致宿主终止**。设计建议是 fail-closed：只接受精确 `'settings.json'`；保留 500 ms 去抖与 `ctx.effect` cleanup。

### 6.4 三个安装树独有器官

- 源码仓库 15 个器官文件；安装树 18 个；共有 15 个大小/SHA256 全部一致。
- 安装树独有：`self-made\bubble-format.ts` 2,257 B / `0D5FD4F5...`；`inner-voice.ts` 2,057 B / `010B6BFE...`；`work-announce.ts` 1,817 B / `0172B16F...`。
- 三个均未被 `git ls-files` 跟踪，`git log --all` 无历史；manifest `apiVersion:1`、`kind:'custom'`、`capabilities:['prompt']`，有 `getPromptContext`。
- 状态：`loaded`、`calls=22`、`lastError=null`、mtime 15:47:54。
- **这是“安装树本地新增、未回写源码仓库”的部署漂移，不是源码仓库有而安装树缺失。**
- 三个正文含用户-specific 人格/格式提示词；本包只保留元数据与哈希，不复制正文、不上传公开仓库。

## 7. 资源压力：事实、边界、未知

详见 `RESOURCE_PRESSURE.md`。核心表：

| 指标 | 15:47 是否可用 | 现有数据 | 结论 |
|---|---|---|---|
| DSH 进程数 | 部分 | 15:32=7；16:05/17:05=6；18:05=0 | 有时间线，无内存 |
| 每 PID 命令行 | 否 | 快照 `Cmd` 为空 | 33672=8777 只是推测 |
| Working Set | 否 | 无 | 不能判断增长 |
| Private Bytes | 否 | 无 | 不能判断泄漏 |
| Commit | 否（仅 18:35 系统级） | 14.3/33.2 GB | 不能反推 15:47 |
| 页面文件 | 否（仅 18:35） | Peak 2,490 MB / 15,360 MB | 不等于页面文件耗尽 |
| 线程/句柄 | 否 | 无 | 不能判断泄漏 |
| ComfyUI/本地模型 | 否 | 当前 8188 无监听；无历史采样 | 不能定责 |
| 8777 | 否 | 当前无监听；窗口无任务 | 低置信度叠加项 |

**资源压力现象存在，但归因未知。** 不能写“OOM 导致 DSH 退出”。

## 8. Windows 事件 / WER / dump

### 8.1 原始导出

`evidence/windows-events/`：

- `System.json` 3 条：Event 26 虚拟内存不足；7009/7000 服务超时。
- `System-15.40-16.00.xml` 原始 XML。
- `Microsoft-Windows-WMI-Activity_Operational.json` 4 条：15:53:19、15:56:11 两次 WMI 5858 `0x8007000E`；另有两条 15:41/15:51 的 BaseBoard UUID 查询错误（`0x80041017`），与 DSH 无关。
- `WMI-Activity-15.40-16.00.xml` 原始 XML。
- `counts.json`：Application=0；Resource-Exhaustion-Detector=0；WER-Diag=0。

### 8.2 WER/dump 清单

`evidence/phase3/05-wer-dump-inventory.txt`：

- 12-02 当日 WER ReportArchive/ReportQueue = 0
- `C:\Windows\Minidump` 当日 = 0
- `LiveKernelReports` 当日 = 0
- `CrashDumps` 当日 = 0
- 现有 CrashDumps 无 DSH 文件（Nexus/SnippingTool/剪映/TASLogin/抖音 guard/原神）
- `C:\Windows\MEMORY.DMP` MISSING

### 8.3 为什么“没有 dump”不是“没有崩溃”

`0xFFFF7003` 是 Crashpad 调用 `TerminateProcess(GetCurrentProcess(), ...)` 的自杀路径；这种自定义退出码不一定会被 Application Error/WER 记录，也不一定产生 dump。**没有 WER 记录与 Crashpad 未注册成功是一致的，不是“宿主正常退出”的证据。**

### 8.4 缺失的原始异常

- 没有 Application Error 1000
- 没有 WER 1001
- 没有 BugCheck 1001
- 没有 Kernel-Power 41
- 没有 DSH minidump
- 没有宿主内部异常栈；host log L24–L30 是父壳 `ChildProcess close` 栈

**原始异常类型/异常码/faulting module 仍是未知。**

## 9. 六个开关与生产边界

### 9.1 开关

`evidence/phase4/switches-20261202.json`（19:34:00）：

```json
{
  "agentIsolation": false,
  "handoffMemo": false,
  "soulDistill": false,
  "importanceIndex": false,
  "importanceFilter": false,
  "unhandledGuard": false
}
```

`evidence/switches-20261202-recheck.json`（22:19:15）：六个仍全部 false；settings SHA256 `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B`，与 19:34 一致。

### 9.2 本包没有做什么

- 没有修改任何生产文件、settings、profile、插件配置、记忆与人格数据。
- 没有启动/停止/重启 DSH、launcher、bridge、8777。
- 没有执行生产修复、装配、回滚。
- 没有访问 memory-hub 或真实记忆正文/索引/人格数据。
- 没有复制 `settings.json` 全文、`bridge.log` 全文、私人聊天正文。
- 没有把 GitHub 旧仓库当作生产重建源。

## 10. 事实 / 推测 / 未知

完整分层见 `FACTS_INFERENCES_UNKNOWNS.md`。最关键的边界：

**可以确定**

1. `0xFFFF7003` 是 Crashpad 的 `kTerminationCodeNotConnectedToHandler`。
2. `debug.log` 有 297 条 `0xEA` + 1 条 `not connected`；`0xEA` 从 11-22 就存在。
3. 安装树无独立 `crashpad_handler.exe`；`app.asar` 无 `crashReporter`。
4. 当前 shell 的 Crashpad pipe 属于 Doubao，不是 DSH。
5. 五个 bridge 文件时间相邻；`agentWriteVerdict` 由 `operation-policy.js` L3/L103 实际调用（不是死代码）；`recallReadOnly` 有 fail-open 回归。
6. 8777 是 fire-and-forget；当前 `localChat=false`、`voice=false`。
7. 两个旧 organ 缺 `getPromptContext`；watcher 接受 `filename=null`。
8. 15:47:45 有虚拟内存不足弹窗；15:53/15:56 WMI OOM。
9. 六个开关 false。

**合理推测**

1. DSH 可能继承了 Doubao 的 Crashpad 管道，导致 0xEA/注册失败（中高）。
2. 资源压力可能是 DSH 终止的叠加背景（中）。
3. 五文件/8777/organ 警告可能是长期风险或叠加项，但不是已证原因（低）。
4. 三个独有器官是部署漂移，重装可能丢失（高，部署一致性）。

**仍然未知**

1. 原始异常类型/异常码/faulting module。
2. 12-02 DSH 父进程是否带 Doubao 的 `CHROME_CRASHPAD_PIPE_NAME`。
3. 15:47 哪个进程/哪类提交触发虚拟内存不足。
4. 每 PID 的 Working Set/Private Bytes/Commit/线程/句柄。
5. 8777 是否 PID 33672；15:47–15:48 是否仍在处理任务。
6. 五文件风险路径在 15:49 前是否被实际调用。
7. `expression-learning.js` 12-02 修改前精确字节（无直接前备份）。
8. 三个独有器官正文（按隐私边界未读取）。

## 11. 下一次受控观测设计（只设计，未执行）

1. 启动前抓父进程 PID、命令行、完整环境变量（至少 `CHROME_CRASHPAD_PIPE_NAME`、`ELECTRON_RUN_AS_NODE`），脱敏保存。
2. 宿主 spawn 后抓子进程环境，确认 pipe 名与 handler PID。
3. 检查 `crashpad_handler.exe` / `DeepSeek Harness.exe --type=crashpad-handler` 是否存在，记录父进程和 database。
4. 每 30–60 秒抓 DSH 与 8777 的 PID/PPID/CommandLine/WorkingSet/PrivateBytes/Commit/Threads/Handles。
5. 记录 `/health`、`/v1/local/status`、`local-ai.log`，判断 8777 是否 idle。
6. 若允许，用 ProcDump 或 WER LocalDumps 只在观察窗口抓一次；本阶段不改注册表。
7. 在宿主加 `uncaughtException` / `unhandledRejection` 日志（仅设计），或在下次崩溃时抓进程快照；当前没有原始异常栈。
8. 任何观测都不得启动生产服务；由龙娘批准并在隔离环境执行。

## 12. 交付文件与核验

### 12.1 文件树

```text
dsh-crash-review-20261202-phase4-complete/
├─ README.md
├─ MASTER_REVIEW.md
├─ FACTS_INFERENCES_UNKNOWNS.md
├─ EVIDENCE_INDEX.md
├─ RESOURCE_PRESSURE.md
├─ FILES.md
├─ MANIFEST.csv
├─ SHA256SUMS.txt
├─ SECURITY_SCAN.txt
├─ REMOTE_INDEX.md
├─ source/
│  ├─ bridge-current/           # 五个 bridge 当前全文
│  ├─ bridge-backups/           # 四个直接前备份
│  ├─ bridge-8777/              # 两个 8777 全文 + 行号上下文
│  ├─ organs/                   # organ 全文 + watcher 摘录 + 独有器官元数据
│  └─ crashpad/                 # app.asar main/host/CLI/debug.log/env/binary-info
├─ evidence/
│  ├─ phase3/                   # 崩溃/系统/资源/WER 摘录
│  ├─ phase4/                   # 基线/diff/开关/organ 对比
│  ├─ 8777/                     # 12 份 8777 证据
│  ├─ windows-events/           # 15:40–16:00 原始导出
│  ├─ switches-20261202-recheck.json
│  └─ process-state-current.txt
├─ diffs/                       # 5 份 diff + 说明
├─ observation/                 # 11:45 冒烟快照
└─ reports/                     # 7 份既有分析报告
```

### 12.2 核验方法

- 每个文件大小与 SHA256 见 `MANIFEST.csv`；顶层 `SHA256SUMS.txt` 用 `sha256sum -c` 可校验。
- `source/` 副本与生产源逐一比对 SHA256；不一致的文件会在 `MANIFEST.csv` 标 `same_as_production=false`。
- `diffs/` 由本包备份/当前文件重新生成；`expression-learning.js.vs-20261122.diff` 明确标注“历史参照，不是直接前基线”。
- Windows 事件是 `Get-WinEvent` 只读导出；空日志不能解释为“没有异常”。
- 上传后的固定 commit 与逐文件 Raw 回读结果见 `REMOTE_INDEX.md`。

## 13. 大白话总结

这次崩溃的退出码 `0xFFFF7003` 不是“DSH 自己发明的一个错误”，而是 Crashpad 的“我没连上收尸的，按规矩自杀”码。DSH 是拿 Electron 当 Node 跑的，Node 模式一定会去注册 Crashpad；但安装包里没有自己的 `crashpad_handler.exe`，当前机器上又有一个豆包的 Crashpad 管道变量。如果 12-02 启动 DSH 的父进程也带着这个变量，DSH 就可能注册到豆包的 handler 上，协议对不上，一直报 `0xEA`，真出事时存不了 dump。这个链条能解释“为什么没 dump、为什么是这个退出码”，但解释不了“最初到底是什么异常”。

五个 bridge 文件是崩溃前两小时改的，确实有几处静态风险：索引 710KB 全量重写、子 Agent 工作区没有清扫、`recallReadOnly` 在开关关闭时反而放开写权限；白名单删了两个记忆工具，而且判定函数确实接在 `operation-policy` 上，不是“没人调用”。但这些只能算“同一天改的 + 有风险”，不能定罪。8777 是个发后不管的本地模型网关，当前基础聊天根本不靠它；它可能增加一点基线内存，但没有逐进程数据，不能说是它把内存吃爆。两个旧器官每次启动都报同样的警告，六份历史日志都有，也不是 12-02 特有的。真正缺的是原始异常、15:47 的逐进程内存、以及 12-02 DSH 父进程的 Crashpad 环境；这三样没有，就只能把事实、推测、未知分开，不能写死原因。
