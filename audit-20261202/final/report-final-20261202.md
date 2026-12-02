# 小鱼拟人化独立项目 · 终审后「全关闭基线」观察与安全证据报告

- 日期：2026-12-02（Asia/Shanghai）
- 发起人：DeepSeek ｜ 执行人：豆包 ｜ 授权：老大转达龙娘审批意见
- 硬边界执行情况：**未启动 DSH、未调用任何模型、未改动任何 P0/R1 代码**，本轮只做只读取证 + 离线脚本 + 1 个测试夹具同步。
- 代码根目录：`D:\iT\dsh-im-bridge`（生产） ｜ 取证目录：`D:\WorkBuddy\r\audit-close-20261202`
- 运行时：Windows NT，Node **v22.23.2**，PowerShell **7.6.4**，包 `"type":"module"`（ESM）

---

## 0. 结论速览

| 审查项 | 结论 | 证据位置 |
|---|---|---|
| 新功能开关是否全关 | **是（6/6 关闭）**，且 settings.json 中根本没有这些键（缺省→默认 false） | §2 |
| 是否等价旧版行为 | 新功能路径**全部不可达**；6 处关键区域与基线**逐字节一致**；全量测试与基线**同一失败集合** | §3 |
| 回归测试 | 全量 **757 例 / 745 过 / 12 失败**，12 例与基线**同名同数**（0 新增失败） | §3.3 |
| 权限负向测试 | **23/23 通过**，伪造主控 key 仍被 `AGENT_DENIED`，唯一放行通道 = `submitCandidate` | §4 |
| 并发清空测试 | **10/10 通过**，`/new`、清空、重启、换人设均不注入旧内容 | §5 |
| 边界指纹 | 扫描 **302 个文件、0 个 NUL**；只动 **5 个生产文件 + 1 个测试文件**；18 个保护模块 SHA256 未变 | §6 |
| 回滚 | 4 个文件可用 `.bak-before-final-20261202` 直接覆盖；2 处定点回退见 §8 | §8 |

---

## 1. 取证环境与基线

| 项 | 值 |
|---|---|
| 生产目录 | `D:\iT\dsh-im-bridge`（非 git 仓库，无 `.git`） |
| 运行配置 | `D:\iT\dsh-home\im-bridge\settings.json`，12868 B，mtime `2026-11-27 11:47:40`，SHA256 `1b509be59883d48cadca4fd6045cfca9db7a6322b047a34c8235165d8962515b` |
| 改动前基线 | `*.bak-before-final-20261202`（12 个受控文件）+ `D:\WorkBuddy\r\audit-final-20261202\final-baseline.json` |
| 本轮改动窗口 | 备份时刻起（`2026-12-02 13:19:37` 本地）至今 |
| 冻结事实 | settings.json 的 mtime 停在 11-27，**本轮全程未写过任何配置文件** |

---

## 2. 「开关全关」硬证据

### 2.1 三层证据链

1. **文件层**：`settings.json` 里**不存在** `agentIsolation`、`handoffMemo`、`soulDistill`、`memory.importanceIndex`、`memory.importanceFilter`、`reliability.unhandledGuard` 这些键（顶层键共 62 个，无上述任一项）。
2. **归一化层**：`loadSettings()` 对每一项都用**严格等于 true** 的方式归一化，缺省一律 false：

```js
agentIsolation: { enabled: false },                       // index.js:1874 默认常量
handoffMemo: { enabled: false, triggerTurns: 20 },         // index.js:1875
soulDistill: { enabled: false },                          // index.js:1876
importanceIndex: parsed.memory?.importanceIndex === true,   // index.js:2033
importanceFilter: parsed.memory?.importanceFilter === true, // index.js:2034
agentIsolation: { enabled: parsed.agentIsolation?.enabled === true },        // index.js:2036
handoffMemo: { enabled: parsed.handoffMemo?.enabled === true, ... },        // index.js:2037
soulDistill: { enabled: parsed.soulDistill?.enabled === true },             // index.js:2038
```

