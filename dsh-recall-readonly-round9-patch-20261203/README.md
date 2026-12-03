# 第九轮 features 响应结构校验与 fail-closed

基线：第八轮固定提交 `61476a6e48226917f5a1b0ddcc8be8cd6fb215b2`。

本轮按龙娘给定精确代码实施，不自行设计。生产源码只改 `console.html`；新增唯一结构校验函数 `getValidHubKeys()`，接入 `load()`、`requestHubSnapshot()`、`sharedMemoryMarkup()`、`bindSharedMemory().act()`、`retrySharedMemory()` 五条路径。`null` 绝不通过 `|| []` 变成空数组。

## 交付文件

| 文件 | 内容 |
|---|---|
| `console.html` | 唯一修改的生产源码 |
| `index.js` | 第八轮固定副本，未改 |
| `evidence/*` | 第八轮固定副本，未改 |
| `PATCH_DIFF.md` | 第八轮 → 第九轮完整 diff |
| `PATCH_IMPLEMENTATION_REPORT.md` | 实现报告 |
| `PATCH_TEST_REPORT.md` | 103/103 测试报告 |
| `R9_FEATURE_SHAPE_REPORT.md` | 本轮结构校验专项报告 |
| `R6_WRITE_REFRESH_TEST_MATRIX.csv` | R6 35 项矩阵 |
| `R8_FEATURE_FAIL_CLOSED_TEST_MATRIX.csv` | R8 保留 12 项矩阵 |
| `R9_FEATURE_SHAPE_TEST_MATRIX.csv` | R9 新增 13 项矩阵 |
| `R7_OWNER_REQUEST_TEST_MATRIX.csv` | R7 保留 14 项矩阵 |
| `REGRESSION_TEST_MATRIX.csv` | 回归 5 项矩阵 |
| `SOURCE_HASHES_BEFORE.csv` / `SOURCE_HASHES_AFTER.csv` | 前后哈希 |
| `PRODUCTION_UNCHANGED.txt` | 生产未变化证明 |
| `SECURITY_SCAN.txt` | 安全扫描 |
| `MANIFEST.csv` / `SHA256SUMS.txt` | 文件清单与哈希 |
| `RAW_READBACK.csv` | GitHub 逐文件回读（提交后生成） |
| `tests/` | 测试脚本、三次运行结果与矩阵脚本 |

## 固定值

- 修改前 console：629,229 B，`0DE011A27C38242D214A05B179FB70B264F802291F507EC8B237F1C2A8140DB2`
- 修改后 console：630,095 B，`25175210BE548DB24E816E3DAEB9A54436BA208A4CCC5CC3B39AD6B949001B88`
- 测试：103 total / 103 PASS / 0 FAIL
- 新增测试：R9-01～R9-13，共 13 项
- 前八轮 90 项全部保留，未删除、未降低断言

## 边界

- 未修改 `index.js`、`local-persona-state.js`、认证或后端记忆逻辑。
- 未部署、未启停生产、未读写真实 memory-hub / features.json / 人格数据。
- 六开关保持有效 `false`。
- 所有文件限制在 `D:\iT\`。
- 完成后停止，等待龙娘独立审查。
