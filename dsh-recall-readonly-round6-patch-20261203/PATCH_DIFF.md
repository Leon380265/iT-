# 第六轮补丁差异（第五轮固定提交 → 第六轮）

基线：`3a1da0b774c570c42ac801e2b7c92ce7464d68f2`；仅列修改文件。

## `index.js`

```diff
--- round5/index.js
+++ round6/index.js
@@ -8702,7 +8702,7 @@
   }
   function growthSnapshot(){const metas=[...calendarRoles().map(r=>r.meta),...lifeMemory?.scopes()||[]].filter(m=>m.accountId===(settings.activeAccountId||'')&&(!m.key||recordsAllowed(m.key)));const unique=[...new Map(metas.map(m=>[JSON.stringify([m.key,m.personaId]),m])).values()];return {config:settings.personaGrowth,busy:personaGrowth?.busy()||false,scopes:unique.map(m=>personaGrowth?.snapshot(m)).filter(Boolean)};}
   function featureSnapshot() {
-    return { inputBudget:{...promptBudget.snapshot(),last:featureState.inputStats||null}, mediaTasks:(featureState.mediaTasks||[]).filter(j=>j.accountId===(settings.activeAccountId||'')&&recordsAllowed(j.chat)).slice(-100),qqActions:(featureState.qqActions||[]).filter(j=>j.accountId===(settings.activeAccountId||'')).slice(-160),groupConversationRevision:'20261027-natural-listening-v2',personaGrowth:growthSnapshot(),capabilityHealth:capabilityHealth(),lifeExecution:lifeExecution?.snapshot(calendarMeta('',activePersona().id))||null,expressionLearning:expressionLearning?.snapshot(learningMeta(panelOperationKey('')))||null,agency:agencyTools?.status()||{revision:AGENCY_REVISION,registered:false,config:settings.agency},imageInput:{...imageInputStatus},deviceActivity:(featureState.deviceActivity||[]).filter(x=>x.accountId===(settings.activeAccountId||'')).slice(-40),phone:{config:settings.phone,status:phoneLastStatus,autonomy:phoneInitiativeState(),learningTool:phoneLearningToolRegistered},videoPlusRevision:'20261026-video-plus-v1',growthRevision:'20261102-daily-observation-v1',phoneRevision:'20261027-phone-learning-v1',learning:learningSnapshot(),wallet:wallet?.snapshot()||null,calendar:calendarSnapshot(),expressionRevision:'20261025-expression-v1',mediaSharingRevision:'20261026-sharing-v2',publicMemeKnowledge:memeKnowledge.stats(),photoRulesRevision:'20261028-image-first-schedule-detail-v4',mediaIntentRevision:'20261028-contextual-media-v4',moodRevision:'20261026-emotion-v2',moodConfig:settings.mood,websites:websiteReader?websiteReader.snapshot(learningMeta(panelOperationKey(''))):{config:settings.websites,records:[]},contactPolicyRevision:'20261028-recipient-identity-v1',soulByChat:Object.fromEntries(Object.keys(featureState.companionSoul||{}).filter(recordsAllowed).map(key=>[key,{mood:moodState(soulFor(key).mood,Date.now(),settings.mood),experiences:soulFor(key).experiences,lastAnalysis:soulFor(key).lastAnalysis||null}])),companionRevision:'20261024-care-v1',memoryEngineRevision:'20261024-auto-recall-v1',memoryMode:settings.memory.mode,memoryEngine:'MiniSearch 7.2.0 + evidence policy',videoCapability:{...videoReader.status(),modules:MEDIA_MODULE_STATUS},companion:settings.companion,personaImageRevision:'20261024-persona-v1',personaImages:personaImageSnapshot(),consolidationRevision:'20261026-consolidation-v1',initiativeRevision:'20261026-unified-initiative-v1',operationContextRevision:'20261026-context8-v1',operationContextSize:8,voiceStudioRevision:'20261026-breeze-context-v3',memoryRevision:'20261023-memory-v2',imageStudioRevision:'20261027-param-autosave-v4',imagePromptModelRevision:'20261027-prompt-language-v2',conversationRevision:'20261024-dialogue-v2',memoryHub:memoryHub?.snapshot(hubMeta(panelOperationKey('')))||null,memoryIsolation:{mode:'shared-evidence-separated-persona',workspaceRoot:chatWorkspaceRoot},memoryStatus:Object.fromEntries(Object.entries(featureState.memoryStatus||{}).filter(([key])=>recordsAllowed(key))),memoryOverview:Object.fromEntries([...new Set([...effectiveUsers().map(id=>'private:'+id),...effectiveGroups().map(id=>'group:'+id),...Object.keys(memories)])].filter(recordsAllowed).map(key=>[key,{...memoryOverview(memories[key],settings.memory.maxChars),turns:state.turns?.[key]||0,everyTurns:settings.memory.everyTurns,currentInputCount:extractionEvidence(messages,key,memories[key],settings.memory.everyTurns).length,olderInputCount:extractionEvidence(messages,key,memories[key],settings.memory.everyTurns,{olderHistory:true}).length}])), profiles: settings.contactProfiles, reliability: settings.reliability, memories: Object.fromEntries(Object.entries(memories).map(([key,value]) => [key,normalizeMemory(value)])), outbox: featureState.outbox.filter(j=>recordsAllowed(j.chat)).slice(-200).map(({segments,...job}) => ({ ...job, preview: segments.map(s=>s.type==='text'?s.data?.text:'['+s.type+']').join('').slice(0,500) })), inbox: featureState.inbox.filter(j=>recordsAllowed(j.key)).slice(-100).map(({payload,...job}) => job), audits: featureState.audits.filter(j=>recordsAllowed(j.chat)).slice(-150).map(({inputContent,...audit}) => audit), knownChats: [...new Set([...effectiveUsers().map(id=>'private:'+id),...configuredGroups().map(id=>'group:'+id),...Object.keys(memories),...Object.keys(settings.contactProfiles)])] };
+    return { inputBudget:{...promptBudget.snapshot(),last:featureState.inputStats||null}, mediaTasks:(featureState.mediaTasks||[]).filter(j=>j.accountId===(settings.activeAccountId||'')&&recordsAllowed(j.chat)).slice(-100),qqActions:(featureState.qqActions||[]).filter(j=>j.accountId===(settings.activeAccountId||'')).slice(-160),groupConversationRevision:'20261027-natural-listening-v2',personaGrowth:growthSnapshot(),capabilityHealth:capabilityHealth(),lifeExecution:lifeExecution?.snapshot(calendarMeta('',activePersona().id))||null,expressionLearning:expressionLearning?.snapshot(learningMeta(panelOperationKey('')))||null,agency:agencyTools?.status()||{revision:AGENCY_REVISION,registered:false,config:settings.agency},imageInput:{...imageInputStatus},deviceActivity:(featureState.deviceActivity||[]).filter(x=>x.accountId===(settings.activeAccountId||'')).slice(-40),phone:{config:settings.phone,status:phoneLastStatus,autonomy:phoneInitiativeState(),learningTool:phoneLearningToolRegistered},videoPlusRevision:'20261026-video-plus-v1',growthRevision:'20261102-daily-observation-v1',phoneRevision:'20261027-phone-learning-v1',learning:learningSnapshot(),wallet:wallet?.snapshot()||null,calendar:calendarSnapshot(),expressionRevision:'20261025-expression-v1',mediaSharingRevision:'20261026-sharing-v2',publicMemeKnowledge:memeKnowledge.stats(),photoRulesRevision:'20261028-image-first-schedule-detail-v4',mediaIntentRevision:'20261028-contextual-media-v4',moodRevision:'20261026-emotion-v2',moodConfig:settings.mood,websites:websiteReader?websiteReader.snapshot(learningMeta(panelOperationKey(''))):{config:settings.websites,records:[]},contactPolicyRevision:'20261028-recipient-identity-v1',soulByChat:Object.fromEntries(Object.keys(featureState.companionSoul||{}).filter(recordsAllowed).map(key=>[key,{mood:moodState(soulFor(key).mood,Date.now(),settings.mood),experiences:soulFor(key).experiences,lastAnalysis:soulFor(key).lastAnalysis||null}])),companionRevision:'20261024-care-v1',memoryEngineRevision:'20261024-auto-recall-v1',memoryMode:settings.memory.mode,memoryEngine:'MiniSearch 7.2.0 + evidence policy',videoCapability:{...videoReader.status(),modules:MEDIA_MODULE_STATUS},companion:settings.companion,personaImageRevision:'20261024-persona-v1',personaImages:personaImageSnapshot(),consolidationRevision:'20261026-consolidation-v1',initiativeRevision:'20261026-unified-initiative-v1',operationContextRevision:'20261026-context8-v1',operationContextSize:8,voiceStudioRevision:'20261026-breeze-context-v3',memoryRevision:'20261023-memory-v2',imageStudioRevision:'20261027-param-autosave-v4',imagePromptModelRevision:'20261027-prompt-language-v2',conversationRevision:'20261024-dialogue-v2',memoryIsolation:{mode:'shared-evidence-separated-persona',workspaceRoot:chatWorkspaceRoot},memoryStatus:Object.fromEntries(Object.entries(featureState.memoryStatus||{}).filter(([key])=>recordsAllowed(key))),memoryOverview:Object.fromEntries([...new Set([...effectiveUsers().map(id=>'private:'+id),...effectiveGroups().map(id=>'group:'+id),...Object.keys(memories)])].filter(recordsAllowed).map(key=>[key,{...memoryOverview(memories[key],settings.memory.maxChars),turns:state.turns?.[key]||0,everyTurns:settings.memory.everyTurns,currentInputCount:extractionEvidence(messages,key,memories[key],settings.memory.everyTurns).length,olderInputCount:extractionEvidence(messages,key,memories[key],settings.memory.everyTurns,{olderHistory:true}).length}])), profiles: settings.contactProfiles, reliability: settings.reliability, memories: Object.fromEntries(Object.entries(memories).map(([key,value]) => [key,normalizeMemory(value)])), outbox: featureState.outbox.filter(j=>recordsAllowed(j.chat)).slice(-200).map(({segments,...job}) => ({ ...job, preview: segments.map(s=>s.type==='text'?s.data?.text:'['+s.type+']').join('').slice(0,500) })), inbox: featureState.inbox.filter(j=>recordsAllowed(j.key)).slice(-100).map(({payload,...job}) => job), audits: featureState.audits.filter(j=>recordsAllowed(j.chat)).slice(-150).map(({inputContent,...audit}) => audit), knownChats: [...new Set([...effectiveUsers().map(id=>'private:'+id),...configuredGroups().map(id=>'group:'+id),...Object.keys(memories),...Object.keys(settings.contactProfiles)])] };
   }
 
   const FULL_SYNC_FORMAT = 'dsh-im-bridge-full-sync';
```

