# Watchdog 离线集成测试报告

- 测试对象：`D:\iT\dsh-watchdog-longtask-fix-20261204\PATCHED_INDEX.js`（候选文件，未改动）
- 候选 SHA256：`35B7B2E553F2B6801B1D99AC819B56DD02BD213B924CF811F5B014F703D07174`（978,264 B）
- 对应补丁 commit：`fc7d74e13ecfe34b379592a506d177dc5aee92ff`
- 测试脚本：`WATCHDOG_OFFLINE_INTEGRATION.test.mjs`
- 执行环境：Windows / PowerShell 7.6.4 / Node.js v22.23.2
- 结论：**19 个 test case 全部通过，产出 30 条场景记录，30/30 PASS，failed=0**；候选文件与生产文件哈希在测试前后均未变化。

> 重要限定：本测试使用**虚拟时钟 + 虚拟定时器**做离线调度模拟，"5 小时""80 分钟"均为模拟时间跳跃，不是真实持续运行 5 小时，也不代表生产已修复。

## 一、任务与边界

本次只回答一个问题：候选补丁在"真实源码组合路径"上，能否让超过 4 分钟无进度的长任务不被 Watchdog 误清理，并在任务真正完成后恢复原有清理逻辑。

边界（全部遵守）：

- 只读取候选 `PATCHED_INDEX.js`，不替换、不重新生成候选；
- 不修改生产 `D:\iT\dsh-im-bridge\index.js`，不部署、不启停 DSH；
- 不启 8777/8787 端口，不外发 QQ，不调用真实模型，不连接真实 sessionController；
- 不安装依赖，不覆盖原有 30 项单元测试，只新增独立目录 `offline-integration`。

## 二、被测输入与源码提取

不 `import` 整个候选文件，因为那会初始化完整 bridge 并产生真实副作用。做法是从候选文本中按锚点行切片，把**真实源码原文**放入 `node:vm` 沙箱执行，依赖全部用桩注入。

| 片段 | 行范围 | 字节 | 用途 |
|---|---|---|---|
| `hasActiveExecutionProtection` | 6705–6738 | 1,153 | 保护判定 |
| `watchdogSweep`（完整函数） | 6739–6859 | 8,109 | 每 10s 巡检主逻辑 |
| 宿主工具执行块 | 11134–11188 | 8,273 | 登记、`rawHost.then` 释放、`Promise.race`、180s 超时保留登记 |
| 定时器注册 | 11765–11767 | 149 | `setInterval(watchdogSweep, 10000)` + `unref` + `ctx.effect` 清理 |

脚本启动时先校验候选 SHA256，再校验每个片段的首尾锚点文本，锚点不匹配即失败，避免"切错行还继续跑"。

沙箱桩包括：虚拟时钟 `FakeDate.now`、可控 `setTimeout/clearTimeout/setInterval/clearInterval`（可 `advanceTo` 跳跃并记录触发次数）、`chats/activeToolExecutions/pendingCalls/justRotatedAt/__progWatch/__turnAborts/lateExecWatch/turnOwner/__toolFailGuard`、`textHash`（直接引用生产 `bridge-features.js` 第 10 行实现）、`sendSegments`、`ctx.sessionController.cancel/prompt`、`executionRuntime`、`apiModelScope`、`HOST_TOOL_TIMEOUT_MS=180000`、`NO_PROGRESS_MS=240000`、`STALE_MS=300000`、`EXEC_STALE_MS=900000`。

## 三、结果总览

| 项目 | 结果 |
|---|---|
| test case | 19 |
| 通过 | 19 |
| 失败 | 0 |
| 场景记录 | 30 |
| 记录通过 | 30 |
| 失败 | 0 |
| 测试耗时 | 约 0.36–0.41 s（虚拟时间，不代表真实运行时长） |
| 候选文件哈希（前后） | 未变，`35B7B2E5…D07174` |
| 生产文件哈希（前后） | 未变，`865B23D1…7AB086A` |

## 四、逐项结果

### A 组：源码与定时器事实

| ID | 场景 | 模拟时间 | 登记 | Watchdog | 结果 |
|---|---|---|---|---|---|
| A1 | 候选哈希 + 四段切片锚点校验 | 0s | 0 | n/a | PASS |
| A2 | 定时器唯一、周期 10000ms、回调恒等、effect 可清除 | 0s | 0 | 已注册 | PASS |
| A3 | `stopped=true` 短路不清理 | 20s | 0 | 执行但空转 | PASS |

