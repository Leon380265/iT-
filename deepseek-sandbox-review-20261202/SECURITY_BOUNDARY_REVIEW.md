# 安全边界源码审查

审查对象：`D:\iT\dsh-test-lab\src`（沙箱副本）与生产 `D:\iT\dsh-im-bridge`（只读对照）。
审查时间：2026-12-02 21:36–21:41（本机 UTC+8）。
约束：未启动生产 DSH、未执行一键启动、未修改生产代码、未读写 `memory-hub` 内容、未使用真实记忆数据、未启用生产开关。

> 行号以沙箱副本为准。`index.js` 与生产只差两处路径字符串（`WRITE_TOOL_WHITELIST` 及其描述），行号一致，可直接映射回生产。

## 1. 子 Agent 记忆写入入口

入口只有 `bridge_memory_submit`，`agentId` 来自会话 key，不由模型参数决定。

```js
// index.js:11525-11536
const submitStop=tools.register({
  name:'bridge_memory_submit',
  ...
  execute:async(args,exec)=>{
    const chat=chats.get(String(exec.agent?.id||''));
    if(!chat)throw Error('子 Agent 会话不可用');
    const agentId=parseAgentKey(chat.key)?.agentId;
    if(!agentId)throw Error('只有子 Agent 会话可以提交记忆候选');
    const meta={accountId:settings.activeAccountId||'',key:chat.key,personaId:activePersona(chat.key).id,personaName:activePersona(chat.key).name};
    return memoryHub.submitCandidate(meta,{agentId,text:String(args.text||''),reason:String(args.reason||'')});
  },
});
```

```js
// agent-isolation.js:88-100
export function makeAgentCandidate({agentId,text,reason='',now=()=>Date.now(),id}={}){
  ...
  return {
    id: id || randomUUID(), kind: 'pending', proposedKind: 'fact',
    text: body, confirmed: false, pinned: false,
    source: {type: 'agent', agentId: aid, observedAt: t},
    reviewReason: String(reason || '').slice(0,180),
    createdAt: t, updatedAt: t,
  };
}
```

```js
// memory-hub.js:277-287
function submitCandidate(meta,{agentId,text,reason=''}={}){
  if(!agentOn())throw Error('子 Agent 隔离未启用');
  if(!/^agent:[a-z0-9_-]{1,40}-[a-z0-9]{1,24}$/i.test(String(meta?.key||'')))throw Error('只有子 Agent 会话可以提交候选');
  const item=makeAgentCandidate({agentId,text,reason,now});
  const owner=String(agentOwner()[0]||'');const target={...meta,key:'private:'+owner,accountId:meta.accountId};
  const d=load(target);d.state.facts=normalizeMemory(d.state.facts);
  d.state.facts.items.push(item);d.state.facts.items=d.state.facts.items.slice(0,150);
  save(d);try{agentLog('agent candidate submitted: '+String(agentId).slice(0,40)+' id='+item.id);}catch{}
  return {id:item.id,status:'pending',confirmed:false};
}
```

结论：子 Agent 不能直接写已确认事实；只能追加 `pending` 候选，强制 `confirmed:false`、`source.type='agent'`。候选最终进入号主 scope，最多保留 150 条，超出后丢弃最旧候选。**没有 TTL/过期时间**，见第 7 节。

## 2. review 审核入口与调用者身份校验

```js
// index.js:11540-11554
const reviewStop=tools.register({
  name:'bridge_memory_review',
  ...
  execute:async(args,exec)=>{
    const chat=chats.get(String(exec.agent?.id||''));
    if(!chat)throw Error('主控会话不可用');
    if(parseAgentKey(chat.key))throw Error('子 Agent 不能审核自己的记忆候选');
    // 审核权只落在号主私聊：群聊与其它会话一律禁用该工具，避免群友经群聊间接触发转正。
    if(!(chat.kind==='private'&&chat.isOwner===true))throw Error('记忆审核只能在号主私聊中进行');
    ...
    if(args.list===true){const snap=memoryHub.snapshot({...meta,key:'private:'+(settings.owners||[])[0]}); ...}
    ...
    return memoryHub.reviewCandidate(meta,{id:String(args.id),approve:args.approve===true,note:String(args.note||'')});
  },
});
```

