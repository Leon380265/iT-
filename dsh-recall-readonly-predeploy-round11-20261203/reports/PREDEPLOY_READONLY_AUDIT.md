# 第十一阶段只读预部署审计报告

- 阶段：三文件部署候选修订与独立审查准备
- 时间：2026-12-03（UTC+8）
- 目录：`D:\iT\dsh-recall-readonly-predeploy-round11-20261203`
- 性质：只读核验、候选修订审查准备；**不是生产部署授权**
- 结论：**REVIEW-GO / DEPLOY-NO-GO**

## 1. 结论摘要

1. 用户确认的“方案 B”已落地：`index.js`、`console.html`、`local-persona-state.js` 作为同一套三文件候选；第三份固定取自第九轮 `evidence/local-persona-state.js`，未自行修改任何候选。
2. 三份候选与三份生产快照的字节数、SHA256 全部符合固定值；`settings.json` 仍为 `12,868 B` / `1B50...`，未被修改。
3. BLK-01 已由“三文件同时部署”闭合：候选 `index.js` 的 `./local-persona-state.js` 在真实生产目录解析到候选第三文件；如果只部署前两个文件，仍会加载生产旧版，BLK-01 重新成立。
4. 三文件组合运行第九轮 103 项离线回归：**103/103 通过，failed=0**，连续 3 次 exit 0；测试环境第三文件与候选字节一致。
5. 明确换装分类矩阵：4 个明确命令两版都正确；5 个问句/偏好/观看/状态陈述旧版误判、候选正确；4 个假设/否定/评价两版都不写；`今天换了蓝色外套` 两版都不写。旧版 owner-request false positives=5，候选=0。
6. 依赖审计：生产/候选 `index.js` 的 129 条静态 import、10 条动态 import完全一致；除 `local-persona-state.js` 外没有新增依赖，不需要第四个生产文件。
7. ACL 审计发现高风险继承：`D:\` 的直接 ACE 允许 `Authenticated Users` 以 `Modify` 继承到三份生产文件。部署账户具备写权限，但任何已认证本机账户也能改代码；生产前应处理或书面接受。
8. 三份生产快照已设只读，哈希与生产基线一致，模拟恢复到临时目录后哈希一致；`settings.json` 未备份、未修改。
9. `DEPLOY.ps1`、`ROLLBACK.ps1` 已按三文件生成，Parser 语法错误 0；**未执行**。DSH 当前仍在运行，脚本默认拒绝且会拒绝在服务运行时替换。
10. 生产部署仍为 **NO-GO**：缺少生产部署授权、DSH 生命周期执行授权、龙娘独立审查结论，以及 ACL 风险处置决定。

## 2. 固定基线与当前值

### 2.1 三份候选

| 文件 | 字节 | SHA256 |
|---|---:|---|
| `candidate\index.js` | 981,561 | `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862` |
| `candidate\console.html` | 630,095 | `25175210BE548DB24E816E3DAEB9A54436BA208A4CCC5CC3B39AD6B949001B88` |
| `candidate\local-persona-state.js` | 6,246 | `D92A76866DAE624AF5585A9971A18990935BF0C90F1D8B3976F0E46B35E7BCD43` |

### 2.2 三份生产文件

| 文件 | 字节 | SHA256 | LastWriteTime |
|---|---:|---|---|
| `D:\iT\dsh-im-bridge\index.js` | 978,578 | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` | 2026-12-02T13:36:54.0698962+08:00 |
| `D:\iT\dsh-im-bridge\console.html` | 615,903 | `EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126` | 2026-11-12T23:13:36.1913722+08:00 |
| `D:\iT\dsh-im-bridge\local-persona-state.js` | 5,223 | `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67` | 2026-11-06T23:46:42.0000000+08:00 |

### 2.3 配置与快照

| 对象 | 字节 | SHA256 | 状态 |
|---|---:|---|---|
| `D:\iT\dsh-home\im-bridge\settings.json` | 12,868 | `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B` | 未修改、未纳入部署 |
| `production-snapshot\index.js` | 978,578 | `865B...` | 只读、哈希一致、模拟恢复一致 |
| `production-snapshot\console.html` | 615,903 | `EA10...` | 只读、哈希一致、模拟恢复一致 |
| `production-snapshot\local-persona-state.js` | 5,223 | `DAE3...` | 只读、哈希一致、模拟恢复一致 |