A2 验证的是"只有一个 10s 定时器、回调就是提取出的 `watchdogSweep` 本体、清理函数能真正 `clearInterval`"，排除"测试自己另起定时器"的假通过。

### B 组：长任务跨 20/80 分钟（核心）

| ID | 检查点 | 登记数 | cancel | pendingCalls | turns/pendingTurns | 审计 | 定时器触发 | 结果 |
|---|---|---|---|---|---|---|---|---|
| B1 | 0m | 1 | 0 | 1 | 1 / 1 | running | 0 | PASS |
| B2 | 3m | 1 | 0 | 1 | 1 / 1 | running | 18 | PASS |
| B3 | 20m01s | 1 | 0 | 1 | 1 / 1 | running | 120 | PASS |
| B4 | 25m | 1 | 0 | 1 | 1 / 1 | running | 150 | PASS |
| B5 | 80m01s | 1 | 0 | 1 | 1 / 1 | running | 480 | PASS |
| B6 | 5h | 1 | 0 | 1 | 1 / 1 | running | 1800 | PASS |
| B7 | 5h 后 rawHost resolve | 0 | 0 | 1 | 1 / 1 | running | 1800 | PASS |
| B8 | 释放后 4m10s 走原恢复路径 | 0 | 1 | 0 | 0 / 0 | failed | — | PASS |
| B9 | 单独跑到 80m01s | 1 | 0 | — | 1 / 1 | running | 480 | PASS |

要点：

- turn 从 0 分钟起就一直 idle，20 分钟、80 分钟、5 小时都远超 4 分钟门槛，但 `cancel=0`、`turns` 未清、`pendingCalls` 未 reject，说明保护确实生效，不是"还没到时间"。
- 定时器触发次数与模拟时长严格对齐（18/120/150/480/1800），说明巡检是由真实 10s 回调驱动的，不是一次性判断。
- B7 在 `rawHost.resolve` 后登记立即归零；B8 再推进 4m10s 才触发原恢复路径（`cancel=1`、`turns=0`、`pendingCalls` reject、审计 failed、发送 1 条重置提示），继续推进不重复清理。这证明保护只覆盖"工具仍在执行"期间，任务结束后清理能力完整回归。

### C 组：短任务不产生保护残留

| ID | 场景 | 模拟时间 | 登记 | cancel | 审计 | 结果 |
|---|---|---|---|---|---|---|
| C1 | rawHost 0s resolve，4m10s 后 | 250s | 0 | 1 | failed | PASS |
| C2 | rawHost 0s reject，4m10s 后 | 250s | 0 | 1 | failed | PASS |

短任务完成后登记释放，4 分钟内无进度照常清理，说明补丁没有把"短任务"也长期保护起来。

### D 组：保护范围边界

| ID | 场景 | 登记 | Abort | cancel | 结论 | 结果 |
|---|---|---|---|---|---|---|
| D1 | 当前 chat 有未 abort 登记 | 1 | false | 0 | 受保护 | PASS |
| D2 | 登记已 abort | 1 | true | 0 | 不保护 | PASS |
| D3 | 登记属于其他 chat | 2 | false | 0 | 不保护当前 chat | PASS |
| D4 | 两工具并发，一个已完成 | 1 | false | 0 | 仍保护 | PASS |
| D5 | 最后一个工具完成 | 0 | false | 0 | 保护解除 | PASS |
| D6 | abort 后跑满 4m10s | 1 | true | 1 | 允许清理 | PASS |

D6 中登记数仍为 1，是因为 `rawHost` 尚未 settle，登记只能由 `rawHost.then` 删除；但保护已失效，Watchdog 正常清理。这一点在报告中单独说明，避免把"登记未删"误读为"仍在保护"。

### E 组：本地长任务与 900s 超时互不干扰

| ID | 场景 | 模拟时间 | 保护 | cancel | 结果 |
|---|---|---|---|---|---|
| E1 | 本地任务 20 分钟 | 20m | 有效 | 0 | PASS |
| E2 | 本地任务 80 分钟 | 80m | 有效 | 0 | PASS |
| E3 | 本地 AbortSignal 触发 | 0s | 解除 | 0 | PASS |
| E4 | finally 删除登记 | 0s | 解除 | 0 | PASS |
| E5 | `AbortSignal.timeout(900000)` 源码事实 | n/a | 独立 | 0 | PASS |

