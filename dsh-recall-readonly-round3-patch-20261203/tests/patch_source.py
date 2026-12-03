from pathlib import Path
p=Path(r'D:\iT\dsh-recall-readonly-round3-patch-20261203\source\index.js')
b=p.read_bytes()

def rep(old,new,label):
    global b
    n=b.count(old)
    if n!=1:
        raise SystemExit(f'{label}: expected 1 occurrence, got {n}')
    b=b.replace(old,new,1)
    print('PATCH',label,'OK')

# 1 inject
old=b"export const inject = ['sessionController'];"
new=(b"export const inject = isDesktop\r\n"
     b"  ? ['sessionController', 'connection']\r\n"
     b"  : ['sessionController'];")
rep(old,new,'inject')

# 2 rejectFeatureRequest before registerFeatureRoutes
old=b"  function registerFeatureRoutes(server) {"
new=(
b"  function rejectFeatureRequest(req, res) {\r\n"
b"    const connection = ctx.connection;\r\n"
b"    if (!connection || typeof connection.requestRejection !== 'function') {\r\n"
b"      req.resume?.();\r\n"
b"      jsonResponse(res, 503, {\r\n"
b"        error: '认证服务不可用，已拒绝访问'\r\n"
b"      });\r\n"
b"      return true;\r\n"
b"    }\r\n"
b"    let rejection;\r\n"
b"    try {\r\n"
b"      rejection = connection.requestRejection(req);\r\n"
b"    } catch (error) {\r\n"
b"      log('feature authentication failed closed: ' +\r\n"
b"        String(error?.message || error).slice(0, 180));\r\n"
b"      rejection = 403;\r\n"
b"    }\r\n"
b"    if (rejection !== undefined) {\r\n"
b"      const status = rejection === 401 ? 401 : 403;\r\n"
b"      req.resume?.();\r\n"
b"      jsonResponse(res, status, {\r\n"
b"        error: status === 401\r\n"
b"          ? '需要通过已登录的桌面端访问'\r\n"
b"          : '当前请求未获授权'\r\n"
b"      });\r\n"
b"      return true;\r\n"
b"    }\r\n"
b"    return false;\r\n"
b"  }\r\n"
b"\r\n"
b"  function registerFeatureRoutes(server) {")
rep(old,new,'rejectFeatureRequest')

# 3 exact route
old=b"    ctx.effect(()=>server.register({kind:'exact',path:'/im-bridge/features',handler:(req,res)=>{rememberEndpoint(req);jsonResponse(res,200,featureSnapshot());}}));"
new=(
b"    ctx.effect(()=>server.register({\r\n"
b"      kind:'exact',\r\n"
b"      path:'/im-bridge/features',\r\n"
b"      handler:(req,res)=>{\r\n"
b"        if (rejectFeatureRequest(req, res)) return;\r\n"
b"        rememberEndpoint(req);\r\n"
b"        jsonResponse(res,200,featureSnapshot());\r\n"
b"      }\r\n"
b"    }));")
rep(old,new,'exact route')

# 4 subroute auth after handler opening
old=(b"path:'/im-bridge/features/'+route,handler:(req,res)=>{\r\n"
     b"      if(req.method!=='POST')")
new=(b"path:'/im-bridge/features/'+route,handler:(req,res)=>{\r\n"
     b"      if (rejectFeatureRequest(req, res)) return;\r\n"
     b"      if(req.method!=='POST')")
rep(old,new,'subroute auth')

