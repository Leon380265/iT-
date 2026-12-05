# 身份与白名单源码映射（修复前只读）

- 生产源码：`D:\iT\dsh-im-bridge`
- 生产入口：`index.js`，993,682 bytes，SHA256 `24AFE88AF7685C12DC04A7A653D75801DD5BF3D4A5D16AC74FFB61B0DE047679`
- 生产包版本：`dsh-im-bridge@1.59.1`
- 本文件只做源码证据链和设计比较，不提供补丁代码，不替代龙娘的方案决定。

## 0. 证据口径

- “源码事实”均来自本包 `source/` 下的逐字节副本；行号以该副本为准。
- “运行态事实”来自第二轮 `D:\iT\NAPCAT_POST_LOGIN_AUDIT_20261205`，本轮没有重新扫码、没有重新核验端口、没有重启服务。
- 标记“推断”的句子是源码行为推导，不是运行态观测。
- 账号、群号、token 均不在本文件中给出完整值。

## 1. `loginClient` 初始化顺序

### 1.1 关键顺序表

| 顺序 | 位置 | 动作 | 结果 |
|---|---|---|---|
| 1 | `index.js L301-L337` | `normalizeConfig(raw)` 归一化配置 | `cfg.napcat.dir = str(config.napcat?.dir, platform.napcatDir)`（L330-L334） |
| 2 | `device-platform.js L9-L13` | 平台默认值 | `platform.napcatDir = join(homedir(),'NapCat')`，Windows 下即 `C:\Users\Administrator\NapCat`（L11） |
| 3 | `index.js L9501-L9502` | 构造登录客户端 | `createNapCatLoginClient({ napcatDir: cfg.napcat.dir, workDir: process.env.NAPCAT_WORKDIR || cfg.napcat.dir })` |
| 4 | `napcat-login-client.js L77-L84` | 构造函数解构参数 | `workDir` 被作为**字符串值**捕获；`load()` 每次执行 `join(workDir,'config','webui.json')`，读不到就抛 `WEBUI_CONFIG` |
| 5 | `index.js L12573-L12582` | 构造设备配置 | `deviceProfiles = createDeviceProfiles({...})`，此时才创建 |
| 6 | `device-profiles.js L34-L45` | `load()` 读取 `runtime-desktop.json` | L39 读取配置；L43 若本机 desktop profile 已配置，调用 `options.apply(effective(...), {startup:true})` |
| 7 | `device-profiles.js L76` | 构造末尾执行 `load()` | 所以 `apply()` 发生在 `createDeviceProfiles()` 返回之前 |
| 8 | `index.js L12576-L12580` | `apply` 回调 | L12578 执行 `cfg.wsUrl=...; cfg.accessToken=...; cfg.napcat.dir=profile.napcatDir; cfg.napcat.launcher=...` |

结论：`loginClient` 在第 3 步捕获的是默认目录；第 8 步修改的是 `cfg.napcat.dir`，不会回写已经构造好的 `workDir`。`loginClient` 没有 `setWorkDir` 或惰性读取接口，所以不会自愈。

### 1.2 直接证据

`napcat-login-client.js`：

- L77：`createNapCatLoginClient({ napcatDir, workDir = napcatDir, ... })`
- L78：`if (!napcatDir || !workDir) throw new TypeError('napcatDir is required');`
- L81-L84：

```text
const load = () => {
  let settings;
  try { settings = JSON.parse(String(readFile(join(workDir, 'config', 'webui.json'), 'utf8'))); }
  catch { throw error('WEBUI_CONFIG', '无法读取本机 NapCat WebUI 配置，请检查安装目录。'); }
```

`workDir` 是闭包变量；后续没有任何重新赋值点。`napcatDir` 只用于入口校验，真正读取文件的是 `workDir`。

`device-profiles.js`：

- L21：`export function createDeviceProfiles(options){`
- L34-L45：`function load(){ ... if(state.profiles[own].configured!==false) options.apply(effective(state.profiles[own]),{startup:true}); lastEffective=native(); }`
- L76：`load();` 位于 `return` 之前。

`index.js`：

- L9501：`const loginClient = createNapCatLoginClient({ napcatDir: cfg.napcat.dir, workDir: process.env.NAPCAT_WORKDIR || cfg.napcat.dir });`
- L12573-L12582：`deviceProfiles=createDeviceProfiles({...})`，`apply` 内 L12578 修改 `cfg.napcat.dir`。

