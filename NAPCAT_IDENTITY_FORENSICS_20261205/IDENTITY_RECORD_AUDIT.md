# `desktop-qq-process.json` 身份记录审计

## 1. 审计对象

- 生产入口：`D:\iT\dsh-im-bridge\index.js`
- 记录模块：`D:\iT\dsh-im-bridge\desktop-napcat.js`
- V4 读取路径：`join(cfg.dataDir, 'desktop-qq-process.json')`
- 当前 `cfg.dataDir`：`D:\iT\dsh-home\im-bridge`（由运行态 `cacheDir` 与日志路径确认）
- 因此预期文件：`D:\iT\dsh-home\im-bridge\desktop-qq-process.json`

## 2. 存在性核查

| 路径 | 结果 |
|---|---|
| `D:\iT\dsh-home\im-bridge\desktop-qq-process.json` | **不存在** |
| `D:\iT\dsh-im-bridge\desktop-qq-process.json` | **不存在** |
| `C:\Users\Administrator\.dsh\im-bridge\desktop-qq-process.json` | **不存在**（该路径本身是到 `D:\iT\dsh-home` 的目录联接） |
| `D:\iT` 全盘递归同名文件 | **0 个** |

结论：不是“记录内容不对”，而是**当前根本没有记录文件**。用户先前给出的“缺失”事实，本轮已亲自复核。

## 3. 现有记录机制

`desktop-napcat.js` 的关键行为：

```text
L23  recordFile = path.join(options.getDataDir(), 'desktop-qq-process.json')
L44  rememberProcess(parent)
L45  只查 Name='QQ.exe' 且 ParentProcessId -eq parent 的直接子进程
L46  取第一个 basename 为 qq.exe 的进程
L47  写入 { pid, createdTicks, exe, qq }
L41  startOnce() 在 spawn 后调用 rememberProcess(child.pid)
```

也就是说，记录的不是“OneBot 端口监听者”，而是“桥接自己启动的启动器的直接 QQ 子进程”。这个语义在标准原生启动路径下就已经偏了一层：

```text
桥接 spawn
└─ NapCatWinBootMain.exe（child.pid）
   └─ QQ.exe（被记录，通常是 QQ 根进程）
      ├─ GPU / NetworkService
      └─ NodeService（真正的 OneBot WebSocket/HTTP 服务宿主）
```

## 4. 当前实际启动链为何绕开记录

当前不是 `dsh-im-bridge` 自己启动 NapCat，而是独立 launcher：

- `D:\iT\launcher\launcher.ps1` L349：
  `Start-Member $cfg.napcat.exe $cfg.napcat.args $cfg.napcat.workDir 'Minimized'`
- `D:\iT\launcher\launcher.json`：
  - `exe = D:\iT\NapCat.52230.Shell\NapCatWinBootMain.exe`
  - `args = <单个账号参数>`
  - `readyPorts = [6099, 3000, 3001]`
- launcher 只把 PID 写进自己的日志和内存 Job（L333），没有写 `desktop-qq-process.json`。
- 因此 `desktop-napcat.start()` 没有被调用，`rememberProcess()` 也没有执行。

这解释了“为什么记录缺失”，而不是“记录写入了错误 PID”。

## 5. 即使按桥接路径启动，仍可能有第二种缺失

运行态 device profile 的 launcher 是：

```text
D:\iT\NapCat.52230.Shell\napcat.bat
```

`desktop-napcat.js` L16 对 `.bat` 的处理是：

```text
cmd.exe /d /s /c ""D:\iT\NapCat.52230.Shell\napcat.bat" -q <账号> < nul"
```

而 `napcat.bat` 的实际内容是：

```bat
@echo off
chcp 65001
.\NapCatWinBootMain.exe 3200****84
pause
```

它不读取传入的 `-q` 参数，直接运行 `NapCatWinBootMain.exe`。于是：

```text
桥接 spawn 的 child = cmd.exe
cmd.exe 的直接子进程 = NapCatWinBootMain.exe
NapCatWinBootMain.exe 的直接子进程 = QQ.exe 6084
```

`rememberProcess(child.pid)` 查的是 `cmd.exe` 的直接 `QQ.exe` 子进程；结果为空，仍然不会写记录。

结论：**launcher 直启**和**桥接经 napcat.bat 启动**这两条路都可能不产生记录；只有“桥接直接 spawn NapCatWinBootMain.exe”的原生路径才可能写入，但写入的会是 QQ 根进程，而不是 OneBot 监听者。

## 6. 当前进程与“可能记录”的错位

当前实际进程：

