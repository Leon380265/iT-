# VERSION_HASH_RECONCILIATION

## 1. 结论

**在固定提交 `63079176183195f8e208902985028778f81e578c` 上，本机脚本与 GitHub Raw 脚本内容完全一致；397 行、23,753 B、SHA256 同一值。**

- 本机：`D:\iT\dsh-crash-diagnostic-round20-20261204\RESOURCE_MONITOR.ps1`
- GitHub Raw：`evidence/GITHUB_RESOURCE_MONITOR.ps1`
- 固定 Raw URL：`https://raw.githubusercontent.com/Leon380265/iT-/63079176183195f8e208902985028778f81e578c/dsh-crash-diagnostic-round20-20261204/RESOURCE_MONITOR.ps1`
- 版本头：`Version: 1.2.0`
- 字节数：`23,753`
- `Get-Content` 逻辑行：`397`
- `ReadAllLines` 逻辑行：`397`
- 非空行：`366`
- 空/空白行：`31`
- SHA256：`9665076449BCE927460ECBC5D8FA8C94F4BD27860BCED828DBB327752EE9B7ED`
- PS 5.1 AST 解析错误：`0`
- PS 7 AST 解析错误：`0`

## 2. 三元对账

| 对象 | 字节 | 逻辑行 | 非空行 | SHA256 | 与基线 |
|---|---:|---:|---:|---|---|
| 本机原脚本 | 23,753 | 397 | 366 | `9665...B7ED` | 基线 |
| 固定提交 Raw 下载 | 23,753 | 397 | 366 | `9665...B7ED` | MATCH |
| 补充目录测试副本 | 23,753 | 397 | 366 | `9665...B7ED` | MATCH |

## 3. 原报告交叉核对

| 文件 | 记录值 | 实际核对 | 结果 |
|---|---|---|---|
| `RESOURCE_MONITOR_TEST_REPORT.md` | v1.2.0；397 行；SHA `9665...B7ED` | 与脚本头、字节、哈希一致 | PASS |
| `RESOURCE_MONITOR_DESIGN.md` | v1.2.0；SHA `9665...B7ED` | 与脚本一致；该文档未单列行数 | PASS |
| `README.md` | v1.2.0 | 与脚本头一致 | PASS |
| `SHA256SUMS.txt` | `RESOURCE_MONITOR.ps1` 行记录 `9665...B7ED` | 与实际哈希一致 | PASS |
| `FILE_MANIFEST.csv` | `23753` 字节；`9665...B7ED` | 与实际字节、哈希一致 | PASS |
| `RAW_READBACK.csv` | 原阶段 Raw 行记录 `9665...B7ED` | 固定提交 Raw 实际哈希一致 | PASS |

## 4. 关于“Raw 页面显示 368 行”

**368 行在本轮固定提交中没有复现。**

- 固定提交 Raw 下载后是 `397` 行，不是 `368` 行。
- 本机原脚本也是 `397` 行。
- `368` 不是“非空行”：非空行是 `366`，空/空白行是 `31`。
- 原第二十阶段全部 `.md` / `.csv` / `.txt` 中没有出现“368 行”的版本记录；唯一包含 `368` 字样的是 `CRASHPAD_CAPTURE_DESIGN.md` 中的 pipe 号 `36804`，与行数无关。
- 因此不能把“368”当作当前固定提交的脚本事实；更可能是页面/统计口径/旧版本/人工计数错误。由于没有用户看到的原始页面或截图，本轮**不把“368 是错的”写成绝对结论**，只写“未复现、无证据支持”。
- 如果确实存在一个显示 368 行的 Raw 页面，需要提供该页面的 commit、URL 或截图；当前固定提交的 Raw 是 397 行。

## 5. 处理决定

- **不修改** `RESOURCE_MONITOR_TEST_REPORT.md`、`RESOURCE_MONITOR_DESIGN.md`、`README.md` 等原第二十阶段历史文件。
- 只在补充目录记录核对结果；原目录保持只读。
- 版本/哈希/行数结论以固定提交 `630791...` 的 Raw 下载与本机文件三方一致为准。
