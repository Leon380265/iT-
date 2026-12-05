# 补丁设计需求（不是补丁）

- 本文件只列设计约束、验收标准和测试矩阵，供龙娘决定方案后使用。
- 本包没有修改任何生产代码、配置、身份记录或白名单；没有创建 `desktop-qq-process.json`。
- 不建议通过降低 V4 条件、注入测试 WebSocket、伪造记录或跳过身份核验来“先连上”。

## 0. 共同不变量

无论采用哪种方案，以下条件必须同时成立：

1. **同一身份源**：WebUI 登录账号、OneBot `get_login_info` 账号、进程记录账号、白名单账号必须是同一个 QQ 号。
2. **同一监听者**：3001 的唯一 LISTEN PID 必须等于被核验的 listener PID；不能用启动器 PID、QQ 根 PID、`cmd.exe` PID 代替。
3. **同一连接**：被核验的 listener 必须绑定当前 WebSocket 的真实 TCP 四元组，不能用“端口有监听”代替“当前连接属于该进程”。
4. **失败关闭**：缺记录、记录损坏、多个 listener、多个匹配连接、PID 复用、账号不一致、路径不一致、ticks 不一致，全部 fail closed。
5. **不自动 adopt**：验证失败时不能自动补写一条“看起来正确”的记录；不能因为“本机只有这一个 QQ”就降低条件。
6. **只读边界**：修复前证据包不写生产目录；补丁实施时必须先备份、可回滚、可审计。

## 1. `loginClient` 初始化顺序

### 1.1 必须满足

- `loginClient` 实际读取的 `webui.json` 路径必须等于当前生效的 `cfg.napcat.dir`。
- 设备配置 `deviceProfiles.load()`/`apply()` 之后，`loginClient` 不能继续持有旧目录。
- 设备配置热切换（`deviceProfiles.save()`、`reload()`）后，旧目录的 WebUI token/credential 缓存必须失效，不能串目录。
- `NAPCAT_WORKDIR` 的优先级必须明确：环境变量 > 设备配置 > 平台默认，或由龙娘定义的固定顺序；不能出现“状态页读新目录、loginClient 读旧目录”。
- `qrFileInfo()`、`readLoginState()`、`local-login.js`、V4 `getStatus()/getLoginInfo()` 必须使用同一路径解析结果。

### 1.2 可接受的设计方向

| 方向 | 必须补的约束 |
|---|---|
| 延后构造 | 确认 L9501-L12573 之间没有构造期调用 `loginClient`；所有端点/函数闭包在构造后仍能拿到同一个 client；`deviceProfiles` 初始化失败时要有明确错误 |
| 惰性读取 | 构造函数接受“路径提供者”而不是固定字符串；每次 `load()` 解析当前路径；token 缓存 key 必须包含最终路径或 hash；目录变化时清空 `cached/pending` |
| 显式重绑 | 新增 `setWorkDir`/`rebind` 后必须清空 token 缓存、pending 请求和二维码状态；调用点固定在 `apply()` 之后；失败时回滚 |
| 只改调用参数 | 不推荐单独使用；如果使用，必须复用 `deviceProfiles.effective()` 的 `%USERPROFILE%` 展开与 token 继承逻辑，不能自己读 JSON |

### 1.3 验收用例

| 编号 | 场景 | 期望 |
|---|---|---|
| T1.1 | 默认目录不存在，profile 指向实际目录 | V4 第一层 `getStatus()` 成功；不再出现 `WEBUI_CONFIG` |
| T1.2 | `NAPCAT_WORKDIR` 指向第三个目录 | 所有读取点一致使用该目录；状态页与 V4 不分裂 |
| T1.3 | 运行中把 profile 从目录 A 切到目录 B | 下一次 `getStatus()` 读 B；旧 A 的 token 缓存不再使用 |
| T1.4 | profile 中 `%USERPROFILE%\NapCat` | 展开后路径与 `deviceProfiles.snapshot()` 一致 |
| T1.5 | WebUI 配置缺失/损坏 | 明确 `WEBUI_CONFIG`，不误报账号/端口问题 |
| T1.6 | token 失效后刷新 | 只清当前目录缓存，不影响其他目录 |

## 2. 真实 3001 监听 PID 的身份记录

### 2.1 记录对象

记录必须是 **3001 的唯一 LISTEN PID**，并至少包含：

