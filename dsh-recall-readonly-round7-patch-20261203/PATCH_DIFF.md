# 第七轮补丁差异（第六轮固定提交 → 第七轮）

基线：`e73acd0b424b0c3a9fedf671df5eb43bc7975f10`；生产代码只改 `console.html`。

## `console.html`

```diff
--- round6/console.html
+++ round7/console.html
@@ -2975,16 +2975,17 @@
       if(action==='snapshot'){
         var ok=await requestHubSnapshot(hubSelection);
         if(!ok)throw new Error('最新记忆快照读取失败，请重试');
         return;
       }
+      var operationKey=hubSelection;
       var r;
       try{
         r=await api(
           'POST',
           '/im-bridge/features/memory-hub',
-          Object.assign({action,key:hubSelection},extra||{})
+          Object.assign({action,key:operationKey},extra||{})
         );
       }catch(e){
         throw e;
       }
       if(action==='search'){
@@ -2993,28 +2994,46 @@
         renderPane();
         return;
       }
       if(['forget','clear','consolidate'].includes(action)){
         // 写操作成功后先进入 loading，再重新读取 features 与显式 memory-hub snapshot。
+        // operationKey 在 API 调用前已固定；切换对话后旧操作不得影响新 key。
+        if(hubSelection!==operationKey)return false;
         hubSnapshotState='loading';
         hubPreview=null;
+        hubSnapshotReadyKey='';
         renderPane();
         var loaded=await load();
-        if(loaded===false){
+        if(hubSelection!==operationKey)return false;
+        var operationKeys=(featureData?.knownChats||[]).filter(k=>/^(private|group):\d+$/.test(k));
+        if(!operationKeys.length||!hubSelection){
+          hubSnapshotState='idle';
+          hubPreview=null;
+          hubSnapshotReadyKey='';
+          hubSnapshotRequestKey='';
+          renderPane();
+          throw new Error('暂无可查看的对话记忆');
+        }
+        // load() 只负责整体加载；这里单独确认当前 key 的显式 snapshot 已成功，
+        // 不改变 load() 对其他页面的返回语义。
+        if(loaded===false||hubSnapshotState!=='ready'||hubSnapshotReadyKey!==operationKey||!hubPreview){
           hubSnapshotState='error';
           hubPreview=null;
+          hubSnapshotReadyKey='';
+          hubSnapshotRequestKey='';
           renderPane();
           throw new Error('最新记忆快照读取失败，请重试');
         }
-        return;
+        toast(action==='forget'?'已停止召回这条记忆':action==='clear'?'已停止召回本对话的已有记忆':'整理结束，可查看反思与来源');
+        return true;
       }
       hubPreview=r.memoryHub;
       renderPane();
     }
     if($('hubScope'))$('hubScope').onchange=function(){hubSelection=this.value;hubSearchResult='';act('snapshot').catch(e=>toast(e.message));};
     if($('hubSearch'))$('hubSearch').onclick=()=>act('search',{query:$('hubQuery').value}).catch(e=>toast(e.message));
-    if($('hubConsolidate'))$('hubConsolidate').onclick=async function(){this.disabled=true;try{await act('consolidate');toast('整理结束，可查看反思与来源');}catch(e){toast(e.message);if(this.isConnected)this.disabled=false;}};
+    if($('hubConsolidate'))$('hubConsolidate').onclick=async function(){this.disabled=true;try{await act('consolidate');}catch(e){toast(e.message);if(this.isConnected)this.disabled=false;}};
     if($('hubClear'))$('hubClear').onclick=async()=>{if(await askConfirm('停止召回此账号、此对话所有人设的已有共享记忆与个人摘记？原始记录保留，新消息将重新积累；其他联系人不受影响。'))act('clear').catch(e=>toast(e.message));};
     document.querySelectorAll('[data-hub-forget]').forEach(b=>{b.onclick=()=>act('forget',{id:b.dataset.hubForget}).catch(e=>toast(e.message));});
     if($('hubSnapshotRetry'))$('hubSnapshotRetry').onclick=()=>act('snapshot').catch(e=>toast(e.message));
     if(hubSelection&&hubSnapshotState==='loading'&&hubSnapshotReadyKey!==hubSelection&&hubSnapshotRequestKey!==hubSelection)requestHubSnapshot(hubSelection).catch(function(){});
   }
```

