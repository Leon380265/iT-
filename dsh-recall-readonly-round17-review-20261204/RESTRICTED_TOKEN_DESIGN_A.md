# 第十七阶段：方案 A —— 受限令牌隔离设计（仅设计，不实施）

> 本文是候选方案 A 的设计说明，不是选定结论，也不是生产补丁。龙娘尚未选定 A/B；本阶段不创建账户、不改生产 ACL、不启动 DSH、不写生产代码。

## 1. 目标与边界

方案 A 的目标：在**不新增独立用户账户**的前提下，让 DSH 以一个“受限的主令牌（restricted primary token）”运行：

- `TokenUser` 仍是 `SK-20260803JBVI\Administrator`；
- `BUILTIN\Administrators` 组被禁用（不在有效 `TokenGroups` 中）；
- 增加一个 DSH 专用的 restricted SID；
- 完整性级别设为 Medium；
- 去除不必要的管理员特权；
- 用启动门验证子进程 token，失败即不启动；
- 通过 ACL 把 DSH 数据、代码、程序目录分开授权。

方案 A 不解决的边界：

- 不把 DSH 变成“完全不是管理员”的账户；`TokenUser` 仍是 Administrator，任何仍对 `Administrator` 用户授权的路径都可能被 DSH 访问。
- 不允许 DSH 运行时改生产 ACL、改 launcher、改 settings 之外的生产对象。
- 不代替龙娘选定方案；不修改生产。

## 2. 威胁模型

本阶段已经证明的攻击面：

1. `D:\iT\launcher\launcher.json`、`panel.bat`、`启动iT.vbs`、`launcher.ps1` 可被普通已认证用户写；管理员启动后执行任意内容。
2. `D:\iT\digital-life-core\web-ui` 的 `package.json`/`node_modules` 可写；panel 以管理员执行 npm 脚本。
3. `D:\iT\NapCat.52230.Shell` 的 exe/dll/junction 可写；NapCat/QQ 以管理员启动。
4. DSH 加载的 `digital-life-core`、`dsh-im-bridge`、profile `node_modules`、`local-model-server.mjs` 可写；DSH 以管理员加载。
5. `D:\iT` 父目录 AU Modify 含 DELETE，受保护子项也可能被父级删除/替换；窄修不可行。
6. DSH 数据 `dsh-home` 全树 AU Modify；`settings.json`/`state.json`/sessions/attachments 可被普通用户写。

方案 A 要验证的是：**受限令牌是否足以让 DSH 在“能正常跑”的同时，不能写程序/代码，不能越界读 DEPLOY，不能改父目录/链接。**

## 3. 令牌构造设计

### 3.1 输入令牌

launcher 以管理员启动后，打开当前进程令牌：

- `OpenProcessToken(GetCurrentProcess(), TOKEN_DUPLICATE | TOKEN_QUERY | TOKEN_ASSIGN_PRIMARY)`
- `DuplicateTokenEx(hToken, MAXIMUM_ALLOWED, NULL, SecurityImpersonation, TokenPrimary, &hDup)`

不要直接把当前进程令牌传给 DSH；必须新建一个 primary token，避免共享/继承原令牌。

### 3.2 禁用管理员组

用 `CreateRestrictedToken`：

- `Flags = DISABLE_SIDS`
- `SidsToDisable` 至少包含 `BUILTIN\Administrators`（`S-1-5-32-544`）
- `SidsToRestrict` 包含 DSH 专用 SID（见 3.3）
- 不把 `BUILTIN\Users` / `NT AUTHORITY\Authenticated Users` 禁用；DSH 还需要读系统 DLL、系统目录、用户态 API。

结果期望：

- `TokenUser` = `SK-20260803JBVI\Administrator`；
- `TokenGroups` 不含 `BUILTIN\Administrators`；
- `TokenRestrictedSidCount` ≥ 1，包含 DSH SID；
- `TokenType` = Primary；
- `TokenElevation` = FALSE（不能仅凭 `TokenElevationType` 判断）。

> 注意：`CreateRestrictedToken` 不会自动降低完整性级别，也不会自动移除所有特权；必须额外处理 3.4/3.5。

