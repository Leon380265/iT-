# R2.6 隔离测试方案修订 — 交付回执

- 批次：`r2.6-real-env-sandbox-rev2`
- 日期：2026-12-02（KST/CST）
- 性质：**只修订测试方案、检查清单和静态准备材料；未执行任何测试**
- 沙箱目录：`D:\iT\r2.6-real-env-sandbox`
- 上游：`R2.6_REAL_ENV_READONLY_REPORT.md`、`R2.6_ISOLATED_TEST_PLAN.md`、龙娘审查修订任务
- 结论定位：等待龙娘终审修订后的方案；等待老大批准后才能进入第二阶段；没有批准，不得启动测试进程。

## 1. 交付文件

| 文件 | 字节 | SHA256 | 状态 |
|---|---:|---|---|
| `R2.6_ISOLATED_TEST_PLAN_REV2.md` | 14,875 | `D810CC20BE3A66F332A5E46C9F9C086F30F558E54B63E11E002FFBDD758C352C` | 完成 |
| `R2.6_TEST_CHECKLIST.json` | 20,005 | `9AE1646D4889DDA963ECEDBEDC9A3D7B70B45CB3BF5B44E3F26A790109FDE611` | 完成；JSON 解析通过 |
| `R2.6_NETWORK_ISOLATION_DESIGN.md` | 6,809 | `19CF0A65683A538B69D0B84A65A53C416922D62B5158D01AA7A0096FCD7EE772` | 完成 |
| `R2.6_T6_HARDENING_DESIGN.md` | 8,546 | `BEA5C2C7FD79305FFEA0797046B9DB0580592C8103320589EE486DDEB22790F0` | 完成 |
| `R2.6_RISKS_AND_STOP_CONDITIONS.md` | 5,552 | `8018246A8065D84AC6D7E9A8C575927B3B506AB5E6B87DD65D7C1E5AAA2AC6F9` | 完成 |
| `DELIVERY_RECEIPT_REV2.md`（本文件） | — | 见 `SHA256SUMS_REV2.txt` | 完成；自引用哈希不写入自身 |

辅助校验文件：`SHA256SUMS_REV2.txt`。为避免自引用，本回执不写入自身最终 SHA256，由该校验文件记录六份文件（含本回执）的哈希。

## 2. 静态检查

- `R2.6_TEST_CHECKLIST.json`：`ConvertFrom-Json` 解析通过。
- 结构计数：hardGates=8、installSequence=8、preflight=8、testCases=11、t6Cases=5、networkCases=6、cleanupCases=7、acceptanceCriteria=12、stopConditions=10。
- 方案检查：明确禁止通过 `agent/created` 晚装授权；明确 M3 sink 构造先于 M1、M3 监听后于 M2；包含 T6-A 至 T6-E、T1-T12、A1-A10、N1-N6、C1-C7。
- 网络设计检查：明确“仅 localhost mock 不能证明整体网络隔离”；要求 N0 独立离线环境或 N1 per-program 防火墙 + 外部 canary；N1 要求测试进程树所有可执行文件均为 sandbox runtime 副本。
- T6 设计检查：包含 `LIMITATION_PUBLIC_API_NO_ORIGIN_TAG`，明确同名同对象再注册不可由公开 API 区分，不冒充检测成功。
- 风险文档：包含硬停止条件、停止后动作、回滚和残余风险。
- 未发现 `TODO`/`TBD`/占位符。

## 3. 敏感扫描

- 扫描范围：五份修订材料 + 本回执。
- 扫描项：`sk-`、`ghp_`、`github_pat_`、`xoxb/xoxp`、`AKIA`、`AIza`、`PRIVATE KEY`、`password/apiKey/token` 赋值、`Bearer`、带标签的 QQ/群号/chat id。
- 五份修订材料：`0 hits`、`CLEAN`。
- 本回执将在写入后做同一扫描，结果记录在 `SHA256SUMS_REV2.txt` 的扫描字段/最终答复中。
- 未读取、未扫描、未上传生产 `.credentials.yaml` 或任何凭据内容。

## 4. 边界声明

1. 未启动 DSH、Node 测试进程或 mock LLM。
2. 未创建真实 Agent。
3. 未启动、停止或重启小鱼、NapCat、QQ。
4. 未修改生产源码、生产 profile、生产记忆和配置。
5. 未加载生产 `dsh-im-bridge` 或 `digital-life-core`。
6. 未调用真实记忆工具、未发送 QQ、未执行真实工具操作。
7. 未上传、部署或提交生产变更。
8. 所有新增文件仅在 `D:\iT\r2.6-real-env-sandbox` 及其子目录。
9. 原始 R2.6 候选包和此前只读取证目录保持不变。
10. 未上传 GitHub；按任务要求，上传前必须先取得老大对上传行为的批准。

## 5. 未覆盖/未证明

- 真实 DSH 是否已启动：**否**。
- 真实 Agent 是否已创建：**否**。
- R2.6 是否已在真实工具流水线上通过：**否**，尚未执行。
- 生产小鱼是否已获得 R2.6 授权保护：**否**。
- 合成工具测试通过不等于生产 `dsh-im-bridge` 或真实记忆检索已经通过。
- B2 真实 bridge 测试未实施；未来另行制定方案并取得老大批准。

## 6. 下一阶段

1. 龙娘终审修订后的方案，重点审查：M3 sink 先于 M1 的依赖顺序、空 preset 隔离、审计根修改、native executor 固定、T6-A 至 T6-E、工具表/guard 拒绝分离、网络隔离证据、cleanup 与生产哈希对比。
2. 老大额外批准：启动独立测试 DSH/Node + 本地 mock LLM、在 sandbox 写入测试副本/审计/日志、如需要真实 bridge 则单独批准网络/QQ 隔离方案、脱敏结果上传 GitHub。
3. 批准后才进入第二阶段；未批准不得启动任何测试进程。
