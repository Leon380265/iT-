# OneBot 监听进程与 NapCat 启动记录兼容性核查

**报告编号：** `ONEBOT_LISTENER_PID_COMPATIBILITY/20261205`  
**取证时间：** 2026-12-05 15:14:18 +08:00（主机本地时间）  
**主机：** `SK-20260803JBVI`（Windows，PowerShell 7.6.4）  
**性质：** 只读取证。未修改、部署、启停任何服务或进程；未执行 `rememberProcess()`；未创建或修改 `desktop-qq-process.json`。  
**核心结论：** 按当前实际进程树，`rememberProcess()` 会记录 **QQ 根进程 PID 6084**；而当前 6099（NapCat WebUI）的实际监听进程是 **QQ NodeService PID 21092**。V4 要求 `record.pid === listenerPid`、`record.createdTicks === listener.createdTicks`，并要求当前 TCP 连接属于同一个监听 PID。因此该记录在 **PID、创建 ticks、TCP 归属** 三项上与当前 NapCat 监听进程模型不兼容；**exe 路径相同这一项可以通过，但不足以通过 V4 的 AND 条件**。3000/3001 当前均未监听，无法实测其未来 Listener PID；`21092` 是 6099 的实测监听 PID，也是“同一 NapCat Node 运行时”的强证据，但不能写成 3000/3001 的实测 PID。

> 术语约定：本报告中的“假设记录”均指根据 `desktop-napcat.js` 源码和当前实际进程树推导出的记录对象，**不是**实际存在的文件内容。实际 `desktop-qq-process.json` 当前不存在，且本次未执行写入函数。

## 1. 结论摘要

| 项目 | 结果 | 证据等级 |
|---|---|---|
| `rememberProcess(parent)` 的 `parent` 来源 | `startOnce()` 中 `child.pid`，即 `NapCatWinBootMain.exe` 的 PID，不是 QQ 根进程，也不是 NodeService | 源码证明 |
| 当前 `NapCatWinBootMain.exe` | PID `23976`，创建 `2026-12-05T14:08:21.9916890+08:00`，ticks `639320477019916890` | 实际运行数据 |
| 当前 QQ 根进程 | PID `6084`，父进程 `23976`，创建 `2026-12-05T14:08:22.0501880+08:00`，ticks `639320477020501880` | 实际运行数据 |
| 当前 QQ NodeService | PID `21092`，父进程 `6084`，创建 `2026-12-05T14:08:24.0937410+08:00`，ticks `639320477040937410` | 实际运行数据 |
| `rememberProcess()` 会选中的 QQ.exe | PID `6084`（`23976` 的唯一直接 QQ 子进程） | 源码 + 当前进程树推导 |
| `6084` 与 `21092` 的关系 | `21092` 是 `6084` 的子进程，即 `rememberProcess()` 眼中的“后代”，不是直接子进程 | 实际运行数据 |
| 6099 实际监听 PID | `21092` | 实际运行数据 |
| 3000 监听状态 | `NO_LISTENER` | 实际运行数据 |
| 3001 监听状态 | `NO_LISTENER` | 实际运行数据 |
| 3000/3001 当前 Established 连接 | `NONE` | 实际运行数据 |
| `desktop-qq-process.json` | 两个候选路径均 `EXISTS=False`；实际解析路径为 `D:\iT\dsh-home\im-bridge\desktop-qq-process.json` | 实际运行数据 |
| V4 `record.pid === listenerPid` | 必须相等；假设记录 `6084` 与 6099 监听 `21092` 不等 | 源码证明 + 推导 |
| V4 `record.exe` 与实际监听进程路径 | 必须相等；`6084` 与 `21092` 的 exe 都是 `D:\iT\NapCat.52230.Shell\QQ.exe`，这一项相同 | 实际运行数据 |
| V4 `createdTicks` | 必须相等；`639320477020501880` 与 `639320477040937410` 不等 | 源码证明 + 推导 |
| V4 TCP 连接归属 | 必须属于同一个 Listener PID；按记录 `6084` 查连接会失败，因为服务端连接将属于监听进程 `21092` | 源码证明 + 推导 |
| 最终判断 | **按当前结构和源码，现有记录不能满足 V4 的严格匹配；即使 exe 路径相同，仍会因 PID、ticks、TCP 归属失败。** 3000/3001 的精确未来 PID 尚未实测 | 综合 |

### 1.1 一句话解释

`rememberProcess()` 记的是“启动器直接拉起的 QQ 主进程”，V4 要的是“真正监听 OneBot 端口的 QQ 子进程”。当前 Tree 里前者是 `6084`，后者（以 6099 的实测监听者为证）是 `21092`；两个 PID 和创建时间都不同，所以记录对不上。

## 2. 实际运行数据

