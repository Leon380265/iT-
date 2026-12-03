# R6 旧快照回退修复报告

## 1. 问题

第五轮前端仍存在三处风险：

1. `sharedMemoryMarkup()` 在 `hubSelection` 不在 `knownChats` 时，会用 `featureData?.memoryHub?.meta?.key` 选 key，并可能把 `error` 重置为 `idle`。
2. `hubSnapshotState==='idle'` 时仍允许 `hubPreview || featureData?.memoryHub` 作为 facts 来源。
3. `act()`/`load()` 没有请求序号与 key 校验，快速切换时旧请求晚到可能覆盖新结果。

## 2. 修复

### 2.1 删除旧 facts 来源

前端 `featureData.memoryHub` / `featureData?.memoryHub` 引用数：**0**。

facts 显示条件改为：

```js
hubSnapshotState === 'ready' && hubSnapshotReadyKey === hubSelection
```

否则一律不渲染 facts。

### 2.2 无效 key

`sharedMemoryMarkup()` 中：

- `hubSelection` 不在过滤后的 `keys`：直接选 `keys[0]`；
- 清 `hubPreview`、`hubSnapshotReadyKey`、`hubSnapshotRequestKey`；
- 有 key → `loading`，由 `bindSharedMemory()` 发起 `requestHubSnapshot()`；
- 无 key → 空状态，不显示旧 facts；
- 不再使用 `featureData.memoryHub.meta.key`，不再把 `error` 因无效 key 改回 `idle`。

### 2.3 显式 snapshot

`requestHubSnapshot(key)`：

- 无 key 直接返回 `false`；
- 进入 `loading`，清空 preview；
- 发起 `POST /im-bridge/features/memory-hub { key, action:'snapshot' }`；
- 成功后设置 `hubPreview`、`hubSnapshotReadyKey=key`、`ready`；
- 失败清空 preview、readyKey，进入 `error`；
- 失败后由页面上的“重试”按钮再次调用，重试对象是当前有效 `hubSelection`。

### 2.4 快速切换

`hubSnapshotSeq` 单调递增；成功/失败都检查：

```js
seq === hubSnapshotSeq && key === hubSelection
```

旧 A 请求晚到：直接返回 `false`，不写 preview，不 render，不覆盖 B 的 `ready/error`。

### 2.5 后端完整快照

`featureSnapshot()` 中删除：

```js
memoryHub: memoryHub?.snapshot(hubMeta(panelOperationKey(''))) || null
```

显式端点 `POST /im-bridge/features/memory-hub action=snapshot` 保持不变。依据：前端已无任何 `featureData.memoryHub` 依赖，删除可避免普通 `/features` 响应携带旧 facts。

## 3. 状态迁移

| 当前 | 事件 | 下一状态 |
|---|---|---|
| `idle` | 有有效 key | `loading` → 显式请求 |
| `idle` | 无有效 key | 空状态 |
| `loading` | snapshot 成功且 key 匹配 | `ready` |
| `loading` | snapshot 失败且 key 匹配 | `error` |
| `loading` | 旧请求返回但 seq/key 不匹配 | 保持当前状态 |
| `ready` | selection 失效 | `loading`（新 key） |
| `error` | selection 失效且有有效 key | `loading`（新 key），不回 `idle` |
| `error` | 无有效 key | 空状态 |
| `error` | 点击重试且成功 | `ready` |

## 4. 测试证据

`R6_FRONTEND_TEST_MATRIX.csv` 共 28 行，其中第六轮新增 12 类：

- R6-17 初始空 selection 无有效 key：空状态
- R6-18 初始空 selection 有有效 key：显式 snapshot
- R6-19 初始 snapshot 失败：error
- R6-20 旧 `featureData.memoryHub` 不作为 facts 来源
- R6-21 error 下 selection 失效：新 key + loading
- R6-22 `knownChats` 为空：空状态
- R6-23 A→B：只显示 B
- R6-24 A 慢响应晚于 B：旧响应不覆盖
- R6-25 B 失败：error，不串 A
- R6-26 B 重试成功
- R6-27 forget/clear/consolidate 刷新失败
- R6-28 无有效 key：空状态优先于 error

全部 28 项 PASS，且断言最终渲染 HTML。
