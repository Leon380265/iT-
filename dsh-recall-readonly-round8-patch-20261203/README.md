# 第八轮 features 故障与真实空列表区分

基线：第七轮固定提交 `90bb764ff9674a66c846340918371539c8d7ad3b`。

本轮只修 `console.html` 中 `sharedMemoryMarkup()`、`bindSharedMemory().act()` 与重试路径：`GET /im-bridge/features` 失败时 `featureData=null`，必须显示读取失败和可用重试按钮，不得把 `null` 当成 `knownChats` 空列表；成功取得有效对象且 `knownChats` 确实为空时才进入正常空状态。

## 交付文件

| 文件 | 内容 |
|---|---|
| `console.html` | 唯一修改的生产源码 |
| `index.js` | 第七轮固定副本，未改 |
| `evidence/*` | 第七轮固定副本，未改 |
| `PATCH_DIFF.md` | 第七轮 → 第八轮完整 diff |
| `R8_FEATURE_FAIL_CLOSED_REPORT.md` | 本轮修复专项报告 |
| `PATCH_IMPLEMENTATION_REPORT.md` | 实现报告 |
| `PATCH_TEST_REPORT.md` | 90/90 测试报告 |
| `R6_WRITE_REFRESH_TEST_MATRIX.csv` | R6 35 项矩阵 |
| `R8_FEATURE_FAIL_CLOSED_TEST_MATRIX.csv` | R8 新增 12 项矩阵 |
| `R7_OWNER_REQUEST_TEST_MATRIX.csv` | R7 保留 14 项矩阵 |
| `REGRESSION_TEST_MATRIX.csv` | 回归 5 项矩阵 |
| `SOURCE_HASHES_BEFORE.csv` / `SOURCE_HASHES_AFTER.csv` | 前后哈希 |
| `PRODUCTION_UNCHANGED.txt` | 生产未变化证明 |
| `SECURITY_SCAN.txt` | 安全扫描 |
| `MANIFEST.csv` / `SHA256SUMS.txt` | 文件清单与哈希 |
| `tests/` | 测试脚本与结果 |

## 固定值

- 修改前 console：625,549 B，`FCC0D98EE224EEBF3E9F477A2BC9BC8B06BB8AA020A8E1131BB851DBFD058457`
- 修改后 console：629,229 B，`0DE011A27C38242D214A05B179FB70B264F802291F507EC8B237F1C2A8140DB2`
- 测试：90 total / 90 PASS / 0 FAIL
- 新增测试：R8-01～R8-12
- R6-16 已修订为 features 故障错误态

## 边界

- 未修改 `index.js`、`local-persona-state.js`、认证或后端记忆逻辑。
- 未部署、未启停生产、未读写真实 memory-hub / features.json / 人格数据。
- 六开关保持有效 `false`。
- 所有文件限制在 `D:\iT\`。
- 完成后停止，等待龙娘独立审查。
