# 五个生产文件关联审查

## 1. 结论摘要

- 五个文件都在 **2026-12-02 13:33–13:36** 被写入；DSH 约 **15:12:58** 启动，**15:13:08** 加载 bridge，确实在崩溃前加载了这些代码。
- `index.js` 的 25 insertions / 6 deletions（8 个 hunk）主要不是“增加内存分配”，而是**权限收紧、只读早退、身份边界、记忆审核限权**；唯一新增的同步磁盘操作是 `takeHandoffMemo` 的 `removeByKey`。
- 其他四个文件：`importance-index` 区分首次运行/损坏；`agent-isolation` 从子 Agent 白名单**移除**两个会写命中状态的工具；`expression-learning` 在只读时**不累加 uses、不 save**；`soul` 提高证据门槛并限定 owner/assistant 角色。
- **没有发现**新增的无界数组/缓存、重复定时器、未清理监听器、无限递归、Promise 积压、大对象长期引用、频繁 JSON 序列化、同步阻塞、子进程重复启动或异常重试循环的**直接证据**。
- 但“静态没有明显问题”**不能排除**五个文件；当前也**没有**它们在 15:47 窗口实际执行的日志证据。结论：**E（五个生产文件是否存在可信崩溃关联）= NO（直接因果证据不足）**，不是“已证明无关”。

## 2. 文件与版本基线