采集时间约为 `2026-12-05T15:14:18+08:00`。以下均为只读命令 `Get-CimInstance Win32_Process`、`Get-NetTCPConnection`、`Test-Path`、`Get-FileHash` 的输出。

### 2.1 关键进程

| 角色 | PID | ParentProcessId | 创建时间（主机本地） | UTC ticks | ExecutablePath |
|---|---:|---:|---|---:|---|
| NapCat 启动器 | `23976` | `16492` | `2026-12-05T14:08:21.9916890+08:00` | `639320477019916890` | `D:\iT\NapCat.52230.Shell\NapCatWinBootMain.exe` |
| QQ 根进程 | `6084` | `23976` | `2026-12-05T14:08:22.0501880+08:00` | `639320477020501880` | `D:\iT\NapCat.52230.Shell\QQ.exe` |
| QQ NodeService | `21092` | `6084` | `2026-12-05T14:08:24.0937410+08:00` | `639320477040937410` | `D:\iT\NapCat.52230.Shell\QQ.exe` |
| QQ GPU 进程 | `22516` | `6084` | `2026-12-05T14:08:24.0761300+08:00` | `639320477040761300` | `D:\iT\NapCat.52230.Shell\QQ.exe` |
| QQ NetworkService | `23468` | `6084` | `2026-12-05T14:08:24.0850050+08:00` | `639320477040850050` | `D:\iT\NapCat.52230.Shell\QQ.exe` |
| 桥接服务（8787） | `24616` | `3012` | `2026-12-05T14:10:27.4209130+08:00` | `639320478274209130` | `C:\Program Files\nodejs\node.exe` |

补充：`NapCatWinBootMain.exe` 的命令行是 `"D:\iT\NapCat.52230.Shell\NapCatWinBootMain.exe" 3200*****84`；`QQ.exe` 根进程的命令行包含 `--enable-logging -q 3200*****84`；`21092` 的命令行是 `--type=utility --utility-sub-type=node.mojom.NodeService ...`。

### 2.2 QQ.exe 的完整父进程链

```text
QQ 根进程 6084
  6084 -> 23976 (NapCatWinBootMain.exe) -> 16492 (powershell.exe)
       -> 22656 (explorer.exe) -> 24016

QQ NodeService 21092
  21092 -> 6084 (QQ.exe root) -> 23976 (NapCatWinBootMain.exe)
        -> 16492 (powershell.exe) -> 22656 (explorer.exe) -> 24016

QQ GPU 22516
  22516 -> 6084 -> 23976 -> 16492 -> 22656 -> 24016

QQ NetworkService 23468
  23468 -> 6084 -> 23976 -> 16492 -> 22656 -> 24016
```

### 2.3 端口监听与当前 TCP 连接

| 端口 | 监听地址 | 监听 PID | 状态 |
|---:|---|---:|---|
| `6099` | `[::]:6099` | `21092` | `Listen` |
| `3000` | — | — | `NO_LISTENER` |
| `3001` | — | — | `NO_LISTENER` |
| `8787` | `127.0.0.1:8787` | `24616` | `Listen` |

- 3000/3001 的 `Get-NetTCPConnection -State Established` 过滤结果为 `NONE`。
- 6099 是 NapCat WebUI 的当前实际监听端口，监听者是 QQ NodeService `21092`。
- 6099 不是 OneBot；不能把 6099 的监听 PID 直接当作 3000/3001 的 OneBot 监听 PID。它是“同一 NapCat Node 运行时”的证据，不是 3000/3001 的实测结果。

### 2.4 记录文件候选路径

| 路径 | 是否存在 |
|---|---|
| `D:\iT\dsh-home\im-bridge\desktop-qq-process.json` | `EXISTS=False` |
| `D:\iT\dsh-im-bridge\desktop-qq-process.json` | `EXISTS=False` |

本次实际 `NapCatWinBootMain.exe` 的父进程是 `powershell.exe` PID `16492`，不是 node 的 `desktop-napcat.js` 直接 spawn；这与记录文件不存在是相互一致的。本报告仍然按任务要求，检查“如果 `desktop-napcat.js` 的 `rememberProcess()` 生成了记录，能不能过 V4”，而不是把当前未生成记录误写成算法失败。

实际解析路径的依据：

- `index.js` L303：`const dataDir = str(config.dataDir, join(process.env.DSH_HOME || join(homedir(), '.dsh'), isDesktop?'im-bridge':'im-bridge-mobile'));`
- 当前 `DSH_HOME=D:\iT\dsh-home`；`settings.json` 没有 `dataDir` 字段；因此 `cfg.dataDir = D:\iT\dsh-home\im-bridge`。
- `index.js` L864 把 `getDataDir:()=>cfg.dataDir` 传给 `createLocalNapCat`。
- `desktop-napcat.js` L23：`const recordFile=path.join(options.getDataDir(),'desktop-qq-process.json');`
- V4 L5668–L5671 读取 `join(cfg.dataDir, 'desktop-qq-process.json')`。
- 两处最终指向同一个路径：`D:\iT\dsh-home\im-bridge\desktop-qq-process.json`。该文件当前不存在。