### 3.3 DSH 专用 restricted SID

需要一个稳定的 SID，例如本地组 `iT-DSH-Restricted` 的 SID（`S-1-5-21-<machine>-<rid>`），或服务 SID。它只用于 ACL 授权，不是登录账户。

设计约束：

- 该 SID 只授予 DSH 数据/必要配置的访问；
- 不授予代码目录写、程序目录写、launcher 写；
- 生产创建该组属于生产变更，本阶段不做；隔离 VM 中可创建同名测试组。
- 如果龙娘不接受新增本地组，方案 A 需要改用服务 SID 或自定义 SID；这会改变部署步骤，必须重新审查。

### 3.4 完整性级别

把新 token 的 `TokenIntegrityLevel` 设为 **Medium**：

- Low 会阻止 DSH 写 Medium 文件、读部分用户配置，兼容性风险高；
- Medium 让 DSH 像一个普通标准用户，但仍保留 `TokenUser=Administrator`；
- High 不采用；那等于管理员。
- 需要实测：DSH 写 `dsh-home`/`state`/settings、读 Electron/AppData、启动 NapCat 是否在 Medium 下正常。

### 3.5 特权清理

除 `SeChangeNotifyPrivilege`（遍历检查）外，尽量禁用：

- `SeDebugPrivilege`
- `SeBackupPrivilege`
- `SeRestorePrivilege`
- `SeTakeOwnershipPrivilege`
- `SeLoadDriverPrivilege`
- `SeImpersonatePrivilege`
- `SeAssignPrimaryTokenPrivilege`
- `SeIncreaseQuotaPrivilege`
- `SeTcbPrivilege`
- `SeCreateSymbolicLinkPrivilege`
- `SeCreateGlobalPrivilege`（若 DSH 不需要全局对象）

保留 `SeChangeNotifyPrivilege` 以避免 DSH 因遍历检查失败而无法访问已授权目录；其余按最小必要原则逐项验证。

### 3.6 进程创建

用 `CreateProcessAsUser`（或经 VM 验证后的等价 API）创建 DSH：

- `hToken` = 受限 primary token；
- `dwCreationFlags = CREATE_SUSPENDED | CREATE_UNICODE_ENVIRONMENT | CREATE_NEW_PROCESS_GROUP`；
- `bInheritHandles = FALSE`；
- `lpDesktop = "winsta0\\default"`（DSH 需要桌面 UI）；
- `lpApplicationName` = DSH 绝对路径；
- `lpCommandLine` = 绝对路径 + 受控参数；不要把 token/密码放在命令行；
- `lpEnvironment` = 最小环境块；保留 `DSH_HOME`、`DSH_AGENTS_HOME`、`DL_*` 等必要变量；不继承无关秘密环境变量；
- 工作目录 = DSH 程序目录或白名单目录；
- 创建后先不 Resume，进入启动门。

`CreateProcessAsUser` 需要 `SeAssignPrimaryTokenPrivilege` 与 `SeIncreaseQuotaPrivilege`；launcher 管理员令牌中通常有，但 `whoami /priv` 可能显示 Disabled，需要 `AdjustTokenPrivileges` 临时启用，或改用 `CreateProcessWithTokenW`（需要 `SeImpersonatePrivilege`）。两者都必须在 VM 中实测；不能假定可用。

### 3.7 启动门（fail-closed）

子进程以 `CREATE_SUSPENDED` 创建后：

1. `OpenProcessToken(hProcess, TOKEN_QUERY)`；
2. 查询并校验：
   - `TokenUser` = `SK-20260803JBVI\Administrator`（方案 A 的预期；不是“无账户”）；
   - `TokenGroups` 不含 `BUILTIN\Administrators`；
   - `TokenRestrictedSidCount` 包含 DSH SID；
   - `TokenIntegrityLevel` = Medium；
   - `TokenElevation` = FALSE；
   - `TokenType` = Primary；
   - 关键特权（3.5）不存在或为 Disabled；
   - `QueryFullProcessImageName` 返回的路径 = 预期 DSH 路径；
   - 启动前记录的 DSH 文件 SHA256 与当前文件一致；
