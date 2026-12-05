# napcat-login-client.js 全模块源码

> 本文件只做生产源码的只读、原样提取和静态位置标注。未修改生产文件、当前候选文件、NapCat、DSH、配置、记忆或定时任务；未启停服务，未启动 WebSocket，未发送测试消息。

- 生成日期：2026-12-05（Asia/Seoul）
- 生产目录：`D:\iT\dsh-im-bridge`
- 固定候选：`D:\iT\dsh-onebot-patch-20261205\candidate\PATCHED_INDEX.js`
- 候选 SHA256：`86BDE3FBEF2FFB99EBC51AA814714488ECD9F84D52C3371022FC64CEBC34C4EB`
- 候选固定 commit：`36f7c4d40de700575e41ce6cdb3d1aa82a4a0e30`
- 交付目录：`D:\iT\dsh-onebot-patch-20261205\support-source`
- 代码块为完整模块，不是摘要；行号为原文件行号。

## 0. 元数据

- `napcat-login-client.js`；10,072 bytes；146 行；SHA256 `19EB9BA9D7E654A02A7A9573CD7B887678BCB5AA3D6528431B4E27268A676929`；换行 LF=146，CRLF=0；BOM=无。
- 模块边界：L1–L146。
- 本模块不包含字面量 `3001`。

## 1. 全模块原始源码（L1–L146）

