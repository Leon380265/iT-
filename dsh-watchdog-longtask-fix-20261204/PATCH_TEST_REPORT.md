# PATCH_TEST_REPORT — Watchdog 长任务误清理最小补丁

**结论：30/30 通过；反向对照 8/8 复现原缺陷。补丁未部署，生产文件未修改。**

- 运行时间：2026-12-04
- 环境：Windows，PowerShell 7.6.4，Node.js `v22.23.2`
- 被测文件：`D:\iT\dsh-watchdog-longtask-fix-20261204\PATCHED_INDEX.js`
- 生产对照：`D:\iT\dsh-watchdog-longtask-fix-20261204\evidence\SOURCE_INDEX_PROD.js`（生产 `index.js` 只读副本）
- 测试脚本：`D:\iT\dsh-watchdog-longtask-fix-20261204\tests\watchdog-patch.test.mjs`（本地，不随 5 份交付上传）
- 原始输出：`evidence\TEST_RUN_TAP.txt`、`evidence\CONTROL_RUN.txt`（本地）

## 1. 测试方法

不使用与生产无关的手写模拟逻辑。测试在运行时从 `PATCHED_INDEX.js` 文本中按大括号配对提取真实函数体，再放进 `new Function` / `AsyncFunction` 沙箱执行：

| 提取对象 | 来源 | 说明 |
|---|---|---|
| `hasActiveExecutionProtection` | `PATCHED_INDEX.js` 真实函数体 | 完整提取，未改写 |
| `watchdogSweep` | `PATCHED_INDEX.js` 真实函数体 | 完整提取，含内部真实 `__fpOf` |
| `__fpOf` | `PATCHED_INDEX.js` 真实函数体 | 单独提取用于指纹用例 |
| `__releaseActiveTool` + `rawHost.then(...)` | `PATCHED_INDEX.js` 真实片段 | 逐字节提取 |
| `Promise.race([...])` 等待语句 | `PATCHED_INDEX.js` 真实片段 | 逐字节提取 |
| `TOOL_TIMEOUT` 分支 | `PATCHED_INDEX.js` 真实片段 | 完整提取 |

`textHash` 直接 `import` 生产 `D:\iT\dsh-im-bridge\bridge-features.js`，不是复写实现。

被 mock 的只有外部环境：`chatByKey`、`localTurns`、`executionRuntime`、`sessionController`、`sendSegments`、`auditById`、`pendingCalls`、`turnOwner` 和时钟。断言全部落在真实函数产生的状态变化上。

`node --check PATCHED_INDEX.js` 通过（EXIT=0），候选文件语法有效。

## 2. A. 宿主工具真实生命周期（10 项）

| ID | 场景 | 预期 | 结果 |
|---|---|---|---|
| A1 | 活跃任务运行 19 分 59 秒 | 仍受保护 | PASS |
| A2 | 活跃任务运行 20 分 01 秒 | 仍受保护 | PASS |
| A3 | 活跃任务运行 80 分 01 秒 | 仍受保护，且登记不被回收 | PASS |
| A4 | `signal.aborted=true` | 不再受保护，登记保留到 rawHost 结束 | PASS |
| A5 | 其他 chat 的活跃任务 | 不保护当前 chat | PASS |
| A6 | 无效登记对象（null / startedAt=0 / NaN / key 非字符串） | 清理无效记录，返回 false | PASS |
| A7 | rawHost 仍 pending，Promise.race 超时 | 登记保留 | PASS |
| A8 | rawHost resolve | 登记释放 | PASS |
| A9 | rawHost reject | 登记释放 | PASS |
| A10 | race 超时后 rawHost 迟到 resolve | 超时当时保留，迟到结束后释放 | PASS |

A7-A10 直接执行从候选文件提取的 `__releaseActiveTool`、`rawHost.then(...)`、`Promise.race` 语句和 `TOOL_TIMEOUT` 分支；这些片段与生产源码逐字节相同（见 P0.4）。

## 3. B. 本地任务生命周期（4 项）

| ID | 场景 | 预期 | 结果 |
|---|---|---|---|
| B1 | `localTurns` 存在且未 Abort | 受保护 | PASS |
| B2 | `localTurns` 存在超过 20 分钟且未 Abort | 仍受保护 | PASS |
| B3 | `controller.signal.aborted=true` | 不再受保护 | PASS |
| B4 | `localTurns` 已被 finally 删除 | 不再受保护 | PASS |

## 4. C. 进度指纹（6 项）

