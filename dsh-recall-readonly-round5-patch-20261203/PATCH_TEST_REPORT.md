# R6 + R7 第五轮沙盒测试报告

## 1. 总览

| 项目 | 结果 |
|---|---|
| 测试总数 | **45** |
| PASS | **45** |
| FAIL | **0** |
| 进程退出码 | **0** |
| stderr | **0 B** |
| 测试入口 | `tests/run-tests.mjs` |
| 结果文件 | `tests/results.json`、`tests/results.csv`、`tests/stdout.txt`、`tests/stderr.txt`、`tests/exit_code.txt` |
| 真实宿主集成 | **0**（本轮禁止启动生产/宿主） |

## 2. 套件分布

| 套件 | 数量 | 测试类型 |
|---|---:|---|
| R6 前端快照状态 | 16 | 真实 `console.html` 函数抽取 + 模拟 API，9 项检查最终渲染 |
| R7 服装持久化 | 24 | 17 项真实 `index.js` 抽取、2 项 schedule 抽取、2 项源码结构、3 项纯函数 |
| 回归 | 5 | 3 项真实 `index.js` 抽取 + 2 项语法/生产指纹 |
| **合计** | **45** | 真实宿主集成 0 |

## 3. R6 覆盖

### 3.1 第四轮保留 7 项

| ID | 检查点 | 结果 |
|---|---|---|
| R6-01 | 搜索成功不覆盖 snapshot | PASS |
| R6-02 | snapshot 成功更新 `hubPreview` | PASS |
| R6-03 | forget 成功触发 load | PASS |
| R6-04 | clear 成功触发 load | PASS |
| R6-05 | consolidate 成功触发 load | PASS |
| R6-06 | load 后使用最新 snapshot，不用旧 facts | PASS |
| R6-07 | 刷新失败不静默把旧快照当最新结果 | PASS |

### 3.2 第五轮新增 9 项（均检查最终渲染内容）

| ID | 场景 | 最终断言 | 结果 |
|---|---|---|---|
| R6-08 | snapshot 成功 | ready；新事实出现，旧事实不出现 | PASS |
| R6-09 | 普通页面加载 snapshot 失败 | error 文案出现；旧事实不出现 | PASS |
| R6-10 | error 状态内存仍有旧 preview 与旧 `featureData.memoryHub` | error 文案出现；旧事实不出现 | PASS |
| R6-11 | forget 失败 | error；旧事实不出现 | PASS |
| R6-12 | clear 失败 | error；旧事实不出现 | PASS |
| R6-13 | consolidate 失败 | error；旧事实不出现 | PASS |
| R6-14 | 失败后再次刷新成功 | error→ready；新事实出现，旧事实不出现 | PASS |
| R6-15 | 切换对话 | 新对话事实出现；旧对话事实不出现 | PASS |
| R6-16 | 普通页面整体加载失败 | error；旧事实不出现 | PASS |

关键点：新增测试不是只检查 `act()` 是否抛错，而是调用真实的 `sharedMemoryMarkup()`，检查最终 HTML 中是否出现新 facts、error 文案，以及旧 facts 是否确实不出现。

## 4. R7 覆盖

### 4.1 第四轮保留 17 项

`R7-01` 至 `R7-17` 全部保留。其中 `R7-07` 的期望按第五轮证据结论调整为：

- 原第四轮：可靠 schedule 服装允许写盘；
- 第五轮：可靠 schedule 服装只读上下文，不写盘。

这是本轮 schedule 来源核实的直接结果，不是测试回退。其余 `owner-request` 写盘、save 失败恢复、出站回复不建立持久化状态等用例保持原语义。

### 4.2 第五轮新增 4 项

| ID | 场景 | 断言 | 结果 |
|---|---|---|---|
| R7-18 | 计划场景 `actual:false` 且带 outfit | source=schedule；saveCalls=0 | PASS |
| R7-19 | `actual:true` 但只是 running 活动 | source=schedule；saveCalls=0 | PASS |
| R7-20 | 源码证据：`plannedScene` 标记 `actual:false`，`lifeScene` 可回退 planned | 结构断言通过 | PASS |
| R7-21 | 源码证据：`ensurePhotoScene` 可由模型补全 `slot.outfit` | 结构断言通过 | PASS |

### 4.3 纯函数 3 项

`PURE-01` 至 `PURE-03` 均为真实 `local-persona-state.js` 直接调用，全部 PASS。

## 5. 回归覆盖

| ID | 检查点 | 结果 |
|---|---|---|
| REG-01 | 子 Agent 无条件只读 | PASS |
| REG-02 | 号主明确换装仍可写 | PASS |
| REG-03 | schedule 只读，不再写盘 | PASS |
| REG-04 | `index.js` 与纯函数 `node --check` 通过 | PASS |
| REG-05 | 生产 `index.js` 哈希未变化 | PASS |

## 6. 关键结论

1. R6 的失败路径已经在最终渲染层 fail-closed：error 状态下不再读取 `featureData.memoryHub`，旧 facts 不出现。
2. R6 的 `loading` 状态在请求前显示，成功才 `ready`，失败进入 `error`；写操作成功后也会重新进入 `loading`。
3. R7 的证据链不能证明 `lifeScene().outfit` 只来自可靠实际场景；`actual:true` 只表示开始/运行，不是完成。
4. `schedule` 已关闭写盘，`owner-request` 保留；这符合施工单“不能证明则关闭”的边界。

## 7. 测试限制

- 本轮没有启动生产宿主，因此没有真实浏览器/真实后端集成结果；
- R6 是真实前端函数抽取 + API 模拟，验证的是最终渲染函数，不是浏览器像素级 UI；
- R7 的结构测试验证源码证据，不是运行时对真实记忆的读取。
