# E：hippocampus 跨会话隔离补充调查（只读源码级）

> 结论先行：**`memory-v2`（hippocampus）当前是进程级全局共享存储，不是按会话/账号/人格隔离的存储。** 私聊和群聊调用的是同一个 `memory-v2` 器官、同一个 `hippocampus` key、同一批 entries；`organ_memory_v2_*` 工具是 global 工具，execute 不接收 chat/agent，`recall` 可以返回全库排序，`detail` 可以按 id 取全文。`memoryHub` 是另一套“按 chat 存文件、跨 chat 读但经披露过滤”的 bridge 记忆，和 hippocampus 不是同一层。
>
> 本报告区分三类证据：**已证实（源码/数据文件直接证明）**、**代码支持但未实测**、**尚缺证据**。没有做真实跨会话实验，没有调用记忆工具，没有输出任何记忆正文，没有修改任何记忆文件。

## E1 数据文件事实

| 项目 | 实测值 |
|---|---|
| 文件 | `D:\iT\digital-life-state\organs\kv\memory-v2.json` |
| 大小 | 95,135 B |
| SHA256 | `6B4DEA6D999A104F14BD9E29879F595CFD777939DFEC6BE174B35DDBCBAEC3E9` |
| 顶层 key | 仅 `hippocampus` |
| store 字段 | `version / seq / cursor / entries / cold` |
| `seq` | 160 |
| `entries` | 160 |
| `cold` | 0 |
| entry 字段 | `id / kind / text / weight / createdAt / lastAccessAt / hits / tags` |
| 作用域字段 | **无**。没有 `scope/chat/session/conversation/persona/account/owner` 之类字段 |

这说明：实体数据层没有“这条记忆属于哪个会话/账号/人格”的分区键。即使上层想过滤，也没有可靠的归属字段可过滤。

## E2 写入路径：一份 organ，一份 KV，一份 hippocampus

### E2.1 `memory-v2.ts` 只有一个模块级 organCtx

`D:\iT\digital-life-core\web-ui\organs\self-made\memory-v2.ts`：

| 行 | 事实 |
|---|---|
| 36 | `let organCtx = null` |
| 39 | `const STORE_KEY = 'hippocampus'` |
| 140-156 | `loadStore()` 读 `organCtx.kv.get(STORE_KEY)`；`saveStore()` 写 `organCtx.kv.set(STORE_KEY, store)` |
| 271/278 | `remember` 的 execute 是 `(args) => ...`；没有 agent/chat/session 参数 |
| 320/327 | `recall` 的 execute 是 `(args) => ...`；没有 agent/chat/session 参数 |
| 376/381 | `detail` 的 execute 是 `(args) => ...`；没有 agent/chat/session 参数 |

`organCtx` 是加载时注入的单实例上下文；`loadStore()` 只从 `kv.get('hippocampus')` 取一份 store，不按调用者分键。`recall` 的 `loose:true` 返回全库排序，`detail` 按 id 取全文。

### E2.2 `digital-life-core/index.ts` 只创建一个 OrganHost

| 行 | 事实 |
|---|---|
| 4286-4323 | `organKV(organ)` 的缓存键只包含器官名；文件路径是 `organKvDir/<organ>.json` |
| 4802 | 只 `new OrganHost([memoryOrgan], ...)` 一次 |
| 6998 | `organHost.loadAll()` 一次 |

没有按 agent/account/persona/chat 创建独立 `OrganHost` 或独立 `memory-v2` 实例的代码；也没有把 chat/session 作为 KV key 的一部分。

### E2.3 工具注册是 global

`digital-life-core/index.ts:4620`：

```ts
ctx.tools.register(defineTool({
  name: fullName,
  ...
}))
```

`src/life-organ.ts:133-137` 生成 `organ_<organ>_<tool>`；`memory-v2` 会被清洗成：

- `organ_memory_v2_recall`
- `organ_memory_v2_detail`
- `organ_memory_v2_remember`

