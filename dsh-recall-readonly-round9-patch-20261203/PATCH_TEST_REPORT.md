# 第九轮测试报告

## 总结果

| 项目 | 结果 |
|---|---|
| 测试总数 | 103 |
| PASS | 103 |
| FAIL | 0 |
| 连续运行 | 3 次，exit code 均为 0 |
| console script 块 | 3 个 |
| script 字符数 | 481,089 |
| 语法检查 | 全部通过 |

## 套件分布

| suite | 数量 |
|---|---:|
| R6_frontend | 35 |
| R8_features_fail_closed | 12 |
| R9_feature_schema | 13 |
| R7_outfit | 20 |
| R7_schedule_provenance | 4 |
| R7_owner_request | 14 |
| regression | 5 |
| **合计** | **103** |

## 三次运行

| 运行 | 文件 | exit | total | pass | fail |
|---|---|---:|---:|---:|---:|
| 第 1 次 | `tests/run1.stdout.txt` | 0 | 103 | 103 | 0 |
| 第 2 次 | `tests/run2.stdout.txt` | 0 | 103 | 103 | 0 |
| 第 3 次 | `tests/run3.stdout.txt` | 0 | 103 | 103 | 0 |
| 汇总 | `tests/stdout.txt` | 0 | 103 | 103 | 0 |

三次 stdout 均 223 B；stderr 均 0 B。`tests/results.json` 与 `tests/results.csv` 为最后一次运行结果。

## 新增 R9 测试

| id | 场景 | 结果 |
|---|---|---|
| R9-01 | `{}`，knownChats 缺失 | PASS |
| R9-02 | `knownChats: null` | PASS |
| R9-03 | `knownChats` 为字符串 | PASS |
| R9-04 | features 顶层为数组 | PASS |
| R9-05 | knownChats 含非字符串成员 | PASS |
| R9-06 | forget 后结构异常，不提示成功 | PASS |
| R9-07 | clear 后结构异常，不提示成功 | PASS |
| R9-08 | consolidate 后结构异常，不提示成功 | PASS |
| R9-09 | consolidate 后有效空数组，idle 且不提示成功 | PASS |
| R9-10 | knownChats 有效空数组，正常空状态 | PASS |
| R9-11 | 结构异常恢复后，重试重新 load + snapshot | PASS |
| R9-12 | 重试仍异常，保持 error 和重试入口 | PASS |
| R9-13 | 旧 snapshot 晚到但 features 已无效，不进入 ready | PASS |

## 测试边界

- 所有测试是离线 DOM harness + 真实源码函数抽取 + mock API，不是真实宿主浏览器 E2E。
- `R9-13` 使用受控 Promise 模拟 snapshot 晚到，不直接修改 `hubSnapshotState`。
- 结构异常值均为合成对象，不含真实 features.json、memory-hub 或人格数据。
- 断言覆盖最终 `sharedMemoryMarkup` HTML、错误文案、空状态、旧 facts 不串、成功 toast、重试按钮 ID 和真实 `retrySharedMemory()` 返回。
