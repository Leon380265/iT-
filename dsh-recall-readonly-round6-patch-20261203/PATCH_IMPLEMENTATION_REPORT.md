# 第六轮 R6 旧快照回退与 R7 明确换装识别修复

## 1. 基线

- 第五轮固定提交：`3a1da0b774c570c42ac801e2b7c92ce7464d68f2`
- 第五轮 GitHub 目录：`dsh-recall-readonly-round5-patch-20261203`
- 本包目录：`D:\iT\dsh-recall-readonly-round6-patch-20261203`
- 本轮只基于第五轮固定文件施工，不修改生产、不部署、不启停服务、不访问真实记忆。

## 2. 修改文件

| 文件 | 修改前 | 修改后 | 说明 |
|---|---:|---:|---|
| `index.js` | 981,629 B | 981,561 B | 从 `featureSnapshot()` 移除完整 `memoryHub` 返回，显式 snapshot 端点保持不变 |
| `console.html` | 618,140 B | 624,445 B | R6 快照状态机、显式请求、序号/key 校验、空状态、error 重试 |
| `evidence/local-persona-state.js` | 5,223 B | 6,246 B | R7 明确换装命令分类器，收紧 `owner-request` |

`evidence/life-memory.js`、`evidence/life-execution.js`、`evidence/context-demand.js` 均未修改。

## 3. R6 实现

### 3.1 彻底移除 `featureData.memoryHub` 作为 facts 显示来源

- 前端检索 `featureData.memoryHub` / `featureData?.memoryHub` 为 **0 处**。
- 渲染 facts 的唯一来源是当前 selection 对应的显式 snapshot：`hubSnapshotState==='ready'` 且 `hubSnapshotReadyKey===hubSelection` 时才使用 `hubPreview`。
- `index.js` 的 `featureSnapshot()` 不再返回完整 `memoryHub`；`POST /im-bridge/features/memory-hub action=snapshot` 仍返回对应 key 的显式快照。

### 3.2 状态机

| 状态 | 进入条件 | 渲染行为 |
|---|---|---|
| `idle` | 无有效 key / 尚未选择 | 空状态或等待选择 |
| `loading` | 选中 key、请求已发起 | 只显示“正在读取最新记忆快照…”，不显示任何 facts |
| `ready` | 显式 snapshot 成功且 key 匹配 | 显示该 key 的 `hubPreview` |
| `error` | 显式 snapshot 失败 / 普通加载失败 | 显示“最新记忆快照读取失败，请重试”和重试按钮 |

### 3.3 无效 key 与 error

- 若 `hubSelection` 不在 `knownChats` 过滤后的 key 列表：改选首个有效 key，清空 `hubPreview`、`hubSnapshotReadyKey`、`hubSnapshotRequestKey`，进入 `loading`，并由绑定层发起显式 snapshot。
- 不再把 `error` 因无效 key 重置为 `idle`；有有效 key 时进入 `loading`，无有效 key 时显示空状态。
- `knownChats` 为空：显示“暂无可查看的对话记忆”，不渲染旧 preview、旧 `featureData.memoryHub` 或 error 文案。

### 3.4 快速切换竞态

`requestHubSnapshot(key)` 使用单调递增 `hubSnapshotSeq`，成功和失败都同时校验：

- `seq === hubSnapshotSeq`
- `key === hubSelection`

旧请求晚到时既不能写 `hubPreview`，也不能把新请求的 `ready/error` 覆盖掉。

## 4. R7 实现

### 4.1 分类顺序

新增 `explicitOutfitRequest(request)`，按以下顺序判断：

1. 空文本或含 `?` / `？`：拒绝。
2. 含假设词（如果/假如/假设/要是/万一/倘若/若你/若您）：拒绝。
3. 含否定词（不要/别/不想/不许/禁止/不用/无需/不必/不能/可别/别想）：拒绝。
4. 含疑问、评价、偏好、观看词（吗/呢/么/怎么样/怎么/如何/好不好/行不行/可不可以/会不会/要不要/是不是/对不对/觉得/认为/评价/适合/喜欢/爱/想看/看看你/看你/试试/能不能/能否）：拒绝。
5. 句首必须是明确换装动词 `换上/换成/穿上/改穿`，可带 0–3 个礼貌或时间前缀（请/麻烦/帮我/给我/现在/立刻/马上/快/赶紧）。
6. 动词后必须有“颜色 + 服装”对象；单独的“穿”不触发。

`sharedPersonaOutfit()` 只做：

```js
const explicit = owner ? explicitOutfitRequest(request) : '';
```

其余门控保持：

- 只有私聊号主 `owner` 才可能写盘；
- 只有 `source==='owner-request'` 才持久化；
- `schedule` 只读，不写盘；
- `index.js` 调用仍传 `history:[]`，不从模型出站回复建立服装状态。

## 5. 测试

- 71 total / 71 PASS / 0 FAIL。
- R6：28 项（第五轮保留 16 + 第六轮新增 12）。
- R7：38 项（第五轮保留 24 + 第六轮新增 14）。
- 回归：5 项。
- R7 新增用例全部通过 `contextTopicsFor()` 真实函数路径；命中 `outfit` 后调用抽取的真实 `localCurrentPersonaState` 路径。
- R6 新增用例检查最终渲染 HTML，不只检查内部变量。

## 6. 边界与未做事项

- 未修改生产 `D:\iT\dsh-im-bridge`、`D:\iT\dsh-home\im-bridge\settings.json`。
- 未部署、未启停服务。
- 未读取/写入真实 `memory-hub`、`features.json`、人格数据。
- 未修改 R6 connection 认证、`requestRejection`。
- 未恢复 `schedule` 持久化。
- 未恢复模型出站历史参与服装状态推断。
- 未自行扩大修改范围；所有新增文件位于 `D:\iT\dsh-recall-readonly-round6-patch-20261203`。
