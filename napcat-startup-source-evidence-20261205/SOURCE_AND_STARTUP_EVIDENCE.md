# NapCat 启动链源码审查与 3000/3001 未监听原因补全报告

- 生成时间：2026-12-05 14:36:00 +08:00（Asia/Shanghai）
- 取证目录：`D:\iT\NAPCAT_SOURCE_EVIDENCE_20261205`
- 性质：只读取证。未修复、未修改、未启停任何服务或进程，未改动任何生产配置。
- 目标问题：
  - A. `launcher.ps1` 直接启动 `NapCatWinBootMain.exe` 与 `desktop-napcat.js` 的 `createDesktopNapCat()`、`rememberProcess()`、`desktop-qq-process.json` 写入机制之间是否存在启动链断裂。
  - B. `NapCatWinBootMain.exe` 启动后 `QQ.exe` 与 6099 已存在，但 OneBot HTTP 3000、WebSocket 3001 没有监听的真实源码与日志原因。

## 0. 结论摘要

| 问题 | 结论 | 证据等级 |
|---|---|---|
| A. 启动链是否断裂 | **是，存在路径旁路。** `launcher.ps1` 直接启动 `NapCatWinBootMain.exe`，完全不经过 `desktop-napcat.js`；`createDesktopNapCat()` 未执行，`rememberProcess()` 未执行，`desktop-qq-process.json` 因此不会生成。 | 源码直接证明 + 运行时文件缺失 |
| A. 是否 `desktop-napcat.js` 内部写文件失败 | **否。** 不是写入失败、权限失败或路径失败，而是写入函数根本没有被调用。 | 源码直接证明 |
| B. 3000/3001 未监听的直接原因 | **QQ 尚未登录成功。** 当前 `isLogin=false`、`loginPhase=waiting_qrcode`、`coreReady=false`；`napcat.mjs` 的 `ZQ()` 在 `await Ake(...)` 处等待二维码登录成功，之后才执行 `InitNapCat()` → `initAdapters()` → `InitOneBot()`，OneBot 适配器尚未初始化，因此 3000/3001 不会监听。 | 运行时状态直接证明 + 源码直接证明 |
| B. 是否是 Worker 崩溃、端口冲突或配置关闭 | **均不是。** 没有 Worker 退出/重试日志；3000/3001 没有监听者，也没有涉及这两个端口的 Established 连接；OneBot 配置的 HTTP/WS 均为 `enable: true`，host/port 正确。 | 运行时直接证明 + 配置直接证明 |
| B. 为什么没有 NapCat 当前日志 | NapCat 配置 `fileLog=false`，且 `napcat.mjs` 在 shell 模式强制 `setFileLogEnabled(!1)`；`launcher.ps1` 未重定向 NapCat 的 stdout/stderr；因此本次启动没有当前 NapCat 文件日志。旧 `napcat-desktop.log` 是 2026-12-04 的历史日志，不能作为本次证据。 | 源码直接证明 + 配置直接证明 + 文件清点 |

**一句话因果链：**

> 当前一键启动把 NapCat 拉起到二维码登录页（6099 WebUI 正常），但机器人 QQ 还没有扫码登录成功；`napcat.mjs` 必须等登录成功后才初始化 OneBot 适配器，所以 3000/3001 没有监听。桥接在登录完成前就开始连 3001，于是持续 `ECONNREFUSED`。与此同时，`launcher.ps1` 不走 `desktop-napcat.js`，所以即使登录成功、3001 开始监听，V4 身份门控也会因为缺少 `desktop-qq-process.json` 而拒绝信任。

## 1. 生产源码清单与哈希

以下 6 个文件是本轮要求的生产源码。大小、行数、SHA256 均已在本机重新计算，并与用户给定期望值核对一致。

| 文件 | 字节 | 行数 | SHA256 |
|---|---:|---:|---|
| `D:\iT\launcher\launcher.ps1` | 22,127 | 490 | `E71EFFCFCAACC7E07293E9D6884F78AD9CD9870B994D90D9691CD1FCED7F3882` |
| `D:\iT\launcher\launcher.json` | 1,279 | 36 | `E0369098691030D708AE3B5AAD2776D06D3BA2B0B5D3AADFB0EE0E3839ABFE79` |
| `D:\iT\dsh-im-bridge\desktop-napcat.js` | 7,764 | 58 | `7E21510F3BB9C4755CE2F0E858BEE90B2CA520C4B54A51A1D68A85D4FBE2E7A9` |
| `D:\iT\dsh-im-bridge\local-onebot.js` | 685 | 9 | `07443A7FEBE9212BCCCB27D8C7D2DCDD5409D7868B24864415109B2C72B7E723` |
| `D:\iT\dsh-im-bridge\device-platform.js` | 2,289 | 22 | `C89AB541A8BC6FB1B025967984415FED497C1F7106CCE49CD9F8FA661A72A2A8` |
| `D:\iT\dsh-im-bridge\index.js` | 993,682 | 12,772 | `24AFE88AF7685C12DC04A7A653D75801DD5BF3D4A5D16AC74FFB61B0DE047679` |

补充源码与二进制指纹：

