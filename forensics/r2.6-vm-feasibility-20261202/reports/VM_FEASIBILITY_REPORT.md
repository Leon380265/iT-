# R2.6 独立测试环境可行性报告

- 文档编号：R2.6-VM-FEAS-20261202
- 调查日期：2026-12-02（Asia/Seoul）
- 调查对象：当前 Windows 本机（主机名/用户名已脱敏）
- 调查性质：只读能力调查与方案设计，不实施任何系统级变更
- 关联任务：R2.6 REV2 真实 DSH 测试前 C 项阻塞
- 结论状态：**C 项仍为 BLOCKED；当前机器不能直接建立独立 VM 或启用 Windows Sandbox**

---

## 1. 结论摘要

当前机器是 **Windows 11 专业版 64 位、Build 26100、UEFI/GPT、已激活**，CPU 为 **AMD Ryzen 5 5600（6 核 12 线程）**，具备 **AMD-V/VM Monitor Mode Extensions 与 SLAT**，内存约 **15.91 GiB**，D 盘剩余 **271.7 GiB**，当前进程为 **管理员 High Mandatory Level**。从操作系统版本、CPU 指令集、内存和磁盘看，机器“理论上支持” Hyper-V 与 Windows Sandbox。

但存在一个硬阻塞：**固件虚拟化当前关闭**。`systeminfo` 明确显示 `Virtualization Enabled In Firmware: No`，`Win32_Processor.VirtualizationFirmwareEnabled=False`，`HypervisorPresent=False`；同时 `Containers-DisposableClientVM`、`Microsoft-Hyper-V-All`、`VirtualMachinePlatform` 等可选功能全部为 `Disabled`，匹配的功能包数量为 **0**，即功能负载尚未随系统安装。

因此：

1. **当前不能启用 Windows Sandbox 或 Hyper-V**，除非先进入 BIOS/UEFI 打开 AMD SVM/虚拟化，再启用 Windows 功能并重启。
2. **当前不能建立独立 Hyper-V VM**，也不能用 Windows Sandbox 代替。
3. **仅复制 DSH 目录不构成隔离**：同一 Windows 内核、同一管理员上下文、同一 `D:\iT` 文件系统、共享环境变量，且主机防火墙全部关闭，不能作为 R2.6 的“独立测试环境”。
4. 若必须继续，建议二选一：**独立物理 Windows 测试机**（首选），或在当前机器上完成 BIOS + Hyper-V + 重启 + 私有虚拟交换机后建 VM。两者都需要老大批准，不能在“只调查”轮次内实施。

---

## 2. 调查方法与边界

本轮只执行只读命令：

- `Get-CimInstance Win32_OperatingSystem / Win32_ComputerSystem / Win32_Processor / Win32_LogicalDisk / Win32_BIOS / Win32_Tpm`
- `systeminfo`、`bcdedit /enum {current}`、`Get-WindowsOptionalFeature -Online`
- `Get-WindowsPackage -Online`（只筛选 Sandbox/Hyper-V/VirtualMachinePlatform 相关包）
- `Get-Service`、`Get-Process`、`netstat -ano`、`Get-NetAdapter`、`Get-NetFirewallProfile`
- 读取 DSH 安装目录/生产 home 的**文件名、体积、数量、哈希**；不读取 `.credentials.yaml`、`.env` 或任何 sessions/memory/QQ 聊天内容
- 从只读 `app.asar` 提取 `@deepseek-ai/dsh-home-paths` 与 CLI 文档，用于确认 `DSH_HOME`/profile 能力

本轮未执行：

- 未启用任何 Windows 功能
- 未安装/卸载任何 VM 软件
- 未修改任何防火墙规则
- 未重启主机
- 未启动/重启 DSH 或小鱼
- 未复制生产凭据、sessions、memory、QQ 私聊
- 未连接任何生产服务
- 未修改生产源码或配置
- 未进行真实 DSH 工具调用

---

## 3. 当前环境基线

### 3.1 操作系统与固件

| 项目 | 观测值 | 判定 |
|---|---|---|
| 产品名 | Microsoft Windows 11 专业版 | 支持 Hyper-V/Sandbox 的版本 |
| 版本/Build | 10.0.26100 / 26100 | Windows 11 24H2 代际 |
| 架构 | 64 位 | 满足 |
| 固件类型 | UEFI | 满足 Gen 2 VM/现代启动 |
| 磁盘分区 | GPT / NVMe | 满足 |
| Secure Boot | 当前 False | 不是 VM 阻塞项，但安全姿态偏低 |
| TPM | 存在，Spec 2.0 | Windows 11 客户机可用 vTPM 方案 |
| VBS | 未启用 | 与 Hyper-V 不冲突，但当前无虚拟化安全 |
| 激活 | LicenseStatus=1，RETAIL | 主机已激活；客户机授权另算 |