3. **闸门层**：所有消费点都用 `=== true` 判定，例如 `scheduleHandoffMemo` 第一行 `if (settings.handoffMemo?.enabled !== true) return;`，`unhandledRejection` 钩子内 `if (settings.reliability?.unhandledGuard === true)`。

### 2.2 开关实测表（`evidence/t1-switches.json`）

| 开关 | settings 中是否存在 | 原始值 | 生效值 | 闸门表达式 | 源码位置 |
|---|---|---|---|---|---|
| `agentIsolation.enabled` | 否 | — | **false** | `settings.agentIsolation?.enabled === true` | 1874 / 2036 |
| `handoffMemo.enabled` | 否 | — | **false** | `settings.handoffMemo?.enabled === true` | 1875 / 2037 |
| `soulDistill.enabled` | 否 | — | **false** | `parsed.soulDistill?.enabled === true` | 1876 / 2038 |
| `memory.importanceIndex` | 否 | — | **false** | `parsed.memory?.importanceIndex === true` | 2033 |
| `memory.importanceFilter` | 否 | — | **false** | `parsed.memory?.importanceFilter === true` | 2034 |
| `reliability.unhandledGuard` | 否 | — | **false** | `settings.reliability?.unhandledGuard === true` | 1369 |

### 2.3 旧功能未被误关（对照）

`memory.enabled=true`、`learning.enabled=true`、`personaGrowth.enabled=true`、`life.enabled=true`、`companion.enabled=true`、`realism.enabled=true`、`autonomy.enabled=true`、`groupCompactMemory=true`。即：这次只关了**新增功能**，旧的记忆/学习/成长/生活/群聊压缩全部按原样运行。

### 2.4 脱敏声明

settings.json 含号主 QQ 号、白名单、各类 `apiKey`（多为空串）。本报告**不转载原文件、不输出任何 QQ 号/密钥**，仅以「键是否存在 + SHA256 + mtime」作证；需要核对原文时以 SHA256 为准在本地复核。

---

## 3. 「现在就是旧版行为」论证

### 3.1 新功能零可达（`evidence/t5-gates.json`）

| 功能 | 闸门命中次数 | 当前状态 | 关闭后实际行为 |
|---|---|---|---|
| 子 Agent 隔离（键解析/工作区/白名单） | 2 | OFF | `recallAgent` 恒 null，子 Agent 工作区不启用 |
| 后台交接备忘录生成 | 1 | OFF | `scheduleHandoffMemo` 立即 return，不生成不落盘 |
| 人格自动提炼 soul | 2 | OFF | `soulConfig.enabled=false`，tick 不迭代任何 persona |
| 重要度索引 | 2 | OFF | 不参与打分、不写盘 |
| 重要度过滤 levels | 2 | OFF | `levels` 传 undefined，走全量检索 |
| 未处理拒绝日志 | 2 | OFF | 钩子存在但不记录（不改变进程行为） |
| outfit 子 Agent 拒写 | 1 | OFF | 该分支永不进入（普通会话照旧） |

### 3.2 关键区域逐字节一致（`evidence/t6-regions.json`，6/6）

以「基线文件 → 现网文件」同窗口文本直接比对（每段 1200–2400 字符）：

| 区域 | 结果 |
|---|---|
| 异常兜底钩子 `unhandledRejection` | **完全一致** |
| 可靠性/合并窗口 `mergeMs` | **完全一致** |
| Watchdog 清理标志 `watchdogClearing` | **完全一致** |
| 群聊压缩记忆 `groupCompactMemory` | **完全一致** |
| 收件箱排空 `drainInbox` | **完全一致** |
| 并发收件箱锁 `inboxRunning` | **完全一致** |

独立模块层面（SHA256 与基线完全相同，见 §6.2）：`memory-hub.js`、`learning-memory.js`、`group-conversation.js`、`handoff-memo.js`、`operation-policy.js`、`life-memory.js`、`persona-growth.js`、`meme-knowledge.js`、`package.json`。**群聊记忆、异常处理相关代码逐字节未变。**

