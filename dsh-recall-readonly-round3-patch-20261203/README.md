# R6 + R7 第三轮补丁：独立审查材料包

**审查包目录：** `D:\iT\dsh-recall-readonly-round3-patch-20261203\github-review-package`
**状态：** 只读取证、材料固定、GitHub 上传；不判定补丁合格，不部署，不修改生产。
**补丁基线：** `663f9578c2f4cfc91eaad4b62106dbe8741e0d0d`

## 1. 本轮目的

本包把 R6 + R7 第三轮沙盒补丁的实际源码、原始证据、测试边界和补充调查固定到独立目录，供龙娘独立审查。原沙盒源码未被修改；本目录中的 `index.js` 是 `source/index.js` 的逐字节副本。

## 2. 关键路径差异（必须先读）

施工单写的是：

`D:\iT\dsh-recall-readonly-round3-patch-20261203\index.js`

本机实际不存在该顶层文件；实际最终源码是：

`D:\iT\dsh-recall-readonly-round3-patch-20261203\source\index.js`

实际文件的 **大小、SHA256、行数** 与施工单给出的修改后信息完全一致：

| 项目 | 施工单 | 本机实际 |
|---|---|---|
| 修改后大小 | 981,405 B | 981,405 B |
| 修改后 SHA256 | `BFD94572D1C036074C2502384DE99F6F626776A41D72F5A41925A34EAEE316DB` | 同左 |
| 基线大小 | 978,507 B | 978,507 B |
| 基线 SHA256 | `FD3059005FC7FDEFDD30240F16B41068E48D4E04E06F63509A347FF55BF000D7` | 同左 |

因此本轮按“实际源码一致、顶层路径名不一致”处理：**继续固定和上传，但把路径差异作为未解决问题记录**。没有创建或修改沙盒源码来迎合错误路径。

## 3. 核心数字

- 修改后 `index.js`：981,405 B；12,435 行；CRLF；`BFD945...16DB`。
- 基线 `index.before.js`：978,507 B；12,294 行；CRLF；`FD305...00D7`。
- `local-persona-state.js`：5,223 B；`DAE3...EA67`；未修改。
- `memory-hub.js`：39,066 B；`F194...6887`；未修改。
- 离线测试：37/37 PASS；exit 0；stderr 0 字节。
- 生产目录本轮新增/修改文件：0（以 2026-12-03 10:30 +08 为界）。
- 六个生产开关：全部有效 false。
- 真实宿主集成测试：0；真实 HTTP 认证测试：0；真实磁盘写入测试：0。

## 4. 文件清单

| 文件 | 用途 |
|---|---|
| `index.js` | 最终实际源码的逐字节副本；981,405 B；`BFD945...16DB` |
| `PATCH_IMPLEMENTATION_REPORT.md` | 原实施报告 |
| `PATCH_TEST_REPORT.md` | 原测试报告 |
| `PATCH_DIFF.md` | 完整 unified diff |
| `FRONTEND_COMPATIBILITY.md` | 原前端兼容性缺口与建议补丁 |
| `SOURCE_HASHES_BEFORE.csv` | 三份修改前源码哈希 |
| `SOURCE_HASHES_AFTER.csv` | 三份修改后源码哈希 |
| `R6_AUTH_TEST_MATRIX.csv` | 12 项认证测试矩阵 |
| `R6_MEMORY_HUB_TEST_MATRIX.csv` | 6 项 memory-hub 测试矩阵 |
| `R7_OUTFIT_TEST_MATRIX.csv` | 14 项服装状态测试矩阵 |
| `REGRESSION_TEST_MATRIX.csv` | 5 项回归测试矩阵 |
| `SOURCE_VERIFICATION.md` | 实际路径、大小、哈希、行数、换行格式、生产边界 |
| `SUPPLEMENTAL_EVIDENCE.md` | R6 connection / 前端 / R7 persist / 历史与写盘失败四项补充调查 |
| `TEST_SCOPE_AND_LIMITATIONS.md` | 37 项测试的 mock/stub 边界与未验证行为 |
| `TEST_CASE_MATRIX.csv` | 37 项测试逐项清单（编号、目标、函数、输入、桩、断言、结果、未覆盖） |
| `MANIFEST.csv` | 本包每个文件的相对路径、字节数、SHA256 |
| `SHA256SUMS.txt` | 本包交付文件 SHA256 清单 |
| `SECURITY_SCAN.txt` | 敏感信息、生产边界、副作用扫描 |
| `RAW_READBACK.csv` | 上传后逐文件 Raw 回读的本地证据；不参与内容 commit，避免自引用哈希 |
| `evidence/index.before.js` | 修改前 `index.js` 副本 |
| `evidence/local-persona-state.js` | 修改前/未修改的 `local-persona-state.js` 副本 |
| `evidence/memory-hub.js` | 修改前/未修改的 `memory-hub.js` 副本 |
| `runtime/connection-index.ts` | `@deepseek-ai/dsh-client-connection` 的 Host 入口源码，已从 app.asar 提取 |
| `runtime/rpc-host.ts` | `HostConnectionService` 与 `requestRejection` 源码 |
| `runtime/rpc.ts` | `ConnectionRequestRejection = 401 | 403 | undefined` 类型源码 |
| `runtime/api-request-trust.ts` | Host/Origin 信任围栏源码 |
| `runtime/browser-auth.ts` | 浏览器/API Cookie 认证源码 |
| `runtime/cordis-fiber.ts` | Cordis 注入依赖未满足时保持 INACTIVE 的源码证据 |
| `runtime/cordis-registry.ts` | Cordis `inject` 依赖声明说明 |
| `runtime/dsh-web-app.cordis.patch.yml` | `connection` 行与 `webServer` 行的装配顺序 |
| `runtime/profile-web.package.json` | profile bundle 顺序：base → web-app → dsh-im-bridge |
| `runtime/im-bridge.cordis.patch.yml` | `im-bridge` 插入行；未覆盖插件自身 `inject` |
| `runtime/context-demand.js` | `outfit` 意图分类规则 |
| `frontend/console.html` | 前端兼容性证据原文；只读副本，未修改 |
| `tests/run-tests.mjs` | 37 项测试入口 |
| `tests/results.json` / `results.csv` | 37/37 结果 |
| `tests/stdout.txt` / `stderr.txt` / `exit_code.txt` | 测试证据 |
| `tests/patch_source_text.py` | 实际成功执行的补丁脚本 |
| `tests/patch_source.py` | 因中文 `bytes` 字面量语法错误未执行；无效/未使用 |
| `tests/export-matrices.mjs` | 矩阵导出脚本 |
| `tests/make-diff.py` | diff 生成脚本 |

