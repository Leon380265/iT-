# SOURCE_INTERFACE_AUDIT（三文件候选源码接口证据）

## 1. 固定候选与生产基线

| 文件 | 版本 | 字节 | SHA256 |
|---|---|---:|---|
| `index.js` | 候选 | 981,561 | `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862` |
| `console.html` | 候选 | 630,095 | `25175210BE548DB24E816E3DAEB9A54436BA208A4CCC5CC3B39AD6B949001B88` |
| `local-persona-state.js` | 候选 | 6,246 | `D92A76866DAE624AF5585A9971A18990935BF0C90F1D8B3976F0E46B35E7BCD43` |
| `index.js` | 生产 | 978,578 | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` |
| `console.html` | 生产 | 615,903 | `EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126` |
| `local-persona-state.js` | 生产 | 5,223 | `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67` |

生产 `settings.json`：12,868 B / `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B`（只核对哈希，未读取正文）。

本机候选实际路径：

- `D:\iT\dsh-recall-readonly-round9-patch-20261203\index.js`
- `D:\iT\dsh-recall-readonly-round9-patch-20261203\console.html`
- `D:\iT\dsh-recall-readonly-round9-patch-20261203\evidence\local-persona-state.js`

第十一阶段候选副本与上述三份逐字节一致，见 `evidence/MANIFEST_RAW.csv`。

## 2. GitHub Raw 直链

固定审查 commit `ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a`：

- `index.js`：`https://raw.githubusercontent.com/Leon380265/iT-/ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a/dsh-recall-readonly-predeploy-round11-20261203/candidate/index.js`
- `console.html`：`https://raw.githubusercontent.com/Leon380265/iT-/ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a/dsh-recall-readonly-predeploy-round11-20261203/candidate/console.html`
- `local-persona-state.js`：`https://raw.githubusercontent.com/Leon380265/iT-/ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a/dsh-recall-readonly-predeploy-round11-20261203/candidate/local-persona-state.js`

## 3. 完整 diff

本目录保存了第十一阶段的三份完整 diff，逐字节复制：

| diff | 本机文件 | 字节 | SHA256 |
|---|---|---:|---|
| `index.js` 对生产基线 | `diffs/INDEX_DIFF.txt` | 24,257 | `B2AC24439C97C0EC7F9D6321BA6BA41007771BE2A6411603D3AAD6C7B32380C8` |
| `console.html` 对生产基线 | `diffs/CONSOLE_DIFF.txt` | 17,179 | `6FBF1A45BD11947EE1925FCF5103DE29567E741CA912E14F02A41A091B42A986` |
| `local-persona-state.js` 对生产基线 | `diffs/LOCAL_PERSONA_STATE_DIFF.txt` | 3,535 | `C0F8CE2449A57763F7E1B1C7CB067AE5F28D7886A3DE60A335D2C0B6C262C3E4` |

GitHub 对应路径：

- `dsh-recall-readonly-predeploy-round11-20261203/reports/INDEX_DIFF.txt`
- `dsh-recall-readonly-predeploy-round11-20261203/reports/CONSOLE_DIFF.txt`
- `dsh-recall-readonly-predeploy-round11-20261203/reports/LOCAL_PERSONA_STATE_DIFF.txt`

## 4. import/export 调用关系

### 4.1 入口 import

生产与候选 `index.js` 第 20 行原文相同：

```js
import {personaStateId,sharedPersonaOutfit,personaStateHint,alignOutfitReply} from './local-persona-state.js';
```

原始摘录：`evidence/SOURCE_EXCERPTS.txt`。

### 4.2 导出接口

| 导出名 | 生产旧版 | 候选版 | 说明 |
|---|---|---|---|
| `outfitColor` | 有 | 有 | 未变 |
| `asksOutfit` | 有 | 有 | 未变 |
| `personaStateId` | 有 | 有 | 未变 |
| `sharedPersonaOutfit` | 有 | 有 | 签名相同；候选内部增加 explicit 分支 |
| `personaStateHint` | 有 | 有 | 未变 |
| `alignOutfitReply` | 有 | 有 | 未变 |
| `explicitOutfitRequest` | 无 | 有 | 候选新增；生产导出是候选导出的真子集 |