# 5 memory-hub branch
old=(
b"    if(route==='memory-hub'){\r\n"
b"      const key=String(body.key||panelOperationKey(''));if(!chatKeyValid(key)||!recordsAllowed(key))throw Error('该对话不在允许范围');const m=hubMeta(key);let result;\r\n"
b"      if(body.action==='search')result=await memoryHub.recall(m,String(body.query||''),{maxChars:4500});\r\n"
b"      else if(body.action==='consolidate')result=await memoryHub.maintain(m,{force:true});\r\n"
b"      else if(body.action==='forget'){result=memoryHub.forget(m,String(body.id||''));clearHandoff(key);}\r\n"
b"      else if(body.action==='clear'){result=memoryHub.clear(m);clearHandoff(key);}\r\n"
b"      else if(body.action&&body.action!=='snapshot')throw Error('未知共享记忆操作');\r\n"
b"      return {ok:true,result,memoryHub:memoryHub.snapshot(m)};\r\n"
b"    }")
new=(
b"    if(route==='memory-hub'){\r\n"
b"      const key=String(body.key||panelOperationKey(''));if(!chatKeyValid(key)||!recordsAllowed(key))throw Error('该对话不在允许范围');const m=hubMeta(key);\r\n"
b"      if(body.action==='search'){\r\n"
b"        const result=await memoryHub.recall(\r\n"
b"          m,\r\n"
b"          String(body.query||''),\r\n"
b"          {\r\n"
b"            maxChars:4500,\r\n"
b"            readOnly:true\r\n"
b"          }\r\n"
b"        );\r\n"
b"        return {ok:true,result};\r\n"
b"      }\r\n"
b"      if(body.action==='snapshot'){\r\n"
b"        return {\r\n"
b"          ok:true,\r\n"
b"          memoryHub:memoryHub.snapshot(m)\r\n"
b"        };\r\n"
b"      }\r\n"
b"      if(body.action==='consolidate'){\r\n"
b"        const result=await memoryHub.maintain(m,{force:true});\r\n"
b"        return {ok:true,result};\r\n"
b"      }\r\n"
b"      if(body.action==='forget'){\r\n"
b"        const result=memoryHub.forget(m,String(body.id||''));\r\n"
b"        clearHandoff(key);\r\n"
b"        return {\r\n"
b"          ok:true,\r\n"
b"          result:{changed:true}\r\n"
b"        };\r\n"
b"      }\r\n"
b"      if(body.action==='clear'){\r\n"
b"        const result=memoryHub.clear(m);\r\n"
b"        clearHandoff(key);\r\n"
b"        return {\r\n"
b"          ok:true,\r\n"
b"          result:{changed:true}\r\n"
b"        };\r\n"
b"      }\r\n"
b"      throw Error('未知共享记忆操作');\r\n"
b"    }")
rep(old,new,'memory-hub')

# 6 localCurrentPersonaState
old=(
b"  function localCurrentPersonaState(chat,request=''){\r\n"
b"    const p=activePersona(chat.key),id=personaStateId(settings.activeAccountId,p),day=calendarNow(Date.now(),'Asia/Shanghai').day;\r\n"
b"    // 子 Agent 会话禁止写共享服装状态：只回读已存值，绝不落盘（写点自我保护，不依赖上层拦截）。\r\n"
b"    if(settings.agentIsolation?.enabled===true&&parseAgentKey(chat.key)){\r\n"
b"      const stored=featureState.localPersonaState?.[id];\r\n"
b"      if(stored&&stored.day===day)return {outfit:stored.outfit||'',headwear:stored.headwear||'',day:stored.day};\r\n"
b"      return {outfit:'',headwear:'',day};\r\n"
b"    }\r\n"
b"    featureState.localPersonaState||={};\r\n"
b"    let scene={};try{scene=lifeMemory?.lifeScene(calendarRole(p.id).meta)||{};}catch{}\r\n"
b"    const recent=messages.filter(r=>(r.accountId||'')===(settings.activeAccountId||'')&&r.personaId===p.id&&calendarNow(r.time,'Asia/Shanghai').day===day).map((r,i,rows)=>({...r,request:r.dir==='out'?[...rows.slice(0,i)].reverse().find(v=>v.chat===r.chat&&v.dir==='in')?.text||'':''}));\r\n"
b"    const value=sharedPersonaOutfit({stored:featureState.localPersonaState[id],day,scene,history:recent,request,owner:chat.isOwner===true,baseline:p.prompt||''});\r\n"
b"    featureState.localPersonaState[id]=value;saveFeatures();return value;\r\n"
b"  }")
new=(
b"  function localCurrentPersonaState(chat,request='',{persist=false}={}){\r\n"
b"    const p=activePersona(chat.key);\r\n"
b"    const id=personaStateId(settings.activeAccountId,p);\r\n"
b"    const day=calendarNow(Date.now(),'Asia/Shanghai').day;\r\n"
b"    const stored=featureState.localPersonaState?.[id];\r\n"
b"    // 所有子 Agent 会话都只读，不允许更新共享服装状态。\r\n"
b"    if(parseAgentKey(chat.key)){\r\n"
b"      if(stored&&stored.day===day){\r\n"
b"        return {\r\n"
b"          outfit:stored.outfit||'',\r\n"
b"          headwear:stored.headwear||'',\r\n"
b"          day:stored.day\r\n"
b"        };\r\n"
b"      }\r\n"
b"      return {outfit:'',headwear:'',day};\r\n"
b"    }\r\n"
b"    let scene={};\r\n"
b"    try{\r\n"
b"      scene=lifeMemory?.lifeScene(calendarRole(p.id).meta)||{};\r\n"
b"    }catch{}\r\n"
b"    // 严格限制历史范围：\r\n"
b"    // 当前私聊只使用当前私聊；当前群聊只使用当前群。\r\n"
b"    // 不允许群聊借用私聊历史推断服装。\r\n"
b"    const recent=messages.filter(r=>\r\n"
b"      r.chat===chat.key&&\r\n"
b"      (r.accountId||'')===(settings.activeAccountId||'')&&\r\n"
b"      r.personaId===p.id&&\r\n"
b"      calendarNow(r.time,'Asia/Shanghai').day===day\r\n"
b"    ).map((r,i,rows)=>({\r\n"
b"      ...r,\r\n"
b"      request:r.dir==='out'\r\n"
b"        ? [...rows.slice(0,i)].reverse()\r\n"
b"            .find(v=>v.chat===r.chat&&v.dir==='in')?.text||''\r\n"
b"        : ''\r\n"
b"    }));\r\n"
b"    const privateOwner=\r\n"
b"      chat.kind==='private'&&chat.isOwner===true;\r\n"
b"    const value=sharedPersonaOutfit({\r\n"
b"      stored,\r\n"
b"      day,\r\n"
b"      scene,\r\n"
b"      history:recent,\r\n"
b"      request,\r\n"
b"      owner:privateOwner,\r\n"
b"      baseline:p.prompt||''\r\n"
b"    });\r\n"
b"    // 默认只计算、不写盘。\r\n"
b"    if(!persist||!privateOwner)return value;\r\n"
b"    // 值未变化时不写盘。\r\n"
b"    if(JSON.stringify(stored??null)===JSON.stringify(value??null))\r\n"
b"      return value;\r\n"
b"    featureState.localPersonaState||={};\r\n"
b"    featureState.localPersonaState[id]=value;\r\n"
b"    if(!saveFeatures()){\r\n"
b"      log('local persona outfit state persistence failed');\r\n"
b"    }\r\n"
b"    return value;\r\n"
b"  }")
rep(old,new,'localCurrentPersonaState')

