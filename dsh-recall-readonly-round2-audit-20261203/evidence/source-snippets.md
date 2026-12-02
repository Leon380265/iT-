# 源码证据摘录

> 只读摘录。行号以 `source/index.js`（978,507 B，SHA256 `FD3059...000D7`）为准；支持模块来自生产目录的只读副本。
> 完整文件见 `../source/`；本文件不是补丁，不改变任何源码。

## 1. `privateOwner` 与 `recallReadOnly`

`source/index.js` L11252–11326 的 `readConversationContext` 开头与权限判定：

```js
async function readConversationContext(chat,args={},options={}) {
  const stamp=conversationContextStamp(chat),scope=qqReadScope(chat.key);
  const valid=()=>{options.signal?.throwIfAborted();if(stopped||accountPaused||!recordsAllowed(chat.key)||groupStopped(chat.key)||options.current?.()===false||stamp!==conversationContextStamp(chat))throw Error('资料读取期间会话、账号或人设已改变');};
  valid();
  if(!['list','get'].includes(args.action))throw Error('未知资料读取动作');
  const names=CONTEXT_TOPICS.map(t=>t.name),topics=args.action==='get'?[...new Set(args.topics||[])]:[];
  if(args.action==='get'&&(!topics.length||topics.some(t=>!names.includes(t))))throw Error('请传入目录中的topics');
  const id=randomUUID(),recordScope={...scope,chat:chat.key,backend:options.backend||'api'};
  if(options.trace!==false)recordInvocation({id,tool:'bridge_context',kind:'tool',status:'started',arguments:{action:args.action,topics,levels:args.levels,query:String(args.query||'')}},recordScope);
  try {
    if(args.action==='list') { /* ... */ }
    const query=String(args.query||'');
    // 子 Agent 信号仅在隔离开关开启时从宿主会话键解析（绝不取自模型参数）。
    const recallAgent=parseAgentKey(chat.key);
    // 号主私聊主控必须同时满足"不是子 Agent 会话"，子 Agent 不得借用号主私聊享有号主权限。
    const privateOwner=chat.kind==='private'&&chat.isOwner===true&&!recallAgent;
    // 终审口径：隔离开关开启时才启用只读判定；子 Agent 或非号主私聊一律只读。
    const recallReadOnly=Boolean(recallAgent?.agentId)||!privateOwner;
```

注意执行顺序：`valid()` 在 L11255 先执行；`parseAgentKey` 在 L11269；`privateOwner` 在 L11271。`valid()` 的第一项硬条件是 `!recordsAllowed(chat.key)`，因此任何不满足 `private|group + 5–20位数字` 的 key 会在计算 `privateOwner` 之前抛错。

## 2. `chat.isOwner` 的权威归一化

`source/index.js` L5720–5723：

```js
async function ensureSession(chat) {
  const denial=recipientDenial(chat,settings);if(denial||!recordsAllowed(chat.key))throw Error(denial||'会话对象不在白名单');
  chat.isOwner=chat.kind==='private'&&settings.owners.includes(String(chat.chatId));
  const known = state.chats[chat.key];
```

`recipientDenial`（`source/contact-policy.js` L26–31）：

```js
export function recipientDenial(chat,settings={}) {
  const kind=chat?.kind,id=String(chat?.chatId||'');
  if(!['private','group'].includes(kind)||!/^\d{5,20}$/.test(id))return '发送对象无效';
  if(chat.key&&chat.key!==kind+':'+id)return '对话与收件人不一致';
  if(kind==='private'&&!allowedPrivateUsers(settings).includes(id))return '发送对象不在已启用的白名单中';
  return '';
}
```

## 3. 正常 QQ 入站 chat 构造

`source/index.js` L6413–6419、L6442–6466：

