# 第十七阶段：方案 B —— 独立标准账户隔离设计（仅设计，不实施）

> 本文是候选方案 B 的设计说明，不是选定结论，也不是生产账户创建脚本。龙娘尚未选定 A/B；本阶段不创建 `iT-DSH`、不改生产 ACL、不启动 DSH、不写生产代码。

## 1. 目标与边界

方案 B 的目标：为 DSH 建立一个**独立本地标准账户** `iT-DSH`，DSH 以该账户的普通用户令牌运行，不再以 Administrator 运行。

- 账户类型：本地标准用户（Local User），不属于 `BUILTIN\Administrators`；
- 令牌：`TokenUser = iT-DSH`；`TokenGroups` 含 `BUILTIN\Users`、`NT AUTHORITY\Authenticated Users`，不含 BA；
- 完整性：Medium；
- DSH 程序目录：`iT-DSH` 读/执行；
- DSH 代码目录：`iT-DSH` 读/执行，不写；
- DSH 数据目录：`iT-DSH` 读写；
- 启动：由 launcher 以管理员身份 `LogonUser` + `CreateProcessAsUser`（或 `CreateProcessWithLogonW`）创建；
- 启动门：先挂起、验证 token/路径/哈希，再 Resume。

方案 B 不解决：

- 不自动提供 QQ 登录、模型下载、ComfyUI 安装；
- 不把 panel/管理端改成非管理员；panel 仍是管理员进程，需要单独改造；
- 不修改生产账户/ACL；所有账户创建只在隔离 VM 中做。

## 2. 账户设计

| 项 | 设计 |
|---|---|
| 用户名 | `iT-DSH` |
| 类型 | 本地标准用户 |
| 组 | `Users`；可选自定义 `iT-DSH-Restricted`（用于 ACL 标记） |
| 管理员 | 否 |
| 密码 | 随机高熵；存 Windows Credential Manager / DPAPI；不写明文、不进命令行 |
| 登录类型 | 交互式（DSH 需要桌面 UI）；如用计划任务则 `SeBatchLogonRight` |
| 用户权利 | 保留交互登录；拒绝远程桌面/网络登录（按需）；不授予 `SeDebug`、`SeBackup`、`SeRestore`、`SeTakeOwnership`、`SeLoadDriver`、`SeImpersonate`、`SeAssignPrimaryToken`、`SeIncreaseQuota`、`SeTcb` |
| 账户生命周期 | VM 中创建/禁用/删除；生产创建属于生产变更，本阶段不做 |
| Profile | `C:\Users\iT-DSH`；首次登录创建；可选用 `LoadUserProfile` |
| AppData | `C:\Users\iT-DSH\AppData\Roaming` / `Local`；DSH Electron 配置迁移/重定向待验证 |

### 2.1 为什么不能只建账户不改程序目录

当前 DSH 程序目录：

`C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness`

ACL 只有 SYSTEM / BA / `SK-...Administrator` FullControl，**没有 `BUILTIN\Users` 读执行 ACE**。`iT-DSH` 不属于 Administrator，也没有 BU 授权，因此直接启动会读不到 exe/资源。

方案 B 必须做以下之一：

1. 把 DSH 安装/复制到共享位置（例如 `C:\Program Files\DeepSeek Harness`），给 `iT-DSH` RX；或
2. 给当前程序目录增加 `iT-DSH:(RX)`，并保证 `C:\Users\Administrator` 路径可遍历；
3. 不采用“把 iT-DSH 加入 Administrators”这种退化方案。

当前程序目录还包含 `SK-...Administrator:(F)`；如果保留，iT-DSH 仍不能写（因为不是该用户），但 Administrator 用户可写；方案 B 的隔离不依赖这一条，仍需在部署时移除/收紧。

## 3. 启动链设计

### 3.1 推荐：LogonUser + CreateProcessAsUser

launcher（管理员）执行：

1. 从 Credential Manager 读取 `iT-DSH` 凭据；
2. `LogonUser(L"iT-DSH", L".", password, LOGON32_LOGON_INTERACTIVE, LOGON32_PROVIDER_DEFAULT, &hToken)`；
3. `LoadUserProfile(hToken, &pi)`；确保 `%USERPROFILE%`/AppData 可用；
4. `CreateProcessAsUser`：
   - `CREATE_SUSPENDED | CREATE_UNICODE_ENVIRONMENT | CREATE_NEW_PROCESS_GROUP`
   - `lpDesktop = "winsta0\\default"`
   - `bInheritHandles = FALSE`
   - 绝对 DSH 路径；最小环境块；工作目录白名单；
