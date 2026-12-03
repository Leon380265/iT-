# INDEPENDENT_TEST_RECHECK（独立重跑与认证包装器模拟）

## 0. 测试边界

- 测试主机：`SK-20260803JBVI`（Windows 本机）
- Node.js：`v22.23.2`
- 103 项测试环境：`D:\iT\dsh-recall-readonly-predeploy-round11-20261203\tests\env`
- 三份候选：`index.js` 981,561 B；`console.html` 630,095 B；`local-persona-state.js` 6,246 B
- 方式：只读候选、运行离线测试、生成测试结果；未启动 DSH、未向生产接口发请求、未读取真实记忆。
- 生产写入：无。103 项中的 REG-05 只读取并校验生产 `index.js` 哈希。

## 1. 103 项离线测试：3 轮

| 轮次 | exit | total | passed | failed | index SHA256 | console SHA256 |
|---|---:|---:|---:|---:|---|---|
| run1 | 0 | 103 | 103 | 0 | `AFF1C5...C862` | `251752...1B88` |
| run2 | 0 | 103 | 103 | 0 | `AFF1C5...C862` | `251752...1B88` |
| run3 | 0 | 103 | 103 | 0 | `AFF1C5...C862` | `251752...1B88` |

套件分布（run1，run2/3 相同）：

| 套件 | 总数 | 通过 | 失败 |
|---|---:|---:|---:|
| R6_frontend | 35 | 35 | 0 |
| R7_outfit | 20 | 20 | 0 |
| R7_owner_request | 14 | 14 | 0 |
| R7_schedule_provenance | 4 | 4 | 0 |
| R8_features_fail_closed | 12 | 12 | 0 |
| R9_feature_schema | 13 | 13 | 0 |
| regression | 5 | 5 | 0 |
| **合计** | **103** | **103** | **0** |

按测试类型：

| kind | 数量 |
|---|---:|
| `extracted-real-context-path` | 14 |
| `extracted-real-mock` | 82 |
| `pure-real` | 3 |
| `structural` | 4 |

测试前后候选哈希：

| 文件 | 测试前 | 测试后 | 是否变化 |
|---|---|---|---|
| `index.js` | `AFF1C5...C862` | `AFF1C5...C862` | 否 |
| `console.html` | `251752...1B88` | `251752...1B88` | 否 |
| `local-persona-state.js` | `D92A76...BCCD43` | `D92A76...BCCD43` | 否 |

证据：

- `evidence/ROUND13_OFFLINE_103_RUNS.txt`
- `evidence/ROUND13_RESULTS_run1.json` / `.csv`
- `evidence/ROUND13_RESULTS_run2.json` / `.csv`
- `evidence/ROUND13_RESULTS_run3.json` / `.csv`

## 2. R7 八条显式换装输入

测试直接 import 候选 `local-persona-state.js`，不改源码。结果：

| ID | 输入 | direct 返回 | shared source | 允许 owner-request | 结果 |
|---|---|---|---|---|---|
| EXPLICIT | 换上红色连衣裙。 | `红色连衣裙` | `owner-request` | 是 | PASS |
| QUESTION | 要不要换上红色连衣裙？ | 空 | `unknown` | 否 | PASS |
| NEGATION | 不要换上红色连衣裙。 | 空 | `unknown` | 否 | PASS |
| PREFERENCE | 我喜欢红色连衣裙。 | 空 | `unknown` | 否 | PASS |
| WATCH | 给我看看红色连衣裙。 | 空 | `unknown` | 否 | PASS |
| HYPOTHESIS | 如果换上红色连衣裙会怎样？ | 空 | `unknown` | 否 | PASS |
| STATE | 我现在穿着红色连衣裙。 | 空 | `unknown` | 否 | PASS |
| EVALUATION | 红色连衣裙很好看。 | 空 | `unknown` | 否 | PASS |

结果：**8/8 PASS，exit 0，stderr 0 字节**；候选哈希 `D92A76866DAE624AF5585A9971A18990935BF0C90F1D8B3976F0E46B35E7BCD43`。

证据：`evidence/ROUND13_R7_MATRIX.json`、`evidence/ROUND13_R7_MATRIX.csv`、`evidence/ROUND13_R7_MATRIX.err.txt`。

## 3. `rejectFeatureRequest` 包装器单元模拟

从候选 `index.js:9099` 提取 `rejectFeatureRequest()` 原文，在 Node `new Function` 中注入假 `ctx`、`jsonResponse`、`log`、`req`、`res`；不加载真实插件，不连接服务。

| 用例 | 假 `connection` 行为 | HTTP | handled | `req.resume` | 结果 |
|---|---|---:|---|---:|---|
| MISSING_CONNECTION | `undefined` | 503 | true | 1 | PASS |
| THROW | `requestRejection()` 抛异常 | 403 | true | 1 | PASS |
| RETURN_401 | 返回 `401` | 401 | true | 1 | PASS |
| RETURN_403 | 返回 `403` | 403 | true | 1 | PASS |
| RETURN_UNDEFINED | 返回 `undefined` | 0 | false | 0 | PASS |
| RETURN_PROMISE | 返回 `Promise.resolve(undefined)` | 403 | true | 1 | PASS（记录 caveat） |

结果：**6/6 PASS，exit 0，stderr 0 字节**。

边界：

- 该测试证明包装器在注入假 `ctx` 下的分支行为；
- 不证明真实 Cordis Context 的 `ctx.connection` 解析；
- 不证明真实浏览器登录 Cookie/API credential；
- 不证明真实未认证请求与真实桌面端请求；
- 不证明 `connection` 服务缺失时 features 路由的实际可用性。

证据：`evidence/ROUND13_AUTH_WRAPPER_UNIT.json`、`evidence/ROUND13_AUTH_WRAPPER_UNIT.err.txt`、`tests/auth_wrapper_unit.mjs`。

## 4. 结论

**离线回归与显式换装分类：PASS。真实宿主认证：NOT VERIFIED。**

- 103/103 × 3 轮通过；
- 8/8 R7 边界通过；
- 6/6 包装器分支通过；
- 三份候选测试前后未变；
- 上述证据不能替代真实宿主验证，也不能关闭 C/D/E 阻塞项。