```js
const selfId = String(payload.self_id ?? '');
const userId = String(payload.user_id ?? '');
if (userId === '' || userId === selfId) return;

const isGroup = payload.message_type === 'group';
const groupId = String(payload.group_id ?? '');
const nickname = String(payload.sender?.card || payload.sender?.nickname || userId);
const text = extractIncoming(payload.message, selfId).text;
// ...
const key = isGroup ? chatKey('group', groupId) : chatKey('private', userId);
const chat = {
  key,
  kind: isGroup ? 'group' : 'private',
  chatId: isGroup ? groupId : userId,
  userId,
  title: isGroup ? `QQ 群 ${groupId}` : `QQ · ${nickname}`,
  // Whoever owns the bot gets the extra commands.
  isOwner: !isGroup && settings.owners.includes(String(userId)),
  // ...
  turns: new Map(),
  sendChain: Promise.resolve(),
};
```

白名单前置：L6430–6444 对群 `effectiveGroups().includes(groupId)`、对私聊 `effectiveUsers().includes(userId)`；不通过直接 return/拒绝。随后 L6877 `ensureSession(chat)`，L6886 `attachChat(sessionId, chat)`。

## 4. `chatKey` 与 `chatKeyValid`

`source/index.js` L5652–5654：

```js
function chatKey(kind, id) {
  return `${kind}:${id}`;
}
```

`source/bridge-features.js` L8：

```js
export const chatKeyValid = key => /^(private|group):\d{5,20}$/.test(String(key));
```

生产 `chatKey()` 只有 L6449 一处调用；其他合成 chat 直接写 `'private:'+owner` / `'group:'+id`。

## 5. `parseAgentKey`

`source/agent-isolation.js` L11–15：

```js
export const AGENT_KEY_RE = /^agent:([a-z0-9_-]{1,40})-([a-z0-9]{1,24})$/i;
export function parseAgentKey(key) {
  const m = AGENT_KEY_RE.exec(String(key || ''));
  return m ? {agentId: m[1], runId: m[2], key: String(key)} : null;
}
export function isAgentKey(key) { return !!parseAgentKey(key); }
```

格式要点见 `evidence/parse-agent-key-cases.md` 和 `probes/probe-parse-agent-key-matrix.stdout.json`。正则不强制“恰好一个连字符”：`agent:sub1-run01-extra` 会被贪心拆成 `agentId=sub1-run01`、`runId=extra` 并接受。

## 6. `rememberContextUsage`

`source/index.js` L11238–11246：

```js
function rememberContextUsage(chat,result) {
  const meta=[...chat.turns?.values?.()||[]].at(-1)?.meta||chat.pendingTurns?.at(-1)||localTurns.get(chat.key)?.localContext?.meta;
  const audit=auditById(meta?.auditId);if(!audit||audit.accountId!==(settings.activeAccountId||'')||audit.persona!==activePersona(chat.key).id)return;
  const ids=result.sourceIds||{},joinIds=(a,b)=>[...new Set([...(a||[]),...(b||[])])];
  audit.hubMemoryIds=joinIds(audit.hubMemoryIds,ids.memory);audit.learningIds=joinIds(audit.learningIds,ids.learning);audit.expressionIds=joinIds(audit.expressionIds,ids.expression);audit.memeStudyIds=joinIds(audit.memeStudyIds,ids.memes);
  if(ids.learning?.length)learningMemory?.recordUsage(learningMeta(chat.key),{auditId:audit.id,sources:result.topics?.learning?.sources||[]});
  if(ids.expression?.length)expressionLearning?.recordUsage(learningMeta(chat.key),{auditId:audit.id,ids:ids.expression});
  if(ids.memes?.length)memeStudy?.recordUsage(learningMeta(chat.key),{auditId:audit.id,ids:ids.memes});
  saveFeatures();
}
```

门控在 L11319：`if(options.trace===false&&!recallReadOnly)rememberContextUsage(chat,result);`

## 7. `localCurrentPersonaState` 的写路径

`source/index.js` L6191–6204：

