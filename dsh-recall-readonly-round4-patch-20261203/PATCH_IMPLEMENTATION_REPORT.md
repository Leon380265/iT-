# R6 + R7 第四轮沙盒修订实施报告

## 1. 基线

- 第三轮固定提交：`e92e5c5351f0d19eb3094c43806591540a0a8369`
- 第三轮固定源码：`D:\iT\dsh-recall-readonly-round3-patch-20261203\github-review-package\index.js`
- 第三轮固定前端证据：`D:\iT\dsh-recall-readonly-round3-patch-20261203\github-review-package\frontend\console.html`
- 第三轮固定纯函数：`D:\iT\dsh-recall-readonly-round3-patch-20261203\github-review-package\evidence\local-persona-state.js`
- 第四轮独立目录：`D:\iT\dsh-recall-readonly-round4-patch-20261203`

第四轮开始前已核对三项固定输入的 SHA256，未使用其他历史版本。

## 2. 修改前指纹

| 文件 | 字节 | 行 | CRLF | SHA256 |
|---|---:|---:|---:|---|
| `index.js` | 981,405 | 12,435 | 12,435 | `BFD94572D1C036074C2502384DE99F6F626776A41D72F5A41925A34EAEE316DB` |
| `console.html` | 615,903 | 5,112 | 0 | `EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126` |
| `local-persona-state.js` | 5,223 | 53 | 0 | `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67` |

## 3. R6 前端兼容修复

只修改第四轮 `console.html` 中 `bindSharedMemory()` 内的 `act()`，API 地址、认证机制和 memory-hub 响应结构均未改变。

实际 `load()` 行为已核对：

- `GET /im-bridge/features` 重新赋值 `featureData`；
- `hubPreview=null`、`hubSearchResult=''`；
- 如果存在 `hubSelection`，再请求 `POST /im-bridge/features/memory-hub` 的 `snapshot`，把结果写入 `hubPreview`；
- 最后 `renderPill()`、`renderPane()`。

因此 `forget`、`clear`、`consolidate` 后调用 `await load()` 会重新拉取 features 与 snapshot，而不是只改局部变量。

`act()` 现在：

- `search` 只更新 `hubSearchResult`，不覆盖 `hubPreview`；
- `snapshot` 更新 `hubPreview`；
- `forget`、`clear`、`consolidate` 调用 `await load()`；
- 如果 `load()` 返回 `false`，或仍有 `hubSelection` 但 `hubPreview` 为空，抛出“最新记忆快照刷新失败，未更新界面”，不静默把旧快照当作最新结果。

`load()` 自身仍会吞掉 snapshot 请求异常，并在 catch 后继续 `renderPane()`；因此失败瞬间可能先渲染旧回退内容，随后 `act()` 抛错并由事件处理器 toast。该行为已在 `FRONTEND_COMPATIBILITY.md` 说明，未修改 `load()` 其他区域。

## 4. R7 持久化门控修复

只修改第四轮 `index.js` 的 `localCurrentPersonaState()`。

### 4.1 服装历史不再使用模型出站回复

原 `recent` 历史构造整段移除，`sharedPersonaOutfit({...})` 固定传入 `history:[]`。没有修改 `messages`、没有删除聊天记录、没有修改其他记忆系统。明确号主换装由 `request` 与 `owner` 直接识别，可靠日程由 `scene` 识别，均不依赖 history。

### 4.2 仅可靠来源允许持久化

在 `if(!persist||!privateOwner)return value;` 之后增加：

```js
const persistableSource =
  value?.source==='owner-request'||value?.source==='schedule';
if(!persistableSource||!String(value?.outfit||'').trim())
  return value;
```

只有 `owner-request` 或 `schedule` 且 `outfit` 非空才进入写盘。普通提问、购买衣服陈述、普通聊天、模型出站回复、未知空状态均被拒绝。

### 4.3 保存失败恢复内存

写盘改为事务式：

- 记录 `hadPrevious` 与原 `previous`；
- 暂时写入 `stateMap[id]=value`；
- `saveFeatures()` 失败时恢复原值；原先无记录则 `delete stateMap[id]`；
- 日志改为 `local persona outfit state persistence failed; memory state restored`；
- 调用仍返回本轮计算出的 `value`，不会把失败的新值留在内存镜像中。

### 4.4 显式字段比较

用五个语义字段比较替代 `JSON.stringify`：

```js
const samePersonaState=(a,b)=>['day','outfit','headwear','source','sceneKey']
  .every(key=>Object.is(a?.[key],b?.[key]));
```

比较不依赖对象属性顺序；`Object.is` 区分 `null` 与 `undefined`，也不会把 `NaN` 与 `null` 判为同值。字段集合来自第三轮真实纯函数返回结构核对。

## 5. 修改后指纹

| 文件 | 字节 | 行 | CRLF | SHA256 |
|---|---:|---:|---:|---|
| `index.js` | 981,559 | 12,432 | 12,432 | `2C3CDA496D44B507B2EA51CF83CCB994E58ECD98F46AC77927C6636C097ABDA3` |
| `console.html` | 616,550 | 5,138 | 0 | `C1ADF06BBA09468E0D8617E8B87A7E93E263A6D635C07789A5E99A2E79FE7F3A` |
| `local-persona-state.js` | 5,223 | 53 | 0 | `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67` |

`local-persona-state.js` 未修改，哈希与第三轮固定输入一致。

## 6. 有意偏离与未改项

- 没有按“保留历史构造但过滤 out”的方案，而是直接 `history:[]`；这是施工单明确允许的最小方案。
- 在 `act()` 内增加了 `load()` 返回值和 `hubPreview` 非空检查，用于满足“snapshot 刷新失败不得静默”的要求；没有修改 `load()`、`sharedMemoryMarkup()` 或其他区域。
- 没有修改 `memory-hub.js`。
- 没有修改生产 `index.js`、生产 `console.html`、`settings.json`、`app.asar`。
- 没有启动、停止、重启 DSH、launcher、bridge、NapCat 或 8777。
- 没有访问真实 memory-hub、记忆正文或人格数据；测试只使用临时内存状态与 stub。
- 没有启用六个开关。

## 7. 结论

R6 的前端刷新缺口已在沙盒 `act()` 内修复；R7 的空状态持久化、模型出站回复污染、保存失败内存残留和 JSON.stringify 判等问题均已在沙盒 `index.js` 内处理。补丁仍只处于沙盒候选状态，未部署，等待龙娘独立审查。