### 3.2 CPU、内存、磁盘

| 项目 | 观测值 | 判定 |
|---|---|---|
| CPU | AMD Ryzen 5 5600 6-Core | 满足 |
| 物理核/逻辑处理器 | 6 / 12 | 可分配 4 vCPU |
| VM Monitor Mode Extensions | True | CPU 支持 AMD-V |
| SLAT | True | 满足 Hyper-V 硬性要求 |
| 固件虚拟化 | **False** | **硬阻塞** |
| 内存总量 | 16,685,440 KB ≈ 15.91 GiB | 可跑 6 GiB VM，但余量紧 |
| 当前可用物理内存 | 5,454,052 KB ≈ 5.13 GiB | 建 VM 前需关闭重负载应用 |
| C: | 200 GiB，剩余 108.8 GiB | 可容纳 Sandbox/系统缓存 |
| D: | 731.2 GiB，剩余 271.7 GiB | 可容纳 80 GiB VM + DSH 副本 |

### 3.3 虚拟化功能与服务

| 项目 | 观测值 |
|---|---|
| `Containers-DisposableClientVM`（Windows Sandbox） | Disabled |
| `Microsoft-Hyper-V-All` | Disabled |
| `Microsoft-Hyper-V-Hypervisor` | Disabled |
| `Microsoft-Hyper-V-Services` | Disabled |
| `VirtualMachinePlatform` | Disabled |
| `Microsoft-Windows-Subsystem-Linux` | Disabled |
| `Containers` | Disabled |
| 匹配的 Windows 功能包 | 0 个 |
| Hyper-V 客户集成服务 | 8 个存在，全部 Stopped/Manual |
| vmms / vmcompute | 未运行 |
| `HypervisorPresent` | False |
| BCD `hypervisorlaunchtype` | 未设置 |

说明：Hyper-V 客户集成服务存在，只能说明系统带有相关服务定义，不能说明 Hyper-V 已启用；真正判断以 `HypervisorPresent=False`、功能状态和 `systeminfo` 为准。

### 3.4 网络与安全现状

| 项目 | 观测值 | 影响 |
|---|---|---|
| 物理网卡 | 1 个 Realtek 千兆网卡，已连接 | 正常上网 |
| IPv4/网关/DNS | 已配置 | 有出站能力 |
| Hyper-V vSwitch 管理命令 | 当前不可用 | 功能未启用 |
| 防火墙 Domain/Private/Public | **全部 Enabled=False** | 不能依赖主机防火墙做隔离 |
| 监听 443 的进程 | `Steam++.Accelerator` 绑定 0.0.0.0:443 | 本机已有网络代理类软件，隔离测试时要排除 |
| 其他 VM/容器软件 | 未发现 VMware/VirtualBox/Docker/BlueStacks/LDPlayer 等 | 无已知 hypervisor 冲突 |
| 反作弊服务 | `AntiCheatExpert` 存在，Stopped/Manual | 启用 Hyper-V 后需验证兼容性 |

**关键安全事实**：主机防火墙三个配置文件全部关闭。未来如果用 Hyper-V，绝不能依赖“主机防火墙阻断”作为唯一隔离手段；必须使用**Private 虚拟交换机（不接主机、不接外网）**，或独立物理机。

---

## 4. 能力判定（按要求四分类）

### A. 已经具备的能力