### 2.5 生产源码指纹

| 文件 | 字节数 | 行数 | SHA256 |
|---|---:|---:|---|
| `D:\iT\dsh-im-bridge\desktop-napcat.js` | `7,764` | `58` | `7E21510F3BB9C4755CE2F0E858BEE90B2CA520C4B54A51A1D68A85D4FBE2E7A9` |
| `D:\iT\dsh-im-bridge\index.js` | `993,682` | `12,772` | `24AFE88AF7685C12DC04A7A653D75801DD5BF3D4A5D16AC74FFB61B0DE047679` |
| `D:\iT\NapCat.52230.Shell\versions\9.9.33-52230\resources\app\napcat\napcat.mjs` | `3,344,922` | `88,183` | `7967149B1C4F3D30E0506C842F84B7B925C2D361E3C9C75EBF0D4FF24DBDEDAA` |

## 3. `desktop-napcat.js` 的记录算法

### 3.1 `rememberProcess()` 完整函数（L44–L48，原文）

```js
  function rememberProcess(parent){
   if(!Number.isSafeInteger(parent)||parent<=0)return;
   const script=`Get-CimInstance Win32_Process -Filter "Name='QQ.exe'" | Where-Object { $_.ParentProcessId -eq ${parent} } | ForEach-Object { [pscustomobject]@{pid=$_.ProcessId;createdTicks=$_.CreationDate.ToUniversalTime().Ticks.ToString();exe=$_.ExecutablePath} } | ConvertTo-Json -Compress`;
   try{const r=run('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,encoding:'utf8',timeout:10000}),v=JSON.parse(r.stdout||'[]'),rows=Array.isArray(v)?v:[v],root=rows.find(p=>p.pid&&p.exe&&path.basename(p.exe).toLowerCase()==='qq.exe');if(root){io.mkdirSync(path.dirname(recordFile),{recursive:true});io.writeFileSync(recordFile,JSON.stringify({...root,qq:account()}),{mode:0o600});}}catch{}
  }
```

### 3.2 `startOnce()` 中调用 `rememberProcess()` 的上下文（L35–L42，原文）

```js
  async function startOnce(){
   const dir=options.getDir(),qq=account(),file=launcher(),native=/NapCatWinBootMain\.exe$/i.test(file);
   const plan=desktopLaunchPlan({dir,qq,custom:options.getLauncher?.()||'',qqPath:native?qqPath():undefined},p=>io.existsSync(p));
   const log=path.join(options.getCacheDir?.()||options.getDataDir(),'napcat-desktop.log');io.mkdirSync(path.dirname(log),{recursive:true});
   const fd=io.openSync(log,'a',0o600);let child;try{child=launch(plan.file,plan.args,{...plan.options,stdio:['ignore',fd,fd]});}finally{io.closeSync(fd);}
   await new Promise((resolve,reject)=>{let timer=null,done=false;const finish=error=>{if(done)return;done=true;if(timer)clearTimeout(timer);error?reject(error):resolve();};child.once('error',()=>finish(Error('电脑QQ启动请求失败，请检查本机启动日志')));child.once('exit',code=>finish(code===0?null:Error('电脑QQ启动器提前退出，请在连接页检查状态')));child.once('spawn',()=>{timer=setTimeout(()=>finish(),1800);});});
   child.unref();rememberProcess(child.pid);hideConsoles();return{scheduled:true,started:false,via:'windows-hidden-native',message:'已在后台启动本机QQ桥接服务，登录和连接状态以实际回执为准。'};
  }
```

关键事实：

1. `child = launch(plan.file, plan.args, ...)` 启动的是 `NapCatWinBootMain.exe`（当前生产路径下 `launcher()` 返回该启动器）。
2. `rememberProcess(child.pid)` 的 `parent` 是 **NapCat 启动器 PID**，不是 QQ 根进程 PID，也不是 NodeService PID。
3. `rememberProcess()` 的 PowerShell 过滤条件是 `Name='QQ.exe'` **且** `ParentProcessId -eq ${parent}`；它只找 **直接子进程**，不递归，不按命令行筛选，不检查端口，不检查监听状态。
4. `rows.find(...)` 只取返回数组中的第一个 `qq.exe`；没有排序、没有多候选决策、没有 createdTicks 与监听进程的关联校验。
5. 写入字段是 `{...root, qq:account()}`，即 `pid`、`createdTicks`、`exe`、`qq`。

### 3.3 当前进程树下会选中谁

当前 `NapCatWinBootMain.exe` 为 `23976`，其直接 QQ 子进程只有一个：