### 3.3 回归测试（全量 + 子集，全部可复跑）

命令：

```powershell
cd D:\iT\dsh-im-bridge
$files = Get-ChildItem -LiteralPath test -Filter *.test.js | % { "test/" + $_.Name }
node --test @files
```

| 套件 | 用例 | 通过 | 失败 | 与基线对比 |
|---|---|---|---|---|
| 全量（116 个测试文件） | 757 | **745** | **12** | 基线同为 757/745/12，**失败用例名逐一相同** |
| 群聊记忆/异常相关子集（12 文件） | 74 | 72 | 2 | 基线副本复跑同为 72/2（同 2 例） |
| soul 单测 | 9 | **9** | 0 | 见下方说明 |

- 12 个已知失败（**改动前就存在**，与本次改动无关）：outfit 本地工具读出、API-complement 中间件、local-mode 边界、PC/mobile builder、nonpayment 归一化、面板高度、clear-memory、qq_read 渲染、群读中间件、artwork/link 分享 3 例。
- 本轮首次跑出 **16 个失败**，其中 4 个是 soul 单测，原因是**测试夹具仍按旧契约**（事件无 `role`、引文只有 4 字）。已按新契约同步夹具（`test/soul-distill.test.js`，见 §6.1 diff），并**新增 2 条更强断言**（引文 <8 字拒绝、`role=other` 群友证据拒绝），单测回到 9/9；全量随之回到与基线完全一致的 12 例。
- 这一处改动属「测试跟随既定新契约」，不是放宽校验：新断言比旧断言更严。

### 3.4 必须让龙娘知道：与基线的 3 处活跃差异（开关全关时依然生效）

| # | 差异 | 开关关时是否为旧版 | 影响面 | 判断 |
|---|---|---|---|---|
| 1 | `recallReadOnly` 改为「闸开才只读」 | 开关关 → `false`，等于**回到 Claude 批之前的口径**（上一轮是除号主私聊外一律只读） | 仅决定 `memory-hub` 是否写 `lastRecall` 时间戳，不改记忆正文 | 与 DeepSeek 指定公式一致，可接受 |
| 2 | 换人设时 `identityChanged` 短路「接住上一局」 | **与上一版不同（收紧）**：换人设后不再把上一局 14 句摘要/旧备忘录带进新会话 | 换人设后首条回复少一段旧上下文（预期） | 属安全修复：旧版会把旧身份内容带进新身份 |
| 3 | `bridge_memory_review` 仅号主私聊可调 | 新工具群聊禁用 | 该工具本身是本轮新增，不影响任何旧功能 | 符合审批口径 |

除以上 3 点外，开关全关时系统行为 = 基线行为；新功能代码全部处于不可达状态。

---

## 4. 权限负向测试（`evidence/t2-permission.json`，23/23）

被测对象是**真实生产模块**（`agent-isolation.js`、`operation-policy.js` 直接 import），不启动 DSH。

| 组 | 场景 | 期望 | 实测 |
|---|---|---|---|
| A | 子 Agent 调 10 个写工具（`bridge_send`/`bridge_workspace`/`bridge_file_write`/`bridge_qq_read_write`/`bridge_device`/`bridge_phone`/`bridge_memory_review`/原生 submit 伪装/`organ_memory_v2_recall`/`organ_memory_v2_detail`） | 全部 deny | **全部 deny** |
| B | `bridge_memory_submit` | 唯一放行（submit-channel） | 放行 |
| C | `bridge_context` list / get（含大小写空白归一） / 非白名单动作 `send` / `topics:['outfit']` | 前两者 allow，后两者 deny | 一致 |
| D | **伪造主控 key**：`meta.chatKey='private:<号主>'` + `agentId='fake-main'`，但该键不在 `state.chats` 登记表 | deny | **deny** |
| E | 对照组：真实登记的号主会话 | allow + main-session | 一致 |
| F | `operationPolicy.check()` 子 Agent 付款请求 | `throw AGENT_DENIED` | 一致 |
| G | 子 Agent 审核自己的候选 | 抛「子 Agent 不能审核」 | 一致 |
| H | 群聊候选含「白名单/密码」 | `needsOwner:true`，保持 pending | 一致 |
| I | 号主私聊普通候选 | 转 `fact` + `agent-approved` | 一致 |
| J | 白名单结构 | 仅 3 个工具；`organ_memory_v2_*` 已移除 | 一致 |