```js
// agent-isolation.js:117-135
export function reviewAgentCandidate({item, approve, meta, ownerIds = [], note = '', now = () => Date.now()} = {}) {
  const key = String(meta?.key || '');
  if (isAgentKey(key) || meta?.agentId) throw Error('子 Agent 不能审核自己的记忆候选，只有主控（小鱼）可以审');
  if (!item || item.kind !== 'pending' || item.source?.type !== 'agent') throw Error('只能审核待定的 agent 候选');
  if (approve !== true) return {item: null, needsOwner: false};
  const isOwnerPrivate = /^private:\d{5,20}$/.test(key) && ownerIds.map(String).includes(key.slice(8));
  if (!isOwnerPrivate && REVIEW_SAFETY_RE.test(String(item.text || ''))) {
    return {item:{...item, reviewReason:'触碰安全底线（权限/发送/配置等），需号主私聊确认后才能转正', updatedAt:now()}, needsOwner:true};
  }
  const t = now();
  return {item:{...item, kind:item.proposedKind==='preference'?'preference':'fact', confirmed:true,
    source:{...item.source, type:'agent-approved', approvedBy:'main'}, reviewReason:'', updatedAt:t}, needsOwner:false};
}
```

结论：
- 工具路径有两层：外层只允许号主私聊 (`index.js:11550`)，内层拒绝 agent key（`agent-isolation.js:119`）。当前生产工具路径是安全的。
- 内层函数单独看，把“任何非子 Agent 会话”都视为主控；若将来有其他调用者绕过 `index.js` 的号主私聊门，群聊里对“不含安全底线词”的候选可以直接转正。建议把“只能号主私聊”下沉到 `reviewAgentCandidate` 或 `memoryHub.reviewCandidate`，不要只依赖工具层。
- `args.list===true` 使用 `settings.owners[0]` 拼 key，而不是当前 `chat.key`；`owners` 为空时 key 为 `private:undefined`，列表可能读不到。这是旁路小问题，不影响 approve 主路径。

## 3. epoch / sessionId 校验位置

### 3.1 交接备忘录（含 sessionId）

```js
// index.js:1019
const epoch = JSON.stringify([settings.activeAccountId || '', activePersona(chat.key).id, featureState.generation || 0, featureState.revisions[chat.key] || 0, handoffEpoch.get(chat.key) || 0, epochAll, chat.sessionId || '']);

// index.js:1035-1036
const epochNow = JSON.stringify([settings.activeAccountId || '', activePersona(chat.key).id, featureState.generation || 0, featureState.revisions[chat.key] || 0, handoffEpoch.get(chat.key) || 0, epochAll, chat.sessionId || '']);
if (epoch !== epochNow) { log('[handoff-memo] epoch 已变，丢弃过期备忘录: ' + chat.key); return; }
```

覆盖账号、人设、generation、revisions、handoffEpoch、全局 epochAll、sessionId。异步生成后在同一同步片段重算比对，迟到结果会被丢弃。

### 3.2 soul（按 persona，不按 sessionId）

```js
// soul.js:109
const epoch=hashOf([d.text,d.lastAt,d.lastFullAt,d.evidence.length]);
// soul.js:112-114
if(closed||!allowed?.(meta)||config().enabled!==true)throw Error('SUPERSEDED');
const d2=get(meta);
if(hashOf([d2.text,d2.lastAt,d2.lastFullAt,d2.evidence.length])!==epoch)throw Error('SUPERSEDED');
```

soul 的 epoch 不含 `sessionId`；它按 `accountId+personaId` 隔离，迟到结果只会在同一 persona 文档上比对。换会话但同一 persona 时，旧结果仍可能被接受；这是设计口径，不是跨人设串号。若要求“会话级”隔离，需要另外加 sessionId。

### 3.3 persona-growth（含 revision）

```js
// persona-growth.js:128
const epoch=hash([signature(d.meta),d.history,d.revision||0])
// persona-growth.js:131
if(closed||!allowed(meta)||!config().enabled||epoch!==hash([signature(meta),d.history,d.revision||0])||!sourceExists(meta,record))throw Error('SUPERSEDED');
```

`clear()` 会把 `revision` 加 1，因此迟到结果会被 `SUPERSEDED` 丢弃；不含 sessionId。

## 4. 清空记忆的缓存与持久化清理路径

```js
// memory-hub.js:303
function clear(meta){if(!permitted(meta))throw Error('当前对话没有记忆权限');const d=load(meta);d.state.cutoff=now();d.state.facts=normalizeMemory({});d.state.views={};d.index=null;save(d);return snapshot(meta);}
```

```js
// memory-hub.js:310
return {..., clear, ..., reload(){cache.clear();catalog=null}, close(){closed=true;cache.clear();catalog=null}};
```

```js
// memory-hub.js:267-273（forget）
function forget(meta,id){
  ...
  if(fact)local.state.facts.items=local.state.facts.items.filter(f=>f.id!==id);
  const source=docs.find(d=>d.rows.some(r=>r.id===id))||local;
  source.state.suppressed=[...new Set([...source.state.suppressed,...ids])];
  for(const d of docs){... d.index=null; if(changed)save(d);}
  return snapshot(meta);
}
```

