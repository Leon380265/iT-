# 第十八阶段：Windows 主机隔离 VM 前置核验

- 文档编号：STAGE18-VM-PREFLIGHT-01
- 核验对象：`SK-20260803JBVI`（Windows 11 专业版，Build 26100）
- 核验方式：只读 PowerShell / CIM / systeminfo / SMB / 网络查询
- 核验时点：2026-12-04
- 生产状态：未启用 Hyper-V；未创建 VM/VHDX/虚拟交换机/账户；未修改网络、防火墙、Hyper-V 配置；未安装软件

## 1. 结论

**F. Windows 主机是否具备建立隔离 VM 的条件？**

**当前 NO。** 主要阻断项：

1. `Microsoft-Hyper-V-All` 及 Hyper-V 功能族全部 `Disabled`；
2. `HypervisorPresent = False`；
3. `vmms` / `vmcompute` 服务对象不存在；
4. `Get-VMHost`、`Get-VMSwitch`、`Get-VM` 等 Hyper-V PowerShell 命令不可用；
5. `systeminfo` 报告 `Virtualization Enabled In Firmware: No`；BIOS/AMD-V 未确认启用；
6. 没有可用的 Internal Switch，也没有可枚举的 VM；
7. 主机空闲内存约 7.51 GiB、D: 空闲约 266.97 GiB；最低预算可勉强放下，推荐预算放不下，资源属于“紧张/有条件”。

因此，当前不具备“直接创建隔离 VM”的条件；必须先完成主机启用和资源/隔离方案，且这些动作需要龙娘另行授权。本阶段没有执行任何启用动作。

## 2. 主机事实

| 项目 | 实测值 | 判定 |
|---|---|---|
| OS | Microsoft Windows 11 专业版，10.0.26100，Build 26100，64 位 | 满足 Windows 11 测试环境基础 |
| 主机 | ASUS，System Product Name；BIOS AMI 3621（2025-01-13） | 物理机 |
| CPU | AMD Ryzen 5 5600 6-Core / 12 Logical Processors，3.5 GHz | 可分配 4–6 vCPU；满足最低 |
| 物理内存 | 17,085,890,560 B ≈ 15.91 GiB | 总量满足最低；余量紧张 |
| 当前可用内存 | 7,874,608 KiB ≈ 7.51 GiB | 6 GiB VM 可勉强；8 GiB 不够 |
| D: 容量/空闲 | 731.20 GiB / 266.97 GiB | 最低预算可放；推荐预算不足 |
| `D:\iT` | 已存在；与 D: 同卷；无独立配额 | 生产目录；不得映射/直通给 VM |
| Hyper-V 功能族 | `Microsoft-Hyper-V`、`Microsoft-Hyper-V-All`、`Microsoft-Hyper-V-Hypervisor`、`Microsoft-Hyper-V-Management-Clients`、`Microsoft-Hyper-V-Management-PowerShell`、`Microsoft-Hyper-V-Services`、`Microsoft-Hyper-V-Tools-All` 均 `Disabled` | **阻断** |
| Hypervisor | `HypervisorPresent=False` | **阻断** |
| Hyper-V 服务 | `vmms`、`vmcompute` 无服务对象 | **阻断** |
| Hyper-V 命令 | `Get-VMHost`/`Get-VMSwitch`/`Get-VM` 均“not recognized” | **阻断** |
| 固件虚拟化 | `VirtualizationFirmwareEnabled=False`；`systeminfo`：“Virtualization Enabled In Firmware: No” | **阻断/需 BIOS 确认** |
| CPU 虚拟化扩展 | `VMMonitorModeExtensions=True`；SLAT=True；DEP=True | CPU 能力具备，但固件未开启 |
| 现有 VM/交换机 | 无法枚举（功能未启用）；没有可用 Internal Switch 证据 | **无法证明可建 VM** |
| 网络 | 1 个 Realtek 1GbE，192.168.1.4，Public，IPv4/IPv6 Internet | 仅外部网络；无 Internal Switch |
| 防火墙 | Domain/Private/Public 三个 profile 均 `Enabled=False` | **主机隔离缺口** |
| SMB 映射 | 无 `Get-SmbMapping` 条目 | 无盘符映射 |
| SMB 共享 | `ADMIN$`、`C$`、`D$`、`IPC$`、`Users` | `D$` 是默认管理共享；不得让 VM 访问 |
| `D:\Lab` | 不存在 | 测试工具/fixture 尚未建立 |

## 3. Hyper-V 证据

### 3.1 功能状态

`Get-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V-All` 返回：

```text
FeatureName : Microsoft-Hyper-V-All
State       : Disabled
```

