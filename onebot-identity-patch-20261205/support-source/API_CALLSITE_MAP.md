# 固定候选 API 调用入口地图

> 本文件只做生产源码的只读、原样提取和静态位置标注。未修改生产文件、当前候选文件、NapCat、DSH、配置、记忆或定时任务；未启停服务，未启动 WebSocket，未发送测试消息。

- 生成日期：2026-12-05（Asia/Seoul）
- 生产目录：`D:\iT\dsh-im-bridge`
- 固定候选：`D:\iT\dsh-onebot-patch-20261205\candidate\PATCHED_INDEX.js`
- 候选 SHA256：`86BDE3FBEF2FFB99EBC51AA814714488ECD9F84D52C3371022FC64CEBC34C4EB`
- 候选固定 commit：`36f7c4d40de700575e41ce6cdb3d1aa82a4a0e30`
- 交付目录：`D:\iT\dsh-onebot-patch-20261205\support-source`
- 本文只做静态定位和原文摘录，不修改候选，不设计修正。

## 0. 扫描范围与方法

- 对象：固定候选 `PATCHED_INDEX.js`，SHA256 `86BDE3FBEF2FFB99EBC51AA814714488ECD9F84D52C3371022FC64CEBC34C4EB`，`984,557` bytes，`12528` 个 LF 行（另有末尾换行）。
- 方法：Acorn 8.x 解析 `sourceType:module`、`ecmaVersion:latest`；枚举 `CallExpression` 的 `callee`；再用逐行读取核对原文。
- 未执行候选代码，未启动 WebSocket，未连接 NapCat，未发送消息，未修改任何文件。
- 本文所称“身份验证”特指候选中的本机 OneBot 身份门：`verifiedOneBotSocket === socket` 且 `isLocalOneBotUrl()` 为真。不是泛指 WebUI 登录、HTTP 路由鉴权或 NapCat 的 token 校验。

## 1. 结论摘要

| 项目 | 数量/位置 | 是否经过本机 OneBot 身份门 |
|---|---:|---|
| `action(name, params)` 定义 | L2965–L2972 | **无**（函数体内没有 `verifiedOneBotSocket` 判断） |
| `action()` 实际调用点 | **0** | 不适用；静态源码中没有 `action(...)` 调用 |
| `action()` 内直接发送 | L2969 `socket.send(...)` | **无** |
| `request(name, params, timeoutMs)` 定义 | L2975–L3012 | **有**（L2976–L2991） |
| `request()` 实际调用点 | **23**（R01–R23） | 经统一门；`get_login_info`/`get_status` 为 allowlist |
| `request()` 内直接发送 | L3009 `socket?.send(payload)` | **有**（发送前已过 L2976–L2991） |
| `client.send` 调用 | **0** | 不适用 |
| `socket.send` 调用 | **2**（L2969、L3009） | 1 处无、1 处有 |
| `MiniWebSocket.send(text)` 方法 | L480–L483 | 传输层方法，不构造 OneBot API，不计为 API 入口 |

**关键事实：** `action()` 是未加身份门的直接发送函数，但在当前固定候选中静态调用点为 0；`request()` 是实际承载 23 个调用点的统一入口，且有本机身份门。`action()` 的 `send_msg` 分支（L2966）只入发送队列，不直接发送；队列最终仍走 `request('send_msg')`。

## 2. `action()` 的全部实际调用位置

### 2.1 静态结果

- Acorn 枚举 `CallExpression` 且 `callee.type === 'Identifier' && callee.name === 'action'`：**0 条**。
- 未发现 `action(...)`、`action.call(...)`、`action.apply(...)`、`export { action }` 或将 `action` 作为值传递的引用。
- 源码中还有大量 `action` 字样，但它们是对象属性名、成员访问、参数名或局部变量（例如 `input.action`、`pick.action`、`beginQqAction(action,...)`），不是对 L2965 这个函数声明按名调用。
- 结论仅限静态源码；未做运行时插桩，不能据此证明运行时绝无动态访问。

### 2.2 `action()` 原文（L2965–L2972）

```js
  function action(name, params) {
    if (name === 'send_msg') { const kind = params.message_type === 'group' ? 'group' : 'private'; return !!queueOutgoing({ kind, chatId: String(kind === 'group' ? params.group_id : params.user_id) }, params.message || []); }
    if (!socket || !socket.ready) return false;
    const echo = `${onebotEchoPrefix}b${(echoSeq += 1)}`;
    const evidence=beginQqAction(name,qqActionTarget(params)),accepted=socket.send(JSON.stringify({ action: name, params, echo }));
    finishQqAction(evidence,{status:accepted?'unknown':'failed',verified:false,coverage:accepted?'已发送操作，未要求回执，结果未知':'操作未送出'});
    return accepted;
  }
```