| 文件 | 当前大小 | 当前 SHA256 | mtime（UTC+8） | 修改前备份 | 备份 SHA256 | diff |
|---|---:|---|---|---|---|---|
| `D:\iT\dsh-im-bridge\index.js` | 978,578 B | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` | 2026-12-02 13:36:54.069 | `index.js.bak-before-final-20261202`，976,526 B | `BACFE988631C9EE74B2B4F71EFE887E20D8800467F267574A1971C850D6BE5E9` | 25 insertions / 6 deletions；8 hunk |
| `importance-index.js` | 8,126 B | `1FB9BFCD569EA93BB2963430B182A191A53FB228C505054407C8E2A42F651DBB` | 2026-12-02 13:33:53.548 | `importance-index.js.bak-before-final-20261202`，7,797 B | `CEDD2D0CA300F72CFB0C04358E2E380CA35DE7F5452BADF2093B18A80CAF0653` | 8 insertions / 3 deletions |
| `agent-isolation.js` | 8,104 B | `FC7C483597529AB46F9122CD3618813D612579268AE9A4E457D6E8E9F802597E` | 2026-12-02 13:34:01.345 | `agent-isolation.js.bak-before-final-20261202`，8,094 B | `2BFC636B7994598C067D557946902A62F464AFB0D7AA8032B2129C6EB917C46A` | 3 insertions / 4 deletions |
| `expression-learning.js` | 9,658 B | `32C0FE29687C18F1C0C77A5B508A0D61A1404DB99BE648FDDA831DAD5078142C` | 2026-12-02 13:34:20.196 | **无 12-02 直接前备份**；对比 `D:\iT\_backup\20261122_link\B_full\expression-learning.js` | 历史副本非同日基线 | 6 insertions / 4 deletions（vs 11-22，2 hunk） |
| `soul.js` | 9,861 B | `C05CAC53B277481832235367256589B3B5BEC21ABEE0071B2901CFC2D35577E1` | 2026-12-02 13:35:44.640 | `soul.js.bak-before-final-20261202`，9,529 B | `54BFA8B5E99476E686FAF51B1373F5253B6DD2F298EA73C4FBDFE5B2B9EC9553` | 4 insertions / 1 deletion |

> `expression-learning.js` 的 mtime 证明它在 12-02 被写过；但“12-02 当天改了什么”只能与 11-22 历史副本比较，不能声称这是“12-02 直接前基线”。

## 3. `index.js` 八个 hunk 逐项审查

### 3.1 hunk 1：`takeHandoffMemo` 增加 `removeByKey`（当前 L973–978）

```js
function takeHandoffMemo(key) {
  const item = pendingHandoff.get(key);
  if (!item) return '';
  pendingHandoff.delete(key);
  try { getHandoffStore().removeByKey(key); } catch (e) { ... }
  return ...
}
```

- **改动性质**：内存取出后同步删除磁盘副本。
- **潜在风险**：`getHandoffStore().removeByKey` 是同步文件操作；如果频繁触发，可能造成事件循环阻塞/短时分配，但不是“无界增长”。
- **实际执行条件**：`takeHandoffMemo` 在 L6920 每轮消息路径调用；只有 `pendingHandoff` 有该 key 时才会走 `removeByKey`。`settings.handoffMemo` 当前缺省/关闭（默认 `enabled:false`），`pendingHandoff` 不会由 `scheduleHandoffMemo` 填充。  
- **15:47 证据**：`bridge.log` 窗口没有 `[handoff-memo]` 行。  
- **判断**：**低风险、无执行证据**；不能解释系统级虚拟内存不足。

### 3.2 hunk 2/3：身份变更边界（当前 L5735/L5787/L5797–5799）

```js
let identityChanged = false;
...
identityChanged = true; // 换人设分支
...
if (identityChanged) { pendingHandoff.delete(chat.key); }
if (known?.sessionId && !identityChanged) { ... }
```

- **改动性质**：换人设时丢弃旧备忘录/摘要，避免跨身份复用。
- **潜在风险**：无新增分配；删除 pending 项是 O(1)。
- **实际执行条件**：会话创建/换人设路径；不是每轮消息。
- **15:47 证据**：15:19 有 session 创建日志（`created session ... persona=config`），15:47 窗口没有换人设/创建会话相关日志。
- **判断**：**低风险、无执行证据**；与崩溃无直接关联。

### 3.3 hunk 4：`localCurrentPersonaState` 子 Agent 只读早退（当前 L6191–6198）

```js
if (settings.agentIsolation?.enabled===true && parseAgentKey(chat.key)) {
  const stored = featureState.localPersonaState?.[id];
  if (stored && stored.day===day) return {...};
  return {outfit:'',headwear:'',day};
}
```

- **改动性质**：子 Agent 不写共享服装状态；**减少** `saveFeatures()` 调用。
- **实际执行条件**：`agentIsolation` 开启且 chat.key 是 `agent:` 前缀；当前 `settings.json` 无 `agentIsolation`，默认 false。
- **15:47 证据**：无子 Agent 相关日志。
- **判断**：**降低资源风险**，不是崩溃候选。

### 3.4 hunk 5：`soul.collectEvents` 增加 owner/role（当前 L11019）

```js
const owners=(settings.owners||[]).map(String);
...
const role=e.role==='assistant'?'assistant':(owners.includes(...)?'owner':'other');
out.push({... text, role});
```

- **改动性质**：给每条事件加 `role`，并预先构造 owners 数组；用于过滤“只接受 assistant/owner 证据”。
- **潜在风险**：`collectEvents` 会遍历所有 `lifeMemory.scopes()`，对每个 scope 调 `lifeMemory.snapshot(s)`，再把所有 events 放进 `out`。这是**全量物化**；如果 scope/事件数量很大，单次 tick 可能产生较大临时对象。
- **实际执行条件**：`soulStore.tick` 只在 `settings.soulDistill?.enabled===true` 且 `settings.memory.enabled` 时调用（L8468）；当前 `settings.json` 没有 `soulDistill` 键，默认关闭。手动 `growth process` 也可能 force tick（L8918），但没有 15:47 调用证据。
- **15:47 证据**：`bridge.log` 窗口没有 `soul:` / `distilled persona=` 行。
- **判断**：**中等静态风险（全量扫描）但未执行**；不能作为本次直接原因。

### 3.5 hunk 6：`bridge_context` 只读判定（当前 L11273/L11296/L11311）

```js
const recallAgent = settings.agentIsolation?.enabled===true ? parseAgentKey(chat.key) : null;
const privateOwner = chat.kind==='private' && chat.isOwner===true && !recallAgent;
const recallReadOnly = settings.agentIsolation?.enabled===true && (Boolean(recallAgent?.agentId)||!privateOwner);
...
readOnly: recallReadOnly
```

- **改动性质**：收紧“子 Agent 借用号主权限”的漏洞；但从旧式 `Boolean(recallAgent?.agentId)||!privateOwner` 改成“必须先开启 agentIsolation”后，**当 agentIsolation 关闭且会话是群聊时，readOnly 变 false**。这是一个**权限/写行为回归**：群聊非号主调用 `bridge_context` 的 expression 分支时，可能累加 uses 并 `save()`。
- **潜在风险**：如果高频群聊调用 `bridge_context` + expression，可能增加同步 JSON 写；但 `bridge_context` 是显式工具，不是每轮自动调用。
- **15:47 证据**：`bridge.log` 15:13–15:48 没有 `tool=bridge_context`；窗口内只有 `bridge_life_share`、`bridge_capabilities`、`organ_memory_v2_remember`、`pwsh`。  
- **判断**：**安全回归值得记录，但不是本次崩溃证据**；没有实际调用。

### 3.6 hunk 7：`expression hintDetailed` 传 `readOnly`（当前 L11311）

```js
expressionLearning?.hintDetailed(..., { readOnly: recallReadOnly, ... })
```

- **改动性质**：让 expression 学习在只读上下文不写 uses/applications。
- **实际执行条件**：`bridge_context` 的 `expression` topic；窗口内无调用。
- **判断**：**降低写风险**；无执行证据。

### 3.7 hunk 8：`bridge_memory_review` 限号主私聊（当前 L11550）

```js
if (!(chat.kind==='private' && chat.isOwner===true)) throw Error('记忆审核只能在号主私聊中进行');
```

- **改动性质**：限制审核工具；**减少**群聊触发转正。
- **判断**：**降低风险**，无崩溃关联。

## 4. 其他四个文件逐项审查

### 4.1 `importance-index.js`

| 项 | 内容 | 资源判断 |
|---|---|---|
| `load()` 当前 L79–95 | `ENOENT` 不再标 degraded；其它解析/结构错误仍标 degraded | 不增加内存；避免首次运行永远建不起来 |
| `save()` 当前 L119–133 | `load()` → `sanitize` → `JSON.stringify(doc)` → 写 tmp → `writeFileSync(path+'.bak', readFileSync(path))` → `renameSync` | **同步全量写**；每次 save 会读整个旧文件、写 bak、写 tmp、rename；文件约 710 KB，单次约 1–2 MB 级临时缓冲，不是无界增长 |
| 触发 | `memory-hub.js` L101 仅在 `importanceOn()` 时 `imp.set` + `scheduleImportanceSave()`；L52 500 ms 去抖 | 当前 `settings.memory.importanceIndex` 为 null/未开启；无 15:47 写入证据 |
| 风险 | 若开启且高频写入，事件循环可能被同步 I/O 阻塞；不会直接造成系统提交内存耗尽 | **中低**；不是崩溃候选 |

### 4.2 `agent-isolation.js`

| 项 | 内容 | 资源判断 |
|---|---|---|
| 当前 L20–22 | `AGENT_ALLOW_TOOLS` 从 `bridge_context, organ_memory_v2_recall, organ_memory_v2_detail, ...` 改为只保留 `bridge_context` + 提交/候选 | **减少**子 Agent 可调用工具；减少 recall/detail 的写命中状态 |
| 当前 L45 | 未在白名单则拒绝 | 更严格 |
| 触发 | `settings.agentIsolation.enabled` 当前 false | 无执行证据 |
| 风险 | 不是资源增加；是权限收紧 | **低** |

### 4.3 `expression-learning.js`

| 项 | 内容 | 资源判断 |
|---|---|---|
| 当前 L24 | `hintDetailed` 增加 `readOnly=false` | 无新增大对象 |
| 当前 L41–45 | `if(!readOnly){ ... item.uses++ ... save(); }` | 只读时**不写**；减少 JSON 写 |
| 触发 | 通过 `bridge_context` expression 分支；窗口内无 `bridge_context` | 无执行证据 |
| 风险 | 仍会构造 `patterns`/`samples` JSON 字符串；有界（最多 2 条 pattern + 3 条 sample） | **低** |

### 4.4 `soul.js`

| 项 | 内容 | 资源判断 |
|---|---|---|
| 当前 L45 | 证据 quote 最短从 4 字提高到 8 字 | 减少 evidence 数量 |
| 当前 L46–47（新增） | 只接受 `assistant`/`owner` 角色 | 减少 evidence；每事件加 role 字段 |
| 触发 | `soulDistill.enabled` 当前 false | 无执行证据 |
| 风险 | `collectEvents` 全量物化（见 3.4）；但功能关闭 | **中低静态，未执行** |

## 5. 组合调用关系

- `index.js` 直接 import：`expression-learning.js`（L77）、`soul.js`（L83）、`agent-isolation.js`（L145）、`handoff-memo.js`（L146）。
- `index.js` 不直接 import `importance-index.js`；由 `memory-hub.js` L9 导入，`memory-hub.js` 由 `index.js` L11717 创建。
- 五个文件的组合不是“单一路径全跑”，而是**按开关和工具调用分叉**：

| 能力 | 入口 | 默认状态 | 15:47 窗口是否执行 |
|---|---|---|---|
| handoff memo | `takeHandoffMemo` L973 / L6920；`scheduleHandoffMemo` L1010 | `handoffMemo` 缺省/关闭 | 无 `[handoff-memo]` 日志；pending 未填充 |
| 身份边界 | 会话创建 L5735–5799 | 会话创建时 | 15:19 有 session 创建；15:47 无 |
| 子 Agent 服装只读 | L6191 | `agentIsolation` 关闭 | 无 |
| soul 事件收集 | L11019；tick L8468 | `soulDistill` 关闭 | 无 `soul:` 日志 |
| bridge_context | L11244–11311 | 工具调用时 | 窗口内无 `bridge_context` |
| expression 只读 | L11311 / expression L24 | 随 bridge_context | 无 |
| memory review | L11539–11550 | 工具调用时 | 窗口内无 |
| importance index | memory-hub L101/L52 | `importanceIndex` 未开启 | 无 |
| agent isolation | L20/L45 | 关闭 | 无 |

## 6. 资源风险清单逐项核对

| 风险模式 | 是否存在 | 证据/判断 |
|---|---|---|
| 无界数组/缓存 | 未发现 | `soul` cache 按文件 key；`out` 是单次局部数组；未发现 grow-only 全局数组 |
| 重复定时器 | 未发现新增 | `takeHandoffMemo`/`identityChanged` 无定时器；memory-hub 500ms 去抖有 `impTimer` 防重 |
| 未清理监听器 | 未发现新增 | 五文件 diff 无新 `on/addListener` |
| 重复注册 | 未发现新增 | `bridge_memory_review` 反而限权；`soul`/expression 无新注册 |
| 无限递归 | 未发现 | 无新增递归调用 |
| Promise/任务积压 | 未发现直接证据 | 没有 15:47 的队列/任务日志；`bridge_life_share` 正常返回 |
| 大对象长期引用 | 未发现直接证据 | `soul` 的 `out` 是局部；`importance` 全量索引常驻约 710 KB 是设计规模 |
| 重复读取/复制大对象 | 部分存在 | `soul.collectEvents` 全量 snapshot；`importance.save` 全量 stringify；均受开关/频率限制 |
| 频繁 JSON 序列化 | 部分存在 | `importance.save`、expression `save()`、`soul` prompt `JSON.stringify`；无 15:47 执行证据 |
| 同步阻塞 | 部分存在 | `importance.save()` 同步读写；`takeHandoffMemo.removeByKey` 同步；均非热路径默认 |
| 子进程重复启动 | 存在代码风险，未证实 | `index.js:1285` detached spawn 8777；无 PID/exit/error 清理；见 `CHILD_PROCESS_LIFECYCLE.md` |
| 异常重试循环 | 未发现新增 | `soul` 失败后 6 小时退避；非无限重试 |

## 7. 事实/推断/未知

### 事实

- 五个文件均在 12-02 13:33–13:36 被写入；DSH 15:12 启动，15:13:08 加载 bridge。
- `index.js` 的 25/6 主要是权限与边界收紧；`agent-isolation` 移除了两个会写命中状态的工具；`expression-learning` 只读时不写；`soul` 提高证据门槛。
- `importance-index.js` 的 `save()` 仍是同步全量读写；`memory-hub.js` 有 500 ms 去抖。
- 15:47 窗口没有 `bridge_context`、`soul:`、`[handoff-memo]`、`importance index` 相关日志。

### 推断

- 这些改动更像“功能/权限修正”，不像“引入大内存分配”的变更；但 `soul.collectEvents` 的全量物化和 `importance.save` 的同步全量写，在开启且高频时仍有资源风险。
- 如果崩溃由 bridge 侧触发，最可能的入口不是五个文件本身，而是**其他热路径**（例如大量工具结果、图片/视频、模型响应、`bridge_life_share` 3,464 B 等）；但这仍是推断，不能替代证据。

### 未知

- 五个文件在 15:47 前是否被调用；没有调用级日志。
- `bridge_context` 是否在 15:47 前被调用但未记录；`bridge.log` 不记录所有工具调用。
- `soul.collectEvents` 若被手动 `growth process` 触发，是否造成瞬时大对象；没有 15:47 记录。
- 群聊非号主在 `agentIsolation` 关闭时调用 `bridge_context` expression 的写频率；没有统计。

## 8. E 的最终回答

**E = NO（没有可信的直接崩溃关联证据）。**

- **不能排除**：五文件在 15:47 前被加载，且 `index.js` 的 `bridge_context` 改动存在权限回归；`soul.collectEvents`/`importance.save` 有静态资源风险。
- **不能认定**：没有调用日志、没有内存曲线、没有 dump，无法把某个函数与 15:47:45 的系统内存不足或 15:49:18 的 host 退出连成因果链。
- **下一步**：在受控下一次启动中，给这五个函数的入口加**只读计数/耗时日志**（不改业务逻辑），并同时采集逐进程内存；否则只能停留在“同期变更 + 静态风险”。