**为什么伪造 key 不成立**：`isMainSession` 只认 `Object.prototype.hasOwnProperty.call(state.chats, key)`（index.js:11075），而 `meta.chatKey` 来自服务端 `context.key`（`operationMeta`），模型参数无法改写它；结论是「只有真实登记的主控会话能过闸，子 Agent 一律按白名单拦截」。

唯一写通道：`bridge_memory_submit` → `memoryHub.submitCandidate()` → 落 `pending`，必须主控（号主私聊）审核才能转正。

---

## 5. 并发清空测试（`evidence/t3-concurrency.json`，10/10）

方法：**直接切取 index.js 里的真实函数体**（`takeHandoffMemo` / `bumpHandoffEpoch` / `clearHandoff` / `clearHandoffByKey` / `clearAllHandoff`）在沙箱执行，配合真实 `handoff-memo.js` 与真实磁盘文件；不含任何替身逻辑。

| 场景 | 断言 | 实测 |
|---|---|---|
| S1 取出即销毁 | `takeHandoffMemo` 取到内容 → 磁盘 `removeByKey` 同步清空 → 同键二次取用为空 | 通过 |
| S2 生成中触发 `/new` | 真实 `clearHandoffByKey` 使七元组 epoch 变化 → 旧生成结果回写被丢弃 | 通过 |
| S3 生成中清空记忆 | 清空后不复活（磁盘 0 条、get 为 null） | 通过 |
| S4 进程重启 | 磁盘可读（持久化设计事实）；旧代际回写被丢弃；**重启前已 /new 的会话重启后仍取不到** | 通过（3 断言） |
| S5 换人设 | `identityChanged` 短路接住块，不读 store、不写 pendingHandoff | 通过 |
| S6 TTL | 超 6 小时 `freshOnly` 返回 null | 通过 |

**局限（如实说明）**：这是模块级离线复现，不是进程内真并发；真并发（定时器与队列交织）仍需上线联调，本轮明确不启动 DSH，故未做。

---

## 6. 边界指纹与 diff

### 6.1 本轮变动文件清单（对比基线，`evidence/t4-fingerprint.json`）

| 文件 | 改前 bytes | 改后 bytes | 改前 SHA256（前 12） | 改后 SHA256 |
|---|---|---|---|---|
| `index.js` | 976526 | 978578 | `bacfe988631c` | `865b23d1dd48bf0acbcedf9decbca242607a113ec569fcd3270e4312d7ab086a` |
| `soul.js` | 9529 | 9861 | `54bfa8b5e994` | `c05cac53b277481832235367256589b3b5bec21abee0071b2901cfc2d35577e1` |
| `importance-index.js` | 7797 | 8126 | `cedd2d0ca300` | `1fb9bfcd569ea93bb2963430b182a191a53fb228c505054407c8e2a42f651dbb` |
| `agent-isolation.js` | 8094 | 8104 | `2bfc636b7994` | `fc7c483597529ab46f9122cd3618813d612579268ae9a4e457d6e8e9f802597e` |
| `expression-learning.js`（本轮无基线备份，定点 4 行） | — | 9658 | — | `32c0fe29687c18f1c0c77a5b508a0d61a1404db99be648fdda831dad5078142c` |
| `test/soul-distill.test.js`（测试夹具同步新契约） | 10776 | 11624 | `59a499cae6d3`（基线副本） | `624be16c7a94dcea06e92bfd65c5201766f45015032f121b2f6ba6059987e212` |

