# 第八轮 features 故障与真实空列表区分专项报告

## 1. 问题

第七轮 `GET /im-bridge/features` 失败时：

- `load()` 把 `featureData=null`
- `hubSnapshotState='error'`
- 但 `sharedMemoryMarkup()` 先计算 `(featureData?.knownChats||[])`，得到空数组
- 空数组分支先于 error 分支返回“暂无可查看的对话记忆”
- `act()` 写操作后同样把 `featureData?.knownChats||[]` 当成真空列表，可能重新置 `idle`

结果：接口故障被伪装成正常空列表，错误提示和重试按钮消失。

## 2. 修复

### 2.1 渲染先判定 features

`sharedMemoryMarkup()` 开头先判断：

```js
if (!featureData || typeof featureData !== 'object') { ... }
```

- `hubPreview=null`
- `hubSnapshotReadyKey=''`
- `hubSnapshotRequestKey=''`
- 重试进行中，`hubSnapshotState==='loading'` → 显示“正在重新读取对话列表…”
- 否则 `hubSnapshotState='error'` → 显示“对话记忆列表读取失败，请重试”+ `hubFeaturesRetry` 按钮

这时不计算、不使用 `knownChats`，不再走空列表分支。

### 2.2 写操作后区分 features

`act()` 的 `forget/clear/consolidate` 成功后：

```js
var loaded = await load();
if (hubSelection !== operationKey) return false;
if (!featureData || typeof featureData !== 'object') { ... error ... throw; }
var operationKeys = ...
if (!operationKeys.length || !hubSelection) { ... idle ... }
```

features 不可用时：

- `hubSnapshotState='error'`
- 清空 preview / readyKey / requestKey
- 显示失败与重试入口
- 抛“最新记忆快照读取失败，请重试”
- 绝不再设 `idle`

只有 features 有效且过滤后的 `knownChats` 确实为空，才进入 idle 空状态。

### 2.3 重试路径

新增真实函数 `retrySharedMemory()`：

1. 清空旧 preview/ready/request，置 `loading`，`renderPane()`。
2. `++hubSnapshotSeq`，使旧 snapshot 失效。
3. `await load()`，重新获取 features。
4. `loaded===false` 或 `featureData` 不可用 → `error`，抛“对话记忆列表读取失败，请重试”。
5. features 有效但 `knownChats` 为空 → `idle` 空状态，返回 true。
6. 有效 key 中选择当前 `hubSelection`；若无效则取首个 key。
7. `load()` 若未完成显式 snapshot，或状态不是 `ready` / readyKey 不匹配 / preview 为空，则再 `requestHubSnapshot(hubSelection)`。
8. 仍失败 → 保持 `error` + 重试入口，抛“最新记忆快照读取失败，请重试”。
9. 成功 → `ready`。

`hubFeaturesRetry` 按钮绑定该函数；原有 snapshot 失败按钮 `hubSnapshotRetry` 保持 `act('snapshot')`。

### 2.4 防止旧 snapshot 回写

`requestHubSnapshot()` 在 API 返回并完成 seq/key 校验后，再次检查 `featureData` 是否有效；无效则清空 preview/ready/request，置 `error`，返回 false，避免 features 故障后旧 snapshot 晚到把状态改回 `ready`。

## 3. 保留

- 第七轮 `operationKey` 固定
- API 返回后、`load()` 返回后的 key 校验
- `ready + readyKey + preview` 成功判定
- `hubSnapshotSeq + key` 双重校验
- `consolidate` 不重复 toast
- R7 换装分类、schedule 只读、`history=[]` 等既有功能

## 4. 边界

- 只改 `console.html` 生产代码
- `load()` 的返回值和其他页面语义未改
- 未改 `index.js`、`local-persona-state.js`、认证/后端记忆逻辑
- 未部署、未启停生产、未读写真实记忆

## 5. 测试结论

90/90 PASS。新增 R8-01～R8-12 覆盖 features 失败、三种写后失败、重试恢复、空列表、旧 facts、快速切换和重试仍失败。详细见 `PATCH_TEST_REPORT.md` 与 `R8_FEATURE_FAIL_CLOSED_TEST_MATRIX.csv`。