### 1.3 为什么当前运行态表现为 `WEBUI_CONFIG`

- 默认目录 `C:\Users\Administrator\NapCat` 不存在；该目录下也没有 `config\webui.json`。
- 实际目录 `D:\iT\NapCat.52230.Shell` 存在；`config\webui.json` 存在、可读、格式有效。
- `loginClient.load()` 读到的是 `join('C:\Users\Administrator\NapCat','config','webui.json')`，文件不存在，进入 `catch`，抛出 `WEBUI_CONFIG`。
- 第二轮受控对比已经验证：同一份 `napcat-login-client.js`，以默认目录构造得到 `WEBUI_CONFIG`；以实际目录构造得到 `isLogin=true`、`loginPhase=ready`。本轮不重复运行该对比，直接复用第二轮 `08_CONFIG_PATH_AUDIT.md`。

### 1.4 影响面

| 使用点 | 位置 | 是否受旧目录影响 |
|---|---|---|
| V4 第一层 `loginClient.getStatus()` | `index.js L5900` | 是 |
| V4 第二层 `loginClient.getLoginInfo()` | `index.js L5909` | 是 |
| `readLoginState()` | `index.js L9521`、L9523 | 是；扫码/状态页也读不到 |
| `local-login.js` 的扫码/快捷登录 | `local-login.js L17`、L20 | 是；`client` 由同一 `loginClient` 注入 |
| `qrFileInfo()` | `index.js L9508-L9509` | 否；它直接读 `process.env.NAPCAT_WORKDIR || cfg.napcat.dir`，会看到新目录 |
| `localOneBotBinding()` | `index.js L5791-L5794` | 否；调用时读当前 `cfg.napcat.dir` |

这形成一个不一致状态：状态页/二维码文件路径已经使用新目录，但真正查询 WebUI 的 `loginClient` 仍使用旧目录。因此“状态页看起来知道目录正确，V4 却读不到配置”并不矛盾。

### 1.5 可选的修复方向（仅供龙娘决定，不是补丁）

| 方向 | 做法 | 优点 | 风险/代价 |
|---|---|---|---|
| A. 延后构造 | 把 `loginClient` 构造移到 `deviceProfiles` 创建并 `load()` 之后 | 顺序最直观；`workDir` 一次正确 | 要确认 L9501-L12573 之间没有在构造期调用 `loginClient` 的代码；端点闭包引用需调整 |
| B. 惰性读取 | 让 `createNapCatLoginClient` 接受 `workDir` 为函数，`load()` 每次解析当前 `cfg.napcat.dir` | 设备配置热切换也能生效 | 改动公共接口；测试需覆盖函数/字符串两种形式；凭据缓存需在目录变化时失效 |
| C. 显式重绑 | `deviceProfiles.apply()` 后调用 `loginClient.setWorkDir(...)`/`rebind()` | 改动局部 | 当前没有该方法；必须清理 `cached`/`pending`，否则旧 token 缓存可能串目录 |
| D. 只改调用参数 | 在 L9501 直接读设备 profile 文件 | 改动小 | 绕过 `deviceProfiles` 的 `effective()`、`%USERPROFILE%` 展开、token 继承等逻辑；不推荐作为唯一方案 |

无论选哪个方向，验收至少要保证：

- `loginClient` 实际读取的 `webui.json` 路径与 `/im-bridge/login` 返回的 `dir`、`cfg.napcat.dir` 一致。
- 设备配置热切换后，旧目录的 token/credential 缓存不能继续使用。
- `NAPCAT_WORKDIR` 的优先级要明确；当前 launcher 与 `napcat.bat` 都没有设置它，第二轮也未直接枚举 PID 1492 的环境块，所以不能把“环境变量一定为空”写成绝对事实。
- 不应通过降低 V4 条件、注入测试 WebSocket 或伪造 `desktop-qq-process.json` 来绕过。

## 2. 真实 3001 监听 PID 的身份记录

### 2.1 V4 当前要求什么

`verifyDesktopOneBotListenerProcess(expectedUin, client)` 在 `index.js L5621-L5782`。关键步骤：