原文要点：L2967 检查 `socket && socket.ready`；L2968 生成 echo；L2969 直接 `socket.send(JSON.stringify({action:name,params,echo}))`；L2970 记录 `status:accepted?'unknown':'failed', verified:false`；函数内没有 `verifiedOneBotSocket`、`isLocalOneBotUrl()` 或 `ONEBOT_IDENTITY_UNVERIFIED` 判断。

## 3. `request()` 的统一身份门

### 3.1 `request()` 原文（L2975–L3012）

```js
  function request(name, params, timeoutMs = 15000) {
    if (
      isLocalOneBotUrl() &&
      socket?.ready === true &&
      verifiedOneBotSocket !== socket &&
      !['get_login_info', 'get_status'].includes(String(name))
    ) {
      return Promise.reject(Object.assign(
        new Error('本机 OneBot 身份尚未核验，拒绝执行 API'),
        {
          code: 'ONEBOT_IDENTITY_UNVERIFIED',
          submitted: false,
          retryable: false,
          deliveryUnknown: false
        }
      ));
    }
    if(['send_msg','send_private_msg','send_group_msg'].includes(name)){
      const kind=name==='send_private_msg'?'private':name==='send_group_msg'?'group':params?.message_type;
      const target=String(kind==='private'?params?.user_id:params?.group_id),key=kind+':'+target;
      const denial=recipientDenial({kind,chatId:target,key},settings)||(!recordsAllowed(key)?'发送对象未获允许':'');
      if(denial)return Promise.reject(new Error(denial));
    }
    if (!socket || !socket.ready) return Promise.reject(Object.assign(new Error('还没连上 NapCat'),{code:'ONEBOT_NOT_READY',submitted:false,retryable:true,deliveryUnknown:false}));
    const echo = `${onebotEchoPrefix}r${(echoSeq += 1)}`,evidence=beginQqAction(name,qqActionTarget(params));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingCalls.delete(echo);
        reject(Object.assign(new Error(`${name}: 超时`),{submitted:true,deliveryUnknown:true,retryable:false}));
      }, timeoutMs);
      pendingCalls.set(echo, { name, resolve, reject, timer });
      let payload;
      try{payload=JSON.stringify({action:name,params,echo});}catch(error){clearTimeout(timer);pendingCalls.delete(echo);reject(Object.assign(error,{submitted:false,retryable:false,deliveryUnknown:false}));return;}
      try{
        if(!socket?.send(payload)){clearTimeout(timer);pendingCalls.delete(echo);reject(Object.assign(new Error('连接尚未就绪，消息没有提交'),{code:'ONEBOT_NOT_READY',submitted:false,retryable:true,deliveryUnknown:false}));}
      }catch(error){clearTimeout(timer);pendingCalls.delete(echo);reject(Object.assign(error,{submitted:true,deliveryUnknown:true,retryable:false}));}
    }).then(result=>{finishQqAction(evidence,qqActionResult(name,result));return result;},error=>{finishQqAction(evidence,{status:error.submitted===false?'failed':error.deliveryUnknown||/超时|断开|连接/.test(error.message)?'unknown':'failed',verified:false,error:calendarSafeText(String(error.message)).slice(0,240)});throw error;});
  }
```

### 3.2 门条件（L2976–L2991）

同时满足以下条件时拒绝：

1. `isLocalOneBotUrl()` 为真；
2. `socket?.ready === true`；
3. `verifiedOneBotSocket !== socket`；
4. `String(name)` 不是 `get_login_info` 或 `get_status`。

拒绝对象为 `Error('本机 OneBot 身份尚未核验，拒绝执行 API')`，附加 `code:'ONEBOT_IDENTITY_UNVERIFIED'`、`submitted:false`、`retryable:false`、`deliveryUnknown:false`。

### 3.3 门的边界

- `isLocalOneBotUrl()` 在 L5541–L5549 只认 `127.0.0.1`、`localhost`、`::1`；远程 `wsUrl` 不会触发这个本机门。
- `get_login_info` 与 `get_status` 是 allowlist；它们在 `verifiedOneBotSocket` 尚未设置时也能发送，供连接核验和心跳使用。
- `send_msg`、`send_private_msg`、`send_group_msg` 另有 L2992–L2997 的收件人检查（`recipientDenial` 与 `recordsAllowed`），与身份门是两道独立检查。
- `verifiedOneBotSocket` 与 `verifiedLocalAccountId` 的声明在 L1058–L1059。