| 字段 | 要求 |
|---|---|
| `schemaVersion` | 固定版本号，便于未来兼容 |
| `qq` | 5-12 位账号；必须与 WebUI/OneBot 账号一致 |
| `port` | 本次核验的 OneBot WS 端口，当前 3001 |
| `pid` | 3001 的唯一 LISTEN PID |
| `createdTicks` | 该 PID 的 `CreationDate.ToUniversalTime().Ticks` |
| `exe` | 该 PID 的 `ExecutablePath`，basename 必须为 `qq.exe` |
| `listenerLocalAddress` | 记录时的 LISTEN 本地地址（可选但建议） |
| `parentPid` / `rootPid` | 进程链锚点（可选但建议） |
| `launchId` / `recordedAt` | 本次启动标识与记录时间，便于识别旧记录 |
| `source` | `launcher` / `bridge` / `manual-recorder`，便于审计 |

记录文件建议按账号隔离，例如 `desktop-qq-process-<qq>.json`，或一个包含多条记录的数组并按 `qq+port` 选择；当前单文件 `desktop-qq-process.json` 在多账号/多实例下会互相覆盖。

### 2.2 A 方案：受控启动时记录真实监听 PID

必须满足：

- **一键启动器**：`launcher.ps1 L351-L355` 等待 `readyPorts` 后，针对 3001 再查 `Get-NetTCPConnection -State Listen -LocalPort 3001` 的 owner；确认唯一后写记录；写完再启动 DSH（当前 DSH 在 L388 启动，顺序上可行）。
- **bridge 自启**：`localNapCat.start()` 后必须等待 3001 就绪、写记录、再 `connectSocket()`；当前 `index.js L12625-L12626` 是“启动调用后立刻连接”，需要调整顺序。
- **账号来源**：launcher 从 `launcher.json` 的账号参数或显式 `-Account` 获取；bridge 自启从 `cfg.napcat.qq` 或已核验账号获取。不能依赖尚未修复的 `loginClient` 来拿账号。
- **账号未知**：如果启动时账号未知，不能写 `qq=""` 的记录；应 fail closed 并给出“先登录/配置账号”的明确提示。
- **记录前校验**：记录前必须确认 PID 的 `Name=QQ.exe`、`ExecutablePath` 在 NapCat 目录下、`CreationDate` 晚于本次启动；不唯一/不匹配不写。
- **原子写**：临时文件 + rename；权限最小化；写入失败要让启动流程知道，不能静默继续。
- **bridge 复核**：读取记录后仍要重新查 listener PID、exe、ticks、TCP 四元组；记录只是“提示 + 快速失败”，不能替代实时核验。

A 的验收用例：

| 编号 | 场景 | 期望 |
|---|---|---|
| T2A.1 | 一键启动器启动，3001 由 NodeService 监听 | 记录 PID=NodeService；bridge 核验通过 |
| T2A.2 | 一键启动器启动，3001 被旧进程占用 | 记录器拒绝写；启动器清理/报错；不产生错误记录 |
| T2A.3 | bridge 自启 native launcher | 记录 PID=真实 listener，不是 QQ 根 |
| T2A.4 | bridge 自启 `.bat` launcher | 记录器不把 `cmd.exe` 当 listener；等待 3001 后记录真实 owner |
| T2A.5 | 手工启动 NapCat，无记录 | fail closed；提示如何补记录；不自动 adopt |
| T2A.6 | NapCat 重启，旧记录仍在 | 新 listener ticks 不匹配 -> fail closed；不静默使用旧记录 |
| T2A.7 | 两个账号/两个实例 | 记录按账号/端口隔离；不互相覆盖 |
| T2A.8 | 记录写入后 listener 立刻变化 | bridge 复核发现 PID/ticks/TCP 不符 -> fail closed |

### 2.3 B 方案：运行时联合核验

必须满足：

- 从当前 `client.socket` 取 local/remote 地址与端口；`clientRemotePort` 必须是 OneBot 端口（当前 3001）。
- `Get-NetTCPConnection -State Listen -LocalPort 3001` 必须唯一 owner；多个 owner -> fail closed。
- `Get-NetTCPConnection -State Established -LocalPort 3001 -RemotePort clientLocalPort` 必须唯一匹配当前连接；地址互换后必须等于客户端四元组。
- listener PID 的 `Name=QQ.exe`、`ExecutablePath` 在配置的 NapCat 目录下、`CreationDate` 有效。
- 账号：`loginClient.getLoginInfo().uin`、`get_login_info.user_id`、配置账号/已核验账号三者一致。
- 进程链：listener PID 应能追溯到 `NapCatWinBootMain.exe` 或带账号参数的 QQ 根；如果无法锚定，由龙娘决定 fail closed 还是降级告警。
- 查询前后双检：`listenerBefore` 与 `listenerAfter` 的 PID/exe/ticks 必须一致；`client.socket` 必须仍是同一个 transport；四元组未变。
- 不依赖 `desktop-qq-process.json`；如果保留记录，只能作为提示/审计，不作为唯一信任根。