## `tests/run-tests.mjs`

```diff
--- round6/tests/run-tests.mjs
+++ round7/tests/run-tests.mjs
@@ -122,11 +122,11 @@
       return fn(chat, request, { persist: options.persist ?? true });
     }
   };
 }
 
-function createConsoleHarness({ snapshotFail = false, featureFail = false, knownChats = ['private:10001'], newHubKey = 'private:10001', hubSelection = newHubKey, hubSnapshotState = 'ready', snapshotHandler = null, hubs = {} } = {}) {
+function createConsoleHarness({ snapshotFail = false, featureFail = false, knownChats = ['private:10001'], newHubKey = 'private:10001', hubSelection = newHubKey, hubSnapshotState = 'ready', snapshotHandler = null, writeHandler = null, hubs = {} } = {}) {
   const oldHub = { available: true, meta: { key: 'private:10001' }, facts: [{ id: 'old', text: '旧事实不可出现' }] };
   const newHub = hubs[newHubKey] || { available: true, meta: { key: newHubKey }, facts: [{ id: 'new', text: '新事实可见' }] };
   let loadCalls = 0;
   let failSnapshot = snapshotFail;
   let lastMarkup = '';
@@ -167,10 +167,11 @@
           snapshotCalls.push({ ...payload });
           if (snapshotHandler) return snapshotHandler({ ...payload }, snapshotCalls.length);
           if (failSnapshot) throw new Error('snapshot unavailable');
           return { memoryHub: hubs[payload.key] || newHub };
         }
+        if (writeHandler) return writeHandler({ ...payload }, snapshotCalls.length);
         return { ok: true, result: { changed: true } };
       }
       throw new Error('unexpected API ' + method + ' ' + endpoint);
     }
   };
@@ -182,10 +183,14 @@
   return {
     scope, act, oldHub, newHub, renders, toasts, snapshotCalls,
     get loadCalls() { return loadCalls; },
     get lastMarkup() { return lastMarkup; },
     setSnapshotFail(value) { failSnapshot = !!value; },
+    async run(action, extra) {
+      try { return { ok: true, value: await act(action, extra) }; }
+      catch (e) { toasts.push(String(e.message)); return { ok: false, value: false, error: e.message }; }
+    },
     render() { scope.renderPane(); return lastMarkup; },
     request(key) { if (key !== undefined) scope.hubSelection = String(key); return scope.requestHubSnapshot(scope.hubSelection); }
   };
 }
 
@@ -229,11 +234,11 @@
     pass('R6-06', 'R6_frontend', 'load 后使用最新 snapshot，不继续使用旧 facts', 'extracted-real-mock', 'featureData 旧快照仍在，但渲染用 hubPreview 新快照');
   } catch (e) { fail('R6-06', 'R6_frontend', 'load 后使用最新 snapshot，不继续使用旧 facts', 'extracted-real-mock', e); }
 
   try {
     const h = createConsoleHarness({ snapshotFail: true });
-    await h.act('forget', { id: 'fact-1' });
+    await assert.rejects(() => h.act('forget', { id: 'fact-1' }), /最新记忆快照读取失败/);
     assert.equal(h.scope.hubSnapshotState, 'error');
     assert.equal(h.scope.hubPreview, null);
     assert.match(h.lastMarkup, /最新记忆快照读取失败，请重试/);
     assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
     pass('R6-07', 'R6_frontend', 'snapshot 刷新失败时，不得静默把旧快照当作最新结果', 'extracted-real-mock', '最终渲染为 error；hubPreview=null；旧事实不出现');
@@ -274,11 +279,11 @@
     ['R6-12', 'clear', 'clear 失败：最终渲染 error，不显示旧 facts'],
     ['R6-13', 'consolidate', 'consolidate 失败：最终渲染 error，不显示旧 facts']
   ]) {
     try {
       const h = createConsoleHarness({ snapshotFail: true });
-      await h.act(action, { id: 'fact-1' });
+      await assert.rejects(() => h.act(action, { id: 'fact-1' }), /最新记忆快照读取失败/);
       assert.equal(h.scope.hubSnapshotState, 'error');
       assert.match(h.lastMarkup, /最新记忆快照读取失败，请重试/);
       assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
       pass(id, 'R6_frontend', label, 'extracted-real-mock', '最终渲染 error；旧事实不出现');
     } catch (e) { fail(id, 'R6_frontend', label, 'extracted-real-mock', e); }
@@ -465,11 +470,11 @@
   } catch (e) { fail('R6-26', 'R6_frontend', 'B 失败后重试成功：error→ready，显示新 facts', 'extracted-real-mock', e); }
 
   try {
     for (const action of ['forget', 'clear', 'consolidate']) {
       const h = createConsoleHarness({ snapshotFail: true, hubSelection: 'private:10001' });
-      await h.act(action, { id: 'fact-1' });
+      await assert.rejects(() => h.act(action, { id: 'fact-1' }), /最新记忆快照读取失败/);
       assert.equal(h.scope.hubSnapshotState, 'error');
       assert.match(h.lastMarkup, /最新记忆快照读取失败，请重试/);
       assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
     }
     pass('R6-27', 'R6_frontend', 'forget/clear/consolidate 后刷新失败：均 error，不显示旧 facts', 'extracted-real-mock', '三种写操作刷新失败均 fail-closed');
@@ -642,10 +647,107 @@
     assert.ok(Object.prototype.hasOwnProperty.call(v, 'source'));
     assert.ok(Object.prototype.hasOwnProperty.call(v, 'headwear'));
     assert.ok(Object.prototype.hasOwnProperty.call(v, 'sceneKey'));
     pass('PURE-03', 'R7_outfit', '纯函数：返回状态字段 day/outfit/source/headwear/sceneKey 可序列化', 'pure-real', JSON.stringify(v));
   } catch (e) { fail('PURE-03', 'R7_outfit', '纯函数：返回状态字段 day/outfit/source/headwear/sceneKey 可序列化', 'pure-real', e); }
+}
+
+async function testR6WriteRefresh() {
+  const successText = {
+    forget: '已停止召回这条记忆',
+    clear: '已停止召回本对话的已有记忆',
+    consolidate: '整理结束，可查看反思与来源'
+  };
+  const failCases = [
+    ['R6-29', 'forget', 'forget 成功但 snapshot 失败：不得显示成功提示'],
+    ['R6-30', 'clear', 'clear 成功但 snapshot 失败：不得显示成功提示'],
+    ['R6-31', 'consolidate', 'consolidate 成功但 snapshot 失败：不得显示成功提示']
+  ];
+  for (const [id, action, name] of failCases) {
+    try {
+      const h = createConsoleHarness({ snapshotFail: true });
+      const r = await h.run(action, { id: 'fact-1' });
+      assert.equal(r.ok, false);
+      assert.match(r.error, /最新记忆快照读取失败，请重试/);
+      assert.equal(h.scope.hubSnapshotState, 'error');
+      assert.equal(h.scope.hubPreview, null);
+      assert.match(h.lastMarkup, /最新记忆快照读取失败，请重试/);
+      assert.match(h.lastMarkup, /hubSnapshotRetry/);
+      assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
+      assert.ok(!h.toasts.includes(successText[action]), '失败时不应出现成功提示');
+      pass(id, 'R6_frontend', name, 'extracted-real-mock', `toast=${h.toasts.join('|') || '(none)'}; markup=error+retry`);
+    } catch (e) { fail(id, 'R6_frontend', name, 'extracted-real-mock', e); }
+  }
+
+  try {
+    for (const action of ['forget', 'clear', 'consolidate']) {
+      const h = createConsoleHarness();
+      const r = await h.run(action, { id: 'fact-1' });
+      assert.equal(r.ok, true);
+      assert.equal(h.scope.hubSnapshotState, 'ready');
+      assert.equal(h.scope.hubSnapshotReadyKey, h.scope.hubSelection);
+      assert.match(h.lastMarkup, /新事实可见/);
+      assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
+      assert.ok(h.toasts.includes(successText[action]), '成功时应出现对应成功提示');
+    }
+    pass('R6-32', 'R6_frontend', 'forget/clear/consolidate 刷新成功：均提示成功', 'extracted-real-mock', '三种操作均 ready 且出现对应成功 toast');
+  } catch (e) { fail('R6-32', 'R6_frontend', 'forget/clear/consolidate 刷新成功：均提示成功', 'extracted-real-mock', e); }
+
+  try {
+    const A = 'private:10001', B = 'group:20001';
+    const hubs = {
+      [A]: { available: true, meta: { key: A }, facts: [{ id: 'a', text: 'A事实' }] },
+      [B]: { available: true, meta: { key: B }, facts: [{ id: 'b', text: 'B事实' }] }
+    };
+    let resolveWrite;
+    const slowWrite = new Promise(resolve => { resolveWrite = resolve; });
+    const h = createConsoleHarness({
+      knownChats: [A, B], hubs, hubSelection: A, newHubKey: A,
+      writeHandler: (payload) => payload.key === A ? slowWrite : Promise.resolve({ ok: true })
+    });
+    await h.request(A);
+    const pendingA = h.act('forget', { id: 'a' });
+    await h.request(B);
+    resolveWrite({ ok: true });
+    const resultA = await pendingA;
+    assert.equal(resultA, false);
+    assert.equal(h.scope.hubSelection, B);
+    assert.equal(h.scope.hubSnapshotState, 'ready');
+    assert.equal(h.scope.hubSnapshotReadyKey, B);
+    assert.match(h.lastMarkup, /B事实/);
+    assert.doesNotMatch(h.lastMarkup, /A事实|旧事实不可出现/);
+    assert.ok(!h.toasts.includes(successText.forget), '切换后旧操作不得提示新 key 成功');
+    pass('R6-33', 'R6_frontend', '快速切换 key 后旧写操作不影响新 key 状态和提示', 'extracted-real-mock', 'B 保持 ready；无 A 的成功提示');
+  } catch (e) { fail('R6-33', 'R6_frontend', '快速切换 key 后旧写操作不影响新 key 状态和提示', 'extracted-real-mock', e); }
+
+  try {
+    const h = createConsoleHarness({ knownChats: [], hubSelection: '', hubSnapshotState: 'idle' });
+    const r = await h.run('consolidate');
+    assert.equal(r.ok, false);
+    assert.match(r.error, /暂无可查看的对话记忆/);
+    assert.equal(h.scope.hubSnapshotState, 'idle');
+    assert.match(h.lastMarkup, /暂无可查看的对话记忆/);
+    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现|新事实可见/);
+    assert.ok(!h.toasts.includes(successText.consolidate), '空 key 不得误报成功');
+    pass('R6-34', 'R6_frontend', 'knownChats 为空：空状态且不误报快照成功', 'extracted-real-mock', '空状态；无成功提示');
+  } catch (e) { fail('R6-34', 'R6_frontend', 'knownChats 为空：空状态且不误报快照成功', 'extracted-real-mock', e); }
+
+  try {
+    const h = createConsoleHarness({ snapshotFail: true });
+    const first = await h.run('consolidate');
+    assert.equal(first.ok, false);
+    assert.equal(h.scope.hubSnapshotState, 'error');
+    assert.match(h.lastMarkup, /hubSnapshotRetry/);
+    h.setSnapshotFail(false);
+    const retry = await h.run('snapshot');
+    assert.equal(retry.ok, true);
+    assert.equal(h.scope.hubSnapshotState, 'ready');
+    assert.equal(h.scope.hubSnapshotReadyKey, h.scope.hubSelection);
+    assert.match(h.lastMarkup, /新事实可见/);
+    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
+    pass('R6-35', 'R6_frontend', 'snapshot 失败后点击重试成功：恢复 ready', 'extracted-real-mock', 'error→retry→ready；旧 facts 不出现');
+  } catch (e) { fail('R6-35', 'R6_frontend', 'snapshot 失败后点击重试成功：恢复 ready', 'extracted-real-mock', e); }
 }
 
 function testR7OwnerRequest() {
   const positives = [
     ['R7-25', '换上红色连衣裙', '红色连衣裙'],
@@ -732,10 +834,11 @@
 }
 
 await testR6();
 await testR6FinalRender();
 await testR6FailClosed();
+await testR6WriteRefresh();
 testR7();
 testR7OwnerRequest();
 testRegression();
 
 const passed = results.filter(r => r.pass).length;
```