## `console.html`

```diff
--- round5/console.html
+++ round6/console.html
@@ -797,7 +797,17 @@
       thoughts = r[5];
       storage = r[6];
       featureData = r[7]; deviceProfileData = r[8]; mobileUiPolicy(); initNavigation();
-      hubPreview=null;hubSearchResult='';if(!featureData){hubSnapshotState='error';}else{hubSnapshotState=hubSelection?'loading':'idle';if(hubSelection)try{var snap=await api('POST','/im-bridge/features/memory-hub',{key:hubSelection,action:'snapshot'});if(!snap?.memoryHub)throw Error('empty memory-hub snapshot');hubPreview=snap.memoryHub;hubSnapshotState='ready';}catch(e){hubPreview=null;hubSnapshotState='error';};}
+      hubPreview=null;hubSearchResult='';hubSnapshotReadyKey='';hubSnapshotRequestKey='';
+      if(!featureData){
+        hubSnapshotState='error';
+      }else{
+        var loadKeys=(featureData?.knownChats||[]).filter(k=>/^(private|group):\d+$/.test(k));
+        if(!loadKeys.includes(hubSelection))hubSelection=loadKeys[0]||'';
+        if(hubSelection){
+          var loadOk=await requestHubSnapshot(hubSelection);
+          if(!loadOk)hubSnapshotState='error';
+        }else hubSnapshotState='idle';
+      }
       lastSnapshotAt = Date.now();
       renderPill(); renderPane();
     }).catch(function (e) {
@@ -2827,7 +2837,7 @@
     if($('careSave'))$('careSave').onclick=async function(){if(featureData?.expressionRevision!=='20261025-expression-v1')return toast('请完整退出并重新打开DSH后再保存表达设置');var button=this;button.disabled=true;try{await api('POST','/im-bridge/settings',{companion:{enabled:$('careEnabled').checked,continuity:$('careContinuity').checked,respectPauses:$('carePauses').checked,waitMode:$('careWait').value,expressionMode:$('careExpression').value,casualInitiative:$('careCasual').checked,maxBubbles:Number($('careBubbles').value),maxReplyChars:Number($('careChars').value)||0,allowRepetition:$('careRepeat').checked}});await load();toast('相处方式已保存，下一轮生效');}catch(error){toast('保存失败：'+error.message);}finally{if(button.isConnected)button.disabled=false;}};
   }
 
-  var lifePersona='',calendarSelection='',hubSelection='',hubPreview=null,hubSearchResult='',hubSnapshotState='idle';
+  var lifePersona='',calendarSelection='',hubSelection='',hubPreview=null,hubSearchResult='',hubSnapshotState='idle',hubSnapshotReadyKey='',hubSnapshotRequestKey='',hubSnapshotSeq=0;
   function personaLabel(id){var p=(data.settings.personae||[]).filter(p=>p.id===id)[0];return p?.name||({whale:'大米鲸鱼娘',legacy:'旧记录（人设未标记）',config:'自我（空卡）'}[id]||id);}
   function calendarReady(){return ['20261025-calendar-v1','20261025-calendar-v2'].includes(featureData?.calendar?.revision);}
   function minuteLabel(n){return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}
@@ -2907,11 +2917,50 @@
     if($('wRefresh'))$('wRefresh').onclick=async function(){this.disabled=true;try{await api('POST','/im-bridge/features/wallet',{});await load();toast('余额已刷新');}catch(e){toast(e.message);if(this.isConnected)this.disabled=false;}};
     if($('wSave'))$('wSave').onclick=async function(){try{await api('POST','/im-bridge/settings',{wallet:{enabled:$('wEnabled').checked,reactions:$('wReactions').checked,lowMoney:Number($('wMoney').value),lowCoins:Number($('wCoins').value)}});await load();toast('余额感知设置已保存');}catch(e){toast(e.message);}};
   }
+  async function requestHubSnapshot(key){
+    key=String(key||'');
+    if(!key)return false;
+    var seq=++hubSnapshotSeq;
+    hubSnapshotRequestKey=key;
+    hubSnapshotReadyKey='';
+    hubSnapshotState='loading';
+    hubPreview=null;
+    renderPane();
+    try{
+      var r=await api('POST','/im-bridge/features/memory-hub',{key:key,action:'snapshot'});
+      if(seq!==hubSnapshotSeq||key!==hubSelection)return false;
+      if(!r?.memoryHub)throw Error('empty memory-hub snapshot');
+      hubPreview=r.memoryHub;
+      hubSnapshotReadyKey=key;
+      hubSnapshotRequestKey='';
+      hubSnapshotState='ready';
+    }catch(e){
+      if(seq===hubSnapshotSeq&&key===hubSelection){
+        hubPreview=null;
+        hubSnapshotReadyKey='';
+        hubSnapshotRequestKey='';
+        hubSnapshotState='error';
+        renderPane();
+      }
+      return false;
+    }
+    renderPane();
+    return true;
+  }
   function sharedMemoryMarkup(){
     var keys=(featureData?.knownChats||[]).filter(k=>/^(private|group):\d+$/.test(k));
-    if(!keys.includes(hubSelection)){hubSelection=keys.includes(featureData?.memoryHub?.meta?.key)?featureData.memoryHub.meta.key:keys[0]||'';hubPreview=null;if(featureData)hubSnapshotState='idle';}
-    var m=hubSnapshotState==='ready'?hubPreview:(hubSnapshotState==='idle'?hubPreview||featureData?.memoryHub:null);
+    if(!keys.includes(hubSelection)){
+      hubSelection=keys[0]||'';
+      hubPreview=null;
+      hubSnapshotReadyKey='';
+      hubSnapshotRequestKey='';
+      if(!keys.length){if(hubSnapshotState!=='error')hubSnapshotState='idle';}
+      else hubSnapshotState='loading';
+    }
+    if(hubSnapshotState==='ready'&&hubSnapshotReadyKey!==hubSelection){hubPreview=null;hubSnapshotReadyKey='';hubSnapshotRequestKey='';hubSnapshotState='loading';}
+    var m=hubSnapshotState==='ready'?hubPreview:null;
     var out='<div class="card"><h2>共享经历与个人记忆</h2><p class="muted">同一 QQ 账号、同一对话的用户事实和历史资料可跨人设查阅，原话保留说话者与来源角色。每个人设的主观反思、关系称呼和未完事项分别保存；换人设仍会新建聊天上下文。同一人设的核心性格、自身实际经历与通用知识跨场合连续；私人原文和关系细节按来源保留。</p><label class="field">查看对话<select id="hubScope">'+keys.map(k=>'<option value="'+esc(k)+'"'+(k===hubSelection?' selected':'')+'>'+esc(notesLabel(k))+'</option>').join('')+'</select></label>';
+    if(!keys.length)return out+'<p class="muted">暂无可查看的对话记忆。</p></div>';
     if(hubSnapshotState==='loading')return out+'<p class="muted">正在读取最新记忆快照…</p></div>';
     if(hubSnapshotState==='error')return out+'<p class="muted">最新记忆快照读取失败，请重试</p><div class="btnrow"><button id="hubSnapshotRetry">重试</button></div></div>';
     if(!m?.available)return out+'<p class="muted">开启记忆并选中已允许的对话后，可查看本地记忆。</p></div>';
@@ -2924,9 +2973,9 @@
   function bindSharedMemory(){
     async function act(action,extra){
       if(action==='snapshot'){
-        hubSnapshotState='loading';
-        hubPreview=null;
-        renderPane();
+        var ok=await requestHubSnapshot(hubSelection);
+        if(!ok)throw new Error('最新记忆快照读取失败，请重试');
+        return;
       }
       var r;
       try{
@@ -2936,28 +2985,11 @@
           Object.assign({action,key:hubSelection},extra||{})
         );
       }catch(e){
-        if(action==='snapshot'){
-          hubSnapshotState='error';
-          hubPreview=null;
-          renderPane();
-        }
         throw e;
       }
       if(action==='search'){
         // 搜索只更新搜索结果，不覆盖当前记忆快照。
         hubSearchResult=r.result?.text||'未找到相关来源';
-        renderPane();
-        return;
-      }
-      if(action==='snapshot'){
-        if(!r?.memoryHub){
-          hubSnapshotState='error';
-          hubPreview=null;
-          renderPane();
-          throw new Error('最新记忆快照读取失败，请重试');
-        }
-        hubPreview=r.memoryHub;
-        hubSnapshotState='ready';
         renderPane();
         return;
       }
@@ -2984,6 +3016,7 @@
     if($('hubClear'))$('hubClear').onclick=async()=>{if(await askConfirm('停止召回此账号、此对话所有人设的已有共享记忆与个人摘记？原始记录保留，新消息将重新积累；其他联系人不受影响。'))act('clear').catch(e=>toast(e.message));};
     document.querySelectorAll('[data-hub-forget]').forEach(b=>{b.onclick=()=>act('forget',{id:b.dataset.hubForget}).catch(e=>toast(e.message));});
     if($('hubSnapshotRetry'))$('hubSnapshotRetry').onclick=()=>act('snapshot').catch(e=>toast(e.message));
+    if(hubSelection&&hubSnapshotState==='loading'&&hubSnapshotReadyKey!==hubSelection&&hubSnapshotRequestKey!==hubSelection)requestHubSnapshot(hubSelection).catch(function(){});
   }
   function viewMemoryBasic(){
     var mem=data.settings.memory||{};
```

