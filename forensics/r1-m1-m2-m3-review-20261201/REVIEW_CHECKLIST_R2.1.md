# R2.1 静态终审清单（2026-12-02）

> 给龙娘的逐项复核清单。只覆盖 R2.1 的两处修正；R2 已冻结模块不重复展开。

## A. M1 `tools/change` 监听器 fail closed

| # | 检查项 | R2.1 期望 | 结果 | 证据 |
|---|---|---|---|---|
| A1 | 安装前是否强制要求 `agentCtx.on` 可调用 | 缺失/非函数直接拒绝，不进入 restrict/guard | 已实现 | 源码检查 + T1 `r21_on_missing...` / `r21_on_non_function...` |
| A2 | 订阅是否必须成功 | `agentCtx.on` 抛异常时安装失败并回滚 | 已实现 | T1 `r21_subscribe_throws_rolls_back` |
| A3 | 订阅返回值是否必须是函数 | 非函数 disposer 拒绝并回滚 | 已实现 | T1 `r21_subscribe_invalid_disposer_rolls_back` |
| A4 | 正常订阅是否建立 listener | listener 数量 1 | 已实现 | T1 `r21_listener_subscription_and_cleanup` |
| A5 | `tools/change` 新增工具是否 fail closed | violation，guard 拒绝，body 不执行 | 已实现 | T1 `r21_new_tool_added_after_allowlist_fails_closed` |
| A6 | 替换 `bridge_context` 是否仍 fail closed | definition 对象变化拒绝 | 保留 | T1 `tools_change_fails_closed` |
| A7 | cleanup 是否释放 listener | disposer 调用 1，listener 0 | 已实现 | T1 `r21_listener_subscription_and_cleanup` |
| A8 | cleanup 解除失败是否判失败 | disposer 抛异常 → cleanup failed | 已实现 | T1 `r21_listener_dispose_failure_fails_closed` |
| A9 | 是否仍允许“没有 listener 也可授权” | 不允许 | 已移除 | 源码无 optional `if (typeof on)` 分支 |

## B. Lifecycle partial 与完整 disposer 去重

| # | 检查项 | R2.1 期望 | 结果 | 证据 |
|---|---|---|---|---|
| B1 | partial 是否有明确组件归属 | owner + `owner:partial:label` | 已实现 | 源码 `registerFor` / `RegisteredCleanup` |
| B2 | 成功组件 partial 是否转交 | 安装成功后标记 `transferred`，不再执行 | 已实现 | T5 用例 A/B；`transferredPartials` |
| B3 | 后续失败是否只执行 pending partial | 已成功组件 partial 不执行 | 已实现 | T5 A/B 顺序断言 |
| B4 | 已成功组件是否只执行完整 disposer | M1/M2 各自一次 | 已实现 | T5 A/B；`cleanupCounts` |
| B5 | 失败组件 partial 是否一次 | id 去重，计数 1 | 已实现 | T5 C/D |
| B6 | 多个 partial 是否逆序 | 注册逆序 | 已实现 | T5 D/E 顺序 |
| B7 | 单个 partial 失败是否阻断后续 | 不阻断，继续完整 disposer | 已实现 | T5 E |
| B8 | 完整 disposer 是否逆序 | setup 失败 M3→M2→M1 | 已实现 | T5 B 顺序 |
| B9 | 是否依赖 disposer 幂等掩盖重复 | 不依赖；id 去重 | 已实现 | 源码 `executedIds` / `cleanupCounts` |
| B10 | 同一 cleanup 重复注册 | 拒绝 | 已实现 | T5 F |

## C. 冻结模块回归

| # | 检查项 | 结果 | 证据 |
|---|---|---|---|
| C1 | M1 `isSeeded` 严格检查未改 | 6/6 PASS | T2 |
| C2 | M1 同对象公开 API 边界未改 | 旧测试保留 | T1 `same_definition_object_documented_limit` |
| C3 | M2 精确全文 hash 未改 | 6/6 PASS | T3 |
| C4 | M3 error OR 语义/callId/审计未改 | 18/18 PASS | T4 |
| C5 | 三套 tsc 通过 | exit 0 | C1–C3 |

## D. 不能签收的点

- [ ] 真实 DSH `on/off` 行为（未验证）；
- [ ] 真实 `restrict` 是否让新增工具在 listener 中可见（未验证）；
- [ ] 真实完整 disposer 是否覆盖所有 partial 资源（未验证）；
- [ ] 真实 agent/session/memory/bridge_context（未执行）；
- [ ] 生产部署/回滚（未执行）。

## E. 复核结论

R2.1 在离线 fake 层面满足“M1 监听器 fail closed”和“Lifecycle 每个资源最多清理一次”的两项修正；真实 runtime 语义仍需龙娘静态终审或后续真实环境验证。
