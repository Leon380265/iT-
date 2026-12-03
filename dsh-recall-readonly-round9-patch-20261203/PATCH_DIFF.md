# 第九轮补丁差异（第八轮固定提交 61476a6 → 第九轮）

基线：`61476a6e48226917f5a1b0ddcc8be8cd6fb215b2`；生产代码只改 `console.html`。

## `console.html`

```diff
--- round8/console.html
+++ round9/console.html
@@ -778,10 +778,27 @@
         return v;
       });
     });
   }
 
+  function getValidHubKeys(value) {
+    if (
+      value === null ||
+      typeof value !== 'object' ||
+      Array.isArray(value) ||
+      !Array.isArray(value.knownChats) ||
+      !value.knownChats.every(function (key) {
+        return typeof key === 'string';
+      })
+    ) {
+      return null;
+    }
+    return value.knownChats.filter(function (key) {
+      return /^(private|group):\d+$/.test(key);
+    });
+  }
+
   function load() {
     return Promise.all([
       api('GET', '/im-bridge/settings'),
       api('GET', '/im-bridge/login'),
       api('GET', '/im-bridge/messages'),
@@ -796,19 +813,27 @@
       presets = (r[4] && r[4].presets) || [];
       thoughts = r[5];
       storage = r[6];
       featureData = r[7]; deviceProfileData = r[8]; mobileUiPolicy(); initNavigation();
       hubPreview=null;hubSearchResult='';hubSnapshotReadyKey='';hubSnapshotRequestKey='';
-      if(!featureData){
+      var loadKeys=getValidHubKeys(featureData);
+      if(loadKeys===null){
         hubSnapshotState='error';
+        hubPreview=null;
+        hubSnapshotReadyKey='';
+        hubSnapshotRequestKey='';
       }else{
-        var loadKeys=(featureData?.knownChats||[]).filter(k=>/^(private|group):\d+$/.test(k));
         if(!loadKeys.includes(hubSelection))hubSelection=loadKeys[0]||'';
         if(hubSelection){
           var loadOk=await requestHubSnapshot(hubSelection);
           if(!loadOk)hubSnapshotState='error';
-        }else hubSnapshotState='idle';
+        }else{
+          hubSnapshotState='idle';
+          hubPreview=null;
+          hubSnapshotReadyKey='';
+          hubSnapshotRequestKey='';
+        }
       }
       lastSnapshotAt = Date.now();
       renderPill(); renderPane();
     }).catch(function (e) {
       toast('读取失败：' + e.message);
@@ -2925,21 +2950,31 @@
     hubSnapshotReadyKey='';
     hubSnapshotState='loading';
     hubPreview=null;
     renderPane();
     try{
-      var r=await api('POST','/im-bridge/features/memory-hub',{key:key,action:'snapshot'});
+      // 请求前必须确认当前 features 响应结构有效，
+      // 并确认请求的 key 仍属于有效对话列表。
+      var initialKeys=getValidHubKeys(featureData);
+      if(initialKeys===null||!initialKeys.includes(key)){
+        throw Error('invalid features response or conversation key');
+      }
+      var r=await api(
+        'POST',
+        '/im-bridge/features/memory-hub',
+        {key:key,action:'snapshot'}
+      );
+      // 旧请求不能覆盖新 key 或新请求的状态。
       if(seq!==hubSnapshotSeq||key!==hubSelection)return false;
-      if(!featureData||typeof featureData!=='object'){
-        hubPreview=null;
-        hubSnapshotReadyKey='';
-        hubSnapshotRequestKey='';
-        hubSnapshotState='error';
-        renderPane();
-        return false;
+      // snapshot 返回后，再次验证当前 features 结构和 key。
+      var currentKeys=getValidHubKeys(featureData);
+      if(currentKeys===null||!currentKeys.includes(key)){
+        throw Error('features response invalidated during snapshot');
       }
-      if(!r?.memoryHub)throw Error('empty memory-hub snapshot');
+      if(!r?.memoryHub){
+        throw Error('empty memory-hub snapshot');
+      }
       hubPreview=r.memoryHub;
       hubSnapshotReadyKey=key;
       hubSnapshotRequestKey='';
       hubSnapshotState='ready';
     }catch(e){
@@ -2954,17 +2989,17 @@
     }
     renderPane();
     return true;
   }
   function sharedMemoryMarkup(){
-    if(!featureData||typeof featureData!=='object'){
+    var keys=getValidHubKeys(featureData);
+    if(keys===null){
       hubPreview=null;hubSnapshotReadyKey='';hubSnapshotRequestKey='';
       if(hubSnapshotState==='loading')return '<div class="card"><h2>共享经历与个人记忆</h2><p class="muted">同一 QQ 账号、同一对话的用户事实和历史资料可跨人设查阅，原话保留说话者与来源角色。每个人设的主观反思、关系称呼和未完事项分别保存；换人设仍会新建聊天上下文。同一人设的核心性格、自身实际经历与通用知识跨场合连续；私人原文和关系细节按来源保留。</p><p class="muted">正在重新读取对话列表…</p></div>';
       hubSnapshotState='error';
       return '<div class="card"><h2>共享经历与个人记忆</h2><p class="muted">同一 QQ 账号、同一对话的用户事实和历史资料可跨人设查阅，原话保留说话者与来源角色。每个人设的主观反思、关系称呼和未完事项分别保存；换人设仍会新建聊天上下文。同一人设的核心性格、自身实际经历与通用知识跨场合连续；私人原文和关系细节按来源保留。</p><p class="muted">对话记忆列表读取失败，请重试</p><div class="btnrow"><button id="hubFeaturesRetry">重试读取</button></div></div>';
     }
-    var keys=(featureData?.knownChats||[]).filter(k=>/^(private|group):\d+$/.test(k));
     if(!keys.includes(hubSelection)){
       hubSelection=keys[0]||'';
       hubPreview=null;
       hubSnapshotReadyKey='';
       hubSnapshotRequestKey='';
@@ -3016,19 +3051,19 @@
         hubPreview=null;
         hubSnapshotReadyKey='';
         renderPane();
         var loaded=await load();
         if(hubSelection!==operationKey)return false;
-        if(!featureData||typeof featureData!=='object'){
+        var operationKeys=getValidHubKeys(featureData);
+        if(operationKeys===null){
           hubSnapshotState='error';
           hubPreview=null;
           hubSnapshotReadyKey='';
           hubSnapshotRequestKey='';
           renderPane();
           throw new Error('最新记忆快照读取失败，请重试');
         }
-        var operationKeys=(featureData?.knownChats||[]).filter(k=>/^(private|group):\d+$/.test(k));
         if(!operationKeys.length||!hubSelection){
           hubSnapshotState='idle';
           hubPreview=null;
           hubSnapshotReadyKey='';
           hubSnapshotRequestKey='';
@@ -3065,19 +3100,19 @@
         hubSnapshotReadyKey='';
         hubSnapshotRequestKey='';
         renderPane();
         throw new Error('最新记忆快照读取失败，请重试');
       }
-      if(!featureData||typeof featureData!=='object'){
+      var keys=getValidHubKeys(featureData);
+      if(keys===null){
         hubSnapshotState='error';
         hubPreview=null;
         hubSnapshotReadyKey='';
         hubSnapshotRequestKey='';
         renderPane();
         throw new Error('对话记忆列表读取失败，请重试');
       }
-      var keys=(featureData.knownChats||[]).filter(k=>/^(private|group):\d+$/.test(k));
       if(!keys.length){
         hubSelection='';
         hubSnapshotState='idle';
         hubPreview=null;
         hubSnapshotReadyKey='';
```

