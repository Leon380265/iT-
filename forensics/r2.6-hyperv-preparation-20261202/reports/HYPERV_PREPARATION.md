# Hyper-V 测试环境准备（远程准备稿）

- 文档编号：R2.6-HV-PREP-20261202
- 状态：**只准备，不执行；未创建 VM、未启用 Hyper-V、未重启**
- 目标：为 R2.6 建立一个 **4 GiB / 2 vCPU / 80 GiB 动态盘 / Private vSwitch** 的独立 Windows 客户机
- 关键前提：BIOS 已打开 AMD SVM、Hyper-V 已启用并重启、宿主可用内存达到门槛

---

## 1. 设计概要

| 项目 | 方案 |
|---|---|
| VM 名称 | `R26-DSH-TEST` |
| 代际 | Generation 2 |
| 内存 | **4096 MiB 静态**（Dynamic Memory 关闭） |
| vCPU | **2** |
| 磁盘 | **80 GiB 动态 VHDX**（放 D 盘） |
| 网络 | **Private vSwitch `R26-PRIV`**，不接物理网卡、不建 NAT |
| 客户机网络 | `10.99.0.10/24`，无默认网关，无外部 DNS，IPv6 禁用 |
| 客户机 | Windows 11 Pro/Enterprise，Gen 2 + vTPM + Secure Boot |
| 快照 | 安装完成后建 `R26-CLEAN`；每次测试前回滚 |
| 共享 | 关闭剪贴板/驱动器/打印机/USB/增强会话；不映射 `D:\iT` |

> 4 GiB 是按用户要求的最小方案；它并不宽裕，见 `RESOURCE_BUDGET.md`。宿主当前 free 5.13 GiB，**低于 6.0 GiB 启动门槛**，准备阶段不得直接创建 VM。

---

## 2. 前置条件（必须全部满足）

| 条件 | 验证方式 | 当前 |
|---|---|---|
| BIOS/UEFI 已开启 AMD SVM | `systeminfo` 显示 `Virtualization Enabled In Firmware: Yes` | 未满足（No） |
| Hyper-V 已启用并重启 | `Get-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V-All` 为 Enabled；`Get-VMHost` 可返回 | 未满足 |
| 宿主 free ≥6.0 GiB | `Get-CimInstance Win32_OperatingSystem` 的 FreePhysicalMemory | 未满足（5.13） |
| D 盘 free ≥150 GiB | `Get-PSDrive D` | 满足（271.7） |
| 无生产 DSH/QQ/IM 运行 | 进程扫描 | 当前满足 |
| 客户机 ISO/授权 | 介质与授权确认 | 未准备 |
| 维护窗口 | 用户批准 | 未批准 |

**任何一项不满足：不进入创建 VM 步骤。**

---

## 3. 未来实施命令（草案，本轮不执行）

### 3.1 启用 Hyper-V（批准后）

```powershell
# 管理员 PowerShell
Enable-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V-All -All
# 按提示重启；不要在本轮执行
```

### 3.2 创建 Private vSwitch

```powershell
New-VMSwitch -Name 'R26-PRIV' -SwitchType Private
Get-VMSwitch -Name 'R26-PRIV' | Format-List
Get-NetAdapter | Where-Object Name -like '*R26-PRIV*'
```

要求：`SwitchType=Private`；不接物理网卡；不创建 NAT；不设置默认网关。若出现主机侧 `vEthernet (R26-PRIV)`，必须确认它没有接入生产 LAN；必要时在维护窗口禁用它。

### 3.3 创建 VM

```powershell
New-VM -Name 'R26-DSH-TEST' `
  -MemoryStartupBytes 4GB `
  -Generation 2 `
  -NewVHDPath 'D:\R26\R26-DSH-TEST.vhdx' `
  -NewVHDSizeBytes 80GB `
  -SwitchName 'R26-PRIV'

