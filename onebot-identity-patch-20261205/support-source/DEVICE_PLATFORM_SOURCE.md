# device-platform.js 及实际 NapCat 依赖源码

> 本文件只做生产源码的只读、原样提取和静态位置标注。未修改生产文件、当前候选文件、NapCat、DSH、配置、记忆或定时任务；未启停服务，未启动 WebSocket，未发送测试消息。

- 生成日期：2026-12-05（Asia/Seoul）
- 生产目录：`D:\iT\dsh-im-bridge`
- 固定候选：`D:\iT\dsh-onebot-patch-20261205\candidate\PATCHED_INDEX.js`
- 候选 SHA256：`86BDE3FBEF2FFB99EBC51AA814714488ECD9F84D52C3371022FC64CEBC34C4EB`
- 候选固定 commit：`36f7c4d40de700575e41ce6cdb3d1aa82a4a0e30`
- 交付目录：`D:\iT\dsh-onebot-patch-20261205\support-source`
- 代码块内容按原文件 UTF-8/LF 原样放入；行号为原文件行号。

## 0. 固定输入与结构说明

本文件回应“从 `device-platform.js` 提取 `createLocalNapCat()`、`start()`、`stop()`、`stats()` 及进程相关实现”的要求。先给出一个必须保留的结构事实：

- `device-platform.js` 本身只有 22 行，是平台分发器，不包含 `createLocalNapCat()`、`start()`、`stop()`、`stats()` 的函数体。
- 它在第 6 行从 `./mobile-napcat.js` 导入 `createLocalNapCat`，在第 5 行从 `./desktop-napcat.js` 导入 `createDesktopNapCat`。
- 第 22 行的 `createPlatformNapCat(options)` 按 `isDesktop = process.platform === 'win32'` 分发：Windows 返回 `createDesktopNapCat(options)`，否则返回 `createLocalNapCat(options)`。
- `index.js` 第 84 行用 `createPlatformNapCat as createLocalNapCat` 导入，第 864 行创建 `localNapCat`。因此在本机 Windows 生产环境中，`localNapCat` 实际是 `desktop-napcat.js` 的实现；`mobile-napcat.js` 是 Linux/手机分支的实现。

为避免把“请求的文件名”误当成“函数实现所在文件”，下面同时原样列出 `device-platform.js`、Windows 实际实现 `desktop-napcat.js`、Linux 实际实现 `mobile-napcat.js`。三份都是实际依赖源码，不是摘要。

按点名符号对照：

| 用户点名 | 实际实现位置（按当前文件结构） |
|---|---|
| `createLocalNapCat()` | `mobile-napcat.js` L7–L31；Windows 分支对应 `desktop-napcat.js` 的 `createDesktopNapCat()` L21–L58 |
| `localNapCat.start()` | Windows：`desktop-napcat.js` L43；Linux/手机：`mobile-napcat.js` L24 |
| `localNapCat.stop()` | Windows：`desktop-napcat.js` L49–L54；Linux/手机：`mobile-napcat.js` L25–L29 |
| `localNapCat.stats()` | Windows：`desktop-napcat.js` L55；Linux/手机：`mobile-napcat.js` L15 |
| 进程查找 / PID / 命令行 / 进程归属 | Windows：`desktop-napcat.js` L44–L55（`Get-CimInstance Win32_Process`）；Linux/手机：`mobile-napcat.js` L10–L18（`/proc/<pid>/cmdline`、`cwd`、`environ`） |

## 1. `device-platform.js` 全文

### 1.1 元数据

- `device-platform.js`；2,289 bytes；22 行；SHA256 `C89AB541A8BC6FB1B025967984415FED497C1F7106CCE49CD9F8FA661A72A2A8`；换行 LF=22，CRLF=0；BOM=无。
- 模块边界：L1–L22。
- 导入：L1–L7；平台常量：L8–L13；手机控制器工厂：L14–L21；NapCat 分发：L22。

### 1.2 原始源码（L1–L22）