### 3.4 相关状态与本地 URL 判定原文

L1058–L1059：

```js
  let verifiedLocalAccountId = '';
  let verifiedOneBotSocket = null;
```

L5541–L5549：

```js
  function isLocalOneBotUrl() {
    try {
      const host = new URL(cfg.wsUrl).hostname
        .replace(/^\[|\]$/g, '')
        .toLowerCase();
      return ['127.0.0.1', 'localhost', '::1'].includes(host);
    } catch {
      return false;
    }
```

## 4. 直接发送清单

| 编号 | 行号 | 表达式 | 所在函数 | 发送内容 | 身份门 |
|---|---:|---|---|---|---|
| S1 | L2969 | `socket.send(...)` | `action()` | `JSON.stringify({action:name,params,echo})` | **无** |
| S2 | L3009 | `socket?.send(payload)` | `request()` | `payload=JSON.stringify({action:name,params,echo})` | **有**，L2976–L2991 在前 |

`client.send`：0 处。`MiniWebSocket.send(text)` 是 S1/S2 最终调用的传输方法，定义在 L480–L483；它只检查 `ready`/`socket`/`writable` 并写 WebSocket 帧，不构造 `{action,...}`，不单独构成 OneBot API 入口。

### 4.1 S1 上下文（L2965–L2972）

```js
  function action(name, params) {
    if (name === 'send_msg') { const kind = params.message_type === 'group' ? 'group' : 'private'; return !!queueOutgoing({ kind, chatId: String(kind === 'group' ? params.group_id : params.user_id) }, params.message || []); }
    if (!socket || !socket.ready) return false;
    const echo = `${onebotEchoPrefix}b${(echoSeq += 1)}`;
    const evidence=beginQqAction(name,qqActionTarget(params)),accepted=socket.send(JSON.stringify({ action: name, params, echo }));
    finishQqAction(evidence,{status:accepted?'unknown':'failed',verified:false,coverage:accepted?'已发送操作，未要求回执，结果未知':'操作未送出'});
    return accepted;
  }
```

### 4.2 S2 上下文（L2998–L3011）

```js
    if (!socket || !socket.ready) return Promise.reject(Object.assign(new Error('还没连上 NapCat'),{code:'ONEBOT_NOT_READY',submitted:false,retryable:true,deliveryUnknown:false}));
    const echo = `${onebotEchoPrefix}r${(echoSeq += 1)}`,evidence=beginQqAction(name,qqActionTarget(params));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pendingCalls.delete(echo);
        reject(Object.assign(new Error(`${name}: 超时`),{submitted:true,deliveryUnknown:true,retryable:false}));
      }, timeoutMs);
      pendingCalls.set(echo, { name, resolve, reject, timer });
      let payload;
      try{payload=JSON.stringify({action:name,params,echo});}catch(error){clearTimeout(timer);pendingCalls.delete(echo);reject(Object.assign(error,{submitted:false,retryable:false,deliveryUnknown:false}));return;}
      try{
        if(!socket?.send(payload)){clearTimeout(timer);pendingCalls.delete(echo);reject(Object.assign(new Error('连接尚未就绪，消息没有提交'),{code:'ONEBOT_NOT_READY',submitted:false,retryable:true,deliveryUnknown:false}));}
      }catch(error){clearTimeout(timer);pendingCalls.delete(echo);reject(Object.assign(error,{submitted:true,deliveryUnknown:true,retryable:false}));}
    }).then(result=>{finishQqAction(evidence,qqActionResult(name,result));return result;},error=>{finishQqAction(evidence,{status:error.submitted===false?'failed':error.deliveryUnknown||/超时|断开|连接/.test(error.message)?'unknown':'failed',verified:false,error:calendarSafeText(String(error.message)).slice(0,240)});throw error;});
```

### 4.3 `MiniWebSocket.send` 上下文（L480–L483）

```js
  send(text) {
    if (!this.ready || !this.socket || this.socket.destroyed || this.socket.writable === false) return false;
    return this.writeFrame(0x1, Buffer.from(text, 'utf8')) !== false;
  }
```

## 5. `request()` 调用点清单（23 处）