3. 任一项失败：`TerminateProcess`，记录失败码，不 Resume；
4. 全部通过：`ResumeThread`；
5. 启动后周期/按需再校验？至少启动时一次；运行中 token 不会变，但文件可被替换；需要文件完整性监控/启动前哈希。

启动门不是“启动后再 `whoami` 看一眼”；必须是**先挂起、验证、再放行**。否则 DSH 已经在运行，验证只是事后审计。

## 4. ACL 设计（方案 A）

> 以下为设计目标，不是当前 ACL；本阶段没有修改生产。

### 4.1 目录分层

| 层 | 路径示例 | Owner | 允许 | 禁止 |
|---|---|---|---|---|
| 程序 | DSH 程序目录 | BA | BA/SYSTEM Full；DSH SID RX | DSH 写；Administrator 用户 F（必须移除） |
| 代码 | `D:\iT\digital-life-core`、`D:\iT\dsh-im-bridge`、profile `node_modules` | BA | BA/SYSTEM Full；DSH SID RX | AU/BU 写；DSH 写 |
| 数据 | `D:\iT\dsh-home`、`digital-life-state` | DSH SID | DSH SID Modify；SYSTEM Full | BA/AU/BU 读写；DSH 改 ACL（尽量） |
| 设置 | `im-bridge\settings.json` | DSH SID | DSH SID Modify；SYSTEM Full | BA/AU/BU；panel 直写 |
| 运行时 | `dsh-runtimes`、`electron` | BA | BA/SYSTEM Full；DSH SID RX（若需执行） | AU/BU 写；DSH 写 |
| NapCat 代码 | `NapCat.52230.Shell` exe/dll | BA | BA/SYSTEM Full；DSH SID RX | AU/BU 写；DSH 写 |
| NapCat 配置/日志 | 独立子目录 | DSH SID | DSH SID Modify；SYSTEM Full | 代码目录合并写 |
| 启动器 | `D:\iT\launcher` | BA | BA/SYSTEM Full | AU/BU 写；DSH 访问 |
| 父目录 | `D:\iT` | BA | BA/SYSTEM Full；BU RX（遍历） | AU Modify；DELETE_CHILD |
| 链接对象 | profile 链接 / NapCat junction | SYSTEM/BA | BA/SYSTEM Full；DSH SID RX | DSH 写；父目录写 |
| AppData | DSH 专用 profile/缓存 | DSH SID | DSH SID Modify；SYSTEM Full | AU/BU；Administrator 用户 F |

### 4.2 关键点

1. **程序目录必须移除 `SK-...Administrator:(F)`**。当前 DSH 程序目录对 Administrator 用户是 FullControl；方案 A 的 `TokenUser` 仍是 Administrator，如果不移除，DSH 可以改写自己的 exe/资源，启动门也保护不了运行中的替换。
2. **代码目录只给 DSH SID RX**。管理员更新用 BA；DSH 运行时不能写插件代码。当前 `digital-life-core`/`dsh-im-bridge`/`node_modules` 都是 AU Modify，必须先重建 DACL。
3. **数据目录给 DSH SID Modify，但不给 BA/AU/BU**。否则 DEPLOY/普通用户仍可读 DSH 数据；E 问的隔离不成立。
4. **settings 的写必须只走 DSH**。panel 当前第 596 行直接 `writeFileSync(settingsPath, ...)`；如果 settings 只给 DSH，panel 会坏。方案 A 必须把 panel 改成调用 DSH 的受控 API，或让 panel 以 DSH 身份运行（后者等于扩大 DSH 面）；本阶段只记录为阻塞项，不改代码。
5. **链接对象和父目录都要保护**。只改 `icacls /L` 看到的目标 ACL 不够；必须用 `FILE_FLAG_OPEN_REPARSE_POINT` 句柄改链接对象自身，并收紧父目录。
6. **父目录 `D:\iT` 必须重建 DACL**。只给子目录加显式 ACE 不够；父目录 AU Modify 含 DELETE，普通用户可以删除/替换子项。第十六阶段已经证明“窄修原文”不可行，方案 A 也必须面对这个前提。

### 4.3 访问检查要点