```js
import {homedir} from 'node:os';
import {join} from 'node:path';
import {mkdirSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createDesktopNapCat} from './desktop-napcat.js';
import {createLocalNapCat} from './mobile-napcat.js';
import {createMobilePhoneController} from './mobile-phone-controller.js';
export const isDesktop=process.platform==='win32';
export const platform={
  python:isDesktop?join(homedir(),'.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/python/python.exe'):'/root/projects/.dsh/tools/qq-bridge-mobile-media/bin/python',
  napcatDir:isDesktop?join(homedir(),'NapCat'):'/root/projects/napcat/squashfs-root',
  presetDir:isDesktop?join(homedir(),'Documents/deepseek-harness/default-workspace'):'/root/projects/qq-bridge-mobile-presets',
};
export function createPlatformPhoneController(options){
  if(!isDesktop)return createMobilePhoneController(options);
  return{
    async status(){try{return {...await options.peer()?.phoneRequest({action:'status'}),backend:'usb-dshbox-pilot'};}catch{return{installed:true,enabled:options.getConfig().enabled,connected:false,backend:'usb-dshbox-pilot',devices:[],inputNote:'连接已配对的安卓手机并打开DSHBox，即可通过数据线操作手机。'};}},
    async act(body,context={}){if(!options.authorize(context,body.action))throw Error('当前会话没有手机操作权限');if(!options.getConfig().enabled)throw Error('手机操作已关闭');const peer=options.peer();if(!peer)throw Error('设备同步尚未就绪');const result=await peer.phoneRequest(body);if(!options.authorize(context,body.action))throw Error('手机操作期间权限已改变，未提交旧结果');if(result?.imageTransfer){const image=result.imageTransfer,bytes=Buffer.from(String(image.data||''),'base64');if(bytes.length>8*1024*1024||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('手机返回的截图无效');const dir=join(options.getCacheDir(),'phone');mkdirSync(dir,{recursive:true});const file=join(dir,'peer-'+randomUUID()+'.png');writeFileSync(file,bytes);delete result.imageTransfer;result.file=file;}return result;},
    cancel(){},
  };
}
export function createPlatformNapCat(options){return isDesktop?createDesktopNapCat(options):createLocalNapCat(options);}
```

## 2. Windows 实际实现：`desktop-napcat.js` 全文

### 2.1 元数据

- `desktop-napcat.js`；7,764 bytes；58 行；SHA256 `7E21510F3BB9C4755CE2F0E858BEE90B2CA520C4B54A51A1D68A85D4FBE2E7A9`；换行 LF=58，CRLF=0；BOM=无。
- 模块边界：L1–L58。
- `desktopLaunchPlan()`：L6–L19。
- `createDesktopNapCat()`：L21–L58。

### 2.2 原始源码（L1–L58）