```js
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import http from 'node:http';
import https from 'node:https';

const digest = value => createHash('sha256').update(value).digest('hex');
const phases = new Set(['waiting_qrcode', 'generating_qrcode', 'qrcode_scanned', 'initializing', 'ready', 'reconnecting', 'offline']);

export class NapCatLoginError extends Error {
  constructor(code, message) { super(message); this.name = 'NapCatLoginError'; this.code = code; }
}

function error(code, message) { return new NapCatLoginError(code, message); }
function address(host) {
  const raw = String(host || '::').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (['::', '0.0.0.0', 'localhost', '127.0.0.1'].includes(raw)) return '127.0.0.1';
  if (raw === '::1') return '[::1]';
  throw error('REMOTE_WEBUI', '仅支持本机 NapCat WebUI，请在远程设备的 NapCat 中扫码。');
}
function qrUrl(value) {
  if (typeof value !== 'string' || !value || value.length > 8192) return '';
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? value : ''; } catch { return ''; }
}
function businessError(value) {
  const message = String(value || '');
  if (/Unauthorized|Authorization Failed|not initialized|token.*invalid/i.test(message)) return error('AUTH_EXPIRED', 'NapCat WebUI 登录凭证已失效。');
  if (/Logined/i.test(message)) return error('ALREADY_LOGGED_IN', 'QQ 已登录，无需再次扫码。');
  if (/restarting|RESTARTING/i.test(message)) return error('RECONNECTING', 'QQ 登录服务正在重连，请稍后重试。');
  if (/Refresh Error|刷新超时|未接受二维码/.test(message)) return error('QR_REFRESH_FAILED', 'QQ 尚未生成新的二维码，请稍后重试或打开 NapCat 检查登录状态。');
  if (/QRCode Get Error/i.test(message)) return error('QR_NOT_READY', 'QQ 尚未生成二维码，请先启动 NapCat 并稍后重试。');
  return error('API_REJECTED', 'NapCat 未接受登录请求，请在 NapCat 中检查登录状态。');
}

export function localJsonRequest({ url, body, headers, timeoutMs, tls }) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    if (!['127.0.0.1', '[::1]'].includes(parsed.hostname) || !['http:', 'https:'].includes(parsed.protocol)) {
      reject(error('REMOTE_WEBUI', '拒绝向非本机地址发送 NapCat 登录信息。')); return;
    }
    const data = Buffer.from(JSON.stringify(body || {}));
    let settled = false;
    let request;
    const finish = (err, value) => {
      if (settled) return; settled = true; clearTimeout(timer);
      if (err) { request?.destroy(); reject(err); } else resolve(value);
    };
    const timer = setTimeout(() => finish(error('WEBUI_TIMEOUT', 'NapCat WebUI 响应超时，请检查登录进程。')), timeoutMs);
    timer.unref?.();
    try {
      request = (parsed.protocol === 'https:' ? https : http).request(parsed, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': data.length, ...headers },
        // Trust only the local certificate. Its host name may identify a LAN domain;
        // the request is fixed to a loopback IP and is never redirected.
        ...(tls?.ca ? { ca: tls.ca, checkServerIdentity: () => undefined } : {}),
      }, response => {
        if (response.statusCode !== 200) { response.resume(); finish(error('WEBUI_HTTP', 'NapCat WebUI 返回异常状态。')); return; }
        let size = 0; const chunks = [];
        response.on('data', chunk => { size += chunk.length; if (size > 262144) finish(error('WEBUI_RESPONSE_SIZE', 'NapCat WebUI 响应过大。')); else chunks.push(chunk); });
        response.on('error', () => finish(error('WEBUI_UNAVAILABLE', '无法读取 NapCat WebUI 响应。')));
        response.on('end', () => {
          if (settled) return;
          try { finish(null, JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
          catch { finish(error('WEBUI_JSON', 'NapCat WebUI 返回了无效数据。')); }
        });
      });
      request.once('error', () => finish(error('WEBUI_UNAVAILABLE', '无法连接本机 NapCat WebUI，请先启动 NapCat。')));
      request.end(data);
    } catch { finish(error('WEBUI_UNAVAILABLE', '无法连接本机 NapCat WebUI，请先启动 NapCat。')); }
  });
}

/** No network or configuration is touched until a public method is invoked.
 * Credentials are kept in this closure only, never returned or written to disk.
 * Tests can inject every filesystem, time and network dependency.
 */
export function createNapCatLoginClient({ napcatDir, workDir = napcatDir, readFile = readFileSync, exists = existsSync, transport = localJsonRequest, now = Date.now } = {}) {
  if (!napcatDir || !workDir) throw new TypeError('napcatDir is required');
  let cached = null;
  let pending = null;
  const load = () => {
    let settings;
    try { settings = JSON.parse(String(readFile(join(workDir, 'config', 'webui.json'), 'utf8'))); }
    catch { throw error('WEBUI_CONFIG', '无法读取本机 NapCat WebUI 配置，请检查安装目录。'); }
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw error('WEBUI_CONFIG', 'NapCat WebUI 配置格式无效。');
    if (settings.disableWebUI === true) throw error('WEBUI_DISABLED', 'NapCat WebUI 已关闭，无法在插件中刷新二维码。');
    const host = address(settings.host);
    const port = Number(settings.port ?? 6099);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw error('WEBUI_CONFIG', 'NapCat WebUI 端口无效。');
    const cert = join(workDir, 'config', 'cert.pem');
    const secure = exists(cert) && exists(join(workDir, 'config', 'key.pem'));
    const base = (secure ? 'https://' : 'http://') + host + ':' + port;
    const token = typeof settings.token === 'string' ? settings.token : '';
    if (!token) throw error('WEBUI_TOKEN', 'NapCat WebUI 未配置登录令牌。');
    if (settings.enable2FA === true) throw error('WEBUI_2FA', 'NapCat WebUI 启用了双因素验证，请打开 NapCat WebUI 完成验证后扫码。');
    let ca;
    if (secure) { try { ca = readFile(cert); } catch { throw error('WEBUI_CERT', '无法读取本机 NapCat WebUI 证书。'); } }
    return { base, hash: digest(token + '.napcat'), tls: secure ? { ca } : undefined };
  };
  const invoke = async (settings, route, body, credential, timeoutMs) => {
    let reply;
    try { reply = await transport({ url: settings.base + '/api/' + route, body, headers: credential ? { Authorization: 'Bearer ' + credential } : {}, timeoutMs, tls: settings.tls }); }
    catch (err) { if (err instanceof NapCatLoginError) throw err; throw error('WEBUI_UNAVAILABLE', '无法连接本机 NapCat WebUI，请先启动 NapCat。'); }
    if (!reply || typeof reply !== 'object' || reply.code !== 0) throw businessError(reply?.message);
    return reply.data;
  };
  const authenticate = async settings => {
    const key = settings.base + '|' + settings.hash;
    if (cached?.key === key && cached.expires > now()) return cached.credential;
    if (pending?.key === key) return pending.promise;
    const promise = invoke(settings, 'auth/login', { hash: settings.hash }, '', 4500).then(data => {
      if (data?.require2FA) throw error('WEBUI_2FA', 'NapCat WebUI 需要双因素验证，请在 NapCat WebUI 完成验证。');
      if (typeof data?.Credential !== 'string' || !data.Credential || data.Credential.length > 32768) throw error('WEBUI_AUTH', 'NapCat WebUI 未返回有效登录凭证。');
      cached = { key, credential: data.Credential, expires: now() + 50 * 60000 };
      return data.Credential;
    }).finally(() => { if (pending?.promise === promise) pending = null; });
    pending = { key, promise }; return promise;
  };
  const call = async (route, body = {}, timeoutMs = 4500) => {
    const settings = load();
    for (let attempt = 0; attempt < 2; attempt++) {
      const credential = await authenticate(settings);
      try { return await invoke(settings, 'QQLogin/' + route, body, credential, timeoutMs); }
      catch (err) { if (err.code !== 'AUTH_EXPIRED' || attempt) throw err; cached = null; }
    }
  };
  return Object.freeze({
    async getStatus() {
      const data = await call('CheckLoginStatus');
      if (!data || typeof data.isLogin !== 'boolean') throw error('WEBUI_STATUS', 'NapCat 返回了无效登录状态。');
      return { isLogin: data.isLogin, isOffline: data.isOffline === true, loginPhase: phases.has(data.loginPhase) ? data.loginPhase : 'offline', qrLoginAccepted: data.qrLoginAccepted === true, coreReady: data.coreReady === true, qrcodeurl: qrUrl(data.qrcodeurl), hasLoginError: !!data.loginError };
    },
    async getLoginInfo() { const data=await call('GetQQLoginInfo'); const uin=String(data?.uin||data?.user_id||''); if(!/^\d{5,12}$/.test(uin))throw error('ACCOUNT_UNKNOWN','QQ 尚未返回已登录账号'); return {uin,online:data.online===true}; },
    async getQRCode() { const data = await call('GetQQLoginQrcode'); const url = qrUrl(data?.qrcode); if (!url) throw error('QR_NOT_READY', 'QQ 尚未生成有效二维码。'); return { qrcodeurl: url }; },
    async refreshQR() {
      const data = await call('RefreshQRcode', {}, 14500);
      if (data?.restarting === true) return { qrcodeurl: '', restarting: true };
      const url = qrUrl(data?.qrcodeurl);
      if (!url) throw error('QR_NOT_READY', 'QQ 尚未返回新的二维码。');
      return { qrcodeurl: url, restarting: false };
    },
    async getQuickLoginList() { const data = await call('GetQuickLoginList'); return Array.isArray(data) ? data.map(String).filter(x => /^\d{5,12}$/.test(x)).slice(0, 30) : []; },
    async setQuickLogin(uin) { const id = String(uin || ''); if (!/^\d{5,12}$/.test(id)) throw error('ACCOUNT_INVALID', 'QQ 账号格式无效。'); await call('SetQuickLogin', { uin: id }, 14500); return { requested: true }; },
    clear() { cached = null; },
  });
}
```