B 的验收用例：

| 编号 | 场景 | 期望 |
|---|---|---|
| T2B.1 | 正常 NodeService 监听 3001 | 通过；记录不存在也能通过 |
| T2B.2 | 两个进程同时监听 3001 | fail closed |
| T2B.3 | listener PID 在核验中被替换 | listenerBefore/After 不一致 -> fail closed |
| T2B.4 | 当前 WS 连接到另一个本地 OneBot | 四元组不匹配 -> fail closed |
| T2B.5 | listener 路径不在 NapCat 目录 | fail closed |
| T2B.6 | 账号不一致 | fail closed |
| T2B.7 | PowerShell 查询超时/权限失败 | fail closed，错误可读 |
| T2B.8 | 父进程链变化（升级/不同启动方式） | 硬条件仍通过，链证据告警；是否 fail 由配置决定 |

### 2.4 推荐

**B 为主、A 为辅**：

- B 作为连接信任判断，解决旧记录、PID 复用、多实例、手工启动。
- A 作为启动期可观测记录和快速失败；记录必须写真实 listener，并由 bridge 复核。
- 如果龙娘决定保留 A 作为硬门，A 必须满足 2.2 的全部条件；否则只是把当前的“记录根进程”换成另一个错误对象。

### 2.5 明确不建议

- 不建议把 `rememberProcess(child.pid)` 的直接子进程查询结果直接当 listener。
- 不建议在 `connectSocket()` 之后异步补记录，然后让 V4 第一次失败、第二次成功；这会把启动竞态伪装成“偶发失败”。
- 不建议在记录缺失时“本机只有一个 QQ”就自动信任。
- 不建议用 `Get-Process QQ` 计数代替端口 owner + 四元组。

## 3. `allowUsers/allowGroups` 合并与拒绝

### 3.1 必须明确的优先级

私聊建议定义为：

1. `settings.whitelist` 是面板持久化名单；
2. `settings.disabledUsers` 是剔除集；
3. `effectiveUsers = whitelist - disabledUsers`；
4. `cfg.allowUsers` 只在 `settings` 缺字段/首次启动/读取失败时作为基线；
5. 如果 `settings.whitelist` 为空，是“明确禁止所有私聊”，还是“回退 cfg.allowUsers”，必须由龙娘定；当前代码实际是前者，注释暗示后者。

群聊建议定义为：

1. `settings.groups` 非空时使用它；
2. 为空时回退 `cfg.allowGroups`；
3. `disabledGroups` 始终剔除；
4. 面板移除群时，是否自动加入 `disabledGroups` 必须明确，否则 `settings.groups=[]` 会回落到 `cfg.allowGroups`，可能把已移除的群重新放行。

### 3.2 启动告警

`index.js L917` 的告警必须改为检查 **有效名单**，而不是只检查 `cfg.allowUsers/allowGroups`：

- 有效私聊为 0 且有效群为 0 时，才告警“所有入站会被拒绝”；
- 如果 `cfg` 为空但 `settings.whitelist` 非空，不应告警；
- 如果 `settings.groups` 为空但 `cfg.allowGroups` 非空，应按 `configuredGroups()` 的实际值判断；
- 告警文案应区分“私聊 0 / 群 0 / 两者都 0”。

当前实际：`effectiveUsers=2`、`effectiveGroups=0`，所以正确告警应是“群聊未配置，群消息会被拒绝；私聊有 2 个有效用户”，而不是“两个都为空，所有入站都拒绝”。

### 3.3 拒绝语义

- 私聊未授权：当前 `handlePayloadCore()` 调 `sendText(denied, cfg.denyReply)`，但 `sendText()` 的 `recipientDenial()` 会再次拒绝，最终不回复。需要明确：
  - 如果希望静默拒绝：删掉无效的 `denyReply` 调用或明确注释“不会发送”；
  - 如果希望回复拒绝文案：必须让拒绝回复绕过白名单门控，但要防止被用于探测/骚扰；需要限速、只发一次、不进入模型。
- 群聊未授权：当前直接 `return`，不回复；建议保持静默，避免在群里暴露白名单配置。
- 任何拒绝都不应进入模型、不应写长期记忆、不应触发工具；当前 `handlePayloadCore` 的早退基本满足，但 `denyReply` 路径要确认不会产生 audit/outbox 副作用。