```js
import fs from 'node:fs';
import path from 'node:path';
import {spawn,spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export function desktopLaunchPlan({dir,qq,custom='',qqPath,env=process.env},exists=fs.existsSync){
 if(!/^\d{5,12}$/.test(String(qq)))throw Error('请先配置本机QQ账号');
 const native=path.join(dir,'NapCatWinBootMain.exe'),hook=path.join(dir,'NapCatWinBootHook.dll');
 const file=custom||(exists(native)?native:exists(path.join(dir,'launcher-user.bat'))?path.join(dir,'launcher-user.bat'):path.join(dir,'launcher.bat'));
 if(!exists(file))throw Error('没有找到电脑NapCat启动器');
 const common={cwd:dir,windowsHide:true,detached:false,env:{...env,NAPCAT_PATCH_PACKAGE:path.join(dir,'qqnt.json'),NAPCAT_LOAD_PATH:path.join(dir,'loadNapCat.js'),NAPCAT_INJECT_PATH:hook,NAPCAT_LAUNCHER_PATH:native,NAPCAT_MAIN_PATH:path.join(dir,'napcat.mjs')}};
 if(path.basename(file).toLowerCase()==='napcatwinbootmain.exe'){
  if(!qqPath||!exists(qqPath)||!exists(hook))throw Error('没有找到本机QQ程序或NapCat注入组件');
  return{file,args:[qqPath,hook,'-q',String(qq)],options:common};
 }
 if(/\.(?:bat|cmd)$/i.test(file))return{file:'cmd.exe',args:['/d','/s','/c','""'+file+'" -q '+qq+' < nul"'],options:{...common,windowsVerbatimArguments:true}};
 if(/\.ps1$/i.test(file))return{file:'powershell.exe',args:['-NoLogo','-NoProfile','-NonInteractive','-WindowStyle','Hidden','-File',file,'-q',String(qq)],options:common};
 return{file,args:['-q',String(qq)],options:common};
}

export function createDesktopNapCat(options){
 const io=options.fs||fs,launch=options.spawnImpl||spawn,run=options.spawnSyncImpl||spawnSync;
 const recordFile=path.join(options.getDataDir(),'desktop-qq-process.json');
 let starting=null;
 const account=()=>{const qq=String(options.getAccount()||'');if(!/^\d{5,12}$/.test(qq))throw Error('无法确定当前机器人账号');return qq;};
 const launcher=()=>{const custom=options.getLauncher?.();if(custom)return custom;const dir=options.getDir(),native=path.join(dir,'NapCatWinBootMain.exe');return io.existsSync(native)?native:io.existsSync(path.join(dir,'launcher-user.bat'))?path.join(dir,'launcher-user.bat'):path.join(dir,'launcher.bat');};
 function qqPath(){
  const candidates=[options.getQQPath?.(),path.join(process.env.ProgramFiles||'C:/Program Files','Tencent','QQNT','QQ.exe'),path.join(process.env['ProgramFiles(x86)']||'C:/Program Files (x86)','Tencent','QQNT','QQ.exe')].filter(Boolean);
  for(const p of candidates)if(io.existsSync(p))return p;
  const r=run('reg.exe',['query','HKEY_LOCAL_MACHINE\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\QQ','/v','UninstallString'],{windowsHide:true,encoding:'utf8',timeout:5000});
  const raw=String(r.stdout||'').match(/REG_(?:EXPAND_)?SZ\s+(.+)/)?.[1]?.trim(),uninstall=raw?.match(/^"([^"]+\.exe)"|^(.+?\.exe)(?:\s|$)/i);
  const file=uninstall&&path.join(path.dirname(uninstall[1]||uninstall[2]),'QQ.exe');if(file&&io.existsSync(file))return file;
  throw Error('没有找到本机QQ安装路径');
 }
 async function startOnce(){
  const dir=options.getDir(),qq=account(),file=launcher(),native=/NapCatWinBootMain\.exe$/i.test(file);
  const plan=desktopLaunchPlan({dir,qq,custom:options.getLauncher?.()||'',qqPath:native?qqPath():undefined},p=>io.existsSync(p));
  const log=path.join(options.getCacheDir?.()||options.getDataDir(),'napcat-desktop.log');io.mkdirSync(path.dirname(log),{recursive:true});
  const fd=io.openSync(log,'a',0o600);let child;try{child=launch(plan.file,plan.args,{...plan.options,stdio:['ignore',fd,fd]});}finally{io.closeSync(fd);}
  await new Promise((resolve,reject)=>{let timer=null,done=false;const finish=error=>{if(done)return;done=true;if(timer)clearTimeout(timer);error?reject(error):resolve();};child.once('error',()=>finish(Error('电脑QQ启动请求失败，请检查本机启动日志')));child.once('exit',code=>finish(code===0?null:Error('电脑QQ启动器提前退出，请在连接页检查状态')));child.once('spawn',()=>{timer=setTimeout(()=>finish(),1800);});});
  child.unref();rememberProcess(child.pid);hideConsoles();return{scheduled:true,started:false,via:'windows-hidden-native',message:'已在后台启动本机QQ桥接服务，登录和连接状态以实际回执为准。'};
 }
 function start(){if(!starting)starting=startOnce().finally(()=>{starting=null;});return starting;}
 function rememberProcess(parent){
  if(!Number.isSafeInteger(parent)||parent<=0)return;
  const script=`Get-CimInstance Win32_Process -Filter "Name='QQ.exe'" | Where-Object { $_.ParentProcessId -eq ${parent} } | ForEach-Object { [pscustomobject]@{pid=$_.ProcessId;createdTicks=$_.CreationDate.ToUniversalTime().Ticks.ToString();exe=$_.ExecutablePath} } | ConvertTo-Json -Compress`;
  try{const r=run('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,encoding:'utf8',timeout:10000}),v=JSON.parse(r.stdout||'[]'),rows=Array.isArray(v)?v:[v],root=rows.find(p=>p.pid&&p.exe&&path.basename(p.exe).toLowerCase()==='qq.exe');if(root){io.mkdirSync(path.dirname(recordFile),{recursive:true});io.writeFileSync(recordFile,JSON.stringify({...root,qq:account()}),{mode:0o600});}}catch{}
 }
 function stop(){
  const qq=account(),pattern=String.raw`(?:^|\s)(?:-q|--qq)\s+"?${qq}"?(?=\s|$)`;
  const recordPath=recordFile.replaceAll("'","''");
  const script=["$ErrorActionPreference='Stop'",`$bridgeRecord=$null;if(Test-Path -LiteralPath '${recordPath}'){$bridgeRecord=Get-Content -LiteralPath '${recordPath}' -Raw | ConvertFrom-Json}`,`$bridgeBots=@(Get-CimInstance Win32_Process -Filter "Name='QQ.exe'" | Where-Object { ($_.CommandLine -match '${pattern}') -or ($bridgeRecord -and $bridgeRecord.qq -eq '${qq}' -and $_.ProcessId -eq $bridgeRecord.pid -and $_.ExecutablePath -eq $bridgeRecord.exe -and $_.CreationDate.ToUniversalTime().Ticks.ToString() -eq $bridgeRecord.createdTicks) })`,'$bridgeParents=@($bridgeBots | ForEach-Object { $_.ParentProcessId })',`$bridgeBoots=@(Get-CimInstance Win32_Process -Filter "Name='NapCatWinBootMain.exe'" | Where-Object { ($_.ProcessId -in $bridgeParents) -or ($_.CommandLine -match '${pattern}') })`,'$bridgeBots | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop }','$bridgeBoots | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop }','Write-Output ($bridgeBots.Count+$bridgeBoots.Count)'].join('\r\n');
  const r=run('powershell.exe',['-NoLogo','-NonInteractive','-NoProfile','-Command',script],{windowsHide:true,encoding:'utf8',timeout:15000});if(r.error||r.status!==0)throw Error('未能停止当前QQ账号进程，请在NapCat检查');return Number(String(r.stdout).trim())||0;
 }
 function stats(){const r=run('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command',"Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'QQ.exe' -or $_.Name -eq 'NapCatWinBootMain.exe' } | Select-Object Name | ConvertTo-Json -Compress"],{windowsHide:true,encoding:'utf8',timeout:10000});try{const value=JSON.parse(r.stdout||'[]'),all=Array.isArray(value)?value:[value];return{qqProcesses:all.filter(p=>p.Name==='QQ.exe').length,napcatProcesses:all.filter(p=>p.Name==='NapCatWinBootMain.exe').length};}catch{return{qqProcesses:0,napcatProcesses:0};}}
 function hideConsoles(){const r=run('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-WindowStyle','Hidden','-ExecutionPolicy','Bypass','-File',fileURLToPath(new URL('./tools/hide-napcat-console.ps1',import.meta.url)),'-Account',account(),'-NapcatDir',options.getDir(),'-LaunchRecord',recordFile],{windowsHide:true,encoding:'utf8',timeout:10000});try{return JSON.parse(r.stdout);}catch{return{hidden:0};}}
 return{launcher,start,stop,stats,hideConsoles};
}
```

