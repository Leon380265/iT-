# R2.6 REV2 终审材料包（龙娘专用）

- 批次：`r2.6-rev2-review-20261202`
- 日期：2026-12-02
- 性质：**只读取证 + 静态审查材料**；未启动 DSH/Agent/mock/测试进程，未修改生产，未触碰凭据。
- 上游：`D:\iT\r2.6-real-env-sandbox`
- 结论定位：REV2 可作为“待修订候选”，**不能作为“已证明无窗口、已证明全隔离”的终审签字版**。

## 先读这份

**[REVIEW_FINDINGS.md](REVIEW_FINDINGS.md)** 是本轮审查的核心文件，包含：

1. 七个审查问题的逐条回答；
2. A-H 源码证据的文件路径、函数名、行号和关键代码片段；
3. 当前沙箱的实物状态；
4. 三个阻塞项与建议。

## 六份原始正文

| 文件 | 字节 | SHA256 |
|---|---:|---|
| [R2.6_ISOLATED_TEST_PLAN_REV2.md](R2.6_ISOLATED_TEST_PLAN_REV2.md) | 14,875 | `D810CC20BE3A66F332A5E46C9F9C086F30F558E54B63E11E002FFBDD758C352C` |
| [R2.6_TEST_CHECKLIST.json](R2.6_TEST_CHECKLIST.json) | 20,005 | `9AE1646D4889DDA963ECEDBEDC9A3D7B70B45CB3BF5B44E3F26A790109FDE611` |
| [R2.6_NETWORK_ISOLATION_DESIGN.md](R2.6_NETWORK_ISOLATION_DESIGN.md) | 6,809 | `19CF0A65683A538B69D0B84A65A53C416922D62B5158D01AA7A0096FCD7EE772` |
| [R2.6_T6_HARDENING_DESIGN.md](R2.6_T6_HARDENING_DESIGN.md) | 8,546 | `BEA5C2C7FD79305FFEA0797046B9DB0580592C8103320589EE486DDEB22790F0` |
| [R2.6_RISKS_AND_STOP_CONDITIONS.md](R2.6_RISKS_AND_STOP_CONDITIONS.md) | 5,552 | `8018246A8065D84AC6D7E9A8C575927B3B506AB5E6B87DD65D7C1E5AAA2AC6F9` |
| [DELIVERY_RECEIPT_REV2.md](DELIVERY_RECEIPT_REV2.md) | 4,622 | `54A6E569820EB1A61AA89B6B6B6A0E92B9A703FE6A1DD90820CC89F53DB9535E` |

辅助校验：[SHA256SUMS_REV2.txt](SHA256SUMS_REV2.txt)，1,347 B，`EC1DB88FE34968692C528FA96E114A0411E0A964FB7B2470895EC03ECB4AC6FA`。

## 三个必须先处理的阻塞项

1. **`tools/change` 是全局广播，不是 Agent 作用域。**
   - `ToolsService` 用 `this.ctx.emit('tools/change')` 发出事件，没有传 `thisArg`。
   - Cordis `_resolve` 只有在 `thisArg` 带 `Context.filter` 时才过滤；没有 `thisArg` 就调用全部 listener。
   - 因此 T6-C 的“事件作用域为测试 Agent，不是全局误投递”与 DSH 0.2.2-rc.5 源码不符；T8 两 Agent 场景也可能被跨 Agent 的粘性 violation 污染。

2. **M3 listener 在 `session/created` 之后才启动。**
   - DSH 先 `sessions.announce(session)`，再执行 `setup`。
   - REV2 在 setup 内先构造 sink、装 M1、装 M2，最后才 `audit.start()`。
   - 所以从 `session/created` 到 `audit.start()` 之间的 session 事件，M3 看不到；M1/M2 的安装审计走直接 sink，不受影响。

3. **N1 和“测试副本”都还没有实物。**
   - `D:\iT\r2.6-real-env-sandbox\runtime`、`home`、`evidence` 均不存在。
   - 没有 runtime 副本、没有防火墙规则、没有 canary、没有子进程枚举。
   - 沙箱里只有六份方案和一份校验文件，没有候选代码测试副本。

## 边界声明

- 未启动 DSH、Agent、mock LLM、测试服务。
- 未联网读取生产、未读取 `.credentials.yaml`、未改生产配置。
- 六份原始文件保持原样，哈希与上游一致。
- 为读取 `app.asar` 使用本地只读解析脚本，仅输出 stdout，无写入、无网络。
