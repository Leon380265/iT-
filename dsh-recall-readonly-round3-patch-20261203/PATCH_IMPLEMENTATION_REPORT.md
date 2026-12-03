# DSH recallReadOnly 第三轮补丁：R6 + R7 实施报告

**沙盒：** `D:\iT\dsh-recall-readonly-round3-patch-20261203`  
**基线：** 固定准备包 `663f9578c2f4cfc91eaad4b62106dbe8741e0d0d`  
**执行性质：** 仅沙盒源码修改 + 离线测试；未部署、未启动/重启任何生产服务。  
**执行角色：** 按龙娘施工单实施，不改变设计。

## 1. 结论

R6、R7 共 9 个代码替换点已写入 `source/index.js`。修改后文件 981,405 B，SHA256 `BFD94572D1C036074C2502384DE99F6F626776A41D72F5A41925A34EAEE316DB`，三个源码文件 `node --check` 全部退出码 0。

离线测试 37 项全部通过：R6 认证 12/12、R6 memory-hub 6/6、R7 服装状态 14/14、回归 5/5。测试全部使用抽取真实源码 + mock/stub，不代表真实宿主、真实 HTTP、真实面板或真实文件写入已经通过。

**存在 1 个前端兼容性问题，未改 UI：** 控制台 `forget`/`clear`/`consolidate` 后不会主动刷新 snapshot，旧快照会短暂残留。详见 `FRONTEND_COMPATIBILITY.md`。

## 2. 修改文件清单

| 文件 | 修改前 | 修改后 | 判定 |
|---|---:|---:|---|
| `source/index.js` | 978,507 B<br>`FD3059005FC7FDEFDD30240F16B41068E48D4E04E06F63509A347FF55BF000D7` | 981,405 B<br>`BFD94572D1C036074C2502384DE99F6F626776A41D72F5A41925A34EAEE316DB` | 已修改 |
| `source/local-persona-state.js` | 5,223 B<br>`DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67` | 同左 | 未修改 |
| `source/memory-hub.js` | 39,066 B<br>`F194C5D860870958C1429AD038A449F1124DBDC1CF8A7CE7D9BD3ED4CFA06887` | 同左 | 未修改 |
| `evidence/baseline/index.before.js` | 978,507 B / `FD305...00D7` | — | 修改前证据副本 |
| `tests/run-tests.mjs` 等 | — | 新增 | 离线测试与矩阵导出 |
| `package.json` | — | 新增 | 仅为 Node ESM 测试，不影响源码 |

完整 diff：`PATCH_DIFF.md`。修改前/后哈希：`SOURCE_HASHES_BEFORE.csv`、`SOURCE_HASHES_AFTER.csv`。

## 3. 逐项实施

### 3.1 R6 认证入口

| 项 | 位置 | 实施 |
|---|---|---|
| `inject` 条件依赖 | L158-L160 | 桌面 `['sessionController','connection']`；手机 `['sessionController']` |
| `rejectFeatureRequest` | L9102 | 无 connection / 无 `requestRejection` → 503；异常 → 403；返回 401/403 → 对应状态；仅 `undefined` 放行 |
| `/im-bridge/features` 总入口 | L9136-L9143 | handler 第一行认证，`featureSnapshot()` 之前 |
| 25 个子路由 | L9144 起 | handler 第一行认证，`req.method`/Origin/body 之前；原有 POST 405、Origin 403、body 限制保留 |
| 手机 Bearer | `createMobileEndpoint` | 未改认证方式；仍走独立随机 Bearer 通道 |

认证调用点只有两处：L9139（总入口）、L9145（子路由循环内）。没有新增 `verifyBrowserRequest`，没有新增 Cookie/token 系统。

### 3.2 R6 memory-hub

| action | 新行为 | snapshot |
|---|---|---|
| `search` | `memoryHub.recall(m, query, {maxChars:4500, readOnly:true})`，返回 `{ok:true,result}` | 不附带 |
| `snapshot` | 只有显式 `action:'snapshot'` 才返回 `{ok:true,memoryHub:snapshot}` | 显式 |
| `consolidate` | `maintain(m,{force:true})`，返回 `{ok:true,result}` | 不附带 |
| `forget` | `forget` + `clearHandoff`，返回 `{ok:true,result:{changed:true}}` | 不返回 facts/diaries |
| `clear` | `clear` + `clearHandoff`，返回 `{ok:true,result:{changed:true}}` | 不返回 facts/diaries |
| 其他 | 抛 `未知共享记忆操作` | — |

`memory-hub.js` 未修改；未改数据结构、持久化实现或记忆正文。

### 3.3 R7 服装状态

`localCurrentPersonaState` 现在：

- 签名 `(chat,request='',{persist=false}={})`。
- `parseAgentKey(chat.key)` 无条件只读，不再依赖 `agentIsolation.enabled`。
- 历史过滤增加 `r.chat===chat.key`：群聊只用当前群，私聊只用当前私聊。
- `privateOwner = chat.kind==='private' && chat.isOwner===true`。
- `owner: privateOwner` 传给 `sharedPersonaOutfit`。
- 默认 `persist=false`；只有 `persist && privateOwner` 才可能写。
- `JSON.stringify(stored??null)===JSON.stringify(value??null)` 时直接返回，不写。
- `saveFeatures()` 返回 false 时记录 `local persona outfit state persistence failed`。