### 2.3 函数与进程相关实现索引

| 符号/行为 | 行号 | 原始实现要点（仅定位，不改写） |
|---|---:|---|
| `createDesktopNapCat(options)` | L21–L58 | 读取 `options.fs`、`spawnImpl`、`spawnSyncImpl`，定义 `recordFile`、`starting` 和内部函数。 |
| `account()` | L25 | `String(options.getAccount()||'')`，要求 5–12 位数字，否则抛错。 |
| `launcher()` | L26 | `options.getLauncher()` 优先；否则依次找 `NapCatWinBootMain.exe`、`launcher-user.bat`、`launcher.bat`。 |
| `qqPath()` | L27–L34 | 候选路径、`ProgramFiles`、`ProgramFiles(x86)`，再查注册表 `HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\QQ` 的 `UninstallString`。 |
| `startOnce()` | L35–L42 | 生成 `desktopLaunchPlan`，把 stdout/stderr 写入 `napcat-desktop.log`，`spawn` 启动器，等待 `error`/`exit`/`spawn`，`child.unref()` 后 `rememberProcess(child.pid)` 和 `hideConsoles()`。 |
| `start()` | L43 | 单飞：`if(!starting) starting=startOnce().finally(...)`。 |
| `rememberProcess(parent)` | L44–L48 | 用 PowerShell `Get-CimInstance Win32_Process -Filter "Name='QQ.exe'"` 查 `ParentProcessId -eq parent` 的 QQ.exe，记录 `pid`、`createdTicks`、`exe`、`qq` 到 `desktop-qq-process.json`。 |
| `stop()` | L49–L54 | 用 PowerShell 查询 `QQ.exe` 与 `NapCatWinBootMain.exe`；按命令行 `-q/--qq` 或记录中的 `pid/exe/createdTicks` 匹配，`Stop-Process -Force`。 |
| `stats()` | L55 | PowerShell 查询所有 `QQ.exe` 与 `NapCatWinBootMain.exe`，返回 `{qqProcesses,napcatProcesses}` 计数。 |
| `hideConsoles()` | L56 | 调用 `tools/hide-napcat-console.ps1`，传 `-Account`、`-NapcatDir`、`-LaunchRecord`。 |
| 返回对象 | L57 | `return {launcher,start,stop,stats,hideConsoles}`。 |

