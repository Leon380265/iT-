# 完整文件清单 / Files

- 包根：`D:\iT\dsh-crash-review-20261202-phase4-complete`
- 内容文件：91 个（不含本文件、`MANIFEST.csv`、`SHA256SUMS.txt`、`REMOTE_INDEX.md`）
- 交付后：95 个（加 `FILES.md`、`MANIFEST.csv`、`SHA256SUMS.txt`、`REMOTE_INDEX.md`）
- 逐文件字节数 + SHA256 见 `MANIFEST.csv`；校验清单见 `SHA256SUMS.txt`

## 根目录（9 个内容文件）

| 文件 | 用途 |
|---|---|
| `README.md` | 包说明、先读哪几份、边界 |
| `MASTER_REVIEW.md` | 主审查报告（完整结论/时间线/五文件/8777/organ/资源） |
| `FACTS_INFERENCES_UNKNOWNS.md` | 事实/推测/未知严格分层 |
| `EVIDENCE_INDEX.md` | 每份证据能证明/不能证明什么 |
| `RESOURCE_PRESSURE.md` | 资源压力历史数据与缺口 |
| `SECURITY_SCAN.txt` | 上传前敏感扫描记录（PASS） |
| `security-scan-hits.csv` | 扫描命中明细（掩码，供审计） |
| `source-verification.csv` | 23 个源码副本与生产源/既有源的一致性核验 |
| `.gitattributes` | 避免 Git 自动换行改写；不启用 LFS |

## `source/`（30 个内容文件）

### `source/bridge-current/`（5）

- `index.js`（978,578 B）
- `agent-isolation.js`（8,104 B）
- `expression-learning.js`（9,658 B）
- `soul.js`（9,861 B）
- `importance-index.js`（8,126 B）

### `source/bridge-backups/`（4）

- `index.js.bak-before-final-20261202`（976,526 B）
- `agent-isolation.js.bak-before-final-20261202`（8,094 B）
- `soul.js.bak-before-final-20261202`（9,529 B）
- `importance-index.js.bak-before-final-20261202`（7,797 B）

### `source/bridge-8777/`（3）

- `local-model-server.mjs`（83,837 B）
- `local-tool-broker.js`（6,481 B）
- `index-8777-context.txt`（index.js 调用链行号上下文）

### `source/organs/`（7）

- `life-organ.js`（13,404 B）
- `organ-loader.js`（30,728 B）
- `organ-host.js`（58,863 B）
- `energy-stipend.ts`（4,623 B）
- `messenger.ts`（7,520 B）
- `index-settings-watcher-excerpt.js`（6,844 B）
- `install-only-metadata.csv`（三个安装树独有器官元数据）

### `source/bridge-support/`（3）

- `operation-policy.js`（11,868 B）
- `execution-runtime.js`（9,971 B）
- `README.md`（`agentWriteVerdict` 调用链说明）

### `source/crashpad/`（7）

- `app-asar-lib-main.js`（870,293 B）
- `dsh-desktop-host-index.js`（20,252 B）
- `dsh-desktop-host-cli.js`（3,436 B）
- `debug.log`（43,761 B / 298 行）
- `host-log-redacted-excerpt.txt`（920 B）
- `crashpad-env-evidence.json`（974 B）
- `binary-info.txt`（DeepSeek Harness.exe 大小/哈希/版本）

### `source/README.md`（1）

- 源码索引、生产路径、SHA256、隐私边界、未纳入清单。

## `diffs/`（6 个内容文件）

- `index.js.diff`（8 hunks，10 行上下文）
- `agent-isolation.js.diff`（1 hunk）
- `soul.js.diff`（1 hunk）
- `importance-index.js.diff`（1 hunk）
- `expression-learning.js.vs-20261122.diff`（历史参照，不是 12-02 直接前基线）
- `README.md`（diff 生成方式与注意）

## `evidence/`（35 个内容文件）

### `evidence/phase3/`（7）

- `01-host-crash-technical-excerpt.txt`
- `02-system-events.txt`
- `03-resource-baseline.txt`
- `04-crashpad-debug-excerpt.txt`
- `05-wer-dump-inventory.txt`
- `09-version-and-public-clues.txt`
- `10-crash-timeline.txt`

### `evidence/phase4/`（9）

- `baseline-inventory.csv`
- `crashpad-env-evidence.json`
- `diff-agent-isolation.js.txt`
- `diff-expression-learning-vs-20261122.txt`
- `diff-importance-index.js.txt`
- `diff-index.js.txt`
- `diff-soul.js.txt`
- `organ-hash-compare.csv`
- `switches-20261202.json`

### `evidence/8777/`（12）

- `01-index-spawn-context.txt`
- `02-local-model-server-boundary.txt`
- `03-tool-broker-reverse-only.txt`
- `04-launcher-8777-lifecycle.txt`
- `05-routing-and-necessity.txt`
- `06-observation-process-timeline.csv`
- `07-bridge-gateway-starts.csv`
- `08-launcher-8777-cleanups.csv`
- `09-local-ai-log-window.csv`
- `10-current-state.txt`
- `11-source-hashes.csv`
- `12-recursive-import-scan.txt`

### `evidence/windows-events/`（5）

- `System.json`（3 条）
- `System-15.40-16.00.xml`
- `Microsoft-Windows-WMI-Activity_Operational.json`（4 条）
- `WMI-Activity-15.40-16.00.xml`
- `counts.json`（Application=0、Resource-Exhaustion=0、WER-Diag=0）

### `evidence/` 根（2）

- `process-state-current.txt`（22:19 只读进程/端口状态）
- `switches-20261202-recheck.json`（22:19 六开关复核）

## `reports/`（8 个内容文件）

- `01-bridge-five-files-review.md`（顶部含本包勘误提示）
- `01a-erratum-agent-write-verdict.md`（更正 `agentWriteVerdict` 死代码错误）
- `02-baseline-provenance.md`
- `03-crashpad-init-packaging-report.md`
- `04-deployment-drift-three-organs.md`
- `05-organ-watcher-patch-design.md`
- `06-observation-plan-next-crash.md`
- `07-8777-lifecycle-and-resource-review.md`

## `observation/`（3 个内容文件）

- `snapshot-20261202T114547Z.json`
- `snapshot-20261202T114547Z.txt`
- `system-samples.csv`

## 不计入内容清单

- `MANIFEST.csv`（生成于最后，记录所有内容文件的字节/SHA256）
- `SHA256SUMS.txt`（生成于最后，校验清单；包含 `MANIFEST.csv`）
- 本文件 `FILES.md`
- `REMOTE_INDEX.md`（上传完成后生成/更新，记录固定 commit 与 Raw 回读结果）

## 明确不包含

- memory-hub、真实记忆正文/索引/人格数据。
- `settings.json` 全文、`bridge.log` 全文、私人聊天正文。
- 三个安装树独有器官的 `.ts` 正文。
- `DeepSeek Harness.exe` / `app.asar` 二进制本体。