Set-VMProcessor -VMName 'R26-DSH-TEST' -Count 2
Set-VMMemory -VMName 'R26-DSH-TEST' -StartupBytes 4GB -DynamicMemoryEnabled $false
Set-VM -Name 'R26-DSH-TEST' -AutomaticCheckpointsEnabled $true
```

### 3.4 客户机 vTPM / Secure Boot（Windows 11 需要）

```powershell
Set-VMFirmware -VMName 'R26-DSH-TEST' -EnableSecureBoot On
Set-VMKeyProtector -VMName 'R26-DSH-TEST' -NewLocalKeyProtector
Enable-VMTPM -VMName 'R26-DSH-TEST'
```

说明：vTPM 使用宿主密钥保护；不要把密钥导出到测试证据。客户机 Windows 授权需另行确认。

### 3.5 不创建 NAT

不要执行：

```text
New-NetNat
New-VMSwitch -SwitchType External
Set-VMNetworkAdapter -VMName ... -SwitchName <physical>
```

原因：任何 NAT/External 都会给客户机一条隐式出站路径，破坏默认拒绝。

---

## 4. 客户机网络配置（未来在客户机内执行）

```powershell
# 在 R26-DSH-TEST 客户机内，管理员 PowerShell
Disable-NetAdapterBinding -Name 'Ethernet' -ComponentID 'ms_tcpip6'
Set-NetIPInterface -InterfaceAlias 'Ethernet' -Dhcp Disabled
New-NetIPAddress -InterfaceAlias 'Ethernet' -IPAddress '10.99.0.10' -PrefixLength 24
Set-DnsClientServerAddress -InterfaceAlias 'Ethernet' -ServerAddresses '127.0.0.1'
Remove-NetRoute -InterfaceAlias 'Ethernet' -DestinationPrefix '0.0.0.0/0' -Confirm:$false -ErrorAction SilentlyContinue
Remove-NetRoute -InterfaceAlias 'Ethernet' -DestinationPrefix '::/0' -Confirm:$false -ErrorAction SilentlyContinue
```

预期：

- 只有 `10.99.0.10/24` 本地地址；
- 无 `0.0.0.0/0`、无 `::/0`；
- DNS 只有 `127.0.0.1` 或为空；
- IPv6 绑定已禁用；
- 无 `vEthernet` 生产共享。

---

## 5. 宿主机与客户机之间必须关闭的共享通道

| 通道 | 关闭方式 | 原因 |
|---|---|---|
| VMConnect 剪贴板 | 使用 Basic Session，不启用 Enhanced Session；不复制/粘贴 | 防止生产数据进入测试域 |
| 驱动器重定向 | 不在 VMConnect 中共享宿主盘；不映射 `D:\iT` | 防读取生产 home |
| 打印机重定向 | 关闭打印机共享 | 防数据外泄 |
| USB/智能卡 | 不做 USB 直通/重定向 | 减少数据通道 |
| 音频/摄像头 | 不共享麦克风/摄像头 | 防环境数据进入 |
| `Copy-VMFile` | 测试期间禁用 `vmicguestinterface`；只允许测试后单向导出证据 | 防双向文件通道 |
| PowerShell Direct | 测试期间不依赖；如使用，仅执行白名单命令 | VMBus 管理通道 |
| 主机 SMB/网络共享 | 不挂载、不访问 `\\host` | 防生产文件 |
| 时间同步 | 可保留 `vmictimesync`（仅时间，不传文件） | 保持时钟 |
| 心跳/关机 | 保留 `vmicheartbeat`、`vmicshutdown` | 基本控制 |

建议在客户机内对不需要的集成服务设为 Disabled（测试期间）：

- `vmicrdv`（远程桌面虚拟化）
- `vmicvss`（卷影复制）
- `vmicguestinterface`（客户机服务接口/`Copy-VMFile`）
- `vmicvmsession`（PowerShell Direct）
- 保留 `vmicheartbeat`、`vmicshutdown`、`vmictimesync`

> 这些操作只在未来客户机内执行；本轮未执行。

---

## 6. 创建与安装顺序

1. BIOS 开 SVM → 重启。
2. 启用 Hyper-V → 重启。
3. 重启后检查 `Get-VMHost`/`vmms`。
4. 创建 `R26-PRIV` Private switch。
5. 创建 Gen 2 VM（4 GiB/2 vCPU/80 GiB）。
6. 配置 vTPM + Secure Boot。
7. 安装 Windows 11 客户机（ISO/授权）。
8. 客户机静态网络 + 禁 IPv6 + 无网关。
9. 安装 DSH 副本（按 `DSH_ISOLATED_COPY_PLAN.md`）。
10. 建干净 profile + mock。
11. 网络隔离检查（按 `NETWORK_ISOLATION_CHECKLIST.md`）。
12. 通过后建 `R26-CLEAN` 快照；每次测试回滚。

---

## 7. 验收标准

| 项目 | 通过标准 |
|---|---|
| Hyper-V | `Get-VMHost` 成功；`vmms` Running |
| VM | `Running`，4 GiB，2 vCPU，80 GiB VHDX |
| 网络 | Private switch；客户机无默认网关；无外部 DNS；IPv6 禁用 |
| 隔离 | canary 全失败；生产端口全失败；localhost mock 成功 |
| DSH 副本 | 7,881 文件，`app.asar` SHA256 匹配 |
| profile | `--dump-config` 无 IM/记忆/生产 provider |
| 快照 | `R26-CLEAN` 存在，可回滚 |

---

## 8. 失败停止条件

出现任一项，停止，不继续“修一修再试”：

- BIOS 保存后 `Virtualization Enabled In Firmware` 仍为 No；
- Hyper-V 启用后 `Get-VMHost` 失败或 `vmms` 不运行；
- 宿主 free <6.0 GiB 仍强行启动；
- Private switch 出现生产 LAN 可达路径；
- 客户机出现默认网关/外部 DNS/IPv6 全局地址；
- 任一 canary 或生产端口可达；
- DSH 副本哈希不匹配；
- 客户机 4 GiB 下持续 OOM；
- 需要读取/复制生产凭据、sessions、memory、QQ 聊天。

---

## 9. 状态

| 项目 | 状态 |
|---|---|
| Hyper-V 配置设计 | 完成 |
| VM 规格 | 完成（4 GiB/2 vCPU/80 GiB） |
| Private switch 设计 | 完成 |
| 共享通道关闭设计 | 完成 |
| 实际创建/启用 | **未执行** |
| 宿主内存门槛 | **当前不满足** |
