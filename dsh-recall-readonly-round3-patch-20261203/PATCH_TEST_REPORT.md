# DSH recallReadOnly 第三轮补丁：测试报告

**沙盒：** `D:\iT\dsh-recall-readonly-round3-patch-20261203`  
**测试入口：** `tests/run-tests.mjs`  
**运行环境：** Windows，Node.js v22.23.2；无网络、无真实服务、无真实记忆数据。  
**结果：** 37 / 37 通过，0 失败。退出码 0，stderr 0 字节。

## 1. 汇总

| 组 | 用例数 | 通过 | 失败 | 矩阵 |
|---|---:|---:|---:|---|
| R6 认证 | 12 | 12 | 0 | `R6_AUTH_TEST_MATRIX.csv` |
| R6 memory-hub | 6 | 6 | 0 | `R6_MEMORY_HUB_TEST_MATRIX.csv` |
| R7 服装状态 | 14 | 14 | 0 | `R7_OUTFIT_TEST_MATRIX.csv` |
| 回归 | 5 | 5 | 0 | `REGRESSION_TEST_MATRIX.csv` |
| **合计** | **37** | **37** | **0** | `tests/results.json` |

命令与证据：

- `tests/stdout.txt`：37 行 PASS + 汇总行。
- `tests/stderr.txt`：0 字节。
- `tests/exit_code.txt`：`0`。
- `tests/results.json` / `tests/results.csv`：逐项记录。

## 2. 测试方法

测试不是重新实现逻辑，而是**从修改后的真实源码抽取函数/分支**，再在隔离的 `new Function` 中运行：

| 对象 | 抽取方式 | mock/stub |
|---|---|---|
| `rejectFeatureRequest`、`registerFeatureRoutes` | 花括号配对抽取真实函数 | `ctx.connection`、`server.register`、`jsonResponse`、`featureSnapshot`、`featureAction`、`createMobileEndpoint` |
| `featureAction` 的 `memory-hub` 分支 | 抽取真实 `if(route==='memory-hub'){...}` 块，包成 async IIFE | `memoryHub`、`hubMeta`、`panelOperationKey`、`chatKeyValid`、`recordsAllowed`、`clearHandoff` |
| `localCurrentPersonaState` | 抽取真实函数 | `activePersona`、`personaStateId`、`calendarNow`、`featureState`、`parseAgentKey`、`lifeMemory`、`calendarRole`、`messages`、`sharedPersonaOutfit`、`saveFeatures`、`log` |
| `readConversationContext` outfit 分支 | 抽取真实 `if(topic==='outfit')` 块 | `options`、`privateOwner`、`chat`、`localCurrentPersonaState`、`sections` |
| `sharedPersonaOutfit` | 直接 import `source/local-persona-state.js` | 无 |

所有测试均为 mock/stub。`saveFeatures` 是计数 mock，未写任何 `features.json`；`memoryHub` 是内存 mock，未读写真实记忆目录。

## 3. R6 认证 12 项

覆盖：

1. 无 connection → 503，`featureSnapshot` 0，`req.resume` 1。
2. `requestRejection` 抛异常 → 403，日志包含 `failed closed`。
3. 返回 401 → 401。
4. 返回 403 → 403。
5. 返回 `undefined` → 放行，`featureSnapshot` 1。
6. 总入口未认证 → snapshot 0。
7. 子路由未认证 → body 监听器 0。
8. 子路由未认证 → `featureAction` 0。
9. 已认证 POST → 原有 body 流程，`featureAction` 1。
10. 已认证 GET → 405，`featureAction` 0。
11. 25 个子路由全部未认证 → `featureAction` 0（逐路由调用，不是 `some()` 抽样）。
12. 手机 Bearer endpoint → `mobileOpts.act()` 仍调用 `featureAction('phone',...)`。

## 4. R6 memory-hub 6 项

