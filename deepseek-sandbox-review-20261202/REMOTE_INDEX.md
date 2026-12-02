# GitHub Raw 逐文件回读索引

- 仓库：`https://github.com/Leon380265/iT-`
- 目录：`deepseek-sandbox-review-20261202`
- 分支：`main`
- 首次上传提交：`79d4a61dd12b5c169b0ec5c206bb7d13f8b1cfba`
- 回读时间：2026-12-02 21:52（UTC+8）
- 回读方式：对上传后的 221 个文件逐个请求 `raw.githubusercontent.com`，读取原始字节并计算 SHA256，与本地同路径文件比对。

## 结果

| 指标 | 数值 |
|---|---:|
| 回读文件数 | 221 |
| SHA256 完全一致 | 221 |
| 不一致 | 0 |
| 请求失败/缺失 | 0 |

逐文件明细：`REMOTE_RAW_VERIFICATION.csv`（221 行，含本地/远端 SHA256、字节数、Raw URL、status）。

## 关键 Raw 链接

- 主报告：https://raw.githubusercontent.com/Leon380265/iT-/main/deepseek-sandbox-review-20261202/INDEPENDENT_REVIEW_REPORT.md
- 安全边界：https://raw.githubusercontent.com/Leon380265/iT-/main/deepseek-sandbox-review-20261202/SECURITY_BOUNDARY_REVIEW.md
- 原始 9 项报告：https://raw.githubusercontent.com/Leon380265/iT-/main/deepseek-sandbox-review-20261202/original/reports/%E6%B2%99%E7%9B%92%E9%9A%94%E7%A6%BB%E6%B5%8B%E8%AF%95%E6%8A%A5%E5%91%8A-20261202.md
- 机器报告：https://raw.githubusercontent.com/Leon380265/iT-/main/deepseek-sandbox-review-20261202/original/reports/sandbox-test-report.json
- 最终 extreme 报告：https://raw.githubusercontent.com/Leon380265/iT-/main/deepseek-sandbox-review-20261202/original/reports/extreme-test-report.json
- 生产→沙箱 diff：https://raw.githubusercontent.com/Leon380265/iT-/main/deepseek-sandbox-review-20261202/evidence/06-index-cordis-diff.txt
- 11 项断言表：https://raw.githubusercontent.com/Leon380265/iT-/main/deepseek-sandbox-review-20261202/evidence/05-test-checks.csv
- 沙箱 index：https://raw.githubusercontent.com/Leon380265/iT-/main/deepseek-sandbox-review-20261202/source-code/src/index.js
- 本地 SHA256SUMS：https://raw.githubusercontent.com/Leon380265/iT-/main/deepseek-sandbox-review-20261202/SHA256SUMS.txt
- 本地 MANIFEST：https://raw.githubusercontent.com/Leon380265/iT-/main/deepseek-sandbox-review-20261202/MANIFEST.csv

## 说明

- `REMOTE_RAW_VERIFICATION.csv` 与 `REMOTE_INDEX.md` 是回读后新增的元数据，不在原始 221 个文件的 `SHA256SUMS` 内；它们自身的回读结果在下一轮单独核验。
- 仓库是公开仓库；上传前已做敏感扫描，材料只含假测试号 `100000001`，不含真实密钥、令牌、手机号、私人聊天或真实记忆。
- `data/memory-hub` 与 `data/memory-hub-extreme` 的内容未进入本包，仅目录元数据出现在目录树中。