## 3. 三文件 diff

完整 diff 位于 `reports/`，统计如下：

| 文件 | 新增行 | 删除行 | diff 文件 |
|---|---:|---:|---|
| `index.js` | 166 | 28 | `INDEX_DIFF.txt` |
| `console.html` | 225 | 7 | `CONSOLE_DIFF.txt` |
| `local-persona-state.js` | 15 | 1 | `LOCAL_PERSONA_STATE_DIFF.txt` |

`local-persona-state.js` 的核心变化只有两处：

1. 新增 `explicitOutfitRequest(request='')`：先拒绝疑问、评价、偏好、假设、否定、观看类表达，再只接受句首明确换装动词（可带“请/麻烦/帮我/给我/现在/立刻/马上/快/赶紧”等前缀），最后用颜色+服装正则截取对象。
2. `sharedPersonaOutfit` 的 `explicit` 计算从旧版宽松正则“包含穿/换”改为 `owner ? explicitOutfitRequest(request) : ''`。

旧版 `explicit` 原文：

```js
const explicit=owner&&/(?:换上|换成|穿上|改穿|穿)/.test(request)&&!/(?:不要|别|不想|不许).{0,5}(?:穿|换)|(?:如果|假如|假设|要是)/.test(request)?String(request).match(...)?.[0]:'';
```

候选新版：

```js
const explicit=owner?explicitOutfitRequest(request):'';
```

## 4. BLK-01 运行时依赖专项

### 4.1 问题

第十阶段只部署 `index.js`、`console.html` 时，候选 `index.js` 仍会从生产目录加载旧版 `local-persona-state.js`，所以 R7 的明确换装持久化语义无法成立。

### 4.2 源码与模块解析

- 生产 `index.js` 第 20 行与候选 `index.js` 第 20 行 import 原文完全相同：

```js
import {personaStateId,sharedPersonaOutfit,personaStateHint,alignOutfitReply} from './local-persona-state.js';
```

- 生产/候选 `index.js` 内部都没有 `function sharedPersonaOutfit` 定义；真实定义在 `local-persona-state.js`。
- 生产 `index.js` 第 6202 行、候选第 6216 行调用 `sharedPersonaOutfit`。
- 生产 `local-persona-state.js` 第 24 行定义 `sharedPersonaOutfit`；没有 `explicitOutfitRequest`。
- 候选 `local-persona-state.js` 第 24 行定义 `explicitOutfitRequest`，第 38 行定义 `sharedPersonaOutfit`，第 45 行调用 `explicitOutfitRequest`。

模块解析实测（Node 22.23.2）：

| 起点 | 解析结果 | 是否存在 |
|---|---|---|
| `D:\iT\dsh-home\profiles\desktop\node_modules\dsh-im-bridge` 符号链接 | realpath `D:\iT\dsh-im-bridge` | 是 |
| 真实/部署后的 `index.js` 的 `./local-persona-state.js` | `D:\iT\dsh-im-bridge\local-persona-state.js` | 是 |
| 候选包根 `...\round9-patch-20261203\index.js` 的 `./local-persona-state.js` | `...\round9-patch-20261203\local-persona-state.js` | **否** |
| 候选 evidence | `...\round9-patch-20261203\evidence\local-persona-state.js` | 是 |

结论：候选 `index.js` 被放到生产目录后，`./local-persona-state.js` 必然指向生产第三文件；只要同时部署候选第三文件，运行时调用链才完整。若只部署 index/console，第三文件仍是旧版，BLK-01 不闭合。

### 4.3 导出与接口兼容

| 模块 | 导出 |
|---|---|
| 生产 `local-persona-state.js` | `alignOutfitReply, asksOutfit, outfitColor, personaStateHint, personaStateId, sharedPersonaOutfit`（6 个） |
| 候选 `local-persona-state.js` | 上述 6 个 + `explicitOutfitRequest`（7 个） |

生产导出是候选导出的子集；候选 `index.js` 只 import 其中 4 个，接口兼容。额外导出 `explicitOutfitRequest` 不被候选 `index.js` 直接调用，只由候选 `sharedPersonaOutfit` 内部调用。

调用链：

