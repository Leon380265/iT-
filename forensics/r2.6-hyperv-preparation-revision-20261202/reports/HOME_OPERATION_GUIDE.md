# 回家操作手册：Hyper-V 隔离测试环境（修订版）

- 文档编号：R2.6-HOME-GUIDE-20261202-REV1
- 适用：回到本机后，由你或授权操作者执行
- 目标：从 BIOS 到网络隔离验证，一步一步建立 `R26-DSH-TEST`
- 总原则：**每一步先看风险与预期；失败就停，不跳步、不“先开了再说”**
- 本轮状态：**修订准备稿；未进入 BIOS、未启用 Hyper-V、未重启、未创建 VM、未启动 DSH**

> 本手册中的 BIOS 路径是**待现场核对的参考**，不是无条件确定步骤。必须先完成 0.1a 的只读型号核实；未确认型号前，不把 ASUS 菜单路径当成确定操作。

---

## 0. 开始前准备（约 10 分钟）

### 0.1 需要准备

- [ ] Windows 11 Pro/Enterprise 64 位 ISO（与宿主分离，放在 D 盘）
- [ ] 客户机授权/评估版说明（测试期可接受未激活水印，但不得为此接外网）
- [ ] 8 GB 以上 U 盘（如 BIOS 需要更新/恢复，非必需）
- [ ] 维护窗口 2–4 小时（含重启、安装、更新）
- [ ] 已保存工作，关闭浏览器/游戏/Electron/云盘同步
- [ ] 记录宿主当前状态：`systeminfo`、`Get-PSDrive D`、`Get-CimInstance Win32_OperatingSystem`
- [ ] 确认生产 DSH/QQ/IM 未运行
- [ ] 确认 `D:\iT` 有备份；本手册不会改动生产源码

### 0.1a 只读核实主板具体型号（BIOS 前强制）

**先只读核实，不进 BIOS。** 在宿主管理员 PowerShell 执行：

```powershell
Get-CimInstance Win32_BaseBoard | Select-Object Manufacturer, Product, Version
Get-CimInstance Win32_BIOS | Select-Object Manufacturer, SMBIOSBIOSVersion, ReleaseDate
```

本次准备阶段已只读观测到：

| 字段 | 观测值 |
|---|---|
| 主板厂商 | `ASUSTeK COMPUTER INC.` |
| 主板型号 | `PRIME B550M-K ARGB` |
| 主板版本 | `Rev X.0x` |
| BIOS 版本 | `3621` |
| BIOS 日期 | `2025-01-13` |

要求：

- 执行 BIOS 步骤前，必须再次确认 `Product` 与实物/主板丝印一致；
- 若 `Product` 为空、显示 `To be filled by O.E.M.`、或与实物不一致：**停止，不套用 ASUS 菜单路径**；
- 只有确认型号后，才允许按第 1 节进入 BIOS；进入后仍以屏幕实际菜单为准。

### 0.2 风险

- 启用 Hyper-V 会改变宿主启动与虚拟化层，可能影响反作弊游戏、Steam++/代理、部分模拟器。
- BIOS 改动可能导致无法启动；必须知道 Clear CMOS/恢复默认的方法。
- 重启会中断当前工作。

### 0.3 失败停止

- 没有维护窗口、没有备份、生产 DSH 仍在运行：**不开始**。
- 主板型号未确认：**不进 BIOS**。
- 宿主 free <6.0 GiB：先关应用；仍不足则不创建 VM。6.0 GiB 是**初步启动门槛，不是安全保证**；启动后必须实时检查，低于 1.5 GiB 立即停止。
- 4 GiB 客户机 OOM：停止测试，不改 VM 内存强行续测。

---

## 1. BIOS 开启 AMD SVM

### 1.1 操作

> **前置条件：0.1a 已确认主板型号。** 当前只读观测为 ASUS `PRIME B550M-K ARGB`、BIOS `3621`；以下路径是参考，不保证与屏幕菜单逐字一致。

1. 保存工作，关机（不是仅重启）。
2. 开机后连续按 **Del** 或 **F2** 进入 UEFI BIOS（ASUS 常见按键；若型号未确认，先查主板手册，不要猜）。
3. 按 **F7** 进入 Advanced Mode（如当前是 EZ Mode）。
4. 在 `Advanced` 下寻找 `CPU Configuration` → `SVM Mode`；若菜单名不同，以屏幕实际项为准，找不到就停止记录，不要改相邻项。
5. **只把 `SVM Mode` 设为 `Enabled`**。
6. 按 **F10**，选择 **Save & Exit**。
7. 开机进入 Windows。

