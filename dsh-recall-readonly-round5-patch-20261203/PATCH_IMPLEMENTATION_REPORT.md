# R6 + R7 第五轮沙盒修订实施报告

## 1. 任务与边界

本轮以第四轮固定提交 `3a2153baa2dacf125cd8f3d97c91a290fc6138d7` 为唯一基线，在独立目录 `D:\iT\dsh-recall-readonly-round5-patch-20261203` 只处理两项：

1. R6：快照刷新失败时，彻底阻止旧 facts 被当作最新结果显示；
2. R7：核实 `lifeScene()` 的 `scene.outfit` 来源，判断 `schedule` 是否仍具备持久化资格。

未修改生产目录，未启动/停止/重启生产服务，未访问真实记忆正文或 `features.json`，未修改 R6 认证方案，六个开关保持默认 false。

## 2. 基线核对

| 文件 | 第四轮固定值 | 第五轮起始值 | 结果 |
|---|---|---|---|
| `index.js` | 981,559 B / `2C3CDA496D44B507B2EA51CF83CCB994E58ECD98F46AC77927C6636C097ABDA3` | 同左 | 一致 |
| `console.html` | 616,550 B / `C1ADF06BBA09468E0D8617E8B87A7E93E263A6D635C07789A5E99A2E79FE7F3A` | 同左 | 一致 |
| `evidence/local-persona-state.js` | 5,223 B / `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67` | 同左 | 一致 |
| 生产 `index.js` | 978,578 B / `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` | 同左 | 未改 |
| 生产 `console.html` | 615,903 B / `EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126` | 同左 | 未改 |
| 生产 `life-memory.js` | 55,843 B / `17242E2F5397E49378A9A8947ACAF6CE06CF0F1A035925AFF82679A200FFDFAA` | 同左 | 只读复制 |
| 生产 `life-execution.js` | 24,124 B / `7E14075A9DC8A244A07E20F54F470A84B387B8886A9563E09DAC076BBAC03CFB` | 同左 | 只读复制 |

## 3. R6 实施内容

### 3.1 增加明确快照状态

`console.html` 增加 `hubSnapshotState`，状态为 `idle / loading / ready / error`。

| 状态 | 行为 |
|---|---|
| `idle` | 无选择/未加载，保留既有空状态 |
| `loading` | 显示“正在读取最新记忆快照…”；不显示旧 facts |
| `ready` | 仅使用新的 `hubPreview` |
| `error` | 显示“最新记忆快照读取失败，请重试”；不回退 `featureData.memoryHub` |

### 3.2 `load()` 修订

`load()` 在拉取 features 后：

- `featureData` 为空：直接进入 `error`，不显示旧 facts；
- 有选择：进入 `loading`，请求 snapshot；
- snapshot 成功且返回 `memoryHub`：写入 `hubPreview`，进入 `ready`；
- snapshot 失败：清空 `hubPreview`，进入 `error`；
- 普通整体加载失败且已有 `data`：进入 `error` 并重渲染，不再把旧快照当作最新结果。

### 3.3 `sharedMemoryMarkup()` 修订

- `loading` 分支在 facts 渲染前直接返回 loading 文案；
- `error` 分支直接返回错误文案与重试按钮；
- `ready` 只使用 `hubPreview`；
- `idle` 才允许既有的空状态/初始展示路径；
- error 状态不读取 `featureData.memoryHub`。

### 3.4 `act()` 修订

- `snapshot`：请求前进入 `loading` 并清空 `hubPreview`；成功才进入 `ready`；失败进入 `error` 并抛出可提示错误。
- `forget / clear / consolidate`：写操作成功后进入 `loading`，再调用 `load()`；刷新失败进入 `error`，不保留旧 facts。
- `search`：仍只更新 `hubSearchResult`，不影响快照状态。
- error 面板新增 `hubSnapshotRetry`，可重新拉取 snapshot。

后端接口、字段与认证方式未改。

## 4. R7 核实与决策