| 编号 | 行号 | 所在函数/位置 | API 名称 | 类型 | 本机身份门 | 备注 |
|---|---:|---|---|---|---|---|
| R01 | L3963 | readQuotedImageContext | `get_msg` | 读 | 经 request；需核验 | `String(id)` 首次读取 |
| R02 | L3965 | readQuotedImageContext | `get_msg` | 读 | 经 request；需核验 | `Number(id)` 回退读取 |
| R03 | L4673 | setSignature | `set_self_longnick` | 写 | 经 request；需核验 | 修改签名 |
| R04 | L4674 | setSignature | `get_stranger_info` | 读 | 经 request；需核验 | 签名读回核对 |
| R05 | L4768 | qzoneFriends | `get_friend_list` | 读 | 经 request；需核验 | 空间好友读取 |
| R06 | L4803 | refreshFriendCache | `get_friend_list` | 读 | 经 request；需核验 | `no_cache:true` 缓存刷新 |
| R07 | L5703 | verifySocketIdentity | `get_login_info` | 读 | 经 request；allowlist | 本机身份核验第一层，核验前调用 |
| R08 | L5715 | verifySocketIdentity | `get_login_info` | 读 | 经 request；allowlist | 远程 OneBot 分支，核验前调用 |
| R09 | L5779 | connectSocket/onOpen heartbeat | `get_status` | 读 | 经 request；allowlist | 20 秒心跳，核验前也可能调用 |
| R10 | L6821 | qqImageInput | `get_image` | 读 | 经 request；需核验 | 图片输入 |
| R11 | L6850 | transcribeRecord | `get_record` | 读 | 经 request；需核验 | 语音转写取音频 |
| R12 | L7923 | deliveryReadRequest | `get_msg` | 读 | 经 request；需核验 | 发送核对，仅允许 get_msg/历史接口 |
| R13 | L7926 | deliveryReadRequest | `get_friend_msg_history / get_group_msg_history` | 读 | 经 request；需核验 | 历史核对，带 1.8 秒缓存 |
| R14 | L8038 | videoReader.getPlatformFile | `get_file` | 读 | 经 request；需核验 | 视频文件读取 |
| R15 | L8038 | videoReader.getPlatformFile | `get_video` | 读 | 经 request；需核验 | `get_file` 失败后的回退 |
| R16 | L8260 | flushOutbox | `send_msg` | 写 | 经 request；需核验 | 持久发送队列；另走收件人检查 |
| R17 | L8518 | catchUpMissedMessages | `get_friend_msg_history / get_group_msg_history` | 读 | 经 request；需核验 | 补收历史，超时 8000 |
| R18 | L9228 | featureAction/withdraw | `delete_msg` | 写 | 经 request；需核验 | 撤回消息 |
| R19 | L9292 | readLoginState | `get_status` | 读 | 经 request；allowlist | WebUI 读取失败时的回退 |
| R20 | L10719 | /im-bridge/debug/probe | `动态 name（allowlist 内）` | 读 | 经 request；动态名 | 允许列表：get_login_info、get_version_info、get_cookies、get_csrf_token、get_friend_list、get_group_list、get_status |
| R21 | L11461 | readQqHistory | `get_friend_msg_history / get_group_msg_history` | 读 | 经 request；需核验 | bridge_qq_read history |
| R22 | L11599 | nativeQq.request | `动态 name` | 读/写 | 经 request；动态名 | bridge_qq_api 的 catalog/call；name 由目录决定 |
| R23 | L12419 | installOutboxWatcher | `send_msg` | 写 | 经 request；需核验 | outbox.jsonl 文件监听发送；另走收件人检查 |

> 全局边界：上表的“经 request”指调用进入 L2975 的 `request()`；只有当 `isLocalOneBotUrl()` 为真且 socket 已 ready 时才触发本机身份门。远程 URL 不走这个门。`get_login_info`/`get_status` 即使在本机、未核验时也放行。

## 6. 各调用点原始上下文

### G01 · R01–R02 · L3963/L3965 · `readQuotedImageContext` · `get_msg`

覆盖：R01（L3963，String(id)）、R02（L3965，Number(id) 回退）。

```js
    let original; let fetchError;
    try {
      original = await request('get_msg', {message_id: String(id)}, 4500);
    } catch (e1) {
      try { original = await request('get_msg', {message_id: Number(id)}, 4500); } catch (e2) { fetchError = e1; }
    }
```

两处都直接调用 `request`；均不属于 allowlist，故本机需已核验。

### G02 · R03–R04 · L4673/L4674 · `setSignature`

覆盖：R03（L4673，set_self_longnick）、R04（L4674，get_stranger_info）。

```js
    const evidence=beginQqAction('signature',{user_id:String(lastSelfId)},{contentHash:textHash(text)});
    try {
      await request('set_self_longnick', { longNick: text }, 15000);
      let profile=null;try{profile=await request('get_stranger_info',{user_id:Number(lastSelfId)||lastSelfId,no_cache:true},10000);}catch{}
      const value=profile?.long_nick??profile?.longNick??profile?.signature,verified=typeof value==='string'&&value===text;
```