```text
23976 (NapCatWinBootMain.exe)
  └── 6084 (QQ.exe root)          <-- 直接子进程；rememberProcess 会选中
        ├── 21092 (QQ.exe NodeService)   <-- 后代；不会被直接子进程过滤命中
        ├── 22516 (QQ.exe GPU)
        └── 23468 (QQ.exe NetworkService)
```

因此如果 `rememberProcess(23976)` 在这个进程树上执行，`rows` 中唯一满足 `ParentProcessId -eq 23976` 的 QQ.exe 是 `6084`；假设记录为：

```json
{
  "pid": 6084,
  "createdTicks": "639320477020501880",
  "exe": "D:\\iT\\NapCat.52230.Shell\\QQ.exe",
  "qq": "3200*****84"
}
```

> 这是**源码 + 当前进程树推导的假设记录**。本次没有执行 `rememberProcess()`，也没有创建该 JSON 文件；不能用它冒充实际记录。

> 公开发布说明：上述 `qq` 已做脱敏处理（`3200*****84`）。记录函数使用 `account()` 填入当前账号，V4 要求 `record.qq` 与该账号相等；报告不在公开文本中展开完整账号。

补充时间关系：当前树中根进程 `6084` 创建于 `14:08:22.050`，NodeService `21092` 创建于 `14:08:24.093`；`startOnce()` 在 `spawn` 后等待 1800ms 就调用 `rememberProcess()`，按该树的时间大约在 `14:08:23.79` 左右，早于 NodeService 的创建时间。但这不是本报告的主要依据；主要依据是过滤条件本身只允许直接子进程，`21092` 无论如何都不是 `23976` 的直接子进程。

### 3.4 被选中的 QQ.exe 是直接子进程还是其他后代

**是直接子进程。** 选中的是 `23976` 的直接 QQ 子进程 `6084`；`21092` 是 `6084` 的后代，属于孙进程层级。`rememberProcess()` 没有“向上找父进程”“向下递归找 NodeService”“按端口找监听者”的逻辑。

## 4. V4 `verifyDesktopOneBotListenerProcess()` 的严格条件

### 4.1 记录读取与基础校验

`index.js` L5668–L5671：

```js
const recordPath = join(
  cfg.dataDir,
  'desktop-qq-process.json'
);
```

记录缺失时 L5676：

```js
throw Error('缺少NapCat启动进程记录，拒绝信任本机OneBot');
```

基础校验 L5678–L5689：

```js
const recordPid = Number(record?.pid);
const recordExe = String(record?.exe || '');
const recordTicks = String(record?.createdTicks || '');
if (
  String(record?.qq || '') !== account ||
  !Number.isSafeInteger(recordPid) ||
  recordPid <= 0 ||
  basename(recordExe).toLowerCase() !== 'qq.exe' ||
  !/^\d+$/.test(recordTicks)
) {
  throw Error('NapCat启动记录与当前QQ账号不匹配');
}
```

### 4.2 四项必须同时满足的严格条件

| 编号 | V4 要求 | 具体代码/行为 | 是否必须相等 |
|---:|---|---|---|
| 1 | `record.pid` 与 Listener PID 相等 | L5738：`Number(live?.listenerPid) !== recordPid` 时抛错 | **必须严格相等**，没有容差、没有“同 exe 即可”的替代路径 |
| 2 | `record.exe` 与实际监听进程路径相等 | L5685 要求 record 的 basename 为 `qq.exe`；L5733–L5736 用 `resolve(...).toLowerCase()` 比较；L5739 要求 live name 为 `qq.exe`；L5740 `!sameExecutable` 抛错 | **必须相等**（大小写不敏感、路径解析后比较） |
| 3 | `createdTicks` 相等 | L5741：`String(live?.createdTicks || '') !== recordTicks` 时抛错 | **必须严格相等**（字符串逐字比较） |
| 4 | 当前 TCP 连接必须属于同一个监听 PID | L5750–L5757 过滤 `row.pid === recordPid`，并要求 `localPort===port`、`remotePort===clientLocalPort`、`state='established'`、地址匹配；L5758 要求恰好 1 条 | **必须属于同一个 PID**；不是“属于任一 QQ.exe”即可 |

补充约束：

- L5693–L5699 先要求 `Get-NetTCPConnection -State Listen -LocalPort $port` 的 `OwningProcess` 去重后**恰好 1 个**，否则抛 `OneBot监听端口没有唯一进程归属`。
- L5700–L5707 读取服务端当前 Established 连接、Listener 的 `Name`、`ExecutablePath`、`CreationDate.ToUniversalTime().Ticks`。
- L5761–L5771 在核验结束时再次确认当前 WebSocket transport 没有变化；这不是额外的记录条件，但会阻止“核验期间换连接”。

### 4.3 一个容易误解的点