| 能力 | 证据 | 可用性 |
|---|---|---|
| Windows 11 专业版 64 位 | Caption/Build/OSArchitecture | 满足 Hyper-V/Sandbox 版本要求 |
| 管理员高完整性级别 | `whoami /groups` 显示 High Mandatory Level | 技术上有启用功能的权限 |
| CPU 支持 AMD-V | `VMMonitorModeExtensions=True` | 满足 |
| SLAT | `SecondLevelAddressTranslationExtensions=True`，systeminfo Yes | 满足 |
| 足够 CPU 核数 | 6 核 12 线程 | 可分配 4 vCPU |
| 足够内存（总量） | 15.91 GiB | 可跑 6 GiB VM，需关闭重负载应用 |
| 足够磁盘 | D 剩余 271.7 GiB | 可容纳 80 GiB VM + 应用副本 |
| UEFI/GPT/NVMe | 固件/磁盘观测 | 支持 Gen 2 VM |
| TPM 2.0 | Win32_Tpm SpecVersion 2.0 | 可做 Windows 11 客户机 vTPM |
| 无其他 hypervisor 冲突 | 未发现 VMware/VirtualBox/Docker 等 | 降低共存冲突 |
| DSH 安装副本可复制 | 安装目录 7,884 文件/1.05 GiB，含 runtime | 可作为独立安装副本 |
| DSH 支持独立 home | `DSH_HOME`、`DSH_AGENTS_HOME` 环境变量；`--profile`/`--from-default-profile` | 可建独立 profile |
| 生产 DSH/QQ/IM 当前未运行 | 进程扫描 0 个 | 当前基线较干净，但不等于隔离 |
| 生产凭据未复制 | 本轮只读元数据 | 符合约束 |

### B. 需要管理员授权的操作

| 操作 | 为什么需要授权 | 当前是否可做 |
|---|---|---|
| 进入 BIOS/UEFI 打开 AMD SVM | 固件级变更，需物理接触/维护窗口 | 未做，需批准 |
| 启用 `Containers-DisposableClientVM` 或 Hyper-V 功能 | 系统级可选功能变更 | 未做，需批准 |
| 创建 Hyper-V 虚拟交换机/VM | 需要 Hyper-V 管理权限与资源 | 未做，需批准 |
| 在一次性 VM 内配置防火墙/网络 | 本轮禁止改防火墙；未来也只能在隔离 VM 内做 | 未做，需批准 |
| 安装 Windows 11 客户机与 vTPM/Secure Boot | 需要 ISO、许可证、VM 配置 | 未做，需批准 |
| 复制 DSH 安装目录到测试 VM | 需要跨边界传输 1.05 GiB 文件 | 未做，需批准 |
| 建立本地测试账号/测试 profile | 需要账号与目录权限 | 未做，需批准 |

说明：当前进程虽然是管理员，但“技术权限”不等于“变更授权”。本轮用户明确要求只调查不实施。

### C. 需要重启的操作

| 操作 | 是否必须重启 | 说明 |
|---|---|---|
| BIOS/UEFI 打开 SVM/AMD-V | 是 | 保存退出后主机重启，硬件虚拟化才生效 |
| 启用 Hyper-V（`Microsoft-Hyper-V-All`） | 是 | 官方安装流程明确提示重启；hypervisor 在启动时加载 |
| 启用 Windows Sandbox（`Containers-DisposableClientVM`） | 通常是 | 功能启用/依赖组件安装后要求重启 |
| 启用 `VirtualMachinePlatform`/WSL 依赖 | 通常是 | 不是本方案首选，但同属虚拟化组件 |
| 安装 Windows 11 客户机 | 客户机多次重启 | 不影响主机，但测试窗口很长 |
| 设置/变更 BCD hypervisorlaunchtype | 是 | 当前未设置；启用 Hyper-V 后由系统配置 |

当前没有 CBS/WU 强制重启标记，但存在 24 条 `PendingFileRenameOperations`。这只说明“没有 CBS/WU 的强制标记”，**不能据此保证启用功能后不需要重启**；Hyper-V/Sandbox 自身就会要求重启。

### D. 当前无法实现的项目（含 BLOCKED）

| 项目 | 状态 | 原因 |
|---|---|---|
| 当前直接启用 Hyper-V | **BLOCKED** | 固件虚拟化 `No`；功能 Disabled；需 BIOS+功能+重启 |
| 当前直接启用 Windows Sandbox | **BLOCKED** | 同样依赖 BIOS 虚拟化；功能 Disabled；需重启 |
| 当前建立 Hyper-V VM | **BLOCKED** | 无 hypervisor、无 vSwitch 管理命令、无客户机镜像 |
| 当前建立“安全隔离”的同机目录副本 | **BLOCKED** | 同内核/同管理员/同文件系统，且主机防火墙全关，不能算隔离 |
| 当前实施默认拒绝出站网络 | **BLOCKED** | 无独立 VM/网络边界；不能改主机防火墙；不能用目录复制冒充 |
| 复制生产 home 作为测试数据 | **禁止** | 含 `.credentials.yaml`、`.env`、sessions、memory、QQ 聊天 |
| 真实 DSH 工具调用测试 | **BLOCKED** | 没有隔离环境；本轮也禁止启动 DSH/真实工具调用 |
| 验证 DSH 桌面端单实例/Electron userData 隔离 | **未验证** | 需要实际启动副本；本轮禁止启动 |
| 客户机 Windows 授权 | **未落实** | 主机 RETAIL 激活不等于客户机授权；需评估版/独立授权 |
| 物理进入 BIOS 并确认 SVM 可改 | **未验证** | 未确认 BMC/IPMI；通常需现场键鼠显示器；OEM 锁定未知 |