修改签名与签名读回；均经 `request`。

### G03 · R05 · L4768 · `qzoneFriends` · `get_friend_list`

覆盖：R05（L4768）。

```js
  async function qzoneFriends(context){
    const c=socialContext(context);assertSpaceAccess(c);const stamp=JSON.stringify([c.accountId,c.personaId,featureState.generation||0]);
    const raw=await request('get_friend_list',{},12000);
    if(stopped||accountPaused||stamp!==JSON.stringify([settings.activeAccountId||'',activePersona(c.key).id,featureState.generation||0]))throw Error('好友读取期间会话已改变');
```

空间好友读取，经 `request`。

### G04 · R06 · L4803 · `refreshFriendCache` · `get_friend_list`

覆盖：R06（L4803）。

```js
  async function refreshFriendCache() {
    if (stopped || accountPaused || !socket?.ready) return;
    try {
      const raw = await request('get_friend_list', { no_cache: true }, 12000);
      const list = (Array.isArray(raw) ? raw : raw?.friends || []).map((f) => ({
        uin: String(f.user_id || f.uin),
```

`no_cache:true` 的缓存刷新，经 `request`。

### G05 · R07–R08 · L5703/L5715 · `verifySocketIdentity` · `get_login_info`

覆盖：R07（L5703，本机分支）、R08（L5715，远程分支）。

```js
                throw Error('本机 NapCat 登录账号与配置账号不一致');
              }
              // 第二层：再核对 OneBot WebSocket 报告的账号。
              const peerInfo = await request(
                'get_login_info',
                {},
                10000
              );
              const peerUin = String(peerInfo?.user_id ?? '').trim();
              if (peerUin !== localUin) {
                throw Error('OneBot账号与本机 NapCat 登录账号不一致');
              }
              verifiedUin = localUin;
            } else {
              // 远程 OneBot 保留原有连接方式和账号格式兼容性。
              const peerInfo = await request(
                'get_login_info',
                {},
                10000
              );
              verifiedUin = String(peerInfo?.user_id ?? '').trim();
              if (!/^\d{5,20}$/.test(verifiedUin)) {
```

这两处在 `verifiedOneBotSocket` 赋值之前执行；`get_login_info` 是 allowlist，故可通过 L2976–L2991。

### G06 · R09 · L5779 · `connectSocket` 心跳 · `get_status`

覆盖：R09（L5779）。

```js
          // 未核验连接只能继续核验，不能进入业务处理。
          if (verifiedOneBotSocket !== client) {
            void verifySocketIdentity();
            return;
          }
          void request('get_status', {}, 10000)
            .catch(() => {
              if (client.ready) {
                client.fail(new Error('OneBot heartbeat timed out'));
              }
            });
```

20 秒心跳；`get_status` 是 allowlist。

### G07 · R10 · L6821 · `qqImageInput` · `get_image`

覆盖：R10（L6821）。

```js

  const imageInputStatus={revision:IMAGE_INPUT_REVISION,received:0,failed:0,lastSource:'',lastError:''};
  const qqImageInput=createQqImageInput({getImage:id=>request('get_image',{file:id},15000),onResult:result=>{if(result.ok){imageInputStatus.received++;imageInputStatus.lastSource=result.source;imageInputStatus.lastError='';}else{imageInputStatus.failed++;imageInputStatus.lastError=result.error;}}});
  async function readImageBytes(data) {return qqImageInput.read(data);}
```

图片输入读取，经 `request`。

### G08 · R11 · L6850 · `transcribeRecord` · `get_record`

覆盖：R11（L6850）。

```js
    let audio = null;
    for (const format of ['wav', 'mp3']) {
      try {
        const got = await request('get_record', { file, out_format: format }, 15000);
        const path = String(got?.file ?? '');
        if (path !== '' && existsSync(path)) {
```

语音转写取音频，经 `request`。

### G09 · R12–R13 · L7923/L7926 · `deliveryReadRequest`

覆盖：R12（L7923，get_msg）、R13（L7926，历史接口）。