完整证据见 `R7_SCHEDULE_PROVENANCE_REPORT.md`。

核心证据：

- `life-memory.js` L425-L433：`plannedScene()` 返回 `planned:true, actual:false`，`outfit` 来自计划 slot 的 `active.outfit`；
- L435-L440：`lifeScene()` 在没有运行中 `doc.activity` 时直接 `return planned`；
- L423：`lifeHint()` 把 `actual:true` 解释为“我已选择开始”，并明确“开始不等于完成，实际结果以工具证据为准”；
- L300：模型规划 prompt 直接生成 `outfit:"衣着与颜色"`；
- L459-L465：`applyUserRequest()` 的 `outfit` 来自 patch/上一段/默认文案，非 plan 模式才写 `actual:true` 的运行活动；
- L472-L480：`ensurePhotoScene()` 让模型补全 `outfit` 并写回 slot；
- `life-execution.js` L92-L97：完成需要 substantive evidence；L169：无真实结果标 `incomplete`。

结论：**不能证明 `lifeScene().outfit` 只来自可靠实际场景**。`actual:true` 只到“已开始/运行”，没有完成证据与 outfit 绑定；`lifeScene()` 还会回退到 `actual:false` 的计划场景。

因此 `index.js` 持久化门控改为：

```js
const persistableSource = value?.source==='owner-request';
```

- `owner-request`：保留写盘；
- `schedule`：只读上下文，不再写盘；
- 其他来源：继续不写盘。

## 5. 修改后指纹

| 文件 | 字节数 | SHA256 |
|---|---:|---|
| `index.js` | 981,629 | `4C583ED7388B7E2CF694E9B5CBA9F03E3BB4B15793B650BDDB30C668DB43AF48` |
| `console.html` | 618,140 | `A2EB5463DB44EB8DF9260D74D96B6A399D5190DF6C6DFD29C434E2D06A4CD8E6` |
| `evidence/local-persona-state.js` | 5,223 | `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67` |
| `evidence/life-memory.js` | 55,843 | `17242E2F5397E49378A9A8947ACAF6CE06CF0F1A035925AFF82679A200FFDFAA` |
| `evidence/life-execution.js` | 24,124 | `7E14075A9DC8A244A07E20F54F470A84B387B8886A9563E09DAC076BBAC03CFB` |

生产文件哈希未变化，见 `SOURCE_HASHES_AFTER.csv` 与 `SECURITY_SCAN.txt`。

## 6. 测试结果

第五轮测试：**45 total / 45 PASS / 0 FAIL**，`exit=0`，`stderr=0 B`。

| 套件 | 数量 | 说明 |
|---|---:|---|
| R6 前端 | 16 | 7 项第四轮保留 + 9 项第五轮最终渲染新增 |
| R7 服装 | 24 | 17 项第四轮保留 + 4 项 schedule 来源 + 3 项纯函数 |
| 回归 | 5 | 子 Agent、号主写盘、schedule 只读、语法、生产指纹 |

测试类型：

- 真实纯函数直接调用：3；
- 真实 `index.js` 抽取：22；
- 真实 `console.html` 抽取：16；
- 结构/指纹：4；
- 真实宿主集成：0（本轮明确不启动生产宿主）。

## 7. 已知限制

- 本轮没有部署，没有运行真实宿主集成测试；R6 验证为真实前端函数抽取 + 模拟 API，不是浏览器端到端。
- 本轮不恢复 schedule 写盘；如未来要恢复，需先满足 `R7_SCHEDULE_PROVENANCE_REPORT.md` 第 6 节的四个条件。
- 生产 `index.js`、`console.html` 未被替换；第五轮文件只是审查候选。

## 8. 结论

R6 已把“刷新失败”从“静默显示旧 facts”改为“显式 error + 禁止旧 facts 回退”；R7 已按证据关闭 schedule 持久化，只保留只读上下文和 `owner-request` 写盘。两项修改均限定在第五轮沙盒目录内。