---

## 5. Windows Sandbox 可行性

### 5.1 官方条件与当前差距

官方要求：Windows 11/10 1903+、Pro/Enterprise/Education（Home 不支持）、BIOS 开启虚拟化、至少 4 GiB RAM（建议 8 GiB）、至少 1 GiB 空闲磁盘、至少 2 核（建议 4 核超线程）。当前：

| 条件 | 当前 | 判定 |
|---|---|---|
| Windows 11 Pro | 是 | 满足 |
| BIOS 虚拟化 | **否** | 不满足 |
| RAM ≥4 GiB | 15.91 GiB | 满足 |
| 磁盘 ≥1 GiB | C 剩余 108.8 GiB | 满足 |
| 核心 ≥2 | 6 核 12 线程 | 满足 |
| 功能已启用 | Disabled | 不满足 |
| 功能负载已安装 | 匹配包 0 | 不满足，需 WU/ISO |
| 重启 | 未做 | 需要 |

### 5.2 判定

- **当前不能运行 Windows Sandbox**，不是“配置问题”，是固件虚拟化关闭 + 功能未启用 + 负载未安装。
- 即使完成 BIOS + 功能 + 重启，Sandbox 仍是**一次性桌面**：关闭即删除内容；不适合需要多轮会话、持久 profile、稳定证据目录的 R2.6 全流程。
- Sandbox 可用 `.wsb` 的 `<Networking>Disable</Networking>` 默认拒绝网络；官方明确默认网络是启用的，必须显式禁用。
- Sandbox 可作为“一次性 smoke test”或“隔离打开可疑文件”的方案，但不能替代独立 VM 的完整测试环境。

**结论：Windows Sandbox 不是 R2.6 的首选；只能作为 BIOS 打开后的临时补充。**

---

## 6. Hyper-V 可行性

### 6.1 官方条件与当前差距

| 条件 | 当前 | 判定 |
|---|---|---|
| Windows 11 Pro/Enterprise | 是 | 满足 |
| 64 位 + SLAT | 是 | 满足 |
| VM Monitor Mode Extensions | True | 满足 |
| BIOS/UEFI 虚拟化开启 | **否** | 不满足 |
| 内存 ≥4 GiB | 15.91 GiB | 满足，但需关应用 |
| Hyper-V 功能 | Disabled | 不满足 |
| 功能负载 | 0 个匹配包 | 不满足，需 WU/ISO |
| 重启 | 未做 | 需要 |

### 6.2 资源规划建议

| 资源 | 建议 | 依据 |
|---|---|---|
| vCPU | 4 | 宿主 6C/12T，留 2C 给宿主 |
| 内存 | 6 GiB 静态；若宿主关闭重负载可 8 GiB | 当前 free 5.13 GiB，6 GiB 会挤压宿主 |
| 系统盘 | 80 GiB 动态扩展 | D 剩余 271.7 GiB；OS+更新+DSH 足够 |
| 网络 | Private switch，不接外网/主机 | 主机防火墙全关，不能依赖防火墙 |
| 客户机 | Windows 11 Pro/Enterprise，Gen 2 + vTPM + Secure Boot | 贴近生产；需评估版/授权 |
| 快照 | 干净基线 1 个、测试后回滚 | 防止测试污染 |

### 6.3 判定

- 技术上**可以**在 BIOS 打开 SVM、启用 Hyper-V、重启后建 VM。
- 但这不是“本轮可完成”的工作：需要 BIOS 物理操作、系统功能变更、至少一次主机重启、客户机安装与授权。
- 启用 Hyper-V 会把主机变为 hypervisor 宿主，可能影响反作弊、网络代理、睡眠/电源、现有 VPN/加速器；必须在维护窗口做，并准备回滚。
- 当前主机防火墙全部关闭，Hyper-V 网络隔离必须用 **Private 虚拟交换机**（不创建主机 vNIC、不接物理网卡），不能靠防火墙规则。

