# 第十七阶段：隔离 VM 测试架构（设计）

> 本文只描述测试环境应如何搭建；本阶段**没有**创建 VM、没有建账户、没有启动 DSH/QQ/NapCat/panel、没有修改生产 ACL。所有测试必须在隔离 VM 中执行，不得在生产 `SK-20260803JBVI` 上执行。

## 1. 目标

用一台与生产隔离的 Windows VM，验证：

1. 方案 A 的受限令牌是否能构造、验证、启动 DSH，且 fail-closed；
2. 方案 B 的独立账户是否能登录、启动 DSH，且不破坏 QQ/NapCat/模型/语音/ComfyUI；
3. 两种方案下，DSH 是否能读程序/代码、写数据/settings、拒绝写程序/代码、拒绝越界访问；
4. 父目录/链接/junction 的替换与删除是否被阻止；
5. panel/settings 直写耦合是否被暴露；
6. 回滚/快照是否可恢复。

## 2. 主机与 VM

| 项 | 设计 |
|---|---|
| 宿主机 | 现有 Windows 11 主机；Hyper-V 已可用（前序阶段使用过 Hyper-V 准备包） |
| VM 版本 | Generation 2；Windows 11 24H2（或与生产同版本） |
| vCPU / 内存 | 4 vCPU / 8 GB（最低）；DSH + QQ + ComfyUI 可升 16 GB |
| 系统盘 | 100 GB VHDX，动态扩展 |
| 数据盘 | 200 GB VHDX；测试数据/代码 fixture |
| 证据盘 | 50 GB VHDX，测试结束挂载只读；或受控导出 |
| 网络 | 内部交换机 `iT-Lab-Int`；无外网；仅回环测试端口；必要时临时 NAT 仅用于安装签名程序 |
| 快照 | `Baseline`、`AfterAccount`、`AfterACL`、`AfterDSH`、`AfterQQ`、`AfterPanel`；每组测试前恢复 |
| 集成服务 | 关闭共享剪贴板、共享驱动器、共享文件夹；保留心跳/时间同步 |
| 宿主访问 | 不使用生产 `D:\iT` 直通；不映射生产盘；不挂载生产 `dsh-home` |

## 3. 账户与信任边界

| 账户 | 类型 | 用途 |
|---|---|---|
| `iT-Admin` | VM 本地管理员 | 部署/ACL/启动器原型；模拟 DEPLOY |
| `iT-DSH` | VM 本地标准用户 | 方案 B 的 DSH 运行身份 |
| `iT-User` | VM 本地标准用户 | 模拟普通已认证用户；测试写入/替换/越界 |
| `iT-Audit` | VM 本地标准用户 | 只读取证/哈希；不能改 ACL |

不创建生产账户；不在生产建 `iT-DSH`；VM 账户与生产账户同名也不影响生产。

## 4. 数据与代码 fixture

### 4.1 数据 fixture

不使用生产 `D:\iT\dsh-home` 的真实内容。用 synthetic fixture 复刻结构：

- `D:\Lab\dsh-home`；
- 一级目录：`profiles`、`sessions`、`storages`、`im-bridge`、`attachments`、`dsh-pet`、`dsh-runtimes`、`electron`、`cache`、`agents`、`im-bridge-chats`、`.dsh-meow`、`whale-*`；
- 文件：用 dummy JSON/文本/二进制占位；不复制生产 `.credentials.yaml`、`.env`、sessions、messages、settings、token 备份；
- 目录深度/文件数量可缩小（例如 10% 规模）；性能测试另设；
- 文件内容标记 `LAB_DUMMY`；禁止放入真实凭据。

### 4.2 代码 fixture

- `D:\Lab\digital-life-core`：复制生产代码树，但排除 `.env`、`.credentials*`、`settings.json*`、`sessions`、真实模型/语音缓存；
- `D:\Lab\dsh-im-bridge`：复制代码（`index.js`、`local-model-server.mjs`、`comfyui-runtime.js` 等），排除 `settings.json*`、`messages.json`、`bridge.log`；
- `D:\Lab\web-ui`：复制 `package.json`、`server`、`src`、`node_modules`（或用 lockfile 安装）；
- `D:\Lab\NapCat`：复制 exe/dll/bat（QQ 用测试安装）；
- `D:\Lab\dsh-home` 的 profile `package.json` 用测试副本，`dsh-im-bridge` 指向 `D:\Lab\dsh-im-bridge`；
- 所有代码 fixture 计算 SHA256，写入 manifest；测试前校验。

### 4.3 DSH 程序

- 使用签名安装包/安装目录的测试副本；程序目录放在 `C:\Program Files\DeepSeek Harness-Lab` 或 `D:\Lab\Program`；
- 不使用生产 `C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness` 作为 DSH 运行目录（避免管理员 profile 依赖）；
- 记录 exe SHA256/签名；启动门校验。

## 5. 测试工具

| 工具 | 位置 | 用途 |
|---|---|---|
| `TokenProbe.exe` | `C:\Lab\Harness` | P/Invoke 读取 TokenUser/Groups/RestrictedSids/Integrity/Elevation/Privileges/Session/ImagePath；输出 JSON |
| `AccessProbe.exe` | `C:\Lab\Harness` | 读/写/删除/重命名/创建链接/打开 junction；输出每项 ACCESS_DENIED/OK |
| `StartupGateProbe.exe` | `C:\Lab\Harness` | 原型：创建 suspended 进程、验证 token、失败终止、成功 resume；仅 VM |
| `AclSnapshot.ps1` | `C:\Lab\Harness` | `Get-Acl` + `icacls /L` + `fsutil` 快照 |
| `HashManifest.ps1` | `C:\Lab\Harness` | SHA256 manifest；测试前后对比 |
| `RunCase.ps1` | `C:\Lab\Harness` | 按 CSV 执行、采集证据、失败即停 |