生产导出 6 个；候选导出 7 个。候选多出的 `explicitOutfitRequest` 不破坏生产调用接口。

### 4.3 候选 `index.js` 使用 `local-persona-state.js` 的全部调用点

| 行号 | 符号 | 用法 | 证据 |
|---:|---|---|---|
| 20 | `personaStateId`、`sharedPersonaOutfit`、`personaStateHint`、`alignOutfitReply` | ESM import | `index.js:20` |
| 6195 | `personaStateId` | 计算共享状态 ID | `const id=personaStateId(...)` |
| 6216 | `sharedPersonaOutfit` | 计算当前共享服装状态 | 调用参数块 `6216-6224` |
| 6360 | `personaStateHint` | 生成系统提示 | `content:personaStateHint(personaState)` |
| 6408 | `alignOutfitReply` | 回复衣着对齐 | `alignOutfitReply(...)` |

完整机器可读清单：`evidence/CALL_SITES.csv`。

### 4.4 调用链

```text
candidate index.js:6193 localCurrentPersonaState(chat, request, {persist})
  -> 6216 sharedPersonaOutfit({stored, day, scene, history:[], request, owner:privateOwner, baseline})
    -> candidate local-persona-state.js:45 explicitOutfitRequest(request)（仅 owner=true）
      -> 46 返回非空时 source='owner-request'
```

候选 `index.js` **不直接调用** `explicitOutfitRequest`；它只通过 `sharedPersonaOutfit` 进入。生产旧版 `local-persona-state.js` 没有 `explicitOutfitRequest`，候选 `index.js` 也没有本地同名定义。

### 4.5 持久化门控

- 候选 `index.js:6229`：`const persistableSource = value?.source==='owner-request';`
- 候选 `index.js:6230-6231`：来源不是 `owner-request` 或 outfit 为空则不写盘。
- 候选 `index.js:6226`：`persist=false` 或非私聊 owner 时直接返回值，不写盘。
- 生产旧版 `index.js:6202-6203` 直接把 `sharedPersonaOutfit` 返回值写回 `featureState.localPersonaState[id]`，没有候选式来源门控。这是两者的行为差异之一。

## 5. ESM 解析与真实路径/符号链接

第十一阶段原始证据：`evidence/BLK01_MODULE_RESOLUTION.txt`。

关键结果：

```text
symlink_index=D:/iT/dsh-home/profiles/desktop/node_modules/dsh-im-bridge/index.js
realpath_index=D:\iT\dsh-im-bridge\index.js
resolved_from_real_index=D:\iT\dsh-im-bridge\local-persona-state.js
resolved_from_candidate_index=D:\iT\dsh-recall-readonly-round9-patch-20261203\local-persona-state.js
resolved_from_deployed_index=D:\iT\dsh-im-bridge\local-persona-state.js
production_local_exists=true
candidate_root_local_exists=false
candidate_evidence_exists=true
```

解释：

1. 生产插件入口 `D:\iT\dsh-home\profiles\desktop\node_modules\dsh-im-bridge` 是 `SymbolicLink`，Target 为 `..\..\..\..\dsh-im-bridge`；解析后的真实目录是 `D:\iT\dsh-im-bridge`。
2. `import './local-persona-state.js'` 是相对于 **解析后的入口文件所在目录**，即 `D:\iT\dsh-im-bridge\local-persona-state.js`。
3. 候选包根目录没有 `local-persona-state.js`，只有 `evidence\local-persona-state.js`；这是第十一阶段包结构事实，不是运行时缺失。
4. 如果三份候选被复制到生产目录，`index.js` 与 `local-persona-state.js` 在同一目录，ESM 相对解析会命中同目录的候选 `local-persona-state.js`；不会因为 `node_modules` 符号链接而错误命中候选包根或 `evidence` 副本。
5. 本阶段没有复制候选到生产目录，也没有启动服务验证；以上是路径解析与文件存在性证据，不是运行时加载测试。