## 2. 函数与关键读取/认证位置

| 符号/行为 | 行号 | 原始实现要点（仅定位，不改写） |
|---|---:|---|
| 导入与 `digest` | L1–L7 | `readFileSync`、`existsSync`、`join`、`createHash`、`http`、`https`；`digest=sha256(value).digest('hex')`。 |
| `phases` | L8 | 允许的登录阶段集合。 |
| `NapCatLoginError` / `error()` | L10–L14 | 自定义错误类型与工厂。 |
| `address(host)` | L15–L20 | `::`、`0.0.0.0`、`localhost`、`127.0.0.1` 归一为 `127.0.0.1`；`::1` 归一为 `[::1]`；其他主机抛 `REMOTE_WEBUI`。 |
| `qrUrl(value)` | L21–L24 | 只接受 `http:`/`https:`、无用户名密码、长度不超过 8192 的 URL。 |
| `businessError(value)` | L25–L33 | 把 NapCat 返回文本映射为 `AUTH_EXPIRED`、`ALREADY_LOGGED_IN`、`RECONNECTING`、`QR_REFRESH_FAILED`、`QR_NOT_READY`、`API_REJECTED`。 |
| `localJsonRequest({url,body,headers,timeoutMs,tls})` | L35–L71 | 只允许 `127.0.0.1` 或 `[::1]`、`http:`/`https:`；`POST` JSON；响应上限 262144 bytes；默认由调用方传超时；可选 `ca` 时设置 `checkServerIdentity:()=>undefined`。 |
| `createNapCatLoginClient({napcatDir,workDir,...})` | L77–L146 | 闭包持有 `cached`、`pending`；返回冻结对象。 |
| `load()` | L81–L99 | 读取 `join(workDir,'config','webui.json')`；校验对象、`disableWebUI`；`address(settings.host)`；`port=Number(settings.port??6099)`；检查 `cert.pem`/`key.pem`；`base=(secure?'https://':'http://')+host+':'+port`；`token=settings.token`；`hash=digest(token+'.napcat')`。 |
| `invoke(settings,route,body,credential,timeoutMs)` | L100–L106 | URL 为 `settings.base+'/api/'+route`；有凭证时带 `Authorization: Bearer <credential>`；`reply.code!==0` 时走 `businessError`。 |
| `authenticate(settings)` | L107–L118 | 缓存键 `base+'|'+hash`；调用 `auth/login`，body `{hash}`；读取 `data.Credential`；缓存 50 分钟；限制 Credential 长度 32768。 |
| `call(route,body,timeoutMs)` | L119–L126 | 先 `load()`；`authenticate()`；调用 `QQLogin/` + route；遇到 `AUTH_EXPIRED` 清缓存并重试一次。 |
| `getStatus()` | L128–L132 | 调 `CheckLoginStatus`；要求 `data.isLogin` 为 boolean；返回 `isLogin`、`isOffline`、`loginPhase`、`qrLoginAccepted`、`coreReady`、`qrcodeurl`、`hasLoginError`。 |
| `getLoginInfo()` | L133 | 调 `GetQQLoginInfo`；账号取 `data.uin` 或 `data.user_id`；要求 5–12 位数字；返回 `{uin,online}`。 |
| `getQRCode()` | L134 | 调 `GetQQLoginQrcode`；校验二维码 URL。 |
| `refreshQR()` | L135–L141 | 调 `RefreshQRcode`，超时 14500；`restarting` 时返回空 URL；否则校验新 URL。 |
| `getQuickLoginList()` / `setQuickLogin()` | L142–L143 | 快速登录列表过滤 5–12 位账号；设置时校验账号格式。 |
| `clear()` | L144 | 清空 `cached`。 |