| 步骤 | 行号 | 要求 |
|---|---|---|
| 账号格式 | L5623-L5626 | `expectedUin` 必须是 5-12 位数字 |
| 本机地址 | L5627-L5643 | `cfg.wsUrl` 必须是本机 loopback，端口合法 |
| 当前 WS 传输 | L5644-L5653 | `client.ready`、`client.socket` 存在、未 destroyed、未 connecting |
| 客户端四元组 | L5654-L5667 | 客户端 local/remote 地址均为 loopback；`clientRemotePort === 3001` |
| 记录路径 | L5668-L5671 | `join(cfg.dataDir,'desktop-qq-process.json')` |
| 记录解析 | L5672-L5677 | 读不到/JSON 失败 -> `缺少NapCat启动进程记录，拒绝信任本机OneBot` |
| 记录字段 | L5678-L5689 | `record.qq === account`；`pid` 为正安全整数；`basename(exe)==='qq.exe'`；`createdTicks` 为纯数字 |
| 监听者查询 | L5693-L5707 | `Get-NetTCPConnection -State Listen -LocalPort 3001`，唯一 `OwningProcess`；同时查 `Established -LocalPort 3001 -RemotePort clientLocalPort` |
| 监听者进程 | L5702-L5706 | `Win32_Process` 读取 `Name`、`ExecutablePath`、`CreationDate` |
| PID/路径/ticks 比对 | L5737-L5743 | `live.listenerPid === record.pid`；`live.name === 'qq.exe'`；`resolve(live.exe) === resolve(record.exe)`；`live.createdTicks === record.createdTicks` |
| TCP 四元组绑定 | L5750-L5759 | 服务端行必须 `pid===recordPid`、`localPort===3001`、`remotePort===clientLocalPort`、`established`、地址互换匹配；且匹配行恰好 1 条 |
| 终检 | L5761-L5771 | 查询结束后 `client.socket` 仍同一对象，四元组未变 |

`verifySocketIdentity()` 的层级在 `index.js L5896-L5977`：

1. L5900：`loginClient.getStatus()`；
2. L5909：`loginClient.getLoginInfo()`；
3. L5915-L5923：配置账号/已核验账号一致性；
4. L5926-L5927：`verifyDesktopOneBotListenerProcess(localUin, client)`；
5. L5929-L5933：OneBot `get_login_info`；
6. L5941-L5942：再查一次监听进程；
7. L5971-L5974：写入 `verifiedLocalAccountId`、`lastSelfId`、`verifiedOneBotSocket`。

### 2.2 当前写入器记录什么

`desktop-napcat.js`：

- L23：`recordFile = path.join(options.getDataDir(),'desktop-qq-process.json')`
- L25：`account()` 从 `options.getAccount()` 取账号，必须是 5-12 位数字；否则抛 `无法确定当前机器人账号`
- L35-L42：`startOnce()` 先算 `dir`、`qq`、`file`；L37 生成 `desktopLaunchPlan`；L39 `launch(plan.file, plan.args, ...)`；L41 `child.unref(); rememberProcess(child.pid); hideConsoles();`
- L44-L48：`rememberProcess(parent)` 只查询 `Name='QQ.exe'` 且 `ParentProcessId -eq parent` 的**直接子进程**；取第一个 `basename(exe)==='qq.exe'` 的 `root`，写入 `{pid, createdTicks, exe, qq}`。

`desktopLaunchPlan()`：

- L12-L14：如果 `file` 是 `NapCatWinBootMain.exe`，返回 `file=NapCatWinBootMain.exe`，参数带 QQ 路径、hook、`-q <qq>`。
- L16：如果 `file` 是 `.bat/.cmd`，返回 `file='cmd.exe'`，参数是 `""<bat>" -q <qq> < nul"`。
- 当前 `runtime-desktop.json` 的 `launcher` 是 `D:\iT\NapCat.52230.Shell\napcat.bat`，所以走 L16，`child.pid` 是 `cmd.exe` 的 PID，不是 `NapCatWinBootMain.exe`。

### 2.3 进程模型冲突

第二轮已固定的进程树（本轮不重新采集）：

```text
NapCatWinBootMain.exe 25156
└─ QQ.exe 2116                 <-- 启动器的直接 QQ 子进程
   ├─ QQ.exe 16172
   ├─ QQ.exe 17568
   └─ QQ.exe 24680             <-- 3000/3001/6099 的实际监听者
```

当前 3001 的唯一监听 PID 是 `24680`，记录文件不存在。把“写入器会写什么”按三种启动方式展开：