```js
function localCurrentPersonaState(chat,request=''){
  const p=activePersona(chat.key),id=personaStateId(settings.activeAccountId,p),day=calendarNow(Date.now(),'Asia/Shanghai').day;
  // 子 Agent 会话禁止写共享服装状态：只回读已存值，绝不落盘（写点自我保护，不依赖上层拦截）。
  if(settings.agentIsolation?.enabled===true&&parseAgentKey(chat.key)){
    const stored=featureState.localPersonaState?.[id];
    if(stored&&stored.day===day)return {outfit:stored.outfit||'',headwear:stored.headwear||'',day:stored.day};
    return {outfit:'',headwear:'',day};
  }
  featureState.localPersonaState||={};
  let scene={};try{scene=lifeMemory?.lifeScene(calendarRole(p.id).meta)||{};}catch{}
  const recent=messages.filter(r=>(r.accountId||'')===(settings.activeAccountId||'')&&r.personaId===p.id&&calendarNow(r.time,'Asia/Shanghai').day===day).map((r,i,rows)=>({...r,request:r.dir==='out'?[...rows.slice(0,i)].reverse().find(v=>v.chat===r.chat&&v.dir==='in')?.text||'':''}));
  const value=sharedPersonaOutfit({stored:featureState.localPersonaState[id],day,scene,history:recent,request,owner:chat.isOwner===true,baseline:p.prompt||''});
  featureState.localPersonaState[id]=value;saveFeatures();return value;
}
```

`readConversationContext` 的 `outfit` 分支 L11277–11280 无条件调用它；只对“合法 agent key + 隔离开关开启”有内部保护，没有用 `recallReadOnly` 做门控。

## 8. `lifeMemory.recall` 与 `get`

`source/life-memory.js` L484–490：

```js
function recall(meta,query,{maxChars=1000,speakerId='',after=0}={}){
  if(!config().memory.enabled||!permitted(meta))return {text:'',ids:[]};const d=get(meta),lines=[],ids=[];let used=0;
  if(meta.kind==='chat'){const currentAnchors=after?{...d.anchors,items:(d.anchors?.items||[]).filter(i=>Number(i.updatedAt)>after)}:d.anchors;const anchors=recallMemory(currentAnchors,query,{maxChars:Math.max(200,Math.floor(maxChars*.45)),now:now(),speakerId});if(anchors.text){lines.push(anchors.text);used+=anchors.text.length;ids.push(...anchors.ids.map(id=>'anchor:'+id));}}
  const tokens=memoryTokens(query),events=[...d.days,...d.months,...d.years].flatMap(record=>record.events.filter(e=>e.role!=='learning'&&(!after||Number(e.at)>after)&&(!speakerId||!e.speakerId||e.speakerId===speakerId)).map(event=>({record,event,score:tokens.reduce((n,t)=>n+(memoryTokens(event.text+' '+event.quote).includes(t)?1:0),0)}))).sort((a,b)=>b.score-a.score||b.record.start.localeCompare(a.record.start));
  for(const {record,event,score}of events){if(!score)continue;const line='['+({day:'日',month:'月',year:'年'}[record.level])+'记忆 '+record.start+(record.end!==record.start?'～'+record.end:'')+(record.simulated?'·角色模拟':'')+'] '+(event.speakerId?'〔'+(event.speakerName||'QQ尾号'+event.speakerId.slice(-4))+'〕':'')+event.text.slice(0,180)+'（来源摘录：'+event.quote.slice(0,60)+'）';if(used+line.length>maxChars)continue;lines.push(line);used+=line.length;ids.push(record.id+':'+event.id);if(ids.length>=4)break;}
  return {text:lines.join('\n'),ids};
}
```

`source/life-memory.js` L83–90：

```js
function get(meta){
  const name=filename(meta);if(cache.has(name))return cache.get(name);
  let doc;try{doc=storage.read(name);}catch(error){if(error?.code!=='ENOENT')throw error;}
  if(doc&&hash(doc.meta)!==hash(meta))throw Error('memory scope mismatch');
  doc=doc||fresh(meta);if(doc.status?.state==='running')doc.status={...doc.status,state:'pending',reason:'上次处理未完成，等待补处理'};
  cache.set(name,doc);return doc;
}
const save=doc=>storage.write(filename(doc.meta),doc);
```

## 9. `memory-engine.recallMemory`

`source/memory-engine.js` L90–113：

