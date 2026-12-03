# 第十七阶段：剩余阻塞项与 A–J 结论

- 阶段：第十七阶段
- 结论时点：2026-12-04
- 生产状态：未修改 ACL/Owner/继承；未改 launcher/settings；未建账户/事务目录；未启停服务；未部署。
- 方案状态：A/B 均未选定；本阶段不替龙娘选择。

## 1. A–J 直接回答

| 问题 | 结论 | 依据/边界 |
|---|---|---|
| A. 是否存在除主脚本以外的管理员执行入口？ | **YES，存在多条** | 桌面 `.lnk`、`启动iT.vbs`、`launcher.ps1` 自提权、`launcher.json` 控制 exe/bat、`panel.bat`→`npm run dev:all`、NapCat exe/dll、DSH 插件代码都可形成管理员执行面。不是“只有 launcher.ps1” |
| B. 所有依赖是否都能保护？ | **现状 NO；设计上 PARTIAL** | 当前只有部分文件 ACL 收紧的假象；`D:\iT` 父级、launcher、panel/web-ui、NapCat、DSH 插件代码、数据都需分别保护。不能靠当前 `launcher.ps1` 一处保护；也未实施 |
| C. DSH 真实数据目录/外部依赖是否完整枚举？ | **数据目录 YES；外部依赖 PARTIAL** | `D:\iT\dsh-home` 已完整清点 2111 个目录、37,963 个文件、1,277,852,552 B；外部依赖只完成路径/ACL/代码引用，未实测 QQ/NapCat、模型、语音、ComfyUI 实际端点 |
| D. 方案 A 是否能在不破坏现有用户环境情况下运行？ | **NOT VERIFIED** | 受限令牌、`CreateProcessAsUser`、桌面/完整性/特权、程序目录无 Administrator 用户 F、数据 ACL、panel 直写冲突都未实测；不能声称可运行 |
| E. 方案 B 是否能在不破坏 QQ/模型/语音流程情况下运行？ | **NOT VERIFIED** | `iT-DSH` 账户/profile、DSH 程序目录 RX、AppData 迁移、QQ/NapCat 是否需管理员、模型/语音/ComfyUI 兼容性都未实测 |
| F. 哪个方案优先进入隔离 VM 实测？ | **未选定** | 龙娘尚未选择 A/B；本阶段不替龙娘定。A/B 设计、矩阵、用例已准备，但 VM/账户/原型未建立 |
| G. 是否仍保留唯一“一键启动 iT”入口？ | **现状 NO；设计上可保留但未实现** | 当前至少有 `.lnk`、VBS、自提权三条入口；要唯一化需退役 VBS/手工生成器、保护 launcher/config、启动门、哈希/签名校验。当前没有实现 |
| H. 是否具备龙娘编写隔离测试代码条件？ | **PARTIAL** | 测试架构、用例、矩阵已写；隔离 VM、`iT-DSH`、`iT-User`、`iT-Admin`、TokenProbe/AccessProbe/StartupGateProbe 尚未建立；可编写，不能执行/验证 |
| I. 是否允许生产 ACL 修改？ | **NO** | 本阶段明确禁止；本文只做设计，没有改生产 ACL/Owner/继承 |
| J. 是否允许生产部署？ | **NO** | 没有隔离验证、没有 A/B 选定、没有启动门实现、没有回滚验证；生产部署禁止 |

## 2. 阻塞项清单