| 启动方式 | `rememberProcess(parent)` 的 parent | 会记录谁 | 能否满足 V4 |
|---|---|---|---|
| 一键启动器 `launcher.ps1` 直启 `NapCatWinBootMain.exe` | launcher 没有调用 `rememberProcess` | 不写记录 | 否：缺记录 |
| bridge 自启，当前 profile 的 `napcat.bat` | `cmd.exe` 的 PID | 直接子进程不是 `QQ.exe`，通常不写 | 否：缺记录 |
| bridge 自启，强制 native `NapCatWinBootMain.exe` | `NapCatWinBootMain.exe` 的 PID | 直接子进程 `QQ.exe 2116`（QQ 根） | 否：`2116 !== 24680` |
| 手工 `napcat.bat` 启动 | 没有 bridge 写入 | 不写记录 | 否：缺记录 |

因此存在三个独立问题，而不是一个：

1. **记录缺失**：一键启动器和手工启动根本不经过 `rememberProcess`。
2. **记录对象错误**：即使走 bridge 自启，写入器记录的是启动器直接子进程（QQ 根），V4 要求的是 3001 监听者（QQ NodeService）。
3. **账号时序**：`desktop-napcat.js L25` 和 `localLoginAccount()`（`index.js L5606-L5617`）在未核验时要求账号；`settings.autoStart` 为 true 时 `index.js L12625` 直接调用 `localNapCat.start()`，没有 await/记录/连接的顺序控制。当前 `autoStart=false` 避开了这条路径，但设计不能假设它永远为 false。

补充：`desktop-napcat.js L41` 的 `rememberProcess(child.pid)` 没有 `await`；虽然 `rememberProcess` 内部是同步 `spawnSync`，但 `child.pid` 对应的进程树在 `spawn` 事件后可能尚未稳定。设计 A 不能只依赖“spawn 后立刻查直接子进程”，必须等待目标端口就绪后再记录。

### 2.4 A/B 方案比较

#### A. 受控启动时记录真实 3001 监听 PID

思路：启动流程等到 3001 进入 LISTEN 后，由唯一的受控记录器查询 `Get-NetTCPConnection -LocalPort 3001 -State Listen` 的 `OwningProcess`，再查 `Win32_Process` 的 `Name/ExecutablePath/CreationDate`，把**真实监听 PID**写入记录；bridge 连接前读取该记录。

| 维度 | 评价 |
|---|---|
| 与现有 V4 兼容 | 高；V4 已经按“记录 PID = listener PID”校验，A 只是让写入器写对对象 |
| 一键启动器 | 可行；`launcher.ps1 L351-L355` 已经在等 `readyPorts`，可在 3001 就绪后调用记录器，再把控制权交给 DSH |
| bridge 自启 | 可行但需要改顺序：`start()` 后等待 3001，再记录，再 `connectSocket()`；当前 `index.js L12625-L12626` 是“启动调用后立刻连接” |
| 手工启动 | 无记录 -> fail closed；需要额外 recorder 或 B 兜底，否则用户体验差 |
| 账号来源 | launcher 的 `launcher.json` 有账号参数（本包已脱敏）；bridge 自启需要 `cfg.napcat.qq` 或已核验账号；不能依赖尚未修好的 `loginClient` |
| PID 复用 | `createdTicks` 可以防；旧记录在新进程上 ticks 不匹配 -> fail closed |
| 多实例 | 单个 `desktop-qq-process.json` 会互相覆盖；需要 per-account 文件或数组，并按账号+端口选择 |
| 重启 | NapCat 每次重启必须重写；bridge 重启但 NapCat 未重启时可复用；旧记录不能自动信任 |
| 竞态 | 记录写入与 listener 变化之间可能不一致；bridge 端仍应重新校验 PID/ticks/TCP |
| 安全边界 | 记录文件可被同用户改写；ACL/启动器签名只能提高门槛，不能把记录本身当唯一信任根 |
| 复杂度 | 中；需要 launcher 与 bridge 共用同一 recorder，避免两套实现 |

A 的最小正确形态不是“启动后写一个 PID”，而是：

- 等到目标端口唯一 LISTEN；
- 记录真实 `OwningProcess`，不是启动器 PID/QQ 根 PID；
- 校验 `Name=QQ.exe`、`ExecutablePath` 在 NapCat 目录下、`CreationDate` 晚于本次启动；
- 写入 `schemaVersion`、`qq`、`port`、`pid`、`createdTicks`、`exe`、`recordedAt`、`launchId`；
- 原子写、权限最小化；
- bridge 读取后仍做 PID/ticks/TCP 复核；
- 记录缺失/不唯一/账号不符一律 fail closed，不自动 adopt。

