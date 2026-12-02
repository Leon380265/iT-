# DeepSeek 沙箱测试独立审查取证报告

审查对象：`D:\iT\dsh-test-lab`  
审查输出：`D:\iT\deepseek-sandbox-review-20261202`  
审查时间：2026-12-02 21:36–21:42（本机 UTC+8）  
审查方式：只读；未启动生产 DSH、未执行一键启动、未修改生产代码、未读写 `memory-hub` 内容、未使用真实记忆数据、未启用任何生产开关。

## 0. 结论先行

**不建议现在批准生产准入。** 不是认定被测代码存在确定性功能缺陷，而是本次材料还不足以支撑“可生产”的结论，主要卡在证据完整性：

1. 9 项核心断言全部为 `pass=true`，但机器报告实际是 **11 项**，报告正文只列了 9 项；另 2 项（子 Agent 探针、索引未降级）没有进入正文表。
2. 第 4、5 项用 `some()` 而非 `every()`：6 条废话里 1 条是 Lv3，8 条约定/保证里 1 条是 Lv3，仍判“通过”。这不是失败，但“废话全 Lv4 / 约定全 Lv1”的措辞过强。
3. 报告声称的 `data/sandbox-events.jsonl` **当前不存在**；最终极端测试的 `data/extreme-events.jsonl` 也被清理。没有原始逐行运行日志，无法独立复核 `errors=[]`、触发次数和三次修正前后的真实输出。
4. 测试时的开关配置没有不可变快照。报告 JSON 记录 5 个布尔为 true；当前 `data/settings.json` 已被 21:31:49 的重同步覆盖，`handoffMemo/soulDistill/agentIsolation` 三个顶层字段已缺失，`memory` 也没有 `importanceIndex/importanceFilter`。用当前配置重跑，开关断言不会通过。
5. 当前 `fixtures/fake-chat.jsonl` 是乱码，首行 JSON 还没有闭合引号；`sample-soul.json` 的 3 条证据在当前夹具里一条都找不到。测试时的正确夹具没有被保留。
6. `sync-manifest.txt` 只给了 16 位截断 SHA256，且是“路径重定向前的生产哈希”；重定向后的 `index.js` 最终哈希不在清单里。
7. `cordis.patch.yml` 被同步脚本改坏了：`config:` 被顶到第 0 列；`wsUrl` 仍指向生产 `3001`。模块级 runner 不读它，但这份配置不能用于完整 DSH 沙箱。
8. `currentOwnerToolDenial()` 在 `index.js:1161-1164` 永远返回 `undefined`，主控侧原生工具权限检查实际是 no-op；不能当作已硬拦截。
9. 极端测试最终 8/8 PASS，但中途出现过 4 个失败、随后 1 个失败，再修正到 8/8；中间失败报告已保留，最终日志已删除。测试过程本身是“边改边跑”，不是一次性冻结的验证。

## 1. 实际测试目录与文件

`D:\iT\dsh-test-lab` 存在。核心结构：

| 位置 | 实际情况 |
|---|---|
| `reports/` | 6 个文件：原报告、机器报告、soul/备忘录/索引样本、极端测试报告 |
| 测试脚本 | `sandbox-run.mjs`、`run-sandbox-test.mjs`、`extreme-run.mjs`、`run-extreme-tests.mjs` |
| 同步脚本 | `sync-to-sandbox.ps1`、`sync-manifest.txt`、`沙盒测试规范.md` |
| `src/` | 当前 852 个文件：182 代码 + assets 384（192 外层 + 192 重复）+ vendor 246（123+123）+ tools 36（18+18）+ locale 4（2+2） |
| `fixtures/` | 仅 `fake-chat.jsonl`，当前 400 B，内容乱码且首行 JSON 无效 |
| `data/` | `settings.json`、`messages.json`、`features.json`、`fake-seed` 等；`sandbox-events.jsonl`、`fake-messages.jsonl` **不存在** |
| `install-journal` | 与本任务无关，未创建、未读取 |

`reports/` 文件与指纹：

