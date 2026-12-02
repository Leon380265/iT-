# DSH recallReadOnly 第二轮残留边界 · 独立源码审查包

这是对 `D:\iT\dsh-recall-readonly-fix-20261202` 第二轮补丁的**只读**审查材料。不是补丁，不是第三轮修复；未启动任何服务，未访问真实 memory-hub 数据。

## 先看这三点

1. **“非法 Agent key + `chat.isOwner=true` → `recallReadOnly=false`”在纯表达式上成立，但不是真实函数可达状态。** `readConversationContext` 在 L11254–11255 先执行 `valid()`，其中 `!recordsAllowed(chat.key)` 会拒绝 `agent:` key，尚未到达 L11269。已有探针只复现两行公式，不是端到端。
2. **面板 `memory-hub search` 是另一个真实写入口。** 它直接 `memoryHub.recall` 且不传 `readOnly`，会写 `lastRecall`；只接受 private/group 白名单 key，不接受 agent。
3. **`outfit` 分支会在读取路径写共享服装状态。** `localCurrentPersonaState` 的 `saveFeatures()` 不受 `recallReadOnly` 门控（合法 agent + 隔离开关除外）。

## 阅读顺序

- [主报告：源码证据与可达性审查](./SOURCE_EVIDENCE_REPORT.md)
- [调用链图](./diagrams/call-chain.md)
- [残留边界补充（含旧 R2 的校正说明）](./ROUND2_RESIDUAL_RISKS_ADDENDUM.md)
- [源码摘录](./evidence/source-snippets.md)
- [isOwner 全量站点](./evidence/isOwner-sites.csv)
- [chat 构造点清单](./evidence/chat-owner-constructors.csv)
- [readConversationContext 调用点](./evidence/readConversationContext-callers.csv)
- [lifeMemory 写入点表](./evidence/lifeMemory-write-map.csv)
- [源码副本哈希比对](./evidence/source-hash-compare.csv)
- [敏感信息扫描（无命中）](./evidence/sensitive-scan.txt)
- [parseAgentKey 格式矩阵](./evidence/parse-agent-key-cases.md)
- [原第二轮报告（原样保留）](./reports/ROUND2_REPORT.md)
- [原第二轮残留边界（原样保留）](./reports/ROUND2_RESIDUAL_RISKS.md)
- [两轮 diff](./diffs/round2-two-lines.diff) / [累计 diff](./diffs/cumulative-three-lines.diff)
- [第二轮测试结果](./tests/results-round2.json) / [矩阵](./tests/results-round2-matrix.csv)
- [测试文件说明（原探针路径限制）](./tests/README.md)
- [本轮只读探针](./probes/probe-guard-order.mjs)

## 关键源码

- [index.js 关键段原文（含完整文件 SHA）](./source/index-key-sections.txt)
- [index.js 对 deepseek 基准源码的差异](./diffs/index-vs-deepseek-base.diff)
- [agent-isolation.js](./source/agent-isolation.js)
- [contact-policy.js](./source/contact-policy.js)
- [全部相关函数摘录（含 life-memory / memory-engine / memory-hub 关键实现）](./evidence/source-snippets.md)

完整 `source/index.js`（978,507 B）、`life-memory.js`、`memory-engine.js`、`memory-hub.js` 等只读副本均已逐字节上传；`MANIFEST.csv` / `SHA256SUMS.txt` 覆盖上传内容。`RAW_READBACK.csv` 是上传后的逐文件 Raw 回读记录（它自身不纳入自身回读表）。

## 文件完整性

- [MANIFEST.csv](./MANIFEST.csv)
- [SHA256SUMS.txt](./SHA256SUMS.txt)
- [RAW_READBACK.csv](./RAW_READBACK.csv)
- [原沙箱只读前哈希](./SANDBOX_BEFORE_SHA256.txt)
- [原沙箱只读后哈希](./SANDBOX_AFTER_SHA256.txt)

**固定 commit、总入口链接、逐文件 Raw 回读结果**由最终交付消息给出；`RAW_READBACK.csv` 记录上传后从固定 commit 的 Raw URL 回读得到的哈希。`RAW_READBACK.csv` 自身不把自己列为行（自哈希无法在文件内自洽），其回读哈希在最终交付消息中单列。

## 边界声明

- `D:\iT\dsh-recall-readonly-fix-20261202` 原沙箱未改动；前后 136 个文件的 SHA256 见 `SANDBOX_BEFORE_SHA256.txt` / `SANDBOX_AFTER_SHA256.txt`。
- 生产 `D:\iT\dsh-im-bridge` 未改动；`index.js` 仍为 978,578 B / `865B23...AB086A`。
- 未启动 DSH、launcher、bridge、8777；未访问真实 memory-hub 数据或记忆正文。
- 没有生成第三轮补丁；本包只到“证据 + 探针 + 报告”为止。