| ID | 阻塞项 | 当前事实 | 影响 | 本阶段处理 | 需要谁决定 |
|---|---|---|---|---|---|
| RB-01 | `D:\iT` 父目录 AU Modify 含 DELETE | 0 显式/8 继承；AU `Modify, Synchronize`；含 DELETE | 普通用户可删除/替换受保护子项；子目录显式 ACE 可能被父级删除绕过 | 登记；不修改 | 龙娘：接受残余 DoS 风险，或重建 `D:\iT` DACL |
| RB-02 | launcher 多入口 + 自提权 | `.lnk`、VBS、`launcher.ps1`、生成器；`launcher.ps1` 491 行，NotSigned；LocalMachine/Process ExecutionPolicy Bypass | 管理员执行任意可写脚本/配置 | 审计；不修改 | 龙娘：是否收敛为唯一入口 |
| RB-03 | `launcher.json` 可写 | AU Modify；控制 dsh exe/workDir、napcat exe/args、panel bat/log/health | 双击后以管理员执行任意 exe/bat，写任意日志 | 登记；不修改 | 龙娘：launcher 配置 ACL/签名/哈希方案 |
| RB-04 | `panel.bat` / web-ui 可写 | `panel.bat` AU M；`web-ui\package.json`/`node_modules` AU M；npm scripts `concurrently` | panel 以管理员加载可写 npm 包/脚本 | 登记；不修改 | 龙娘：panel 运行身份/代码保护 |
| RB-5 | NapCat/QQ 可写 | `NapCatWinBootMain.exe` NotSigned；`QQ.exe` 签名有效但所在目录 AU M；Hook DLL AU M；config junction AU M | 管理员 NapCat/QQ 启动链可被替换 | 登记；不修改 | 龙娘：NapCat 运行身份/代码签名 |
| RB-06 | DSH 插件代码可写 | `digital-life-core`、`dsh-im-bridge`、profile `node_modules`、`local-model-server.mjs` 均 AU M | DSH 以管理员加载可写代码 | 登记；不修改 | 龙娘：插件代码只读/签名方案 |
| RB-07 | DSH 数据全树可写 | `dsh-home` 2111 目录/37,963 文件；AU Modify；304 敏感目录标记；385 文件名称命中 | 普通用户/部署可读写会话、settings、state | 清点；不修改 | 龙娘：数据 ACL 重建/迁移 |
| RB-08 | 插件链接可重定向 | SymbolicLink `profiles\desktop\node_modules\dsh-im-bridge`；`icacls /L` 显示父目录继承 AU M；target `D:\iT\dsh-im-bridge` AU M | 链接/目标任一可替换，DSH 加载攻击者代码 | 审计；不修改 | 龙娘：链接对象/父目录/目标保护 |
| RB-09 | NapCat junction 可重定向 | `NapCat.52230.Shell\config` Junction；AU M | 配置可被替换/重定向 | 审计；不修改 | 龙娘：配置目录 ACL |
| RB-10 | AppData junction 目标可写 | `@deepseek-ai`、`@deepseek-aidsh-desktop-updater`、`dsh-pet-electron-helper` 入口仅管理员，但目标 `D:\iT\dsh-cache\*` AU M | 普通用户可写 DSH/更新器/helper 配置 | 审计；不修改 | 龙娘：缓存 ACL/迁移 |
| RB-11 | settings/panel 直写耦合 | DSH settings 保存 `writeFileSync(tmp)`+`renameSync`；`WRITE_TOOL_WHITELIST` 仅 settings；panel `bridge.mjs:596` 直接写 settings | 收紧 settings ACL 会破坏 panel；放宽会破坏隔离 | 登记；不修改 | 龙娘：panel 改 API 或接受耦合 |
| RB-12 | `settings.json.tmp` 竞态未测 | tmp 路径固定；当前不存在；代码无 `O_NOFOLLOW`/独占创建 | 符号链接/硬链接/rename 竞态可能越界写 | 设计测试；未执行 | 龙娘：是否把该竞态列为 P0 |
| RB-13 | DSH 实际 token 未采样 | 当前无 DSH 进程；第十六阶段按 launcher 链推断管理员；第十七阶段仍无进程 | D 仍是“按链 YES、实际 NOT VERIFIED” | 登记；不启动 | 龙娘：是否允许隔离 VM 采样 |
| RB-14 | 方案 A 未实测 | `CreateProcessAsUser`/privileges/BA 禁用/Medium/程序目录 Admin F/数据 ACL/panel 都未验证 | D 不能答 YES | 设计；未执行 | 龙娘：是否选 A 进 VM |
| RB-15 | 方案 B 未实测 | `iT-DSH` 不存在；程序目录无 BU RX；AppData/QQ/模型/语音/ComfyUI 未验证 | E 不能答 YES | 设计；未执行 | 龙娘：是否选 B 进 VM |
| RB-16 | 唯一入口未实现 | VBS/生成器/自提权仍在；launcher 无哈希/启动门 | G 不能答 YES | 设计；不修改 | 龙娘：入口收敛方案 |
| RB-17 | 隔离 VM 未建立 | 无 VM/账户/测试工具；测试用例 57 条未执行 | H 只有“可编写”，没有“可执行” | 架构/用例；未执行 | 龙娘：VM 资源/授权 |
| RB-18 | 外部依赖未运行时验证 | QQ/NapCat、local-model-server、voice、ComfyUI 只有代码/路径引用 | C 只能 PARTIAL；B/E 不能下结论 | 矩阵；未实测 | 龙娘：测试账号/端口/模型/语音资源 |

## 3. 与第十六阶段结论的关系

第十六阶段仍有效：

- 第十五阶段 journal 窄 ACE 盖不住父级继承宽 ACE；A=YES、B=NO；
- `txn.json`/baseline 只改 DACL 不换 Owner；封存未闭环 C=NO；
- DSH 按 launcher 启动链推断管理员，实际 token 未采样；
- 若 DSH 是管理员，当前 ACL 不能隔离 DSH 与 DEPLOY；E=NO；
- 方案 A/B 未选定；
- `D:\iT` 窄修原文不可行；
- 当前不允许生产部署。

第十七阶段新增/确认：

- launcher 不是单脚本；存在多条管理员入口；
- launcher/config/panel/NapCat/DSH 插件代码均可写；不只是“数据目录”；
- DSH 数据树已完整清点；外部依赖只有路径/ACL/代码引用；
- 插件链接与 NapCat junction 的链接对象 ACL 已用 `/L` 自测确认；
- A/B 设计、兼容矩阵、VM 架构、57 条测试用例已准备；
- 但未建 VM/未建账户/未执行测试/未选方案/未改生产。

## 4. 当前允许/不允许

| 动作 | 状态 |
|---|---|
| 读取 launcher/配置/代码/ACL/目录名 | 允许（已完成） |
| 写 stage17 工作目录 | 允许（已完成/进行中） |
| 修改生产 ACL/Owner/继承 | **禁止** |
| 修改 launcher.ps1/json/VBS/settings | **禁止** |
| 创建生产账户/组 | **禁止** |
| 启停 DSH/8787/NapCat/panel | **禁止** |
| 生产部署/回滚/事务恢复 | **禁止** |
| 隔离 VM 测试 | 设计已备；需龙娘授权资源后执行 |