未变（SHA256 与基线完全相同）：`handoff-memo.js`、`memory-hub.js`、`operation-policy.js`、`learning-memory.js`、`meme-knowledge.js`、`package.json`、`life-memory.js`、`persona-growth.js`。

### 6.2 保护模块指纹（18 个，全部未进入改动窗口）

| 模块 | SHA256（前 16） | 字节 |
|---|---|---|
| `qq-reliability.js`（发送可靠性） | `668cf4cf685076d2` | 4605 |
| `sync-union.js`（跨端合并） | `0e7aea62a674c8e4` | 12027 |
| `delivery-verification.js` | `d2c377452329ad9c` | 12182 |
| `delivery-outbox.js` | `3110376c35162a47` | 2486 |
| `group-conversation.js` | `7322438e75c1ce2c` | 10098 |
| `execution-runtime.js` | `a0a59d9f68420e73` | 9971 |
| `life-permissions.js` | `b8a3755019a49e6d` | 8485 |
| `nonpayment-policy.js` | `d2f7a7feb5778afd` | 2609 |
| `memory-hub.js` | `f194c5d860870958` | 39066 |
| `learning-memory.js` | `cdd25492f2df7e44` | 29049 |
| `handoff-memo.js` | `354b95016c4fb741` | 6862 |
| `mobile-napcat.js` | `d54525ff4f2a55ab` | 3898 |
| `bridge-features.js`（TLS 相关） | `6daa820bf94513a1` | 34739 |
| `local-transport.js`（TLS 相关） | `2e7dc4c384706938` | 4566 |
| `napcat-login-client.js`（TLS 相关） | `19eb9ba9d7e654a0` | 10072 |
| `website-mcp-http.js`（TLS 相关） | `547fb9fcbe3c49f7` | 3207 |
| `workflow-inspector.js` | `d88b688cef35d075` | 16504 |
| `local-model-server.mjs` | `210e586406df9c8d` | 83837 |

### 6.3 index.js 改动区间 vs 保护区域

本轮 8 个 hunk 的行区间：

```
962-991  5717-5746  5768-5807  6171-6200  10991-11021  11239-11272  11279-11309  11517-11546
```

保护标记位置：`watchdogClearing` 行 **6699**、`mergeMs` 行 **1855**、`unhandledRejection` 区域 1365–1371。**与 8 个 hunk 的区间交集 = 0**（脚本判定 `protectedMarkerOverlaps: 0`）。

结论：Watchdog、发送合并窗口、异常兜底、TLS 相关模块、R1 聚合类模块均未被触碰。

### 6.4 diff 文件（`diff/`）

`index.diff`（8 hunk）、`soul.diff`（1 hunk）、`importance-index.diff`（1 hunk）、`agent-isolation.diff`（1 hunk）、`soul-distill-test.diff`（1 hunk）、`expression-learning-定点对照.txt`（该文件无基线备份，故给「改前/改后」定点原文）。

---

## 7. 交付物（本地）

```
D:\WorkBuddy\r\audit-close-20261202\
├─ 终审交付报告-20261202.md        ← 本文件
├─ diff\index.diff / soul.diff / importance-index.diff / agent-isolation.diff
│        soul-distill-test.diff / expression-learning-定点对照.txt
├─ t1-switches.json                ← 开关取证（含 settings SHA256、脱敏）
├─ t2-permission.json              ← 权限负向 23 断言明细
├─ t3-concurrency.json             ← 并发清空 10 断言明细
├─ t4-fingerprint.json             ← 302 文件全量 SHA256 + 变更清单 + hunk 区间
├─ t5-gates.json                   ← 闸门可达性
├─ t6-regions.json                 ← 关键区域逐字节比对
├─ t0-full-suite.log               ← 现网全量测试输出
└─ t0b-baseline-suite.log          ← 基线副本全量测试输出
```