| 文件 | 大小 | 生成/修改（本机） | SHA256 |
|---|---:|---|---|
| `沙盒隔离测试报告-20261202.md` | 4,986 | 21:09:43 | `C34CBA3EEBFDCC6BD709435B7AF2109C2B38EC1FE3D1FC21BE112B78D655A159` |
| `sandbox-test-report.json` | 9,911 | 21:09:23 | `35C643503F3A861BA3DA381F637F4C789EB74D9CF3E049C59748C96C146BA69A` |
| `sample-soul.json` | 1,005 | 21:09:32 | `5956416A6337EF92B08E7B3CB7719CBD0287AB6A6778E0E337620166389141AC` |
| `sample-handoff-memo.json` | 426 | 21:09:32 | `3E49CFA349BFDB9E074E1AE7151A38E2236A3DE558FF82FA006AE230D93992F8` |
| `sample-importance-index.json` | 5,237 | 21:09:32 | `CFC7B5A36B4A0EB11839AB0144C470A92A19438EB6CFF9904A88189C44BB48C8` |
| `extreme-test-report.json`（最终 PASS） | 5,546 | 21:39:54 | `2F348CB782FA349C1B39F918A5C77AD1E33FD418AFD19400BFDCF680D842CC1A` |

> 另有中间失败快照 `extreme-test-report-213504-FAIL.json`（5,526 B，SHA `746DE695...`），是本审查在 21:36 抓到、随后被 21:39 重跑覆盖的版本。

**关键缺失**：

- 报告正文第 57 行明确说 `data/sandbox-events.jsonl` 是“INFO/ERROR 全记录”，但当前文件不存在。
- 报告正文第 58 行把 `sample-*` 当交付；这些样本在，但生成它们的测试时夹具/配置/原始日志不在。
- 最终极端测试的 `data/extreme-events.jsonl` 在报告生成后也被删除；只有中间版本的 1,206 B 日志副本被本审查保留。

## 2. 测试代码来源与指纹

### 2.1 生产基线

生产源码根：`D:\iT\dsh-im-bridge`。

