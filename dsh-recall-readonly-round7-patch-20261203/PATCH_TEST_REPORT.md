# 第七轮补丁测试报告

## 1. 环境

- 日期：2026-12-03
- 目录：`D:\iT\dsh-recall-readonly-round7-patch-20261203`
- Node：`v22.23.2`
- Python：`3.13.18`
- 方式：离线源码抽取 + mock API/DOM/state，不启动生产服务，不访问真实记忆。

## 2. 汇总

| 指标 | 结果 |
|---|---:|
| 总用例 | 78 |
| PASS | 78 |
| FAIL | 0 |
| exit code | 0 |
| stderr | 0 B |
| `console.html` SHA256 | `FCC0D98EE224EEBF3E9F477A2BC9BC8B06BB8AA020A8E1131BB851DBFD058457` |
| `index.js` SHA256 | `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862` |

## 3. 套件

| 套件 | 数量 | 说明 |
|---|---:|---|
| `R6_frontend` | 35 | 第六轮 28 + 第七轮新增 7 |
| `R7_outfit` | 20 | 第六轮保留 |
| `R7_schedule_provenance` | 4 | 第六轮保留 |
| `R7_owner_request` | 14 | 第六轮保留 |
| `regression` | 5 | 第六轮保留 |

## 4. 第七轮新增 7 项

| ID | 场景 | 断言 |
|---|---|---|
| R6-29 | forget 成功但 snapshot 失败 | 不出现“已停止召回这条记忆”；state=error；preview=null；最终 HTML 有失败文案和重试按钮 |
| R6-30 | clear 成功但 snapshot 失败 | 不出现“已停止召回本对话的已有记忆”；error + retry |
| R6-31 | consolidate 成功但 snapshot 失败 | 不出现“整理结束，可查看反思与来源”；error + retry |
| R6-32 | 三种操作刷新成功 | 三种 action 均 `ready`、`readyKey===selection`、显示新 facts，并出现对应成功 toast |
| R6-33 | 快速切换 key 后旧写操作 | A 写操作挂起，切到 B 并 ready；A 返回后 B 仍 ready，无 A 的成功提示 |
| R6-34 | knownChats 为空 | 空状态“暂无可查看的对话记忆”，无成功提示，无旧 facts |
| R6-35 | snapshot 失败后重试 | error + retry；重试成功恢复 ready，显示新 facts |

## 5. 第六轮 71 项保留说明

71 个用例位全部保留。因第七轮行为从“失败仍 resolve”改为“失败抛错”，以下 5 个既有用例的断言从直接执行改为 `assert.rejects`：

- R6-07
- R6-11
- R6-12
- R6-13
- R6-27

其余 66 项断言未改。

## 6. 提示行为验证

- 成功 toast 在 `act()` 内触发；测试直接检查 `toasts`。
- 失败时 `act()` 抛错，点击处理器 `catch` 调 `toast(e.message)`；测试 harness 使用同一 `toast` 通道模拟该路径，并断言不存在成功文案。
- 最终 HTML 用 `sharedMemoryMarkup()` 实际输出断言，包括失败文案、空状态、重试按钮、新/旧 facts。

## 7. 稳定性

| 运行 | exit |
|---|---:|
| 第 1 次（保存 stdout/stderr） | 0 |
| 第 2 次 | 0 |
| 第 3 次 | 0 |

`R6-33` 竞态用例连续 3 次 PASS。

## 8. 产物

- `tests/run-tests.mjs`
- `tests/results.json`
- `tests/results.csv`
- `tests/stdout.txt`
- `tests/stderr.txt`
- `tests/exit_code.txt`
- `R6_WRITE_REFRESH_TEST_MATRIX.csv`
- `R7_OWNER_REQUEST_TEST_MATRIX.csv`
- `REGRESSION_TEST_MATRIX.csv`

## 9. 未覆盖

- 未做真实浏览器点击；DOM 绑定只做代码审查和最终 HTML/toast 断言。
- `load()` 未做端到端真实网络请求；全部为 mock。
- 未部署、未启停生产服务、未读写真实记忆。