```js
// handoff-memo.js 清理
remove(meta) { ... delete doc.memos[k]; saveAll(doc); return true; }
removeByKey(chatKey) { ... }
clearAll() { saveAll({version:1,memos:{}}); }
```

结论：
- `clear()` 是逻辑清空：写 `cutoff=now()`，清空 facts/views，`index=null` 后保存；原始 `rows` 不删除（`rawPreserved:true`），由 cutoff 让旧行不再活跃。
- `clear()` **不清** `cache` Map，也不清 `catalog`；由于它原地修改并保存同一个 document，当前缓存对象不会持有旧 facts/views，但这不是“统一清空全部缓存”的实现。真正清缓存只有 `reload()` / `close()`。
- **`clear()` 不清独立的 importance-index**。`importance-index` 只存 id+枚举、不存原文，但清空记忆后索引条目仍会保留，直到单独重建/覆盖。若“全部持久化清理”包括分级索引，这是一处缺口。
- handoff/soul/persona-growth 各有自己的 `clear/reset`，`memoryHub.clear` 不会自动级联清理它们；调用方 `index.js:8972-8973` 在 `forget/clear` 时另行 `clearHandoff`，但 soul/persona-growth 没有在同一路径统一清。需要按产品语义确认这是否符合“清空记忆”。

## 5. role 过滤与缺失 role 的处理

```js
// soul.js:47-53
if(!ids.every(id=>events.some(e=>e.id===id)))continue;
// 来源限定：证据只能取自小鱼自己的话（assistant）或号主本人的话（owner），
// 任何群友/他人的发言一律不得成为人格证据，防止群聊内容污染人格。
if(!ids.every(id=>{const e=events.find(v=>v.id===id);return e&&(e.role==='assistant'||e.role==='owner');}))continue;
// 逐字核实：quote 必须是任一来源事件的原文子串
if(!ids.some(id=>String(events.find(e=>e.id===id)?.text||'').includes(quote)))continue;
```

结论：只允许 `assistant` / `owner`；缺失 role、群友、未知角色一律丢弃。当前 `fixtures/fake-chat.jsonl` 三条记录都已经没有 `role` 字段（且首行 JSON 已损坏），所以用当前夹具重跑 soul 会“证据均无法在聊天记录中核实”。测试报告说“修夹具标 role:'owner' 后通过”，但修好的夹具没有保留下来。

## 6. 原生工具调用的权限检查位置

调用链：

```js
// index.js:11141（节选）
const denial=currentOwnerToolDenial(chat,exec);if(denial)throw Error(denial);
...
executionRuntime.beginHost(exec,context);
```

```js
// execution-runtime.js:59-62
function beginHost(exec,context){
  const delegated=nativeDesktopDelegation(exec);if(delegated){...}
  if(ADMIN.has(exec.name)||/^bridge_/.test(exec.name))return;
  return begin(exec,context);
}
```

```js
// operation-policy.js:97-105
function check(meta,args,trusted={},options={}){
  const chatKey=String(meta?.chatKey||meta?.chat||'');
  const isMain=typeof isMainSession==='function'?isMainSession(chatKey):!(meta&&meta.agentId);
  if(!isMain){
    const v=agentWriteVerdict(meta,args,{isMainSession});
    if(!v.allow){const err=Error('子 Agent 无此操作权限：'+v.reason);err.code='AGENT_DENIED';throw err;}
  }
  ...
}
```

**关键发现：**

```js
// index.js:1161-1164
function currentOwnerToolDenial(chat, exec) {
  // 不拦截：越界操作交由 DSH 的 workspace-write 预设兜底报错，由模型自己决定如何应对
  return undefined;
}
```

`currentOwnerToolDenial` 是永久 `undefined`，不是实际检查。也就是说：
- 号主/主控会话的原生工具（pwsh、读写文件等）在这一层没有任何拦截，完全依赖 DSH 的 workspace-write preset 和宿主权限。
- 子 Agent 的原生工具仍会走 `beginHost -> begin -> policy.check -> agentWriteVerdict`，`pwsh`/`write_file` 不在 `AGENT_ALLOW_TOOLS` 会被 `AGENT_DENIED`；`bridge_*` 工具在 `beginHost` 第 61 行直接 return，绕过 operation-policy，必须各自在 execute 内部自校验。
- 因此“原生工具调用的权限检查位置”存在，但对主控是 no-op；不能把它当作独立的安全边界。测试 case8 只测了纯函数 `agentWriteVerdict`，没有验证 `tools/execute` 实际钩子或 `currentOwnerToolDenial`。

## 7. pending 记忆候选生命周期

```js
// memory-hub.js:277-287：提交
d.state.facts.items.push(item);d.state.facts.items=d.state.facts.items.slice(0,150);
```