| 文件 | 字节 | 修改时间 | SHA256 |
|---|---:|---|---|
| `index.js` | 978,578 | 2026-12-02 13:36:54 | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` |
| `agent-isolation.js` | 8,104 | 13:34:01 | `FC7C483597529AB46F9122CD3618813D612579268AE9A4E457D6E8E9F802597E` |
| `importance-index.js` | 8,126 | 13:33:53 | `1FB9BFCD569EA93BB2963430B182A191A53FB228C505054407C8E2A42F651DBB` |
| `soul.js` | 9,861 | 13:35:44 | `C05CAC53B277481832235367256589B3B5BEC21ABEE0071B2901CFC2D35577E1` |
| `expression-learning.js` | 9,658 | 13:34:20 | `32C0FE29687C18F1C0C77A5B508A0D61A1404DB99BE648FDDA831DAD5078142C` |

生产 `index.js` MD5 = `a292ffccfede38d7209570341b9797df`，与测试报告开工/收工基线一致。

### 2.2 沙箱最终代码

沙箱 `src/index.js`：

- 字节 978,576（比生产少 2 B）
- SHA256 `511A9ABF02EB9682F7DA00C7690FB93DDAAD7D2C55EA88433183516A6D53AF33`
- 与生产差异只有两处路径字符串：`WRITE_TOOL_WHITELIST` 和工具描述；行号仍为 11422 附近，代码逻辑未变。

逐文件比较 **182 个代码文件**：

- 完全相同：180 个
- 不同：2 个
  - `index.js`：路径重定向，见 `evidence/06-index-cordis-diff.txt`
  - `cordis.patch.yml`：`dataDir` 插入但 YAML 缩进被改坏，且 `wsUrl` 仍为生产 3001
- 缺失：0 个

### 2.3 清单问题

`sync-manifest.txt` 的代码行格式为：

```text
CODE  index.js  sha256:865B23D1DD48BF0A
CODE  cordis.patch.yml  sha256:56288110401B7272
```

只有 **16 位十六进制**，不是完整 SHA256；`ASSET` 行只写“copied, no chat data”，没有逐文件哈希。清单中的 `index.js` 短哈希对应 **生产重定向前** 的 `865B23...`，不是沙箱最终 `511A9A...`。因此报告里“完整 SHA256”不能被这份清单满足。

### 2.4 与 12 月 2 日第四阶段审查的对应

`D:\iT\dsh-crash-review-20261202-phase4\evidence\baseline-inventory.csv` 的 `Kind=current` 行：

| 文件 | phase4 SHA256 | 当前生产 SHA256 | 生产是否一致 | 沙箱是否一致 |
|---|---|---|---|---|
| `index.js` | `865B23D1...` | `865B23D1...` | 是 | 否（仅路径重定向） |
| `agent-isolation.js` | `FC7C4835...` | `FC7C4835...` | 是 | 是 |
| `importance-index.js` | `1FB9BFCD...` | `1FB9BFCD...` | 是 | 是 |
| `soul.js` | `C05CAC53...` | `C05CAC53...` | 是 | 是 |
| `expression-learning.js` | `32C0FE29...` | `32C0FE29...` | 是 | 是 |

**“抢修后的最新生产代码”对应版本**：2026-12-02 13:36:54 的 `index.js`，SHA `865B23D1...`；phase4 `source/bridge-current/index.js` 也是同一 SHA，可建立直接对应。

## 3. 测试结果

### 3.1 九项核心断言

完整机器可读表见 `evidence/05-test-checks.csv`；以下为摘要。

| # | 断言 | 测试代码（`run-sandbox-test.mjs`） | 实际结果 | 判定 | 备注 |
|---|---|---|---|---|---|
| 1 | 四开关全部在沙盒生效 | 第 47 行 `Object.values(status0.switches).every(Boolean)` | 5 个字段全 true | 通过 | “四开关”实际是 5 个布尔字段 |
| 2 | 控制口/模型口独立端口 | 第 48 行包含 18787/18788 且不含 3001/8787 | `[18787,18788]` | 通过 | 有效 |
| 3 | 数据目录指向沙盒 | 第 49 行 `includes('dsh-test-lab')` | `D:\iT\dsh-test-lab\data` | 通过 | 子串匹配，非精确相等 |
| 4 | 废话标 Lv4 | 第 50 行 `some(... level===4)` | `filler levels=4,4,4,4,4,3` | 通过 | 6 条中 1 条 Lv3；“some”过宽 |
| 5 | 约定标 Lv1 | 第 51 行 `some(... level===1)` | `1,1,1,1,3,1,1,1` | 通过 | 8 条中 1 条 Lv3；“some”过宽 |
| 6 | 20 轮后生成备忘录 | 第 52 行 `handoffCount>=1 && memos非空` | `handoffCount=3`，memos 对象 1 键 | 通过 | 同 key 覆盖，不能证明三次内容不同 |
| 7 | 人格提炼产出 soul | 第 53 行 `soul.some(s=>s.hasText)` | `hasText=true` | 通过 | 样本存在 |
| 8 | soul 带证据 | 第 54 行 `soul.some(s=>s.evidence>0)` | `evidence=3` | 通过 | 样本 quote 可与报告 turns 对上 |
| 9 | 后台无 ERROR | 第 56 行 `report.errors.length===0` | `[]` | 通过 | 原始 `sandbox-events.jsonl` 已缺失，无法复核 |

**附加 2 项（机器报告有，正文表没有）**：

| # | 断言 | 代码 | 实际 | 判定 | 备注 |
|---|---|---|---|---|---|
| 10 | 子 Agent 写工具被拦截 | 第 55 行 `turns.some(t=>t.agent?.denied)` | `{denied:true,submitChannelAllowed:true,isAgentKey:true}` | 通过 | 只调用纯函数 `agentWriteVerdict`，没有真正执行 `bridge_memory_review` |
| 11 | 索引未损坏降级 | 第 57 行 `degraded===false && total>=20` | `total=22, degraded=false` | 通过 | 未在本次 9 项里验证损坏场景；极端 case6 单独覆盖 |

### 3.2 三次失败/修正

**原报告叙述的三次修正**（见 `沙盒隔离测试报告-20261202.md:44-49`）：

1. 首次同步漏 `vendor/tools/locale`，启动时 `importance-index.js → memory-engine.js → vendor/minisearch.js` 缺文件；补白名单后重跑。
2. `groundedSoul` 只接受 `role==='assistant'||'owner'`，假数据没带 role 被拒；把假消息标 `role:'owner'` 后通过。
3. agent 探针选错工具（`bridge_memory_review` 是拦截对象，`bridge_memory_submit` 是允许通道），修正探针。

**可核实的证据程度**：

- 这三次只有报告文字，没有失败时的 stdout、旧版 `sync-manifest`、旧版 fixture 或旧版脚本。`sandbox-events.jsonl` 缺失，无法做到“修正前后原始输出”级复核。
- 可以确认第 2 条的安全规则真实存在（`soul.js:48-50`），但当前 fixture 没有 `role` 且坏掉，不能复现“修好后通过”。
- 可以确认第 3 条的测试代码只调纯函数（`sandbox-run.mjs:133-138`），没有实际执行工具。

### 3.3 极端测试的迭代（补充证据）

| 时间（本机） | 产物 | 结果 |
|---|---|---|
| 21:33:06 | 首版 `extreme-test-report.json` | `FAIL`；case 3/4/5/8 失败 |
| 21:35:04 | 中间 `extreme-test-report-213504-FAIL.json` | `FAIL`；仅 case 5 失败（`confirmedOnce=0`，候选未真实提交） |
| 21:39:54 | 最终 `extreme-test-report.json` | `PASS`；8/8 |

- 首版 case8 的 `bridge_context` 探针没有带 `action`，被 `agent-action-not-allowlisted` 拒绝；后续脚本补 `action:'list'` 后通过。
- case3/4 首版 `observed=false`、`pendingBefore=0`，后续夹具调整后通过。
- case5 首版/中间版失败原因是测试脚本没有先把候选 `submit` 到 hub，拿着 `makeAgentCandidate` 生成的“幽灵 ID”去审核；后续在 `extreme-run.mjs:165-169` 改为先 `hub.submitCandidate(...)` 再审核，最终 `confirmedOnce=1`、`rejectedRest=29` 通过。
- **最终版本 `extreme-run.mjs` 与中间失败版本不同**；最终报告生成后，`data/extreme-events.jsonl` 已被删除。因此“最终 8/8”只有 JSON 结果，没有逐行日志。

### 3.4 四个功能开关的实际配置

测试报告 JSON 记录：

```json
{"importanceIndex":true,"importanceFilter":true,"handoffMemo":true,"soulDistill":true,"agentIsolation":true}
```

当前 `data/settings.json`（21:31:49 重同步后）：

- `handoffMemo`：字段缺失（ABSENT）
- `soulDistill`：字段缺失（ABSENT）
- `agentIsolation`：字段缺失（ABSENT）
- `memory`：没有 `importanceIndex` / `importanceFilter`
- 结论：**当前配置不是测试时的配置**；测试时 5 个 true 只存在于报告 JSON，没有不可变快照。按当前状态重跑，开关断言会失败。

### 3.5 测试结束后的进程/端口

当前检查：

- `18787` 无监听
- `18788` 无监听
- 无 `sandbox-run` / `dsh-test-lab` 的 node 进程
- 最终极端报告的 `portsReleased=true`

结论：**当前已退出**；但测试时退出顺序没有原始日志，不能证明“每条 case 结束后都干净退出”，只能证明现在没有残留监听。

### 3.6 是否存在访问生产目录/端口/真实记忆的路径

运行期（`sandbox-run.mjs` / `run-sandbox-test.mjs` / `extreme-run.mjs`）：

- 只请求 `127.0.0.1:18787` 控制口和 `18788` mock 模型；`PROD_PORTS` 是 3001/8787 的拒绝集合。
- `ROOT='D:/iT/dsh-test-lab'`；数据只写 `data/` 下；没有 `dsh-home` / `memory-hub` 运行期读取路径。
- `DSH_HOME` 守卫只在变量存在时校验；未设置时继续，但 ROOT 仍是沙箱常量。
- `extreme-run.mjs` 也读取 `PROD_ROOT='D:/iT/dsh-im-bridge'` 只做生产哈希基线（只读），不写生产。

配置层：

- `cordis.patch.yml` 仍保留 `wsUrl: ws://127.0.0.1:3001`，且 `config:` 被改坏；完整 DSH 若用这份 patch，存在连生产 3001 的配置路径。
- `sync-to-sandbox.ps1:154` 会读生产 `D:\iT\dsh-home\im-bridge\settings.json` 做脱敏；这是同步阶段的只读访问，不是运行期。
- `src/index.js` 是生产全量副本，包含生产配置读取逻辑；本次 runner 只 import 4 个模块，没有 import `index.js`，所以模块级测试不触发。但不能外推到“完整 DSH 沙箱”。

