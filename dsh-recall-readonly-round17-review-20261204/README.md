# 第十七阶段：启动器安全边界与 DSH 双身份方案隔离验证准备

- 阶段：第十七阶段
- 日期：2026-12-04
- 环境：Windows 11 `10.0.26100`；PowerShell 7.6.4；当前用户 `SK-20260803JBVI\Administrator`
- 生产状态：**未修改**生产 ACL/Owner/继承、launcher/settings、账户、事务目录；**未启停** DSH/8787/NapCat/panel；**未部署**。
- 方案状态：A/B 均未选定；本阶段不替龙娘选择。

## 1. 本阶段做了什么

1. 重新审计 launcher 全链：入口 `.lnk`、VBS、`launcher.ps1`、`launcher.json`、`panel.bat`、`web-ui` npm 脚本、NapCat/QQ、DSH 程序与插件。
2. 对 `D:\iT\dsh-home` 做全目录清点：2111 个目录、37,963 个文件、1,277,852,552 B；记录 ACL/敏感名称/链接，不读敏感正文。
3. 对插件 SymbolicLink、NapCat Junction 做 `icacls /L` 审计，并用临时链接证明 `/L` 不跟随目标。
4. 编写方案 A（受限令牌）与方案 B（独立标准账户）设计、身份兼容矩阵、隔离 VM 架构、57 条测试用例。
5. 形成 16 份交付文档、证据索引、哈希清单；上传 GitHub 后逐文件 Raw 回读（见 `RAW_READBACK.csv`）。

## 2. 关键结论（专业术语版）

| 问题 | 结论 |
|---|---|
| A 是否存在主脚本以外的管理员执行入口 | **YES，多条**：桌面 `.lnk`、`启动iT.vbs`、`launcher.ps1` 自提权、`launcher.json` 控制 exe/bat、`panel.bat`→`npm run dev:all`、NapCat exe/dll、DSH 插件代码 |
| B 所有依赖是否都能保护 | **现状 NO**；不能只靠 `launcher.ps1`。需逐项保护 `D:\iT` 父级、launcher/config、panel/web-ui、NapCat、DSH 插件代码、DSH 数据、AppData；当前未实施 |
| C 数据目录/外部依赖是否完整枚举 | **数据目录 YES**（2111 目录/37,963 文件/1,277,852,552 B）；**外部依赖 PARTIAL**（路径/ACL/代码引用有，QQ/NapCat、模型、语音、ComfyUI 实际端点未实测） |
| D 方案 A 是否不破坏现有环境 | **NOT VERIFIED**；受限令牌、`CreateProcessAsUser`、完整性/特权、程序目录、数据 ACL、panel 直写都未实测 |
| E 方案 B 是否不破坏 QQ/模型/语音 | **NOT VERIFIED**；`iT-DSH`、profile、程序目录 RX、AppData 迁移、QQ/NapCat/模型/语音/ComfyUI 兼容性未实测 |
| F 哪个方案优先 | **未选定**；A/B 设计都已准备，龙娘未选，豆包不替选 |
| G 是否仍保留唯一入口 | **现状 NO**；存在 `.lnk`/VBS/自提权多入口。设计上可收敛，但需退役 VBS/生成器、保护 launcher/config、启动门和哈希/签名校验；未实现 |
| H 是否具备龙娘编写隔离测试代码条件 | **PARTIAL**；架构/用例/矩阵已备；VM、账户、TokenProbe/AccessProbe/StartupGateProbe 未建立；可编写，不能执行 |
| I 是否允许生产 ACL 修改 | **NO** |
| J 是否允许生产部署 | **NO** |

## 3. 最重要的新发现

### 3.1 launcher 不是单脚本

`launcher.ps1` 491 行、NotSigned；LocalMachine/Process `ExecutionPolicy=Bypass`。它读取 `launcher.json`，用 `Verb='RunAs'` 自提权，再通过 `Start-Process` 启动 `panel.bat`、`NapCatWinBootMain.exe`、`DeepSeek Harness.exe`。全链没有启动前哈希/签名/路径校验，也没有子进程 token 启动门。

`launcher.json` 当前 `AU Modify`，控制：

- `dsh.exe` / `dsh.workDir`；
- `napcat.exe` / `napcat.args` / `napcat.workDir`；
- `panel.bat` / `panel.workDir` / `panel.healthUrl` / `panel.stdoutLog` / `panel.stderrLog`；
- `portsToCleanOnStart`。