> **BIOS 只修改 AMD SVM 这一项。** 不改 Secure Boot、TPM、CSM、启动顺序、内存超频/XMP、PBO、电压、风扇曲线或其他任何项目。找不到 SVM 时不要“试别的项”，停止并记录。

### 1.2 风险

- 改错 BIOS 项可能导致无法启动/性能异常。
- **只改 `SVM Mode`**；其他项目一律不动。
- 菜单路径可能因 BIOS 版本不同而变化，不能把 `Advanced → CPU Configuration → SVM Mode` 当成绝对路径。

### 1.3 预期结果

- 开机正常进入 Windows。
- `systeminfo` 的 `Hyper-V Requirements` 中：
  - `VM Monitor Mode Extensions: Yes`
  - `Virtualization Enabled In Firmware: Yes`
  - `Second Level Address Translation: Yes`

### 1.4 失败停止

- 开机黑屏/循环重启：断电，Clear CMOS，恢复默认后再试；仍失败则停止，不继续启用 Hyper-V。
- `Virtualization Enabled In Firmware` 仍为 `No`：SVM 未保存或主板不支持；停止，不再进行后续步骤。
- 找不到 `SVM Mode` 或菜单与参考路径不一致：**停止，不改其他项**；记录屏幕信息后再查主板手册。
- 出现 BitLocker 恢复提示：按你的恢复密钥处理；无法处理则停止。

---

## 2. 启用 Windows Hyper-V

### 2.1 操作

1. 以管理员身份打开 PowerShell。
2. 先确认没有挂起的强制重启：

   ```powershell
   Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending' -ErrorAction SilentlyContinue
   Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired' -ErrorAction SilentlyContinue
   ```

3. 启用 Hyper-V（含管理工具）：

   ```powershell
   Enable-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V-All -All
   ```

4. 看到需要重启时，保存工作，执行：

   ```powershell
   Restart-Computer
   ```

> 不要同时启用 Windows Sandbox / WSL / Virtual Machine Platform；本轮只需要 Hyper-V。若以后需要，再单独评估。

### 2.2 风险

- 启用失败可能因组件存储损坏、更新未完成、语言包不匹配。
- 重启后宿主网络/代理/游戏可能异常。
- 这是系统级变更；必须在你本人在场时执行。

### 2.3 预期结果

- 命令成功，提示重启。
- 重启后 `Get-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V-All` 显示 `Enabled`。
- `Get-Service vmms` 为 `Running`。

### 2.4 失败停止

- 报错 `0x800f0906`/`0x800f081f`：停止，不反复 DISM 强行修；先完成 Windows Update 或跑 `DISM /Online /Cleanup-Image /RestoreHealth` 后再评估。
- 重启后蓝屏/无法进入系统：进入安全模式/恢复环境，卸载 Hyper-V 功能，停止后续。
- `vmms` 不运行：停止，不创建 VM。

---

## 3. 重启后的检查

### 3.1 操作

```powershell
systeminfo | Select-String 'Hyper-V'
Get-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V-All | Format-List
Get-Service vmms, vmcompute | Format-Table Name,Status,StartType
Get-VMHost | Format-List
bcdedit /enum '{current}' | Select-String hypervisorlaunchtype
Get-CimInstance Win32_ComputerSystem | Select-Object HypervisorPresent
```

### 3.2 预期结果

- `Hyper-V Requirements`：
  - `Virtualization Enabled In Firmware: Yes`
  - `A hypervisor has been detected. Features required for Hyper-V will not be displayed.`
- `Microsoft-Hyper-V-All`：`Enabled`
- `vmms`、`vmcompute`：`Running`
- `Get-VMHost` 返回对象，不报错
- `hypervisorlaunchtype`：`Auto`
- `HypervisorPresent`：`True`

### 3.3 风险

- `Get-VMHost` 首次可能因服务启动慢而失败；等 30 秒重试一次。
- 若 `HypervisorPresent=False`，说明 Hyper-V 未真正接管；不要继续。

### 3.4 失败停止

- `Get-VMHost` 连续失败：停止，检查事件日志 `Hyper-V-VMMS`。
- `HypervisorPresent=False`：停止，不创建 vSwitch/VM。
- 宿主出现严重卡顿/网络异常：停止，评估回退 Hyper-V。

---

## 4. 创建 Private vSwitch

### 4.1 操作