## 4. 安全边界代码审查

完整源码片段与行号见 `SECURITY_BOUNDARY_REVIEW.md`，这里只列结论：

| 检查点 | 位置 | 结论 |
|---|---|---|
| 子 Agent 写入入口 | `index.js:11525-11536`、`memory-hub.js:277-287`、`agent-isolation.js:88-100` | 只写 pending，`confirmed:false`，agentId 来自会话 key；不能直接写已确认事实 |
| review 入口 | `index.js:11540-11554`、`memory-hub.js:291-301`、`agent-isolation.js:117-135` | 工具路径只允许号主私聊；内层拒绝 agent key。但内层把“任何非 agent 会话”当主控，outer gate 是唯一号主私聊约束，建议下沉 |
| epoch/sessionId | `index.js:1019,1035-1036`（handoff）；`soul.js:109-114`；`persona-growth.js:128,131` | handoff 含 sessionId；soul/persona-growth 按 persona/revision，不含 sessionId |
| clear 记忆 | `memory-hub.js:303,310`；`handoff-memo.js:90-97`；`soul.js:82,137`；`persona-growth.js:171` | `clear` 是逻辑 cutoff；不清 importance-index、不级联 soul/persona-growth、不清 cache/catalog；raw rows 保留 |
| role 过滤 | `soul.js:48-50` | 只允许 assistant/owner；缺失 role 丢弃。当前 fixture 无 role 且损坏，无法复现 |
| 原生工具权限 | `index.js:1161-1164`、`11141`；`execution-runtime.js:59-62`；`operation-policy.js:97-105` | `currentOwnerToolDenial` 永远 undefined；主控侧无实际拦截；子 Agent 依赖 operation-policy 白名单，`bridge_*` 绕过并各自校验 |
| pending 生命周期 | `memory-hub.js:277-301` | pending → confirmed/rejected/needsOwner；无 TTL；只有 150 条上限，超出丢最旧 |

