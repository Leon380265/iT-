# R9 features 响应结构校验专项报告

## 问题边界

第八轮把 `featureData=null` 与有效空列表分开了，但仍有两个结构盲区：

1. `featureData` 是对象但 `knownChats` 缺失、为 `null`、为字符串、含非字符串成员时，旧代码仍可能用 `(knownChats||[])` 得到空数组，误进 idle。
2. `featureData` 顶层直接返回数组时，旧代码只判断 `typeof === 'object'`，也可能继续当有效响应。

## 唯一判据

新增 `getValidHubKeys(value)`，三态返回：

| 返回值 | 条件 | 后续 |
|---|---|---|
| `null` | 非对象 / 数组 / `knownChats` 非数组 / 成员非全字符串 | error |
| `[]` | 结构有效，过滤后无可查看 key | idle |
| 非空数组 | 结构有效且有 key | snapshot |

## 五条路径接入

- `load()`：无效结构直接 error，不再把 `null` 转空数组。
- `requestHubSnapshot()`：请求前校验，响应后二次校验；旧 snapshot 晚到不能改 ready。
- `sharedMemoryMarkup()`：先取三态 keys，`null` 才进入错误分支。
- `bindSharedMemory().act()`：写操作后无效结构先抛错，成功 toast 不提前。
- `retrySharedMemory()`：无效结构保持 error，有效空数组才 idle。

## 关键安全属性

- 无效结构下不显示旧 facts。
- 无效结构下不显示“暂无可查看的对话记忆”。
- 无效结构下始终显示 `hubFeaturesRetry`。
- 写操作后 features 结构异常不提示成功。
- 结构恢复后必须重新 `load()` 并请求显式 snapshot。
- features 在 snapshot 期间失效，晚到响应被拒绝。

## 验证

- R9-01～R9-13 全部 PASS。
- 前八轮 90 项全部保留并通过。
- 总计 103/103 PASS。
- 三次运行均 exit 0。
- console 3 个 script 块、481,089 字符语法通过。
- 相关路径中 `(featureData?.knownChats||[])` 与 `(featureData.knownChats||[])` 已消失；非本轮路径 `companionPanelKey()` 保留原样，未改。
