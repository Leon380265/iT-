# 第十七阶段：启动器完整执行链审计

- 阶段：第十七阶段（只读调查 / 权限依赖分析 / 隔离测试设计）
- 审计对象：`D:\iT\launcher` 及其被启动的 DSH / NapCat / panel / web-ui 依赖
- 生产修改：无。本文只描述当前盘面与风险，不提交生产补丁。
- 证据目录：`D:\iT\dsh-recall-readonly-round17-review-20261204\evidence`

## 1. 结论摘要

当前“一键启动 iT”不是单脚本，也不是单入口。它是至少四条管理员执行路径的集合：

1. 桌面 `一键启动iT.lnk` → `powershell.exe -File D:\iT\launcher\launcher.ps1`
2. `D:\iT\launcher\启动iT.vbs` → `ShellExecute` + `runas` → `launcher.ps1`
3. `launcher.ps1` 自身 `Test-Admin` + `Verb='RunAs'` → 重新以管理员启动自己
4. `launcher.ps1` → `launcher.json` → `panel.bat` / `NapCatWinBootMain.exe` / `DeepSeek Harness.exe` → 多个管理员子进程

全链没有启动前哈希校验、路径签名校验、配置完整性校验，也没有“子进程 token 是否符合预期”的启动门。`launcher.json` 当前是 `Authenticated Users: Modify`，普通已认证用户可修改 exe/bat/workDir/log/health URL；`panel.bat`、`web-ui\package.json`、`web-ui\node_modules`、`D:\iT\digital-life-core`、`D:\iT\NapCat.52230.Shell` 同样可写。等管理员双击启动后，这些可写对象可以变成管理员执行的代码或管理员写入的目标。

因此：

- **A 问（是否存在主脚本以外的管理员执行入口）**：存在，且有多条，不是“只有 launcher.ps1”。
- **B 问（所有依赖是否都能被保护）**：不能靠当前 `launcher.ps1` 保护；必须逐项保护父目录、配置、panel 链、NapCat 链、DSH 插件链和 DSH 数据。当前未实施。
- **G 问（是否还能保留唯一“一键启动 iT”入口）**：理论上可以，但需要改启动方式、加启动门、退役 VBS/手工生成器，并保护快捷方式目标脚本；当前不成立。

## 2. 完整调用图

```text
[用户]
  |-- 桌面 一键启动iT.lnk
  |      Target: C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe
  |      Args:   -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden
  |              -File "D:\iT\launcher\launcher.ps1"
  |      WorkDir:D:\iT\launcher
  |
  |-- D:\iT\launcher\启动iT.vbs
  |      ShellExecute("powershell.exe",
  |        "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ...launcher.ps1",
  |        "runas", 0)
  |
  v
D:\iT\launcher\launcher.ps1  (491 行; SHA256 E71E...3882; NotSigned)
  |-- :32-33  Get-Content D:\iT\launcher\launcher.json | ConvertFrom-Json
  |-- :42-50  DSH_HOME / DSH_AGENTS_HOME / DL_STATE / DL_ORGANS /
  |           DL_IM_DIR / DL_FRIENDS / DL_SETTINGS / DL_PORT / DSH_PROFILE
  |-- :71-85  Test-Admin; 非管理员则 ProcessStartInfo + Verb='RunAs'
  |           + powershell.exe -NoProfile -ExecutionPolicy Bypass
  |             -WindowStyle Hidden -File "$PSCommandPath"
  |-- :323-335 Start-Member: Start-Process -FilePath $file -ArgumentList ...
  |-- :348-371 panel: Start-Process $env:ComSpec /c panel.bat;
  |            stdout/stderr 重定向到 launcher 日志
  |-- :388     Start-Member $cfg.dsh.exe '' $cfg.dsh.workDir 'Normal'
  |
  +--> D:\iT\launcher\panel.bat  (3 行; SHA256 4F3F...97B6)
  |      cd /d D:\iT\digital-life-core\web-ui
  |      call npm run dev:all
  |        -> web-ui\package.json scripts.dev:all =
  |           concurrently -n bridge,web -c yellow,cyan "npm:bridge" "npm:dev"
  |        -> node server/bridge.mjs + vite
  |
  +--> D:\iT\NapCat.52230.Shell\NapCatWinBootMain.exe
  |      (32,768 B; NotSigned; AU Modify)
  |      -> NapCatWinBootHook.dll / QQ.exe
  |
  +--> C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\
  |      DeepSeek Harness.exe
  |      (246,341,104 B; Valid signature; admin-only program dir)
  |      -> DSH profile: D:\iT\dsh-home\profiles\desktop
  |      -> plugin: D:\iT\digital-life-core
  |      -> plugin: D:\iT\dsh-im-bridge
  |      -> local-model-server.mjs (spawned by DSH)
  |      -> NapCat local process (spawned by DSH)
  |      -> ComfyUI HTTP 127.0.0.1:8188 (not a file launch by launcher)
```

