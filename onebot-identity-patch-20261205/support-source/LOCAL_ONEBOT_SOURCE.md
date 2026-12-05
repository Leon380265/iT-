# local-onebot.js 全模块源码及 accessToken 调用方上下文

> 本文件只做生产源码的只读、原样提取和静态位置标注。未修改生产文件、当前候选文件、NapCat、DSH、配置、记忆或定时任务；未启停服务，未启动 WebSocket，未发送测试消息。

- 生成日期：2026-12-05（Asia/Seoul）
- 生产目录：`D:\iT\dsh-im-bridge`
- 固定候选：`D:\iT\dsh-onebot-patch-20261205\candidate\PATCHED_INDEX.js`
- 候选 SHA256：`86BDE3FBEF2FFB99EBC51AA814714488ECD9F84D52C3371022FC64CEBC34C4EB`
- 候选固定 commit：`36f7c4d40de700575e41ce6cdb3d1aa82a4a0e30`
- 交付目录：`D:\iT\dsh-onebot-patch-20261205\support-source`
- 代码块为完整模块，不是摘要；调用方片段来自固定候选，仅作上下文。

## 0. 元数据

- `local-onebot.js`；685 bytes；9 行；SHA256 `07443A7FEBE9212BCCCB27D8C7D2DCDD5409D7868B24864415109B2C72B7E723`；换行 LF=9，CRLF=0；BOM=无。
- 模块边界：L1–L9。
- 本模块不包含字面量 `3001`。

## 1. 全模块原始源码（L1–L9）

```js
import fs from 'node:fs';import path from 'node:path';
export function localOneBotBinding({wsUrl,napcatDir,qq},readFile=fs.readFileSync){
 try{
  const url=new URL(wsUrl);if(!['ws:','wss:'].includes(url.protocol)||!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||!/^\d{5,12}$/.test(String(qq)))return null;
  const config=JSON.parse(readFile(path.join(napcatDir,'config','onebot11_'+qq+'.json'),'utf8'));
  const port=Number(url.port)||(url.protocol==='wss:'?443:80),server=config.network?.websocketServers?.find(s=>s.enable===true&&Number(s.port)===port&&(!s.path||s.path===url.pathname));
  return server?{token:String(server.token||''),port}:null;
 }catch{return null;}
}
```

## 2. `localOneBotBinding()` 逐段位置

| 行为 | 行号 | 原始实现要点（仅定位，不改写） |
|---|---:|---|
| 函数签名 | L2 | `localOneBotBinding({wsUrl,napcatDir,qq}, readFile=fs.readFileSync)`。 |
| URL/账号校验 | L4 | `new URL(wsUrl)`；协议必须是 `ws:`/`wss:`；hostname 必须是 `localhost`、`127.0.0.1`、`[::1]`；`qq` 必须是 5–12 位数字；任一不满足返回 `null`。 |
| 配置定位与读取 | L5 | `readFile(path.join(napcatDir, 'config', 'onebot11_' + qq + '.json'), 'utf8')`，随后 `JSON.parse`。 |
| 端口计算 | L6 | `Number(url.port) || (url.protocol === 'wss:' ? 443 : 80)`。 |
| server 匹配 | L6 | 在 `config.network?.websocketServers` 中找 `s.enable === true`、`Number(s.port) === port`、且 `!s.path || s.path === url.pathname` 的项。 |
| 返回值 | L7 | 找到则返回 `{token:String(server.token || ''), port}`；否则 `null`。 |
| 异常处理 | L8 | 任意异常返回 `null`。 |

## 3. `accessToken` 的读取、识别与匹配（调用方原文）

`local-onebot.js` 本身只从 `onebot11_<qq>.json` 的匹配 server 中返回 `token`；真正的 `cfg.accessToken` 比较与写回发生在 `index.js` 的 `repairLocalOneBotBinding()`。以下为固定候选中的原始上下文。

### 3.1 导入

`index.js` L79：

```js
import {localOneBotBinding} from './local-onebot.js';
```

### 3.2 `repairLocalOneBotBinding()`（L5572–L5577）

```js
  function repairLocalOneBotBinding(){
    const binding=localOneBotBinding({wsUrl:cfg.wsUrl,napcatDir:cfg.napcat.dir,qq:lastSelfId||cfg.napcat.qq});
    if(!binding||binding.token===cfg.accessToken)return false;
    cfg.accessToken=binding.token;const account=settings.accounts.find(a=>a.id===settings.activeAccountId);if(account)account.token=binding.token;
    saveSettings();log('local OneBot connection credential refreshed from the matching account configuration');return true;
  }
```

逐行事实：

- L5573：用 `cfg.wsUrl`、`cfg.napcat.dir`、`lastSelfId || cfg.napcat.qq` 调用 `localOneBotBinding()`。
- L5574：`if(!binding || binding.token === cfg.accessToken) return false;`——token 相同则不写回。
- L5575：不同则 `cfg.accessToken = binding.token`，并找到 `settings.activeAccountId` 对应账号，把 `account.token` 设为同一值。
- L5576：`saveSettings()`，并记录 `local OneBot connection credential refreshed from the matching account configuration`。
- 该函数没有读取 3001 监听进程的 PID、可执行文件、命令行或端口归属；它只读取匹配账号的 OneBot 配置并同步 token。

### 3.3 调用位置

| 行号 | 原始调用 |
|---:|---|
| L10986 | `repairLocalOneBotBinding();`（本机登录启动后、`connectSocket()` 前） |
| L11112 | `repairLocalOneBotBinding();`（控制台 `reconnect`） |
| L11127 | `repairLocalOneBotBinding();`（控制台 `resume`） |
| L12353 | `resume:async({explicit=false}={})=>{repairLocalOneBotBinding();...}`（设备同步 resume） |
| L12380 | `repairLocalOneBotBinding();`（启动时、`localNapCat.start()` 与 `connectSocket()` 前） |

### 3.4 启动时上下文（L12380–L12382）

```js
  repairLocalOneBotBinding();
  if(settings.autoStart&&!accountPaused)void localNapCat.start().catch(()=>log('本机QQ服务启动未完成，请在连接页检查'));
  connectSocket();
```

## 4. NapCat 配置文件定位与读取

1. 文件路径：`path.join(napcatDir, 'config', 'onebot11_' + qq + '.json')`（L5）。
2. 读取方式：`readFile(..., 'utf8')` 后 `JSON.parse`；`readFile` 默认是 `fs.readFileSync`，可由调用方注入（L2）。
3. 账号来源：`qq` 参数由调用方传入；`repairLocalOneBotBinding()` 使用 `lastSelfId || cfg.napcat.qq`（L5573）。
4. server 选择：只选 `enable === true`、端口等于 URL 端口、且 path 为空或等于 URL pathname 的项（L6）。
5. token 返回：`String(server.token || '')`（L7）；空 token 会返回空字符串，不会在 `localOneBotBinding()` 内抛错。
6. 边界：`localOneBotBinding()` 不做网络连接、不做 WebSocket 握手、不读取 `/proc`、不调用 `Get-NetTCPConnection`/`netstat`，也不检查 3001 端口当前由哪个进程监听。

## 5. 事实核对

- 本模块只证明“`onebot11_<qq>.json` 中存在一个与 `wsUrl` 端口/path 匹配且启用的 WebSocket server，并返回其 token”；它不证明 3001 监听 socket 属于 NapCat。
- 调用方 `repairLocalOneBotBinding()` 只比较 token 字符串并写回配置；没有进程归属或监听端口归属校验。
- 以上为源码可见事实；本文件不设计、不编写修正。
