# R6 + R7 第五轮沙盒修订 Diff

基线：第四轮固定提交 `3a2153baa2dacf125cd8f3d97c91a290fc6138d7`。

## index.js

```diff
--- a/index.js
+++ b/index.js
@@ -6224,9 +6224,9 @@
     });
     // 默认只计算、不写盘。
     if(!persist||!privateOwner)return value;
-    // 只有明确号主换装或可靠日程服装，且 outfit 非空时才允许持久化。
-    const persistableSource =
-      value?.source==='owner-request'||value?.source==='schedule';
+    // 第四轮已确认 schedule 来源可能只是模型计划/补全，不能作为事实持久化；
+    // 本轮仅保留号主明确换装的写盘资格，schedule 只作为只读上下文。
+    const persistableSource = value?.source==='owner-request';
     if(!persistableSource||!String(value?.outfit||'').trim())
       return value;
     // 只有五个语义字段全部一致，才判定值未变化。
```

## console.html

```diff
--- a/console.html
+++ b/console.html
@@ -797,11 +797,12 @@
       thoughts = r[5];
       storage = r[6];
       featureData = r[7]; deviceProfileData = r[8]; mobileUiPolicy(); initNavigation();
-      hubPreview=null;hubSearchResult='';if(hubSelection)try{hubPreview=(await api('POST','/im-bridge/features/memory-hub',{key:hubSelection,action:'snapshot'})).memoryHub;}catch{};
+      hubPreview=null;hubSearchResult='';if(!featureData){hubSnapshotState='error';}else{hubSnapshotState=hubSelection?'loading':'idle';if(hubSelection)try{var snap=await api('POST','/im-bridge/features/memory-hub',{key:hubSelection,action:'snapshot'});if(!snap?.memoryHub)throw Error('empty memory-hub snapshot');hubPreview=snap.memoryHub;hubSnapshotState='ready';}catch(e){hubPreview=null;hubSnapshotState='error';};}
       lastSnapshotAt = Date.now();
       renderPill(); renderPane();
     }).catch(function (e) {
       toast('读取失败：' + e.message);
+      if (data && hubSelection) { hubSnapshotState='error'; hubPreview=null; renderPane(); }
       if (!data) {
         $('pane').innerHTML = '<div class="loading-state"><h1>暂时无法加载控制台</h1><p>' + esc(e.message) + '</p><button class="primary" id="retryLoad">重新加载</button></div>';
         $('retryLoad').onclick = load;
@@ -2826,7 +2827,7 @@
     if($('careSave'))$('careSave').onclick=async function(){if(featureData?.expressionRevision!=='20261025-expression-v1')return toast('请完整退出并重新打开DSH后再保存表达设置');var button=this;button.disabled=true;try{await api('POST','/im-bridge/settings',{companion:{enabled:$('careEnabled').checked,continuity:$('careContinuity').checked,respectPauses:$('carePauses').checked,waitMode:$('careWait').value,expressionMode:$('careExpression').value,casualInitiative:$('careCasual').checked,maxBubbles:Number($('careBubbles').value),maxReplyChars:Number($('careChars').value)||0,allowRepetition:$('careRepeat').checked}});await load();toast('相处方式已保存，下一轮生效');}catch(error){toast('保存失败：'+error.message);}finally{if(button.isConnected)button.disabled=false;}};
   }
 
-  var lifePersona='',calendarSelection='',hubSelection='',hubPreview=null,hubSearchResult='';
+  var lifePersona='',calendarSelection='',hubSelection='',hubPreview=null,hubSearchResult='',hubSnapshotState='idle';
   function personaLabel(id){var p=(data.settings.personae||[]).filter(p=>p.id===id)[0];return p?.name||({whale:'大米鲸鱼娘',legacy:'旧记录（人设未标记）',config:'自我（空卡）'}[id]||id);}
   function calendarReady(){return ['20261025-calendar-v1','20261025-calendar-v2'].includes(featureData?.calendar?.revision);}
   function minuteLabel(n){return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}
@@ -2908,9 +2909,11 @@
   }
   function sharedMemoryMarkup(){
     var keys=(featureData?.knownChats||[]).filter(k=>/^(private|group):\d+$/.test(k));
-    if(!keys.includes(hubSelection)){hubSelection=keys.includes(featureData?.memoryHub?.meta?.key)?featureData.memoryHub.meta.key:keys[0]||'';hubPreview=null;}
-    var m=hubPreview||featureData?.memoryHub;
+    if(!keys.includes(hubSelection)){hubSelection=keys.includes(featureData?.memoryHub?.meta?.key)?featureData.memoryHub.meta.key:keys[0]||'';hubPreview=null;if(featureData)hubSnapshotState='idle';}
+    var m=hubSnapshotState==='ready'?hubPreview:(hubSnapshotState==='idle'?hubPreview||featureData?.memoryHub:null);
     var out='<div class="card"><h2>共享经历与个人记忆</h2><p class="muted">同一 QQ 账号、同一对话的用户事实和历史资料可跨人设查阅，原话保留说话者与来源角色。每个人设的主观反思、关系称呼和未完事项分别保存；换人设仍会新建聊天上下文。同一人设的核心性格、自身实际经历与通用知识跨场合连续；私人原文和关系细节按来源保留。</p><label class="field">查看对话<select id="hubScope">'+keys.map(k=>'<option value="'+esc(k)+'"'+(k===hubSelection?' selected':'')+'>'+esc(notesLabel(k))+'</option>').join('')+'</select></label>';
+    if(hubSnapshotState==='loading')return out+'<p class="muted">正在读取最新记忆快照…</p></div>';
+    if(hubSnapshotState==='error')return out+'<p class="muted">最新记忆快照读取失败，请重试</p><div class="btnrow"><button id="hubSnapshotRetry">重试</button></div></div>';
     if(!m?.available)return out+'<p class="muted">开启记忆并选中已允许的对话后，可查看本地记忆。</p></div>';
     out+='<p class="muted">原始记录 '+Number(m.sources||0)+' 条 · 已确认事实 '+(m.facts||[]).length+' 条 · 当前人设摘记 '+(m.diaries||[]).length+' 篇</p><p class="muted">'+esc(m.retrieval)+'</p>';
     if(m.ownReflection)out+='<details><summary>当前人设的主观反思</summary><p>'+esc(m.ownReflection.text)+'</p><small>这是角色理解，不是用户事实。</small></details>';
@@ -2920,11 +2923,26 @@
   }
   function bindSharedMemory(){
     async function act(action,extra){
-      var r=await api(
-        'POST',
-        '/im-bridge/features/memory-hub',
-        Object.assign({action,key:hubSelection},extra||{})
-      );
+      if(action==='snapshot'){
+        hubSnapshotState='loading';
+        hubPreview=null;
+        renderPane();
+      }
+      var r;
+      try{
+        r=await api(
+          'POST',
+          '/im-bridge/features/memory-hub',
+          Object.assign({action,key:hubSelection},extra||{})
+        );
+      }catch(e){
+        if(action==='snapshot'){
+          hubSnapshotState='error';
+          hubPreview=null;
+          renderPane();
+        }
+        throw e;
+      }
       if(action==='search'){
         // 搜索只更新搜索结果，不覆盖当前记忆快照。
         hubSearchResult=r.result?.text||'未找到相关来源';
@@ -2932,15 +2950,29 @@
         return;
       }
       if(action==='snapshot'){
+        if(!r?.memoryHub){
+          hubSnapshotState='error';
+          hubPreview=null;
+          renderPane();
+          throw new Error('最新记忆快照读取失败，请重试');
+        }
         hubPreview=r.memoryHub;
+        hubSnapshotState='ready';
         renderPane();
         return;
       }
       if(['forget','clear','consolidate'].includes(action)){
-        // 后端写操作成功后重新拉取 features 与显式 memory-hub snapshot。
+        // 写操作成功后先进入 loading，再重新读取 features 与显式 memory-hub snapshot。
+        hubSnapshotState='loading';
+        hubPreview=null;
+        renderPane();
         var loaded=await load();
-        if(loaded===false||(hubSelection&&!hubPreview))
-          throw new Error('最新记忆快照刷新失败，未更新界面');
+        if(loaded===false){
+          hubSnapshotState='error';
+          hubPreview=null;
+          renderPane();
+          throw new Error('最新记忆快照读取失败，请重试');
+        }
         return;
       }
       hubPreview=r.memoryHub;
@@ -2951,6 +2983,7 @@
     if($('hubConsolidate'))$('hubConsolidate').onclick=async function(){this.disabled=true;try{await act('consolidate');toast('整理结束，可查看反思与来源');}catch(e){toast(e.message);if(this.isConnected)this.disabled=false;}};
     if($('hubClear'))$('hubClear').onclick=async()=>{if(await askConfirm('停止召回此账号、此对话所有人设的已有共享记忆与个人摘记？原始记录保留，新消息将重新积累；其他联系人不受影响。'))act('clear').catch(e=>toast(e.message));};
     document.querySelectorAll('[data-hub-forget]').forEach(b=>{b.onclick=()=>act('forget',{id:b.dataset.hubForget}).catch(e=>toast(e.message));});
+    if($('hubSnapshotRetry'))$('hubSnapshotRetry').onclick=()=>act('snapshot').catch(e=>toast(e.message));
   }
   function viewMemoryBasic(){
     var mem=data.settings.memory||{};
```