```js
  async function deliveryReadRequest(job,scope,name,params,timeout){
    if(!deliveryVerificationCurrent(job,scope))throw Object.assign(Error('核对范围已变化'),{name:'AbortError'});
    if(!['get_friend_msg_history','get_group_msg_history','get_msg'].includes(name))throw Error('消息核对只允许读取');
    if(name==='get_msg')return request(name,params,timeout);
    const key=JSON.stringify([job.accountId,job.chat]),old=deliveryHistoryCache.get(key);
    if(old&&old.socket===scope.socket&&Date.now()-old.at<1800)return old.promise;
    const promise=request(name,params,timeout);deliveryHistoryCache.set(key,{at:Date.now(),socket:scope.socket,promise});
    if(deliveryHistoryCache.size>40)deliveryHistoryCache.delete(deliveryHistoryCache.keys().next().value);
    try{return await promise;}catch(error){if(deliveryHistoryCache.get(key)?.promise===promise)deliveryHistoryCache.delete(key);throw error;}
  }
```

先限制 `name` 只能是 `get_friend_msg_history`/`get_group_msg_history`/`get_msg`，再调用 `request`。

### G10 · R14–R15 · L8038 · `videoReader.getPlatformFile`

覆盖：R14（L8038，get_file）、R15（L8038，get_video 回退）。

```js
  }
  videoReader=createVideoReader({mobile:!isDesktop,getConfig:()=>({...installedMediaRuntime,...settings.media,...(!isDesktop?{whisperModelPath:'',mobile:true,allowWhisper:false}:{})}),getCacheDir:()=>cacheRoot,getPlatformFile:async id=>{let got;try{got=await request('get_file',{file_id:id},8000);}catch{}const file=String(got?.file_path||got?.file||'');if(got?.url||file&&(existsSync(file)||/^(?:https:|file:)/i.test(file)))return got;try{return await request('get_video',{file:id},8000);}catch(error){if(got)return got;throw error;}}});
  ctx.effect(()=>()=>videoReader?.close());
```

同一行两个 `request` 调用；均经统一门。

### G11 · R16 · L8260 · `flushOutbox` · `send_msg`

覆盖：R16（L8260）。

```js
          // Prepare and validate local media before persisting an ambiguous send.
          const wireSegments=outgoingImageSegments(job.segments);
          const params=job.kind==='group'?{message_type:'group',group_id:Number(job.chatId)||job.chatId,message:wireSegments}:{message_type:'private',user_id:Number(job.chatId)||job.chatId,message:wireSegments};
          if(job.initiative&&!job.manualInitiative)reserveProactive(job,featureState.proactiveContacts||=([]),proactiveIncoming(job.chat));
          job.status='sending';job.attempts+=1;
          if(!saveFeatures()){job.status='failed';job.error='发送状态无法写入存储，本条没有提交QQ';noteDeliveryIssue(job,job.error);logDelivery(job);continue;}
          logDelivery(job);guardState.lastSendAt=Date.now();guardState.windowCount+=1;
          submitted=true;const result=await request('send_msg',params,15000);
          job.messageId=qqActionResult('send_msg',result).messageId||'';
```

持久发送队列；`request` 内还有收件人检查。

### G12 · R17 · L8518 · `catchUpMissedMessages` · 历史接口

覆盖：R17（L8518）。

```js
    try {
      for (const target of targets) {
        if (catchUpUnavailable.has(target.kind)) continue;
        const key = `${target.kind}:${target.id}`;
        const last = messages.filter(m => m.chat === key && m.dir === 'in').at(-1);
        const since = Math.max(Number(last?.time) || 0,target.kind==='group'?Number(state.groupResumeAt?.[(settings.activeAccountId||'')+'|'+target.id])||0:0, Date.now() - 12 * 3600_000);
        let data;
        try {
          data = await request(
            target.kind === 'private' ? 'get_friend_msg_history' : 'get_group_msg_history',
            target.kind === 'private' ? { user_id: Number(target.id) || target.id, count: 20 } : { group_id: Number(target.id) || target.id, count: 20 },
            8000,
          );
        } catch (error) {
```

补收历史；超时参数为 8000。

### G13 · R18 · L9228 · `featureAction/withdraw` · `delete_msg`

覆盖：R18（L9228）。

```js
      const job=featureState.inbox.find(j=>j.id===body.id);if(!job?.payload||!['failed','uncertain'].includes(job.status))throw new Error('该消息没有可重试的输入');if(job.status==='uncertain'&&body.confirmUncertain!==true)throw new Error('请确认重启前没有生成过回复');job.status='queued';saveFeatures();void drainInbox(job.key);return{ok:true};
    }
    if(route==='withdraw'){
      const audit=auditById(body.id);if(!audit)throw new Error('回复记录不存在');if(audit.accountId!==(settings.activeAccountId||''))throw new Error('该回复属于其他账号，请先切换回原账号');const results=[];for(const messageId of [...new Set(audit.messageIds)]){try{await request('delete_msg',{message_id:Number(messageId)||messageId});results.push({messageId,ok:true})}catch(error){results.push({messageId,ok:false,error:String(error.message).slice(0,200)})}}if(!results.length)throw new Error('没有平台确认的消息 ID，无法申请撤回');audit.withdrawal=results;saveFeatures();return{ok:true,results};
    }
```

