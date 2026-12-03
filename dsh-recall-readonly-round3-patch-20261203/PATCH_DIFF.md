# PATCH_DIFF

基线：`index.before.js` 978,507 B / `FD305900...D7`  
修改后：`source/index.js` 981,405 B / `BFD945...16DB`

本 diff 只包含 `index.js` 的文本差异。`local-persona-state.js`、`memory-hub.js` 未修改。

```diff
--- evidence/baseline/index.before.js
+++ source/index.js
@@ -155,7 +155,9 @@
 
 export const name = isDesktop?'dsh-im-bridge':'dsh-im-bridge-mobile';
 /** The Session Remote controller is the only service this bridge needs. */
-export const inject = ['sessionController'];
+export const inject = isDesktop
+  ? ['sessionController', 'connection']
+  : ['sessionController'];
 
 const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
 const DEFAULT_MAX_REPLY_CHARS = 1500;
@@ -6188,19 +6190,63 @@
     });
     return localInitiative.tick();
   }
-  function localCurrentPersonaState(chat,request=''){
-    const p=activePersona(chat.key),id=personaStateId(settings.activeAccountId,p),day=calendarNow(Date.now(),'Asia/Shanghai').day;
-    // 子 Agent 会话禁止写共享服装状态：只回读已存值，绝不落盘（写点自我保护，不依赖上层拦截）。
-    if(settings.agentIsolation?.enabled===true&&parseAgentKey(chat.key)){
-      const stored=featureState.localPersonaState?.[id];
-      if(stored&&stored.day===day)return {outfit:stored.outfit||'',headwear:stored.headwear||'',day:stored.day};
+  function localCurrentPersonaState(chat,request='',{persist=false}={}){
+    const p=activePersona(chat.key);
+    const id=personaStateId(settings.activeAccountId,p);
+    const day=calendarNow(Date.now(),'Asia/Shanghai').day;
+    const stored=featureState.localPersonaState?.[id];
+    // 所有子 Agent 会话都只读，不允许更新共享服装状态。
+    if(parseAgentKey(chat.key)){
+      if(stored&&stored.day===day){
+        return {
+          outfit:stored.outfit||'',
+          headwear:stored.headwear||'',
+          day:stored.day
+        };
+      }
       return {outfit:'',headwear:'',day};
     }
+    let scene={};
+    try{
+      scene=lifeMemory?.lifeScene(calendarRole(p.id).meta)||{};
+    }catch{}
+    // 严格限制历史范围：
+    // 当前私聊只使用当前私聊；当前群聊只使用当前群。
+    // 不允许群聊借用私聊历史推断服装。
+    const recent=messages.filter(r=>
+      r.chat===chat.key&&
+      (r.accountId||'')===(settings.activeAccountId||'')&&
+      r.personaId===p.id&&
+      calendarNow(r.time,'Asia/Shanghai').day===day
+    ).map((r,i,rows)=>({
+      ...r,
+      request:r.dir==='out'
+        ? [...rows.slice(0,i)].reverse()
+            .find(v=>v.chat===r.chat&&v.dir==='in')?.text||''
+        : ''
+    }));
+    const privateOwner=
+      chat.kind==='private'&&chat.isOwner===true;
+    const value=sharedPersonaOutfit({
+      stored,
+      day,
+      scene,
+      history:recent,
+      request,
+      owner:privateOwner,
+      baseline:p.prompt||''
+    });
+    // 默认只计算、不写盘。
+    if(!persist||!privateOwner)return value;
+    // 值未变化时不写盘。
+    if(JSON.stringify(stored??null)===JSON.stringify(value??null))
+      return value;
     featureState.localPersonaState||={};
-    let scene={};try{scene=lifeMemory?.lifeScene(calendarRole(p.id).meta)||{};}catch{}
-    const recent=messages.filter(r=>(r.accountId||'')===(settings.activeAccountId||'')&&r.personaId===p.id&&calendarNow(r.time,'Asia/Shanghai').day===day).map((r,i,rows)=>({...r,request:r.dir==='out'?[...rows.slice(0,i)].reverse().find(v=>v.chat===r.chat&&v.dir==='in')?.text||'':''}));
-    const value=sharedPersonaOutfit({stored:featureState.localPersonaState[id],day,scene,history:recent,request,owner:chat.isOwner===true,baseline:p.prompt||''});
-    featureState.localPersonaState[id]=value;saveFeatures();return value;
+    featureState.localPersonaState[id]=value;
+    if(!saveFeatures()){
+      log('local persona outfit state persistence failed');
+    }
+    return value;
   }
   async function askConversationAnalysis(system,input,tokens,meta,timeoutMs=45000){
     const key=String(meta?.key||(settings.localChat?.enabled&&settings.owners[0]?'private:'+settings.owners[0]:''));
@@ -6289,11 +6335,26 @@
     await prepareCalendarContext(chat,payload,shared,text,{local:true,signal:controller.signal,current:()=>localScopeCurrent(scope)});
     if(controller.signal.aborted||!localScopeCurrent(scope))return true;
     const wantsOutfit=contextTopicsFor(String(payload._bridgeMemoryUserText||text),{history:history.slice(-2).map(r=>({text:r.content}))}).includes('outfit');
-    let personaState=wantsOutfit?localCurrentPersonaState(chat,String(payload._bridgeMemoryUserText||text)):undefined;
+    const wardrobeRequest=String(payload._bridgeMemoryUserText||text);
+    let personaState=wantsOutfit
+      ?localCurrentPersonaState(
+          chat,
+          wardrobeRequest,
+          {
+            persist:
+              chat.kind==='private'&&
+              chat.isOwner===true&&
+              wardrobeRequest.trim().length>0
+          }
+        )
+      :undefined;
     const packed=localSharedContext(shared);
     const currentMood=soulFor(chat.key).mood,delivery=moodDelivery(currentMood,{config:settings.mood});
     const imagePlan=localImagePlan(chat,text),personaImage=localPersonaReference(chat,text,imagePlan);
-    if(imagePlan?.ownPortrait&&!personaState)personaState=localCurrentPersonaState(chat,String(payload._bridgeMemoryUserText||text));
+    if(imagePlan?.ownPortrait&&!personaState)personaState=localCurrentPersonaState(
+      chat,
+      String(payload._bridgeMemoryUserText||text)
+    );
     if(imagePlan?.ownPortrait&&personaState?.outfit&&!imagePlan.lifeContext?.override?.outfit)imagePlan.lifeContext={...imagePlan.lifeContext,outfit:personaState.outfit};
     const turnContext={groupSpeaker:chat.kind==='group'?{id:String(payload.user_id||chat.userId||''),name:String(payload.sender?.card||payload.sender?.nickname||'')}:null,personaState,mediaHistory:localMediaHistory(chat),recordScope:{accountId:scope.accountId,personaId:scope.personaId,chat:chat.key,auditId:''},toolsEnabled:payload._bridgeModelCapabilities?.features?.tools?.supported!==false,judgeMood:shouldJudgeMood(currentMood,payload._bridgeMemoryUserText||text,settings.mood),mood:{score:currentMood.score,dims:currentMood.dims},moodConfig:{enabled:settings.mood?.enabled,confidence:settings.mood?.confidence},voiceEmotion:delivery.emotion,features:packed.counts,waitStyle:personaWaitStyle(preset),recentWaitNotices:localWaitHistory(scope),imagePlan,personaImage};
     turnContext.personaReferenceDiagnostics=localPersonaReferenceDiagnostics(chat,turnContext.imagePlan,turnContext.personaImage);
@@ -8966,13 +9027,45 @@
       return {ok:true,result:{...result,file:undefined,charts:(result.charts||[]).map(({file,...c})=>({...c,url:'/im-bridge/music-chart?name='+encodeURIComponent(basename(file))}))},interpretation};
     }
     if(route==='memory-hub'){
-      const key=String(body.key||panelOperationKey(''));if(!chatKeyValid(key)||!recordsAllowed(key))throw Error('该对话不在允许范围');const m=hubMeta(key);let result;
-      if(body.action==='search')result=await memoryHub.recall(m,String(body.query||''),{maxChars:4500});
-      else if(body.action==='consolidate')result=await memoryHub.maintain(m,{force:true});
-      else if(body.action==='forget'){result=memoryHub.forget(m,String(body.id||''));clearHandoff(key);}
-      else if(body.action==='clear'){result=memoryHub.clear(m);clearHandoff(key);}
-      else if(body.action&&body.action!=='snapshot')throw Error('未知共享记忆操作');
-      return {ok:true,result,memoryHub:memoryHub.snapshot(m)};
+      const key=String(body.key||panelOperationKey(''));if(!chatKeyValid(key)||!recordsAllowed(key))throw Error('该对话不在允许范围');const m=hubMeta(key);
+      if(body.action==='search'){
+        const result=await memoryHub.recall(
+          m,
+          String(body.query||''),
+          {
+            maxChars:4500,
+            readOnly:true
+          }
+        );
+        return {ok:true,result};
+      }
+      if(body.action==='snapshot'){
+        return {
+          ok:true,
+          memoryHub:memoryHub.snapshot(m)
+        };
+      }
+      if(body.action==='consolidate'){
+        const result=await memoryHub.maintain(m,{force:true});
+        return {ok:true,result};
+      }
+      if(body.action==='forget'){
+        const result=memoryHub.forget(m,String(body.id||''));
+        clearHandoff(key);
+        return {
+          ok:true,
+          result:{changed:true}
+        };
+      }
+      if(body.action==='clear'){
+        const result=memoryHub.clear(m);
+        clearHandoff(key);
+        return {
+          ok:true,
+          result:{changed:true}
+        };
+      }
+      throw Error('未知共享记忆操作');
     }
     if(route==='memory')throw Error('旧版分条记忆入口已移除，请使用日历记忆管理');
     if(route==='profile'){
@@ -9006,11 +9099,50 @@
     if(route==='backup-restore')return backupRestore(body);
     throw new Error('不支持的功能操作');
   }
+  function rejectFeatureRequest(req, res) {
+    const connection = ctx.connection;
+    if (!connection || typeof connection.requestRejection !== 'function') {
+      req.resume?.();
+      jsonResponse(res, 503, {
+        error: '认证服务不可用，已拒绝访问'
+      });
+      return true;
+    }
+    let rejection;
+    try {
+      rejection = connection.requestRejection(req);
+    } catch (error) {
+      log('feature authentication failed closed: ' +
+        String(error?.message || error).slice(0, 180));
+      rejection = 403;
+    }
+    if (rejection !== undefined) {
+      const status = rejection === 401 ? 401 : 403;
+      req.resume?.();
+      jsonResponse(res, status, {
+        error: status === 401
+          ? '需要通过已登录的桌面端访问'
+          : '当前请求未获授权'
+      });
+      return true;
+    }
+    return false;
+  }
+
   function registerFeatureRoutes(server) {
     function rememberEndpoint(){}
     ctx.effect(()=>{let disposed=false,close=null;void createMobileEndpoint({dataDir:cfg.dataDir,act:body=>featureAction('phone',body),status:()=>({version:PLUGIN_VERSION,edition:isDesktop?'desktop':'mobile',requiresComputer:false,connected:socket?.ready===true,paused:accountPaused,modelConfigured:!!effectiveModel(),phoneBackend:'dshbox-pilot',records:messages.length,personae:settings.personae.length})}).then(stop=>{if(disposed)stop();else close=stop;}).catch(()=>log('手机本地客户端服务启动失败'));return()=>{disposed=true;close?.();};});
-    ctx.effect(()=>server.register({kind:'exact',path:'/im-bridge/features',handler:(req,res)=>{rememberEndpoint(req);jsonResponse(res,200,featureSnapshot());}}));
+    ctx.effect(()=>server.register({
+      kind:'exact',
+      path:'/im-bridge/features',
+      handler:(req,res)=>{
+        if (rejectFeatureRequest(req, res)) return;
+        rememberEndpoint(req);
+        jsonResponse(res,200,featureSnapshot());
+      }
+    }));
     for(const route of ['delivery-check','qzone','bilibili','companion','singing','music','memory-hub','phone','persona-growth','sharing','learning','wallet','calendar','companion-state','memory','profile','reliability','retry','inbox-retry','withdraw','regenerate','correction','backup-export','backup-preview','backup-restore'])ctx.effect(()=>server.register({kind:'exact',path:'/im-bridge/features/'+route,handler:(req,res)=>{
+      if (rejectFeatureRequest(req, res)) return;
       if(req.method!=='POST')return jsonResponse(res,405,{error:'需要 POST 请求'});
       const origin=req.headers?.origin;if(origin){try{if(new URL(origin).host!==req.headers.host)return jsonResponse(res,403,{error:'请求来源不匹配'})}catch{return jsonResponse(res,403,{error:'请求来源无效'})}}
       rememberEndpoint(req);
@@ -11275,8 +11407,17 @@
       for(const topic of topics) {
         valid();
         if(topic==='outfit') {
-          // Only the genuine current human message may update the shared wardrobe.
-          const value=localCurrentPersonaState(chat,String(options.trustedWords||''));
+          const trustedWords=String(options.trustedWords||'');
+          const value=localCurrentPersonaState(
+            chat,
+            trustedWords,
+            {
+              // 只有真实号主私聊消息经过 prepareCalendarContext
+              // 传入 trustedWords 时，才允许进行状态更新。
+              // 直接调用 bridge_context 没有 trustedWords，默认只读。
+              persist:privateOwner&&trustedWords.trim().length>0
+            }
+          );
           sections.outfit={outfit:value.outfit||'',headwear:value.headwear||'',day:value.day,coverage:value.outfit?'当前共享人设服装；私聊、群聊与自拍共用此状态':'当前服装未知，不从旧对话猜测'};
         } else if(topic==='scene'||topic==='schedule') {
           const scene=lifeMemory?.lifeScene(meta),planned=lifeMemory?.plannedScene?.(meta);
```

## 未修改文件

- `source/local-persona-state.js`：与基线字节、SHA256 完全一致。
- `source/memory-hub.js`：与基线字节、SHA256 完全一致。
- 生产 `D:\iT\dsh-im-bridge\index.js`：未写入。
- 生产 `D:\iT\dsh-home\im-bridge\settings.json`：未写入。
- `app.asar`：未写入。