**结论：Hyper-V 是当前机器唯一可行的“完整 VM”路径，但必须先解决固件虚拟化和功能负载，且需批准维护窗口。**

---

## 7. 独立 DSH 安装副本与独立 profile 的可行性

### 7.1 可复制的部分

| 对象 | 体积/指纹 | 可否复制 |
|---|---|---|
| DSH 安装目录 | 7,884 文件，1.05 GiB | 可复制到隔离 VM |
| `resources/app.asar` | 209,083,008 B，SHA256 `5EC8ACD9...D20F69` | 可复制并校验 |
| `resources/runtime` | 含 bin/cli/primary-runtime，node 24.21.0/pnpm 11.28.5 | 可复制 |
| `app.asar.unpacked` | 1,666 文件，约 253.8 MiB | 随安装目录复制 |
| 生产 `D:\iT\dsh-home` | 37,942 文件，1.19 GiB | **不可整体复制** |

### 7.2 不可复制的部分

生产 home 含：

- `.credentials.yaml`、`.env`
- `sessions`、`agents`
- `im-bridge`、`im-bridge-chats`
- `storages`、`whale-*`
- `D:\iT\dsh-home\im-bridge\memory-hub`、`learning-memory`、`calendar-memory` 等记忆数据

这些内容不能进入测试环境，也不能作为“独立 profile”的数据源。

### 7.3 DSH 自身的隔离能力（已从安装包源码确认）

`@deepseek-ai/dsh-home-paths` 明确支持：

- `DSH_HOME`：覆盖默认 `~/.dsh`
- `DSH_AGENTS_HOME`：覆盖共享 agent 配置根
- 优先级：显式配置 > 环境变量 > 默认
- 空/空白环境值视为未设置

CLI 文档明确支持：

- `dsh <name>` / `dsh --profile <name>`
- `dsh --profile <name> --from-default-profile <template>`
- `--dump-default-config`、`--dump-config`、`--dump-config-schema`（不启动即可检查配置树）
- `desktop` 是 Desktop 保留 profile 名称

因此，“独立安装副本 + 独立 home + 独立 profile”在 DSH 层面是可行的；但必须：

1. 复制安装目录，不复制生产 home；
2. 用进程级/机器级 `DSH_HOME`、`DSH_AGENTS_HOME` 指向测试目录；
3. 新建最小 profile，不从生产 `desktop` 复制；
4. 用 `--dump-config` 先做静态检查，再启动；
5. 在独立 VM 或独立 Windows 用户中运行，避免 Electron userData/单实例/文件权限串扰。

### 7.4 尚未验证的部分

- 复制后的 `DeepSeek Harness.exe` 在全新 home 下能否正常初始化 `desktop` profile（需启动，本轮禁止）。
- Electron 的 userData、单实例锁、自动更新是否完全受 `DSH_HOME` 控制（安装包内未找到 APPDATA 目录，不能据此断言）。
- `--dump-config` 对最小 profile 的具体输出（需运行 CLI，本轮未做）。
- 复制安装目录是否触发签名/更新/路径假设问题。

**结论：独立安装副本和独立 profile 在设计上可行，但不能用同机目录复制替代 VM 隔离；必须在 VM 内验证。**

---

## 8. 启用 Hyper-V/Sandbox 对现有服务的影响

| 影响面 | 可能影响 | 说明 |
|---|---|---|
| 主机启动 | hypervisor 在 boot 时加载，启动项/驱动变化 | 需要重启；失败时需安全模式/BCD 回滚 |
| 网络 | 新增虚拟交换机/虚拟网卡，路由/DNS 可能变化 | 使用 Private switch 可避免接外网，但仍可能新增网络接口 |
| 反作弊 | `AntiCheatExpert`/游戏反作弊可能拒绝 hypervisor 环境 | 需在批准前验证；不能假定兼容 |
| 网络代理 | `Steam++.Accelerator` 监听 0.0.0.0:443 | Hyper-V 网络变化可能冲突；测试时需明确不启动它 |
| 生产 DSH/IM/QQ/记忆 | 重启会中断；当前均未运行 | 当前未运行降低即时影响，但不等于可随意重启 |
| 电源/睡眠 | Hyper-V 可能改变睡眠/休眠行为 | 需在维护窗口验证 |
| 文件系统 | VM 若映射 `D:\iT` 会暴露生产数据 | 设计明确禁止映射生产目录 |
| 备份/快照 | VM 快照占 D 盘 | 80 GiB VM + 快照需预留空间 |

---

## 9. 替代方案比较

