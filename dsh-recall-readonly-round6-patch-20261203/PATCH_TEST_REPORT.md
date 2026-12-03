# 第六轮补丁测试报告

## 1. 测试环境

- 日期：2026-12-03
- 工作目录：`D:\iT\dsh-recall-readonly-round6-patch-20261203`
- Node：`v22.23.2`
- Python：`3.13.18`
- 测试方式：纯离线，真实源码抽取 + mock API/DOM/state；不启动生产服务，不访问真实记忆。

## 2. 汇总

| 指标 | 结果 |
|---|---:|
| 总用例 | 71 |
| PASS | 71 |
| FAIL | 0 |
| exit code | 0 |
| stderr | 0 B |
| `index.js` SHA256 | `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862` |
| `console.html` SHA256 | `E33B59F2EC361D5C5798A84029E18C6E43443DD471E3F87EFE19855CCAE32F4E` |

## 3. 套件分布

| 套件 | 数量 | 说明 |
|---|---:|---|
| `R6_frontend` | 28 | 第五轮保留 16 + 第六轮新增 12 |
| `R7_outfit` | 20 | 第五轮保留 17 + 3 项纯函数基线 |
| `R7_schedule_provenance` | 4 | 第五轮保留 4 |
| `R7_owner_request` | 14 | 第六轮新增：3 正向 + 11 反向 |
| `regression` | 5 | 子 Agent、写盘、schedule 只读、语法、生产 hash |

## 4. 测试方法

### 4.1 R6

- 从真实 `console.html` 抽取 `requestHubSnapshot`、`sharedMemoryMarkup`、`load`、`act`。
- 用 mock `api`、mock `renderPane`、mock `featureData` 执行真实代码路径。
- 断言对象是最终渲染 HTML，不是仅检查 `hubSnapshotState`/`hubPreview`。
- 竞态用受控 Promise：A 请求挂起，B 先完成，再 resolve A。

覆盖：

1. `search` 不覆盖 snapshot。
2. `snapshot` 成功更新 preview。
3. `forget` / `clear` / `consolidate` 成功后刷新。
4. 刷新后不继续使用旧 facts。
5. 刷新失败：error，不显示旧 facts。
6. 最终渲染只显示最新 facts。
7. 普通加载 snapshot 失败：error。
8. error 状态下内存仍有旧 preview，也不回退 `featureData.memoryHub`。
9. error 后重试成功。
10. 切换对话不串 facts。
11. 整体加载失败且无有效 key：空状态。
12. 初始空 selection：无有效 key 空状态 / 有有效 key 显式请求。
13. 初始 snapshot 失败。
14. `featureData.memoryHub` 不再作为 facts 来源。
15. error 下 selection 失效：改选新 key、清 preview、loading。
16. `knownChats` 为空：空状态。
17. A→B：只显示 B。
18. A 慢响应晚于 B：A 被丢弃。
19. B 失败：error，不串 A。
20. B 重试成功。
21. 三种写操作刷新失败：均 fail-closed。
22. 无有效 key：空状态优先于 error。

### 4.2 R7

- 新增强制通过真实 `contextTopicsFor()` 路径：先判断是否命中 `outfit`，命中后调用抽取的真实 `localCurrentPersonaState`。
- `context-demand.js` 使用固定版本原样复制，未人工简化替代。
- 正向 3 项：明确命令写盘并落到 `owner-request`。
- 反向 11 项：疑问、评价、偏好、假设、否定、观看请求均不写盘。
- 另保留第五轮 24 项 R7 测试：schedule 只读、history 空、子 Agent/群聊/非号主只读、保存失败回滚等。

## 5. 重复运行

| 运行 | exit code |
|---|---:|
| 第 1 次（保存 stdout/stderr） | 0 |
| 第 2 次 | 0 |
| 第 3 次 | 0 |

竞态用例 `R6-24` 连续 3 次 PASS。

## 6. 产物

- `tests/run-tests.mjs`：主测试脚本。
- `tests/results.json`：机器可读结果。
- `tests/results.csv`：逐用例结果。
- `tests/stdout.txt` / `tests/stderr.txt` / `tests/exit_code.txt`：原始输出与退出码。
- `R6_FRONTEND_TEST_MATRIX.csv`、`R7_OWNER_REQUEST_TEST_MATRIX.csv`、`REGRESSION_TEST_MATRIX.csv`：测试矩阵。

## 7. 未覆盖 / 风险

- 未进行真实浏览器端到端点击；DOM 绑定层只做代码审查与最终 HTML 断言。
- 未对真实 `memory-hub` 做读写；所有 snapshot 均为 mock。
- 未部署、未启动/停止/重启生产服务。
- 若宿主浏览器缓存旧 `console.html`，仍可能运行第五轮代码；部署时需强制刷新或换版本入口。
