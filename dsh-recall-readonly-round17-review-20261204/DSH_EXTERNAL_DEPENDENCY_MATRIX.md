# 第十七阶段：DSH 外部依赖矩阵

- 阶段：第十七阶段（只读调查 / 隔离设计输入，不是运行时验证报告）
- 目的：枚举 DSH 的数据目录、程序目录、插件代码、QQ/NapCat、模型/语音、ComfyUI、Electron/AppData 依赖，并给出 ACL/访问需求。
- 重要边界：
  - `D:\iT\dsh-home` 的目录树已完整清点（2111 个目录、37,963 个文件、1,277,852,552 B）。
  - 外部依赖目前只完成“路径存在性 + ACL + 代码/配置引用”取证；**没有**启动 DSH、QQ、NapCat、模型、语音、ComfyUI 做真实端点测试。
  - 因此本文不能称为“外部依赖已完整证明”，只能称为“已建立可测试的依赖清单与待验证项”。

## 1. DSH 数据根

| 项 | 值 |
|---|---|
| 数据根 | `D:\iT\dsh-home` |
| 目录数 | 2111（含根） |
| 文件数 | 37,963 |
| 字节数 | 1,277,852,552 B |
| 最大深度 | 14 |
| Owner | `BUILTIN\Administrators` |
| Protected | False |
| 显式 ACE | 0 |
| 继承 ACE | 8 |
| AU | `Modify, Synchronize`；继承 `-536805376` |
| BU | `ReadAndExecute, Synchronize`；继承 `-1610612736` |
| 敏感目录标记 | 304 个目录被标记为 `SENSITIVE_NAME_CONTENT_NOT_READ` |
| 文件级敏感名扫描 | 385 条名称命中（含运行时 `token.py` 等误报；正文未读） |
| 访问需求 | DSH 读写；普通用户/部署账户不应写；管理员备份需单独授权 |

一级目录统计（按递归字节）：

| 一级目录 | 文件 | 字节 | 访问需求 | 备注 |
|---|---:|---:|---|---|
| `profiles` | 21,423 | 425,642,240 | R/W/X | DSH profile + node_modules；含插件链接 |
| `electron` | 76 | 364,242,805 | R/W/X | Electron 二进制/资源；是否被 DSH 启动未验证 |
| `dsh-runtimes` | 6,130 | 268,229,015 | R/W/X | Node/Python runtime + dependencies |
| `sessions` | 70 | 111,671,695 | R/W | 会话数据；敏感 |
| `im-bridge` | 9,986 | 91,350,060 | R/W | settings/messages/bridge 状态 |
| `attachments` | 176 | 14,632,878 | R/W | 附件；敏感 |
| `storages` | 71 | 811,589 | R/W | 工作区/项目缓存 |
| `dsh-pet` | 7 | 759,346 | R/W | pet 配置/语音缓存/log |
| `cache` | 1 | 210,983 | R/W | 附件缓存 |
| `.dsh-meow` | 5 | 164,857 | R/W | meow 数据 |
| `agents` | 7 | 38,857 | R/W | skills 等 |
| `im-bridge-chats` | 2 | 4,603 | R/W | 聊天索引 |
| `dsh-market` | 1 | 2 | R/W/X | 市场 |
| `whale-audio` | 0 | 0 | R/W | 空；敏感标记 |
| `whale-bubble-imgs` | 0 | 0 | R/W | 空 |
| `whale-roles` | 0 | 0 | R/W | 空；敏感标记 |

关键文件（只登记名称/大小/ACL，不读正文）：

| 文件 | 大小 | ACL | 说明 |
|---|---:|---|---|
| `im-bridge\settings.json` | 12,868 B | AU M；BU RX；BA/SYSTEM F | DSH 设置；写白名单目标 |
| `im-bridge\settings.json.tmp` | 不存在 | — | 生产写入的固定 tmp 路径；当前不存在 |
| `im-bridge\settings.json.bak-*` | 12 个变体 | AU M；BU RX | 含 token/owner 等历史备份；敏感 |
| `im-bridge\messages.json` | 见目录 | AU M | 聊天消息；敏感 |
| `im-bridge\bridge.log` | 见目录 | AU M | 运行日志；可能含敏感内容 |
| `.credentials.yaml` | 786 B | AU M；BU RX | 凭据；敏感，未读 |
| `.env` | 26 B | AU M；BU RX | 环境变量；敏感，未读 |
| `settings.yaml.imported` | 1,800 B | AU M；BU RX | 导入设置；敏感，未读 |
| `.anonymous-user-id` | 37 B | AU M；BU RX | 匿名 ID；未读 |
| `.dshw-usage.json` | 90,599 B | AU M；BU RX | 用量；未读 |

## 2. 程序/代码依赖