V4 并不要求 `record.pid` 等于 `NapCatWinBootMain.exe` 的 PID；它要求等于 **实际监听 OneBot 端口的那个进程** 的 PID。`rememberProcess()` 的输入 `child.pid`（启动器 PID）不是记录字段；记录里的 `record.pid` 是启动器的直接 QQ 子进程 `6084`，也不是 V4 要比较的启动器 PID。当前记录算法恰好记录的是启动器的直接 QQ 子进程，所以问题不是“启动器 PID 与记录 PID 不一致”，而是“记录 PID（6084）与监听 PID（预测 21092）不一致”。

## 5. 兼容性核对

### 5.1 对照表

| 检查项 | 假设记录（若 `rememberProcess` 执行） | 当前可实测 | 对 3000/3001 的结论 | 证据等级 |
|---|---|---|---|---|
| 记录文件存在 | 不存在；本次未执行 | `EXISTS=False` | V4 会先在 L5676 因缺记录拒绝 | 实际运行数据 |
| `record.pid` vs `listenerPid` | `6084` | 6099 的 listener 是 `21092` | 预测 3000/3001 listener 为 `21092` 时，`6084 != 21092`，失败 | 记录：源码+进程树；6099：实测；3000/3001：推断 |
| `record.exe` vs listener exe | `D:\iT\NapCat.52230.Shell\QQ.exe` | 6099 的 `21092` 也是同一路径 | 路径比较可通过；但 V4 还要求 name 为 `qq.exe`，这一项也满足 | 实测 + 源码 |
| `record.createdTicks` vs listener ticks | `639320477020501880` | 6099 的 `21092` 为 `639320477040937410` | 预测 OneBot listener 为 `21092` 时，两个 ticks 不等，失败 | 记录：源码+进程树；6099：实测；3000/3001：推断 |
| TCP 连接归属 | 记录 PID `6084` | 6099 当前没有 OneBot 连接；3000/3001 没有 Established | 预测 OneBot 连接属于 `21092` 时，`row.pid === 6084` 不成立，失败 | 源码 + 推断 |
| Listener 唯一性 | 记录算法不检查 | 6099 唯一为 `21092` | 3000/3001 为 `NO_LISTENER`，无法执行唯一性核对 | 实测 |
| 记录文件路径 | `D:\iT\dsh-home\im-bridge\desktop-qq-process.json` | 不存在 | V4 读取同一路径；缺失即拒绝 | 实测 + 源码 |

### 5.2 判定

- **exe 路径这一项可以通过**：`6084` 与 `21092` 的 `ExecutablePath` 都是 `D:\iT\NapCat.52230.Shell\QQ.exe`；V4 的 `sameExecutable` 会为 true。
- **PID 不通过**：假设记录 `6084`；按 6099 同源运行结构推断的 OneBot Listener 为 `21092`；`Number(live.listenerPid) !== recordPid` 直接抛错。
- **createdTicks 不通过**：`639320477020501880` 与 `639320477040937410` 不同；L5741 直接抛错。
- **TCP 归属不通过**：V4 要求 Established 行的 `OwningProcess` 等于 `recordPid`；如果服务端连接由 `21092` 持有，按 `6084` 过滤会得到 0 条，L5758 抛 `当前WebSocket连接无法唯一绑定到NapCat服务端进程`。
- **记录不存在是更早的失败点**：即使不看 PID/ticks，当前 V4 会先因 `desktop-qq-process.json` 缺失而在 L5676 拒绝。

### 5.3 关键限定

> 3000/3001 当前没有监听，因此**不能**把 `21092` 写成“3000/3001 的实测 Listener PID”。`21092` 的事实是“6099 的实测监听 PID”和“NapCat NodeService 进程”。把它用于 3000/3001 是**源码结构 + 同运行时证据支持的推断**，不是直接观测。

如果未来 3000/3001 的 Listener 恰好变成 `6084`，那么 PID 和 ticks 两项可能通过；但这将与 6099 由 `21092` 监听、OneBot 适配器在 `napcat.mjs` 内初始化的事实相矛盾。按当前实际结构，最合理的预期仍是 `21092`。这一点必须在登录完成、3000/3001 真正监听后重新采集确认。

## 6. 证据分级

### 6.1 已由实际运行数据证明的事实

1. `NapCatWinBootMain.exe` PID `23976`，创建 `2026-12-05T14:08:21.9916890+08:00`，ticks `639320477019916890`。
2. QQ 根进程 PID `6084`，父进程 `23976`，创建 `2026-12-05T14:08:22.0501880+08:00`，ticks `639320477020501880`，exe `D:\iT\NapCat.52230.Shell\QQ.exe`。
3. QQ NodeService PID `21092`，父进程 `6084`，创建 `2026-12-05T14:08:24.0937410+08:00`，ticks `639320477040937410`，exe 同上。
4. 另有 GPU `22516`、NetworkService `23468`，都是 `6084` 的子进程。
5. 6099 的唯一监听 PID 是 `21092`。
6. 3000 和 3001 均为 `NO_LISTENER`；3000/3001 没有 Established 连接。
7. 两个 `desktop-qq-process.json` 候选路径均不存在。
8. 生产文件大小、行数、SHA256 如第 2.5 节所示。

