# 资源风险调用路径

本文件把“静态存在的风险”与“15:47 窗口是否有执行证据”分开写。没有执行日志的路径，不能当成已发生。

## 1. 总体调用图

```text
launcher.ps1 (PID 46448)
  └─ Job Object KILL_ON_JOB_CLOSE (launcher.ps1:478)
      └─ DeepSeek Harness shell (PID 43432)
          ├─ dsh desktop host / Electron child (崩溃候选: 48212)
          │   └─ dsh-im-bridge (index.js apply at 15:13:08.818)
          │       ├─ 每轮消息: takeHandoffMemo (index.js:973, 6920)
          │       ├─ 会话创建: identityChanged (index.js:5735, 5787, 5797)
          │       ├─ 子 Agent 服装: localCurrentPersonaState (index.js:6191)
          │       ├─ bridge_context 工具: recallReadOnly / hintDetailed (index.js:11273, 11311)
          │       ├─ bridge_memory_review 工具: 号主私聊限制 (index.js:11550)
          │       ├─ soul tick: collectEvents (index.js:11019, 8468)
          │       └─ memory-hub: importance index save (memory-hub.js:50-52, 101)
          ├─ 其他 DSH 进程 (32372, 33672, 34724, 38664, 46876)
          └─ 8777 helper? (PID 33672 疑似)
              └─ local-model-server.mjs (index.js:1281-1287)
```

## 2. 关键路径与执行条件

### 2.1 每轮消息：`takeHandoffMemo`

- 代码：`D:\iT\dsh-im-bridge\index.js:973-980`
- 调用：`index.js:6920` `const handoff = takeHandoffMemo(chat.key);`
- 条件：`pendingHandoff` 中存在该 key；`pendingHandoff` 由 `scheduleHandoffMemo` 在 `settings.handoffMemo.enabled===true` 时填充（`index.js:1010-1012`）。
- 资源动作：`pendingHandoff.delete` + `getHandoffStore().removeByKey(key)`（同步磁盘删除）。
- 当前开关：`settings.json` 无 `handoffMemo` 键；默认 `{enabled:false}`（`index.js:1875`）。
- 窗口证据：`bridge.log` 15:13–15:48 无 `[handoff-memo]` 行。
- 风险等级：低；不构成无界增长。若被高频触发，可能造成短时同步 I/O。

### 2.2 会话创建：`identityChanged`

- 代码：`index.js:5735`（声明）、`5787`（换人设置 true）、`5797-5799`（丢弃 pending + 禁止 carry-over）
- 调用：会话创建/换人设分支（`zzzSleepyPing`）。
- 资源动作：删除一个 pending key；无新增分配。
- 窗口证据：15:19:19 有 `created session ... persona=config`；15:47 无会话创建/换人设日志。
- 风险等级：低。

### 2.3 子 Agent 服装只读：`localCurrentPersonaState`

- 代码：`index.js:6191-6203`
- 条件：`settings.agentIsolation?.enabled===true` 且 `parseAgentKey(chat.key)`。
- 资源动作：命中子 Agent 时提前返回，不调用 `saveFeatures()`。
- 当前开关：`settings.json` 无 `agentIsolation` 键；默认 `{enabled:false}`（`index.js:1874`）。
- 窗口证据：无子 Agent 日志。
- 风险等级：降低写风险。

### 2.4 `bridge_context` / expression

- 代码：`index.js:11244-11311`；`expression-learning.js:24-45`
- 条件：模型/会话显式调用 `bridge_context` 工具。
- 资源动作：`memoryHub.recall` / `learningMemory.recall` / `expressionLearning.hintDetailed`；`hintDetailed` 只在 `readOnly=false` 时累加 uses 并 `save()`。
- 当前开关：`agentIsolation` 关闭；`recallReadOnly` 对群聊非号主会是 false（这是权限回归点）。
- 窗口证据：`bridge.log` 15:13–15:48 无 `tool=bridge_context`。
- 风险等级：中（若高频群聊调用可能增加同步 JSON 写）；本次无执行证据。

### 2.5 `soul.collectEvents`

- 代码：`index.js:11019`；`soul.js:83-108`（`tick`）
- 调用：`index.js:8468` `soulStore.tick({maxJobs:1,...})`，条件 `settings.soulDistill?.enabled===true && settings.memory.enabled`。
- 资源动作：遍历 `lifeMemory.scopes()`，对每个 scope `lifeMemory.snapshot(s)`，把所有 events 放进局部 `out`；随后 `eventsAll.slice(-cfg.maxEvents)` 和 `JSON.stringify({events})`。
- 当前开关：`settings.json` 无 `soulDistill` 键；默认 `{enabled:false}`（`index.js:1876`）。
- 窗口证据：无 `soul:` / `distilled persona=` 日志。
- 风险等级：中（全量物化 + JSON 序列化）；未执行。

