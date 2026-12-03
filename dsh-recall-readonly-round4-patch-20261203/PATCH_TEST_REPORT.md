# R6 + R7 第四轮沙盒测试报告

## 1. 测试总览

| 项目 | 结果 |
|---|---:|
| 测试总数 | 32 |
| PASS | 32 |
| FAIL | 0 |
| 退出码 | 0 |
| stderr | 0 字节 |

测试命令：

```powershell
node D:\iT\dsh-recall-readonly-round4-patch-20261203\tests\run-tests.mjs
```

测试输出：

- `tests/stdout.txt`
- `tests/stderr.txt`
- `tests/exit_code.txt`

## 2. 分层数量

| 测试类型 | 数量 | 说明 |
|---|---:|---|
| R6 前端测试 | 7 | 从真实 `console.html` 抽取 `load()` 与 `act()`，API 用 stub |
| R7 服装必需测试 | 17 | 从真实 `index.js` 抽取 `localCurrentPersonaState()`，使用真实 `sharedPersonaOutfit()`，依赖用 stub |
| R7 纯函数直接测试 | 3 | 直接调用真实 `sharedPersonaOutfit()` |
| 回归测试 | 5 | 3 项真实函数抽取 + 2 项结构/生产指纹断言 |
| **合计** | **32** | **32 PASS / 0 FAIL** |

按执行方式分类：

- 真实纯函数直接测试：3
- 真实 `index.js` 函数抽取执行：17
- 真实 `console.html` 函数抽取执行：7
- 结构/生产指纹断言：2
- 真实 DSH 宿主集成：0
- 真实 HTTP/Cookie 认证：0
- 真实 memory-hub 读写：0
- 真实 `features.json` 写盘：0
- 真实前端面板回归：0

## 3. R6 覆盖

| ID | 场景 | 结果 |
|---|---|---|
| R6-01 | search 成功：更新搜索结果，不覆盖 snapshot | PASS |
| R6-02 | snapshot 成功：更新 hubPreview | PASS |
| R6-03 | forget 成功：触发 load | PASS |
| R6-04 | clear 成功：触发 load | PASS |
| R6-05 | consolidate 成功：触发 load | PASS |
| R6-06 | load 后使用最新 snapshot，不继续使用旧 facts | PASS |
| R6-07 | snapshot 刷新失败时，不得静默把旧快照当作最新结果 | PASS |

R6-07 使用真实 `load()`；snapshot stub 抛错后，`load()` 将 `hubPreview` 置空并继续渲染旧回退内容，`act()` 的 guard 随即抛错，事件处理器显示错误，不再静默接受旧快照。

## 4. R7 覆盖

| ID | 场景 | 结果 |
|---|---|---|
| R7-01 | “今天穿什么” + stored=null：不写盘 | PASS |
| R7-02 | “我今天买了红衣服” + stored=null：不写盘 | PASS |
| R7-03 | 普通聊天：不写盘 | PASS |
| R7-04 | 模型出站回复中有红色衣服：不得建立持久化状态 | PASS |
| R7-05 | 号主明确“换上红色衣服”：允许写盘 | PASS |
| R7-06 | 号主明确“换成蓝色连衣裙”：允许写盘 | PASS |
| R7-07 | 可靠 schedule 服装：允许写盘 | PASS |
| R7-08 | 不可靠 schedule：不写盘 | PASS |
| R7-09 | outfit 为空：不写盘 | PASS |
| R7-10 | 子 Agent：不写盘 | PASS |
| R7-11 | 群聊：不写盘 | PASS |
| R7-12 | 非号主私聊：不写盘 | PASS |
| R7-13 | 状态值未变化：不写盘 | PASS |
| R7-14 | 属性排列顺序不同但语义相同：不写盘 | PASS |
| R7-15 | saveFeatures 成功：保留新状态 | PASS |
| R7-16 | saveFeatures 失败：恢复原状态 | PASS |
| R7-17 | 原本无记录且保存失败：删除临时新记录 | PASS |
| PURE-01 | 纯函数：出站回复可被旧 history 读取，空 history 不读取 | PASS |
| PURE-02 | 纯函数：owner-request 与 schedule 来源仍可识别 | PASS |
| PURE-03 | 纯函数：返回状态字段 day/outfit/headwear/source/sceneKey 可序列化 | PASS |

PURE-01 是行为对照，不是修复失败：它证明真实 `sharedPersonaOutfit()` 在**调用方传入包含出站回复的 history 时**仍会产生 `recent-confirmed-reply`；第四轮 `index.js` 已固定传入 `history:[]`，因此该来源不会从本调用路径建立持久化事实。

## 5. 回归覆盖

| ID | 场景 | 结果 |
|---|---|---|
| REG-01 | 子 Agent 仍无条件只读 | PASS |
| REG-02 | 号主明确换装仍可写入 | PASS |
| REG-03 | 可靠日程服装仍可更新 | PASS |
| REG-04 | `index.js` 与纯函数 `node --check` 通过 | PASS |
| REG-05 | 生产 `index.js` 未被本轮修改 | PASS |

## 6. 限制

- 测试没有启动真实 DSH、launcher、bridge、NapCat 或 8777。
- 测试没有访问真实 memory-hub、记忆正文、记忆索引或人格数据。
- 测试没有写入生产 `features.json`；`saveFeatures()` 是 stub，只验证调用与内存回滚。
- 测试没有验证真实多进程并发写盘、磁盘满、权限异常或真实前端浏览器渲染。
- 32/32 PASS 是离线沙盒测试结果，不是真实宿主验收结论。
