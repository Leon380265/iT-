> **本包勘误（2026-12-02 22:2x）：** 本报告第 2.2 节“`agentWriteVerdict` 0 个调用点 / 白名单是死代码”的结论**错误**。实际 `operation-policy.js` L3 import、L103 调用；`execution-runtime.js` L37 调用 `policy.check()`。白名单删除对走该策略的非主会话工具调用是生效的。详见 `reports/01a-erratum-agent-write-verdict.md` 与 `source/bridge-support/`。
>
> 其余结论（`recallReadOnly` fail-open、importance 全量写盘、expression 残余写点、soul 方向正确、五文件无因果证据）仍然有效。
# 第四阶段：bridge 五个生产文件变更审查

- 审查对象：`D:\iT\dsh-im-bridge` 下 2026-12-02 变更的 5 个文件
- 审查方式：只读复制 + 直接前基线逐字 diff + 全生产 JS 调用点检索
- 审查边界：未启动/关闭/重启 DSH，未改任何生产文件、settings、profile、插件配置、记忆与人格数据
- 审查目录：`D:\iT\dsh-crash-review-20261202-phase4`

## 0. 结论摘要

| 文件 | 变更性质 | 主要结论 | 风险级别 |
|---|---|---|---|
| `importance-index.js` | 首次运行 ENOENT 正确性修复 | 逻辑正确；但 `save()` 仍是 710KB 级全量序列化 + `.bak` 复制 | 中 |
| `agent-isolation.js` | 从子 Agent 工具白名单移除两个记忆工具 | **白名单判定函数由 `operation-policy.js` L3/L103 实际调用；删除对走该策略的非主会话工具调用生效，但覆盖范围仍需运行时 trace** | 中（有效性/覆盖范围） |
| `expression-learning.js` | `hintDetailed` 增加 `readOnly` 包装 | 方向正确；但 `recordUsage` / `rememberContextUsage` 仍可在其它路径写盘 | 中 |
| `soul.js` | 证据 quote 最短 8 字 + 来源角色限定 | 人格纯净度修复，逻辑正确；全量建事件数组仍是既有成本 | 低-中 |
| `index.js` | 备忘录销毁、身份切换、子 Agent 只读、soul role、审核权收紧 | 多数改动方向正确；`recallReadOnly` 在开关关闭时出现 fail-open 回归 | 高（回归） |

**没有证据证明这五个文件与 12-02 15:49:17 宿主终止存在因果关系。** 它们最多属于“同期变更 + 静态风险”，不能写成崩溃原因。

## 1. 基线与指纹

五个当前文件与四个直接前基线已复制到 `source\bridge-current`、`source\bridge-backups`，SHA256 见 `MANIFEST.csv`。

| 文件 | 当前字节 | 当前 SHA256 前 16 位 | 直接前基线 |
|---|---:|---|---|
| `importance-index.js` | 8,126 | `1FB9BFCD569EA93B` | `bak-before-final-20261202` |
| `agent-isolation.js` | 8,104 | `FC7C483597529AB4` | `bak-before-final-20261202` |
| `expression-learning.js` | 9,658 | `32C0FE29687C18F1` | **无 12-02 直接前基线** |
| `soul.js` | 9,861 | `C05CAC53B2774818` | `bak-before-final-20261202` |
| `index.js` | 978,578 | `865B23D1DD48BF0A` | `bak-before-final-20261202` |

`expression-learning.js` 只有 11-22 历史副本（9,617 B / `2D91FABA...`），其与当前唯一差异是 `readOnly` 包装。该副本不能当作 12-02 直接前基线，报告中不得声称“精确前后 diff”。

## 2. 逐文件审查

### 2.1 `importance-index.js`

变更只有 1 个 hunk：`load()` 的 catch 区分 `ENOENT` 与真实损坏。

- `ENOENT` → `degraded:false`，允许首次运行建立索引。
- JSON 解析失败 / schema 不符 → `degraded:true`，`set()` 拒绝写入，避免空索引覆盖历史。
- 该修复正确，未改变 `set`/`save` 的写盘策略。

残余风险（既有，不是本次新增）：

- `memory-hub.js` L46 创建 `imp`，L50–L52 用 500ms `setTimeout` 去抖，L101 每条记录 `imp.set()` 后调度保存。
- `importance-index.js` L119–L136 `save()` 会重新 `load()`、`sanitize()` 整个对象、写 `.tmp`、把现有文件读出来写 `.bak`、最后 rename。
- 当前 `D:\iT\dsh-home\im-bridge\importance-index.json` 为 710,873 B / 2,959 条 entry（Lv1 51、Lv2 102、Lv3 2,729、Lv4 77）。
- 在持续消息流下，最坏情况每 500ms 触发一次约 710KB 的全量序列化 + 双份磁盘写入；这不是 12-02 崩溃的直接证据，但属于明确的“大对象反复序列化/复制”风险。