5. 启动门：挂起状态查询 token：
   - `TokenUser = iT-DSH`；
   - 不含 BA；
   - `TokenIntegrityLevel = Medium`；
   - `TokenElevation = FALSE`；
   - `QueryFullProcessImageName` = 预期路径；
   - 启动前 SHA256 = 当前 SHA256；
   - 任一项失败：Terminate，不启动；
6. 通过后 `ResumeThread`；
7. 退出时 `UnloadUserProfile`，关闭 token。

`LogonUser` 需要 `SeTcbPrivilege` 吗？交互式登录通常不需要；`CreateProcessAsUser` 需要 `SeAssignPrimaryTokenPrivilege` 和 `SeIncreaseQuotaPrivilege`。launcher 管理员令牌通常具备但可能 Disabled，需要临时启用；必须在 VM 实测。若不可用，评估 `CreateProcessWithLogonW`：

- 需要凭据；
- `LOGON_WITH_PROFILE` 会加载 profile；
- 进程在调用者会话/桌面运行；`lpDesktop` 可指定；
- 不支持 `CREATE_SUSPENDED` 的启动门？需要实测；若不能挂起，只能用“创建后立刻查询 token + 失败即终止”，不如挂起方案严格。

### 3.2 桌面/会话

DSH 是 GUI 应用，必须出现在交互桌面：

- `winsta0\default`；
- 若 `CreateProcessAsUser` 在 launcher 的 session 内，DSH 使用同一 session；iT-DSH 的桌面/配置需可访问；
- 若使用计划任务 “run only when user is logged on”，需要 iT-DSH 登录会话；这会引入另一个交互登录，需评估；
- 若使用服务 session 0，GUI 不可见，不符合“桌宠/面板”需求；不采用。

### 3.3 启动门

与方案 A 相同：**先挂起、验证、再放行**。方案 B 的验证重点：

- `TokenUser` 必须是 `iT-DSH`，不是 Administrator；
- `TokenGroups` 不含 BA；
- `TokenIntegrityLevel` Medium；
- `TokenElevation` FALSE；
- `TokenType` Primary；
- 进程路径/哈希；
- 关键特权不存在；
- 任何失败 → 不启动 DSH，记录错误码。

## 4. ACL 设计（方案 B）

> 以下为设计目标，不是当前 ACL；本阶段没有修改生产。

### 4.1 程序/代码

| 对象 | Owner | 允许 | 禁止 |
|---|---|---|---|
| DSH 程序目录/exe | BA | BA/SYSTEM Full；iT-DSH RX | iT-DSH 写；AU/BU 写 |
| `D:\iT\digital-life-core` | BA | BA/SYSTEM Full；iT-DSH RX | iT-DSH/AU/BU 写 |
| `D:\iT\dsh-im-bridge` | BA | BA/SYSTEM Full；iT-DSH RX | iT-DSH/AU/BU 写 |
| `web-ui` / `package.json` / `node_modules` | BA | BA/SYSTEM Full；iT-DSH RX（如 DSH 需要读） | iT-DSH/AU/BU 写 |
| `NapCat.52230.Shell` exe/dll | BA | BA/SYSTEM Full；iT-DSH RX | iT-DSH/AU/BU 写 |
| `dsh-runtimes` / `electron` | BA | BA/SYSTEM Full；iT-DSH RX | iT-DSH 写 |
| launcher | BA | BA/SYSTEM Full | iT-DSH 访问；AU/BU 写 |

### 4.2 数据/配置

| 对象 | Owner | 允许 | 禁止 |
|---|---|---|---|
| `D:\iT\dsh-home` 根 | iT-DSH | iT-DSH Modify；SYSTEM Full | BA/AU/BU 读写 |
| `im-bridge` 数据（settings/messages/log） | iT-DSH | iT-DSH Modify；SYSTEM Full | BA/AU/BU；panel 直写 |
| `sessions`/`attachments`/`storages`/`cache` | iT-DSH | iT-DSH Modify；SYSTEM Full | BA/AU/BU |
| `profiles\desktop\package.json`/`cordis*.yml`/`node_modules` | BA | BA/SYSTEM Full；iT-DSH RX | iT-DSH 写（防止插件代码被 DSH 改写） |
| `digital-life-state` | iT-DSH | iT-DSH Modify；SYSTEM Full | BA/AU/BU |
| `dsh-pet`/voice-cache | iT-DSH | iT-DSH Modify；SYSTEM Full | BA/AU/BU |
| `D:\iT\NapCat.52230.Shell\config` | iT-DSH | iT-DSH Modify；SYSTEM Full | 父目录/链接对象写 |
| `D:\iT` 父目录 | BA | BA/SYSTEM Full；BU RX（遍历） | AU Modify；DELETE_CHILD |

### 4.3 关键点