| 角色 | PID | PPID | 启动时间（UTC） | 备注 |
|---|---:|---:|---|---|
| launcher | 16492 | 22656 | 2026-12-05T06:08:16.722Z | `launcher.ps1` |
| NapCat 启动器 | 23976 | 16492 | 2026-12-05T06:08:21.991Z | `NapCatWinBootMain.exe` |
| QQ 根进程 | 6084 | 23976 | 2026-12-05T06:08:22.050Z | 标准路径下会被记录的就是它 |
| 6099 监听者 | 21092 | 6084 | 2026-12-05T06:08:24.093Z | NodeService；不是记录对象 |

如果按原生路径生成记录，最可能的内容是：

```json
{
  "pid": 6084,
  "createdTicks": "639320477020501880",
  "exe": "D:\\iT\\NapCat.52230.Shell\\QQ.exe",
  "qq": "<账号>"
}
```

但 6099 的真实监听者是：

```json
{
  "pid": 21092,
  "createdTicks": "639320477040937410",
  "exe": "D:\\iT\\NapCat.52230.Shell\\QQ.exe"
}
```

两者 `exe` 相同，`pid` 和 `createdTicks` 不同。V4 的 L5737–L5743 要求监听 PID 必须等于记录 PID，并要求创建时间 ticks 完全一致；因此即使有上述记录，也会失败。

3001 当前不存在，无法给出“真实 3001 监听 PID”。不能把 6099 的 21092 直接冒充为 3001 的监听 PID；只能说从 NapCat 的 `napcat.mjs` 结构看，OneBot 的 WebSocketServer 是在同一个 NodeService 进程内创建（`napcat.mjs` L68465–L68470），因此 3001 若启动，很可能仍属于 21092，但这需要等 3001 出现后实测，不能写成本轮事实。

## 7. 记录字段本身缺什么

现有记录只有 `pid / createdTicks / exe / qq`，缺少可靠关联所需的关键维度：

| 缺失维度 | 为什么重要 |
|---|---|
| OneBot 端口 | 同一 QQ 进程树可能同时有 6099 WebUI、3000 HTTP、3001 WebSocket；只记录 QQ 进程无法说明记录对应哪个服务 |
| listener PID 的来源 | 记录的是启动器直接 QQ 子进程，不是 `Get-NetTCPConnection` 的 `OwningProcess` |
| 端口与 PID 的绑定快照 | 没有记录“哪个端口、哪个地址、哪个 PID、哪次启动”的原子关系 |
| 记录的父进程/启动器 | 无法判断记录是 launcher 产生、桥接产生，还是旧实例残留 |
| 记录生成时间与实例标识 | 无法防止 PID 复用或旧记录漂移 |
| 3001 的 ESTABLISHED 四元组 | V4 还要求服务端连接行与客户端 local/remote 四元组匹配；记录本身没有连接信息 |
| 账号与端口的联合唯一性 | 仅 `qq` 字段不足以区分同一账号的多个实例或多个端口 |

## 8. 可靠关联机制应满足的事实条件（供龙娘设计，不在本轮写代码）

以下只列“必须可被验证的事实”，不指定实现：

1. 以 `Get-NetTCPConnection -State Listen -LocalPort 3001` 的实际 `OwningProcess` 作为监听者锚点，而不是以启动器直接子进程为锚点。
2. 同一时刻原子采集：端口、监听 PID、进程创建时间、可执行文件路径、账号、以及该端口对应的服务端 ESTABLISHED 连接四元组。
3. 记录必须能区分“启动器 PID”“QQ 根 PID”“实际 listener PID”，并明确记录 listener PID。
4. 记录必须带实例代际/生成时间，启动新实例时使旧记录失效，避免 PID 复用和旧记录残留。
5. 记录缺失、字段不全、端口无监听、PID/创建时间/路径不一致时继续 fail-closed；不能因为“看起来是 QQ.exe”就放宽。
6. 启动链必须和记录链绑定：谁启动 NapCat，谁就负责在 3001 真正出现后写入/刷新记录；launcher 直启时不能让 bridge 误以为“没有记录也没关系”。
7. 对 3001 的核验应区分“端口还没有监听”和“端口有监听但身份不符”；当前前者是事实，后者尚未发生。

## 9. 本轮结论

- `desktop-qq-process.json` **缺失**，这是当前第一位的记录层事实。
- 当前启动链由独立 launcher 直接启动 `NapCatWinBootMain.exe`，没有调用 `desktop-napcat.start()`，因此不会产生记录。
- 即使按桥接的 batch 路径启动，`napcat.bat` 的直接子进程是 `NapCatWinBootMain.exe`，`rememberProcess()` 查直接 `QQ.exe` 子进程也会落空。
- 即使按原生路径启动并写入记录，记录的也会是 QQ 根进程 6084，而当前 6099 的实际监听者是 NodeService 21092；V4 的 PID/ticks 一致性检查仍会失败。
- 3001 当前没有监听，不能用 6099 的 21092 代替 3001 的真实监听 PID。