普通已认证用户可改配置，等管理员双击后执行任意 exe/bat，或写任意日志目标。

### 3.2 panel 链可写

`panel.bat` → `cd /d D:\iT\digital-life-core\web-ui` → `call npm run dev:all`；`web-ui\package.json` 的 `dev:all` 是 `concurrently "npm:bridge" "npm:dev"`。`web-ui`、`package.json`、`node_modules` 都是 AU Modify；`bridge.mjs:596` 还直接 `writeFileSync(settingsPath, ...)`。管理员执行 panel 时会加载可写 npm 包/脚本，并能直接写 DSH settings。

### 3.3 DSH 插件链可写

DSH profile `D:\iT\dsh-home\profiles\desktop\package.json` 依赖：

- `digital-life-core: file:D:/iT/digital-life-core`；
- `dsh-im-bridge: link:D:/iT/dsh-im-bridge`；
- `dsh-pet`、`dsh-volcengine-plugin`、`dsh-whale-widget`、`dshmarket`。

`D:\iT\digital-life-core`、`D:\iT\dsh-im-bridge`、profile `node_modules`、`local-model-server.mjs` 均 AU Modify。DSH 即使 exe 有有效签名，加载的插件/模型服务代码仍可被普通用户改写。DSH 还会 `spawn(process.execPath, [local-model-server.mjs])`，并启动本地 NapCat、访问 ComfyUI 回环。

### 3.4 NapCat/QQ 链可写

`NapCatWinBootMain.exe` 32,768 B、NotSigned、AU Modify；`QQ.exe` 1,717,800 B、Tencent 签名有效，但目录 AU Modify；`NapCatWinBootHook.dll` AU Modify；`config` 是 AU Modify 的 Junction。管理员启动 NapCat/QQ 时，替换启动器/Hook DLL 即可执行。

### 3.5 父目录才是硬约束

`D:\iT` 当前 Owner BA、Protected False、显式 0、继承 8；AU `Modify, Synchronize` 含 DELETE。只给子目录加窄 ACE 不能阻止父级删除/替换。第十六阶段已证明第十五阶段 `D:\iT` 窄修原文不可行；本阶段再次确认。

### 3.6 链接对象 / Junction 对象

- 插件链接 `D:\iT\dsh-home\profiles\desktop\node_modules\dsh-im-bridge` 是 SymbolicLink → `..\..\..\..\dsh-im-bridge`；`icacls /L` 显示链接对象自身 ACL 来自父目录 `node_modules` 的继承（AU Modify），不是目标 ACL。
- NapCat `config` 是 Junction → `...\versions\9.9.33-52230\resources\app\napcat\config`；`/L` 显示链接对象来自 `NapCat.52230.Shell` 父目录继承（AU Modify）。
- 自测：临时 SymbolicLink → `C:\Windows`；`icacls /L` 显示 stage17 evidence 父目录 ACL，普通 `icacls` 显示 TrustedInstaller ACL；测试后删除。证明 `/L` 不跟随。
- 结论：链接对象、父目录、目标任一可写都可导致替换/重定向；只查目标 ACL 会漏。

## 4. 方案 A/B 的设计定位

| 项 | 方案 A：受限令牌 | 方案 B：独立标准账户 |
|---|---|---|
| 身份 | `TokenUser=Administrator`；BA 禁用；DSH restricted SID | `TokenUser=iT-DSH`；本地标准用户；无 BA |
| 完整性 | Medium | Medium |
| 程序目录 | 移除 `Administrator` 用户 F；DSH SID RX | 增加 `iT-DSH` RX；或移到共享 Program Files |
| 数据 | DSH SID Modify；无 BA/AU/BU | iT-DSH Modify；无 BA/AU/BU |
| 代码 | DSH SID RX；BA/SYSTEM F | iT-DSH RX；BA/SYSTEM F |
| 启动 | `CreateProcessAsUser` + suspended gate | `LogonUser` + `CreateProcessAsUser` / `CreateProcessWithLogonW` + gate |
| 主要风险 | TokenUser 仍 Admin；全盘 Administrator ACE 残留；owner rights；UAC | 新账户/凭据/Profile/AppData 迁移；QQ/NapCat 可能需管理员；程序目录在 Administrator profile |
| 当前状态 | 设计候选，NOT VERIFIED | 设计候选，NOT VERIFIED |