---

## 8. 回滚方式（任一步都可独立执行）

**8.1 四个有备份文件的整体回滚**

```powershell
$d = 'D:\iT\dsh-im-bridge'
Copy-Item "$d\index.js.bak-before-final-20261202"              "$d\index.js" -Force
Copy-Item "$d\soul.js.bak-before-final-20261202"               "$d\soul.js" -Force
Copy-Item "$d\importance-index.js.bak-before-final-20261202"   "$d\importance-index.js" -Force
Copy-Item "$d\agent-isolation.js.bak-before-final-20261202"    "$d\agent-isolation.js" -Force
```

**8.2 `expression-learning.js`（无基线备份，按定点回退）**

1. 函数签名去掉 `,readOnly=false`；
2. 把 `if(!readOnly){ ... }` 这层包裹去掉，恢复为原来的连续三行（`for(...uses...)` / `if(auditId...)` / `if(local.length)save();`）。

由于 `readOnly` 默认 `false`、且开关全关时调用方传 `false`，**不回退也不改变运行行为**。

**8.3 `test/soul-distill.test.js`**

恢复基线三段即可（`reverse` 应用 `diff/soul-distill-test.diff`）：

```powershell
git apply -R diff/soul-distill-test.diff   # 或手工删除 role 字段/新旧断言
```

**8.4 配置回滚**

本轮**未改 settings.json**，无需回滚（SHA256/mtime 见 §1，可直接核验）。

---

## 9. 已知限制与建议

1. **进程内真并发未联调**：并发清空是模块级离线复现（真实函数体、真实存储），不是 DSH 运行时多线程交织。建议龙娘批准后开一次短窗口联调。
2. **`expression-learning.js` 缺基线快照**：本轮才发现上一批没给它留 `.bak`。建议今后把「所有被改文件」纳入 `backup-final.mjs` 清单（现清单 12 个，漏了它和测试文件）。
3. **12 个既有失败**：属历史遗留（outfit 本地工具、面板高度、分享队列等），本轮未修、也不在授权范围；建议单独立项。
4. **`organ_memory_v2_recall/_detail`**：本仓库只有白名单常量、无注册实现；已按「移出白名单=拦截」处理。若其在外部插件真实存在，需要在插件侧再确认其写 hits 行为。

---

## 10. 附：本轮全部测试命令

```powershell
# 1) 全量回归
cd D:\iT\dsh-im-bridge
$files = Get-ChildItem -LiteralPath test -Filter *.test.js | % { "test/" + $_.Name }
node --test @files

# 2) 基线副本对照（同一套件）
cd D:\WorkBuddy\r\baseline-check
$files = Get-ChildItem -LiteralPath test -Filter *.test.js | % { "test/" + $_.Name }
node --test @files

# 3) 群聊记忆/异常处理子集
cd D:\iT\dsh-im-bridge
node --test test/audit-regressions.test.js test/local-memory-recall.test.js `
  test/memory-sleep-observation.test.js test/local-group-quality.test.js `
  test/local-group-window.test.js test/local-background-learning.test.js `
  test/nonpayment-policy.test.js test/payment-only-policy.test.js `
  test/local-quality-regression.test.js test/context-demand.test.js `
  test/delivery-outbox.test.js test/local-repetition.test.js

# 4) 权限负向 / 并发清空 / 边界指纹 / 开关取证 / 闸门 / 区域比对
node D:\WorkBuddy\r\audit-close-20261202\t1-switches.mjs
node D:\WorkBuddy\r\audit-close-20261202\t2-permission.mjs
node D:\WorkBuddy\r\audit-close-20261202\t3-concurrency.mjs
node D:\WorkBuddy\r\audit-close-20261202\t4-fingerprint.mjs
node D:\WorkBuddy\r\audit-close-20261202\t5-gates.mjs
node D:\WorkBuddy\r\audit-close-20261202\t6-regions.mjs
```