E5 校验候选里仍有 3 处 `AbortSignal.timeout(900000)`，且保护函数内不含 900000。结论：900s 是本地任务自身超时，与 Watchdog 的"4 分钟无进度"判定是两套独立机制，补丁没有把两者混在一起。

### F 组：原清理能力未被破坏

| ID | 场景 | 模拟时间 | force clear | cancel | 结果 |
|---|---|---|---|---|---|
| F1 | 队列 stale 清理 | 5m01s→+10s | 1 | 1 | PASS |
| F2 | 无活跃工具 4 分钟无进度 | 4m10s | 1 | 1 | PASS |
| F3 | 等长内容变化（AAAA→BBBB） | 10s→4m10s→8m20s | 1 | 1 | PASS |
| F4 | 内容未变 | 4m10s | 1 | 1 | PASS |
| F5 | 保护期 → 释放后清理 | 4m10s→8m20s | 1 | 1 | PASS |

F3 是这次补丁的关键回归点：内容长度相同但文本变化时，`textHash` 能识别为"有进度"，4 分钟内不清理；内容稳定 8m20s 后才清理。说明重写后的 `__fpOf` 不是靠长度或时间戳伪造进度，也不会把真实变化误判为无进度。

## 五、与之前 30 项单元测试的关系

| 项目 | 之前单元测试 | 本次集成测试 |
|---|---|---|
| 文件 | `tests\watchdog-patch.test.mjs` | `offline-integration\WATCHDOG_OFFLINE_INTEGRATION.test.mjs` |
| 数量 | 30 项 | 19 case / 30 记录 |
| 结果 | 30/30 PASS（本次复跑仍 30/30） | 30/30 PASS |
| 覆盖 | 函数级行为、反向对照 | 真实源码切片 + 定时器 + 登记/释放/恢复全链路 |
| 关系 | 未修改、未覆盖 | 新增独立目录，补充组合路径 |

本次复跑原 30 项仍为 `# tests 30 / # pass 30 / # fail 0`，未出现回归。

## 六、本次测试未覆盖的事项

1. 未在真实 DSH 进程中运行，未验证真实事件循环、真实 GC、真实网络延迟对定时器的影响。
2. 未连接真实 `sessionController`、真实模型、真实 QQ/IM 通道，恢复路径中的提示只验证了 `sendSegments` 被调用 1 次，未验证实际送达。
3. 未验证多进程/多实例并发下的 Watchdog 行为。
4. 未验证进程挂起、系统休眠、时钟回拨等极端场景。
5. 未做真实 5 小时挂机，所有长时段均为虚拟时钟跳跃。
6. 未验证 Windows 计划任务/服务包装层的重启与信号处理。

## 七、真实生产验证仍未完成的事项

1. 补丁**未部署**，生产 `D:\iT\dsh-im-bridge\index.js` 仍是旧哈希 `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A`（978,578 B）。
2. 生产 DSH 当前通过 `node_modules\dsh-im-bridge` 符号链接加载的仍是旧 `index.js`，新 Watchdog 逻辑未生效。
3. 因此"生产环境长任务不再被误杀"**尚未被证明**，只能证明候选补丁在离线真实源码切片上行为正确。
4. 部署、启停 DSH、真实长任务观察均需另行授权，不在本次范围。

## 八、复现方式

```powershell
cd D:\iT\dsh-watchdog-longtask-fix-20261204
node --test .\offline-integration\WATCHDOG_OFFLINE_INTEGRATION.test.mjs
```

预期输出：`# tests 19`、`# pass 19`、`# fail 0`，并在 `offline-integration\evidence\results.json` 生成 30 条记录。

对照原单元测试：

```powershell
node --test .\tests\watchdog-patch.test.mjs
```

预期：`# tests 30`、`# pass 30`、`# fail 0`。

## 九、结论

在"真实源码切片 + 虚拟时钟 + 虚拟定时器"的离线集成层面，候选补丁满足预期：

- 工具执行超过 180s 后登记保留，turn 连续 20 分钟、80 分钟、5 小时无进度均不被 Watchdog 误清理；
- 工具真正 resolve/reject 后登记释放，4 分钟内无进度即恢复原有清理，且不重复清理；
- abort、他 chat、多工具并发等边界行为符合设计；
- 本地任务 900s 超时与 Watchdog 保护相互独立；
- 原有 stale/无进度清理与等长内容变化识别均正常。

该结论仅覆盖离线模拟，不构成生产已验证。生产部署与真实长任务观察仍待授权后执行。