两方案都必须解决：`D:\iT` 父级、launcher/config、panel/web-ui、NapCat、DSH 插件代码、链接对象、settings/panel 直写耦、AppData/QQ/模型/语音兼容。

## 5. 交付文件

| 文件 | 内容 |
|---|---|
| `README.md` | 本文件：范围、结论、证据、A–J |
| `LAUNCHER_FULL_EXECUTION_CHAIN.md` | launcher 全链、行号、入口、风险 |
| `LAUNCHER_DEPENDENCY_ACL_MATRIX.csv` | 25 个 launcher/DSH 依赖节点，ACL/哈希/影响面 |
| `DSH_DATA_DIRECTORY_INVENTORY.csv` | 2111 行目录记录（含 root），ACL/大小/链接/敏感标记 |
| `DSH_EXTERNAL_DEPENDENCY_MATRIX.md` | 程序/插件/NapCat/模型/语音/ComfyUI/AppData 依赖 |
| `SYMLINK_OBJECT_ACL_AUDIT.md` | `/L` 自测、插件 SymbolicLink、NapCat Junction |
| `RESTRICTED_TOKEN_DESIGN_A.md` | 方案 A 令牌/ACL/启动门设计 |
| `DEDICATED_ACCOUNT_DESIGN_B.md` | 方案 B 账户/profile/启动/ACL 设计 |
| `IDENTITY_COMPATIBILITY_MATRIX.csv` | A/B 身份、访问、兼容性检查矩阵 |
| `ISOLATED_VM_TEST_ARCHITECTURE.md` | VM 架构、账户、fixture、工具、阶段、安全约束 |
| `ISOLATED_TEST_CASES.csv` | 57 条隔离测试用例（全部 NOT_RUN） |
| `ROUND17_REMAINING_BLOCKERS.md` | 剩余阻塞项、A–J、允许/禁止动作 |
| `EVIDENCE_INDEX.md` | 证据文件、命令、哈希、敏感边界 |
| `RAW_READBACK.csv` | GitHub Raw 逐文件回读结果（上传后生成） |
| `SHA256SUMS.txt` | 交付文件 SHA256 |
| `FILE_MANIFEST.csv` | 交付文件大小/哈希/类型 |

证据目录：`D:\iT\dsh-recall-readonly-round17-review-20261204\evidence`。

## 6. 大白话总结

这次不是“改权限”，而是把“一键启动”这条链拆开看清楚：

- 现在能一键启动的东西，不止一个脚本。桌面快捷方式、VBS、`launcher.ps1` 自己提权、`launcher.json` 里指定的 exe/bat、`panel.bat` 的 npm、NapCat 的 exe/dll、DSH 的插件代码，都能变成“管理员帮你运行”。
- 桌面的快捷方式本身普通用户改不了，但它指向的 `launcher.ps1`、`launcher.json`、`panel.bat` 都能改；这就像门锁没坏，但钥匙挂在外面。
- DSH 的 exe 签名是真的，但它加载的插件、模型服务、NapCat 启动器都能被普通用户改；签名保护不了“被加载的东西”。
- DSH 的数据目录已经数清楚了：2111 个目录、37,963 个文件，约 1.28 GB；但 QQ/NapCat、模型、语音、ComfyUI 到底怎么跑、跑哪个端口，还没实际启动验证，不能吹成“全查清了”。
- 方案 A（受限令牌）和方案 B（独立账户）都只是设计稿，没在隔离 VM 里跑过；A/B 也还没选。现在不能改生产 ACL，也不能部署。
- 下一步不是“直接上线”，而是先按 `ISOLATED_TEST_CASES.csv` 在隔离 VM 里把 A/B 跑一遍；跑完再让龙娘选。

## 7. 声明

- 本阶段只读调查、只写 `D:\iT\dsh-recall-readonly-round17-review-20261204` 及其 `evidence`。
- 没有读取真实记忆/会话/Cookie/Token/私钥；敏感文件只登记名称/大小/ACL。
- 没有修改生产 ACL/Owner/继承、launcher/settings、账户/事务目录；没有启停服务；没有部署。
- A/B 均未选定；本文不构成部署建议。