## `evidence/local-persona-state.js`

```diff
--- round5/evidence/local-persona-state.js
+++ round6/evidence/local-persona-state.js
@@ -21,6 +21,20 @@
 export function outfitColor(text=''){return clothingColors(text)[0]?.color||'';}
 export function asksOutfit(text=''){return clothes.test(text)&&/(?:什么|啥|哪|颜色|色的|色呀|色啊|色呢|穿着)/.test(text)&&!/(?:帮我|给我|为我).{0,6}(?:买|挑|选)|你觉得我|我的衣服|昨天|前天|上次|以前|之前穿/.test(text);}
 export function personaStateId(account,persona){return createHash('sha256').update(JSON.stringify([account||'',persona.id||'',persona.prompt||'',persona.preset||''])).digest('hex');}
+export function explicitOutfitRequest(request=''){
+ const text=String(request||'').trim().replace(/[。！!]+$/g,'');
+ if(!text||/[?？]/.test(text))return '';
+ // 疑问、评价、偏好、假设、否定、观看请求都不是换装命令，先整体拒绝。
+ if(/(?:如果|假如|假设|要是|万一|倘若|若您|若你)/.test(text))return '';
+ if(/(?:不要|别|不想|不许|禁止|不用|无需|不必|不能|可别|别想)/.test(text))return '';
+ if(/(?:吗|呢|么|怎么样|怎么|如何|好不好|行不行|可不可以|会不会|要不要|是不是|对不对|觉得|认为|评价|适合|喜欢|爱|想看|想看看|看看你|看你|试试|试一下|能不能|能否)/.test(text))return '';
+ // 只有句首的明确换装动词（可带礼貌/时间前缀）才算命令；单独的“穿”不触发。
+ const command=text.match(/^(?:(?:请|麻烦|帮我|给我|现在|立刻|马上|快|赶紧)\s*){0,3}(?:换上|换成|穿上|改穿)(.*)$/);
+ if(!command)return '';
+ const object=command[1].replace(/^[，,、\s]+/,'').trim();
+ if(!object)return '';
+ return object.match(new RegExp(colorPattern+'.{0,12}'+garmentPattern))?.[0]||'';
+}
 export function sharedPersonaOutfit({stored,day,scene={},history=[],request='',owner=false,baseline=''}={}){
  let next=stored?.day===day&&stored.outfit?{...stored}:null;
  const outfit=String(scene.outfit||'').trim().slice(0,200),reliable=outfit&&!/^(?:沿用|保持|同前|同上|不变|未定|待定|未知|默认|当前角色形象)/.test(outfit);
@@ -28,7 +42,7 @@
  // Bind old records once; a later schedule slot or wardrobe edit can replace
  // the shared state, while unchanged scenes do not overwrite confirmed replies.
  if(next&&sceneKey&&(next.sceneKey&&next.sceneKey!==sceneKey||!next.sceneKey&&next.source==='schedule'&&next.outfit!==outfit))next={day,outfit,source:'schedule'};
- const explicit=owner&&/(?:换上|换成|穿上|改穿|穿)/.test(request)&&!/(?:不要|别|不想|不许).{0,5}(?:穿|换)|(?:如果|假如|假设|要是)/.test(request)?String(request).match(new RegExp(colorPattern+'.{0,12}'+garmentPattern))?.[0]:'';
+ const explicit=owner?explicitOutfitRequest(request):'';
  if(explicit)next={day,outfit:explicit,source:'owner-request'};
  if(!next){
   const recent=[...history].sort((a,b)=>Number(String(b.chat).startsWith('private:'))-Number(String(a.chat).startsWith('private:'))||b.time-a.time).find(r=>r.dir==='out'&&(!r.delivery||r.delivery==='sent')&&asksOutfit(r.request||'')&&clothingColors(r.text,{bare:true}).length);
```