### 5.1 同一目录正确加载的结论

- **真实路径**：`D:\iT\dsh-im-bridge\index.js` 的相对 import 指向 `D:\iT\dsh-im-bridge\local-persona-state.js`；路径正确。
- **生产符号链接**：入口链接解析到同一真实目录；ESM 以真实文件路径的目录为基准；路径正确。
- **候选三文件同目录**：候选 `index.js` 与候选 `local-persona-state.js` 必须在同一目录；当前候选包把 local 放在 `evidence\`，所以不能直接以候选包根作为运行时目录。部署时必须把 local 放到生产目录，不能只复制 `index.js`/`console.html`。
- **未完成项**：真实 DSH 进程加载候选三文件后的运行时 import 日志未采集；本阶段不启动服务。

## 6. 不需要第四个生产文件的证据

| 检查 | 结果 | 证据 |
|---|---|---|
| 生产/候选 `index.js` 顶层静态 import 数量 | 129 vs 129，完全一致 | `evidence/DEPENDENCY_AUDIT.csv` DEP-01 |
| 生产/候选 `index.js` 动态 import 数量 | 10 vs 10，完全一致 | DEP-02 |
| 对 `local-persona-state.js` 的 import 原文 | 完全相同 | DEP-03；`SOURCE_EXCERPTS.txt` |
| 候选 `local-persona-state.js` 的外部依赖 | 仅 `node:crypto` 的 `createHash` | `local-persona-state.js:1` |
| 候选 `index.js` 是否有 `require()` | 无 | 静态检索 |
| 候选是否新增本地模块依赖 | 无；只新增 `explicitOutfitRequest` 同文件函数 | 候选 local 第 24 行 |
| 三文件组合离线测试 | 103/103，failed=0 | `evidence/ROUND11_RESULTS.json` |
| 测试环境 local 与候选 local | 6,246 B；哈希一致 | DEP-14 |

结论：**不需要第四个生产文件**。候选只改动 `index.js`、`console.html`、`local-persona-state.js` 三份；`local-persona-state.js` 只依赖 Node 内置 `node:crypto`，没有新增 npm 包或运行时模块。`console.html` 为前端静态文件，不参与 ESM import 链。

## 7. 测试证据

- 第十一阶段 103/103 通过，failed=0；套件：R6_frontend 35、R7_outfit 20、R7_owner_request 14、R7_schedule_provenance 4、R8_features_fail_closed 12、R9_feature_schema 13、regression 5。
- 结果文件：`evidence/ROUND11_RESULTS.json`、`evidence/ROUND11_RESULTS.csv`。
- 候选 `index.js` / `console.html` 哈希与结果文件记录一致。
- 第十二阶段新增 8 条精确显式换装矩阵，8/8 PASS；见 `tests/EXPLICIT_OUTFIT_MATRIX.json` 与 `reports/EXPLICIT_OUTFIT_REQUEST_AUDIT.md`。

## 8. 本项结论

**B. 三文件候选源码审查：PASS（静态/离线证据）。**

通过范围：

- 三份候选哈希与固定值一致；
- import/export 接口兼容；
- 全部调用点有源码行号；
- ESM 解析路径与生产符号链接路径可核对；
- 不需要第四文件；
- 103/103 离线测试通过；
- 8 条精确换装输入 8/8 通过。

未通过/未验证范围：

- 真实 DSH 宿主加载候选后的运行时 import 日志未采集；
- `ctx.connection` / `requestRejection` 的真实宿主认证路径未验证（见 `CONNECTION_AUTH_AUDIT.md`）；
- 本项 PASS 不等于生产部署批准。