### 6.2 只能由源码证明的事实

1. `startOnce()` 的 `child` 是 `NapCatWinBootMain.exe`，`rememberProcess(child.pid)` 的 `parent` 是启动器 PID。
2. `rememberProcess()` 只匹配 `Name='QQ.exe'` 且 `ParentProcessId -eq parent` 的**直接子进程**；通过 `rows.find` 取第一个。
3. 按当前树，`parent=23976` 时唯一直接 QQ 子进程是 `6084`；`21092` 不会被选中。
4. 记录字段为 `pid`、`createdTicks`、`exe`、`qq`；记录路径由 `getDataDir()` + `desktop-qq-process.json` 组成。
5. V4 的四项严格条件：PID 相等、exe 路径相等、createdTicks 相等、TCP 连接属于同一 Listener PID。
6. V4 要求 Listener 唯一，并要求当前 WebSocket 的服务端 TCP 行恰好 1 条。
7. 记录缺失时 V4 在读取阶段就拒绝，不会进入 PID/ticks/TCP 比较。

### 6.3 3000/3001 未监听时仍无法确定的事项

1. **3000 和 3001 真正监听时的精确 PID**：当前无法直接观测；`21092` 只是基于 6099 和同一 `napcat.mjs` Node 运行时的推断。
2. **未来 3000/3001 是否会出现额外进程或端口复用**：当前没有监听，无法通过实际连接验证。
3. **实际 `desktop-qq-process.json` 的真实内容**：本次未执行 `rememberProcess()`，文件不存在；假设记录不是实际文件。
4. **登录完成后 QQ 是否新增直接 QQ 子进程**：当前 `23976` 只有一个直接 QQ 子进程 `6084`；登录后是否变化未验证。记录算法在启动阶段执行，通常早于登录完成，但这仍是时间窗口问题，不是当前实测结论。
5. **`21092` 是否在登录后保持同一 PID**：当前它是 NodeService；NapCat 若重启或重建 NodeService，PID 可能变化，必须在 3000/3001 监听时重新采集。

## 7. 只读复核命令

以下命令仅用于复核，不启动、不停止、不修改任何进程或文件：

```powershell
# 进程树与创建时间
Get-CimInstance Win32_Process |
  Where-Object { $_.Name -in @('NapCatWinBootMain.exe','QQ.exe') } |
  Select-Object ProcessId,ParentProcessId,Name,CreationDate,ExecutablePath,CommandLine |
  Sort-Object Name,ProcessId

# 端口监听
Get-NetTCPConnection -State Listen |
  Where-Object { $_.LocalPort -in 3000,3001,6099 } |
  Select-Object LocalAddress,LocalPort,OwningProcess,State

# 3000/3001 Established
Get-NetTCPConnection -State Established |
  Where-Object { $_.LocalPort -in 3000,3001 -or $_.RemotePort -in 3000,3001 } |
  Select-Object LocalAddress,LocalPort,RemoteAddress,RemotePort,OwningProcess,State

# 记录文件是否存在
Test-Path -LiteralPath 'D:\iT\dsh-home\im-bridge\desktop-qq-process.json'
Test-Path -LiteralPath 'D:\iT\dsh-im-bridge\desktop-qq-process.json'

# 源码指纹
Get-FileHash -LiteralPath 'D:\iT\dsh-im-bridge\desktop-napcat.js' -Algorithm SHA256
Get-FileHash -LiteralPath 'D:\iT\dsh-im-bridge\index.js' -Algorithm SHA256
```

**没有执行** `rememberProcess()`，**没有执行**任何 `launch()` / `startOnce()`，**没有连接** OneBot，**没有发送**消息或调用 API。

## 8. 限制与声明

- 本次为只读取证；未扫码、未登录、未连接 OneBot、未发送消息、未调用 OneBot API。
- 未修改生产源码、配置、记忆或进程记录。
- 未重启、停止或启动任何服务或进程。
- 未创建 `desktop-qq-process.json`；报告中的假设记录是推导值，不是实际文件内容。
- 3000/3001 当前未监听，因此其未来 Listener PID 属于未实测事项；`21092` 只能作为 6099 的实测监听 PID 和同运行时强证据。
- 结论仅针对本次取证时点的生产源码和进程结构；登录完成、OneBot 初始化后应重新采集后再下最终运行态结论。

## 9. 大白话总结