## 3. Linux/手机实际实现：`mobile-napcat.js` 全文

### 3.1 元数据

- `mobile-napcat.js`；3,898 bytes；31 行；SHA256 `D54525FF4F2A55ABEA2FED9C42D52D37E24BCC98C3A0EADD6686172B55E78B29`；换行 LF=31，CRLF=0；BOM=无。
- 模块边界：L1–L31。
- `createLocalNapCat()`：L7–L31。

### 3.2 原始源码（L1–L31）

```js
import {existsSync,readFileSync,readdirSync,writeFileSync,mkdirSync,readlinkSync,realpathSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {connect} from 'node:net';

export function createLocalNapCat({getDir,getAccount,getDataDir,getCacheDir,spawnImpl=spawn}={}){
  let starting=null;
  const supervisor=fileURLToPath(new URL('./tools/mobile-qq-supervisor.mjs',import.meta.url));
  const proc=pid=>{try{return readFileSync('/proc/'+pid+'/cmdline','utf8').split('\0').filter(Boolean);}catch{return [];}};
  function matching(){const dir=realpathSync(getDir()),qq=String(getAccount());const found=[];for(const pid of readdirSync('/proc').filter(n=>/^\d+$/.test(n))){const args=proc(pid);if(!args.length||!/(?:^|\/)qq$/.test(args[0])||!args.some((v,i)=>v==='-q'&&args[i+1]===qq))continue;let cwd='',workdir='',pwd='';try{cwd=realpathSync(readlinkSync('/proc/'+pid+'/cwd'));}catch{}try{const env=Object.fromEntries(readFileSync('/proc/'+pid+'/environ','utf8').split('\0').map(s=>[s.slice(0,s.indexOf('=')),s.slice(s.indexOf('=')+1)]));workdir=env.NAPCAT_WORKDIR||'';pwd=env.PWD||'';}catch{}
    // PRoot exposes the loader's /proc cwd as '/'; require both guest markers and the exact account in that case.
    if(cwd===dir||(cwd==='/'&&workdir===dir&&pwd===dir&&(args[0]==='./qq'||args[0]===join(dir,'qq'))))found.push(Number(pid));}return found;}
  function readPid(file){try{return Number(readFileSync(file,'utf8').trim());}catch{return 0;}}
  function stats(){let qq=0;try{qq=matching().length;}catch{}const pid=readPid(join(getDataDir(),'mobile-qq-supervisor.pid'));return {qqProcesses:qq,napcatProcesses:proc(pid).some(a=>a===supervisor)?1:0};}
  function webPort(){try{const c=JSON.parse(readFileSync(join(getDir(),'config','webui.json'),'utf8'));return Number(c.port)||6099;}catch{return 6099;}}
  async function listening(){return await new Promise(resolve=>{let done=false;const s=connect({host:'127.0.0.1',port:webPort()}),finish=value=>{if(done)return;done=true;s.destroy();resolve(value);};s.setTimeout(1200);s.once('connect',()=>finish(true));s.once('error',()=>finish(false));s.once('timeout',()=>finish(false));});}
  async function startOnce(){
    const dir=getDir(),qq=String(getAccount());if(!/^\d{5,12}$/.test(qq)||!existsSync(join(dir,'qq')))throw Error('请先配置手机本机的QQ/NapCat目录与机器人账号');
    if(await listening())return {already:true,scheduled:false,via:'phone-local',message:'手机本机QQ登录服务已运行，请检查扫码状态。'};
    const file=join(getDataDir(),'mobile-qq-config.json');mkdirSync(getDataDir(),{recursive:true});writeFileSync(file,JSON.stringify({dir,qq,dataDir:getDataDir(),cacheDir:getCacheDir()}),{mode:0o600});
    const child=spawnImpl(process.execPath,[supervisor,file],{detached:true,stdio:'ignore',windowsHide:true});await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',()=>reject(Error('手机本机QQ服务未能启动')));});child.unref();return {scheduled:true,started:false,via:'phone-local',message:'已启动手机本机QQ服务，等待登录和本地OneBot连接。'};
  }
  function start(){if(!starting)starting=startOnce().finally(()=>{starting=null;});return starting;}
  function stop(){let stopped=0;const pid=readPid(join(getDataDir(),'mobile-qq-supervisor.pid'));if(proc(pid).some(a=>a===supervisor)){try{process.kill(pid,'SIGTERM');stopped++;}catch{}}
    // Retire only the earlier deployment's verified watchdog for this same QQ installation.
    const old=readPid('/tmp/qq-supervise.pid'),oldScript=join(dirname(getDir()),'supervise.sh');if(proc(old).some(a=>a===oldScript)){try{process.kill(old,'SIGTERM');stopped++;}catch{}}
    for(const id of matching())try{process.kill(id,'SIGTERM');stopped++;}catch{}return stopped;
  }
  return {start,stop,stats};
}
```