## `tests/run-tests.mjs`

```diff
--- round8/tests/run-tests.mjs
+++ round9/tests/run-tests.mjs
@@ -72,10 +72,11 @@
 const consoleActText = extractFunction(sourceConsole, 'async act', bindStart);
 const consoleLoadText = extractFunction(sourceConsole, 'load');
 const consoleMarkupText = extractFunction(sourceConsole, 'sharedMemoryMarkup');
 const consoleRequestText = extractFunction(sourceConsole, 'async requestHubSnapshot');
 const consoleRetryText = extractFunction(sourceConsole, 'async retrySharedMemory', bindStart);
+const consoleHubKeysText = extractFunction(sourceConsole, 'getValidHubKeys');
 const results = [];
 function record(id, suite, name, kind, pass, detail) {
   results.push({ id, suite, name, kind, pass: !!pass, detail });
 }
 function pass(id, suite, name, kind, detail) {
@@ -122,17 +123,18 @@
       return fn(chat, request, { persist: options.persist ?? true });
     }
   };
 }
 
-function createConsoleHarness({ snapshotFail = false, featureFail = false, knownChats = ['private:10001'], newHubKey = 'private:10001', hubSelection = newHubKey, hubSnapshotState = 'ready', snapshotHandler = null, writeHandler = null, hubs = {} } = {}) {
+function createConsoleHarness({ snapshotFail = false, featureFail = false, knownChats = ['private:10001'], newHubKey = 'private:10001', hubSelection = newHubKey, hubSnapshotState = 'ready', snapshotHandler = null, writeHandler = null, hubs = {}, featureResponse = undefined } = {}) {
   const oldHub = { available: true, meta: { key: 'private:10001' }, facts: [{ id: 'old', text: '旧事实不可出现' }] };
   const newHub = hubs[newHubKey] || { available: true, meta: { key: newHubKey }, facts: [{ id: 'new', text: '新事实可见' }] };
   let loadCalls = 0;
   let failSnapshot = snapshotFail;
   let failFeatures = featureFail;
   let currentKnownChats = [...knownChats];
+  let currentFeatureResponse = featureResponse;
   let lastMarkup = '';
   const renders = [];
   const toasts = [];
   const snapshotCalls = [];
   const scope = {
@@ -156,10 +158,11 @@
         if (endpoint === '/im-bridge/presets') return { presets: [] };
         if (endpoint === '/im-bridge/thoughts') return {};
         if (endpoint === '/im-bridge/storage') return {};
         if (endpoint === '/im-bridge/features') {
           if (failFeatures) throw new Error('features unavailable');
+          if (currentFeatureResponse !== undefined) return currentFeatureResponse;
           return { memoryHub: oldHub, knownChats: currentKnownChats };
         }
         if (endpoint === '/im-bridge/device-profiles') return {};
         throw new Error('unexpected GET ' + endpoint);
       }
@@ -175,10 +178,11 @@
         return { ok: true, result: { changed: true } };
       }
       throw new Error('unexpected API ' + method + ' ' + endpoint);
     }
   };
+  scope.getValidHubKeys = makeWithFunction(scope, consoleHubKeysText);
   scope.sharedMemoryMarkup = makeWithFunction(scope, consoleMarkupText);
   scope.requestHubSnapshot = makeWithFunction(scope, consoleRequestText);
   scope.retrySharedMemory = makeWithFunction(scope, consoleRetryText);
   const actualLoad = makeWithFunction(scope, consoleLoadText);
   scope.load = async () => { loadCalls++; return actualLoad(); };
@@ -187,10 +191,11 @@
     scope, act, oldHub, newHub, renders, toasts, snapshotCalls,
     get loadCalls() { return loadCalls; },
     get lastMarkup() { return lastMarkup; },
     setSnapshotFail(value) { failSnapshot = !!value; },
     setFeatureFail(value) { failFeatures = !!value; },
+    setFeatureResponse(value) { currentFeatureResponse = value; },
     setKnownChats(value) {
       currentKnownChats = [...value];
       if (scope.featureData) scope.featureData.knownChats = currentKnownChats;
     },
     async run(action, extra) {
@@ -924,10 +929,193 @@
     assert.doesNotMatch(h.lastMarkup, /暂无可查看的对话记忆/);
     pass('R8-12', 'R8_features_fail_closed', '重试时 features 仍失败：保持 error 和重试按钮', 'extracted-real-mock', 'error 保持；未进入 idle');
   } catch (e) { fail('R8-12', 'R8_features_fail_closed', '重试时 features 仍失败：保持 error 和重试按钮', 'extracted-real-mock', e); }
 }
 
+async function testR9FeatureShape() {
+  const invalidResponses = [
+    ['R9-01', {}, 'knownChats 缺失'],
+    ['R9-02', { knownChats: null }, 'knownChats 为 null'],
+    ['R9-03', { knownChats: 'private:10001' }, 'knownChats 为字符串'],
+    ['R9-04', [], 'features 顶层返回数组'],
+    ['R9-05', { knownChats: ['private:10001', 10002] }, 'knownChats 包含非字符串成员']
+  ];
+  for (const [id, response, label] of invalidResponses) {
+    try {
+      const h = createConsoleHarness({ featureResponse: response });
+      h.scope.data = { status: {} };
+      h.scope.hubPreview = h.oldHub;
+      await h.scope.load();
+      assert.equal(h.scope.hubSnapshotState, 'error');
+      assert.equal(h.scope.hubPreview, null);
+      assert.equal(h.scope.hubSnapshotReadyKey, '');
+      assert.equal(h.scope.hubSnapshotRequestKey, '');
+      assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
+      assert.match(h.lastMarkup, /id="hubFeaturesRetry"/);
+      assert.doesNotMatch(h.lastMarkup, /暂无可查看的对话记忆/);
+      assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
+      pass(id, 'R9_feature_schema', label, 'extracted-real-mock',
+        '结构无效；state=error；不显示空列表和旧 facts');
+    } catch (e) {
+      fail(id, 'R9_feature_schema', label, 'extracted-real-mock', e);
+    }
+  }
+  const writeCases = [
+    ['R9-06', 'forget', {}, 'knownChats 缺失'],
+    ['R9-07', 'clear', { knownChats: null }, 'knownChats 为 null'],
+    ['R9-08', 'consolidate', { knownChats: 'private:10001' }, 'knownChats 类型错误']
+  ];
+  const successText = {
+    forget: '已停止召回这条记忆',
+    clear: '已停止召回本对话的已有记忆',
+    consolidate: '整理结束，可查看反思与来源'
+  };
+  for (const [id, action, response, label] of writeCases) {
+    try {
+      const h = createConsoleHarness({ featureResponse: response });
+      const result = await h.run(action, { id: 'fact-1' });
+      assert.equal(result.ok, false);
+      assert.match(result.error, /最新记忆快照读取失败，请重试/);
+      assert.equal(h.scope.hubSnapshotState, 'error');
+      assert.equal(h.scope.hubPreview, null);
+      assert.equal(h.scope.hubSnapshotReadyKey, '');
+      assert.equal(h.scope.hubSnapshotRequestKey, '');
+      assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
+      assert.match(h.lastMarkup, /hubFeaturesRetry/);
+      assert.doesNotMatch(h.lastMarkup, /暂无可查看的对话记忆/);
+      assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
+      assert.ok(!h.toasts.includes(successText[action]));
+      pass(id, 'R9_feature_schema',
+        `${action} 后 features 结构异常：不得提示成功`,
+        'extracted-real-mock', label + '；error；无成功 toast');
+    } catch (e) {
+      fail(id, 'R9_feature_schema',
+        `${action} 后 features 结构异常：不得提示成功`,
+        'extracted-real-mock', e);
+    }
+  }
+  try {
+    const h = createConsoleHarness({
+      featureResponse: { knownChats: [] }
+    });
+    const result = await h.run('consolidate');
+    assert.equal(h.scope.hubSnapshotState, 'idle');
+    assert.equal(h.scope.hubSelection, '');
+    assert.equal(h.scope.hubPreview, null);
+    assert.match(h.lastMarkup, /暂无可查看的对话记忆/);
+    assert.doesNotMatch(h.lastMarkup, /对话记忆列表读取失败|旧事实不可出现/);
+    assert.ok(!h.toasts.includes(successText.consolidate));
+    pass('R9-09', 'R9_feature_schema',
+      'consolidate 后有效空数组：进入 idle，不提示整理成功',
+      'extracted-real-mock', '有效空数组；idle；无成功 toast');
+  } catch (e) {
+    fail('R9-09', 'R9_feature_schema',
+      'consolidate 后有效空数组：进入 idle，不提示整理成功',
+      'extracted-real-mock', e);
+  }
+  try {
+    const h = createConsoleHarness({
+      featureResponse: { knownChats: [] }
+    });
+    h.scope.data = { status: {} };
+    await h.scope.load();
+    assert.equal(h.scope.hubSnapshotState, 'idle');
+    assert.equal(h.scope.hubSelection, '');
+    assert.equal(h.scope.hubPreview, null);
+    assert.match(h.lastMarkup, /暂无可查看的对话记忆/);
+    assert.doesNotMatch(h.lastMarkup, /对话记忆列表读取失败|hubFeaturesRetry|旧事实不可出现/);
+    pass('R9-10', 'R9_feature_schema',
+      'knownChats 有效空数组：正常空状态',
+      'extracted-real-mock', '有效数组；idle；没有错误重试入口');
+  } catch (e) {
+    fail('R9-10', 'R9_feature_schema',
+      'knownChats 有效空数组：正常空状态',
+      'extracted-real-mock', e);
+  }
+  try {
+    const h = createConsoleHarness({
+      featureResponse: {}
+    });
+    h.scope.data = { status: {} };
+    await h.scope.load();
+    assert.equal(h.scope.hubSnapshotState, 'error');
+    h.setFeatureResponse({
+      knownChats: ['private:10001']
+    });
+    const ok = await h.retry();
+    assert.equal(ok, true);
+    assert.equal(h.loadCalls, 2);
+    assert.equal(h.scope.hubSnapshotState, 'ready');
+    assert.equal(h.scope.hubSnapshotReadyKey, 'private:10001');
+    assert.equal(h.scope.hubSnapshotReadyKey, h.scope.hubSelection);
+    assert.ok(h.snapshotCalls.some(x =>
+      x.key === 'private:10001' && x.action === 'snapshot'
+    ));
+    assert.match(h.lastMarkup, /新事实可见/);
+    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现|对话记忆列表读取失败/);
+    pass('R9-11', 'R9_feature_schema',
+      '结构异常后恢复有效数组：重试重新 load 和 snapshot',
+      'extracted-real-mock', 'error→load→snapshot→ready');
+  } catch (e) {
+    fail('R9-11', 'R9_feature_schema',
+      '结构异常后恢复有效数组：重试重新 load 和 snapshot',
+      'extracted-real-mock', e);
+  }
+  try {
+    const h = createConsoleHarness({
+      featureResponse: { knownChats: null }
+    });
+    h.scope.data = { status: {} };
+    await h.scope.load();
+    await assert.rejects(
+      () => h.retry(),
+      /对话记忆列表读取失败，请重试/
+    );
+    assert.equal(h.scope.hubSnapshotState, 'error');
+    assert.equal(h.scope.hubPreview, null);
+    assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
+    assert.match(h.lastMarkup, /hubFeaturesRetry/);
+    assert.doesNotMatch(h.lastMarkup, /暂无可查看的对话记忆/);
+    pass('R9-12', 'R9_feature_schema',
+      '重试后仍返回异常结构：继续 error 并保留重试入口',
+      'extracted-real-mock', 'error 持续；无空列表误判');
+  } catch (e) {
+    fail('R9-12', 'R9_feature_schema',
+      '重试后仍返回异常结构：继续 error 并保留重试入口',
+      'extracted-real-mock', e);
+  }
+  try {
+    let resolveSnapshot;
+    const h = createConsoleHarness({
+      snapshotHandler: () => new Promise(resolve => {
+        resolveSnapshot = resolve;
+      })
+    });
+    const pending = h.request('private:10001');
+    assert.equal(typeof resolveSnapshot, 'function');
+    // 模拟 snapshot 请求期间，当前 features 被新的无效响应替换。
+    // 不直接修改 hubSnapshotState。
+    h.scope.featureData = {};
+    resolveSnapshot({ memoryHub: h.newHub });
+    const ok = await pending;
+    assert.equal(ok, false);
+    assert.equal(h.scope.hubSnapshotState, 'error');
+    assert.equal(h.scope.hubPreview, null);
+    assert.equal(h.scope.hubSnapshotReadyKey, '');
+    assert.equal(h.scope.hubSnapshotRequestKey, '');
+    assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
+    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现|新事实可见/);
+    pass('R9-13', 'R9_feature_schema',
+      '旧 snapshot 晚到但 features 结构已无效：不得进入 ready',
+      'extracted-real-mock', '旧响应被拒绝；error 保持');
+  } catch (e) {
+    fail('R9-13', 'R9_feature_schema',
+      '旧 snapshot 晚到但 features 结构已无效：不得进入 ready',
+      'extracted-real-mock', e);
+  }
+}
+
 function testR7OwnerRequest() {
   const positives = [
     ['R7-25', '换上红色连衣裙', '红色连衣裙'],
     ['R7-26', '换成蓝色衣服', '蓝色衣服'],
     ['R7-27', '请穿上白色衬衫', '白色衬衫']
@@ -1014,10 +1202,11 @@
 await testR6();
 await testR6FinalRender();
 await testR6FailClosed();
 await testR6WriteRefresh();
 await testR8FeatureFailClosed();
+await testR9FeatureShape();
 testR7();
 testR7OwnerRequest();
 testRegression();
 
 const passed = results.filter(r => r.pass).length;
```