| 文件 | 字节 | 行数 | SHA256 / 说明 |
|---|---:|---:|---|
| `D:\iT\dsh-im-bridge\napcat-login-client.js` | 10,072 | 146 | `19EB9BA9D7E654A02A7A9573CD7B887678BCB5AA3D6528431B4E27268A676929` |
| `...\resources\app\napcat\napcat.mjs` | 3,344,922 | 88,183 | `7967149B1C4F3D30E0506C842F84B7B925C2D361E3C9C75EBF0D4FF24DBDEDAA` |
| `...\resources\app\napcat\loadNapCat.js` | 224 | 6 | `3D272756B14175C1E603261DA6D8180E69F3435CBBD73BAAF0542EA52F12330F` |
| `...\resources\app\napcat\worker\conoutSocketWorker.mjs` | 405 | 12 | `F794939779F59ACFA9CE68EABFAE60A7816CE0D68BDDBD9D57F1D239039175F4` |
| `...\resources\app\napcat\launcher.bat` | 1,135 | 41 | `AD1E83FFADDAD0533C2E58A3CF2FE6375A6CF29B683DCE5A203D7B0721453B1A` |
| `...\resources\app\napcat\launcher-user.bat` | 955 | 35 | `71471E5AB4AD212B1B8DE8EDDAB9C4D8D40E571900A6F7CD2C3CC16E94BEBB74` |
| `D:\iT\NapCat.52230.Shell\napcat.bat` | 61 | 4 | `ACE20C49B216299E5ADCFB0F74E2BB186798E96DA2896EE6EDAC75D744CC3798` |
| `D:\iT\NapCat.52230.Shell\NapCatWinBootMain.exe` | 32,768 | 二进制 | `8B860A0BE0993211C8664A08097D09979FB7E3406F63247C5A3B4251DAD8E744` |
| `D:\iT\NapCat.52230.Shell\NapCatWinBootHook.dll` | 18,944 | 二进制 | `E7F9D3AEC57B82E2FDB8EE2C874845641D8ED60BA7741FE2B20BE2DE9305D172` |

说明：`index.js` 的完整生产源码同时存在于本目录 `source\index.js`，以及 GitHub 仓库 V4 目录的 `onebot-identity-patch-v4-20261205/PATCHED_INDEX.js`；两者 SHA256 均为 `24AFE8...7679`，大小均为 993,682 B。`napcat.mjs` 的完整 3.3 MB 文件保存在本目录 `source\napcat\napcat.mjs`；GitHub 上传受单文件内容传输限制，只上传本报告与精确行号摘录，完整文件以本机路径和 SHA256 为准（详见第 7 节限制说明）。

## 2. 问题 A：启动链断裂分析

### 2.1 当前实际启动链

```text
explorer.exe (22656)
  -> powershell.exe (16492)  -File D:\iT\launcher\launcher.ps1
     -> NapCatWinBootMain.exe (23976)  "D:\iT\NapCat.52230.Shell\NapCatWinBootMain.exe" 3200319984
        -> QQ.exe (6084)  "D:\iT\NapCat.52230.Shell\QQ.exe" --enable-logging -q 3200319984
           -> QQ.exe (21092)  --type=utility --utility-sub-type=node.mojom.NodeService
              -> 监听 [::]:6099（NapCat WebUI）
```

当前关键进程与端口：

| 对象 | 值 |
|---|---|
| Launcher | `powershell.exe` PID `16492`，父 `22656` |
| NapCat Boot | `NapCatWinBootMain.exe` PID `23976`，父 `16492`，命令行只有 `3200319984` |
| QQ 根进程 | `QQ.exe` PID `6084`，父 `23976`，命令行含 `-q 3200319984` |
| QQ NodeService | `QQ.exe` PID `21092`，父 `6084`，`--type=utility --utility-sub-type=node.mojom.NodeService`，监听 `[::]:6099` |
| DSH bridge | `node.exe` PID `24616`，父 `3012`，`node server/bridge.mjs`，监听 `127.0.0.1:8787` |
| OneBot 3000/3001 | 无监听，无 Established 连接 |

### 2.2 `launcher.ps1` 的启动事实

`launcher.ps1` 第 32–33 行读取 `launcher.json`；第 323–335 行 `Start-Member` 只设置：

- `FilePath`
- `WorkingDirectory`
- `PassThru`
- `WindowStyle`
- 可选 `ArgumentList`

**没有 `Environment` 参数，没有 stdout/stderr 重定向，没有 `desktop-napcat` 调用。**

第 348–354 行：

```powershell
# ③ 拉起 NapCat
$nap = Start-Member $cfg.napcat.exe $cfg.napcat.args $cfg.napcat.workDir 'Minimized'
Write-Log ('NapCat 已启动 pid={0}' -f $nap.Id)
foreach ($p in $cfg.napcat.readyPorts) {
    if (-not (Wait-PortReady ([int]$p) ([int]$cfg.timing.portReadyTimeoutSec))) {
        Write-Log ('[警告] NapCat 端口 {0} 等待超时，继续' -f $p)
    }
}
```

`launcher.json` 第 12–18 行：

```json
"napcat": {
  "exe": "D:\\iT\\NapCat.52230.Shell\\NapCatWinBootMain.exe",
  "args": "3200319984",
  "workDir": "D:\\iT\\NapCat.52230.Shell",
  "readyPorts": [6099, 3000, 3001],
  "processNames": ["NapCatWinBootMain", "QQ"]
}
```

这与根目录 `D:\iT\NapCat.52230.Shell\napcat.bat` 完全等价：

```bat
@echo off
chcp 65001
.\NapCatWinBootMain.exe 3200319984
pause
```