# 7 readConversationContext outfit branch (reuse existing privateOwner to avoid duplicate const)
old=(
b"          // Only the genuine current human message may update the shared wardrobe.\r\n"
b"          const value=localCurrentPersonaState(chat,String(options.trustedWords||''));")
new=(
b"          const trustedWords=String(options.trustedWords||'');\r\n"
b"          const value=localCurrentPersonaState(\r\n"
b"            chat,\r\n"
b"            trustedWords,\r\n"
b"            {\r\n"
b"              // 只有真实号主私聊消息经过 prepareCalendarContext\r\n"
b"              // 传入 trustedWords 时，才允许进行状态更新。\r\n"
b"              // 直接调用 bridge_context 没有 trustedWords，默认只读。\r\n"
b"              persist:privateOwner&&trustedWords.trim().length>0\r\n"
b"            }\r\n"
b"          );")
rep(old,new,'readConversationContext outfit')

# 8 local chat path
old=b"    let personaState=wantsOutfit?localCurrentPersonaState(chat,String(payload._bridgeMemoryUserText||text)):undefined;"
new=(
b"    const wardrobeRequest=String(payload._bridgeMemoryUserText||text);\r\n"
b"    let personaState=wantsOutfit\r\n"
b"      ?localCurrentPersonaState(\r\n"
b"          chat,\r\n"
b"          wardrobeRequest,\r\n"
b"          {\r\n"
b"            persist:\r\n"
b"              chat.kind==='private'&&\r\n"
b"              chat.isOwner===true&&\r\n"
b"              wardrobeRequest.trim().length>0\r\n"
b"          }\r\n"
b"        )\r\n"
b"      :undefined;")
rep(old,new,'local chat path')

# 9 ownPortrait fallback
old=b"    if(imagePlan?.ownPortrait&&!personaState)personaState=localCurrentPersonaState(chat,String(payload._bridgeMemoryUserText||text));"
new=(
b"    if(imagePlan?.ownPortrait&&!personaState)personaState=localCurrentPersonaState(\r\n"
b"      chat,\r\n"
b"      String(payload._bridgeMemoryUserText||text)\r\n"
b"    );")
rep(old,new,'ownPortrait fallback')

p.write_bytes(b)
print('WROTE',len(b),'bytes','CRLF',b.count(b'\r\n'),'LF',b.count(b'\n'))