Windows 访问检查对 restricted token 使用“两遍”逻辑：

- 第一遍用正常 `TokenGroups`/`TokenUser` 做常规访问检查；
- 第二遍用 `RestrictedSids` 做限制检查；
- 两遍都通过才允许。

因此：

- 数据 ACL 不能再保留 AU/BU 的 Allow ACE；否则第一遍就放行。
- DSH SID 必须在 restricted SIDs 中，并且数据 ACL 授予它。
- 不能只靠“禁用 BA”就认为普通用户 ACL 不再生效；AU/BU 仍在 token 里，必须从敏感 ACL 中移除。

## 5. 兼容性检查清单

方案 A 进入隔离 VM 后必须验证：

| 项 | 预期 | 失败含义 |
|---|---|---|
| DSH 启动 | 成功 | 令牌/特权/桌面/环境块问题 |
| DSH UI | 可见、可交互 | `winsta0\default`/桌面/完整性 |
| DSH 读程序目录 | 成功 | 未授予 DSH SID RX |
| DSH 写程序目录 | 拒绝 | 未移除 Administrator 用户 F |
| DSH 读/写数据 | 成功 | 数据 ACL/owner/完整性 |
| DSH 写 settings | 成功（仅 DSH） | settings ACL/白名单/临时文件 |
| DSH 写代码 | 拒绝 | 代码 ACL 仍宽 |
| DSH 删除父目录子项 | 拒绝 | `D:\iT` 父级未重建 |
| DSH 重定向链接 | 拒绝 | 链接对象/父目录未收紧 |
| NapCat 启动 | 成功或明确失败码 | 令牌/QQ 登录/配置 ACL |
| QQ 登录 | 未验证；需真实账号/人工 | 不能用生产账号做自动化 |
| 本地模型 | 成功/端口可达 | local-model-server 令牌/代码 |
| 语音 | 成功/目录可达 | voiceDir/服务端点 |
| ComfyUI | HTTP 回环可达 | 8188/工作流/权限 |
| panel 读 settings | 成功（需改造） | 当前 panel 直读/直写会冲突 |
| panel 写 settings | 只经 DSH API | 当前直写会冲突 |
| 启动门失败 | 不启动 DSH | fail-closed |
| 重启/更新 | 管理员更新，DSH 不写 | 更新链 |

## 6. 残余风险

1. `TokenUser` 仍是 Administrator；任何仍对 Administrator 用户授权的路径都可能被访问。必须做全盘 ACL 审计，不能只看 DSH 目录。
2. `D:\iT` 父目录/其他父级仍可能宽；必须重建。
3. DSH 可能通过 `runas`/UAC 请求提权；如果用户批准，隔离失效。需要在产品层禁止/监控，非本阶段代码。
4. DSH 插件代码即使只读，仍会以 DSH 身份执行；插件漏洞仍可读写 DSH 数据。方案 A 只隔离“写代码/越界”，不隔离“插件逻辑”。
5. `CreateProcessAsUser`/`CreateProcessWithTokenW` 的权限、桌面、环境块兼容性未实测。
6. 启动门只验证创建时 token；运行中文件替换需要额外完整性监控。
7. 管理员（DEPLOY）仍可改代码/ACL；方案 A 不是“防管理员”，是“防普通用户 + 限制 DSH 运行时”。
8. 方案 A 的 owner 处理（TokenOwner 仍是 Administrator，或改为 DSH SID）未验证；新文件 owner 可能导致 owner rights 绕过 ACL，必须在 VM 中验证。

## 7. 方案 A 的准入门槛

只有同时满足以下条件，方案 A 才能进入“可实施”评估：

- 启动门在 VM 中 fail-closed 通过；
- DSH 程序目录写被拒绝；
- DSH 数据/设置写正常，panel 不破坏；
- 父目录/链接替换被拒绝；
- NapCat/QQ/模型/语音/ComfyUI 兼容性有明确结果；
- 全盘 ACL 审计证明没有残留 `Administrator` 用户宽 ACE；
- 龙娘明确选择方案 A。

当前以上均未完成；方案 A 仍是“设计候选”，不是可部署方案。