撤回消息，经 `request`。

### G14 · R19 · L9292 · `readLoginState` · `get_status`

覆盖：R19（L9292）。

```js
      } catch (error) {
        state.error = String(error.message || '无法读取本机登录状态').slice(0,250);
        if (socket?.ready) {
          try { const status = await request('get_status', {}, 2500); if (typeof status?.online === 'boolean') state.qqLoggedIn = status.online; } catch {}
        }
        if (state.qqLoggedIn === true) state.status = 'ready';
```

WebUI 读取失败时的回退；`get_status` 是 allowlist。

### G15 · R20 · L10719 · `/im-bridge/debug/probe` · 动态 name

覆盖：R20（L10719）。

```js
          req.on('end', () => {
            void (async () => {
              try {
                const requestBody = JSON.parse(body === '' ? '{}' : body);
                const name = String(requestBody.action ?? '');
                const allowed = [
                  'get_login_info',
                  'get_version_info',
                  'get_cookies',
                  'get_csrf_token',
                  'get_friend_list',
                  'get_group_list',
                  'get_status',
                ];
                if (!allowed.includes(name)) throw new Error(`只允许探测：${allowed.join(', ')}`);
                const data = await request(name, requestBody.params ?? {}, 12000);
                jsonResponse(res, 200, { ok: true, action: name, data });
              } catch (error) {
```

路由内先限制 `allowed` 数组，再调用 `request`；`get_login_info`/`get_status` 在 allowlist，其他允许项仍受本机门约束。

### G16 · R21 · L11461 · `readQqHistory` · 历史接口

覆盖：R21（L11461）。

```js
  async function readQqHistory(chat,args,scope){
    const target=String(args.target||chat.key);if(!/^(?:private|group):\d{5,20}$/.test(target)||!recordsAllowed(target)||groupStopped(target))throw Error('历史记录目标不在当前允许范围');
    if(target!==chat.key&&(chat.kind==='group'||!settings.owners.includes(String(chat.userId||chat.chatId))))throw Error('只能在号主私聊中查看其他已允许会话；群聊不能读取其他会话');
    const [kind,id]=target.split(':'),limit=Math.min(40,Math.max(1,Number(args.limit)||20)),offset=Math.max(0,Number(args.offset)||0),count=Math.min(100,offset+limit);
    const response=await request(kind==='group'?'get_group_msg_history':'get_friend_msg_history',kind==='group'?{group_id:id,count}:{user_id:id,count},12000);
    if(JSON.stringify(scope)!==JSON.stringify(qqReadScope(chat.key)))throw Error('读取期间账号或人设已改变');
    const messages=(Array.isArray(response)?response:response?.messages||[]).filter(row=>row&&typeof row==='object');
```

`bridge_qq_read history` 的底层读取，经 `request`。

### G17 · R22 · L11599 · `nativeQq.request` · 动态 name

覆盖：R22（L11599）。

```js
  const nativeQq=createQqNativeCapabilities({
    allowedUsers:()=>allowedPrivateUsers(settings),allowedGroups:()=>effectiveGroups().filter(id=>recordsAllowed('group:'+id)&&!groupStopped('group:'+id)),
    isOwner:c=>c.chat?.isOwner===true&&settings.owners.includes(String(c.chat.userId||'')),
    request:async(name,args,c)=>{c.validate?.();const stamp=JSON.stringify(qqReadScope(c.key));if(c.accountId!==(settings.activeAccountId||'')||c.personaId!==activePersona(c.key).id||!recordsAllowed(c.key)||groupStopped(c.key)||stopped||accountPaused)throw Error('QQ操作范围已变化');const value=await request(name,args,15000);c.validate?.();if(stamp!==JSON.stringify(qqReadScope(c.key)))throw Error('操作期间账号或人设已变化');return {status:'ok',data:value};}
  });
```

`bridge_qq_api` 的 `catalog`/`call` 底层；`name` 由目录决定，`request` 统一门在运行时按名称判断。

### G18 · R23 · L12419 · `installOutboxWatcher` · `send_msg`

覆盖：R23（L12419）。

```js
        const [kind, id] = job.chat.split(':');
        const params = kind === 'group'
          ? { message_type: 'group', group_id: Number(id), message: job.text }
          : { message_type: 'private', user_id: Number(id), message: job.text };
        try {
          await request('send_msg', params, 15000);
          doneIds.add(job.id);
          appendFileSync(done, JSON.stringify({ ...job, status: 'sent', sentAt: Date.now() }) + '\n', 'utf8');
        } catch (e) {
```

