# R2.3 审查清单

生成：2026-12-02

## A. 修正 A：安装阶段资源状态

- [x] `R1TestAuthorizationState` 注释明确资源 Active 是“可能仍活动”，不是“安装成功”。
- [x] `markResource('installing')` 将对应 Active 置 true。
- [x] `installed`、`disposing`、`dispose_failed`、`dispose_unknown` 均保持 Active=true。
- [x] 只有 `not_attempted` 与确认 `disposed` 允许 Active=false。
- [x] `state.active=false` 仅表示整体授权失败/结束，不代替资源级状态。
- [x] restrict 副作用后抛异常：restriction `dispose_unknown` + Active=true。
- [x] restrict 副作用后返回非函数：restriction `dispose_unknown` + Active=true + invalid_return。
- [x] guard 副作用后抛异常：guard `dispose_unknown` + Active=true，restriction 继续释放。
- [x] guard 副作用后返回非函数：guard `dispose_unknown` + Active=true，restriction 继续释放。
- [x] listener 已登记后抛异常：listener `dispose_unknown` + Active=true，guard/restriction 继续释放。
- [x] listener 已登记后返回非函数：listener `dispose_unknown` + Active=true。
- [x] 上述用例检查最终状态，不只检查抛异常。
- [x] `rollbackErrors`/`rollbackErrorDetails` 完整保留失败资源。

## B. 修正 B：同步/异步 disposer

- [x] 核对 `dsh-tools` 0.2.2-rc.5 公开类型：`restrict`/`guard` 声明 `() => void`。
- [x] 核对已安装源码：实现转发 Cordis effect，而非新建同步函数。
- [x] 核对 `dsh-scope`：`effect` 返回 `ctx.effect(...)`。
- [x] 核对 `cordis`：`Disposable<T> = () => T`；`effect` 可返回 `Promise<void>`。
- [x] 核对 `agentCtx.on`：公开类型 `() => boolean`；实现走 `ctx.fiber.effect`。
- [x] 文档区分“dsh-tools 声明同步”与“cordis on/effect 未被真实观测”。
- [x] 同步正常返回：确认成功，标记 disposed。
- [x] Promise resolve：await 后判断成功。
- [x] Promise reject：dispose_failed + throw 类别。
- [x] Promise resolve false/显式失败：dispose_failed + invalid_return。
- [x] disposer 缺失/非函数：dispose_unknown。
- [x] 异步未完成：保持 disposing/Active，不提前 false。
- [x] 一个 disposer 失败后继续释放其他资源。
- [x] listener→guard→restriction 顺序保留。
- [x] 正常 dispose 与安装失败 rollback 都 await。
- [x] 没有加入隐藏超时/无界等待（无 Promise.race/计时器）。
- [x] 重复/并发 dispose 不重复释放。

## C. 回归

- [x] Lifecycle owner 注册窗口关闭：未改，24/24 通过。
- [x] owner 状态隔离：未改，24/24 通过。
- [x] cleanup ID 唯一性/执行次数防护：未改，24/24 通过。
- [x] M1 isSeeded：6/6 通过。
- [x] M2 prompt hash：6/6 通过。
- [x] M3 审计与错误语义：18/18 通过。
- [x] 现有工具表限制/guard 逻辑：M1 36/36 通过。
- [x] 三套 tsc：m1m2 / m3 / tests 均 exit 0。

## D. 交付与边界

- [x] 只改独立候选包，工作文件全部位于 `D:\iT`。
- [x] 修改前 3 个文件已备份，记录路径/字节/行数/MD5/SHA256，逐字节验证 OK。
- [x] 未启动/重启 DSH/小鱼。
- [x] 未创建/启动真实测试 agent。
- [x] 未调用真实 `bridge_context`/`organ_memory_v2_*`。
- [x] 未重跑 R1、未部署、未提交生产变更。
- [x] 未运行 TLS 上传脚本或历史上传工具。
- [x] 上传前敏感信息扫描：0 hits，见 `evidence/r2.3/SECRET_SCAN.txt`。
- [x] GitHub 独立目录 `forensics/r1-m1-m2-m3-review-20261201-r2.3` 已上传；最终树无临时 workflow。
- [x] 上传后逐文件 Raw 回读 SHA256：61/61 OK，见 `REMOTE_READBACK_R2.3.csv` 与 `DELIVERY_RECEIPT_R2.3.md`。

## 明确不接受/不声称

- [ ] 不接受“真实 DSH 测试已通过”。
- [ ] 不接受“M1 已证明注册层来源/已排除所有 scoped re-register”。
- [ ] 不接受“生产未改动由本轮测试证明”。
- [ ] 不接受“真实 disposer 全部同步或全部异步”。
- [ ] 不接受“`state.active=false` 代表所有资源已释放”。
