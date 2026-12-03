# SOURCE_LINE_CORRECTION（第十三阶段行号纠正复核）

## 0. 结论先行

按固定 commit `ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a` 的 `candidate/index.js` 重新定位后，**第十三阶段 `evidence/SOURCE_INTERFACE_RECHECK.txt` 里的 6193/6195/6216/6229/6360/6408/9099/9100/9110/9136/9142 与固定 Raw 完全一致，不需要改成 6155/6157/6178/9048/9049/9059/9085/9091。**

本轮附件给出的 6155/6157/6178/9048/9049/9059/9085/9091，与固定 Raw 存在固定偏移：

- `localCurrentPersonaState` 起算偏移 **-38 行**；
- `rejectFeatureRequest` 起算偏移 **-51 行**；
- 同一函数内其余锚点偏移一致。

本机找不到任何 `index.js` 能满足 `localCurrentPersonaState=6155` 或 `rejectFeatureRequest=9048`。因此本轮**不把 6155 等数字写成事实，也不覆盖第十三阶段原报告**；只把该差异作为 **P1 待澄清项** 记录。

## 1. 固定 Raw 取证

### 1.1 下载与哈希

| 项 | 值 |
|---|---|
| URL | `https://raw.githubusercontent.com/Leon380265/iT-/ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a/dsh-recall-readonly-predeploy-round11-20261203/candidate/index.js` |
| 本机临时文件 | `raw_tmp/index_ac9ef2d.js`（不属于官方交付文件） |
| 字节 | **981,561** |
| SHA256 | **AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862** |
| Git tree blob | **4cfceedd3f7bbea7961449b2d6ee48f3c75e3c8e** |
| Git tree size | **981,561** |
| 固定 Raw 与本地候选 `git hash-object` | 均为 **4cfceed...** |

证明：

1. `git rev-parse ac9ef2d:dsh-recall-readonly-predeploy-round11-20261203/candidate/index.js` = `4cfceed...`；
2. `git hash-object` 下载的固定 Raw = `4cfceed...`；
3. `git hash-object D:\iT\dsh-recall-readonly-round9-patch-20261203\index.js` = `4cfceed...`；
4. 固定 Raw 与本地候选的字节数均为 981,561，SHA256 均为 `AFF1C5...C862`。

因此本次审查使用的 `index.js` 是固定版本，不是生产版，也不是其他轮次临时改过的版本。

### 1.2 版本矩阵

`SOURCE_VERSION_MATRIX.csv` 记录：

| 版本 | 字节 | SHA256 | 函数起算行 | reject 起算行 |
|---|---:|---|---:|---:|
| 固定 Raw `ac9ef2d` | 981,561 | `AFF1C5...C862` | **6193** | **9099** |
| 本机 round9 候选 | 981,561 | `AFF1C5...C862` | **6193** | **9099** |
| 本机 round11 候选 | 981,561 | `AFF1C5...C862` | **6193** | **9099** |
| 本机 stage10 候选 | 981,561 | `AFF1C5...C862` | **6193** | **9099** |
| Git `51c58fd` 旧候选 | 969,129 | `D0267B...239C` | **6193** | **9099** |
| 生产基线 `index.js` | 978,578 | `865B23...086A` | **6191** | 无该函数 |

这组证据说明：所有带 `rejectFeatureRequest` 的候选版本行号都是 **9099**，不是 **9048**；生产版连该函数都没有。

## 2. 逐符号重算

固定 Raw 的实际函数范围：

| 符号 | 函数/调用范围 | 关键位置 |
|---|---|---|
| `localCurrentPersonaState` | **6193-6247** | 6195 `personaStateId`；6216 `sharedPersonaOutfit`；6229 持久化门控 |
| `rejectFeatureRequest` | **9099-9127** | 9100 `ctx.connection`；9110 `requestRejection` |
| `registerFeatureRoutes` | **9129-9149** | 9136 主路由认证；9142 子路由认证 |

### 2.1 附件声称值与固定 Raw 对比

| 符号/锚点 | 第十三阶段旧报告 | 附件声称“实际” | 固定 Raw 实测 | 旧报告是否对齐 | 附件声称是否对齐 |
|---|---:|---:|---:|---|---|
| `localCurrentPersonaState` | 6193 | 6155 | **6193** | **是** | **否（-38）** |
| `personaStateId` | 6195 | 6157 | **6195** | **是** | **否（-38）** |
| `sharedPersonaOutfit` | 6216 | 6178 | **6216** | **是** | **否（-38）** |
| `rejectFeatureRequest` | 9099 | 9048 | **9099** | **是** | **否（-51）** |
| `ctx.connection` | 9100 | 9049 | **9100** | **是** | **否（-51）** |
| `requestRejection(req)` | 9110 | 9059 | **9110** | **是** | **否（-51）** |
| 主路由认证调用 | 9136 | 9085 | **9136** | **是** | **否（-51）** |
| 子路由认证调用 | 9142 | 9091 | **9142** | **是** | **否（-51）** |