#### B. 运行时基于当前实例联合核验

思路：不依赖持久记录，直接在每次 `onOpen` 时用当前 WebSocket 的 TCP 四元组、3001 的唯一 LISTEN PID、`Win32_Process` 的 exe/ticks/父进程链、以及 NapCat/OneBot 账号做联合核验。

| 维度 | 评价 |
|---|---|
| 与现有 V4 兼容 | 需要改 V4：当前 L5672-L5688 强制要求记录；B 要移除/放宽记录门，改为运行时证据 |
| 一键启动器 | 不需要 launcher 配合；只要 NapCat 进程树可读 |
| bridge 自启 | 不需要等待记录；但仍需要 `localNapCat.start()` 的账号前置条件 |
| 手工启动 | 可覆盖；只要进程树有可锚定的 NapCat 根 |
| 账号来源 | 从 `loginClient.getLoginInfo()` 取 localUin；但仍需先修 `loginClient` 路径，否则第一层仍失败 |
| PID 复用 | 查询时取 `CreationDate`，查询后终检 transport；比持久记录更抗旧记录 |
| 多实例 | 按端口 + 当前 WS 四元组选 listener；比单文件记录稳 |
| 重启 | 每次重连重新核验；无旧记录问题 |
| 竞态 | 需要“查询前/查询后”双检；当前 V4 已有 listenerBefore/After，可复用思路 |
| 安全边界 | 仍可被同用户伪造进程树/路径；但比可改写的 JSON 记录更难，且不依赖持久状态 |
| 复杂度 | 高；要处理父进程链、NodeService 角色、命令行走样、权限失败 |
| 可测试性 | 需要注入进程/端口快照；可用 fake PowerShell 输出做离线矩阵 |

B 的核验链建议至少包含：

1. 当前 `client.socket` 的 local/remote 地址与端口；
2. `Get-NetTCPConnection -State Listen -LocalPort 3001` 唯一 PID；
3. `Get-NetTCPConnection -State Established -LocalPort 3001 -RemotePort clientLocalPort` 唯一匹配行；
4. `Win32_Process` 的 `Name=QQ.exe`、`ExecutablePath` 在配置的 NapCat 目录下、`CreationDate`；
5. 从 listener PID 向上追溯父进程，至少能到达 `NapCatWinBootMain.exe` 或一个带账号参数的 QQ 根；
6. `get_login_info.user_id === loginClient.getLoginInfo().uin`；
7. 查询结束后再次确认 listener PID/ticks 与 TCP 四元组未变。

B 的难点是“父进程链”不是稳定契约：当前是 `QQ 2116 -> NodeService 24680`，但 QQ/NapCat 升级可能改变进程层级或 `NodeService` 的命令行。设计要求应把“父进程链”作为**加分证据**，把“listener PID + exe + ticks + TCP 四元组 + 账号”作为硬条件；如果父进程链无法锚定，应明确 fail closed 还是降级告警，由龙娘决定。

#### 推荐方向

建议 **B 为主、A 为辅**：

- B 负责真正的信任判断：当前连接、当前 listener、当前进程、当前账号，避免旧记录/多实例/PID 复用问题。
- A 作为可观测性和快速失败：启动器在 3001 就绪后写真实 listener 记录，供面板展示、审计和桥接启动前预检；但 bridge 不应只信这条记录。
- 如果龙娘决定保留 A 作为硬门，则 A 必须满足“写真实 listener、启动前写入、per-account、原子写、ticks 校验、bridge 复核”全部条件；否则 A 只是把当前的错误记录模型换个位置。

### 2.5 共同验收条件（A/B 都适用）