所有工具只写入 `D:\Lab\Evidence`；不写生产。工具本身不需要签名；但必须记录哈希/源码。TokenProbe/AccessProbe 不得包含提权/绕过功能。

## 6. 测试阶段

### Phase 0：基线

- 恢复 `Baseline` 快照；
- 记录 OS 版本、账户、ACL、卷、进程、网络；
- 确认无生产盘映射、无生产凭据、无外网（除安装窗口）。

### Phase 1：静态/ACL 基线

- 对 `D:\Lab` 全树做 ACL 快照；
- 确认 `D:\Lab` 父目录/链接/程序目录的初始状态；
- 记录 SHA256 manifest。

### Phase 2：方案 A 令牌

- 用 VM `iT-Admin` 运行 `StartupGateProbe` 构造 restricted token；
- 启动 `TokenProbe` 子进程；
- 验证 TokenUser/BA/RestrictedSids/Integrity/Elevation/Privileges；
- 故意构造失败 token（BA 未禁用/无 restricted SID/High integrity），确认启动门拒绝。

### Phase 3：方案 A 访问矩阵

- 以 A token 运行 `AccessProbe`；
- 测试程序读/写、代码读/写、数据读/写、settings/state、父目录删除、链接重定向；
- 记录每项结果；任何预期拒绝变成允许 → 失败。

### Phase 4：方案 B 账户

- 在 VM 创建 `iT-DSH`（仅 VM）；配置密码/权利/profile；
- `LogonUser` + `LoadUserProfile` + `CreateProcessAsUser` 启动 `TokenProbe`；
- 验证 TokenUser=iT-DSH、无 BA、Medium、FALSE；
- 测试程序/代码/数据/ACL 与 A 相同的矩阵；
- 记录 profile/AppData 路径。

### Phase 5：DSH 兼容性（A 和 B 各一轮）

- 启动 DSH（测试配置/测试数据）；观察 UI/日志；
- 检查是否启动 NapCat、local-model-server、Electron helper；
- 不使用真实 QQ 账号；只到登录窗口/测试账号；
- 检查 settings 是否被 DSH/panel 写入；检查 `settings.json.tmp`；
- 检查会话/附件/语音缓存写入；
- 检查 ComfyUI 回环 8188（如已安装测试 ComfyUI）。

### Phase 6：NapCat/QQ

- 启动 NapCat/QQ 测试实例；
- 记录进程树/token/端口；确认是否继承 A/B 的 token；
- 只测试登录窗口/测试账号；不使用生产 QQ 号；
- 若 NapCat 要求管理员，记录为 B 的兼容性失败候选；
- 不发送真实消息、不读取真实聊天记录。

### Phase 7：模型/语音/ComfyUI

- 启动 `local-model-server.mjs`（测试端口，不用生产端口）；
- 检查 health/端口；
- 语音：使用测试 voiceDir/测试文本；不合成真实用户语音；
- ComfyUI：使用测试实例/空工作流；仅回环；不连生产；
- 记录端点、进程、文件访问。

### Phase 8：panel/管理端

- 以 `iT-Admin` 启动 panel 测试副本；
- 观察 panel 读/写 settings/state 是否绕过 DSH；
- 测试 panel 在 DSH 数据 ACL 收紧后是否失败；
- 记录需要改造的调用点（`bridge.mjs` 第 596 行等）。

### Phase 9：跨身份/越界

- `iT-User` 尝试写程序/代码/数据/链接/父目录；
- `iT-Admin`（DEPLOY）尝试读 DSH 数据；
- A token / B token 尝试读 `iT-Admin` 的部署目录；
- 记录每项结果；预期按设计拒绝。

### Phase 10：回滚

- 恢复 `Baseline`；删除测试账户/profile；恢复 ACL/测试数据；
- 确认无残留服务/进程/端口/计划任务；
- 记录回滚证据。

## 7. 证据与判定

- 每个 case 输出 `CaseId.json` + `stdout.txt` + `acl-before.txt`/`acl-after.txt`；
- 成功判定：`Expected` 全部满足，且无生产副作用；
- 失败判定：任一预期拒绝变允许、启动门未拒绝、DSH 无法启动、panel/QQ/模型/语音/ComfyUI 关键流程失败；
- 测试结束后只把脱敏证据导出到 stage17 `evidence`；不导出真实凭据/聊天/语音。

## 8. 安全约束

1. 不把生产 `D:\iT` 挂载/映射到 VM；
2. 不复制生产 `.credentials.yaml`、`.env`、settings、sessions、messages、token 备份；
3. 不使用生产 QQ 账号；不发送真实消息；
4. 不在生产创建 `iT-DSH`；不在生产改 ACL；
5. 不在 VM 中执行生产 launcher/panel/DSH 数据写入；
6. 测试端口使用非生产端口（例如 18787/18188/152230），避免与生产 8787/8188/9222 冲突；
7. 测试前快照，失败即回滚；
8. 任何“为了测试而临时放宽 ACL”的操作，必须在同一 case 内恢复，并记录 before/after。