```js
// memory-hub.js:291-301：审核
const result=reviewAgentCandidate({item,approve,meta,ownerIds:agentOwner(),note,now});
if(approve===true&&result.item){...Object.assign(i,result.item);}
else d.state.facts.items=d.state.facts.items.filter(f=>f.id!==String(id));
save(d);...
return {id:String(id),status:approve!==true?'rejected':result.needsOwner?'pending':result.item?.confirmed===true?'confirmed':'pending',needsOwner:result.needsOwner===true};
```

生命周期：
1. 子 Agent `submitCandidate` -> `pending`、`confirmed:false`、`source.type='agent'`，写入号主 scope。
2. 主控 `approve=false` -> 从 facts.items 删除，返回 `rejected`。
3. 主控 `approve=true` 且不触安全底线 -> `confirmed:true`，`source.type='agent-approved'`，返回 `confirmed`。
4. `approve=true` 但触安全底线且非号主私聊 -> 保持 `pending`，`needsOwner:true`，等号主确认。
5. 无 TTL、无自动过期；只有 150 条上限，超出后 `slice(0,150)` 从尾部丢旧候选。没有按时间清理的逻辑。

## 8. 配置/同步层面的边界问题

1. **`cordis.patch.yml` YAML 被破坏**
   生产：
   ```yaml
         config:
           wsUrl: 'ws://127.0.0.1:3001'
   ```
   沙箱：
   ```yaml
   config:
           dataDir: 'D:/iT/dsh-test-lab/data'
           wsUrl: 'ws://127.0.0.1:3001'
   ```
   `config:` 被顶到第 0 列，不再是 `im-bridge` 的子键；`dataDir` 缩进 8 空格，YAML 语义错乱。原因是 `sync-to-sandbox.ps1:147` 的替换字符串使用 `$2` 在 PowerShell 中未按捕获组展开，丢了原缩进。`sandbox-run.mjs` 不加载该 YAML，所以本次模块级测试没有触发；但任何“完整 DSH”用这份 patch 启动都会遇到配置结构问题。

2. **`wsUrl` 仍指向生产 3001**
   沙箱 `cordis.patch.yml` 的 `wsUrl: 'ws://127.0.0.1:3001'` 没有改。模块级 runner 不读它，所以“本次未连接生产 3001”成立；但这份配置本身保留了生产端口，不能作为“完整 DSH 沙箱”的安全配置交付。

3. **`DSH_HOME` 守卫是可选的**
   `sandbox-run.mjs:24-28` 只有 `envHome` 存在时才校验；未设置 `DSH_HOME` 时直接继续。脚本随后用常量 `ROOT='D:/iT/dsh-test-lab'`，所以不会自动去生产路径，但“硬校验”描述不准确，建议改为未设置即拒绝。

4. **同步脚本读取生产 settings**
   `sync-to-sandbox.ps1:154` 读 `D:\iT\dsh-home\im-bridge\settings.json` 做脱敏，随后写沙箱。当前输出已删除 `accounts/owner/owners/groups/disabledUsers/personae` 等，`basePersona` 为 `[SANDBOX_FAKE_PERSONA]`；但同步阶段确实访问了生产配置目录（只读），这与“运行期零生产访问”不是同一件事，交付时应分开声明。

5. **同步不幂等，资源目录重复**
   当前 `src` 有 852 个文件：182 代码 + `assets` 384（外层 192 + 内层 192）+ `vendor` 246（123+123）+ `tools` 36（18+18）+ `locale` 4（2+2）。`assets/assets`、`vendor/vendor`、`tools/tools`、`locale/locale` 都是逐字节相同的嵌套副本；原因是 `Copy-Item -Recurse` 到已存在目录时把源目录复制进了目标目录内部。功能上一般不影响 Node 解析，但清单/哈希/体积会被污染，且每次重跑继续嵌套。

## 9. 结论

- 子 Agent 写入与 review 主路径有实际门禁：写入只能 pending，审核工具只允许号主私聊；这两层方向正确。
- 但 `reviewAgentCandidate` 内层仍把“非 agent”当主控，outer gate 是唯一号主私聊约束；建议下沉。
- `currentOwnerToolDenial` 是 no-op，原生工具的主控侧权限检查并不存在；不能把它写成“已硬拦截”。
- `clear()` 只做逻辑 cutoff，不清 importance-index、不级联 soul/persona-growth，也不清 `cache/catalog`；称“清空全部缓存和持久化”不准确。
- pending 候选无 TTL，只有 150 条上限。
- `cordis.patch.yml` 结构错误且保留生产 3001，不能用于完整 DSH 沙箱。
- 本次测试是模块级 runner，不是完整 DSH；测试结论不能外推到完整实例。