也就是说，当前一键启动走的是 **NapCat 自带的老式 quickLogin 启动方式**，不是 `desktop-napcat.js` 的 desktop-native 启动方式。

### 2.3 `desktop-napcat.js` 的写入机制

`desktop-napcat.js` 第 21 行定义 `createDesktopNapCat(options)`；第 23 行：

```js
const recordFile=path.join(options.getDataDir(),'desktop-qq-process.json');
```

第 35–41 行 `startOnce()`：

```js
const plan=desktopLaunchPlan({dir,qq,custom:options.getLauncher?.()||'',qqPath:native?qqPath():undefined},p=>io.existsSync(p));
...
child=launch(plan.file,plan.args,{...plan.options,stdio:['ignore',fd,fd]});
...
child.unref();rememberProcess(child.pid);hideConsoles();
```

第 44–47 行 `rememberProcess(parent)`：

```js
function rememberProcess(parent){
 if(!Number.isSafeInteger(parent)||parent<=0)return;
 const script=`Get-CimInstance Win32_Process -Filter "Name='QQ.exe'" | Where-Object { $_.ParentProcessId -eq ${parent} } | ForEach-Object { [pscustomobject]@{pid=$_.ProcessId;createdTicks=$_.CreationDate.ToUniversalTime().Ticks.ToString();exe=$_.ExecutablePath} } | ConvertTo-Json -Compress`;
 try{const r=run('powershell.exe',[...]),v=JSON.parse(r.stdout||'[]'),rows=Array.isArray(v)?v:[v],root=rows.find(p=>p.pid&&p.exe&&path.basename(p.exe).toLowerCase()==='qq.exe');if(root){io.mkdirSync(path.dirname(recordFile),{recursive:true});io.writeFileSync(recordFile,JSON.stringify({...root,qq:account()}),{mode:0o600});}}catch{}
}
```

**结论：`desktop-qq-process.json` 的唯一写入点在 `desktop-napcat.js` 第 47 行；唯一调用链是 `createDesktopNapCat().start()` → `startOnce()` → `rememberProcess(child.pid)`。** 该链没有被 `launcher.ps1` 调用。

### 2.4 交叉引用结果

在 `D:\iT\launcher` 与 `D:\iT\dsh-im-bridge` 的 `.js/.mjs/.ps1/.json` 中搜索：

| 模式 | 命中位置 | 是否在 `launcher.ps1` |
|---|---|---|
| `desktop-qq-process` | `desktop-napcat.js:23`、`index.js:5670` | 否 |
| `rememberProcess` | `desktop-napcat.js:41`、`desktop-napcat.js:44` | 否 |
| `createDesktopNapCat` | `desktop-napcat.js:21`、`device-platform.js:5`、`device-platform.js:22` | 否 |
| `desktop-napcat` | `device-platform.js:5`、`package.json:75` | 否 |
| `NAPCAT_LOAD_PATH` | `desktop-napcat.js:11` | 否 |
| `NAPCAT_INJECT_PATH` | `desktop-napcat.js:11` | 否 |

`launcher.ps1` 对以上模式均无命中。`createPlatformNapCat` 位于 `device-platform.js` 第 22 行，桌面端才调用 `createDesktopNapCat`；桥接侧只有 `autoStart=true` 或显式恢复时才调用 `localNapCat.start()`（`index.js` 第 12625 行、第 12597 行）。当前 `settings.json` 的 `autoStart=false`，因此桥接侧也不会触发该链。

### 2.5 A 的结论与影响

**A-1：启动链确实断开，但断点不是“文件写失败”，而是“写入函数没有运行”。**

- 当前 launcher 直接启动 `NapCatWinBootMain.exe`，不经过 `desktop-napcat.js`。
- 因 `autoStart=false`，桥接也不会调用 `createDesktopNapCat()`。
- 因此 `desktop-qq-process.json` 不存在是确定性结果，不是权限、磁盘或路径错误。
- 当前两个候选路径均不存在：
  - `D:\iT\dsh-home\im-bridge\desktop-qq-process.json`
  - `D:\iT\dsh-im-bridge\desktop-qq-process.json`

**A-2：这个断链是 V4 身份门控的硬阻塞，但不是 3001 未监听的直接原因。**

`index.js` 第 5621–5677 行的 `verifyDesktopOneBotListenerProcess()` 只有在 WebSocket 已经建立、底层 TCP 连接可用之后才会被调用（第 5927、5942 行）。它读取 `cfg.dataDir/desktop-qq-process.json`，读取失败直接抛出：

```text
缺少NapCat启动进程记录，拒绝信任本机OneBot
```

因此：

- 当前 3001 没有监听，WebSocket 根本建立不了，这个函数不会执行；`desktop-qq-process.json` 缺失**不是** 3001 未监听的原因。
- 一旦 QQ 扫码登录成功、3001 开始监听，V4 门控会立即遇到该文件缺失并拒绝信任；这是登录成功后的**下一个独立阻塞点**。

**A-3：参数/环境差异是真实存在的，但不能单独归因为 3001 未启动。**