1. **DSH 数据根不能继续 AU Modify**；否则 iT-DSH 仍是 AU，能写；且普通用户也能写。必须重建 DACL。
2. **profile 的代码/配置与可变数据要分开**。当前 `profiles\desktop` 同时包含 `package.json`、`cordis*.yml`、`node_modules` 和运行数据；若整个 profile 给 iT-DSH Modify，DSH 可改写自己的插件代码。方案 B 需要拆分：
   - 代码/配置只读（iT-DSH RX）；
   - sessions/storages/cache 可写；
   - 或者把 profile 复制到 `D:\iT\dsh-code\profiles` 只读，数据走 `dsh-home`。
3. **AppData 迁移**：DSH Electron 当前使用 `C:\Users\Administrator\AppData\Roaming\@deepseek-ai`（Junction 到 `D:\iT\dsh-cache\roaming\@deepseek-ai`）。iT-DSH 的 `%APPDATA%` 是 `C:\Users\iT-DSH\AppData\Roaming`；需要：
   - 在 iT-DSH profile 下创建同名目录/链接；
   - 或让 DSH 使用 `--user-data-dir`/配置指向 `D:\iT\dsh-cache`；
   - 目标 ACL 必须给 iT-DSH；当前目标 AU Modify，普通用户可写。
4. **QQ/NapCat**：iT-DSH 需要 `QQ.exe`/`NapCatWinBootMain.exe` RX，以及 `C:\Users\iT-DSH\AppData\Roaming\QQ` 配置；QQ 可能需要注册表 `HKCU`；如果 NapCat 注入需要管理员，方案 B 不兼容，必须实测。
5. **panel**：panel 仍是管理员；若 DSH 数据只给 iT-DSH，panel 不能直接读/写 settings/state。方案 B 也必须把 panel 改成调用 DSH API，或把 panel 降为标准用户；本阶段不改代码。

## 5. 兼容性检查清单

| 项 | 预期 | 失败含义 |
|---|---|---|
| iT-DSH 登录/Profile | 成功 | 账户/权利/profile 问题 |
| DSH 启动 | 成功 | 程序目录 RX/路径遍历/桌面 |
| DSH UI | 可见 | session/desktop |
| DSH 读程序 | 成功 | 程序目录无 iT-DSH RX |
| DSH 写程序/代码 | 拒绝 | ACL 仍宽 |
| DSH 写数据/settings | 成功 | 数据 ACL/owner |
| DSH 读 `dsh-home` 代码 | 成功 | profile 代码 RX |
| DSH 写 profile 代码 | 拒绝 | profile 未拆分 |
| DSH 删除父目录 | 拒绝 | `D:\iT` 父级未重建 |
| 链接替换 | 拒绝 | 链接对象/父目录未收紧 |
| NapCat 启动 | 成功/明确失败 | NapCat 需要管理员/QQ 配置 |
| QQ 登录 | 人工/测试账号 | 不能使用生产账号自动化 |
| 本地模型 | 成功 | 程序/运行时/端口 |
| 语音 | 成功 | voiceDir/端点 |
| ComfyUI | HTTP 可达 | 本地服务/端口 |
| panel 读/写 | 需改造 | 当前 panel 直写会冲突 |
| 更新 | 管理员更新，iT-DSH 不写 | 程序目录/代码 ACL |
| 账户禁用/删除 | 可回滚 | 凭据/Profile 残留 |

## 6. 残余风险

1. 新增账户、密码、Profile、AppData 迁移会改变现有用户体验；需要产品层接受。
2. DSH 程序目录在 Administrator profile 下；iT-DSH 访问需要路径遍历/ACL 修改；不移动到共享位置会增加脆弱性。
3. QQ/NapCat 可能需要管理员权限；如果必须，方案 B 不成立或需要拆分 NapCat 代理。
4. 本地模型/语音/ComfyUI 可能需要 GPU/驱动/端口/用户配置；标准账户是否可访问未实测。
5. panel 与 DSH 数据直写冲突；不改造 panel，方案 B 会破坏现有面板。
6. 账户凭据管理是新的高价值目标；必须使用 Credential Manager/DPAPI，不能明文。
7. 账户被禁用/删除后，Profile 数据/缓存可能残留；需要清理策略。
8. 方案 B 只隔离 DSH 与管理员/普通用户；管理员仍可改代码/ACL；不是防管理员。

## 7. 方案 B 的准入门槛

- iT-DSH 能登录并加载 profile；
- DSH 程序目录/代码 RX，写拒绝；
- DSH 数据/settings 正常，panel 不破坏；
- NapCat/QQ/模型/语音/ComfyUI 兼容性有明确结果；
- 启动门 fail-closed；
- 账户/凭据/Profile 生命周期可回滚；
- 龙娘明确选择方案 B。

当前以上均未完成；方案 B 仍是“设计候选”，不是可部署方案。