| 依赖 | 路径 | 用途/引用 | ACL 摘要 | DSH 访问需求 | 当前状态 |
|---|---|---|---|---|---|
| DSH 程序 | `C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\DeepSeek Harness.exe` | launcher 启动；签名 Valid | 仅 SYSTEM/BA/`SK-...Administrator` FullControl；无 BU/AU ACE | 读/执行；不写 | 已验证路径/ACL/签名；未启动 |
| DSH 程序目录 | 同目录 | 程序/资源 | 同上 | 读/执行 | 无 BU RX；方案 B 必须额外授权 |
| `digital-life-core` 插件 | `D:\iT\digital-life-core` | DSH profile `file:D:/iT/digital-life-core`；加载 `lib/index.js` | Owner `Administrator`；AU Modify；BU RX | 读/执行；不写 | 代码可写，高风险 |
| `dsh-im-bridge` 插件 | `D:\iT\dsh-im-bridge` | profile `link:D:/iT/dsh-im-bridge`；settings/模型 | AU Modify；BU RX | 读/执行；数据写 | 代码可写，高风险 |
| `local-model-server` | `D:\iT\dsh-im-bridge\local-model-server.mjs` | DSH `spawn(process.execPath, ...)`（index.js:1284-1285） | AU Modify；BU RX | 读/执行 | 由 DSH 以自身身份启动；未实测 |
| DSH profile desktop | `D:\iT\dsh-home\profiles\desktop` | `package.json` bundle 列表 | AU Modify | 读/配置写 | 当前可写 |
| DSH profile node_modules | `D:\iT\dsh-home\profiles\desktop\node_modules` | `dsh-pet`/`dsh-volcengine-plugin`/`dsh-whale-widget`/`dshmarket`/`digital-life-core` | AU Modify | 读/执行 | 当前可写 |
| DSH profile web | `D:\iT\dsh-home\profiles\web` | `package.json` 含 `dsh-im-bridge` | AU Modify | 读/配置写 | 当前可写 |
| DSH runtime | `D:\iT\dsh-home\dsh-runtimes\dsh-primary-runtime` | dependencies/runtime.json | AU Modify | 读/执行/可能写 | 当前可写 |
| Electron runtime | `D:\iT\dsh-home\electron\electron.exe` | DSH pet/helper 可能使用 | AU Modify | 读/执行 | 是否被 DSH 启动未验证 |
| panel/web-ui | `D:\iT\digital-life-core\web-ui` | `panel.bat` → `npm run dev:all` | Owner Administrator；AU Modify | 读/执行/写日志 | 以管理员身份运行；可写 |
| panel bridge | `D:\iT\digital-life-core\web-ui\server\bridge.mjs` | 第 596 行 `writeFileSync(settingsPath, ...)` | AU Modify | 读/写 settings | 与 DSH 数据写耦合 |
| NapCat 启动器 | `D:\iT\NapCat.52230.Shell\NapCatWinBootMain.exe` | launcher/Dsh localNapCat | AU Modify；NotSigned | 读/执行 | 可替换 |
| QQ | `D:\iT\NapCat.52230.Shell\QQ.exe` | NapCat 启动 | AU Modify；Valid signature | 读/执行 | 可替换 |
| NapCat Hook | `D:\iT\NapCat.52230.Shell\NapCatWinBootHook.dll` | 注入 QQ/NapCat | AU Modify | 读/执行 | 可替换 |
| NapCat config | `D:\iT\NapCat.52230.Shell\config`（Junction） | NapCat 配置 | AU Modify（链接对象/目标） | 读/写配置 | 可重定向；见链接审计 |
| ComfyUI | `D:\iT\comfyui` | DSH HTTP `127.0.0.1:8188`；`D:\iT\comfyui\output` | AU Modify；BU RX | 仅 HTTP 时不需要文件读；若本地启动需 R/X | 代码可写；是否由 DSH 启动未验证 |
| digital-life-state | `D:\iT\digital-life-state` | `DL_STATE`/`DL_ORGANS`；`state.json`、`organs` | AU Modify | 读写 | 当前可写 |

## 3. AppData / 桌面 / 用户环境依赖

| 依赖 | 路径 | 类型/目标 | ACL 摘要 | 影响 |
|---|---|---|---|---|
| DSH Electron 配置 | `C:\Users\Administrator\AppData\Roaming\@deepseek-ai` | Junction → `D:\iT\dsh-cache\roaming\@deepseek-ai` | 入口仅 SYSTEM/BA/Administrator；目标 AU Modify | 普通用户可写目标；DSH 以管理员/标准账户读取 |
| DSH 更新器 | `C:\Users\Administrator\AppData\Local\@deepseek-aidsh-desktop-updater` | Junction → `D:\iT\dsh-cache\local\@deepseek-aidsh-desktop-updater` | 入口仅管理员；目标 AU Modify | 更新器缓存可写；更新链未验证 |
| pet Electron helper | `C:\Users\Administrator\AppData\Roaming\dsh-pet-electron-helper` | Junction → `D:\iT\dsh-cache\roaming\dsh-pet-electron-helper` | 入口仅管理员；目标 AU Modify | helper 数据可写；是否被 DSH 启动未验证 |
| DSH workspace | `C:\Users\Administrator\Documents\deepseek-harness` | Junction → `D:\iT\dsh-cache\documents\deepseek-harness`；`default-workspace` | 入口仅管理员；目标 AU Modify | 工作区可写；DSH 读写 |
| DSH 低完整性工作区 | `D:\deepseek工作区` | 目录（非链接） | 显式 `Everyone:(CI)(DENY)(DC)`；自定义 SID `(OI)(CI)(W,D,DC)`；Low Mandatory Level `(NW)`；AU Modify | 可能是 DSH 沙箱工作区；与 DSH 数据根分离；未实测 |
| QQ 数据 | `C:\Users\Administrator\AppData\Roaming\QQ` | 目录 | 仅 SYSTEM/BA/Administrator FullControl | NapCat/QQ 以管理员运行时可用；方案 B 要迁移/授权 |
| 桌面 | `C:\Users\Administrator\Desktop` | 目录 | 仅 SYSTEM/BA/Administrator FullControl | 快捷方式不可被普通用户改；但脚本在 AU 可写目录 |
| Temp | `C:\Users\Administrator\AppData\Local\Temp` | 目录 | 仅 SYSTEM/BA/Administrator FullControl | DSH/子进程临时文件；未验证具体使用 |
| Node/npm | `C:\Program Files\nodejs\npm.cmd` / `node.exe` | 文件 | BU/AU RX；BA/SYSTEM F | panel 依赖；第一 PATH 为 Doubao 沙盒（管理员专属） |