```js
export function recallMemory(value,query='',{maxChars=1200,now=Date.now(),limit=8,speakerId=''}={}){
  const memory=normalizeMemory(value),eligible=memory.items.filter(i=>i.kind!=='pending'&&(i.confirmed||i.kind==='topic')&&(!i.expiresAt||i.expiresAt>now));
  const tokens=memoryTokens(query),rank=new Map();
  if(tokens.length&&eligible.length){
    const index=new MiniSearch({fields:['text','quote','tags'],tokenize:memoryTokens,processTerm:t=>t,searchOptions:{combineWith:'OR',prefix:false,fuzzy:false,boost:{text:2,quote:1,tags:1}}});
    const tags={name:'姓名 名字 称呼',age:'年龄 多大 几岁',birthday:'生日',city:'住哪里 居住 住处',occupation:'职业 工作 专业',work:'职业 工作 上班',study:'读书 专业 学校'};
    index.addAll(eligible.map(i=>({id:i.id,text:i.text,quote:i.source.quote,tags:tags[i.slot]||''})));
    for(const r of index.search(tokens.join(' ')))rank.set(r.id,r.score);
  }
  const ordered=eligible.map(item=>({item,score:(item.pinned?10000:0)+(rank.get(item.id)||0)*10+(speakerId&&item.source.speakerId===speakerId?0.2:0)+Math.exp(-Math.max(0,now-item.updatedAt)/(30*86400_000))*0.1}))
    .filter(({item})=>!tokens.length||rank.has(item.id)||item.pinned||item.slot==='name')
    .sort((a,b)=>b.score-a.score||b.item.updatedAt-a.item.updatedAt);
  // With no lexical match, avoid filling the reply with unrelated old topics.
  const selected=[],lines=[];let used=0;
  for(const {item,score}of ordered){
    const label=item.source.type==='legacy'?'旧摘要待核实':item.source.type==='auto'?'用户自述':item.kind==='topic'?'话题线索':'已记录';
    const speaker=item.source.speakerId?'〔'+(item.source.speakerName||'尾号'+item.source.speakerId.slice(-4))+'〕':'';
    const dated=item.kind==='topic'||item.slot==='age'?'〔记录于'+new Date(item.source.observedAt||item.updatedAt).toISOString().slice(0,10)+'〕':'';
    const line='['+label+'] '+speaker+dated+item.text;
    if(selected.length>=limit||used+line.length>(item.pinned?6500:Math.max(400,maxChars)))continue;
    lines.push(line);selected.push({id:item.id,score:Math.round(score*100)/100,text:item.text,kind:item.kind});used+=line.length;
  }
  return{text:lines.join('\n'),ids:selected.map(i=>i.id),items:selected,method:'minisearch-local',total:memory.items.length};
}
```

## 10. `memoryHub.recall` 的 `readOnly` 与 `lastRecall`

`source/memory-hub.js` L128–156（节选关键行）：

```js
async function recall(meta,query,{maxChars=1800,context='',speakerId='',excludeMessageId='',expand=true,levels=null,readOnly=false}={}){
  if(!permitted(meta))return {text:'',ids:[]};maxChars=Math.max(100,Math.min(12000,Number(maxChars)||1800));
  // ...
  // readOnly（子 Agent 调用路径）：不写 lastRecall、不落盘，彻底杜绝"读工具偷偷写状态"。
  const method=expanded?'断词＋同义扩展＋实体/时间范围检索':'本地断词＋同义词＋实体/时间范围检索';
  if(!readOnly){d.state.lastRecall={at:now(),method,sourceVersion:version,ids,scopeCount:documents(meta).length};save(d);}
  return {text:lines.join('\n\n'),ids,method,records:selected.map(r=>({id:r.id,personaId:r.personaId,role:r.role,speakerId:r.speakerId,partial:r.partial,disclosure:r.disclosure,originKey:r.originKey}))};
}
```

`permitted`（`source/memory-hub.js` L55）：

```js
const permitted=m=>!closed&&(/^(private|group):\d{5,20}$/.test(m?.key||'')||extraScope(m?.key))&&allowed(m);
```