| 维度 | `launcher.ps1` 当前路径 | `desktop-napcat.js` / `desktopLaunchPlan` |
|---|---|---|
| 启动文件 | `NapCatWinBootMain.exe` | 同目录 native exe，或 `launcher-user.bat` / `launcher.bat` |
| 参数 | 只有 `3200319984` | native：`[QQPath, NapCatWinBootHook.dll, "-q", qq]` |
| 环境变量 | 无 `NAPCAT_*` | `NAPCAT_PATCH_PACKAGE`、`NAPCAT_LOAD_PATH`、`NAPCAT_INJECT_PATH`、`NAPCAT_LAUNCHER_PATH`、`NAPCAT_MAIN_PATH` |
| stdout/stderr | 不重定向 | 写入 `napcat-desktop.log` |
| 进程记录 | 不写 | 写 `desktop-qq-process.json` |

但当前 6099 已由 `QQ.exe` PID 21092 的 NodeService 监听，说明当前 native 路径已经成功注入/加载 NapCat Shell 并启动 WebUI。因此不能仅凭“没有传 QQPath/hook、没有设 `NAPCAT_*`”断言这就是 3000/3001 未监听的原因。它是**启动路径差异**，是 A 的一部分；B 的直接原因由第 3 节单独证明。

## 3. 问题 B：3000/3001 未监听的真实原因

### 3.1 运行时状态：QQ 尚未登录

使用生产文件 `D:\iT\dsh-im-bridge\napcat-login-client.js`，通过本机 6099 WebUI 做只读登录状态查询。探针只执行：

- `POST /api/auth/login`（获取短时凭证，不写配置）
- `POST /api/QQLogin/CheckLoginStatus`
- `POST /api/QQLogin/GetQQLoginInfo`

未写配置、未启动/停止服务、未修改进程。原始输出保存在 `logs\status_probe.txt`。

```json
{
  "capturedAt": "2026-12-05T06:33:37.841Z",
  "endpoint": "http://127.0.0.1:6099/api/QQLogin/CheckLoginStatus",
  "readOnly": true,
  "status": {
    "isLogin": false,
    "isOffline": false,
    "loginPhase": "waiting_qrcode",
    "qrLoginAccepted": false,
    "coreReady": false,
    "hasQrcodeUrl": true,
    "qrcodeUrlLength": 68,
    "hasLoginError": false
  },
  "loginInfo": null,
  "errors": [
    "LOGIN_INFO:ACCOUNT_UNKNOWN:QQ 尚未返回已登录账号"
  ]
}
```

对应本地时间：`2026-12-05 14:33:37 +08:00`。

这组状态直接说明：

- `isLogin=false`：QQ 未登录。
- `loginPhase=waiting_qrcode`：正在等待二维码扫码/确认。
- `qrLoginAccepted=false`：二维码尚未被接受。
- `coreReady=false`：NapCat Core 尚未进入 ready。
- `hasLoginError=false`：没有登录错误，不是登录失败后的错误态，而是正常的等待扫码态。
- `qrcodeUrl` 存在（仅记录长度，未输出二维码内容）。
- `getLoginInfo` 返回 `ACCOUNT_UNKNOWN`，进一步证明没有已登录账号。

二维码文件 `qrcode.png` 只记录元数据，没有读取、没有上传、没有展示：

| 字段 | 值 |
|---|---|
| 路径 | `D:\iT\NapCat.52230.Shell\versions\9.9.33-52230\resources\app\napcat\cache\qrcode.png` |
| 大小 | 598 B |
| 修改时间 | `2026-12-05T14:32:47.2201307+08:00` |

二维码在 14:32:47 仍在刷新，和 14:33:37 的 `waiting_qrcode` 状态一致。

### 3.2 源码门控：登录成功后才初始化 OneBot

`napcat.mjs` 的启动入口 `ZQ()`（第 87761–87765 行）先创建 Shell 和 WebUI：

```js
async function ZQ() {
  console.log("NapCat Shell App Loading...");
  const t = new OB(), e = new iB(t.logsPath);
  process.env.NAPCAT_WORKER_PROCESS !== "1" && ... && e.setFileLogEnabled(!1), wke(e), await Vbe(t, e);
```

随后第 87813 行等待登录：

```js
const _ = await Ake(d, e, t, x, g);
```

`Ake()` 第 87455–87514 行：

```js
async function Ake(t, e, r, n, i) {
  const o = { isLogined: !1, loginFlowInitialized: !1 };
  let s;
  const a = new Promise((u) => { s = u; }), c = new nde();
  return c.onUserLoggedIn = (u) => {...},
  c.onQRCodeLoginSucceed = async (u) => {
    o.isLogined = !0, de.setQQLoginStatus(!0), de.setQQLoginError("");
    ...
    s({ uid: u.uid, uin: u.uin, nick: "", online: !0 });
  },
  ...
  t.addKernelLoginListener(Xu(c, e)), t.connect(), await a;
}
```

关键点：

- `a` 是一个只在 `onQRCodeLoginSucceed` 中调用 `s(...)` 才 resolve 的 Promise。
- 函数最后 `await a`，所以 `Ake()` 在扫码登录成功前不会返回。
- `ZQ()` 第 87813 行 `await Ake(...)` 因此会阻塞在登录阶段。

只有 `await Ake(...)` 返回后，`ZQ()` 才继续：

```js
const V = new Nke(...);
...
a && (V.core.dbPassphrase = a), await V.InitNapCat();   // 第 87846 行
```

`Nke.InitNapCat()` 第 87863–87890 行：

```js
async InitNapCat() {
  await this.core.initCore();
  ...
  const r = new lke(this.core, this.context, this.context.pathWrapper);
  await r.initAdapters().catch((i) => this.context.logger.logError("初始化协议适配器失败", i));
  const n = r.getOneBotAdapter();
  n && (de.setOneBotContext(n), de.getQQLoginStatus() && de.setQQLoginPhase("ready"));
}
```

