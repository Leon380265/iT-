# 前端兼容性检查：memory-hub forget / clear / consolidate

**检查对象：** `D:\iT\dsh-im-bridge\console.html`（只读，未修改）  
**结论：存在兼容性缺口。** `forget` / `clear` / `consolidate` 后面板不会主动刷新 snapshot，会短暂显示操作前的旧事实。`search` 按施工单只返回检索结果，不需要 snapshot。

## 1. 现状

控制台 `act()` 约 L2922：

```js
async function act(action,extra){
  var r=await api('POST','/im-bridge/features/memory-hub',
    Object.assign({action,key:hubSelection},extra||{}));
  hubPreview=r.memoryHub;
  if(action==='search')hubSearchResult=r.result?.text||'未找到相关来源';
  renderPane();
}
```

`forget` / `clear` 绑定在 L2926-L2927：

```js
if($('hubClear'))$('hubClear').onclick=async()=>{...act('clear')...};
document.querySelectorAll('[data-hub-forget]').forEach(b=>{
  b.onclick=()=>act('forget',{id:b.dataset.hubForget})...;
});
```

新后端响应：

```json
{"ok":true,"result":{"changed":true}}
```

没有 `memoryHub` 字段，因此：

1. `hubPreview=r.memoryHub` → `undefined`；
2. `renderPane()` 用 `m=hubPreview||featureData?.memoryHub`；
3. `featureData.memoryHub` 仍是操作前的旧快照；
4. 没有调用 `load()`，也不会重新取 snapshot。

结果：停止召回（forget）、清空（clear）或整理（consolidate）后，面板可能继续列出操作前的旧事实，直到用户手动切换/刷新页面。

## 2. 建议补丁（待龙娘授权后改 UI）

在 `console.html` 的 `act()` 中，对会改变 facts 的动作显式取一次已认证 snapshot：

```js
async function act(action,extra){
  var r=await api('POST','/im-bridge/features/memory-hub',
    Object.assign({action,key:hubSelection},extra||{}));
  if(action==='forget'||action==='clear'||action==='consolidate'){
    var snap=await api('POST','/im-bridge/features/memory-hub',
      {action:'snapshot',key:hubSelection});
    hubPreview=snap.memoryHub;
  }else{
    hubPreview=r.memoryHub;
  }
  if(action==='search')hubSearchResult=r.result?.text||'未找到相关来源';
  renderPane();
}
```

这样：

- 不把完整 snapshot 塞回 `search` 响应；
- 不改变 `snapshot` 的显式 `action:'snapshot'` 契约；
- forget/clear/consolidate 后立即拿到新 snapshot；
- 仍然受同一套 Web 认证保护。

## 3. 为什么本轮不改

施工单第 12 节明确“不擅自修改其他插件或 UI 文件”。本轮只做桥接源码补丁和离线测试，`console.html` 仅只读检查。该文件属于生产 UI，未写入。

如果龙娘批准，可按上述最小补丁单独修改 `console.html`，并补一次真实面板回归；该回归不应由本轮沙盒代替。