调用点：

| 调用点 | 位置 | persist |
|---|---|---|
| `readConversationContext` outfit | L11410-L11423 | `privateOwner && trustedWords.trim().length>0` |
| 本地真实聊天 | L6338-L6353 | `chat.kind==='private' && chat.isOwner===true && wardrobeRequest.trim().length>0` |
| `ownPortrait` 兜底 | L6354-L6357 | 不传，默认只读 |
| 图片准备 | L3503 | 不传，默认只读 |

`sharedPersonaOutfit` 保持纯函数；`local-persona-state.js` 未加入任何 `saveFeatures`、`fs` 或文件写入。

## 4. 唯一有意偏离施工单代码的点

施工单第 7 节要求在 `readConversationContext` 的 outfit 分支新增：

```js
const privateOwner=
  chat.kind==='private'&&
  chat.isOwner===true&&
  !recallAgent;
```

但该函数前面**已经声明了同名 `privateOwner`**（用于原有 `recallReadOnly` 计算）。若照抄会触发 `Identifier 'privateOwner' has already been declared`，整个 `index.js` 无法解析。

实际实施：**复用已有 `privateOwner`**，不重复声明。施工单的表达式与已有变量语义一致：

- 已有变量：`chat.kind==='private' && chat.isOwner===true && !recallAgent`；
- 施工单表达式相同。

因此 `persist:privateOwner&&trustedWords.trim().length>0` 的实际语义与施工单一致，只是少了一次重复声明。该点已作为唯一偏离在报告中披露，等待龙娘确认。

## 5. 前端兼容性

**结论：存在兼容性问题，未改 UI。**

控制台 `D:\iT\dsh-im-bridge\console.html` 的 `act()`（约 L2922）在每次操作后执行：

```js
var r=await api('POST','/im-bridge/features/memory-hub',...);
hubPreview=r.memoryHub;
if(action==='search')...
renderPane();
```

新 `forget`/`clear` 返回 `{ok:true,result:{changed:true}}`，没有 `memoryHub`，所以 `hubPreview` 变为 `undefined`；`renderPane()` 随后用 `featureData?.memoryHub`（操作前的旧快照），且没有调用 `load()`。结果是：**停止召回后，面板仍可能显示刚被 forget 的旧事实，直到下一次完整加载。**

`consolidate` 同样不再附带 snapshot，也会命中同一个 `hubPreview=r.memoryHub` 刷新缺口；`search` 按施工单只返回检索结果，不需要 snapshot。建议补丁统一处理 `forget`/`clear`/`consolidate`。

施工单允许“补充明确的前端刷新动作”，但又禁止“擅自修改其他插件或 UI 文件”。本轮遵守禁止项，只写建议，不改 `console.html`。建议补丁见 `FRONTEND_COMPATIBILITY.md`：在 `forget`/`clear`/`consolidate` 分支显式请求 `action:'snapshot'`，再用新 `memoryHub` 更新 `hubPreview`。

## 6. 六个生产开关

读取快照：`D:\iT\audit-archive-20261202\observation\probe-hourly-20261203-100503.json`（2026-12-03 10:05:03 +08）与当前 `settings.json` 一致。

| 开关 | 快照值 | 当前 `settings.json` |
|---|---|---|
| `agentIsolation` | false | 无显式键，有效 false |
| `handoffMemo` | false | 无显式键，有效 false |
| `soulDistill` | false | 无显式键，有效 false |
| `importanceIndex` | false | 无显式键，有效 false |
| `importanceFilter` | false | 无显式键，有效 false |
| `unhandledGuard` | false | 无显式键，有效 false |

**6/6 false，本轮未启用、未写入。**

## 7. 生产目录核对

| 对象 | 当前值 | 判定 |
|---|---|---|
| `D:\iT\dsh-im-bridge\index.js` | 978,578 B / `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` | 与本轮前已知基线一致，未写入 |
| `D:\iT\dsh-home\im-bridge\settings.json` | 12,868 B / `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B` | 与探针快照一致，未写入 |
| `app.asar` | 209,083,008 B / `5EC8ACD9E72B93B6680C953C1BE44A729FD3A5170E472E8025690A1713D20F69` | 未写入 |

以 `2026-12-03 10:30:00 +08` 为界，`D:\iT\dsh-im-bridge` 与 `D:\iT\dsh-home\im-bridge` 两棵生产目录中 LastWriteTime 晚于该时间的文件数：**0**。

## 8. 未执行/未验证

- 未启动/重启 DSH、launcher、bridge、NapCat、8777。
- 未访问真实 memory-hub、记忆正文、索引、人格数据。
- 未做真实面板 HTTP 测试。
- 未部署补丁。
- 未改 `console.html` 或其他 UI/插件。
- 未上传 GitHub。
- 未验证真实 `connection.requestRejection` 的 cookie/token 语义；只验证了桥接层接口契约。