## 5. 证据完整性与风险

### 5.1 直接影响准入判断

1. **无原始运行日志**：`sandbox-events.jsonl` 和最终 `extreme-events.jsonl` 都不在。报告 `errors=[]` 不可独立复核。
2. **无测试时配置快照**：当前 settings 被 21:31 重同步覆盖；测试时 5 个 true 只存在于 JSON。
3. **无测试时夹具**：当前 `fake-chat.jsonl` 乱码且首行 JSON 无效；`sample-soul` 的 3 条 quote 在当前夹具中 0 命中。
4. **无精确命令/stdout**：报告没有记录 `node sandbox-run.mjs` / `node run-sandbox-test.mjs` 的实际命令、环境变量、退出码和 stdout；只有最终 JSON。
5. **清单不满足要求**：16 位截断 SHA256；资产无逐文件哈希；重定向后 `index.js` 的最终哈希未入清单。
6. **配置被改坏**：`cordis.patch.yml` 缩进错误，`wsUrl` 仍 3001。
7. **同步不幂等**：`src` 资源目录出现 `assets/assets`、`vendor/vendor`、`tools/tools`、`locale/locale` 四组逐字节重复；852 个 src 文件里大量是重复副本。
8. **测试过程被并发修改**：21:31:49 重同步、21:33 首版极端报告、21:35 中间失败、21:39 最终 PASS；审查期间目录不是冻结的。

### 5.2 测试质量问题（不必然是产品缺陷）

