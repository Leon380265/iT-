# DSH 崩溃审查 · 第四阶段完整包（2026-12-02）

这是为龙娘准备的**只读源码审查包**，不是修复包，也不是装配包。

- 崩溃：2026-12-02 15:49:17，DSH desktop host 退出 `4294930435`（`0xFFFF7003`）
- 审查目录：`D:\iT\dsh-crash-review-20261202-phase4-complete`
- 生产源：`D:\iT\dsh-im-bridge`、`D:\iT\digital-life-core`、`C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness`
- 约束：未启动/停止/重启 DSH/launcher/bridge/8777；未改生产文件；未访问 memory-hub/真实记忆；六个开关保持 false
- 复核时间：2026-12-02 22:19 +08；`agentWriteVerdict` 勘误与文件清单同步于 22:28 +08

## 先读哪几份

1. **`MASTER_REVIEW.md`**：完整结论、时间线、五文件/8777/organ/资源分析。
2. **`FACTS_INFERENCES_UNKNOWNS.md`**：事实、推测、未知的严格分层，避免把“同期变更”写成“崩溃原因”。
3. **`EVIDENCE_INDEX.md`**：每份证据“能证明/不能证明”什么。
4. **`RESOURCE_PRESSURE.md`**：资源压力历史数据与缺口。
5. **`FILES.md` / `MANIFEST.csv` / `SHA256SUMS.txt`**：文件清单与指纹。
6. **`REMOTE_INDEX.md`**：GitHub 固定 commit 与逐文件 Raw 回读结果。

## 一句话结论

`0xFFFF7003` 是 Crashpad 的“未连上 handler”次生终止码；现有日志能解释“为什么没有 dump、为什么是这个退出码”，但**不能解释原始异常**。五个 bridge 文件、8777、organ 警告都只有“同期变更/长期风险/时间相邻”，没有因果证据；资源压力现象存在，但缺少 15:47 的逐进程内存数据，不能写成 OOM。六个新功能开关在 19:34 与 22:19 两次核对均为 false，settings SHA256 未变。

## 本包包含什么

- `source/bridge-current/`：五个 bridge 生产文件全文（`index.js` 978,578 B、四个配套模块）。
- `source/bridge-backups/`：四个直接前备份；`expression-learning.js` 无直接前备份，只有 11-22 历史参照 diff。
- `source/bridge-8777/`：`local-model-server.mjs`、`local-tool-broker.js` 全文 + `index.js` 调用链行号上下文。
- `source/bridge-support/`：`operation-policy.js`、`execution-runtime.js` 全文，用于核实 `agentWriteVerdict` 的实际调用链（更正旧报告“死代码”错误）。
- `source/organs/`：`life-organ.js`、`organ-loader.js`、`organ-host.js`、`energy-stipend.ts`、`messenger.ts` 全文 + settings watcher 摘录 + 三个安装树独有器官的元数据（正文按隐私边界不复制）。
- `source/crashpad/`：`app.asar/lib/main.js` 全文、DSH host 入口/CLI 全文、`debug.log` 全文、host log 脱敏摘录、Crashpad 环境 JSON、主程序哈希/版本。
- `evidence/`：phase3/phase4/8777 既有证据、15:40–16:00 Windows 事件原始导出、开关复核、当前进程状态。
- `diffs/`：四份直接前后 diff + 一份 expression 历史参照 diff。
- `reports/`：八份分析报告（五文件、勘误、基线、Crashpad、部署漂移、organ/watcher、观测方案、8777）。
- `observation/`：11:45 观测冒烟快照（不是 15:47 现场）。

## 明确不包含

- memory-hub、真实记忆正文/索引/人格数据。
- `settings.json` 全文、`bridge.log` 全文、私人聊天正文。
- 三个安装树独有器官的 `.ts` 正文（只保留名称/大小/时间/SHA256/版本/kind/capabilities）。
- `DeepSeek Harness.exe` / `app.asar` 二进制本体（只保留哈希、大小、版本与提取出的 JS 源文件）。

## 一句话边界

**这是一套“可复核的取证材料”，不是“已定案的崩溃原因”。** 任何修复/装配/回滚都必须由龙娘另行批准；本包不授权对生产目录执行 `git apply`、覆盖、重建或重启。
