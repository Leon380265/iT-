# TEST_SCOPE_AND_LIMITATIONS

**测试总数：** 37
**结果：** 37 PASS / 0 FAIL；exit 0；stderr 0 字节
**证据：** `tests/results.json`、`tests/results.csv`、`tests/stdout.txt`、`tests/stderr.txt`、`tests/exit_code.txt`
**性质：** 离线测试；不是真实宿主集成测试。

## 1. 37 项到底是什么

| 类别 | 数量 | 说明 |
|---|---:|---|
| 真实 `index.js` 函数/分支抽取执行，依赖 mock/stub | 31 | AUTH 12 + MEM 6 + R7-01..13；`ctx`、`server`、`req/res`、`memoryHub`、`saveFeatures`、`sharedPersonaOutfit` 等为测试桩 |
| 真实纯函数直接调用 | 1 | R7-14 直接 import `sharedPersonaOutfit`；无宿主、无文件、无真实消息库 |
| 结构/源码/文件断言 | 5 | REG-01..05；其中 REG-01 用 route harness 检查 25 个路由名，但仍不是真实 HTTP |
| **合计** | **37** | 全部离线 |

对照：

- 真实源码函数参与（含抽取执行和纯函数）：32 项。
- 真实宿主/Cordis 集成测试：**0**。
- 真实 HTTP 请求/响应测试：**0**。
- 真实 Cookie/token 认证测试：**0**。
- 真实 memory-hub 读取/写入测试：**0**。
- 真实 `features.json` 写盘测试：**0**。
- 真实前端面板回归：**0**。
- 真实并发/多进程写盘测试：**0**。

## 2. 分组结果

| 组 | 数量 | 通过 | 失败 | 主要断言 |
|---|---:|---:|---:|---|
| R6 认证 | 12 | 12 | 0 | 503/403/401/放行、25 路由、body 不监听、手机通道 |
| R6 memory-hub | 6 | 6 | 0 | search 只读、snapshot 显式、forget/clear 不返回 facts |
| R7 服装状态 | 14 | 14 | 0 | 群聊/非号主/子 Agent 不写、号主可写、历史隔离、失败日志 |
| 回归 | 5 | 5 | 0 | 25 路由名、inject、原有门控、纯函数文件、无第二套认证 |
| **合计** | **37** | **37** | **0** | |

`tests/exit_code.txt` = `0`；`tests/stderr.txt` = 0 B；`tests/stdout.txt` 记录 37/37。

## 3. mock/stub 边界

| 依赖 | 测试替身 | 不能证明什么 |
|---|---|---|
| `ctx.connection` | 对象，`requestRejection` 可抛/返回 401/403/undefined | 真实 HostConnectionService 的 Cookie、Origin、Peer 状态 |
| `server` / `req` / `res` | 假对象，记录 status/body/listener | 真实 socket、keep-alive、chunked body、客户端断开 |
| `memoryHub` | 纯内存 stub，记录参数/返回 | 真实 memory-hub 的索引、只读语义、数据字段、持久化 |
| `saveFeatures()` | 返回 true/false 的桩 | 真实原子写、磁盘满、权限、并发、进程重启 |
| `sharedPersonaOutfit` | 多数 R7 用 `sharedImpl` 桩返回固定值 | 真实函数内部对普通提问/模型回复/基线的判定；仅 R7-14 直接调用了一次真实纯函数 |
| `localCurrentPersonaState` | R7-01 用桩；R7-02..13 抽取真实函数但依赖上述桩 | 真实消息库、真实 `featureState`、真实宿主生命周期 |
| `activePersona` / `parseAgentKey` | 桩 | 真实账号/人设/子 Agent 键解析全链路 |

**特别说明：**

- R7-05 的“号主明确换装可写”使用 `sharedImpl` 直接返回 `source:'owner-request'`，因此它证明的是**调用方写盘门控**，不是真实 `sharedPersonaOutfit` 对“换上红色衣服”的解析。
- R7-06 的“日程变化可写”同样使用 `sharedImpl`，证明的是写盘条件，不是真实场景优先级。
- R7-14 直接调用真实纯函数，但只覆盖“换上红色衣服”等少数输入；没有覆盖“今天穿什么”的空状态写盘问题。
- R7-08 是静态源码检查 + 函数调用，证明“图片准备路径未传 persist”，不是真实图片管线。
- REG-01/02/03/05 以源码字符串/路由表为主，不能代替真实 Cordis 装配。
- REG-04 只检查 `local-persona-state.js` 文本中没有 `writeFile` 等，不是运行时沙箱。

## 4. 已由测试证明的行为（离线层面）

- 缺少 `ctx.connection`、缺少 `requestRejection` 函数、认证抛异常时，桥接层拒绝请求，不进入 snapshot/action。
- 401/403 原样返回；只有 `undefined` 放行。
- 25 个 `/im-bridge/features/*` 子路由在未认证时不会读取 body、不会调用 `featureAction`。
- 已认证 POST 正常、GET 405；手机 Bearer 通道不受影响。
- `search` 只传 `{maxChars:4500, readOnly:true}`，不触发 snapshot；`snapshot` 必须显式 `action:'snapshot'`；`forget`/`clear` 不返回 facts/diaries。
- R7 的函数层门控：群聊、非号主私聊、子 Agent 不写；号主私聊在测试桩下可写；值不变不写；写失败留日志。
- 历史过滤只保留当前 `chat.key`、当前账号、当前人设、当天。
- `inject` 桌面/手机分流存在；没有新增第二套 Cookie/token。

## 5. 未被测试证明的真实行为

以下项目**不能**由 37 项测试推出：

1. 真实 Cordis 启动时 `connection` 服务确实先于 bridge 激活；测试没有启动真实 Host。
2. 真实 `HostConnectionService.requestRejection` 对真实浏览器 Cookie、API Cookie、Origin、Host、Peer 的判定；测试只注入返回值。
3. 真实 Node HTTP 下 503/401/403 的响应是否立即结束、body 是否完全 drain、keep-alive 是否复用、恶意慢 body 是否长期占用 socket。
4. 真实 memory-hub 的只读语义、字段裁剪、索引/摘要副作用；测试用内存 stub。
5. 真实 `saveFeatures()` 的原子写、失败回滚、权限/磁盘满、重启后一致性、并发写。
6. 真实 `sharedPersonaOutfit` 对普通提问、模型出站回复、场景、基线的完整优先级；R7-14 只做了一个小样本。
7. 真实前端 `console.html` 的 `forget`/`clear`/`consolidate` 后面板是否仍显示旧 facts；这是源码推导，未启动面板实测。
8. 真实 QQ/NapCat、真实模型、真实图片管线、真实自拍链路。
9. 生产部署、启动/重启、六开关启用后的行为。
10. 性能、内存、长连接、并发、异常恢复。

## 6. 对“37 项全过”的正确表述

可以说：

> 37 项离线测试全部通过，覆盖了 R6 认证/记忆分支和 R7 写盘门控的主要代码路径；测试使用 mock/stub，不等同于真实宿主验收。

不能说：

> 37 项全过就证明补丁在真实 DSH 中安全、可用、不会写错状态。

也不能说：

> 37 项全过就证明 `requestRejection` 的真实 HTTP 行为、真实前端刷新、真实 `saveFeatures` 并发都正确。

## 7. 逐项清单

逐项编号、目标函数、输入、桩、断言、结果和未覆盖项见 `TEST_CASE_MATRIX.csv`。该表与 `tests/results.json` 的 37 个 id 一一对应。