### 3.4 号主与白名单

- `owners` 与 `whitelist` 独立；号主不在 whitelist 也不能入站，这是当前行为。是否允许“号主自动视为白名单”由龙娘决定；如果改，必须避免把 owner 权限误当入站许可。
- `permissionsMode=open-nonpayment` 时，`privateInitiativeAllowed()` 对任意有效私聊用户返回 true；这只影响主动消息，不影响入站白名单。不要把两者混在一起。
- `whitelistCommandAllowed()` 只允许号主通过私聊自然语言改白名单；它不应被群成员或非号主触发。

### 3.5 记录与停用

- `recordsAllowed()` 群聊使用 `configuredGroups()`，没有过滤 `disabledGroups`；`recordsStored()` 也使用 `configuredGroups()`。停用群后是否还保存/读取历史，需要明确。
- 私聊 `recordsStored()` 使用 `settings.whitelist`（含 disabled），所以被移除的用户仍保留历史；这与“停用后不再入站”并不矛盾，但要在隐私/清理策略上说明。
- 面板改白名单后会 `pruneMonitor()` 和清理记忆；如果龙娘要求“移除即清除历史”，需要补一条明确的清理路径，而不是只靠 `recordsAllowed`。

### 3.6 验收用例

| 编号 | 场景 | 期望 |
|---|---|---|
| T3.1 | `cfg` 空、`settings.whitelist` 2 个 | 启动不报“所有入站拒绝”；状态 `allowUsers=2` |
| T3.2 | `settings.whitelist` 空、`cfg.allowUsers` 非空 | 按龙娘定义：要么明确全拒，要么回退；测试锁定行为 |
| T3.3 | 移除私聊用户 | `disabledUsers` 增加；`effectiveUsers` 减少；历史按策略保留/清理 |
| T3.4 | 重新加回私聊用户 | `disabledUsers` 移除；`effectiveUsers` 恢复 |
| T3.5 | `settings.groups=[]`、`cfg.allowGroups=[G]` | 明确是否回退；若移除 G 不应重新允许 |
| T3.6 | `disabledGroups=[G]` | `effectiveGroups` 不含 G；`recordsAllowed` 是否含 G 需锁定 |
| T3.7 | 非白名单私聊发消息 | 不进入模型；不发送 denyReply（当前行为）或按新策略只发一次 |
| T3.8 | 非白名单群消息 | 不进入模型；不回复；不写长期记忆 |
| T3.9 | 号主不在 whitelist | 不能入站；owner 权限不绕过入站门 |
| T3.10 | 面板改 whitelist 后不重启 | 下一次入站立即使用新名单 |

## 4. 安全与运维要求

- 记录文件、`settings.json`、`webui.json` 的 ACL 必须只允许运行账号读写；不要放在共享目录。
- 日志不得输出 token、完整账号、完整群号、二维码 URL、Cookie；错误信息只输出路径 basename/错误码。
- 记录文件写入失败、读取失败、权限失败都要有可读错误，不能静默 `catch {}`。
- 任何自动修复/自动 adopt 都必须先有“当前 listener 证据”，不能凭旧记录或进程名推断。
- 回滚：补丁必须能恢复到当前 `index.js` 哈希 `24AFE...679` 和当前 `desktop-napcat.js` 哈希 `7E215...7A9`；回滚后 V4 应回到当前 fail-closed 行为，而不是更宽松。

## 5. 测试矩阵（建议）

| 层 | 用例 | 类型 |
|---|---|---|
| loginClient | 默认目录/实际目录/环境变量/热切换/缓存失效 | 单元 + 受控集成 |
| deviceProfiles | `load()` 在构造末尾、`apply` 顺序、`%USERPROFILE%` 展开 | 单元 |
| desktop-napcat | native/.bat、直接子进程/真实 listener、记录缺失/旧记录/PID 复用 | 单元 + mock 进程表 |
| V4 listener | 唯一/多 listener、TCP 四元组、listener 变化、账号不一致 | 单元 + fake PowerShell 输出 |
| allowlist | 空名单/回退/disabled/群回落/owner 独立/热更新 | 单元 + 面板 API |
| 拒绝路径 | 私聊 denyReply 是否发送、群静默、无模型/无记忆副作用 | 集成 |
| 启动路径 | launcher 直启、bridge 自启、手工启动 | 受控环境 |
| 回滚 | 恢复旧源码/配置后行为一致 | 部署演练 |

测试必须保留旧用例，不得为了新行为删改现有断言；新增用例要能单独运行，不依赖真实 QQ 登录。