Hyper-V 功能族全部为 `Disabled`，包括 Hypervisor、Services、Management-PowerShell、Tools。

### 3.2 服务与命令

- `Get-Service vmms,vmcompute`：无服务对象。
- `Get-VMHost`：`The term 'Get-VMHost' is not recognized...`
- `Get-VMSwitch`：不可用。
- `Get-VM`：不可用。

因此本阶段无法读取现有 VM 清单、虚拟交换机、VHDX、快照或 VM 资源占用；不能声称“没有 VM 占用资源”，只能声称“当前 Hyper-V 未启用，无法枚举”。

### 3.3 固件虚拟化

`systeminfo` 的 Hyper-V Requirements：

```text
VM Monitor Mode Extensions: Yes
Virtualization Enabled In Firmware: No
Second Level Address Translation: Yes
Data Execution Prevention Available: Yes
```

CPU 支持 VM Monitor Mode Extensions 与 SLAT；但固件未报告虚拟化已启用。该状态通常需要在 BIOS/UEFI 中启用 AMD-V/SVM，并重启；本阶段不修改 BIOS，也不重启主机。是否允许修改 BIOS/重启，需龙娘另行决定。

## 4. 资源核验

| 资源 | 实测 | 说明 |
|---|---:|---|
| 逻辑 CPU | 12 | 4–6 vCPU 可行 |
| 物理内存 | 15.91 GiB | 8 GiB VM 需要主机至少保留 8 GiB；当前空闲不足 |
| 空闲物理内存 | 7.51 GiB | 6 GiB VM + 主机开销属于紧张 |
| D: 空闲 | 266.97 GiB | 最低 250 GiB 预算余 16.97 GiB；推荐 380 GiB 不够 |
| D: 已用 | 464.23 GiB | 含生产 `D:\iT` / DSH 数据；不得动 |
| `D:\iT` 数据 | 约 1.19 GiB（第十七阶段统计 1,277,852,552 B） | 生产数据；不复制真实凭据/会话 |

详细预算见 `VM_RESOURCE_BUDGET.csv`。

## 5. 网络与共享风险

1. 当前只有一个外部 NIC（192.168.1.4，Public），没有 Internal Switch。
2. 主机防火墙三个 profile 全部关闭；若创建 Internal Switch，VM 可能直接访问主机服务；在建立主机防火墙规则前，不能把“Internal Switch”当作已隔离。
3. `D$` 默认管理共享存在；若 VM 获得主机管理员凭据/网络可达性，可能访问 `D:\`。VM 必须不加入主机网络信任、无凭据、无共享。
4. `Get-SmbMapping` 为空，未发现盘符映射；这不等于 D$ 不存在。
5. 本阶段未创建/修改防火墙、交换机、路由或共享。

## 6. 与第十七阶段的差异

第十七阶段 `ISOLATED_VM_TEST_ARCHITECTURE.md` 写“现有 Windows 11 主机；Hyper-V 已可用（前序阶段使用过 Hyper-V 准备包）”。本次只读核验发现：

- Hyper-V 功能族全部未启用；
- Hypervisor 未运行；
- Hyper-V 服务/命令不可用；
- 固件虚拟化未启用。

因此第十七阶段的“Hyper-V 已可用”假设**不成立**，不能据此进入 VM 创建。第十八阶段以本文件的实测为准。

## 7. 进入下一阶段的前置条件

要创建隔离 VM，至少需要：

1. 龙娘授权启用 `Microsoft-Hyper-V-All`（含管理工具）；
2. 在 BIOS/UEFI 启用 AMD-V/SVM，并重启；
3. 创建 Internal Switch（例如 `iT-Lab-Int`），不绑定外部网卡/NAT；
4. 主机防火墙对 Lab 网段设置最小规则；
5. 关闭 VM 的共享文件夹、共享剪贴板、增强会话、生产盘映射；
6. 按 `VM_RESOURCE_BUDGET.csv` 的最低预算分配，且接受紧张余量；
7. 先完成 `TEST_TOOL_DESIGN_AUDIT.md` 要求的工具源码/哈希/复核；
8. 先测 B 后测 A（见 `ROUND18_TEST_ORDER.md`）。

以上均未执行；本阶段只报告缺口，不自行补齐。

## 8. 证据

- `evidence/HOST_PREFLIGHT_RAW.txt`
- `evidence/HOST_PREFLIGHT_FOCUSED.txt`
- `evidence/HOST_PREFLIGHT_SUMMARY.json`
- `evidence/SYSTEMINFO_HYPERV_CHECK.txt`
- `evidence/PRODUCTION_REGRESSION_AND_STAGE17_IMMUTABILITY.txt`
- `evidence/TOOL_PRESENCE_CHECK.txt`