监听 `outbox.jsonl` 后发送；`request` 内还有收件人检查。

## 7. 连接核验与事件门（非 API 发送，但决定门状态）

### 7.1 身份核验主体（L5679–L5731）

```js
            let verifiedUin = '';
            if (isLocalOneBotUrl()) {
              // 第一层：通过独立的本机 NapCat 登录接口读取实际登录账号。
              const localStatus = await loginClient.getStatus();
              if (
                !localStatus ||
                localStatus.isLogin !== true ||
                localStatus.isOffline === true
              ) {
                throw Error('本机 NapCat 尚未处于已登录状态');
              }
              const localInfo = await loginClient.getLoginInfo();
              const localUin = String(localInfo?.uin ?? '').trim();
              if (!/^\d{5,12}$/.test(localUin)) {
                throw Error('本机 NapCat 未返回有效登录账号');
              }
              // 配置账号或此前可信账号存在时，必须保持一致。
              const expectedUin = String(
                cfg.napcat.qq || lastSelfId || ''
              ).trim();
              if (expectedUin && expectedUin !== localUin) {
                throw Error('本机 NapCat 登录账号与配置账号不一致');
              }
              // 第二层：再核对 OneBot WebSocket 报告的账号。
              const peerInfo = await request(
                'get_login_info',
                {},
                10000
              );
              const peerUin = String(peerInfo?.user_id ?? '').trim();
              if (peerUin !== localUin) {
                throw Error('OneBot账号与本机 NapCat 登录账号不一致');
              }
              verifiedUin = localUin;
            } else {
              // 远程 OneBot 保留原有连接方式和账号格式兼容性。
              const peerInfo = await request(
                'get_login_info',
                {},
                10000
              );
              verifiedUin = String(peerInfo?.user_id ?? '').trim();
              if (!/^\d{5,20}$/.test(verifiedUin)) {
                throw Error('远程 OneBot 未返回有效账号');
              }
            }
            if (socket !== client || !client.ready) return false;
            if (isLocalOneBotUrl()) {
              verifiedLocalAccountId = verifiedUin;
            }
            lastSelfId = verifiedUin;
            verifiedOneBotSocket = client;
            activateVerifiedSocket();
```

该段依次调用 `loginClient.getStatus()`、`loginClient.getLoginInfo()`，再调用 `request('get_login_info')`，比较 `localUin` 与 `peerUin`，最后设置 `verifiedOneBotSocket = client`。

### 7.2 未核验时继续核验（L5774–L5784）

```js
          // 未核验连接只能继续核验，不能进入业务处理。
          if (verifiedOneBotSocket !== client) {
            void verifySocketIdentity();
            return;
          }
          void request('get_status', {}, 10000)
            .catch(() => {
              if (client.ready) {
                client.fail(new Error('OneBot heartbeat timed out'));
              }
            });
```

### 7.3 事件门（L5813–L5825）

```js
          // 身份核验前，禁止任何事件进入业务层。
          if (verifiedOneBotSocket !== client) return;
          // 本机 OneBot 事件必须携带与核验账号一致的 self_id。
          if (
            isLocalOneBotUrl() &&
            (
              payload?.self_id === undefined ||
              String(payload.self_id) !== String(lastSelfId)
            )
          ) {
            log('rejected local OneBot event: missing or mismatched self_id');
            return;
          }
```

## 8. 事实核对与限制

1. `action()` 在当前候选内静态调用点为 0；但函数体本身没有身份门，直接 `socket.send` 在 L2969。若未来有代码按名调用 `action()`，它会绕过 `request()` 的 L2976–L2991。
2. `request()` 有 23 个调用点，全部进入 L2975 的函数体；本机 URL 且未核验时，除 `get_login_info`/`get_status` 外会被拒绝。
3. `get_login_info` 与 `get_status` 是 allowlist，且在 `verifiedOneBotSocket` 赋值前被调用（L5703、L5715、L5779、L9292）。
4. `action()` 的 `send_msg` 分支只排队，不直接发送；真正发送在 `flushOutbox()` 的 L8260 或 `installOutboxWatcher()` 的 L12419，二者都走 `request()`。
5. `client.send` 不存在；`socket.send` 只有 L2969、L3009 两处。`MiniWebSocket.send` L480–L483 是传输方法，不构造 OneBot API。
6. 本文只提供代码位置和原文，不修改候选，不设计修正，不判断运行时 3001 监听进程归属。
