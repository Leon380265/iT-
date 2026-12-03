# 第八轮补丁测试报告

## 1. 环境

- 日期：2026-12-03
- 目录：`D:\iT\dsh-recall-readonly-round8-patch-20261203`
- Node：`v22.23.2`
- Python：`3.13.18`
- 方式：源码抽取 + mock API/DOM/state，不启动生产服务，不访问真实记忆。

## 2. 汇总

| 指标 | 结果 |
|---|---:|
| 总用例 | 90 |
| PASS | 90 |
| FAIL | 0 |
| exit code | 0 |
| stderr | 0 B |
| console 语法检查 | 3 个 script 块，480,347 字符，`ok=true` |
| console SHA256 | `0DE011A27C38242D214A05B179FB70B264F802291F507EC8B237F1C2A8140DB2` |
| index.js SHA256 | `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862` |

## 3. 套件

| 套件 | 数量 | 说明 |
|---|---:|---|
| `R6_frontend` | 35 | 78 项旧测试中的 R6 部分；R6-16 已修订 |
| `R8_features_fail_closed` | 12 | 第八轮新增 |
| `R7_outfit` | 20 | 保留 |
| `R7_schedule_provenance` | 4 | 保留 |
| `R7_owner_request` | 14 | 保留 |
| `regression` | 5 | 保留 |

78 项旧用例全部保留。R6-16 从“features 失败显示空状态”纠正为“features 失败显示 error + 重试，不显示空列表”。

## 4. R8 新增 12 项

| ID | 场景 | 断言 |
|---|---|---|
| R8-01 | features GET 失败，普通页面 | state=error；preview=null；渲染失败文案和 `hubFeaturesRetry` |
| R8-02 | features GET 失败 | 不出现“暂无可查看的对话记忆”；不出现旧 facts |
| R8-03 | forget 成功，随后 features 失败 | 不提示成功；error；失败 + 重试 |
| R8-04 | clear 成功，随后 features 失败 | 不提示成功；error；失败 + 重试 |
| R8-05 | consolidate 成功，随后 features 失败 | 不提示成功；error；失败 + 重试 |
| R8-06 | features 恢复后点重试 | 真实 retry 函数重新 `load()`；snapshot 成功；ready |
| R8-07 | features 恢复但 knownChats 为空 | idle 空状态；不显示错误；不提示成功 |
| R8-08 | 真正有效空列表 | 正常空状态；无失败文案/重试入口 |
| R8-09 | featureData=null | 旧 facts 绝不出现 |
| R8-10 | 快速切换 key 后重试 | 按新 key 恢复；不串旧 key |
| R8-11 | 快速切换 key 后旧写操作 | 新 key 保持 ready；旧操作无成功提示 |
| R8-12 | 重试时 features 仍失败 | 保持 error 和重试入口 |

## 5. 关键测试路径

- `sharedMemoryMarkup()`：使用真实抽取函数，断言最终输出 HTML。
- `act()`：真实抽取，使用 mock API；成功 toast 由真实 `act()` 发出，失败 toast 由 harness 的 `catch` 模拟实际 handler。
- `retrySharedMemory()`：真实抽取函数，`load()` 与 `requestHubSnapshot()` 走真实源码路径，API 为 mock。
- `R8-06` 断言 `loadCalls` 增加、snapshot 请求包含当前 key、最终 `ready`。
- 不通过手工改 `hubSnapshotState` 伪造；所有状态由 `load/act/retry/requestHubSnapshot` 实际设置。

## 6. 源码抽取与浏览器边界

| 边界 | 说明 |
|---|---|
| 源码抽取 | 用脚本从 `console.html` 提取 `act`、`load`、`sharedMemoryMarkup`、`requestHubSnapshot`、`retrySharedMemory` |
| mock API | `/im-bridge/features`、`memory-hub` 等返回受控数据；未访问真实后端 |
| mock DOM | `renderPane` 用真实 markup 函数收集最终 HTML；未启动浏览器点击 |
| 真实浏览器 | 未执行；点击绑定通过源码检查 + 真实 retry 函数路径覆盖 |
| 生产 | 未部署、未启停、未读写真实记忆 |

## 7. 稳定性

| 运行 | exit |
|---|---:|
| 第 1 次（保存 stdout/stderr） | 0 |
| 第 2 次 | 0 |
| 第 3 次 | 0 |

`R8-10`、`R8-11` 快速切换/竞态用例连续 PASS。

## 8. 产物

- `tests/run-tests.mjs`
- `tests/results.json`
- `tests/results.csv`
- `tests/stdout.txt`
- `tests/stderr.txt`
- `tests/exit_code.txt`
- `R8_FEATURE_FAIL_CLOSED_TEST_MATRIX.csv`
- `R6_WRITE_REFRESH_TEST_MATRIX.csv`
- `R7_OWNER_REQUEST_TEST_MATRIX.csv`
- `REGRESSION_TEST_MATRIX.csv`

## 9. 未覆盖

- 未做真实浏览器 E2E；最终 HTML、toast、重试函数路径已覆盖，但实际 DOM 事件绑定未在浏览器内触发。
- 未发真实网络请求。
- `load()` 的其他页面调用未做全页面 E2E，只验证其返回语义未改。