- 记录/核验的对象必须是 **3001 的唯一 LISTEN PID**，不是 `NapCatWinBootMain.exe`、不是 QQ 根、不是 `cmd.exe`。
- `record.pid`、`record.createdTicks`、`record.exe`、`record.qq` 必须与实时查询一致。
- 当前 WebSocket 的服务端 TCP 行必须唯一匹配 `localPort=3001`、`remotePort=clientLocalPort`、地址互换、`State=Established`。
- 监听进程必须是 `QQ.exe`，路径必须在配置的 NapCat 目录下，创建时间必须晚于本次启动。
- 记录缺失、JSON 损坏、字段缺失、多个 listener、多个匹配连接、账号不符、PID 复用，全部 fail closed。
- 不能在验证失败时自动写一条“看起来正确”的记录；不能通过测试 WebSocket、假 OneBot 或降低 V4 条件绕过。
- 一键启动器、bridge 自启、手工启动三条路径必须分别有明确行为；不能只覆盖其中一条。

## 3. `allowUsers/allowGroups` 的来源、合并与拒绝

### 3.1 来源

| 来源 | 位置 | 当前值 | 作用 |
|---|---|---|---|
| 插件默认配置 `cordis.patch.yml` | `source/CORDIS_PATCH_CURRENT.yml` | `allowUsers: []`、`allowGroups: []`、`groupRequireAt: true` | 首次启动/无 settings 时的基线 |
| `normalizeConfig()` | `index.js L301-L337` | `cfg.allowUsers`、`cfg.allowGroups` 均为空数组 | 把配置转成运行时数组 |
| `settings.json` 的 `whitelist` | `D:\iT\dsh-home\im-bridge\settings.json` | **2 个有效用户** | 持久化私聊白名单 |
| `settings.json` 的 `groups` | 同上 | **0 个** | 持久化群白名单 |
| `settings.json` 的 `disabledUsers` | 同上 | **0 个** | 从私聊有效名单中剔除 |
| `settings.json` 的 `disabledGroups` | 同上 | **0 个** | 从群有效名单中剔除 |
| `settings.json` 的 `owners` | 同上 | **1 个**，且在 `whitelist` 内 | 号主权限，不是白名单本身 |

`readSettings()` 的默认与解析：

- L1858：`whitelist: [...cfg.allowUsers]`
- L1859：`groups: []`
- L1957-L1958：`disabledUsers: []`、`disabledGroups: []`
- L1992：`whitelist: Array.isArray(parsed.whitelist) ? parsed.whitelist.map(String) : [...cfg.allowUsers]`
- L2096：`groups: Array.isArray(parsed.groups) ? parsed.groups.map(String) : []`

### 3.2 合并顺序

#### 私聊

1. 如果 `settings.json` 不存在/不可解析：`settings.whitelist = [...cfg.allowUsers]`（L1858）。
2. 如果 `settings.json` 存在且 `whitelist` 是数组：**直接使用该数组**（L1992），即使它是空数组；不会回退到 `cfg.allowUsers`。
3. `effectiveUsers()`（L2184-L2186）调用 `contact-policy.js` 的 `allowedPrivateUsers(settings)`：
   - `ids()` 去重、转字符串、只保留 5-20 位数字（L1）；
   - 从 `settings.whitelist` 中剔除 `settings.disabledUsers`（L2-L4）。
4. 面板写入 `patch.whitelist` 时调用 `setPrivateWhitelist(values)`（L9660-L9662、L2178-L2182）：
   - 旧集合中不在新集合的 ID 加入 `disabledUsers`；
   - 新集合中新增的 ID 从 `disabledUsers` 移除；
   - `settings.whitelist = next`。
5. `settings.whitelist` 是“曾经允许过的集合 + disabled 差集”的持久化形式；`effectiveUsers()` 才是最终可对话集合。

**重要不一致**：L2183 注释写“面板列表非空时才覆盖配置文件”，但实际 `effectiveUsers()` 没有“非空才回退”的逻辑；如果 `settings.json` 的 `whitelist` 是 `[]`，`effectiveUsers()` 就是 `[]`，即使 `cfg.allowUsers` 非空。只有 `settings.json` 缺少 `whitelist` 字段/读取失败时才走 L1858 的配置基线。这个行为需要龙娘确认是“故意的空名单”还是“空名单应回退”。

#### 群聊

1. `configuredGroups()`（L2197-L2199）：`settings.groups.length > 0 ? settings.groups : cfg.allowGroups`。
2. `effectiveGroups()`（L2200）：从 `configuredGroups()` 中剔除 `settings.disabledGroups`。
3. 面板写入 `patch.groups`（L9967-L9968）：直接 `settings.groups = patch.groups...`，**不会**把被移除的群加入 `disabledGroups`。
4. `patch.disabledGroups`（L9819-L9823）单独维护停用群，并调用 `stopGroupWork()`。