`启动iT.vbs` 与桌面 `.lnk` 是两条独立入口；`launcher.ps1` 的自提权是第三条；`生成一键启动快捷方式.ps1` 是第四条“手工运行即可创建/删除入口”的脚本，但它不在自动链里。

## 3. 逐段说明

### 3.1 入口层

| 入口 | 目标 | ACL 事实 | 结论 |
|---|---|---|---|
| `C:\Users\Administrator\Desktop\一键启动iT.lnk` | `powershell.exe` + `-File launcher.ps1` | 桌面与 `.lnk` 只有 SYSTEM / BA / Administrator FullControl；没有 AU/BU 写 | 快捷方式本身不可被普通用户改；但它指向的脚本在 AU 可写目录，所以“快捷方式安全”不等于“链安全” |
| `D:\iT\launcher\启动iT.vbs` | `ShellExecute` + `runas` + `launcher.ps1` | AU Modify / BU ReadAndExecute / BA+SYSTEM FullControl | 普通已认证用户可直接改写 VBS，管理员运行即执行任意 `runas` 内容；这是独立管理员入口 |
| `D:\iT\launcher\launcher.ps1` | 主脚本 | 同上；NotSigned | 主脚本可被替换；无签名校验；`ExecutionPolicy` 为 Bypass（LocalMachine 与 Process） |
| `D:\iT\launcher\生成一键启动快捷方式.ps1` | 手工生成 `.lnk`、删除旧 VBS | AU Modify | 不在自动链，但用户手工运行时是管理员脚本；同样需要保护 |

### 3.2 配置层

`launcher.json` 36 行，关键字段：

| 行 | 字段 | 影响 |
|---|---|---|
| 5-10 | `dsh.exe` / `dsh.workDir` / `dsh.processName` | 可把 DSH 换成任意 exe，或以任意工作目录启动 |
| 12-17 | `napcat.exe` / `napcat.args` / `napcat.workDir` / `napcat.readyPorts` / `napcat.processNames` | 可把 NapCat 换成任意 exe；args 可注入 |
| 19-26 | `panel.bat` / `panel.workDir` / `panel.ports` / `panel.healthUrl` / `panel.stdoutLog` / `panel.stderrLog` | 可换 panel 脚本、日志写入目标、健康检查地址 |
| 27 | `portsToCleanOnStart` | 可让 launcher 杀端口/进程；影响 DoS 面 |
| 28-36 | 日志/超时/等待 | 影响启动行为，不直接执行代码 |

`launcher.json` 当前 `AU: Modify`，普通已认证用户可改任意字段。`launcher.ps1` 只做 `ConvertFrom-Json`，没有 schema 校验、路径白名单、哈希校验、签名校验，也没有“配置只能由管理员写”的检查。

### 3.3 自提权层

`launcher.ps1:71-85`：

- `Test-Admin` 判断当前 token 是否在 Administrators 组；
- 非管理员时构造 `ProcessStartInfo`；
- `Verb='RunAs'`；
- `powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "$PSCommandPath"`；
- `[Diagnostics.Process]::Start($psi)`。

这条链的问题不是“提权本身”，而是提权前后都读同一个可写脚本、同一个可写配置；提权只保证“以管理员跑”，不保证“跑的是可信内容”。当前没有启动前哈希/签名校验，也没有把 `launcher.ps1` 复制到管理员专用目录后再执行。

### 3.4 panel 层

`panel.bat`：

```bat
cd /d D:\iT\digital-life-core\web-ui
call npm run dev:all
```

`web-ui\package.json` 的脚本：

```json
"dev": "vite",
"bridge": "node server/bridge.mjs",
"dev:all": "concurrently -n bridge,web -c yellow,cyan \"npm:bridge\" \"npm:dev\""
```

风险链：

- `D:\iT\digital-life-core\web-ui`、`web-ui\package.json`、`web-ui\node_modules` 均为 AU Modify；
- 普通用户可改 `package.json` 的 `bridge`/`dev` 脚本，或替换 `node_modules` 里的包；
- 管理员执行 `panel.bat` → `npm run dev:all` 时，这些代码以管理员身份运行；
- `web-ui\server\bridge.mjs` 还直接 `writeFileSync(settingsPath, ...)`（第 596 行），所以 panel 不只是展示，还能写 DSH 设置。

`where.exe npm` 第一命中是 Doubao 沙盒内的 `npm.cmd`（仅 SYSTEM/BA/Administrator 可写），第二命中是 `C:\Program Files\nodejs\npm.cmd`（BU/AU ReadAndExecute，BA/SYSTEM FullControl）。`cmd.exe`、`powershell.exe`、`wscript.exe` 都在 System32，自身 ACL 不是普通用户可写；但 `panel.bat`、`package.json`、`node_modules` 可写，足以覆盖 `npm` 实际加载的脚本/包。