### 3.3 函数与进程相关实现索引

| 符号/行为 | 行号 | 原始实现要点（仅定位，不改写） |
|---|---:|---|
| `createLocalNapCat({getDir,getAccount,getDataDir,getCacheDir,spawnImpl})` | L7–L31 | 定义 `starting`、`supervisor` 路径和内部函数。 |
| `proc(pid)` | L10 | 读取 `/proc/<pid>/cmdline`，按 NUL 分割并过滤空项。 |
| `matching()` | L11–L13 | 扫描 `/proc` 的数字 PID；要求 `args[0]` 匹配 `qq`、参数含 `-q <qq>`；核对 `/proc/<pid>/cwd` 的 realpath；PRoot 的 `/` cwd 还要核对 `NAPCAT_WORKDIR`、`PWD` 与 `./qq` 或 `<dir>/qq`。 |
| `readPid(file)` | L14 | 读取 PID 文件并 `Number(...trim())`。 |
| `stats()` | L15 | `qqProcesses=matching().length`；`napcatProcesses` 由 `mobile-qq-supervisor.pid` 对应的 `proc(pid)` 是否包含 supervisor 路径决定。 |
| `webPort()` | L16 | 读取 `<dir>/config/webui.json` 的 `port`，默认 6099。 |
| `listening()` | L17 | `net.connect({host:'127.0.0.1',port:webPort()})`，1.2 秒超时，判断 WebUI 是否已运行。 |
| `startOnce()` | L18–L23 | 校验 5–12 位账号与 `<dir>/qq`；写 `mobile-qq-config.json`；`spawn(process.execPath,[supervisor,file],{detached:true,...})`；等待 `spawn`/`error`；`unref()`。 |
| `start()` | L24 | 单飞：`if(!starting) starting=startOnce().finally(...)`。 |
| `stop()` | L25–L29 | 终止 supervisor PID、旧的 `/tmp/qq-supervise.pid` 对应 watchdog、`matching()` 找到的 QQ 进程；只发 `SIGTERM`。 |
| 返回对象 | L30 | `return {start,stop,stats}`。 |

## 4. 事实核对（只陈述源码可见内容）

1. `device-platform.js` 不包含 `createLocalNapCat/start/stop/stats` 的函数体；它只有 L6 的导入和 L22 的分发。把 `device-platform.js` 单独称为这些函数的实现文件，与源码结构不符。
2. 本机是 Windows；`process.platform === 'win32'` 为真，`createPlatformNapCat(options)` 返回 `createDesktopNapCat(options)`。因此当前 Windows 生产环境的 `localNapCat.start()`、`stop()`、`stats()` 分别落在 `desktop-napcat.js` 的 L43、L49–L54、L55。
3. `mobile-napcat.js` 的 `start/stop/stats` 在 L24、L25–L29、L15，适用于 Linux/手机分支；它不是本机 Windows 当前分支的实际实现。
4. 进程查找与归属：Windows 分支使用 `Get-CimInstance Win32_Process`，按 `QQ.exe`、`NapCatWinBootMain.exe`、父 PID、命令行 `-q/--qq`、记录中的 `pid/exe/createdTicks` 进行匹配；Linux 分支使用 `/proc/<pid>/cmdline`、`/proc/<pid>/cwd`、`/proc/<pid>/environ`。
5. 在上述五份被提取模块的范围内，未发现把 TCP 端口 3001 的监听 socket 与某个 PID 绑定、或读取该监听进程可执行文件/命令行的代码。`desktop-napcat.js` 的 `stats()` 只按进程名计数；`mobile-napcat.js` 的 `listening()` 只连接 `webui.json` 中的 WebUI 端口（默认 6099），不是 3001。五份模块中均未出现字面量 `3001`。
6. 以上是源码事实，不是修正方案；本文件不设计、不编写补丁。