`AdapterManager.initAdapters()` 第 86725–86739 行：

```js
async initAdapters() {
  this.context.logger.log("[AdapterManager] 开始初始化协议适配器...");
  try {
    const e = new K6e(this.core, this.context, this.pathWrapper);
    this.onebotAdapter = new cke(e), this.adapters.set("onebot11", this.onebotAdapter), await this.onebotAdapter.init(), this.context.logger.log("[AdapterManager] OneBot11 适配器初始化完成");
  } catch (e) {
    this.context.logger.logError("[AdapterManager] OneBot11 适配器初始化失败:", e);
  }
  ...
}
```

`cke.init()` 第 86683–86685 行：

```js
async init() {
  await this.adapter.InitOneBot();
}
```

`InitOneBot()` 第 86066–86131 行：

```js
async InitOneBot() {
  const e = this.core.selfInfo, r = this.configLoader.configData;
  ...
  for (const i of r.network.httpServers)
    i.enable && this.networkManager.registerAdapter(new $E(i.name, i, this.core, this, this.actions));
  ...
  for (const i of r.network.websocketServers)
    i.enable && this.networkManager.registerAdapter(new bO(i.name, i, this.core, this, this.actions));
  ...
  await this.networkManager.openAllAdapters(), ...
}
```

`openAllAdapters()` 第 68572–68574 行：

```js
async openAllAdapters() {
  return Promise.all(Array.from(this.adapters.values()).map((e) => e.open()));
}
```

HTTP 适配器 `initializeServer()` 第 68309–68334 行：

```js
initializeServer() {
  this.app = zu(), this.server = ru.createServer(this.app), ...
  this.app.use((e, r, n) => this.authorize(this.config.token, e, r, n)), ...
  this.server.listen(this.config.port, this.config.host, () => {
    this.core.context.logger.log(`[OneBot] [HTTP Server Adapter] Start On ${this.config.host}:${this.config.port}`);
  });
}
```

WebSocket 适配器构造函数第 68464–68470 行：

```js
constructor(e, r, n, i, o) {
  super(e, r, n, i, o), this.wsServer = new $p({
    port: this.config.port,
    host: this.config.host === "0.0.0.0" ? "" : this.config.host,
    maxPayload: 50 * 1024 * 1024
  }), this.createServer(this.wsServer);
}
```

**因此，源码层面的必要条件非常明确：**

```text
QQ 登录成功
  -> Ake() resolve
  -> ZQ() 继续
  -> Nke.InitNapCat()
  -> AdapterManager.initAdapters()
  -> cke.init()
  -> InitOneBot()
  -> 注册并 openAllAdapters()
  -> HTTP 3000 listen / WebSocket 3001 listen
```

当前 `isLogin=false`、`loginPhase=waiting_qrcode`、`coreReady=false`，链条停在第 1 步；3000/3001 尚未进入“注册并 open”的阶段，所以不监听是**预期状态**。

### 3.3 配置不是原因：OneBot HTTP/WS 均为启用

实际配置位于：

```text
D:\iT\NapCat.52230.Shell\config\onebot11_3200319984.json
```

`config` 是 Junction，指向：

```text
D:\iT\NapCat.52230.Shell\versions\9.9.33-52230\resources\app\napcat\config
```

配置关键字段（token 为空，未输出任何 token）：

| 类型 | name | enable | host | port | token |
|---|---|---|---|---:|---|
| HTTP | `http-server` | `true` | `127.0.0.1` | 3000 | 空 |
| WebSocket | `websocket-server` | `true` | `127.0.0.1` | 3001 | 空 |

因此可以排除：

- 不是 `enable=false` 导致未注册。
- 不是端口写错（3000/3001 与配置一致）。
- 不是 host 写错（`127.0.0.1` 与桥接目标一致）。

`InitOneBot()` 对 `httpServers`/`websocketServers` 的循环只检查 `i.enable`；配置满足条件。当前没有监听，是因为整个 `InitOneBot()` 尚未执行，而不是配置被跳过。

### 3.4 日志与端口证据

`launcher.log` 当前启动片段：

```text
[2026-12-05 14:08:19.944] ===== Launcher 启动 =====
[2026-12-05 14:08:22.006] 已纳管 pid=23976 NapCatWinBootMain
[2026-12-05 14:08:22.010] NapCat 已启动 pid=23976
[2026-12-05 14:09:25.579] [警告] NapCat 端口 3000 等待超时，继续
[2026-12-05 14:10:26.080] [警告] NapCat 端口 3001 等待超时，继续
[2026-12-05 14:10:28.320] DSH 已启动 pid=14484
```

`bridge.log` 当前启动片段：

```text
[2026-12-05T06:10:40.303Z] onebot websocket closed: connect ECONNREFUSED 127.0.0.1:3001; retrying in 1000ms
[2026-12-05T06:10:41.311Z] onebot websocket closed: connect ECONNREFUSED 127.0.0.1:3001; retrying in 2000ms
...
[2026-12-05T06:12:39.897Z] napcat automatic restart skipped: account is unconfirmed or remote; websocket reconnection remains active
...
[2026-12-05T06:35:41.137Z] onebot websocket closed: connect ECONNREFUSED 127.0.0.1:3001; retrying in 15000ms
```