```text
candidate index localCurrentPersonaState(第6193行)
  -> sharedPersonaOutfit(第6216行)
  -> candidate local explicitOutfitRequest(第45行, 定义第24行)
  -> 返回 owner-request 或空
```

候选 `index.js` 的持久化门控仍在：

- 第 6229 行：`const persistableSource = value?.source==='owner-request';`
- 第 11415 行：`persist:privateOwner&&trustedWords.trim().length>0`
- 只有 `source==='owner-request'` 且有非空 outfit 才写盘；写入失败会回滚 `stateMap[id]`。

### 4.4 分类器矩阵

`tests/BLK01_CLASSIFIER_MATRIX.csv`，14 个用例：

| 类别 | 用例数 | 旧版 | 候选 |
|---|---:|---|---|
| 明确换装命令 | 4 | 全部 `owner-request` | 全部 `owner-request` |
| 问句/偏好/观看/状态误判 | 5 | 全部错误 `owner-request` | 全部 `unknown` |
| 假设/否定/评价 | 4 | 全部 `unknown` | 全部 `unknown` |
| 状态陈述（今天换了蓝色外套） | 1 | `unknown` | `unknown` |

汇总：

- `old_classifier_owner_request_false_positives=5`
- `new_classifier_owner_request_false_positives=0`
- `candidate_classifier_failures=0`

注意：`STATE-2` 的正确预期是“非 owner-request”。它是状态陈述，不是明确换装命令；上次脚本把它写成 owner-request 导致 exit 1，已修正并重跑。

## 5. 依赖审计：不需要第四个生产文件

- 生产/候选 `index.js` 顶层静态 import：129 vs 129，Compare-Object 无差异。
- 生产/候选 `index.js` 动态 import：10 vs 10，无差异（qzone-service、social-assets、social-expression、delivery-verification、link-sharing、nonpayment-policy、group-conversation、node:path、node:fs/promises、node:crypto）。
- 候选 `index.js` 没有 `require()`。
- 除 `local-persona-state.js` 外，没有新增或变更的模块依赖。
- 因此本阶段只需三文件；不需要第四个生产文件。

证据：`reports/DEPENDENCY_AUDIT.csv`、`tests/BLK01_MODULE_RESOLUTION.txt`。

## 6. 103 项离线回归

测试环境：`tests/env/`，根目录放置候选 `index.js`、候选 `console.html`，`evidence/` 放置第九轮证据模块；第三文件与候选 `candidate/local-persona-state.js` 字节一致。

| 套件 | 项数 |
|---|---:|
| R6_frontend | 35 |
| R7_outfit | 20 |
| R7_owner_request | 14 |
| R7_schedule_provenance | 4 |
| R8_features_fail_closed | 12 |
| R9_feature_schema | 13 |
| regression | 5 |
| **合计** | **103** |

结果：

- total 103，passed 103，failed 0。
- `indexSHA256=AFF1...`，`consoleSHA256=2517...`，与候选固定值一致。
- 连续 3 次运行 exit 0，stderr 0 字节；结果见 `tests/ROUND11_RESULTS.json`、`tests/ROUND11_RESULTS.csv`、`tests/ROUND11_RUN_SUMMARY.txt`。

## 7. ACL 专项

完整内容见 `reports/ACL_SECURITY_AUDIT.md`，原始数据见 `tests/ACL_RAW.txt`、`tests/ACL_PARENT_RAW.txt`，摘要见 `reports/ACL_SUMMARY.csv`。

关键事实：