| ID | 场景 | 预期 | 结果 |
|---|---|---|---|
| C1 | parts 数量不变、最后文本等长但内容不同（aaaa→bbbb） | 指纹变化 | PASS |
| C2 | 内容完全相同 | 指纹不变 | PASS |
| C3 | parts 数量变化 | 指纹变化 | PASS |
| C4 | visibleParts 数量变化 | 指纹变化 | PASS |
| C5 | 对象型最后一段内容变化 | 指纹变化 | PASS |
| C6 | 空内容（`{}`、空数组、`[null]`） | 不报错，返回稳定指纹 | PASS |

## 5. D. Watchdog 行为回归（5 项）

| ID | 场景 | 预期 | 结果 |
|---|---|---|---|
| D1 | 25 分钟宿主任务仍在执行、`chat.turns` 已 4 分钟无可见变化 | 不 force clear；不 abort；不 cancel；不清空 pendingTurns；审计不写 failed；不发重置提示 | PASS |
| D2 | rawHost 正常完成、登记释放后继续无进度 | 进入原有 stale 恢复：abort + cancel + 审计 failed + turns 清空 + 发送重置提示 | PASS |
| D3 | 队列 5 分钟 stale 路径 | 行为不变，仍清理并 cancel | PASS |
| D4 | 本地任务运行 25 分钟未 Abort | 不清理 | PASS |
| D5 | 等长内容发生变化，随后真正静默 4 分钟 | 第一次变化被识别为进度；随后真实静默仍进入恢复路径 | PASS |

D1 同时断言 `pendingCalls` 未被 reject、`chat.turns` 未被清空、`audit.status` 仍为 `running`。

## 6. 补丁来源校验（5 项）

| ID | 校验 | 结果 |
|---|---|---|
| P0.1 | 候选文件已无 `WATCHDOG_EXECUTION_PROTECTION_MS`，函数按生命周期判断 | PASS |
| P0.2 | 磁盘上的生产源码仍保留原缺陷逻辑（证明生产未被修改） | PASS |
| P0.3 | 候选使用 `textHash`，生产仍用长度 | PASS |
| P0.4 | 登记/释放/race/TOOL_TIMEOUT 片段在生产与候选之间逐字节相同 | PASS |
| P0.5 | 调用点不再传入 `now` | PASS |

## 7. 反向对照（证明测试能抓住原缺陷）

用同一套场景跑生产原逻辑 `evidence\SOURCE_INDEX_PROD.js`：

| 场景 | 原逻辑实际 | 结论 |
|---|---|---|
| 20 分 01 秒仍受保护 | false | 原逻辑已放弃保护 |
| 80 分 01 秒仍受保护 | false | 原逻辑已放弃保护 |
| 80 分 01 秒登记保留 | 0 条（被删除） | 原逻辑直接回收活跃登记 |
| 等长内容变化被识别 | false | 原指纹无法识别 |
| 25 分钟任务 + 4 分钟无可见变化 | 被 force clear | 复现误清理 |
| pendingTurns 被清空 | 0 条 | 复现 |
| turns 被清空 | 0 条 | 复现 |
| 审计状态 | `failed` | 复现 |

`CONTROL_MISMATCH=0`，8/8 与“原缺陷预期”一致。

## 8. 覆盖对应

| 任务要求 | 覆盖 |
|---|---|
| A 宿主工具 10 项 | A1-A10 |
| B 本地任务 4 项 | B1-B4 |
| C 指纹 6 项 | C1-C6 |
| D 25 分钟不清理 + 释放后恢复 + 队列不受影响 | D1-D3，D4-D5 补充 |
| 不使用与生产无关的手工模拟 | 全部函数体从候选文件真实提取；`textHash` 用生产模块 |

## 9. 限制

- 未启动 DSH，未做真实 25 分钟长跑；时间通过注入时钟推进，避免等待真实时长。
- `watchdogSweep` 的 10 秒 `setInterval` 调度、真实 session/API 行为、`lateExecWatch` 补发未在本次回归覆盖，属于集成测试范围。
- 沙箱 mock 了 `sessionController`、`sendSegments`、`auditById`，只能证明调用发生与状态变化，不能证明真实下游一定成功。
- 测试脚本与原始输出仅本地保留，未随 5 份交付上传。

## 10. 复现命令

```powershell
cd D:\iT\dsh-watchdog-longtask-fix-20261204
node --test tests/watchdog-patch.test.mjs
node evidence/control-baseline.mjs
```

## 11. 结论

- 真实活跃 Promise 未完成时，Watchdog 不再因执行超过 20 分钟清理任务。
- 真实进度内容变化（含等长替换、对象型内容）能够被指纹识别。
- 原有 stale / 队列 / 本地任务恢复路径与 180 秒工具等待未被改变。
- 30/30 通过；反向对照 8/8 复现原缺陷。