1. `search` 传入 `readOnly:true`。
2. `search` 返回值无 `memoryHub`。
3. `snapshot` 必须显式 `action:'snapshot'`。
4. `forget` / `clear` 返回 `{changed:true}`，不含 facts/diaries。
5. `search` 不改变 `lastRecall`（mock 在非只读时会改，测试证明传入只读）。
6. 已认证 snapshot 保留 facts/diaries/meta 必要字段。

## 5. R7 服装状态 14 项

1. `bridge_context` outfit 读取 `persist:false`。
2. 群聊读取不写（即使调用方误传 `persist:true`）。
3. 非号主私聊读取不写（即使调用方误传 `persist:true`）。
4. 子 Agent 读取不写（`agentIsolation` 关闭也识别）。
5. 号主真实私聊明确换装可写，`saveFeatures` 1 次。
6. 号主真实私聊可靠日程变化可写，`saveFeatures` 1 次。
7. 自拍读取返回当前 outfit/headwear，不写。
8. 图片准备路径不传 persist，读取不写。
9. 群聊 history 只含当前 group key。
10. 私聊 history 只含当前 private key。
11. 值未变化不调用 `saveFeatures`。
12. `saveFeatures` 返回 false 时日志含 `persistence failed`。
13. headwear 原有回读不回归。
14. `sharedPersonaOutfit` 的 owner-request 识别不回归（使用 `换上红色衣服` 实际命中）。

## 6. 回归 5 项

- 25 个 feature 子路由名称/数量不变。
- `inject` 桌面/手机分流不变。
- `readConversationContext` 原有 `recallReadOnly` 与 `rememberContextUsage` 门控仍在。
- `local-persona-state.js` 仍是纯函数，无 `saveFeatures` / `node:fs` / `writeFile`。
- 未新增 `verifyBrowserRequest` 或第二套认证。

## 7. 不能证明的真实宿主行为

以下结论**只到 mock/抽取层**，不能当作生产验证：

| 不能证明 | 原因 |
|---|---|
| 真实 DSH `webServer` 路由注册与请求生命周期 | 测试用同步 `ctx.effect` 和内存 `server.register`，未启动真实 host |
| 真实 `connection.requestRejection` 的 cookie/token/launch token 语义 | 只 mock 返回值；未接入真实 `HostConnectionService` / `BrowserAuth` |
| 真实 401/403 响应头、body 消费和 keep-alive 行为 | `jsonResponse` 与 `req` 均为 mock |
| 真实 `memoryHub.recall` 的 `lastRecall` 写入/不写入 | 只 assert 传参；未调用真实 `memory-hub.js` |
| 真实 `saveFeatures` 的 `features.json` 写入、失败返回、原子 rename | `saveFeatures` 是计数 mock；未写盘 |
| 真实 `readConversationContext` 全函数与调用链 | 只抽取 outfit 分支；未跑完整函数 |
| 真实面板 `forget`/`clear` 后刷新 | 未开浏览器、未调真实 HTTP；仅静态检查 `console.html` |
| 真实 QQ/模型/网络 | 全程无网络请求、无 QQ 发送、无模型调用 |

## 8. 前端兼容性

静态检查发现控制台 `console.html` 的 `act()` 在 `forget`/`clear`/`consolidate` 后依赖 `r.memoryHub`；新响应没有该字段，`hubPreview` 变为 `undefined`，随后 `renderPane()` 使用旧 `featureData.memoryHub`，且未调用 `load()`。因此面板不会主动刷新，可能短暂显示已 forget 的旧事实。`search` 按设计只返回检索结果，不需要 snapshot。

本轮未修改 UI，建议见 `FRONTEND_COMPATIBILITY.md`。这是**真实兼容性缺口**，不是测试失败项。

## 9. 六个生产开关与生产写入

- 六开关：`agentIsolation` / `handoffMemo` / `soulDistill` / `importanceIndex` / `importanceFilter` / `unhandledGuard`，快照与当前 settings 均有效 false。
- 生产 `index.js`、`settings.json`、`app.asar` 未写入；生产目录自 10:30 起修改文件数 0。
- 未启动/重启 DSH、launcher、bridge、NapCat、8777。