因此：非法 `agent:` key 既不匹配 `private|group`，也不满足 `extraScope`（`index.js` L11717 的 `extraScope` 只接受合法 agent），`allowed` 还要求 `recordsAllowed`，故 `memoryHub.recall` 对非法 agent 在函数入口返回空，不会写 `lastRecall`。合法 agent 虽然能过 `extraScope`，但 `allowed` 仍要求 `recordsAllowed`/`acceptsLive2dScope`，两者都不接受 `agent:`，所以合法 agent 的 memoryHub 读同样是空结果。

## 11. `memoryHub.recall` 的第二个调用点（面板）

`source/index.js` L8968–8970：

```js
if(route==='memory-hub'){
  const key=String(body.key||panelOperationKey(''));if(!chatKeyValid(key)||!recordsAllowed(key))throw Error('该对话不在允许范围');const m=hubMeta(key);let result;
  if(body.action==='search')result=await memoryHub.recall(m,String(body.query||''),{maxChars:4500});
```

这里没有传 `readOnly`，默认 `false`；搜索会写 `lastRecall` 并 `save(d)`。`key` 只能是 `private|group` 且在白名单；不接受 `agent:`。

面板路由注册与访问控制（`source/index.js` L9013–9016）：

```js
for(const route of [... 'memory-hub' ...])ctx.effect(()=>server.register({kind:'exact',path:'/im-bridge/features/'+route,handler:(req,res)=>{
  if(req.method!=='POST')return jsonResponse(res,405,{error:'需要 POST 请求'});
  const origin=req.headers?.origin;if(origin){try{if(new URL(origin).host!==req.headers.host)return jsonResponse(res,403,{error:'请求来源不匹配'})}catch{return jsonResponse(res,403,{error:'请求来源无效'})}}
```

仅有 POST + Origin/Host 同源校验；没有看到号主会话令牌或身份层校验。这是“非 `readConversationContext` 的 memory 读取入口”。

## 12. 子 Agent 记忆提交（有意写通道）

`source/index.js` L11520–11536 注册 `bridge_memory_submit`；`memory-hub.js` L277–287：

```js
function submitCandidate(meta,{agentId,text,reason=''}={}){
  if(!agentOn())throw Error('子 Agent 隔离未启用');
  if(!/^agent:[a-z0-9_-]{1,40}-[a-z0-9]{1,24}$/i.test(String(meta?.key||'')))throw Error('只有子 Agent 会话可以提交候选');
  const item=makeAgentCandidate({agentId,text,reason,now});
  // 候选写进号主 scope（小鱼的长期记忆库），子 Agent 只是代提交；审核在同一 scope 完成。
  const owner=String(agentOwner()[0]||'');const target={...meta,key:'private:'+owner,accountId:meta.accountId};
  const d=load(target);d.state.facts=normalizeMemory(d.state.facts);
  // 不允许覆盖已有事实；同 slot 只追加待审核候选，由主控决定。
  d.state.facts.items.push(item);d.state.facts.items=d.state.facts.items.slice(0,150);
  save(d);try{agentLog('agent candidate submitted: '+String(agentId).slice(0,40)+' id='+item.id);}catch{}
  return {id:item.id,status:'pending',confirmed:false};
}
```

这是显式的 pending 候选写通道，不是 `readConversationContext`；但 `submitCandidate` 直接 `load(target)` 后 `save(d)`，没有再次经过 `permitted(meta)`。它的可达性取决于 `chats` 中是否真的存在合法 agent chat；bridge 内没有这样的生产者（见主报告 Q8）。

## 13. `chats` 容器的写入点

`source/index.js` L6010–6016：

```js
function attachChat(sessionId, chat) {
  // ...
  chats.set(sessionId, chat);
}
```

所有 `attachChat` 调用点（L4940、L5132、L5252、L6886、L11218、L11620、L12207）都在 `ensureSession()` 之后；`ensureSession` 的 `recipientDenial` 会拒绝非 `private|group` 的 key。`chats` 没有从 `state.chats` 直接恢复对象的路径；`state.chats` 只存 `sessionId/workspace/owner/...` 元数据（L5829–5840）。
