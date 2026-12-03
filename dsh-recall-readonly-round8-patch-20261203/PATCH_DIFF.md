# 第八轮补丁差异（第七轮固定提交 90bb764 → 第八轮）

基线：`90bb764ff9674a66c846340918371539c8d7ad3b`；生产代码只改 `console.html`。

## `console.html`

```diff
--- round7/console.html
+++ round8/console.html
@@ -2927,10 +2927,18 @@
     hubPreview=null;
     renderPane();
     try{
       var r=await api('POST','/im-bridge/features/memory-hub',{key:key,action:'snapshot'});
       if(seq!==hubSnapshotSeq||key!==hubSelection)return false;
+      if(!featureData||typeof featureData!=='object'){
+        hubPreview=null;
+        hubSnapshotReadyKey='';
+        hubSnapshotRequestKey='';
+        hubSnapshotState='error';
+        renderPane();
+        return false;
+      }
       if(!r?.memoryHub)throw Error('empty memory-hub snapshot');
       hubPreview=r.memoryHub;
       hubSnapshotReadyKey=key;
       hubSnapshotRequestKey='';
       hubSnapshotState='ready';
@@ -2946,10 +2954,16 @@
     }
     renderPane();
     return true;
   }
   function sharedMemoryMarkup(){
+    if(!featureData||typeof featureData!=='object'){
+      hubPreview=null;hubSnapshotReadyKey='';hubSnapshotRequestKey='';
+      if(hubSnapshotState==='loading')return '<div class="card"><h2>共享经历与个人记忆</h2><p class="muted">同一 QQ 账号、同一对话的用户事实和历史资料可跨人设查阅，原话保留说话者与来源角色。每个人设的主观反思、关系称呼和未完事项分别保存；换人设仍会新建聊天上下文。同一人设的核心性格、自身实际经历与通用知识跨场合连续；私人原文和关系细节按来源保留。</p><p class="muted">正在重新读取对话列表…</p></div>';
+      hubSnapshotState='error';
+      return '<div class="card"><h2>共享经历与个人记忆</h2><p class="muted">同一 QQ 账号、同一对话的用户事实和历史资料可跨人设查阅，原话保留说话者与来源角色。每个人设的主观反思、关系称呼和未完事项分别保存；换人设仍会新建聊天上下文。同一人设的核心性格、自身实际经历与通用知识跨场合连续；私人原文和关系细节按来源保留。</p><p class="muted">对话记忆列表读取失败，请重试</p><div class="btnrow"><button id="hubFeaturesRetry">重试读取</button></div></div>';
+    }
     var keys=(featureData?.knownChats||[]).filter(k=>/^(private|group):\d+$/.test(k));
     if(!keys.includes(hubSelection)){
       hubSelection=keys[0]||'';
       hubPreview=null;
       hubSnapshotReadyKey='';
@@ -3002,10 +3016,18 @@
         hubPreview=null;
         hubSnapshotReadyKey='';
         renderPane();
         var loaded=await load();
         if(hubSelection!==operationKey)return false;
+        if(!featureData||typeof featureData!=='object'){
+          hubSnapshotState='error';
+          hubPreview=null;
+          hubSnapshotReadyKey='';
+          hubSnapshotRequestKey='';
+          renderPane();
+          throw new Error('最新记忆快照读取失败，请重试');
+        }
         var operationKeys=(featureData?.knownChats||[]).filter(k=>/^(private|group):\d+$/.test(k));
         if(!operationKeys.length||!hubSelection){
           hubSnapshotState='idle';
           hubPreview=null;
           hubSnapshotReadyKey='';
@@ -3027,16 +3049,66 @@
         return true;
       }
       hubPreview=r.memoryHub;
       renderPane();
     }
+    async function retrySharedMemory(){
+      ++hubSnapshotSeq;
+      hubSnapshotState='loading';
+      hubPreview=null;
+      hubSnapshotReadyKey='';
+      hubSnapshotRequestKey='';
+      renderPane();
+      var loaded=await load();
+      if(loaded===false){
+        hubSnapshotState='error';
+        hubPreview=null;
+        hubSnapshotReadyKey='';
+        hubSnapshotRequestKey='';
+        renderPane();
+        throw new Error('最新记忆快照读取失败，请重试');
+      }
+      if(!featureData||typeof featureData!=='object'){
+        hubSnapshotState='error';
+        hubPreview=null;
+        hubSnapshotReadyKey='';
+        hubSnapshotRequestKey='';
+        renderPane();
+        throw new Error('对话记忆列表读取失败，请重试');
+      }
+      var keys=(featureData.knownChats||[]).filter(k=>/^(private|group):\d+$/.test(k));
+      if(!keys.length){
+        hubSelection='';
+        hubSnapshotState='idle';
+        hubPreview=null;
+        hubSnapshotReadyKey='';
+        hubSnapshotRequestKey='';
+        renderPane();
+        return true;
+      }
+      if(!keys.includes(hubSelection))hubSelection=keys[0];
+      if(hubSnapshotState!=='ready'||hubSnapshotReadyKey!==hubSelection||!hubPreview){
+        var ok=await requestHubSnapshot(hubSelection);
+        if(!ok||hubSnapshotState!=='ready'||hubSnapshotReadyKey!==hubSelection||!hubPreview){
+          hubSnapshotState='error';
+          hubPreview=null;
+          hubSnapshotReadyKey='';
+          hubSnapshotRequestKey='';
+          renderPane();
+          throw new Error('最新记忆快照读取失败，请重试');
+        }
+      }
+      renderPane();
+      return true;
+    }
     if($('hubScope'))$('hubScope').onchange=function(){hubSelection=this.value;hubSearchResult='';act('snapshot').catch(e=>toast(e.message));};
     if($('hubSearch'))$('hubSearch').onclick=()=>act('search',{query:$('hubQuery').value}).catch(e=>toast(e.message));
     if($('hubConsolidate'))$('hubConsolidate').onclick=async function(){this.disabled=true;try{await act('consolidate');}catch(e){toast(e.message);if(this.isConnected)this.disabled=false;}};
     if($('hubClear'))$('hubClear').onclick=async()=>{if(await askConfirm('停止召回此账号、此对话所有人设的已有共享记忆与个人摘记？原始记录保留，新消息将重新积累；其他联系人不受影响。'))act('clear').catch(e=>toast(e.message));};
     document.querySelectorAll('[data-hub-forget]').forEach(b=>{b.onclick=()=>act('forget',{id:b.dataset.hubForget}).catch(e=>toast(e.message));});
     if($('hubSnapshotRetry'))$('hubSnapshotRetry').onclick=()=>act('snapshot').catch(e=>toast(e.message));
+    if($('hubFeaturesRetry'))$('hubFeaturesRetry').onclick=()=>retrySharedMemory().catch(e=>toast(e.message));
     if(hubSelection&&hubSnapshotState==='loading'&&hubSnapshotReadyKey!==hubSelection&&hubSnapshotRequestKey!==hubSelection)requestHubSnapshot(hubSelection).catch(function(){});
   }
   function viewMemoryBasic(){
     var mem=data.settings.memory||{};
     return '<div class="card"><h2>自动整理规则</h2><p class="muted">原始消息单独留存，可靠自述形成共享事实；按问题检索少量来源，当前人设保留自己的生活摘要与反思。日终、月终、年终归档继续保留，不随机遗忘或自动删除原文。</p><div class="row"><span>启用记忆</span><button id="memToggle" class="small">'+(mem.enabled!==false?'已开':'已关')+'</button></div><label class="field">对话记忆字数预算<input id="memChars" type="number" min="120" max="2000" value="'+Number(mem.maxChars||1200)+'"></label><button id="memSave" class="primary">保存</button></div><div class="card"><h2>记忆文件位置</h2><p class="muted">同一人设的连续记忆、日记与来源位于 memory-hub，历史归档位于 calendar-memory，歌曲资料位于 singing。一键同步按记忆目录保留资料，迁移前请先备份。</p><input id="memDir" value="'+esc(data.settings.memoryDir||'')+'" placeholder="留空使用默认目录"><button id="memDirSave">迁移到该目录</button></div>';
```