## 4. 模型 / 语音 / ComfyUI

| 服务 | 证据 | 端点/路径 | 状态 |
|---|---|---|---|
| 本地模型 | `index.js:1284-1285` 检测 `local-model-server.mjs` 后 `spawn(process.execPath, ...)` | `D:\iT\dsh-im-bridge\local-model-server.mjs` | 代码存在；实际端口/进程未实测 |
| 语音 | `index.js:1229` 从 `health.config.voiceService.directory` 或 `settings.comfyui.localVoiceDir` 取 `voiceDir`；`invocationMediaRoots` 包含 `voiceDir` | 取决于网关健康配置；`dsh-pet\voice-cache` 存在 | 实际 voiceDir/端口/引擎未实测 |
| ComfyUI | `index.js:54`/`1072`/`11637`；`comfyui-runtime.js`；`index.js:9154` 默认 `http://127.0.0.1:8188` | `D:\iT\comfyui`；`output`；HTTP 回环 | 代码只允许 loopback；实际启动者/端口/工作流未实测 |
| NapCat | `index.js:864`/`5530` 本地 NapCat；`D:\iT\NapCat.52230.Shell` | 本机 NapCat/QQ | 需要 QQ 登录/账号；未实测 |
| RunningHub | `index.js:3627` | 外部 ComfyUI 工作流 | 非本机依赖；本阶段不测 |

## 5. 权限影响排序

| 优先级 | 依赖 | 原因 |
|---|---|---|
| P0 | `D:\iT\launcher` + `launcher.json` + `launcher.ps1` + `panel.bat` | 直接决定管理员启动什么；当前 AU Modify |
| P0 | `D:\iT\digital-life-core\web-ui` + `package.json` + `node_modules` | 管理员 panel 的 npm 脚本/包代码；当前 AU Modify |
| P0 | `D:\iT\NapCat.52230.Shell` 及 exe/dll/junction | 管理员 NapCat/QQ 代码与配置；当前 AU Modify |
| P0 | `D:\iT\digital-life-core` + `D:\iT\dsh-im-bridge` + profile `node_modules` | DSH 管理员加载的插件代码；当前 AU Modify |
| P0 | `D:\iT` 父目录 | 父级 AU Modify 可删除/替换受保护子项；窄修不可行 |
| P1 | `D:\iT\dsh-home` / `digital-life-state` | 数据/状态，不是代码；但包含敏感会话/设置 |
| P1 | AppData junction 目标 `D:\iT\dsh-cache\*` | 普通用户可写 DSH/更新器/helper 配置 |
| P1 | DSH 程序目录 | 当前只有管理员；方案 B 需加 `iT-DSH` RX；方案 A 需移除 `Administrator` 用户 F |
| P2 | ComfyUI / electron / dsh-runtimes | 是否被 DSH 启动未验证；若启动则按代码/运行时保护 |
| P2 | QQ 数据 / Temp / 桌面 | 兼容性/用户环境；需要方案 B 迁移与授权验证 |

## 6. 结论

1. DSH 不是“只读 `dsh-home` 的一个 exe”。它加载 profile 插件、spawn 本地模型、启动本地 NapCat、通过 HTTP 访问 ComfyUI，并读写 `digital-life-state`/`settings.json`。
2. 当前最危险的并不是 DSH 数据本身，而是 DSH 会加载的**可写插件代码**：`D:\iT\digital-life-core`、`D:\iT\dsh-im-bridge`、profile `node_modules`、`local-model-server.mjs` 都是 AU Modify。
3. 方案 A/B 都必须同时处理：
   - DSH 程序目录的读执行；
   - 插件代码的只读（管理员更新，DSH 不写）；
   - 数据目录的 DSH 专用写；
   - settings/panel 的直接写耦合；
   - NapCat/QQ、模型、语音、ComfyUI 的兼容性。
4. 外部依赖的实际端点、端口、进程树、登录态尚未实测；不得把本文当作“已完整验证”的结论。
