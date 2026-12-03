# 第七轮 R6 写操作刷新结果判定修复

## 1. 基线

- 第六轮固定提交：`e73acd0b424b0c3a9fedf671df5eb43bc7975f10`
- 第六轮 GitHub 目录：`dsh-recall-readonly-round6-patch-20261203`
- 第六轮 `console.html` 实际回读：624,445 B，`E33B59F2EC361D5C5798A84029E18C6E43443DD471E3F87EFE19855CCAE32F4E`
- 本轮独立目录：`D:\iT\dsh-recall-readonly-round7-patch-20261203`

## 2. 问题根因

第六轮 `act()` 在 `forget/clear/consolidate` 成功后：

```js
var loaded = await load();
if (loaded === false) { ... }
return;
```

但 `load()` 内部如果 `requestHubSnapshot()` 返回 `false`，只会把 `hubSnapshotState` 设为 `error`，随后正常 resolve；因此 `loaded !== false`，`act()` 继续返回，调用方会误显示“整理结束，可查看反思与来源”。

## 3. 修复

### 3.1 固定操作 key

在 API 调用前记录：

```js
var operationKey = hubSelection;
```

写操作请求使用 `key: operationKey`。API 返回后、`load()` 返回后各校验一次 `hubSelection === operationKey`；切换对话后旧操作直接返回 `false`，不改新 key 状态、不提示成功。

### 3.2 写后明确成功判定

在 memory-hub 操作路径内新增：

```js
var loaded = await load();
var operationKeys = (featureData?.knownChats || [])
  .filter(k => /^(private|group):\d+$/.test(k));

if (!operationKeys.length || !hubSelection) {
  // 空状态，不误报成功
  throw new Error('暂无可查看的对话记忆');
}

if (loaded === false ||
    hubSnapshotState !== 'ready' ||
    hubSnapshotReadyKey !== operationKey ||
    !hubPreview) {
  // error；清 preview；保留重试按钮
  throw new Error('最新记忆快照读取失败，请重试');
}
```

只有全部满足才继续。

### 3.3 成功提示

成功提示收口在 `act()`：

| action | toast |
|---|---|
| `forget` | 已停止召回这条记忆 |
| `clear` | 已停止召回本对话的已有记忆 |
| `consolidate` | 整理结束，可查看反思与来源 |

`hubConsolidate` 的点击处理器移除了原来的重复成功 toast，避免双提示。

### 3.4 失败行为

- `hubSnapshotState='error'`
- `hubPreview=null`
- `hubSnapshotReadyKey=''`
- `hubSnapshotRequestKey=''`
- 最终渲染“最新记忆快照读取失败，请重试”+ 重试按钮
- 抛出错误；点击处理器 `catch` 用失败信息 toast
- 不出现任何成功提示

### 3.5 空状态

`knownChats` 为空时：

- `hubSnapshotState='idle'`
- 清空 preview / readyKey / requestKey
- 渲染“暂无可查看的对话记忆”
- 抛出“暂无可查看的对话记忆”，不提示成功

### 3.6 未改全局 load()

`load()` 函数体、返回 `false` 的条件、其他页面调用方式均未修改。成功判定只加在 `act()` 的 memory-hub 写操作分支。

### 3.7 竞态

- `hubSnapshotSeq` 与 `key` 双重校验保持不变；
- 新增 `operationKey` 校验，旧写操作晚到不覆盖新 key 的 `ready/error` 或 toast。

## 4. 修改范围

| 文件 | 结果 |
|---|---|
| `console.html` | 唯一生产代码修改 |
| `index.js` | 未修改，哈希不变 |
| `evidence/local-persona-state.js` | 未修改，哈希不变 |
| `evidence/life-memory.js` | 未修改 |
| `evidence/life-execution.js` | 未修改 |
| `evidence/context-demand.js` | 未修改 |

## 5. 结论

`forget/clear/consolidate` 后端操作成功之后，只有当前 `hubSelection` 对应的显式 snapshot 真正成功，且 `ready + readyKey + preview` 全部匹配，才提示成功。snapshot 失败、空 key、切换 key 均不会误报。