### 2.2 `agent-isolation.js`

变更只有 1 个 hunk：从 `AGENT_ALLOW_TOOLS` 和 `AGENT_TOOL_ACTIONS` 删除 `organ_memory_v2_recall`、`organ_memory_v2_detail`，理由是读取会写 hits 命中状态。

**关键有效性问题：**

- `agentWriteVerdict()` 是唯一使用 `AGENT_ALLOW_TOOLS` 的函数，定义在 `agent-isolation.js` L38–L51。
- **本包勘误后的实际调用链：** `operation-policy.js` L3 `import {agentWriteVerdict} from './agent-isolation.js';`，L103 `const v=agentWriteVerdict(meta,args,{isMainSession});`；`execution-runtime.js` L37 调用 `policy.check(...)`；`index.js` L11076 创建 `executionRuntime` 时传入 `policy:operationPolicy`。
- `index.js` L145 只 import `parseAgentKey, createAgentWorkspaces`，但这**不等于** `agentWriteVerdict` 没有调用点；它由 `operation-policy.js` 间接接入。
- `_soul-new-index.js` 同样只 import 这两个符号，但同样不是唯一调用链。

因此：**这次“白名单收紧”不是死代码。** 对走 `operation-policy.check()` 的非主会话工具调用，删除 `organ_memory_v2_recall` / `organ_memory_v2_detail` 会返回 `agent-tool-not-allowlisted`。仍需运行时 trace 才能确认所有子 Agent 工具调用都经过这条链；但“0 调用点”的旧结论已撤回。详见 `reports/01a-erratum-agent-write-verdict.md`。

生命周期风险（既有）：

- `createAgentWorkspaces` 的 `live` Map 按 `agent:<id>-<runId>` 增长；`acquire` 只在同 key 命中 TTL 时清理。
- 全生产 JS 中 `.sweep(` 0 次；`.release(` 仅 2 处，且都是 execution runtime，不是 agent workspace。
- `appendWork` 用 `appendFileSync` 写 `work-memory.jsonl`，无大小上限。
- 当前 `agentIsolation` 默认 `false`，现网未启用；一旦启用，每个子 Agent run 都会留下 Map 条目和磁盘文件。

### 2.3 `expression-learning.js`

没有 12-02 直接前基线；与 11-22 历史副本的唯一差异是 `hintDetailed` 增加 `readOnly`：

- L24 增加 `readOnly=false` 参数。
- L41–L45 把 `uses` 累加、`applications` 写入、`save()` 包进 `if(!readOnly)`。
- 方向正确：子 Agent / 非号主调用时，至少不再由 `hintDetailed` 自己写 `uses` 和 applications。

残余写点：

- `recordUsage`（L49）和 `recordOutcome`（L50）本身没有 `readOnly` 参数，仍会写 `state.applications` 并 `save()`。
- `index.js` L11238–L11246 `rememberContextUsage()` 在 `options.trace===false` 时会调用 `expressionLearning.recordUsage`；L11319 正是这个分支。
- 因此“`readOnly` 透传”不能等同于“全链路只读”。若子 Agent 路径触发 `rememberContextUsage` 或后续 `recordUsage`，仍可能落盘。需要把所有写点按会话身份统一收口，不能只包 `hintDetailed`。

规模与定时器：

- 文件内无 `setInterval`/`setTimeout`/`.on`/`addEventListener`/`watch`。
- `state.items` 上限 500，`applications` 上限 300，`pending[scope]` 每 scope 上限 40。
- `pending` / `last` 的 scope 键没有全局上限；scope 由 account/key/persona hash 组成，agent key 含 runId。当前状态 13,168 B，`items=18`、`applications=3`、`pendingScopes=1`、该 scope pending 0 条，现网规模很小。
- `index.js` L12080 每 60 秒遍历所有 effectiveUsers/effectiveGroups 串行 `await expressionLearning.learn(...)`；只有 pending ≥6 且超过 30 分钟才调模型，未见重试风暴。

### 2.4 `soul.js`

变更只有 1 个 hunk：

- 证据 quote 最小长度从 4 改为 8。
- 新增来源角色限定：只允许 `role==='assistant'` 或 `role==='owner'` 的事件作为人格证据；群友/他人的发言一律排除。

评估：

- 这是人格纯净度修复，方向正确。
- 新增 role 过滤是 `events.find` 线性查找，最多 8 条证据，开销有限。
- `collectEvents` 会先把同一 persona/account 下所有 lifeMemory scopes 的所有 days/events 建成 `out`，再 `sort`，最后 `slice(-80)`；这是“先建全量再截断”，但只在 `soulDistill.enabled===true` 且 `memory.enabled` 时运行，当前 `soulDistill` 默认 false。
- 需要验证 `lifeMemory` 历史事件是否都带 `role`；当前 `collectEvents` 用 `e.role==='assistant'` 判断 assistant，其余按 `speakerId`/私聊 key 判断 owner，否则 other。若某些历史 assistant 事件 role 为 `shared`，会被排除，这是预期的隐私收紧，但可能让部分旧证据不可用。