```powershell
New-VMSwitch -Name 'R26-PRIV' -SwitchType Private
Get-VMSwitch -Name 'R26-PRIV' | Format-List Name,SwitchType,NetAdapterInterfaceDescription
Get-NetAdapter | Where-Object Name -like '*R26-PRIV*'
```

### 4.2 预期结果

- `SwitchType`：`Private`
- `NetAdapterInterfaceDescription` 为空（不绑定物理网卡）
- 没有把 `vEthernet (R26-PRIV)` 桥接到生产 LAN
- 不创建 NAT

### 4.3 风险

- 误用 `-SwitchType External` 会把 VM 接到物理 LAN。
- 主机上出现 `vEthernet` 后，某些网络策略/代理可能变化。

### 4.4 失败停止

- 出现 `External` 绑定：立即删除该 switch，重建 Private。
- 无法创建：停止，不继续创建 VM。
- 发现 NAT/物理网卡绑定：停止，清理后重来。

---

## 5. 创建独立 Windows 客户机

### 5.1 操作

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

Set-VMFirmware -VMName 'R26-DSH-TEST' -EnableSecureBoot On
Set-VMKeyProtector -VMName 'R26-DSH-TEST' -NewLocalKeyProtector
Enable-VMTPM -VMName 'R26-DSH-TEST'

Add-VMDvdDrive -VMName 'R26-DSH-TEST' -Path 'D:\ISO\Win11.iso'
Set-VMFirmware -VMName 'R26-DSH-TEST' -FirstBootDevice `
  (Get-VMDvdDrive -VMName 'R26-DSH-TEST')
Start-VM -Name 'R26-DSH-TEST'
```

> ISO 路径按实际替换；不要放在生产 `D:\iT` 目录。用 `vmconnect.exe localhost "R26-DSH-TEST"` 打开基本会话，不勾选 Enhanced Session。

### 5.2 安装 Windows

1. 选择语言/键盘。
2. 选择“自定义安装”，装到 80 GiB 虚拟盘。
3. OOBE 若强制联网：**不要给 VM 接外网**。
   - 可尝试 `Shift+F10` → `oobe\bypassnro`（部分版本可用）；
   - 或使用 unattend/本地账户方式；
   - 都不可用时停止，准备离线安装介质，不要临时开 NAT。
4. 建本地管理员账户，设置强密码。
5. 安装完成后，先关机，移除 DVD，再开机。

### 5.3 风险

- 4 GiB 内存下安装/更新较慢，可能触发内存不足。
- 客户机未激活会有水印/个性化限制；不要为激活接外网。
- vTPM 密钥与宿主绑定；重装/迁移前先规划。

### 5.4 预期结果

- `Get-VM` 显示 `Running`
- 客户机进入桌面，设备管理器无重大异常
- 磁盘为 80 GiB 动态 VHDX
- 客户机没有网络出口（下一步配置）

### 5.5 失败停止

- 安装蓝屏/循环修复：停止，删除 VHDX 重建，不反复修补。
- 4 GiB 下持续 OOM：停止，改用独立物理机；不擅自升 6 GiB。
- 无法离线完成 OOBE：停止，准备 unattend 介质，不接外网。

---

## 6. 客户机网络配置

### 6.1 操作（客户机内管理员 PowerShell）

```powershell
Get-NetAdapter | Format-Table Name,Status,LinkSpeed
Disable-NetAdapterBinding -Name 'Ethernet' -ComponentID 'ms_tcpip6'
Set-NetIPInterface -InterfaceAlias 'Ethernet' -Dhcp Disabled
New-NetIPAddress -InterfaceAlias 'Ethernet' -IPAddress '10.99.0.10' -PrefixLength 24
Set-DnsClientServerAddress -InterfaceAlias 'Ethernet' -ServerAddresses '127.0.0.1'
Remove-NetRoute -InterfaceAlias 'Ethernet' -DestinationPrefix '0.0.0.0/0' -Confirm:$false -ErrorAction SilentlyContinue
Remove-NetRoute -InterfaceAlias 'Ethernet' -DestinationPrefix '::/0' -Confirm:$false -ErrorAction SilentlyContinue
Clear-DnsClientCache
Get-NetIPConfiguration -Detailed
Get-NetRoute -AddressFamily IPv4 | Sort-Object DestinationPrefix
```

### 6.2 预期结果

- 只有 `10.99.0.10/24`
- 无 `0.0.0.0/0`、无 `::/0`
- `IPv4DefaultGateway` 为空
- DNS 只有 `127.0.0.1` 或空
- IPv6 绑定 `Disabled`
- `Test-NetConnection 192.0.2.1 -Port 443` 为 `False`