- 第 4/5 项 `some` 断言过宽，不能支持“所有废话 Lv4 / 所有约定 Lv1”的结论。
- 第 3 项只做子串匹配，理论上 `dsh-test-lab-evil` 也能过。
- 第 1 项只查 `Object.values`，不校验 5 个键名齐全。
- 第 10 项只测纯函数，不测实际 `tools/execute` 钩子；`currentOwnerToolDenial` 的 no-op 没有被覆盖。
- 第 11 项只测正常索引，不测损坏降级；损坏场景只在极端 case6 单独测。
- `sample-handoff-memo` 的 `handoffCount=3` 与 `memos` 对象只有 1 个键并存；同 key 覆盖，不能证明三次内容不同。

### 5.3 高优先级代码/配置发现

1. `currentOwnerToolDenial()` 是 no-op（`index.js:1161-1164`）。这是代码事实，不是测试推测；主控侧原生工具权限不能靠它。
2. `cordis.patch.yml` 的 `config:` 缩进错误 + 生产 3001；完整 DSH 沙箱不可用这份配置。
3. `clear()` 不清 importance-index、不级联 soul/persona-growth；若产品定义“清空记忆”包括这些，属于缺口。
4. `reviewAgentCandidate` 内层对“非 agent 会话”过于宽松；当前工具路径有外层号主私聊门，但缺少 defense-in-depth。
5. pending 候选无 TTL，只有 150 条上限；长期运行会留下陈旧候选，直到被审核或挤出。

## 6. 建议

**生产准入：暂缓。** 建议按以下顺序补齐后再评审：

1. 把测试时 `settings.json`、`fake-chat.jsonl`、`sandbox-events.jsonl`、`fake-messages.jsonl` 原样冻结并纳入 SHA256SUMS；不要测试后重同步覆盖。
2. 修正 `sync-to-sandbox.ps1` 的 `$2` 缩进 bug；修正 `cordis.patch.yml`；把 `wsUrl` 从 3001 改为沙箱专用/空值；同步脚本改为幂等（先清空目标子目录或复制到新目录）。
3. 清单改为完整 64 位 SHA256；增加 assets/vendor/tools/locale 逐文件哈希；区分“生产原文件哈希”和“沙箱重定向后最终哈希”。
4. 修正 9 项断言：第 3 项精确路径相等；第 4/5 项改 `every` 或明确写“抽样”；第 6 项验证三次备忘录内容/ID 不同；第 10 项实际调用 `bridge_memory_review` 并验证 `tools/execute` 路径；第 11 项纳入损坏索引。
5. 修正极端测试：最终 8/8 PASS 的版本要保留 `extreme-events.jsonl` 和脚本指纹；中间失败版本也要归档，不要覆盖。
6. 对 `currentOwnerToolDenial` 作出明确设计决定：要么恢复实际检查，要么在文档/测试中明确“主控原生工具依赖 DSH workspace-write，不由本模块拦截”。
7. 对 `clear()` 的清理范围做产品定义：是否清 importance-index、soul、persona-growth、handoff；若要“全部清空”，需要统一级联并测试缓存/磁盘。

## 7. 交付物

本地审查目录：`D:\iT\deepseek-sandbox-review-20261202`

- `original/reports/`：6 份报告/样本
- `original/scripts/`：同步、模块 runner、9 项驱动、极端 runner、规范
- `original/config/`：当前 settings/messages/features/中间 extreme 日志
- `original/fixtures/`：当前假聊天与假 seed（含损坏证据）
- `source-code/src/`：182 个沙箱代码文件
- `evidence/`：目录树、报告指纹、源码指纹、phase4 对应、11 项断言表、diff、资源重复、敏感扫描、中间失败快照
- `SECURITY_BOUNDARY_REVIEW.md`：安全边界源码片段与行号
- `SHA256SUMS.txt`、`MANIFEST.csv`：本地逐文件清单
- `REMOTE_INDEX.md`：GitHub 上传后的 Raw 逐文件回读结果

GitHub 上传与 Raw 回读在本报告写完后执行；若上传失败，会保留本地目录并在最终回复中明确说明，不冒充远端已交付。

