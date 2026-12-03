# R6 + R7 第四轮沙盒修订审查包

## 状态

- 只做沙盒修订与离线测试；
- 未部署，未启动/停止/重启任何生产服务；
- 未修改生产 `index.js`、`console.html`、`settings.json`、`app.asar`；
- 未访问真实记忆正文、记忆索引或人格数据；
- 六个生产开关未启用。

## 基线

第三轮固定提交：`e92e5c5351f0d19eb3094c43806591540a0a8369`

第四轮目录：`D:\iT\dsh-recall-readonly-round4-patch-20261203`

固定输入：

- `D:\iT\dsh-recall-readonly-round3-patch-20261203\github-review-package\index.js`
- `D:\iT\dsh-recall-readonly-round3-patch-20261203\github-review-package\frontend\console.html`
- `D:\iT\dsh-recall-readonly-round3-patch-20261203\github-review-package\evidence\local-persona-state.js`

## 本轮改动

### R6

只改 `console.html` 的 `bindSharedMemory()` 内 `act()`：

- `search` 不再覆盖 `hubPreview`；
- `snapshot` 更新 `hubPreview`；
- `forget` / `clear` / `consolidate` 后 `await load()`；
- `load()` 失败或 snapshot 为空时抛错，不静默使用旧快照。

### R7

只改 `index.js` 的 `localCurrentPersonaState()`：

- 服装历史改为 `history:[]`，不再把模型出站回复传给 `sharedPersonaOutfit()`；
- 只有 `owner-request` / `schedule` 且 `outfit` 非空才持久化；
- `saveFeatures()` 失败恢复原内存状态，无记录时删除临时记录；
- 用 `day`、`outfit`、`headwear`、`source`、`sceneKey` 的 `Object.is` 比较替代 `JSON.stringify`。

`local-persona-state.js` 未修改，哈希与第三轮固定输入一致。

## 关键指纹

| 文件 | 修改前 SHA256 | 修改后 SHA256 |
|---|---|---|
| `index.js` | `BFD94572D1C036074C2502384DE99F6F626776A41D72F5A41925A34EAEE316DB` | `2C3CDA496D44B507B2EA51CF83CCB994E58ECD98F46AC77927C6636C097ABDA3` |
| `console.html` | `EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126` | `C1ADF06BBA09468E0D8617E8B87A7E93E263A6D635C07789A5E99A2E79FE7F3A` |
| `local-persona-state.js` | `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67` | 同左，未修改 |

## 测试

- 总数 32
- PASS 32
- FAIL 0
- exit 0
- stderr 0 字节

分层：

- R6 前端：7
- R7 必需：17
- R7 纯函数直接：3
- 回归：5

测试是离线沙盒测试，不是真实 DSH 宿主验收。

## 文件索引

- `PATCH_IMPLEMENTATION_REPORT.md`：实施细节与指纹
- `PATCH_TEST_REPORT.md`：测试分层、结果与限制
- `PATCH_DIFF.md`：`index.js` 与 `console.html` unified diff
- `FRONTEND_COMPATIBILITY.md`：R6 缺口、`load()` 实际行为与残余 UI 细节
- `R6_FRONTEND_TEST_MATRIX.csv`：7 项前端矩阵
- `R7_OUTFIT_TEST_MATRIX.csv`：20 项服装矩阵（17 必需 + 3 纯函数）
- `REGRESSION_TEST_MATRIX.csv`：5 项回归
- `TEST_CASE_MATRIX.csv`：32 项总矩阵
- `SOURCE_HASHES_BEFORE.csv` / `SOURCE_HASHES_AFTER.csv`
- `MANIFEST.csv`：包内文件清单
- `SHA256SUMS.txt`：SHA256 清单
- `SECURITY_SCAN.txt`：生产边界与敏感信息扫描
- `index.js` / `console.html`：第四轮沙盒源码副本
- `evidence/local-persona-state.js`：第三轮固定纯函数副本
- `tests/`：补丁脚本、测试入口、结果、stdout/stderr/exit、矩阵导出与 diff 脚本

## 结论

R6 前端刷新缺口已修复；R7 空状态、模型出站回复污染、保存失败内存残留与 JSON 判等问题已在沙盒处理。补丁仍等待龙娘独立审查，不能视为已通过审查或可部署。