## 3. HTTP 请求地址、认证方式、登录状态读取（逐项对应原文）

1. **配置定位**：`load()` 在 L83 读取 `join(workDir, 'config', 'webui.json')`。`workDir` 默认等于 `napcatDir`；`createNapCatLoginClient` 的调用方可以传 `workDir`。
2. **仅本机**：`address()` L15–L20 只允许回环地址；`localJsonRequest()` L38 再次校验 `parsed.hostname` 必须是 `127.0.0.1` 或 `[::1]`，协议必须是 `http:`/`https:`。
3. **端口**：`load()` L88 使用 `Number(settings.port ?? 6099)`，默认 6099；校验为 1–65535 的整数。
4. **认证材料**：`load()` L93 读取 `settings.token`，为空则抛 `WEBUI_TOKEN`；L98 计算 `hash = sha256(token + '.napcat')`。
5. **认证请求**：`authenticate()` L111 调 `invoke(settings, 'auth/login', {hash:settings.hash}, '', 4500)`；成功后从 `data.Credential` 取凭证（L113），缓存 50 分钟（L114）。
6. **业务请求头**：`invoke()` L102 在 `credential` 存在时设置 `Authorization: 'Bearer ' + credential`，请求 URL 为 `settings.base + '/api/' + route`。
7. **登录状态接口**：`getStatus()` L129 调 `CheckLoginStatus`；`getLoginInfo()` L133 调 `GetQQLoginInfo`。两者都经 `call()` 的 `QQLogin/` 前缀。
8. **登录账号读取**：`getLoginInfo()` L133 取 `data?.uin || data?.user_id`，用 `/^\d{5,12}$/` 校验，返回 `{uin, online:data.online===true}`。
9. **TLS**：`load()` L90–L97 检查 `config/cert.pem` 与 `config/key.pem`；存在则 `base` 用 `https://` 并读取 `ca`；`localJsonRequest()` L55 在 `tls.ca` 存在时传入 `ca` 并设置 `checkServerIdentity:()=>undefined`。
10. **本模块不涉及 3001**：全文没有 `3001` 字面量；它读取的是 `webui.json` 的 WebUI 端口，不是 OneBot WebSocket 的 3001 监听端口。

## 4. 与调用方的连接（仅原始位置）

- `index.js` L153：`import { createNapCatLoginClient } from './napcat-login-client.js';`
- `index.js` L9257：`const loginClient = createNapCatLoginClient({ napcatDir: cfg.napcat.dir, workDir: process.env.NAPCAT_WORKDIR || cfg.napcat.dir });`
- `index.js` L5682–L5694：连接身份核验调用 `loginClient.getStatus()` 与 `loginClient.getLoginInfo()`，再与 OneBot 的 `get_login_info` 结果比较 `uin`。

以上只标注调用位置与原文事实，不评价、不设计修正。