这些是 global 工具，不是 agent-scope 工具。任何能调用 global 工具的 agent 都能调用它们；execute 只拿 `args`，不拿 `exec/agent/chat`。

## E3 会话间到底能读到什么

| 路径 | 存储分区 | 跨会话读取 | 过滤 |
|---|---|---|---|
| `organ_memory_v2_recall/detail` | 进程级一份 `memory-v2.json` | **可以直接读** | 无 scope 过滤；`recall` 全库排序，`detail` 按 id 全文 |
| `bridge_context` 的 memory 分支 | `memoryHub` 按 chat scope 文件 | 可跨 chat 读 | `disclosureProjection` 过滤私密原文，允许本人公开表达/偏好跨场合 |
| `lifeMemory` | 按 `kind/account/key/persona` 分文件 | 受 `allowed(meta)` 限制 | 代码上隔离更强 |

### E3.1 memoryHub 是“跨 chat 读 + 披露过滤”，不是物理隔离

`D:\iT\dsh-im-bridge\memory-hub.js`：

- `22` 的 `permitted` 只校验 `private:/group:` key 和 `allowed`；
- `36-45` 的 `documents(meta)` 会把同一 `accountId` 下所有通过 `permitted` 的 scope 文档合并；
- `72` 的 `projected(meta)` 再对每行执行 `disclosureProjection`；
- `88` 的 `recall` 用合并后的 projected rows；
- `202-203` 的 `evidence` 在 `localOwner=false` 时也走 `disclosureProjection`，`localOwner=true` 才返回原始行。

`memory-continuity.js:21-53` 的披露规则：

- 不同 chat 的 `privacy==='private'` 行直接 `null`；
- 本人 assistant 的自身表达可跨 chat；
- 群聊里同一 speaker 的 public statement 可进其私聊；
- 私聊普通“我喜欢/不喜欢/习惯…”可投影到该 speaker 的群聊；
- 群聊公共话题可进私聊；
- 其他情况 `null`。

所以 memoryHub 不是“每个 chat 完全看不见彼此”，而是“私密原文不跨 chat，但同一人的公开表达/偏好可以跨场合”。

### E3.2 lifeMemory 的隔离更强

`D:\iT\dsh-im-bridge\life-memory.js`：

- `55`：`filename(meta) = hash([kind, accountId, key, personaId])`
- `79-90`：`createLifeMemory` 按 meta 读写独立文件
- `allowed(meta)` 再校验

这一层是按 `kind/account/key/persona` 分文件的，代码上比 hippocampus 更有隔离性。

## E4 群聊/私聊是否能访问同一批 hippocampus 条目

**代码上：可以。**

原因：

1. `organ_memory_v2_*` 是 global 工具；
2. execute 不接收 `chat/agent/session`；
3. `memory-v2` 只从 `kv.get('hippocampus')` 读一份 store；
4. `recall` 的 `loose:true` 返回全库排序；
5. `detail` 按 id 取全文；
6. 没有 scope 字段可以过滤。

也就是说：群聊里一次 `organ_memory_v2_recall` 和私聊里一次 `organ_memory_v2_recall`，只要进程是同一个、`memory-v2` 器官是同一个，读到的就是同一批 entries。R1 测试暴露的“模型改调 `organ_memory_v2_*` 绕过 `bridge_context`”正是这个结构的结果；`bridge_context` 的披露过滤只约束 bridge 路径，不约束 organ 路径。

## E5 证据强度分级