### 2.5 `index.js`

3 个 hunks，25 insertions / 6 deletions。逐项：

1. `takeHandoffMemo`：内存取出后同步 `getHandoffStore().removeByKey(key)` 删除磁盘副本；异常捕获并 log。方向正确，增加一次磁盘 unlink，量很小。
2. 身份切换：新增 `identityChanged`；换人设分支删除旧 memo、清 `pendingHandoff`，且不再复用旧摘要。方向正确。注意 `stored session missing` 分支没有设置 `identityChanged`，仍可能按已知 `sessionId` 读取旧 memo；这是同一身份下的残留边界，不等于跨人设复活。
3. `localCurrentPersonaState`：`agentIsolation` 开启且 `parseAgentKey(chat.key)` 的子 Agent 会话只回读已存服装状态，不落盘。方向正确；开关关闭时该保护不生效。
4. `collectEvents`：新增 `role` 字段；assistant 直接标 assistant，owner 由 `settings.owners` 或私聊 speaker 判断，其余 other。与 soul 的 role 过滤配套。
5. `bridge_context`：
   - `privateOwner` 排除子 Agent；正确。
   - `recallReadOnly` 改为 `settings.agentIsolation?.enabled===true && (子 Agent || !privateOwner)`。
   - **这是 fail-open 回归**：旧版 `recallReadOnly=Boolean(recallAgent?.agentId)||!privateOwner`，任何非号主私聊都只读；新版在 `agentIsolation` 关闭时，非号主私聊的 `recallReadOnly=false`，记忆 recall 可写 hits。
   - 当前 settings 中 `agentIsolation` 字段缺失，默认 false，所以该回归在现网生效；影响范围是“非号主私聊 + memory/learning recall 命中状态”。
6. `hintDetailed` 透传 `readOnly`；见 2.3 的残余写点。
7. `bridge_memory_review`：新增“只能在号主私聊中审核”的硬限制；方向正确，群聊/非号主私聊不能再触发转正。

`index.js` 全文 `setInterval|setTimeout|.on(|watch(` 共 134 处，属于既有背景；本次 diff 没有新增 timer/listener。

## 3. 与 12-02 崩溃的关系

- 五个文件最后修改时间 13:33:53–13:36:54，崩溃发生在 15:49:17；时间上相邻，但不能据此归因。
- `importance-index` 的全量写盘、`agentWorkspaces` 的无上限增长、`expression` 的 scope 键增长，都是“长期运行风险”，不是本次 15:47 内存弹窗的直接证据。
- `agent-isolation` 白名单改动目前不生效；`recallReadOnly` 回归是权限/写盘问题，不是宿主退出问题。
- 结论：**没有因果证据；不要把 bridge 变更写成 12-02 崩溃原因。**

## 4. 建议分级（供龙娘拍板）

| 项目 | 建议 |
|---|---|
| `agentWriteVerdict` 已接线，但覆盖范围待运行时确认 | 观察项；静态已由 `operation-policy.js` L103 调用，不能再说“未接线” |
| `recallReadOnly` 开关关闭时 fail-open | 待修；应改为不依赖 `agentIsolation` 的 fail-closed 判定 |
| `importance-index` 710KB 全量重写 | 观察项；若消息量上来，建议增量/分片/降低保存频率 |
| `agentWorkspaces` 无 sweep/release | 观察项；启用隔离前必须补 TTL 清扫与 release |
| `expression` scope 键无全局上限 | 观察项；启用多 Agent 前补全局 cap |
| `readOnly` 残余写点 | 待修；统一收口 `recordUsage` / `rememberContextUsage` |
| `soul` 全量建事件数组 | 观察项；`soulDistill` 开启前做规模压测 |

## 5. 证据文件

- `evidence\diff-importance-index.js.txt`
- `evidence\diff-agent-isolation.js.txt`
- `evidence\diff-soul.js.txt`
- `evidence\diff-index.js.txt`
- `evidence\diff-expression-learning-vs-20261122.txt`（历史参照，不是直接前基线）
- `source\bridge-current\*`、`source\bridge-backups\*`
- `MANIFEST.csv` 记录字节数与 SHA256

## 6. 大白话总结

这次五个文件里，真正“改对了”的是索引首次运行、soul 证据来源、备忘录销毁、审核权收紧。真正需要盯的是两件事：第一，子 Agent 工具白名单删了但没人调用那个判定函数，等于门锁换了牌子、门闩没动；第二，`recallReadOnly` 在开关关闭时反而放开了非号主私聊的写权限，这是倒退。至于它们和 12-02 崩溃的关系，目前只能说是“同一天改的”，没有证据能定罪。