**群聊的回落风险**：如果 `cfg.allowGroups` 非空，面板把 `settings.groups` 从 `[G]` 改成 `[]`，`configuredGroups()` 会回落到 `cfg.allowGroups`，`G` 可能重新变为允许；除非同时把 `G` 加入 `disabledGroups`。当前 `cfg.allowGroups` 为空，所以这个风险没有在当前生效值上触发，但设计必须明确。

### 3.3 当前生效值（脱敏）

| 项 | 值 | 说明 |
|---|---|---|
| `cfg.allowUsers` | `[]` | `cordis.patch.yml` 默认 |
| `cfg.allowGroups` | `[]` | 同上 |
| `settings.whitelist` | **2 个** | 不输出 ID |
| `settings.disabledUsers` | **0 个** | 无剔除 |
| `effectiveUsers()` | **2 个** | `allowedPrivateUsers(settings)` |
| `settings.groups` | **0 个** | 无群 |
| `settings.disabledGroups` | **0 个** | 无停用群 |
| `effectiveGroups()` | **0 个** | `configuredGroups()` 为空 |
| `settings.owners` | **1 个**，在 whitelist 内 | 号主可对话，另有 owner 权限 |
| `permissionsMode` | `open-nonpayment` | `privateInitiativeAllowed()` 对有效私聊用户直接返回 true（L9） |

因此，当前私聊不是“全拒绝”，而是“2 个有效用户可入站”；群聊是“0 个可入站”。`apply` 的启动告警只读 `cfg`，是误报。

### 3.4 拒绝路径

`incomingAllowed(payload)`（L8538-L8545）：

- 私聊：`effectiveUsers().includes(user)`；
- 群聊：`effectiveGroups().includes(group)` 且满足 `mentionsSelf` / `groupOpen` / `groupActive` / `groupRequireAt===false`；
- `_groupAttentionApproved===true` 时仍要求群在 `effectiveGroups()` 内（L8543）。

`handlePayload()`（L8642-L8660）：

- L8660：`if (!incomingAllowed(payload)) return void handlePayloadCore(payload);`
- 即未通过第一道门时仍进入 `handlePayloadCore()`，由其做第二道拒绝。

`handlePayloadCore()`：

- 群聊 L6905-L6909：`!effectiveGroups().includes(groupId)` -> `log('denied group ...')` 后直接 `return`，**不回复**。
- 私聊 L6917-L6921：
  - `!effectiveUsers().includes(userId)` -> `log('denied private user ...')`；
  - 构造 `denied` chat；
  - `sendText(denied, cfg.denyReply)`；
  - `return`。

`sendText()`（L5305-L5309）：

- L5309：`if(recipientDenial(chat,settings)||wrongOwnerAddress(body,chat.key,settings)){markReplyDelivery(...);log('reply suppressed: recipient or owner-address mismatch');return;}`

`recipientDenial()`（`contact-policy.js L26-L31`）：

- 私聊且 `!allowedPrivateUsers(settings).includes(id)` -> `'发送对象不在已启用的白名单中'`。

因此：`handlePayloadCore()` 虽然调用了 `sendText(denied, cfg.denyReply)`，但 `sendText()` 会再次用同一个 `effectiveUsers()` 判断，发现该用户不在有效名单，直接 return。**`denyReply` 实际上不会发给未授权私聊用户**；最终表现是“记录一条 denied 日志，不回复”。这一点与代码表面意图不同，验收时不要假设对方会收到拒绝文案。

`queueOutgoing()` 也有同一道门（L8424）：`recipientDenial({...chat,key},settings)` 为真时直接 `return null`。即使未来绕过 `sendText`，发送队列仍会拒绝。

### 3.5 号主与白名单是两套机制

- `settings.owners` 由面板 `patch.owner` / `patch.owners` 写入（L9741-L9749），与 `whitelist` 独立。
- `isOwner` 在构造 chat 时由 `settings.owners.includes(userId)` 决定（L6932）。
- 私聊入站仍必须先通过 `effectiveUsers()`；**号主不在 whitelist 内也不能入站**。
- `privateInitiativeAllowed()` 在 `permissionsMode==='open-nonpayment'` 时，对任意有效私聊用户返回 true（`contact-policy.js L9`），不再要求 owner；当前就是这个模式。
- `whitelistCommandAllowed()`（`contact-policy.js L40-L45`）只允许号主在私聊里用自然语言改白名单；它不是入站门，而是命令门。