### 6.3 风险

- 禁用 IPv6 可能影响某些本地服务；测试不需要。
- 删除默认路由后，客户机完全离线；这是预期。
- 不要为了“能上网更新”临时加网关；更新应离线/单独计划。

### 6.4 失败停止

- 出现默认网关/外部 DNS/IPv6 全局地址：停止，回滚快照。
- 无法配置静态 IP：检查 vSwitch 是否为 Private、网卡是否连上。

---

## 7. 安装 DSH 副本

### 7.1 操作

1. 将 `dsh-app` 只读 staging 以 ISO/VHDX 挂载到客户机（不用网络共享）。
2. 复制到 `C:\R26\dsh-app`，只复制清单中 `copy=YES` 的文件。
3. 在客户机校验：

   ```powershell
   $files = Get-ChildItem 'C:\R26\dsh-app' -Recurse -File
   'COUNT=' + $files.Count
   'TOTAL=' + (($files | Measure-Object Length -Sum).Sum)
   Get-FileHash 'C:\R26\dsh-app\resources\app.asar' -Algorithm SHA256
   ```

   预期：`COUNT=7881`，`TOTAL=1129412586`，`app.asar` 为 `5EC8ACD9...D20F69`。

### 7.2 风险

- 复制目录启动失败：安装包可能依赖原路径/更新文件；改用 VM 内正式安装。
- 不要运行 `Uninstall DeepSeek Harness.exe`。
- 不要复制生产 `D:\iT\dsh-home`。

### 7.3 预期结果

- 文件数/字节/关键哈希匹配
- `C:\R26\dsh-app\DeepSeek Harness.exe` 存在
- 无生产 home、无凭据、无 sessions、无 QQ/IM 数据

### 7.4 失败停止

- 哈希/数量不匹配：停止，重新从只读 staging 复制；不要“跳过校验”。
- 出现生产路径/凭据：停止，销毁该客户机快照，重新建。

---

## 8. 建立干净 profile

### 8.1 操作

```powershell
New-Item -ItemType Directory -Force 'C:\R26\dsh-home\profiles\r26-headless' | Out-Null
New-Item -ItemType Directory -Force 'C:\R26\agents-home' | Out-Null
Set-Content -LiteralPath 'C:\R26\dsh-home\profiles\r26-headless\package.json' -Value @'
{
  "name": "dsh-profile-r26-headless",
  "private": true,
  "dsh": {
    "profile": {
      "bundles": [
        "@deepseek-ai/dsh-base",
        "@deepseek-ai/dsh-headless"
      ]
    }
  }
}
'@ -Encoding UTF8
```

`cordis.patch.yml` 按 `DSH_ISOLATED_COPY_PLAN.md` 的本地 mock 配置写入。

> 若 DSH CLI 要求先初始化 profile，才可在**空 `C:\R26\dsh-home`** 内用 `--from-default-profile headless` 生成，再用本文件覆盖；不得以 `desktop`/生产 profile 作为来源。

设置环境变量（当前会话）：

```powershell
$env:DSH_HOME = 'C:\R26\dsh-home'
$env:DSH_AGENTS_HOME = 'C:\R26\agents-home'
$env:R26_MOCK_KEY = 'dummy-local-only'
```

静态检查：

```powershell
& 'C:\R26\dsh-app\resources\runtime\cli\bin\dsh.cmd' --profile r26-headless --dump-config
```

### 8.2 预期结果

- 配置里只有 `@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-headless`
- 无 `dsh-im-bridge`、`digital-life-core`、`meow-memory`、`qq-mode`、`dsh-volcengine-plugin`
- 无 `D:/iT`、`D:\iT`、生产 home
- 无 `ARK_API_KEY`、`MAGPIE_GATEWAY_KEY`
- 只有 `http://127.0.0.1:18080`

### 8.3 风险

- 空 home 首次初始化可能创建默认 profile；检查后再启动。
- 若 DSH 自动读取用户级 `DSH_HOME`，可能仍指向生产；必须在启动脚本里显式覆盖。
- 不要从生产快捷方式启动。

### 8.4 失败停止

- 配置出现生产插件/路径/密钥：停止，不启动。
- `--dump-config` 失败：停止，检查 runtime/版本；不要用生产 home 兜底。

---

## 9. 验证网络隔离

按 `NETWORK_ISOLATION_CHECKLIST.md` 全量执行，顺序：

