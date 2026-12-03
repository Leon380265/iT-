# R6 + R7 第四轮沙盒修订 Diff

基线：第三轮固定提交 `e92e5c5351f0d19eb3094c43806591540a0a8369`。

## index.js

```diff
--- a/index.js
+++ b/index.js
@@ -6210,41 +6210,38 @@
     try{
       scene=lifeMemory?.lifeScene(calendarRole(p.id).meta)||{};
     }catch{}
-    // 严格限制历史范围：
-    // 当前私聊只使用当前私聊；当前群聊只使用当前群。
-    // 不允许群聊借用私聊历史推断服装。
-    const recent=messages.filter(r=>
-      r.chat===chat.key&&
-      (r.accountId||'')===(settings.activeAccountId||'')&&
-      r.personaId===p.id&&
-      calendarNow(r.time,'Asia/Shanghai').day===day
-    ).map((r,i,rows)=>({
-      ...r,
-      request:r.dir==='out'
-        ? [...rows.slice(0,i)].reverse()
-            .find(v=>v.chat===r.chat&&v.dir==='in')?.text||''
-        : ''
-    }));
+    // 服装状态不再从聊天历史推断，避免模型自己的出站回复成为持久化事实。
     const privateOwner=
       chat.kind==='private'&&chat.isOwner===true;
     const value=sharedPersonaOutfit({
       stored,
       day,
       scene,
-      history:recent,
+      history:[],
       request,
       owner:privateOwner,
       baseline:p.prompt||''
     });
     // 默认只计算、不写盘。
     if(!persist||!privateOwner)return value;
-    // 值未变化时不写盘。
-    if(JSON.stringify(stored??null)===JSON.stringify(value??null))
+    // 只有明确号主换装或可靠日程服装，且 outfit 非空时才允许持久化。
+    const persistableSource =
+      value?.source==='owner-request'||value?.source==='schedule';
+    if(!persistableSource||!String(value?.outfit||'').trim())
       return value;
-    featureState.localPersonaState||={};
-    featureState.localPersonaState[id]=value;
+    // 只有五个语义字段全部一致，才判定值未变化。
+    const samePersonaState=(a,b)=>['day','outfit','headwear','source','sceneKey']
+      .every(key=>Object.is(a?.[key],b?.[key]));
+    if(samePersonaState(stored,value))
+      return value;
+    const stateMap=featureState.localPersonaState||={};
+    const hadPrevious=Object.prototype.hasOwnProperty.call(stateMap,id);
+    const previous=stateMap[id];
+    stateMap[id]=value;
     if(!saveFeatures()){
-      log('local persona outfit state persistence failed');
+      if(hadPrevious)stateMap[id]=previous;
+      else delete stateMap[id];
+      log('local persona outfit state persistence failed; memory state restored');
     }
     return value;
   }
```

## console.html

```diff
--- a/console.html
+++ b/console.html
@@ -2919,7 +2919,33 @@
     out+='<label class="field">试查记忆<input id="hubQuery" placeholder="例如：以前聊过的画册"></label><div class="btnrow"><button id="hubSearch">检索来源</button><button id="hubConsolidate" class="small">整理当前人设记忆</button><button id="hubClear" class="danger small">停止召回本对话的已有记忆</button></div><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:340px;overflow:auto">'+esc(hubSearchResult)+'</pre><p class="muted">整理结果和来源记录保存在本地，不向 QQ 发送维护回执。停止召回会在同步时保留标记，原始记录留作查证。</p></div>';return out;
   }
   function bindSharedMemory(){
-    async function act(action,extra){var r=await api('POST','/im-bridge/features/memory-hub',Object.assign({action,key:hubSelection},extra||{}));hubPreview=r.memoryHub;if(action==='search')hubSearchResult=r.result?.text||'未找到相关来源';renderPane();}
+    async function act(action,extra){
+      var r=await api(
+        'POST',
+        '/im-bridge/features/memory-hub',
+        Object.assign({action,key:hubSelection},extra||{})
+      );
+      if(action==='search'){
+        // 搜索只更新搜索结果，不覆盖当前记忆快照。
+        hubSearchResult=r.result?.text||'未找到相关来源';
+        renderPane();
+        return;
+      }
+      if(action==='snapshot'){
+        hubPreview=r.memoryHub;
+        renderPane();
+        return;
+      }
+      if(['forget','clear','consolidate'].includes(action)){
+        // 后端写操作成功后重新拉取 features 与显式 memory-hub snapshot。
+        var loaded=await load();
+        if(loaded===false||(hubSelection&&!hubPreview))
+          throw new Error('最新记忆快照刷新失败，未更新界面');
+        return;
+      }
+      hubPreview=r.memoryHub;
+      renderPane();
+    }
     if($('hubScope'))$('hubScope').onchange=function(){hubSelection=this.value;hubSearchResult='';act('snapshot').catch(e=>toast(e.message));};
     if($('hubSearch'))$('hubSearch').onclick=()=>act('search',{query:$('hubQuery').value}).catch(e=>toast(e.message));
     if($('hubConsolidate'))$('hubConsolidate').onclick=async function(){this.disabled=true;try{await act('consolidate');toast('整理结束，可查看反思与来源');}catch(e){toast(e.message);if(this.isConnected)this.disabled=false;}};
```
