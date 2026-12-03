# dsh-recall-readonly-round6-patch-20261203

第六轮审查包：只修 R6 旧记忆快照回退、R7 明确换装识别。基于第五轮固定提交 `3a1da0b774c570c42ac801e2b7c92ce7464d68f2` 的独立沙盒。

## 快速核对

```text
index.js                         981,561 B  AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862
console.html                     624,445 B  E33B59F2EC361D5C5798A84029E18C6E43443DD471E3F87EFE19855CCAE32F4E
evidence/local-persona-state.js    6,246 B  D92A76866DAE624AF5585A997A18990935BF0C90F1D8B3976F0E46B35E7BCD43
```

测试：**71 total / 71 PASS / 0 FAIL**；`exit=0`，`stderr=0 B`。

## 目录

| 路径 | 内容 |
|---|---|
| `index.js` | 第六轮后端源码；移除 `featureSnapshot()` 的完整 `memoryHub` 返回 |
| `console.html` | 第六轮前端；R6 快照状态机与竞态保护 |
| `evidence/local-persona-state.js` | 第六轮 R7 分类器 |
| `evidence/life-memory.js` / `life-execution.js` / `context-demand.js` | 固定证据源码，未修改 |
| `tests/` | 测试脚本、结果、原始输出、导出脚本 |
| `PATCH_IMPLEMENTATION_REPORT.md` | 实现说明 |
| `PATCH_TEST_REPORT.md` | 测试报告 |
| `PATCH_DIFF.md` | 第五轮→第六轮差异 |
| `R6_SNAPSHOT_FAIL_CLOSED_REPORT.md` | R6 专项报告 |
| `R7_OWNER_REQUEST_CLASSIFICATION_REPORT.md` | R7 专项报告 |
| `R6_FRONTEND_TEST_MATRIX.csv` | R6 28 项矩阵 |
| `R7_OWNER_REQUEST_TEST_MATRIX.csv` | R7 新增 14 项矩阵 |
| `REGRESSION_TEST_MATRIX.csv` | 回归 5 项矩阵 |
| `SOURCE_HASHES_BEFORE.csv` / `SOURCE_HASHES_AFTER.csv` | 修改前后哈希 |
| `MANIFEST.csv` / `SHA256SUMS.txt` | 文件清单与哈希 |
| `SECURITY_SCAN.txt` | 生产边界与静态扫描记录 |

## 复现

```powershell
node D:\iT\dsh-recall-readonly-round6-patch-20261203\tests\run-tests.mjs
node D:\iT\dsh-recall-readonly-round6-patch-20261203\tests\check-console-script.mjs
```

## 边界

- 未修改生产源码/配置/记忆数据。
- 未部署、未启动/停止/重启生产服务。
- 未读取/写入真实 `memory-hub`、`features.json`、人格数据。
- 六个生产开关保持有效 false。
- 未修改 R6 connection 认证和 `requestRejection`。
- 未重新开放 `schedule` 持久化。
- 未恢复模型出站历史参与服装状态推断。
- 所有文件都在 `D:\iT\` 及子目录。