现有 `rememberProcess()` 记的是启动器直接拉起的 QQ 主进程，也就是 `6084`；V4 要的是实际开 3001 的那个监听进程。按现在 6099 的实际表现，这个监听进程是 QQ 的 NodeService `21092`——它和 `6084` 是两个进程，创建时间也不同。exe 路径虽然一样，都是 `D:\iT\NapCat.52230.Shell\QQ.exe`，但 V4 不是只看路径，PID、创建 ticks、TCP 连接归属都要对得上，所以现有记录过不了。

另外，现在 `desktop-qq-process.json` 根本不存在；就算 `desktop-napcat.js` 正常生成，按当前结构也会记成 `6084`，仍然对不上 `21092`。3000/3001 现在都没开，不能把 `21092` 说成它们已经实测到的 PID；等登录后 3000/3001 真正监听了，还要再采一次，但“记录的是根进程、V4 要的是监听子进程”这个结构性问题已经很清楚。

## 附录 A：V4 `verifyDesktopOneBotListenerProcess()` 完整函数（原文 L5621–L5782）

```js
  function verifyDesktopOneBotListenerProcess(expectedUin, client) {
    if (!isDesktop) return null;
    const account = String(expectedUin || '').trim();
    if (!/^\d{5,12}$/.test(account)) {
      throw Error('无法确定需要核验的本机QQ账号');
    }
    let endpoint;
    try {
      endpoint = new URL(cfg.wsUrl);
    } catch {
      throw Error('本机OneBot地址无效');
    }
    if (
      !['ws:', 'wss:'].includes(endpoint.protocol) ||
      !isLocalOneBotUrl()
    ) {
      throw Error('拒绝核验非本机OneBot连接');
    }
    const port = Number(endpoint.port) ||
      (endpoint.protocol === 'wss:' ? 443 : 80);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw Error('OneBot监听端口无效');
    }
    // 必须核验当前这条 WebSocket 的真实 TCP 连接。
    const transport = client?.socket;
    if (
      !client?.ready ||
      !transport ||
      transport.destroyed ||
      transport.connecting
    ) {
      throw Error('当前OneBot WebSocket底层连接不可用');
    }
    const clientLocalAddress = normalizedIpAddress(transport.localAddress);
    const clientRemoteAddress = normalizedIpAddress(transport.remoteAddress);
    const clientLocalPort = Number(transport.localPort);
    const clientRemotePort = Number(transport.remotePort);
    if (
      !isLoopbackIpAddress(clientLocalAddress) ||
      !isLoopbackIpAddress(clientRemoteAddress) ||
      !Number.isInteger(clientLocalPort) ||
      clientLocalPort < 1 ||
      clientLocalPort > 65535 ||
      clientRemotePort !== port
    ) {
      throw Error('当前WebSocket TCP端点不符合本机OneBot连接');
    }
    const recordPath = join(
      cfg.dataDir,
      'desktop-qq-process.json'
    );
    let record;
    try {
      record = JSON.parse(readFileSync(recordPath, 'utf8'));
    } catch {
      throw Error('缺少NapCat启动进程记录，拒绝信任本机OneBot');
    }
    const recordPid = Number(record?.pid);
    const recordExe = String(record?.exe || '');
    const recordTicks = String(record?.createdTicks || '');
    if (
      String(record?.qq || '') !== account ||
      !Number.isSafeInteger(recordPid) ||
      recordPid <= 0 ||
      basename(recordExe).toLowerCase() !== 'qq.exe' ||
      !/^\d+$/.test(recordTicks)
    ) {
      throw Error('NapCat启动记录与当前QQ账号不匹配');
    }
    // 同时读取监听者和当前 TCP 连接在服务端一侧的归属。
    // Windows 服务端连接的 localPort 是 OneBot 端口，
    // remotePort 是当前 DSH WebSocket 客户端的临时端口。
    const script = [
      "$ErrorActionPreference='Stop'",
      `$port=${port}`,
      `$clientPort=${clientLocalPort}`,
      "$listeners=@(Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction Stop | Select-Object -ExpandProperty OwningProcess -Unique)",
      "if($listeners.Count -ne 1){throw 'OneBot监听端口没有唯一进程归属'}",
      "$listenerPid=[int]$listeners[0]",
      "$rows=@(Get-NetTCPConnection -State Established -LocalPort $port -RemotePort $clientPort -ErrorAction Stop | Select-Object OwningProcess,LocalAddress,LocalPort,RemoteAddress,RemotePort,State)",
      "if($rows.Count -lt 1){throw '没有找到当前WebSocket对应的服务端TCP连接'}",
      "$proc=Get-CimInstance -ClassName Win32_Process -Filter \"ProcessId = $listenerPid\" -ErrorAction Stop",
      "if($null -eq $proc -or $null -eq $proc.CreationDate){throw '无法读取OneBot监听进程'}",
      "$createdTicks=$proc.CreationDate.ToUniversalTime().Ticks.ToString()",
      "$connections=@($rows | ForEach-Object { [pscustomobject]@{pid=[int]$_.OwningProcess;localAddress=[string]$_.LocalAddress;localPort=[int]$_.LocalPort;remoteAddress=[string]$_.RemoteAddress;remotePort=[int]$_.RemotePort;state=[string]$_.State} })",
      "[pscustomobject]@{listenerPid=$listenerPid;name=[string]$proc.Name;exe=[string]$proc.ExecutablePath;createdTicks=$createdTicks;connections=$connections}|ConvertTo-Json -Depth 4 -Compress"
    ].join(';');
    const result = spawnSync(
      'powershell.exe',
      [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        script
      ],
      {
        windowsHide: true,
        encoding: 'utf8',
        timeout: 10000
      }
    );
    if (result.error || result.status !== 0) {
      throw Error('无法读取OneBot监听进程或当前TCP连接归属');
    }
    let live;
    try {
      live = JSON.parse(String(result.stdout || '').trim());
    } catch {
      throw Error('OneBot进程及TCP连接信息无效');
    }
    const liveExe = String(live?.exe || '');
    const sameExecutable =
      liveExe !== '' &&
      resolve(liveExe).toLowerCase() ===
      resolve(recordExe).toLowerCase();
    if (
      Number(live?.listenerPid) !== recordPid ||
      String(live?.name || '').toLowerCase() !== 'qq.exe' ||
      !sameExecutable ||
      String(live?.createdTicks || '') !== recordTicks
    ) {
      throw Error('OneBot监听进程与NapCat启动记录不一致');
    }
    const rows = Array.isArray(live?.connections)
      ? live.connections
      : live?.connections
        ? [live.connections]
        : [];
    const matchingConnections = rows.filter(row =>
      Number(row?.pid) === recordPid &&
      Number(row?.localPort) === port &&
      Number(row?.remotePort) === clientLocalPort &&
      String(row?.state || '').toLowerCase() === 'established' &&
      normalizedIpAddress(row?.localAddress) === clientRemoteAddress &&
      normalizedIpAddress(row?.remoteAddress) === clientLocalAddress
    );
    if (matchingConnections.length !== 1) {
      throw Error('当前WebSocket连接无法唯一绑定到NapCat服务端进程');
    }
    if (
      !client?.ready ||
      client.socket !== transport ||
      transport.destroyed ||
      Number(transport.localPort) !== clientLocalPort ||
      Number(transport.remotePort) !== clientRemotePort ||
      normalizedIpAddress(transport.localAddress) !== clientLocalAddress ||
      normalizedIpAddress(transport.remoteAddress) !== clientRemoteAddress
    ) {
      throw Error('身份核验期间当前WebSocket连接发生变化');
    }
    return {
      pid: recordPid,
      exe: resolve(recordExe).toLowerCase(),
      createdTicks: recordTicks,
      account,
      clientLocalAddress,
      clientLocalPort,
      clientRemoteAddress,
      clientRemotePort
    };
  }
```