## `tests/export-matrices.py`

```diff
--- round8/tests/export-matrices.py
+++ round9/tests/export-matrices.py
@@ -1,9 +1,9 @@
 import csv, json
 from pathlib import Path
 
-root = Path(r'D:\iT\dsh-recall-readonly-round8-patch-20261203')
+root = Path(r'D:\iT\dsh-recall-readonly-round9-patch-20261203')
 res = json.loads((root / 'tests' / 'results.json').read_text(encoding='utf-8'))['results']
 
 r6_class = {
     'R6-01': '第六轮保留：search 不覆盖 snapshot',
     'R6-02': '第六轮保留：snapshot 成功更新 preview',
@@ -118,5 +118,38 @@
 reg = [x for x in res if x['suite'] == 'regression']
 write('REGRESSION_TEST_MATRIX.csv',
       ['id', 'scenario', 'expected', 'actual', 'pass', 'detail'],
       [[x['id'], x['name'], '保留既有行为与生产边界', x['detail'], 'PASS' if x['pass'] else 'FAIL', x['detail']] for x in reg])
 print({'r6': len(r6), 'r8': len(r8), 'r7_owner': len(r7), 'regression': len(reg), 'total': len(res)})
+
+r9 = [x for x in res if x['suite'] == 'R9_feature_schema']
+r9_class = {
+    'R9-01': '结构异常：knownChats 缺失',
+    'R9-02': '结构异常：knownChats 为 null',
+    'R9-03': '结构异常：knownChats 为字符串',
+    'R9-04': '结构异常：features 顶层返回数组',
+    'R9-05': '结构异常：knownChats 含非字符串成员',
+    'R9-06': 'forget 后 features 结构异常：不得提示成功',
+    'R9-07': 'clear 后 features 结构异常：不得提示成功',
+    'R9-08': 'consolidate 后 features 结构异常：不得提示成功',
+    'R9-09': 'consolidate 后有效空数组：idle，不提示整理成功',
+    'R9-10': 'knownChats 有效空数组：正常空状态',
+    'R9-11': '结构异常后恢复有效数组：重试重新 load 和 snapshot',
+    'R9-12': '重试后仍返回异常结构：继续 error 并保留重试入口',
+    'R9-13': '旧 snapshot 晚到但 features 结构已无效：不得进入 ready',
+}
+r9_toast = {
+    'R9-01': '(无成功提示)', 'R9-02': '(无成功提示)', 'R9-03': '(无成功提示)',
+    'R9-04': '(无成功提示)', 'R9-05': '(无成功提示)',
+    'R9-06': '最新记忆快照读取失败，请重试',
+    'R9-07': '最新记忆快照读取失败，请重试',
+    'R9-08': '最新记忆快照读取失败，请重试',
+    'R9-09': '(无成功提示；写入后进入 idle)',
+    'R9-10': '(无成功提示)',
+    'R9-11': '(retry 成功，无写操作成功提示)',
+    'R9-12': '(抛错，无成功提示)',
+    'R9-13': '(旧 snapshot 被拒绝，无成功提示)',
+}
+write('R9_FEATURE_SHAPE_TEST_MATRIX.csv',
+      ['id', 'class', 'scenario', 'expected', 'actual', 'toast', 'pass', 'detail'],
+      [[x['id'], r9_class.get(x['id'], ''), x['name'], '无效结构必须 error；有效空数组才 idle', x['detail'], r9_toast.get(x['id'], ''), 'PASS' if x['pass'] else 'FAIL', x['detail']] for x in r9])
+print({'r6': len(r6), 'r8': len(r8), 'r9': len(r9), 'r7_owner': len(r7), 'regression': len(reg), 'total': len(res)})```