### 2.2 源码片段

`SOURCE_LINE_CONTEXT.txt` 保存了带行号的原文，关键片段如下：

```js
6193:   function localCurrentPersonaState(chat,request='',{persist=false}={}){
6195:     const id=personaStateId(settings.activeAccountId,p);
6216:     const value=sharedPersonaOutfit({
6229:     const persistableSource = value?.source==='owner-request';
6247:   }

9099:   function rejectFeatureRequest(req, res) {
9100:     const connection = ctx.connection;
9110:       rejection = connection.requestRejection(req);
9127:   }

9136:         if (rejectFeatureRequest(req, res)) return;
9142:       if (rejectFeatureRequest(req, res)) return;
```

## 3. 第十二、十三阶段引用核对

`SOURCE_LINE_REFERENCES.csv` 逐条列出 27 处引用，覆盖：

- 第十二阶段 `SOURCE_INTERFACE_AUDIT.md`、`CONNECTION_AUTH_AUDIT.md`、`EVIDENCE_INDEX.md`、`EXPLICIT_OUTFIT_REQUEST_AUDIT.md`；
- 第十三阶段 `SOURCE_INTERFACE_RECHECK.txt`、`A_E_RECHECK.md`、`INDEPENDENT_TEST_RECHECK.md`、`README.md`。

结果：

| 结果 | 数量 |
|---|---:|
| 引用与固定 Raw 一致 | **27/27** |
| 引用与固定 Raw 不一致 | **0** |
| 引用指向其他版本 | **0** |

结论：第十二、十三阶段没有把另一版源码的行号混入报告；它们的行号就是固定 Raw 的行号。

## 4. 为什么会出现 6155/9048 这一组数字

### 4.1 已排除的解释

| 可能解释 | 验证 | 是否成立 |
|---|---|---|
| 0-based / 1-based 计数差 | 只差 1 行，不可能差 38/51 | 否 |
| CRLF / LF 行尾差 | 文件 CRLF=12,432、LF=12,432、bare CR=0 | 否 |
| BOM 或编码导致多一行 | 只有 1 行级差异，不可能 38 行 | 否 |
| 删除 38 个空行 | 函数前空行 245 行，不是 38 | 否 |
| 生产版行号 | 生产函数在 6191，且没有 reject 函数 | 否 |
| 其他候选版本 | round9/round11/stage10/旧 Git 候选全部是 6193/9099 | 否 |

### 4.2 目前能确认的事实

1. 固定 Raw 的物理行数为 **12,432**（`Get-Content`），Node 按 `\n` 切分为 12,433 个元素（末尾空行），两种计数都不产生 38/51 的偏移。
2. 6155 与 6193 相差 38；9048 与 9099 相差 51。两段偏移不一致，说明不是统一的文件头裁剪或统一编码问题。
3. 本机所有 `index.js` 中，没有任何一份同时满足 `localCurrentPersonaState=6155` 与 `rejectFeatureRequest=9048`。
4. 固定 Raw 第 **6155** 行实际是 `localPersonaReferenceDiagnostics` 内部的 `return {personaId:...}`；第 **9048** 行是一个 `}`。两者都不是附件所称的函数起点。这个反证比单纯“差值”更强：附件数字不是从固定 Raw 上“少数几行”的偏差，而是落在了其他函数/块内部。
5. 因此这组数字**无法用固定 Raw 复现**；它可能来自另一份被裁剪/改写的副本、编辑器折叠视图或人工计数，但在没有该副本 SHA256 的情况下不能当成“固定 Raw 事实”。

## 5. 本阶段处理

| 项 | 处理 |
|---|---|
| 是否把第十三阶段报告改成 6155 等 | **否** |
| 是否把 6155 等作为“实际行号”写入证据 | **否**；只作为附件声称值对照 |
| 是否保留 6193/9099 等原行号 | **是** |
| 是否新增固定 Raw 版本证明 | **是** |
| 是否发现混版 | **否** |

## 6. 结论

**A. 源码行号是否已与固定 Raw 完全对齐：YES（以 `ac9ef2d` / `AFF1C5...C862` 为准）。**

但有一个必须单独说明的 **P1 文档/沟通差异**：

- 第十三阶段原报告的行号是对的；
- 附件给出的 6155/6157/6178/9048/9049/9059/9085/9091 与固定 Raw 不一致；
- 若龙娘确实在另一份“固定 Raw”上看到这些数字，需要提供那份源码的 commit SHA 和 SHA256；在提供前，本阶段不会用这组数字覆盖任何已核验行号。