### 3.5 NapCat / QQ 层

- `D:\iT\NapCat.52230.Shell` 及 `NapCatWinBootMain.exe`、`QQ.exe`、`NapCatWinBootHook.dll` 均为 AU Modify；
- `NapCatWinBootMain.exe` 32,768 B，NotSigned；
- `QQ.exe` 1,717,800 B，Valid signature（Tencent）；
- `NapCatWinBootHook.dll` 会被加载到 QQ/NapCat 进程；
- `NapCat.52230.Shell\config` 是 Junction，指向 `...\versions\9.9.33-52230\resources\app\napcat\config`，`icacls /L` 显示 AU Modify。

因此，普通用户可替换 `NapCatWinBootMain.exe` 或 `NapCatWinBootHook.dll`，等 launcher 以管理员启动 NapCat/QQ 时执行；QQ 自身的签名不能保护启动链，因为启动器和 Hook DLL 都可写。

### 3.6 DSH 层

- `DeepSeek Harness.exe` 本身 Valid signature，程序目录仅 SYSTEM/BA/Administrator FullControl，普通用户不可写；
- DSH 的 profile 在 `D:\iT\dsh-home\profiles\desktop`，`package.json` 的依赖包含：
  - `digital-life-core`: `file:D:/iT/digital-life-core`
  - `dsh-im-bridge`: `link:D:/iT/dsh-im-bridge`
  - `dsh-pet`、`dsh-volcengine-plugin`、`dsh-whale-widget`、`dshmarket`
- `D:\iT\digital-life-core`、`D:\iT\dsh-im-bridge`、`profiles\desktop\node_modules` 均为 AU Modify；
- `profiles\desktop\node_modules\dsh-im-bridge` 是 SymbolicLink → `..\..\..\..\dsh-im-bridge`；
- DSH 还会 `spawn(process.execPath, [local-model-server.mjs])`；`local-model-server.mjs` 位于 `D:\iT\dsh-im-bridge`，AU Modify；
- DSH 代码第 11422 行只有 `WRITE_TOOL_WHITELIST = ['D:\\iT\\dsh-home\\im-bridge\\settings.json']` 这一条写入白名单，但插件代码、local model server、NapCat 依赖都可写。

所以 DSH 本身签名有效不代表其运行内容可信：DSH 加载的插件代码、local model server、NapCat 启动器都在普通用户可写目录。

## 4. 与“唯一入口”的关系

当前状态：

- 桌面 `.lnk` 是推荐入口，但不是唯一入口；
- `启动iT.vbs` 是第二条 `runas` 入口；
- `launcher.ps1` 自己会提权，是第三条；
- `生成一键启动快捷方式.ps1` 是手工入口；
- `launcher.json` 的 `dsh.exe` / `napcat.exe` / `panel.bat` 又各自形成子入口。

要把“一键启动 iT”收敛为唯一入口，至少需要：

1. 退役 `启动iT.vbs` 和 `生成一键启动快捷方式.ps1` 的自动/手工入口；
2. 把 `launcher.ps1` 与 `launcher.json` 放到管理员专用目录，普通用户不可写；
3. 启动前校验脚本/配置/被启动 exe/bat 的路径与哈希；
4. 用启动门校验子进程 token（见方案 A/B 文档）；
5. 把 `panel.bat`、`web-ui`、`NapCat`、DSH 插件代码从普通用户可写目录移出或收紧 ACL；
6. 对桌面 `.lnk` 的 target/args 做完整性校验（当前 `.lnk` 本身受保护，但 target 脚本可写）。

在这些完成前，不能把当前链路称为“唯一入口”，也不能把“桌面快捷方式不可替换”当作链路安全证明。

## 5. 证据

- `evidence\LAUNCHER_ACL_RAW.csv`：launcher 相关 160 条 ACE。
- `evidence\LAUNCHER_DEPENDENCY_ACL_MATRIX.csv`：25 个节点、SHA256/ACL/影响面。
- `evidence\LAUNCHER_STATIC_REFERENCES.txt`：`launcher.ps1` 静态引用、执行策略、签名。
- `evidence\LAUNCHER_ENTRY_RAW.txt`：入口/快捷方式/VBS/生成器原始读取与 ACL。
- `evidence\LAUNCHER_CONFIG_RAW.txt`：`launcher.json`/`panel.bat`/`web-ui package.json` 原文与哈希。
- `evidence\PANEL_DEPENDENCY_RAW.txt`：npm/package/script 与 `bridge.mjs` 写 settings 行。
- `evidence\NAPCAT_RAW.txt`：NapCat/QQ 文件清单、ACL、签名、junction。
