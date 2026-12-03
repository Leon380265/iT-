import {createHash,randomUUID} from 'node:crypto';
import {describeOperation} from './operation-policy.js';
import {nativeDesktopDelegation} from './native-desktop.js';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const OBSERVE=new Set(['observe','windows','snapshot','screenshot','scroll','wait','tabs','switch','back','focus','navigate','launch','capabilities','status','get','list','read','recent','targets','schema']);
const ADMIN=new Set(['bridge_capabilities','bridge_operation_request','bridge_life_request','bridge_life_checkpoint','bridge_task','bridge_life_finish','bridge_life_adjust','bridge_qq_read','bridge_qq_api','bridge_context','bridge_screen_share','bridge_workspace','bridge_recharge','bridge_game','bridge_storage','bridge_drawing']);
export function executableOperation(name,args={}){
 if(name==='bridge_native')return {...args.arguments,toolName:args.name,decisionId:args.decisionId||args.arguments?.decisionId};
 return {...args,toolName:name};
}
export function operationEffect(args={},trusted={}){
 const d=describeOperation(args,trusted);if(d.effect||d.kind)return d.effect||d.kind;
 if(args.toolName==='bridge_life_qq'&&args.action==='send'||args.toolName==='bridge_life_share'&&args.action==='send')return 'send';
 if(d.unknownCommand)return 'command';
 return OBSERVE.has(args.action)||/^(?:get|read|list|search|find|fetch|inspect|observe|screenshot)(?:[_./-]|$)/.test(args.toolName||'')?'read':args.action==='type'||args.action==='fill'?'input':args.action==='click'||args.action==='press'?'gesture':'local';
}
/** Keeps real host executions/parents as identities. No model-supplied token,
 * tool description or callId is treated as authority. */