## 5. 测试边界

37 项都是**离线测试**，不是真实宿主集成测试：

- 31 项从真实 `index.js` 抽取函数/分支后执行，但 `ctx`、`server`、`req/res`、`memoryHub`、`saveFeatures`、`sharedPersonaOutfit` 等为 mock/stub。
- 1 项（R7-14）直接调用真实纯函数 `sharedPersonaOutfit`，但没有真实消息库、真实宿主或真实磁盘。
- 5 项为源码/文件结构断言或路由注册结构断言。
- 0 项真实 Cordis 注入、真实 HTTP 请求、真实 Cookie/token 认证、真实 memory-hub、真实 `saveFeatures` 写盘。

详细逐项边界见 `TEST_CASE_MATRIX.csv` 和 `TEST_SCOPE_AND_LIMITATIONS.md`。

## 6. 已知未解决问题

1. **路径差异**：施工单的顶层 `index.js` 不存在，实际为 `source/index.js`；哈希一致，未改源码。
2. **前端刷新缺口**：`console.html` L2922 的 `act()` 只从响应取 `r.memoryHub`；新的 `search`/`consolidate`/`forget`/`clear` 响应没有该字段，`renderPane()` 会回退到旧 `featureData.memoryHub`，可能显示操作前的旧事实。未修改 UI。
3. **普通服装提问可能写空状态**：`persist` 只要求“号主私聊 + 文本非空”；实测 `sharedPersonaOutfit` 对“今天穿什么”在无已存状态时返回 `{outfit:'',source:'unknown'}`，按当前 JSON 比较会写盘。是否算“明确换装”需龙娘判定，本轮不修。
4. **模型回复可反向污染服装状态**：`sharedPersonaOutfit` 的历史兜底会读取 `dir==='out'` 的模型回复并用 `recent-confirmed-reply` 写状态；不是用户明确换装。
5. **`saveFeatures()` 失败不回传调用方**：函数返回 false 时只记录 `local persona outfit state persistence failed`，调用方仍得到 value；是否误报成功需审查。
6. **JSON 相等判断非规范化**：`JSON.stringify` 受键顺序、`undefined`/`NaN` 影响；可能多写或漏写。
7. **无真实宿主回归**：真实 Cordis 注入、真实 HTTP body drain、真实 Cookie、真实 memory-hub、真实前端面板、真实并发写盘均未验证。
8. **生产与基线不同**：生产 `index.js` 978,578 B / `865B...086A` 与本轮基线 978,507 B 不同，说明生产含其他历史改动；本轮未写生产，不能声称生产等于基线。

## 7. 上传约定

- GitHub 仓库：`Leon380265/iT-`，分支 `main`。
- 新目录：`dsh-recall-readonly-round3-patch-20261203/`；不覆盖 `dsh-recall-readonly-round2-audit-20261203/` 或其他既有审查包。
- 上传后逐文件用 GitHub Raw 直链回读，记录在 `RAW_READBACK.csv`；最终 commit 与固定内容 commit 在最终回报中给出。
