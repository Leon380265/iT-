# PATCH_IMPLEMENTATION_REPORT

## 目标

第八轮修复 `GET /im-bridge/features` 失败时被 `sharedMemoryMarkup()` 误判成空列表的问题。要求严格区分：

- `featureData` 有效且 `knownChats` 为空：正常 idle 空状态；
- `featureData=null`：error、失败文案、重试按钮，不显示空列表和旧 facts；
- 写操作后 features 失败：不提示成功；
- 重试重新执行 `load()`，再按有效 key 请求显式 snapshot。

## 修改文件

| 文件 | 类型 | 修改 |
|---|---|---|
| `console.html` | 生产源码 | `sharedMemoryMarkup()`、`requestHubSnapshot()`、`act()` 写后判定、新增 `retrySharedMemory()`、按钮绑定 |
| `tests/run-tests.mjs` | 测试 | harness 动态 features/knownChats；新增 R8-01～R8-12；修订 R6-16 |
| `tests/check-console-script.mjs` | 测试辅助 | 从硬编码第六轮路径改为当前包 `console.html` |
| `tests/export-matrices.py` | 测试辅助 | 第八轮路径与矩阵 |
| `tests/make-diff-hashes.py` | 测试辅助 | 第七轮→第八轮 diff/哈希 |
| `tests/make-manifest.py` | 测试辅助 | 第八轮清单 |
| `tests/security_scan.py` | 测试辅助 | 第八轮敏感扫描 |

`index.js`、`local-persona-state.js`、`life-memory.js`、`life-execution.js`、`context-demand.js` 均未改。

## 关键实现

### 1. sharedMemoryMarkup 先判定 featureData

```js
if (!featureData || typeof featureData !== 'object') {
  hubPreview = null;
  hubSnapshotReadyKey = '';
  hubSnapshotRequestKey = '';
  ...
}
```

- loading 时显示“正在重新读取对话列表…”
- error 时显示“对话记忆列表读取失败，请重试”和 `hubFeaturesRetry`
- 该分支在 `knownChats` 计算之前

### 2. act 写后检查

```js
var loaded = await load();
if (hubSelection !== operationKey) return false;
if (!featureData || typeof featureData !== 'object') {
  ... error ...
  throw new Error('最新记忆快照读取失败，请重试');
}
var operationKeys = ...
if (!operationKeys.length || !hubSelection) { ... idle ... }
```

- features 不可用不进入 idle
- 只有有效空列表才 idle
- 成功 toast 仍只在 ready + readyKey + preview 全通过后发出

### 3. retrySharedMemory

真实函数路径：

1. `++hubSnapshotSeq` 使旧 snapshot 失效
2. 清空 preview/ready/request，置 loading
3. `await load()` 重新获取 features
4. features 不可用 → error + throw
5. knownChats 为空 → idle
6. 选有效 key；必要时显式 `requestHubSnapshot()`
7. 仍失败 → error + throw

`hubFeaturesRetry` 按钮绑定此函数；`hubSnapshotRetry` 仍绑定 `act('snapshot')`。

### 4. requestHubSnapshot 的 features 校验

snapshot API 返回、seq/key 校验后，若 `featureData` 不可用：

- 清空 preview/ready/request
- 置 error
- 返回 false

防止 features 故障后的旧 snapshot 晚到改写 `ready`。

### 5. load() 未改语义

`load()` 函数体、返回值、其他页面调用方式未修改。所有新判定位于 memory-hub 相关 render/act/retry 路径。

## 风险

- `featureData=null` 时 `sharedMemoryMarkup` 提前返回，不再渲染 `hubScope` 选择器；重试成功后由 `load()` 重新选择有效 key。
- `retrySharedMemory` 可能先由 `load()` 请求一次 snapshot；若仍未 ready，会再补一次，最多两次。
- 测试为源码抽取 + mock API/DOM，不是浏览器 E2E。

## 结论

接口故障与真实空列表已分离；写后 features 失败不再误提示成功；重试可从 error 恢复到 ready 或 idle。