## 附录 B：证据文件索引

以下文件均位于 `D:\iT\ONEBOT_LISTENER_PID_COMPAT_20261205`：

| 文件 | 内容 |
|---|---|
| `evidence/runtime_snapshot.txt` | 取证时点的进程、QQ 父链、3000/3001/6099/8787 监听、Established、记录候选路径、生产源码哈希 |
| `evidence/record_projection.txt` | 基于源码和当前进程树的假设记录及 V4 对照；明确标注未执行 `rememberProcess()` |
| `evidence/desktop_napcat_functions.txt` | `desktop-napcat.js` L21–L23、L35–L48 原文；含完整 `rememberProcess()` |
| `evidence/index_verify_function.txt` | `index.js` L5621–L5782 原文；完整 V4 验证函数 |
| `evidence/napcat_onebot_source_excerpt.txt` | `napcat.mjs` 中 `InitOneBot()`、HTTP Server、WebSocket Server 的精确行号摘录 |
| `evidence/data_dir_resolution.txt` | `DSH_HOME`、`settings.json`、L303/L864 与记录路径解析 |
| `evidence/source_hashes.txt` | 生产源码的大小、行数、SHA256 |
| `evidence/security_scan.txt` | 本地密钥/凭据/完整账号模式扫描记录；结果为 0 命中 |
| `evidence/desktop-napcat.js` | 生产 `desktop-napcat.js` 完整副本（7,764 B） |

`index.js` 的完整 V4 函数原文已在上方附录 A 完整列出，并另存为 `evidence/index_verify_function.txt`；未在仓库中复制 993,682 B 的整份 `index.js`，其生产 SHA256 已记录。

文件级 SHA256 见同目录 `SHA256SUMS.txt`。

**报告结束。** 本报告为只读核查记录；未执行 `rememberProcess()`，未创建进程记录，未修改任何生产源码或配置，未启停服务，未连接 OneBot。
