# 第九轮实现报告

## 基线

- 固定提交：`61476a6e48226917f5a1b0ddcc8be8cd6fb215b2`
- 来源目录：`dsh-recall-readonly-round8-patch-20261203`
- 沙盒：`D:\iT\dsh-recall-readonly-round9-patch-20261203`
- 生产源码修改范围：仅 `console.html`

## 唯一结构校验函数

在 `console.html` 的 `function load()` 正上方插入 `getValidHubKeys(value)`，返回三态：

| 返回值 | 含义 | 调用方行为 |
|---|---|---|
| `null` | 响应不是对象 / 是数组 / `knownChats` 不是数组 / 成员不全是字符串 | 一律 error |
| `[]` | 结构有效，但没有可查看对话 | 正常 idle 空状态 |
| 非空数组 | 结构有效且过滤后有 key | 可请求显式 snapshot |

函数文本按龙娘给定代码原样写入，未用 `|| []` 兜底。

## 五条接入路径

| 路径 | 位置（约） | 改动 |
|---|---:|---|
| `load()` | L811 | 用 `loadKeys=getValidHubKeys(featureData)`；`null` 清 preview/ready/request 并 error；`[]` 清状态并 idle |
| `requestHubSnapshot()` | L2945 | 整体按给定代码替换；请求前校验结构 + key，响应后再次校验；失败清空并 error |
| `sharedMemoryMarkup()` | L2993 | 开头改为 `var keys=getValidHubKeys(featureData); if(keys===null)`；删除旧 `|| []` 行 |
| `bindSharedMemory().act()` | L3056 | 写操作后改为 `operationKeys=getValidHubKeys()`；`null` 先抛错，再判断真空列表 |
| `retrySharedMemory()` | L3105 | 改为 `keys=getValidHubKeys()`；`null` 保持 error；`[]` 才 idle；后续显式 snapshot 判定保留 |

## 关键保护

- `requestHubSnapshot()` 每次 `++hubSnapshotSeq`，响应后校验 `seq` 与当前 `hubSelection`。
- 请求前 `initialKeys===null || !includes(key)` 直接抛错。
- 响应后 `currentKeys===null || !includes(key)` 再次抛错，旧 snapshot 晚到不能把 error 覆盖成 ready。
- 任何失败统一清空 `hubPreview`、`hubSnapshotReadyKey`、`hubSnapshotRequestKey`。
- 写操作成功 toast 仍放在 `loaded===false || state!=='ready' || readyKey!==operationKey || !hubPreview` 判定之后。

## 未改动

- `load()` 的 `Promise.all`、`catch`、返回语义和其他页面加载逻辑未改。
- `index.js`、`local-persona-state.js`、认证、后端记忆逻辑未改。
- 生产文件、服务状态未改。