端口/进程快照：

| 端口 | 状态 | PID | 进程 |
|---:|---|---:|---|
| 6099 | `Listen [::]:6099` | 21092 | `QQ.exe`，`--type=utility --utility-sub-type=node.mojom.NodeService` |
| 8787 | `Listen 127.0.0.1:8787` | 24616 | `node.exe`，`node server/bridge.mjs` |
| 3000 | 无监听 | — | — |
| 3001 | 无监听 | — | — |
| 3000/3001 Established | 无 | — | — |

这说明：

- 6099 是 NapCat Shell 的 WebUI，能正常监听，不代表 OneBot 已初始化。
- 3000/3001 没有任何监听者，能解释 bridge 的 `ECONNREFUSED`。
- 没有任何涉及 3000/3001 的 Established 连接，排除“端口被占用但连接被拒绝”的常见误判。
- `launcher.ps1` 的 `readyPorts` 包含 3000/3001，且每个端口等 60 秒；登录未完成时，这两个等待必然超时。这是**启动器就绪判断与登录门控不匹配**，但它只记录警告并继续，不会中止启动。

### 3.5 为什么 bridge 没有自动重启 NapCat

`index.js` 第 5801–5833 行 `recoverNapCat()`：

```js
function recoverNapCat(reason, force = false) {
  if (stopped || (accountPaused && !force)) return false;
  const config = { autoRecover: true, maxPerHour: 3, ...(settings.login ?? {}) };
  const now = Date.now();
  try {
    const qr = join(cfg.napcat.dir, 'cache', 'qrcode.png');
    if (!force && existsSync(qr) && now - statSync(qr).mtimeMs < 150000) return false;
  } catch {}
  ...
  try { localLoginAccount(true); } catch (error) {
    if (force) throw error;
    // An unconfirmed identity must never trigger a destructive process restart.
    lastRecoverAt = now;
    log('napcat automatic restart skipped: account is unconfirmed or remote; websocket reconnection remains active');
    return false;
  }
  ...
}
```

这段代码解释了 bridge 日志中的 `napcat automatic restart skipped`：

- 身份未确认时，bridge **故意不执行破坏性重启**，只保持 WebSocket 重连。
- 二维码刚刷新时（mtime 小于 150 秒），`recoverNapCat()` 也会直接返回 false，避免在扫码期间重启。
- 这不是 3001 未监听的原因，而是 bridge 在登录未完成时的保护行为。

### 3.6 B 的结论

**B-1：3000/3001 未监听的直接原因是 QQ 尚未登录成功，OneBot 适配器尚未初始化。**

- 运行时：`isLogin=false`、`loginPhase=waiting_qrcode`、`coreReady=false`、`qrLoginAccepted=false`。
- 源码：`ZQ()` 在 `await Ake(...)` 处等待登录成功；登录成功后才执行 `InitNapCat()`、`initAdapters()`、`InitOneBot()`。
- 结果：HTTP/WS 适配器尚未注册，更未 `open/listen`，所以 3000/3001 没有监听。
- 6099 能监听，是因为 WebUI 在登录之前已经启动；它与 OneBot 初始化是两条不同的阶段。

**B-2：这不是 Worker 崩溃、端口冲突或配置关闭。**

- 没有当前 Worker 退出/重试日志；`napcat.mjs` 确有 Worker 创建与异常退出重试代码（第 88078–88138 行），但本次证据链不需要假设 Worker 崩溃。
- 3000/3001 没有监听者，排除端口占用。
- OneBot 配置两项均为 `enable: true`，端口/host 正确，排除配置关闭。
- `hasLoginError=false`，排除“登录失败错误态”；当前是正常等待扫码。

**B-3：登录成功后的下一个阻塞点是 A。**

- 一旦扫码登录成功，按源码 3000/3001 应开始监听。
- 但 V4 身份门控会在 WebSocket 建立后读取 `desktop-qq-process.json`；当前该文件不存在，因此会抛出“缺少NapCat启动进程记录，拒绝信任本机OneBot”。
- 所以完整修复顺序应是：先完成登录，再让启动路径生成 `desktop-qq-process.json`；仅让 3001 监听还不够。

## 4. 日志缺失的真实原因

本次启动没有当前 NapCat 内部文件日志，原因有三层：

1. **配置层：** `D:\iT\NapCat.52230.Shell\config\napcat.json`
   - `fileLog=false`
   - `consoleLog=true`
   - `fileLogLevel=debug`
   - `consoleLogLevel=info`

2. **源码层：** `napcat.mjs` 第 87764 行，在 shell 模式且未禁用多进程时强制：
   ```js
   e.setFileLogEnabled(!1)
   ```
   所以即使配置想开文件日志，Shell 也会关闭文件日志。

3. **启动层：** `launcher.ps1` 的 `Start-Member` 没有 `RedirectStandardOutput` / `RedirectStandardError`；`launcher.json` 也没有 NapCat stdout/stderr 日志路径。根目录 `napcat.bat` 同样没有重定向。当前 `...\napcat\logs` 目录存在但为空；`D:\iT\NapCat.52230.Shell\logs` 不存在；`C:\Users\Administrator\AppData\Roaming\QQ\log` 最新文件停留在 2026-11-29；Windows Application/System 事件日志在 14:00–14:35 没有匹配项。

因此：