### 2.6 `importance-index.save`

- 代码：`importance-index.js:119-133`
- 调用：`memory-hub.js:101` 在 `importanceOn()` 时 `imp.set` → `scheduleImportanceSave`；`memory-hub.js:50-52` 500 ms 去抖。
- 资源动作：`load()` 全量 → `sanitize` → `JSON.stringify(doc)` → 写 tmp → 读旧文件写 `.bak` → `renameSync`。
- 当前开关：`settings.json` 的 `memory.importanceIndex` 为 null/未开启；`memory.importanceFilter` 同。
- 窗口证据：无 `importance index` 日志。
- 风险等级：中低（同步全量写；约 710 KB 索引，单次 MB 级临时缓冲）；未执行。

### 2.7 8777 detached spawn

- 代码：`index.js:1279-1288`
- 流程：`ctx.effect` → 探测 `127.0.0.1:8777` → 未监听且 `local-model-server.mjs` 存在 → `spawn(process.execPath, [...], {detached:true,stdio:'ignore',cwd:here})` → `child.unref()` → 日志。
- 清理：`ctx.effect` 返回 `()=>{}`；没有 `child.kill`、没有 `exit/error/close` 监听、没有 PID 保存。
- 当前开关：`isDesktop` 为真；与 `localChat.enabled` 无关。`settings.localChat.enabled=false`，但 15:13:10.536 仍记录网关启动。
- 窗口证据：15:13:10.536 网关启动；15:32/16:05/17:05 疑似 33672 存在；18:05 0。
- 风险等级：**生命周期风险明确，资源/崩溃因果未证实**。若 bridge apply 多次且 8777 尚未监听，存在并发重复 spawn 的窗口；没有 12-02 多实例证据。

### 2.8 launcher 清理与 Job Object

- `launcher.ps1:120` 启动清场包含 8777；
- `launcher.ps1:469` DSH 退出精确清理列表 `8787/5173/6099/3000/3001` **不含 8777**；
- `launcher.ps1:478` `CloseHandle(job)` 触发 `KILL_ON_JOB_CLOSE`。
- 解释：如果 8777 继承在 Job 中，Job 关闭会带走它；如果它 breakaway，则不会。Node `detached` 是否 breakaway 未验证；因此 18:05 消失原因未知。

## 3. 15:47 窗口的实际执行证据

| 时间 | 日志 | 对应路径 | 说明 |
|---|---|---|---|
| 15:13:08.818 | `apply` cwd `D:\iT\dsh-home\profiles\desktop` | bridge apply | 五文件被加载 |
| 15:13:10.536 | 本地模型网关已启动 8777 | `index.js:1285` | 8777 spawn 路径执行 |
| 15:19:19.251 | created session ... persona=config | 会话创建 | `identityChanged` 路径可能执行，但非 15:47 |
| 15:47:17–15:47:53 | `bridge_life_artifact`/`bridge_capabilities`/`organ_memory_v2_remember`/`pwsh`/`bridge_life_share` | 其他工具 | 没有 `bridge_context`、`soul`、`handoff`、`importance` |
| 15:47:45.742 | System 26 | 系统 | 不是上述路径的直接日志 |
| 15:48:23.253 | bridge.log 最后一条 | 工具活动停止 | 之后无新工具结果 |
| 15:49:17.942 | Crashpad not connected | DSH host | 与五文件无直接日志关联 |

## 4. 结论

**最值得进一步验证的资源路径排序：**

1. **8777 detached helper 生命周期/重复 spawn**（有明确代码缺口，但 12-02 无多实例证据；与 18:05 消失相关）。
2. **soul.collectEvents 全量物化**（静态中风险；当前 soulDistill 关闭，未执行）。
3. **importance-index 同步全量 save**（静态中低风险；当前 importanceIndex 未开启，未执行）。
4. **bridge_context 群聊非号主 readOnly 回归**（权限/写行为回归；窗口内无调用）。
5. **takeHandoffMemo 同步 removeByKey**（低风险；handoffMemo 关闭，未执行）。

**没有一条路径能把 15:47:45 的“虚拟内存不足”与 15:49:18 的 host 退出直接连起来。** 这些是“可验证的下一层假设”，不是根因结论。