| 方案 | 隔离强度 | 当前可行性 | 成本/风险 | 适用性 |
|---|---|---|---|---|
| 独立物理 Windows 测试机 | 最高（物理分离） | 需额外硬件/授权；当前未提供 | 硬件成本、部署时间 | **首选**，最适合 R2.6 全流程 |
| 当前主机 + Hyper-V VM | 高（虚拟化边界） | BIOS+功能+重启后可做 | 需维护窗口；RAM 紧；反作弊风险 | 次选，需批准 |
| Windows Sandbox | 中高（一次性） | BIOS+功能+重启后可做 | 无持久化；不适合多轮 | 仅 smoke test |
| 云 Windows VM | 高（取决于云网络） | 需云账号/费用/远程桌面 | 成本、数据出境、网络策略 | 备选，需合规评估 |
| 同机目录副本 | **无** | 可复制 | 同内核/同管理员/同文件系统 | **不可接受** |
| WSL/Linux 容器 | 低/中 | WSL 未安装；DSH 为 Windows Electron | 兼容性差；网络隔离弱 | 不适用 |

---

## 10. 建议与决策点

### 10.1 建议

1. **不建议批准“当前机器直接建 VM”**，除非同时批准 BIOS 物理操作和主机重启维护窗口。
2. **优先评估独立物理 Windows 测试机**：不碰生产机 BIOS/启动配置，隔离边界最清晰。
3. 若只能在当前机器做：按“BIOS SVM → 启用 Hyper-V → 重启 → Private vSwitch → Windows 11 客户机 → 干净 DSH 副本”的顺序实施；至少两次重启窗口（BIOS 一次、功能一次）。
4. Windows Sandbox 只作为 BIOS 打开后的**一次性 smoke test**，不作为 R2.6 主环境。
5. 在任何启动前，先做 `DSH_HOME`/`DSH_AGENTS_HOME` 覆盖、独立 profile 静态 dump、 deny-list 扫描、网络 canary；任何一项失败即 fail closed。

### 10.2 需要老大批准的事项

- [ ] 是否允许进入 BIOS/UEFI 修改 AMD SVM（需现场物理访问）
- [ ] 是否允许启用 Hyper-V 或 Windows Sandbox（系统功能变更）
- [ ] 是否允许主机重启及维护窗口
- [ ] 是否允许创建 Hyper-V Private vSwitch 和测试 VM
- [ ] 客户机 Windows 授权/评估版来源
- [ ] 是否接受反作弊/网络代理/电源行为变化的风险
- [ ] 是否改为独立物理测试机（推荐）

### 10.3 本轮未解决/未验证清单

- BIOS 是否可进入、SVM 是否被 OEM 锁定
- 功能负载是否可从 Windows Update 获取，或需 ISO
- 客户机 ISO/授权
- 复制 DSH 后 GUI/CLI 的启动行为
- Electron userData/单实例锁
- Hyper-V 下反作弊兼容性
- 生产端口清单的完整枚举（本轮只确认了 Magpie 3425、Steam++ 443、SMB 445/139 等代表性端口）
- 网络隔离的实测（本轮禁止建 VM/改网络）

---

## 11. 官方依据

- Windows Sandbox 安装与前提（虚拟化、内存、磁盘、核心、重启）：
  https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-install
- Windows Sandbox 配置（`<Networking>Disable</Networking>`，默认启用网络）：
  https://learn.microsoft.com/zh-cn/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-configure-using-wsb-file
- Hyper-V 系统要求（Pro/Enterprise、SLAT、BIOS/UEFI 虚拟化）：
  https://learn.microsoft.com/en-us/windows-server/virtualization/hyper-v/System-requirements-for-Hyper-V-on-Windows
- 启用 Hyper-V（功能启用后重启）：
  https://learn.microsoft.com/en-us/virtualization/hyper-v-on-windows/quick-start/enable-hyper-v

---

## 12. 状态标记

| 项目 | 状态 |
|---|---|
| 环境能力调查 | 完成（只读） |
| Windows Sandbox 可用性 | **BLOCKED**（固件虚拟化关闭 + 功能未启用） |
| Hyper-V 可用性 | **BLOCKED**（同上） |
| 独立 VM 建立 | **BLOCKED**（未批准/未满足前置） |
| 独立 DSH 副本设计 | 完成（设计层面；未启动验证） |
| 网络隔离设计 | 完成（方案层面；未实施） |
| R2.6 C 项 | **BLOCKED**，等待审查与批准 |