| 结论 | 等级 | 依据 |
|---|---|---|
| `memory-v2.json` 只有 `hippocampus` 一个顶层 store，entries 无 scope 字段 | **已证实** | 直接解析文件结构，160 entries，无 scope 字段 |
| `memory-v2` 是进程级单实例 | **已证实** | `memory-v2.ts` 模块级 `organCtx`；`digital-life-core/index.ts` 单 `OrganHost`、单 `organKV`、单 `loadAll` |
| `organ_memory_v2_*` 是 global 工具，execute 不接收 chat/agent | **已证实** | `index.ts:4620`；`life-organ.ts:133-137`；`memory-v2.ts:271/320/376` 的 `(args) =>` |
| 群聊/私聊读同一批 hippocampus entries | **已证实（代码路径）** | global 工具 + 单 store + 无 scope 过滤 |
| memoryHub 跨 chat 读但经 `disclosureProjection` | **已证实（代码路径）** | `memory-hub.js:36-45/72/88/202-203`；`memory-continuity.js:21-53` |
| lifeMemory 按 `kind/account/key/persona` 分文件 | **已证实（代码路径）** | `life-memory.js:55/79-90` |
| 真实跨会话读出的条目数量/内容 | **未实测** | 任务禁止真实记忆工具调用；没有做跨会话实验 |
| `memory-hub` live 私聊/群聊比例 | **仅文件枚举** | 目录约 2,961 个文件；其中 2 个 scope 文档，均 `privacy=private`，0 个 group scope 文档；未读取正文 |
| `meow-memory` 的实际装载/提示贡献 | **尚缺证据** | 没有定位到独立装载路径；不能因为它有配置就当作 hippocampus 来源 |
| 生产运行时是否已有其他 agent 调 organ 工具 | **尚缺证据** | 没有做生产流量审计；不能声称“已经发生”或“从未发生” |

## E6 最小修复候选与迁移风险（不擅自定方案）

### 方案 1：运行时禁止 organ 记忆工具（访问阻断）

- 在测试/生产 agent scope 上 `tools.restrict` + `tools.guard` 拒绝 `organ_memory_v2_*`，只允许 `bridge_context`。
- 优点：改动小，能立即阻断测试绕过；不迁移数据。
- 缺点：只阻断“通过工具调用”的路径；不解决存储全局共享；其他 agent/服务若直接读 organ KV 仍可读；不能声称“记忆已隔离”。
- 风险：如果生产还有其他合法调用 organ 记忆的功能，会一并被拒绝；需要按 agent/场景白名单。

### 方案 2：给 `memory-v2` 增加 scope 分区（真正存储隔离）

- 在 `organKV` / `memory-v2` 的 store key 中加入 `scope`（例如 chat/persona/account），或按 scope 分文件。
- 优点：真正隔离；`recall/detail` 天然只读本 scope。
- 缺点：需要迁移 160 条既有 entries；没有历史归属字段，只能给 legacy scope 或人工归类；跨会话“共同记忆”需要显式复制/共享机制。
- 风险：迁移错归属会造成记忆丢失或串场；需要备份、双写/回滚方案；性能和多实例缓存需要重新验证；不能在未批准前改生产。

### 方案 3：把 QQ 会话记忆统一到 memoryHub/lifeMemory（需龙娘决定）

- 让 `bridge_context`/memoryHub 成为唯一权威记忆源，禁止 organ 记忆工具。
- 优点：复用现有披露过滤和分文件隔离。
- 缺点：改变记忆架构；hippocampus 的 160 条 entries 需要迁移/归档；QQ 以外场景的读取路径要重定向。
- 风险：这是产品级决策；本轮不擅自决定“QQ 唯一权威记忆源”。

**建议的审查顺序**：先做方案 1 作为测试/生产访问边界（可逆、低迁移风险），同时把方案 2 作为真正的隔离修复单独评审；方案 3 等龙娘明确“QQ 唯一权威记忆源”后再做。三者都不应在未批准前写生产。

## E7 本轮未做/不能声称

- 未做真实跨会话实验；未调用 `organ_memory_v2_*` 或 `bridge_context`。
- 未读取其他联系人记忆正文；未输出任何记忆正文。
- 未修改 `memory-v2.json`、`memory-hub`、`life-memory`、人格/成长数据。
- 未重跑 R1 专项测试；未启动/重启 DSH/小鱼。
- 未决定 QQ 唯一权威记忆源；未做生产迁移。
- `memory-hub` 的 2 个 scope 文档只做了文件枚举和 `privacy` 字段读取，没有把私聊/群聊比例外推为全量结论。