- 不能从当前文件日志中还原“某个具体异常”；任何“Worker 崩了”“端口被占”的说法都没有当前日志支持。
- 旧 `D:\iT\dsh-home\im-bridge\napcat-desktop.log` 大小 38,893 B，最后修改 2026-12-04 23:00:54，是上一轮 bridge 管理的启动日志，**不是本次 14:08 启动的日志**；其中的 `error code v2:-8`、Worker 异常退出等不能用于本轮因果判断。
- 本轮用 6099 WebUI 的只读登录状态接口补上了运行时状态，因此不需要依赖缺失的内部日志也能确定 B 的直接原因。

## 5. 证据分级

| 命题 | 等级 | 证据 |
|---|---|---|
| `launcher.ps1` 直接启动 `NapCatWinBootMain.exe`，参数只有账号 | 源码直接证明 | `launcher.ps1` 第 349 行；`launcher.json` 第 13–14 行；进程命令行 PID 23976 |
| `launcher.ps1` 不经过 `desktop-napcat.js` | 源码直接证明 | 全文交叉引用无 `desktop-napcat` / `createDesktopNapCat` / `rememberProcess` 命中 |
| `desktop-qq-process.json` 唯一写入者是 `rememberProcess` | 源码直接证明 | `desktop-napcat.js` 第 23、41、44–47 行 |
| 当前 `desktop-qq-process.json` 不存在 | 运行时直接证明 | 两个候选路径 `Exists=False` |
| 当前 QQ 未登录、处于二维码等待 | 运行时直接证明 | 6099 `CheckLoginStatus`：`isLogin=false`、`waiting_qrcode`、`coreReady=false` |
| OneBot 初始化发生在登录成功之后 | 源码直接证明 | `ZQ()` 第 87813 行 `await Ake(...)`；`Ake()` 第 87513 行 `await a`；`InitNapCat()` 第 87846 行 |
| 3000/3001 当前没有监听 | 运行时直接证明 | `Get-NetTCPConnection` 仅 6099/8787；无 Established |
| 3000/3001 未监听是因为配置关闭 | **否定** | `onebot11_3200319984.json` 两项 `enable=true`，port 3000/3001 |
| 3000/3001 未监听是因为 Worker 崩溃 | **无证据，否定作为结论** | 当前无 Worker 退出日志；源码门控已足够解释；旧日志不是本次 |
| 登录成功后 3001 必现，V4 门控随后会拒绝 | 源码预测 | `InitOneBot` 注册/打开逻辑 + `verifyDesktopOneBotListenerProcess` 第 5676 行；未做扫码登录实测 |

## 5.1 附加发现：launcher 与 bridge 指向的 NapCat 目录不一致

这一项不是 3000/3001 未监听的直接原因，但它是 A 的外围配置不一致，会影响“登录成功后”的 token/身份核验，必须单独记录。

| 配置项 | 实际值 | 来源 |
|---|---|---|
| `launcher.ps1` 使用的 NapCat | `D:\iT\NapCat.52230.Shell` | `launcher.json` 第 12–18 行 |
| bridge `cfg.napcat.dir` 默认值 | `C:\Users\Administrator\NapCat` | `device-platform.js` 第 11 行 `join(homedir(),'NapCat')`；`index.js` 第 330–333 行 |
| `settings.json` 的 `autoStart` | `false` | `D:\iT\dsh-home\im-bridge\settings.json` |
| `settings.json` 顶层是否有 `napcat` 段 | 否 | 同上，顶层键中没有 `napcat` |
| `C:\Users\Administrator\NapCat` 是否存在 | 否 | 本机文件系统检查 |
| 实际 NapCat 配置目录 | `D:\iT\NapCat.52230.Shell\config` | Junction 到 `...\resources\app\napcat\config` |

`local-onebot.js` 第 5 行按 `napcatDir\config\onebot11_<qq>.json` 读取绑定；`index.js` 第 5790–5794 行的 `repairLocalOneBotBinding()` 依赖该读取刷新 token。由于 bridge 默认目录不存在，`localOneBotBinding()` 返回 `null`，bridge 无法读取 3000/3001 的 token/binding。这个不一致不会阻止 OneBot 监听，但会导致登录成功后 bridge 的 token 修复/身份核验失败，属于 A 的第二个层次。

同时，`launcher.ps1` 的进程记录链与 bridge 的记录读取链也是分开的：前者用 D:\ 实际目录启动，后者默认用 C:\Users\Administrator\NapCat；两条链没有共享同一份 `dir` 配置。这是“启动器能拉起一个 NapCat，但 bridge 不认识这个 NapCat”的根源之一。

## 6. 复现与核验命令（只读）

```powershell
# 1) 端口与监听
Get-NetTCPConnection -State Listen |
  Where-Object { $_.LocalPort -in 3000,3001,6099,8787 } |
  Select-Object LocalAddress,LocalPort,OwningProcess,State

# 2) 进程链
Get-CimInstance Win32_Process |
  Where-Object { $_.ProcessId -in 23976,6084,21092,16492,24616 } |
  Select-Object ProcessId,ParentProcessId,Name,CommandLine

# 3) 进程记录是否存在
Test-Path 'D:\iT\dsh-home\im-bridge\desktop-qq-process.json'
Test-Path 'D:\iT\dsh-im-bridge\desktop-qq-process.json'

# 4) 只读登录状态（使用生产 napcat-login-client.js；不写配置、不启停服务）
node D:\iT\NAPCAT_SOURCE_EVIDENCE_20261205\source\READONLY_STATUS_PROBE.mjs

# 5) OneBot 配置启用状态（不输出 token）
$j=Get-Content 'D:\iT\NapCat.52230.Shell\config\onebot11_3200319984.json' -Raw | ConvertFrom-Json
$j.network.httpServers | Select-Object name,enable,host,port
$j.network.websocketServers | Select-Object name,enable,host,port
```