### 3.6 记录层与有效层的差异

- `recordsAllowed(key)`（L2849-L2852）：私聊用 `effectiveUsers()`；群聊用 `configuredGroups()`（注意：不是 `effectiveGroups()`）。
- `recordsStored(key)`（L2854）：私聊用 `settings.whitelist`（包含 disabled）；群聊用 `configuredGroups()`（包含 disabled）。
- 结果是：被 disabled 的私聊用户仍可能保留历史记录（`recordsStored` 为真），但不能新入站/新发送；被 disabled 的群在 `recordsAllowed` 里仍可能被视为可记录，因为群分支没有过滤 `disabledGroups`。这是记录层与门控层的不对称，设计时应明确“停用后是否保留/清理历史”。

### 3.7 变更是否要重启

- 面板 `POST /im-bridge/settings` 的 `patch.whitelist` 会立即修改 `settings`，最后 `saveSettings()`（L10023）；下一次 `incomingAllowed()` 直接读新值，不需要重启。
- `patch.groups`、`patch.disabledGroups`、`patch.owner(s)` 同样在内存中生效并保存。
- `cfg.allowUsers/allowGroups` 是启动时归一化的配置；改 `cordis.patch.yml` 需要插件重载/重启才会重新读，且不会自动覆盖已存在的 `settings.whitelist`。
- 面板改白名单后会调用 `pruneMonitor()` 和记忆清理（L10025-L10027），但不会重建已存在的 chat/session；新名单只影响后续入站和发送门控。

## 4. 测试覆盖与缺口

已纳入本包的测试：

- `tests/open-contacts.test.js`：`allowedPrivateUsers()`、`privateInitiativeAllowed()`、`recipientDenial()`；覆盖 disabled 剔除、open-nonpayment 下 owner 主动联系放宽、非白名单拒绝。
- `tests/qq-login-state.test.js`：`readLoginState()` 的账号读取/不一致拒绝、`createNapCatLoginClient().getLoginInfo()` 的认证端点；使用 mock `readFile`/`transport`。
- `tests/nonpayment-policy.test.js`：权限模式归一化时保留 `whitelist/groups/disabledUsers/disabledGroups/owners/ownerPerms` 等字段。

已运行：

```text
node --version -> v22.23.2
node --test test/open-contacts.test.js test/qq-login-state.test.js
# tests 5, pass 5, fail 0
```

未覆盖的关键路径：

- `device-profiles.js` 的 `load()` -> `apply()` 顺序，以及 `loginClient` 构造早于 `apply()` 的回归测试。
- `desktop-napcat.js` 的 `rememberProcess()`/`desktopLaunchPlan()`：native vs `.bat`、直接子进程 vs 3001 listener、缺失记录、PID 复用。
- `verifyDesktopOneBotListenerProcess()` 的 PowerShell 查询、唯一 listener、TCP 四元组、listenerBefore/After 变化。
- `setPrivateWhitelist()` 的空列表行为、`patch.groups` 与 `cfg.allowGroups` 的回落、`disabledGroups` 对 `recordsAllowed` 的影响。
- 一键启动器 `Wait-PortReady(3001)` 后不记录 PID 的行为。

## 5. 给龙娘的决定点

1. `loginClient` 选“延后构造 / 惰性读取 / 显式重绑”中的哪一个；是否保留 `NAPCAT_WORKDIR` 优先级。
2. 身份记录选 A、B 或 A+B；若保留记录门，记录文件是否改为 per-account，是否允许手工启动自动 adopt。
3. `settings.whitelist` 为空时是否回退 `cfg.allowUsers`；`settings.groups` 为空时回退 `cfg.allowGroups` 的现有行为是否保留。
4. 面板移除群时是否自动加入 `disabledGroups`，避免回落到 `cfg.allowGroups` 后重新允许。
5. 私聊拒绝是否要真正发出 `denyReply`；当前被 `sendText()` 二次门控吞掉，若希望回复，需要明确“拒绝回复”是否也受白名单限制。
6. `recordsAllowed` 对 disabled 群的处理是否要改为 `effectiveGroups()`；停用后历史记录保留还是清理。
7. 是否接受“记录缺失即 fail closed、不自动 adopt”的运维代价；一键启动器/手工启动需要怎样的提示和补救入口。