export function createExecutionRuntime({policy,metaFor,trustedFor=()=>({}),journal=()=>{},getLife=()=>null,getDelivery=()=>null,now=()=>Date.now(),getConfig=()=>({}),hostDenial=()=>undefined}={}){
 const entries=new WeakMap(),startedRegistry=new Map(),observations=new Map(),screens=new Map();
 function trusted(args,context,extra={}){return {...trustedFor(args,context,observations.get(context.sessionId)),...extra};}
 function privilegeGate(exec,context){
  const actual=executableOperation(exec?.name,exec?.arguments||{});
  const hostReason=typeof hostDenial==='function'?hostDenial(exec,context):undefined;
  if(hostReason)return {ok:false,reason:String(hostReason),source:'hostDenial'};
  if(ADMIN.has(exec?.name)||/^bridge_/.test(String(exec?.name||''))){
   try{policy.check(metaFor(context),actual,trusted(actual,context),{allowMatchingGrant:true});}
   catch(error){const message=String(error?.message||error);return {ok:false,reason:error?.code==='AGENT_DENIED'&&!message.includes('AGENT_DENIED')?'AGENT_DENIED: '+message:message,error,source:'policy.check'};}
  }
  return {ok:true};
 }
 function gateError(gate,exec){
  if(gate?.error){try{gate.error.tool=String(exec?.name||gate.error.tool||'');}catch{}return gate.error;}
  const error=Error(String(gate?.reason||'AGENT_DENIED'));error.code='AGENT_DENIED';error.tool=String(exec?.name||'');return error;
 }
 function entry(exec,context,args,extra={}){
  const actual=args||executableOperation(exec.name,exec.arguments||{});
  const t=trusted(actual,context,extra);
  // 修复：指纹只认"操作本身"，不要算进 observations[sessionId]（上一步工具观测，会变）
  const d=describeOperation(actual,{});
  const contentHash=hash({text:actual.text||'',command:actual.command||actual.code||actual.script||'',file:actual.file||actual.image||''});
  const old=entries.get(exec);
  if(old){
    const sameTarget=old.target===d.operation.target;
    const reusable=old.finished===true&&old.idempotent===true&&!['send','gesture'].includes(old.effect)&&old.contentHash===contentHash&&sameTarget;
    if(reusable)return old;
    if(old.fingerprint===d.fingerprint&&!(old.finished&&['send','gesture'].includes(old.effect)))return old;
    if(old.started&&!old.finished)throw Error('一次执行的实际目标已变化，不能复用执行许可');
  }
  const parent=exec.parent&&entries.get(exec.parent),sameParent=parent?.fingerprint===d.fingerprint;
  const receipt=sameParent?parent.receipt:policy.check(metaFor(context),actual,t,{allowMatchingGrant:true});
  const item={id:randomUUID(),exec,context,args:actual,trusted:t,fingerprint:d.fingerprint,target:d.operation.target,contentHash,receipt,effect:operationEffect(actual,t),idempotent:false,started:false,finished:false,at:now(),parent:sameParent?parent:null};entries.set(exec,item);return item;
 }
 function preview(exec,context){
  try{
   const gate=privilegeGate(exec,context);if(!gate.ok)return gate.reason;
   const delegated=nativeDesktopDelegation(exec);if(delegated){const p=entries.get(delegated.parent);if(OBSERVE.has(delegated.input.action)||p?.started){if(!p?.started){try{policy.check(metaFor(context),executableOperation(exec.name,exec.arguments||{}),trusted(exec.arguments||{},context),{allowMatchingGrant:true});}catch(error){return String(error.message||error);}}entries.set(exec,{delegate:true,parent:p,context,args:delegated.input});return; }return '桌面动作没有经过实际执行前的目标检查';}
   if(ADMIN.has(exec.name)||exec.name==='bridge_native'&&exec.arguments?.action==='schema')return;
   // These controllers validate and normalize their real target, then call
   // begin() immediately before a side effect.
   if(['bridge_browser','bridge_device','bridge_life_qq','bridge_life_share'].includes(exec.name))return;
   entry(exec,context);
  }catch(e){return String(e.message||e);}
 }
 function emit(item,status,extra={}){journal({id:item.id,at:item.at,updatedAt:now(),accountId:item.context.accountId,personaId:item.context.personaId,chat:item.context.key,tool:item.args.toolName||item.exec.name,action:item.args.action||'',effect:item.effect,target:describeOperation(item.args,item.trusted).operation.target,contentHash:item.contentHash||'',status,verified:false,...extra});}
 function begin(exec,context,args,extra={}){
  const item=entry(exec,context,args,extra);if(item.delegate)return item;if(item.started)return item;
  item.idempotent=(item.effect==='read');
  if(item.parent?.started){item.started=true;item.inherited=true;item.startedAt=now();startedRegistry.set(exec,item);return item;}
  policy.consume(item.receipt);item.started=true;item.startedAt=now();startedRegistry.set(exec,item);emit(item,'started');
  const life=getLife(),jobId=context.meta?.lifeJobId;if(life&&jobId){const read=item.effect==='read';try{const begun=life.beginStep(jobId,{accountId:context.accountId,personaId:context.personaId},{key:item.id,effect:item.effect,target:describeOperation(item.args,item.trusted).operation.target,details:{fingerprint:item.fingerprint},idempotent:read});item.stepId=begun.step.id;}catch(e){if(!read)throw e;}}
  return item;
 }
 function beginHost(exec,context){
  const gate=privilegeGate(exec,context);if(!gate.ok)throw gateError(gate,exec);
  const delegated=nativeDesktopDelegation(exec);if(delegated){const denial=preview(exec,context);if(denial)throw gateError({reason:denial},exec);return entries.get(exec);}
  if(ADMIN.has(exec.name)||/^bridge_/.test(exec.name))return;
  return begin(exec,context);
 }
 function observe(exec,context,result){
  const value=result?.value??result;if(value&&typeof value==='object'){const row={...value,observedAt:now(),toolName:exec.name};observations.set(context.sessionId,row);if(value.ui||value.data?.nodes)screens.set(context.sessionId,row);}
 }
 function finish(exec,context,result,{error}={}){
  observe(exec,context,result);const item=entries.get(exec);if(!item||item.delegate){startedRegistry.delete(exec);return;}if(!item.started||item.finished||item.inherited){startedRegistry.delete(exec);return;}startedRegistry.delete(exec);
  item.finished=true;const value=result?.value??result,failed=!!error||result?.isError===true||value?.ok===false;
  const loginGesture=item.args.toolName==='bridge_browser'&&item.trusted.loginPage===true&&['credential','submit'].includes(item.trusted.loginControl)&&!item.trusted.oauthConsent&&['login','privacy'].includes(item.effect);
  const unsafe=!loginGesture&&!['read','local','input','gesture'].includes(item.effect),queued=value?.queued===true,verified=value?.verified===true||(item.effect!=='send'&&!value?.deliveryId&&!value?.deliveryIds?.length&&(value?.status==='sent'||!!value?.messageId||!!value?.message_id));
  const status=failed?'unknown':queued?'unknown':unsafe&&!verified?'accepted':'confirmed';
  emit(item,status,{verified:!failed&&(verified||!unsafe),deliveryIds:value?.deliveryIds||[value?.deliveryId].filter(Boolean),error:error?String(error).slice(0,200):'',coverage:queued?'已排队，尚未取得平台确认':String(value?.coverage||'').slice(0,350)});
  if(item.stepId){const life=getLife();try{const deliveryIds=value?.deliveryIds||[value?.deliveryId].filter(Boolean);life?.settleStep(context.meta.lifeJobId,{accountId:context.accountId,personaId:context.personaId},item.stepId,{status:failed||queued||unsafe&&!verified?'unknown':'confirmed',evidence:{operationId:item.id,verified:!failed&&(verified||!unsafe),deliveryId:value?.deliveryId||'',deliveryIds}});for(const id of deliveryIds){const delivery=getDelivery(id);if(delivery)life?.deliveryReceipt(id,delivery);}}catch{}}
 }
 function requested(context,name,args,question,extra={}){const actual=executableOperation(name,args),t=trusted(actual,context,extra);return policy.propose(metaFor(context),actual,t,question);}
 function sweepStale(){
  const cfg=getConfig()||{};
  const staleSendMs=Number(cfg.staleSendMs)||300000;
  const staleReadMs=Number(cfg.staleReadMs)||1800000;
  const nowAt=now();
  for(const [exec,item] of startedRegistry){
    if(item.finished){startedRegistry.delete(exec);continue;}
    const limit=['send','gesture'].includes(item.effect)?staleSendMs:staleReadMs;
    if(nowAt-(item.at||nowAt)<=limit)continue;
    startedRegistry.delete(exec);entries.delete(exec);
    const life=getLife(),jobId=item.context?.meta?.lifeJobId;
    if(life&&item.stepId&&jobId){try{life.settleStep(jobId,{accountId:item.context.accountId,personaId:item.context.personaId},item.stepId,{status:'unknown',evidence:{operationId:item.id,staleReclaimed:true,error:'执行超时未复位，已回收许可槽'}});}catch{}}
    try{emit(item,'unknown',{verified:false,error:'执行超时未复位，已回收许可槽',staleReclaimed:true});}catch{}
  }
 }
 const sweepIntervalMs=Number((getConfig()||{}).sweepIntervalMs)||30000;
 const sweepTimer=setInterval(sweepStale,sweepIntervalMs);if(typeof sweepTimer.unref==='function')sweepTimer.unref();
 const startedSnapshot=function(contextKey){
  try{
   const key=String(contextKey??'');
   const rows=[];
   for(const item of startedRegistry.values()){
    if(!item)continue;
    if(item.started!==true||item.finished!==false)continue;
    if(item.inherited===true||item.delegate===true)continue;
    if(String(item.context?.key??'')!==key)continue;
    const startedAt=Number(item.startedAt);
    if(!Number.isFinite(startedAt)||startedAt<=0)continue;
    rows.push({startedAt});
   }
   return rows;
  }catch{
   return [];
  }
 };
 return {preview,begin,beginHost,finish,observe,requested,trusted,startedSnapshot,entryFor:exec=>entries.get(exec),observationFor:id=>observations.get(id),screenFor:id=>screens.get(id)};
}