## `tests/run-tests.mjs`

```diff
--- round7/tests/run-tests.mjs
+++ round8/tests/run-tests.mjs
@@ -71,11 +71,11 @@
 if (bindStart < 0) throw new Error('missing bindSharedMemory');
 const consoleActText = extractFunction(sourceConsole, 'async act', bindStart);
 const consoleLoadText = extractFunction(sourceConsole, 'load');
 const consoleMarkupText = extractFunction(sourceConsole, 'sharedMemoryMarkup');
 const consoleRequestText = extractFunction(sourceConsole, 'async requestHubSnapshot');
-
+const consoleRetryText = extractFunction(sourceConsole, 'async retrySharedMemory', bindStart);
 const results = [];
 function record(id, suite, name, kind, pass, detail) {
   results.push({ id, suite, name, kind, pass: !!pass, detail });
 }
 function pass(id, suite, name, kind, detail) {
@@ -127,17 +127,19 @@
 function createConsoleHarness({ snapshotFail = false, featureFail = false, knownChats = ['private:10001'], newHubKey = 'private:10001', hubSelection = newHubKey, hubSnapshotState = 'ready', snapshotHandler = null, writeHandler = null, hubs = {} } = {}) {
   const oldHub = { available: true, meta: { key: 'private:10001' }, facts: [{ id: 'old', text: '旧事实不可出现' }] };
   const newHub = hubs[newHubKey] || { available: true, meta: { key: newHubKey }, facts: [{ id: 'new', text: '新事实可见' }] };
   let loadCalls = 0;
   let failSnapshot = snapshotFail;
+  let failFeatures = featureFail;
+  let currentKnownChats = [...knownChats];
   let lastMarkup = '';
   const renders = [];
   const toasts = [];
   const snapshotCalls = [];
   const scope = {
     data: null, login: null, monitor: null, models: null, presets: [],
-    thoughts: null, storage: null, featureData: { memoryHub: oldHub, knownChats },
+    thoughts: null, storage: null, featureData: { memoryHub: oldHub, knownChats: currentKnownChats },
     deviceProfileData: null, hubSelection, hubPreview: oldHub,
     hubSearchResult: '旧搜索结果', lastSnapshotAt: 0,
     hubSnapshotState, hubSnapshotReadyKey: hubSelection, hubSnapshotRequestKey: '', hubSnapshotSeq: 0,
     mobileUiPolicy: () => {}, initNavigation: () => {},
     renderPill: () => {}, renderPane: () => { lastMarkup = scope.sharedMemoryMarkup(); renders.push(lastMarkup); },
@@ -153,12 +155,12 @@
         if (endpoint === '/im-bridge/models') return {};
         if (endpoint === '/im-bridge/presets') return { presets: [] };
         if (endpoint === '/im-bridge/thoughts') return {};
         if (endpoint === '/im-bridge/storage') return {};
         if (endpoint === '/im-bridge/features') {
-          if (featureFail) throw new Error('features unavailable');
-          return { memoryHub: oldHub, knownChats };
+          if (failFeatures) throw new Error('features unavailable');
+          return { memoryHub: oldHub, knownChats: currentKnownChats };
         }
         if (endpoint === '/im-bridge/device-profiles') return {};
         throw new Error('unexpected GET ' + endpoint);
       }
       if (method === 'POST' && endpoint === '/im-bridge/features/memory-hub') {
@@ -175,23 +177,30 @@
       throw new Error('unexpected API ' + method + ' ' + endpoint);
     }
   };
   scope.sharedMemoryMarkup = makeWithFunction(scope, consoleMarkupText);
   scope.requestHubSnapshot = makeWithFunction(scope, consoleRequestText);
+  scope.retrySharedMemory = makeWithFunction(scope, consoleRetryText);
   const actualLoad = makeWithFunction(scope, consoleLoadText);
   scope.load = async () => { loadCalls++; return actualLoad(); };
   const act = makeWithFunction(scope, consoleActText);
   return {
     scope, act, oldHub, newHub, renders, toasts, snapshotCalls,
     get loadCalls() { return loadCalls; },
     get lastMarkup() { return lastMarkup; },
     setSnapshotFail(value) { failSnapshot = !!value; },
+    setFeatureFail(value) { failFeatures = !!value; },
+    setKnownChats(value) {
+      currentKnownChats = [...value];
+      if (scope.featureData) scope.featureData.knownChats = currentKnownChats;
+    },
     async run(action, extra) {
       try { return { ok: true, value: await act(action, extra) }; }
       catch (e) { toasts.push(String(e.message)); return { ok: false, value: false, error: e.message }; }
     },
     render() { scope.renderPane(); return lastMarkup; },
+    retry() { return scope.retrySharedMemory(); },
     request(key) { if (key !== undefined) scope.hubSelection = String(key); return scope.requestHubSnapshot(scope.hubSelection); }
   };
 }
 
 async function testR6() {
@@ -316,14 +325,18 @@
 
   try {
     const h = createConsoleHarness({ featureFail: true });
     h.scope.data = { status: {} };
     await h.scope.load();
-    assert.match(h.lastMarkup, /暂无可查看的对话记忆/);
+    assert.equal(h.scope.hubSnapshotState, 'error');
+    assert.equal(h.scope.hubPreview, null);
+    assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
+    assert.match(h.lastMarkup, /hubFeaturesRetry/);
+    assert.doesNotMatch(h.lastMarkup, /暂无可查看的对话记忆/);
     assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
-    pass('R6-16', 'R6_frontend', '普通页面整体加载失败且无有效 key：空状态，不回退旧 facts', 'extracted-real-mock', 'features 请求失败后无有效 key；旧事实不出现');
-  } catch (e) { fail('R6-16', 'R6_frontend', '普通页面整体加载失败：最终渲染 error，不回退旧 facts', 'extracted-real-mock', e); }
+    pass('R6-16', 'R6_frontend', '普通页面 features 接口失败：error + 重试，不显示空列表', 'extracted-real-mock', 'features 失败后 error；重试按钮存在；不回退旧 facts');
+  } catch (e) { fail('R6-16', 'R6_frontend', '普通页面 features 接口失败：error + 重试，不显示空列表', 'extracted-real-mock', e); }
 }
 
 
 async function testR6FailClosed() {
   try {
@@ -746,10 +759,175 @@
     assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
     pass('R6-35', 'R6_frontend', 'snapshot 失败后点击重试成功：恢复 ready', 'extracted-real-mock', 'error→retry→ready；旧 facts 不出现');
   } catch (e) { fail('R6-35', 'R6_frontend', 'snapshot 失败后点击重试成功：恢复 ready', 'extracted-real-mock', e); }
 }
 
+async function testR8FeatureFailClosed() {
+  const success = {
+    forget: '已停止召回这条记忆',
+    clear: '已停止召回本对话的已有记忆',
+    consolidate: '整理结束，可查看反思与来源'
+  };
+
+  try {
+    const h = createConsoleHarness({ featureFail: true });
+    h.scope.data = { status: {} };
+    await h.scope.load();
+    assert.equal(h.scope.hubSnapshotState, 'error');
+    assert.equal(h.scope.hubPreview, null);
+    assert.equal(h.scope.hubSnapshotReadyKey, '');
+    assert.equal(h.scope.hubSnapshotRequestKey, '');
+    assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
+    assert.match(h.lastMarkup, /id="hubFeaturesRetry"/);
+    assert.doesNotMatch(h.lastMarkup, /暂无可查看的对话记忆/);
+    pass('R8-01', 'R8_features_fail_closed', 'features GET 失败：普通页面 error + 重试按钮', 'extracted-real-mock', 'state=error；preview=null；渲染失败文案与重试按钮');
+  } catch (e) { fail('R8-01', 'R8_features_fail_closed', 'features GET 失败：普通页面 error + 重试按钮', 'extracted-real-mock', e); }
+
+  try {
+    const h = createConsoleHarness({ featureFail: true });
+    h.scope.data = { status: {} };
+    h.scope.hubPreview = h.oldHub;
+    await h.scope.load();
+    assert.doesNotMatch(h.lastMarkup, /暂无可查看的对话记忆/);
+    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
+    assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
+    pass('R8-02', 'R8_features_fail_closed', 'features GET 失败：不显示空列表', 'extracted-real-mock', '空列表文案不出现；旧 facts 不出现');
+  } catch (e) { fail('R8-02', 'R8_features_fail_closed', 'features GET 失败：不显示空列表', 'extracted-real-mock', e); }
+
+  for (const [id, action] of [['R8-03', 'forget'], ['R8-04', 'clear'], ['R8-05', 'consolidate']]) {
+    try {
+      const h = createConsoleHarness();
+      h.setFeatureFail(true);
+      const r = await h.run(action, { id: 'fact-1' });
+      assert.equal(r.ok, false);
+      assert.match(r.error, /最新记忆快照读取失败，请重试/);
+      assert.equal(h.scope.hubSnapshotState, 'error');
+      assert.equal(h.scope.hubPreview, null);
+      assert.equal(h.scope.hubSnapshotReadyKey, '');
+      assert.equal(h.scope.hubSnapshotRequestKey, '');
+      assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
+      assert.match(h.lastMarkup, /hubFeaturesRetry/);
+      assert.doesNotMatch(h.lastMarkup, /暂无可查看的对话记忆/);
+      assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
+      assert.ok(!h.toasts.includes(success[action]), 'features 失败时不得出现成功提示');
+      pass(id, 'R8_features_fail_closed', `${action} 成功但 features GET 失败：error 且不提示成功`, 'extracted-real-mock', `error=${r.error}; toast=${h.toasts.join('|') || '(none)'}`);
+    } catch (e) { fail(id, 'R8_features_fail_closed', `${action} 成功但 features GET 失败：error 且不提示成功`, 'extracted-real-mock', e); }
+  }
+
+  try {
+    const h = createConsoleHarness({ featureFail: true });
+    await h.scope.load();
+    assert.equal(h.scope.hubSnapshotState, 'error');
+    h.setFeatureFail(false);
+    const r = await h.retry();
+    assert.equal(r, true);
+    assert.equal(h.loadCalls, 2);
+    assert.equal(h.scope.hubSnapshotState, 'ready');
+    assert.equal(h.scope.hubSnapshotReadyKey, h.scope.hubSelection);
+    assert.ok(h.snapshotCalls.some(x => x.key === 'private:10001' && x.action === 'snapshot'));
+    assert.match(h.lastMarkup, /新事实可见/);
+    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现|对话记忆列表读取失败/);
+    pass('R8-06', 'R8_features_fail_closed', 'features 恢复后重试：重新 load + snapshot，进入 ready', 'extracted-real-mock', `loadCalls=${h.loadCalls}; snapshotCalls=${h.snapshotCalls.length}; state=ready`);
+  } catch (e) { fail('R8-06', 'R8_features_fail_closed', 'features 恢复后重试：重新 load + snapshot，进入 ready', 'extracted-real-mock', e); }
+
+  try {
+    const h = createConsoleHarness({ featureFail: true });
+    await h.scope.load();
+    h.setFeatureFail(false);
+    h.setKnownChats([]);
+    const r = await h.retry();
+    assert.equal(r, true);
+    assert.equal(h.scope.hubSnapshotState, 'idle');
+    assert.equal(h.scope.hubSelection, '');
+    assert.equal(h.scope.hubPreview, null);
+    assert.match(h.lastMarkup, /暂无可查看的对话记忆/);
+    assert.doesNotMatch(h.lastMarkup, /对话记忆列表读取失败|最新记忆快照读取失败|旧事实不可出现/);
+    assert.ok(!h.toasts.some(t => t.includes('已停止召回') || t.includes('整理结束')));
+    pass('R8-07', 'R8_features_fail_closed', 'features 恢复但 knownChats 为空：idle 空状态，不误报成功', 'extracted-real-mock', 'idle；空状态；无成功 toast');
+  } catch (e) { fail('R8-07', 'R8_features_fail_closed', 'features 恢复但 knownChats 为空：idle 空状态，不误报成功', 'extracted-real-mock', e); }
+
+  try {
+    const h = createConsoleHarness({ knownChats: [], hubSelection: '', hubSnapshotState: 'ready' });
+    await h.scope.load();
+    assert.equal(h.scope.hubSnapshotState, 'idle');
+    assert.match(h.lastMarkup, /暂无可查看的对话记忆/);
+    assert.doesNotMatch(h.lastMarkup, /对话记忆列表读取失败|hubFeaturesRetry|旧事实不可出现/);
+    pass('R8-08', 'R8_features_fail_closed', '真实有效空列表：正常空状态，不显示读取故障', 'extracted-real-mock', 'state=idle；无错误重试入口');
+  } catch (e) { fail('R8-08', 'R8_features_fail_closed', '真实有效空列表：正常空状态，不显示读取故障', 'extracted-real-mock', e); }
+
+  try {
+    const h = createConsoleHarness({ featureFail: true });
+    h.scope.hubPreview = h.oldHub;
+    h.scope.featureData = { memoryHub: h.oldHub, knownChats: ['private:10001'] };
+    await h.scope.load();
+    assert.equal(h.scope.featureData, null);
+    assert.equal(h.scope.hubPreview, null);
+    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
+    pass('R8-09', 'R8_features_fail_closed', 'featureData=null：绝不出现旧 facts', 'extracted-real-mock', 'featureData=null；preview=null；旧 facts 不出现');
+  } catch (e) { fail('R8-09', 'R8_features_fail_closed', 'featureData=null：绝不出现旧 facts', 'extracted-real-mock', e); }
+
+  try {
+    const A = 'private:10001', B = 'group:20001';
+    const hubs = {
+      [A]: { available: true, meta: { key: A }, facts: [{ id: 'a', text: 'A事实' }] },
+      [B]: { available: true, meta: { key: B }, facts: [{ id: 'b', text: 'B事实' }] }
+    };
+    const h = createConsoleHarness({ knownChats: [A, B], hubs, hubSelection: A, newHubKey: A });
+    h.setFeatureFail(true);
+    await h.scope.load();
+    h.scope.hubSelection = B;
+    h.setFeatureFail(false);
+    await h.retry();
+    assert.equal(h.scope.hubSelection, B);
+    assert.equal(h.scope.hubSnapshotState, 'ready');
+    assert.equal(h.scope.hubSnapshotReadyKey, B);
+    assert.match(h.lastMarkup, /B事实/);
+    assert.doesNotMatch(h.lastMarkup, /A事实|旧事实不可出现/);
+    pass('R8-10', 'R8_features_fail_closed', '快速切换 key 后重试：按新 key 恢复，不串旧 key', 'extracted-real-mock', 'features 恢复；B ready；A facts 不出现');
+  } catch (e) { fail('R8-10', 'R8_features_fail_closed', '快速切换 key 后重试：按新 key 恢复，不串旧 key', 'extracted-real-mock', e); }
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
+    assert.ok(!h.toasts.includes(success.forget), '旧写操作不得提示新 key 成功');
+    pass('R8-11', 'R8_features_fail_closed', '快速切换 key 后旧写操作：不覆盖新 key 状态和提示', 'extracted-real-mock', 'B 保持 ready；无 A 成功提示');
+  } catch (e) { fail('R8-11', 'R8_features_fail_closed', '快速切换 key 后旧写操作：不覆盖新 key 状态和提示', 'extracted-real-mock', e); }
+
+  try {
+    const h = createConsoleHarness({ featureFail: true });
+    await h.scope.load();
+    assert.equal(h.scope.hubSnapshotState, 'error');
+    await assert.rejects(() => h.retry(), /对话记忆列表读取失败/);
+    assert.equal(h.scope.hubSnapshotState, 'error');
+    assert.equal(h.scope.hubPreview, null);
+    assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
+    assert.match(h.lastMarkup, /hubFeaturesRetry/);
+    assert.doesNotMatch(h.lastMarkup, /暂无可查看的对话记忆/);
+    pass('R8-12', 'R8_features_fail_closed', '重试时 features 仍失败：保持 error 和重试按钮', 'extracted-real-mock', 'error 保持；未进入 idle');
+  } catch (e) { fail('R8-12', 'R8_features_fail_closed', '重试时 features 仍失败：保持 error 和重试按钮', 'extracted-real-mock', e); }
+}
+
 function testR7OwnerRequest() {
   const positives = [
     ['R7-25', '换上红色连衣裙', '红色连衣裙'],
     ['R7-26', '换成蓝色衣服', '蓝色衣服'],
     ['R7-27', '请穿上白色衬衫', '白色衬衫']
@@ -835,10 +1013,11 @@
 
 await testR6();
 await testR6FinalRender();
 await testR6FailClosed();
 await testR6WriteRefresh();
+await testR8FeatureFailClosed();
 testR7();
 testR7OwnerRequest();
 testRegression();
 
 const passed = results.filter(r => r.pass).length;
```

## `tests/check-console-script.mjs`

```diff
--- round7/tests/check-console-script.mjs
+++ round8/tests/check-console-script.mjs
@@ -1,8 +1,11 @@
 import fs from 'node:fs';
+import path from 'node:path';
 import vm from 'node:vm';
-const html = fs.readFileSync('D:/iT/dsh-recall-readonly-round6-patch-20261203/console.html', 'utf8');
+import { fileURLToPath } from 'node:url';
+const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
+const html = fs.readFileSync(path.join(root, 'console.html'), 'utf8');
 const blocks = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m => m[1]).filter(Boolean);
 let total = 0;
 for (const [i, code] of blocks.entries()) {
   try { new vm.Script(code, { filename: `console-script-${i}.js` }); }
   catch (e) { console.error(`script ${i} syntax error: ${e.message}`); process.exitCode = 1; }
```