1. IPv4/IPv6/路由
2. DNS
3. 代理/VPN/加速器
4. RFC 5737 canary
5. 生产端口矩阵
6. 共享/绕过路径
7. 本地 mock 正向对照

### 9.1 通过标准

- canary 全部 `False`
- 生产端口全部 `False`
- 无默认网关/外部 DNS/IPv6 全局地址
- 无代理/VPN/加速器
- 无宿主共享/剪贴板/驱动器
- vSwitch/VM 网卡/NAT/路由/DNS/IPv4/IPv6/集成服务/共享通道的联合证据全部通过
- 本地 mock **在客户机内部**运行，`127.0.0.1:18080` 为 `True`

> canary 全失败只是必要条件，不是充分条件；缺任何联合证据都不能判 PASS。

### 9.2 风险

- “全失败”可能是测试方法无效；必须有客户机内部的正向对照。
- 宿主防火墙当前全部关闭；隔离依赖 Private switch 拓扑，不能靠宿主防火墙。
- 本地 mock 若运行在宿主，测试结论无效。

### 9.3 失败停止

- 任一可达：立即关机，回滚 `R26-CLEAN`，导出证据，标记 FAIL/BLOCKED。
- 联合证据缺失/矛盾：同样停止。
- 不通过“临时开 NAT/加网关/加代理/加 External vSwitch”修复。
- 不启动 DSH。

---

## 10. 首次启动（仅在全部通过后）

1. **在客户机内部**启动本地 mock（绑定 `127.0.0.1:18080`，不能 `0.0.0.0`，不能跑在宿主）。
2. 用测试环境变量启动 headless：

   ```powershell
   $env:DSH_HOME = 'C:\R26\dsh-home'
   $env:DSH_AGENTS_HOME = 'C:\R26\agents-home'
   & 'C:\R26\dsh-app\resources\runtime\cli\bin\dsh.cmd' --profile r26-headless
   ```

3. 观察是否出现任何外部连接尝试；若有，立即停止。
4. 先跑只读/本地 mock 任务；不接生产模型、不接 QQ/IM。
5. 测试结束：`Stop-VM`，回滚 `R26-CLEAN`，导出证据。

### 10.1 风险

- DSH 可能尝试自动更新/遥测；无网络时应失败，不应放行。
- 4 GiB 下 Desktop/Electron 可能 OOM；第一轮只 headless。
- mock 只验证协议，不代表真实模型能力。

### 10.2 失败停止

- 出现外连/更新/登录提示：停止，不输入任何生产凭据。
- 出现生产 home/记忆/QQ 数据：停止，销毁快照。
- 宿主可用内存 **<1.5 GiB**：立即停止 VM，不继续。
- 客户机 OOM：停止，改用物理机；不擅自增加 VM 内存。

---

## 11. 回滚与收尾

```powershell
Stop-VM -Name 'R26-DSH-TEST' -SaveState   # 或 -TurnOff
Restore-VMCheckpoint -VMName 'R26-DSH-TEST' -Name 'R26-CLEAN'
```

- 导出证据到 `C:\R26\evidence`，再单向复制到宿主。
- 不删除生产 `D:\iT`、不卸载生产 DSH、不改生产源码。
- 若不再需要 Hyper-V：在维护窗口禁用功能并重启；本轮不执行。

---

## 12. 一页速查

| 步骤 | 关键检查 | 失败就停 |
|---|---|---|
| 主板核实 | `Win32_BaseBoard.Product` 与实物一致 | 型号不明/不一致 |
| BIOS | SVM Enabled；`systeminfo` Yes | 黑屏/仍 No/菜单不符 |
| Hyper-V | `Get-VMHost` 成功；`vmms` Running | 功能报错/蓝屏 |
| 重启后 | `HypervisorPresent=True` | False |
| vSwitch | `Private`，无物理绑定，无 NAT | External/NAT |
| VM | 4 GiB/2 vCPU/80 GiB | 创建失败 |
| 客户机 | 10.99.0.10/24，无网关，无 DNS，IPv6 禁用 | 有网关/外部 DNS |
| DSH | 7,881 文件，哈希匹配 | 哈希不符 |
| profile | 无 IM/记忆/生产 provider | 出现生产项 |
| 隔离 | 联合证据全通过；canary/端口全 False；客户机内 mock True | 任一 True/证据缺失 |
| 运行 | 宿主 free ≥1.5 GiB；无 OOM | 低于 1.5/OOM |
