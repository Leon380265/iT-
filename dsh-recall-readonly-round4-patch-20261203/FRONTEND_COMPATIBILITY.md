# R6 前端兼容修复说明

## 1. 原缺口

第三轮 `console.html` 的 `act()`：

```js
async function act(action,extra){
  var r=await api('POST','/im-bridge/features/memory-hub',
    Object.assign({action,key:hubSelection},extra||{}));
  hubPreview=r.memoryHub;
  if(action==='search')hubSearchResult=r.result?.text||'未找到相关来源';
  renderPane();
}
```

新的 memory-hub 响应中：

- `search` 返回 `{ok,result}`，没有 `memoryHub`；
- `consolidate` 返回 `{ok,result}`；
- `forget` / `clear` 返回 `{ok,result:{changed:true}}`；
- 只有 `snapshot` 返回 `memoryHub`。

因此旧 `act()` 在写操作后把 `hubPreview` 设为 `undefined`，`renderPane()` 回退到旧的 `featureData.memoryHub`，继续显示操作前的事实；`search` 也会回退旧预览。

## 2. 实际 `load()` 行为核对

`console.html` 约 L783-L811：

```js
function load() {
  return Promise.all([
    api('GET', '/im-bridge/settings'),
    ...
    api('GET', '/im-bridge/features').catch(function () { return null; }),
    ...
  ]).then(async function (r) {
    ...
    featureData = r[7];
    ...
    hubPreview=null;hubSearchResult='';
    if(hubSelection)try{
      hubPreview=(await api('POST','/im-bridge/features/memory-hub',
        {key:hubSelection,action:'snapshot'})).memoryHub;
    }catch{};
    lastSnapshotAt = Date.now();
    renderPill(); renderPane();
  }).catch(...);
}
```

结论：

- `load()` 会重新赋值 `featureData`，并重新请求显式 snapshot；
- 成功时用最新 snapshot 覆盖 `hubPreview`；
- snapshot 请求失败会被内部 `catch{}` 吞掉，`hubPreview` 保持 `null`；随后 `renderPane()` 会回退到 `featureData.memoryHub` 旧快照。

## 3. 第四轮 `act()`

第四轮只修改 `bindSharedMemory()` 内的 `act()`：

- `search`：更新 `hubSearchResult`，不覆盖 `hubPreview`；
- `snapshot`：写入 `hubPreview` 并渲染；
- `forget` / `clear` / `consolidate`：`await load()`，重新读取 features 与 snapshot；
- `load()` 返回 `false`，或仍有 `hubSelection` 但 `hubPreview` 为空时，抛出“最新记忆快照刷新失败，未更新界面”。

最后一条是对施工单示例的最小增补，用于满足“snapshot 刷新失败时，不得静默把旧快照当作最新结果”；仍只改 `act()`，未改 `load()`、`sharedMemoryMarkup()` 或其他区域。

## 4. 仍然存在的 UI 细节

`load()` 的 snapshot catch 发生在 `load()` 内部，`act()` 只能在 `load()` 返回后抛错。因此失败时：

1. `load()` 先执行一次 `renderPane()`，此时 `hubPreview=null`，`sharedMemoryMarkup()` 会回退旧 `featureData.memoryHub`；
2. `act()` 随后抛错，事件处理器 `toast(e.message)` 显示失败。

这不是静默接受旧快照，但会有一次旧内容渲染。彻底消除该瞬时回退需要修改 `load()` 或 `sharedMemoryMarkup()`，超出本轮“只改 act()”的范围，未实施。

## 5. 测试证据

- R6-01：search 不覆盖 snapshot；
- R6-02：snapshot 更新 `hubPreview`；
- R6-03/04/05：三个写操作均触发真实 `load()`；
- R6-06：`load()` 后用新 `hubPreview`，不继续使用旧 facts；
- R6-07：snapshot 失败时 `act()` 抛错，不静默成功。

以上 7 项全部 PASS，详见 `R6_FRONTEND_TEST_MATRIX.csv` 与 `tests/results.json`。
