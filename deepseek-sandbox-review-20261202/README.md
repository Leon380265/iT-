# DeepSeek 沙箱测试独立审查包

**审查对象**：`D:\iT\dsh-test-lab`  
**审查目录**：`D:\iT\deepseek-sandbox-review-20261202`  
**审查时间**：2026-12-02 21:36–21:45（本机 UTC+8）  
**审查结论**：**暂不批准生产准入**；材料存在证据完整性缺口，且测试过程在审查期间仍在迭代。

## 目录

```
deepseek-sandbox-review-20261202/
├─ INDEPENDENT_REVIEW_REPORT.md      # 主报告
├─ SECURITY_BOUNDARY_REVIEW.md       # 安全边界源码片段与行号
├─ README.md
├─ SHA256SUMS.txt                    # 逐文件 SHA256
├─ MANIFEST.csv                      # 路径/类别/大小/哈希
├─ original/
│  ├─ reports/                       # 6 份报告/样本（最终 extreme PASS）
│  ├─ scripts/                       # 同步/模块/9项/极端 runner/规范
│  ├─ config/                        # 当前 settings/messages/features/中间日志
│  └─ fixtures/                      # 当前假聊天与假 seed（含损坏证据）
├─ source-code/
│  └─ src/                           # 182 个沙箱代码文件
└─ evidence/
   ├─ 01-directory-tree.txt
   ├─ 02-reports-fingerprints.csv
   ├─ 03-source-fingerprints.csv
   ├─ 04-phase4-correspondence.csv
   ├─ 05-test-checks.csv
   ├─ 06-index-cordis-diff.txt
   ├─ 07-current-state.json
   ├─ 08-asset-sync-summary.txt
   ├─ 08-source-tree-fingerprints.csv
   ├─ 09-sensitive-scan.txt
   ├─ 10-source-secret-scan.txt
   ├─ extreme-test-report-213504-FAIL.json
   └─ extreme-run-213515-case5-fix-script.mjs
```

## 关键结论（摘要）

- 生产 `index.js` SHA256 `865B23D1...`，与 phase4 审查副本完全一致；“抢修后的最新生产代码”即 13:36:54 版本。
- 沙箱 `index.js` SHA256 `511A9ABF...`，与生产只差两处路径字符串；182 个代码文件中 180 个相同，2 个不同（`index.js`、`cordis.patch.yml`）。
- 9 项核心断言全部 `pass=true`，机器报告实际 11 项；第 4/5 项用 `some()`，存在 Lv3 样本仍通过。
- 测试时 `sandbox-events.jsonl` 与最终 `extreme-events.jsonl` 均已被清理；当前无原始逐行日志。
- 测试时开关 5 个 true 只存在于报告 JSON；当前 settings 已被重同步覆盖，字段缺失。
- `cordis.patch.yml` 的 `config:` 被顶格，`wsUrl` 仍为生产 3001；模块 runner 不加载它，但不能用于完整 DSH 沙箱。
- `currentOwnerToolDenial()`（`index.js:1161-1164`）永远返回 `undefined`，主控原生工具权限检查是 no-op。
- 极端测试最终 8/8 PASS，但中间经历 4 失败 → 1 失败 → PASS；最终日志被删除。

## 复核方式

1. 先读 `INDEPENDENT_REVIEW_REPORT.md`。
2. 用 `SHA256SUMS.txt` 校验所有文件；`MANIFEST.csv` 提供分类与大小。
3. 源码差异看 `evidence/06-index-cordis-diff.txt`。
4. 11 项断言逐项看 `evidence/05-test-checks.csv`。
5. 资源重复与清单缺口看 `evidence/08-asset-sync-summary.txt`。
6. 安全边界代码片段看 `SECURITY_BOUNDARY_REVIEW.md`。
7. 极端测试迭代看 `evidence/extreme-test-report-213504-FAIL.json` 与最终 `original/reports/extreme-test-report.json`。

## 证据边界

- 本轮**没有**启动生产 DSH、没有执行一键启动、没有修改生产代码、没有读写 `memory-hub` 内容、没有使用真实记忆、没有启用生产开关。
- `data/memory-hub` 与 `data/memory-hub-extreme` 的内容未读取、未复制；只出现了目录元数据。
- 审查期间 `D:\iT\dsh-test-lab` 仍被外部重同步/重跑：21:31:49 重同步、21:33:06 首版 extreme、21:35:04 中间 FAIL、21:39:54 最终 PASS。本包保存的是审查时点的副本与指纹，不主张“实验室此后不再变化”。
- 资产目录只纳入哈希清单（`08-source-tree-fingerprints.csv`），未把 89 MB 重复资源复制进审查包；`source-code/src` 只含 182 个代码文件。

## GitHub

上传完成后，`REMOTE_INDEX.md` 会记录仓库、目录和逐文件 Raw 回读结果；本 README 不预先声称远端已交付。
