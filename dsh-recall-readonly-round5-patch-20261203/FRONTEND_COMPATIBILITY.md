# R6 前端快照状态兼容说明

## 1. 改动边界

只改 `console.html` 的共享记忆面板渲染状态，不改后端 API、快照字段、认证方式和记忆数据结构。

涉及位置：

- `hubSnapshotState` 全局状态；
- `load()` 的快照拉取状态；
- `sharedMemoryMarkup()` 的最终渲染分支；
- `act('snapshot')` 与写操作成功后的刷新；
- error 状态的“重试”按钮。

## 2. 状态机

| 状态 | 进入条件 | 最终渲染 | 是否允许旧 `featureData.memoryHub` |
|---|---|---|---|
| `idle` | 尚未选对话，或无有效选择 | 保留原有“未选择/未开启记忆”的空状态 | 仅无选择时走既有空状态；不把它当作最新快照 |
| `loading` | 普通加载、切换对话、snapshot 请求、forget/clear/consolidate 成功后刷新 | 显示“正在读取最新记忆快照…” | **否** |
| `ready` | snapshot 请求成功且返回 `memoryHub` | 只渲染新的 `hubPreview` | 以 `hubPreview` 为准；不再优先旧 `featureData.memoryHub` |
| `error` | snapshot 请求失败、普通整体加载失败、刷新失败 | 显示“最新记忆快照读取失败，请重试”与“重试”按钮 | **否** |

## 3. 关键行为

1. **请求前进入 loading**：`act('snapshot')` 在发请求前清空 `hubPreview` 并渲染 loading；写操作在收到成功响应后进入 loading，再调用 `load()`。
2. **成功才设置新快照**：只有 `snapshot` 返回有效 `memoryHub` 才设置 `hubPreview` 并标 `ready`。
3. **失败不回退**：`load()` 捕获 snapshot 失败后设置 `error`，`sharedMemoryMarkup()` 在 error 分支直接返回错误文案，不读取 `featureData.memoryHub`。
4. **整体加载失败也 fail-closed**：`/im-bridge/features` 失败后 `featureData` 为空时也标记 `error`，不显示上次 facts。
5. **重试**：error 面板提供 `hubSnapshotRetry`，点击重新执行 `act('snapshot')`；成功后回到 `ready`。
6. **切换对话不串 snapshot**：切换范围后 `act('snapshot')` 先 loading，成功后再替换 `hubPreview`；旧的 facts 不会在新对话选择下保留。

## 4. 兼容性

- 后端响应结构不变：仍使用 `/im-bridge/features/memory-hub` 的 `action:'snapshot'`。
- 普通页面加载行为保留：没有选择对话时仍显示既有空状态，不报错。
- 搜索仍只更新 `hubSearchResult`，不改 `hubPreview` 或快照状态。
- 写操作仍调用原 `load()` 重新拉取 features 与 snapshot，不新增后端接口。

## 5. 验证入口

- `R6-01` 至 `R6-07`：第四轮原有 7 项。
- `R6-08` 至 `R6-16`：第五轮新增 9 项，全部检查最终渲染内容。
- 重点用例：`R6-09` 普通加载失败、`R6-10` error 状态旧 preview 存在、`R6-11/12/13` 三类写操作失败、`R6-14` 失败后重试成功、`R6-15` 切换对话、`R6-16` 整体加载失败。