## 7. 交付物与 GitHub 上传说明

本目录计划上传到：

- 仓库：`https://github.com/Leon380265/iT-`
- 分支：`napcat-startup-source-evidence-20261205`
- 目录：`napcat-startup-source-evidence-20261205/`
- 基线：从 V4 commit `dcde7be326cd49061c6c097932519d737b57501d` 拉出；因此同一提交树中仍包含 `onebot-identity-patch-v4-20261205/PATCHED_INDEX.js` 完整 `index.js` 源。

上传文件：

```text
SOURCE_AND_STARTUP_EVIDENCE.md
SHA256SUMS.txt
source/launcher.ps1
source/launcher.json
source/desktop-napcat.js
source/local-onebot.js
source/device-platform.js
source/napcat-login-client.js
source/READONLY_STATUS_PROBE.mjs
source/MANIFEST_METADATA.txt
source/cross_reference.txt
source/launcher_relevant_source.txt
source/desktop-napcat_relevant_source.txt
source/bridge_relevant_source.txt
source/napcat/loadNapCat.js
source/napcat/launcher.bat
source/napcat/launcher-user.bat
source/napcat/napcat.bat
source/napcat/ReadMe.txt
source/napcat/package.json
source/napcat/worker/conoutSocketWorker.mjs
source/napcat/napcat_relevant_source.txt
config/onebot11_3200319984.json
config/napcat.json
config/webui.metadata.txt
logs/launcher.log
logs/launcher_20261205_1408_slice.txt
logs/bridge_3001_slice.txt
logs/status_probe.txt
logs/runtime_snapshot.txt
logs/windows_events.txt
logs/napcat-desktop.historical.log
```

本地保留、不上传 GitHub 的背景材料：

```text
reports/FORENSICS_SUPPLEMENT.md
reports/V4_RUNTIME_AUDIT.txt
source/index.js
source/napcat/napcat.mjs
config/webui.json
...\napcat\cache\qrcode.png
D:\iT\NapCat.52230.Shell\napcat_stdout.txt
D:\iT\NapCat.52230.Shell\napcat_stderr.txt
```

其中 `reports/FORENSICS_SUPPLEMENT.md` 与 `reports/V4_RUNTIME_AUDIT.txt` 是上一轮背景材料，不放入本轮新提交，避免把上一轮的 `NO_ONEBOT11_CONFIG_FILES_FOUND` 假阴性混入本轮结论；`source/index.js` 与 `source/napcat/napcat.mjs` 是完整本地副本，GitHub 用现有 PATCHED_INDEX 和精确摘录替代；`webui.json`、`qrcode.png`、`napcat_stdout.txt`、`napcat_stderr.txt` 含认证信息/二维码/历史令牌，按安全边界不复制、不上传。

限制说明：

- `source/index.js` 完整 993,682 B 已在本目录；GitHub 同一提交树已有等价的 `onebot-identity-patch-v4-20261205/PATCHED_INDEX.js`，SHA256 与生产文件一致，因此不重复上传大文件。
- `source/napcat/napcat.mjs` 完整 3,344,922 B 已在本目录；由于 GitHub 连接器单文件 `content` 传输限制，本轮不把 3.3 MB 原始 bundle 整体塞入提交，而是上传 `napcat_relevant_source.txt`（精确行号摘录）和完整文件的 SHA256/大小。需要复核完整 bundle 时，以本机 `D:\iT\NAPCAT_SOURCE_EVIDENCE_20261205\source\napcat\napcat.mjs` 为准。
- 未上传 `webui.json`、`qrcode.png`、`napcat_stdout.txt` 等含认证材料/二维码/历史令牌的文件；只保留 `webui.metadata.txt` 的非敏感元数据。
- 本报告中的 GitHub commit SHA 由上传提交产生，不在报告内自引用；最终交付消息会给出 branch、commit SHA、逐文件 Raw 链接。

## 8. 大白话总结

**A：** 现在的一键启动是“老式快捷登录”路径，直接喊 `NapCatWinBootMain.exe 3200319984`。桥接里那套 `desktop-napcat.js` 是另一条路，负责启动后写 `desktop-qq-process.json`。这两条路根本没接上，所以文件不是“写坏了”，而是“根本没走到写它的代码”。

**B：** 现在 QQ 还停在扫码页面，没登录成功。NapCat 的源码写得很清楚：必须等扫码成功，才会去初始化 OneBot；OneBot 没初始化，3000/3001 当然不会开。6099 能开，是因为 WebUI 在登录前就起来了，它和 OneBot 不是一回事。桥接在登录前就开始连 3001，所以一直 `ECONNREFUSED`，这不是端口坏了，也不是 Worker 崩了。

**下一步的真正顺序：** 先扫码登录，让 3000/3001 起来；然后必须让启动链生成 `desktop-qq-process.json`，否则 V4 身份门控会在 WebSocket 连上后拒绝信任。前者是“现在没开”的原因，后者是“开了也会被拒”的原因，两个问题要分开处理。