- 三文件 Owner=`BUILTIN\Administrators`，Group=`SK-20260803JBVI\None`。
- 三文件没有直接 ACE；全部 4 条 Allow ACE 都继承自父目录。
- 继承权限：`Administrators`/`SYSTEM` FullControl；`Authenticated Users` `Modify, Synchronize`；`Users` `ReadAndExecute, Synchronize`。
- 没有显式 Deny。
- 部署账户 `SK-20260803JBVI\Administrator` 属于 Administrators、Users、Authenticated Users，High Mandatory Level；通过 Administrators 具备 FullControl，写权限足够。
- `D:\` 有一条直接 ACE 允许 `Authenticated Users` `Modify` 并向下继承；`D:\iT`、目标目录、三文件均为继承。任何已认证本机普通账户都能改生产插件。
- 风险评级：完整性影响高、触发可能性中、本轮阻断性中。生产部署前应收紧 ACL 或由龙娘书面接受；本轮未改 ACL。

## 8. 备份核验

`reports/BACKUP_VERIFICATION.csv`：

| 文件 | 生产基线 | 快照 | 只读 | 模拟恢复 |
|---|---|---|---|---|
| `index.js` | `865B...` | `865B...` | True | 一致 |
| `console.html` | `EA10...` | `EA10...` | True | 一致 |
| `local-persona-state.js` | `DAE3...` | `DAE3...` | True | 一致 |

模拟恢复目录：`tests/restore-sim/`；三份文件从只读快照复制后哈希与生产基线一致。快照保留原 `LastWriteTime`。`settings.json` 未纳入快照，避免误改配置。

## 9. 部署/回滚脚本与 Runbook

- `scripts/DEPLOY.ps1`：默认拒绝；显式 `-ConfirmProductionDeployment`；检查 DSH 进程与端口；备份三文件并设只读；暂存三文件；按 local → index → console 顺序替换；逐项哈希；最后校验 settings；失败自动恢复三文件。
- `scripts/ROLLBACK.ps1`：默认拒绝；显式确认；检查 DSH 进程与端口；校验备份三文件为基线；只接受“完整候选”或“完整基线”；混合状态拒绝盲目回滚；恢复三文件并校验 settings。
- Parser 静态检查：两个脚本 `parse_errors=0`，见 `reports/SCRIPT_PARSE_CHECK.csv`。
- **未执行任何脚本**。当前 DSH 仍在运行，脚本会按设计拒绝执行。
- 操作预案：`reports/DEPLOYMENT_RUNBOOK.md`；回滚预案：`reports/ROLLBACK_PLAN.md`。

部署顺序固定为三文件：

```text
local-persona-state.js -> index.js -> console.html
```

原因：候选 index 依赖候选 local；先放 local 可避免 index 先加载旧 local。三文件全部落在生产后，导入链才完整。脚本失败时会全部回滚，不保留混合状态。

## 10. 当前服务状态

只读采集时间 2026-12-03T16:26:16+08:00，原始证据 `tests/SERVICE_RAW.txt`：

| 对象 | 当前值 |
|---|---|
| DSH 主进程 | PID 30288，`DeepSeek Harness.exe` |
| DSH 宿主/Web 进程 | PID 31476，父 30288，加载 profile `D:\iT\dsh-home\profiles\desktop` |
| DSH 端口 | `127.0.0.1:55003`、`54998`、`19483`，Owner 31476 |
| DSH 版本 | FileVersion `0.2.2-rc.5`，ProductVersion `0.2.2.0` |
| 插件符号链接 | `node_modules\dsh-im-bridge -> D:\iT\dsh-im-bridge` |
| 当前三文件解析 | 978,578 / 615,903 / 5,223；三个固定基线哈希 |
| `8787` | PID 43824，`node server/bridge.mjs`，属于 `D:\iT\digital-life-core\web-ui` 只读数据桥，不是 DSH 插件重载入口 |
| Launcher | PID 45196，`launcher.ps1`；panel PID 50156 |

未停止、未启动、未重启任何服务。DSH 当前运行状态意味着 `DEPLOY.ps1` / `ROLLBACK.ps1` 会拒绝执行，符合设计。

## 11. 六个安全开关

`reports/SAFETY_SWITCHES.csv`：

| 开关 | 原始路径 | 原值 | 有效值 | 依据 |
|---|---|---|---|---|
| `agentIsolation` | `agentIsolation.enabled` | 缺失 | False | 代码默认 `{enabled:false}`，解析时 `===true` |
| `handoffMemo` | `handoffMemo.enabled` | 缺失 | False | 代码默认 false，解析时 `===true` |
| `soulDistill` | `soulDistill.enabled` | 缺失 | False | 代码默认 false，解析时 `===true` |
| `importanceIndex` | `memory.importanceIndex` | 缺失 | False | 解析时 `===true` |
| `importanceFilter` | `memory.importanceFilter` | 缺失 | False | 解析时 `===true` |
| `unhandledGuard` | `reliability.unhandledGuard` | 缺失 | False | 运行时 `===true` 才记录 |

说明：`settings.json` 没有这六个键；按候选 `index.js` 的默认与解析逻辑，缺失等价有效 `false`。本轮未修改 settings，未把缺失改成显式 false。若龙娘希望审计更直观，可在独立授权后做显式化，但不应与本次三文件部署混在一起。

## 12. 残留阻塞与独立审查请求

| ID | 事项 | 当前状态 | 需要谁决定 |
|---|---|---|---|
| AUTH-01 | 生产部署授权、维护窗口、执行人/观察人/回滚决策人 | 未取得 | 龙娘 |
| OPS-01 | DSH 生命周期停止/启动执行授权 | 未取得；当前 DSH 运行中 | 龙娘 / 服务负责人 |
| ACL-01 | `Authenticated Users` 继承 Modify 的处置 | 未处理 | 龙娘 |
| REV-01 | 独立审查结论 | 本报告即送审材料 | 龙娘 |
| ACC-01 | 部署后登录/console/持久化/六开关/日志验收 | 未执行 | 部署后执行人 |
| BLK-01 | 只对“三文件同时部署”闭合 | CLOSED（条件性） | 龙娘确认不可拆分 |

**请求龙娘审查的重点**：

1. 是否确认三文件为不可分割部署单元。
2. 是否接受 ACL-01 的风险，或要求先收紧 ACL。
3. 是否批准进入生产部署窗口，以及由谁执行 DSH 生命周期操作。
4. 部署后观察期与回滚阈值。

## 13. 本轮未做 / 证据完整性

未做：

- 未修改三份生产文件、`settings.json`、ACL、Owner、Group、六个开关。
- 未部署、未回滚、未运行 `DEPLOY.ps1` / `ROLLBACK.ps1`。
- 未启停 DSH、launcher、panel、digital-life-core bridge、8787。
- 未读写真实消息、记忆、人格、会话、生活数据；只读取源码行、哈希、大小、时间、ACL 元数据和服务进程/端口。
- GitHub 独立目录已提交到 `Leon380265/iT-` 的 `main` 分支；逐文件 Raw 回读 37/37 匹配，记录见 `RAW_READBACK.csv`。
- 交付包 zip 已生成；字节数与 SHA256 记录在本机 `ZIP_SHA256.txt`（zip 内含本报告，故不在报告内重复固定值）。

证据文件：

- 模块解析：`tests/BLK01_MODULE_RESOLUTION.txt`
- 分类器矩阵：`tests/BLK01_CLASSIFIER_MATRIX.csv`
- 分类器汇总：`tests/BLK01_SUMMARY.txt`
- 103 项结果：`tests/ROUND11_RESULTS.json` / `tests/ROUND11_RESULTS.csv`
- 依赖审计：`reports/DEPENDENCY_AUDIT.csv`
- ACL：`reports/ACL_SECURITY_AUDIT.md` / `reports/ACL_SUMMARY.csv`
- 备份：`reports/BACKUP_VERIFICATION.csv`
- 部署清单：`reports/DEPLOYMENT_MANIFEST.csv`
- 候选/生产对比：`reports/CANDIDATE_VS_PRODUCTION.csv`
- 脚本语法：`reports/SCRIPT_PARSE_CHECK.csv`
- 服务状态：`tests/SERVICE_RAW.txt`
- 六开关：`reports/SAFETY_SWITCHES.csv`
- GitHub Raw 回读：`RAW_READBACK.csv`（37/37 match）
- zip 哈希：`ZIP_SHA256.txt`

## 14. 大白话总结

这次把第三个文件也拉进同一套候选了。现在三个文件一起上，`index.js` 能找到新的 `local-persona-state.js`，明确换装才会写，问句和“今天换了外套”这种陈述不会乱写；只上两个文件还是会用旧模块，所以三个必须绑一起。

103 项测试全过，连续跑三次都 0 失败；旧版会把 5 句非命令误判成换装，新版 0 误判。生产文件一个没动，服务一个没启停，六开关仍是有效关，备份快照只读且模拟恢复能对上。

但还不能部署：没有龙娘授权，DSH 还在跑，而且 `D:\` 的权限让任何已认证本机账户都能改插件代码。现在这包可以交给龙娘独立审查；生产部署结论仍是 NO-GO。
