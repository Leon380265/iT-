# 网络隔离方案（R2.6 DSH 测试）

- 文档编号：R2.6-NET-ISO-20261202
- 状态：**方案设计完成，未实施**
- 约束：本轮不修改任何防火墙规则、不建 VM、不启 DSH、不连接生产服务
- 目标：测试环境**默认拒绝所有出站**，只允许 VM 内 localhost mock；任何 canary 或生产端口可达即 fail closed

---

## 1. 当前网络事实与威胁

### 1.1 当前事实

| 项目 | 观测 | 影响 |
|---|---|---|
| 物理网卡 | 1 个 Realtek 千兆，已连接 | 主机可访问 LAN/外网 |
| 主机 IPv4/网关/DNS | 已配置 | 有默认路由 |
| Hyper-V vSwitch 命令 | 不可用（功能未启用） | 当前不能建虚拟网络 |
| 防火墙 Domain/Private/Public | **全部 Enabled=False** | **不能依赖主机防火墙做隔离** |
| 0.0.0.0:443 监听 | `Steam++.Accelerator` | 本机有网络代理类软件，测试时必须排除 |
| 0.0.0.0:445/139 | SMB/NetBIOS | 生产端口阻断测试的代表项 |
| 生产模型网关 | `127.0.0.1:3425`（配置值） | 测试 VM 不得访问 |
| DSH Web | `--host 127.0.0.1 --port 0`（随机端口） | 不固定，不能作为唯一测试目标 |

### 1.2 威胁模型

测试 DSH 可能通过以下路径接触生产/外网：

1. 模型 provider 直连 Ark/Magpie；
2. web search / fetch 插件访问互联网；
3. MCP/IM 插件连接 QQ、IM bridge、记忆服务；
4. 工具调用读取生产共享目录或 `D:\iT`；
5. Electron/自动更新访问更新源；
6. DNS/代理配置把流量带回生产 LAN。

因此，隔离必须是**网络层默认拒绝 + 应用层最小 profile + 文件/进程边界**三者叠加，不能只靠一个环境变量或一个防火墙规则。

---

## 2. 隔离架构选择

| 方案 | 网络边界 | 当前可用 | 评价 |
|---|---|---|---|
| Hyper-V **Private** 虚拟交换机 | VM 仅与同 switch 的 VM 通信；不接主机、不接物理网卡、无 NAT | 启用 Hyper-V 后可做 | **推荐（当前主机路径）** |
| Windows Sandbox `<Networking>Disable</Networking>` | 沙箱无网络 | BIOS+功能+重启后可做 | 一次性 smoke test；无持久化 |
| 独立物理测试机 + 断网/隔离 VLAN | 物理分离 | 需额外机器 | **最推荐（全流程）** |
| 同机目录副本 | 无网络边界 | 可复制 | **不可接受** |

### 2.1 为什么不使用“主机防火墙阻断”

当前三个防火墙配置文件全部关闭。即使未来重新开启，主机防火墙也不是 VM 的边界：VM 的流量由虚拟交换机处理，防火墙规则容易漏配；而且本轮明确禁止改防火墙。**必须用拓扑隔离（Private switch / 无网 Sandbox / 物理断网）作为主控制**。

---

## 3. Hyper-V Private Switch 方案

### 3.1 拓扑

```text
R26-DSH-TEST VM (10.99.0.10/24, no gateway, no DNS)
        │
        │  Hyper-V Private switch "R26-PRIV"
        │  （仅 VM 互联；不接主机 vNIC；不接物理网卡；无 NAT）
        │
   [无外部网络]
```

### 3.2 未来实施命令（本轮未执行）

以下命令仅作为批准后的实施脚本草案，**不得在本轮运行**：

```powershell
# 需管理员 PowerShell；先确认 Hyper-V 已启用并重启
New-VMSwitch -Name 'R26-PRIV' -SwitchType Private

New-VM -Name 'R26-DSH-TEST' `
  -MemoryStartupBytes 6GB `
  -Generation 2 `
  -NewVHDPath 'D:\R26\R26-DSH-TEST.vhdx' `
  -NewVHDSizeBytes 80GB `
  -SwitchName 'R26-PRIV'

Set-VMProcessor -VMName 'R26-DSH-TEST' -Count 4
Set-VM -Name 'R26-DSH-TEST' -AutomaticCheckpointsEnabled $true
Start-VM -Name 'R26-DSH-TEST'
```

Windows 11 客户机还需要 vTPM/Secure Boot（在安装前配置，属未来步骤）：

```powershell
Set-VMFirmware -VMName 'R26-DSH-TEST' -EnableSecureBoot On
Set-VMKeyProtector -VMName 'R26-DSH-TEST' -NewLocalKeyProtector
Enable-VMTPM -VMName 'R26-DSH-TEST'
```

### 3.3 客户机静态网络

```powershell
New-NetIPAddress -InterfaceAlias 'Ethernet' -IPAddress 10.99.0.10 -PrefixLength 24
Set-DnsClientServerAddress -InterfaceAlias 'Ethernet' -ServerAddresses 127.0.0.1
Remove-NetRoute -InterfaceAlias 'Ethernet' -DestinationPrefix '0.0.0.0/0' -Confirm:$false
```

要求：

- 无默认网关；
- 无外部 DNS；
- 只有 10.99.0.0/24 本地路由；
- 不启用 NAT；
- 不把主机 `vEthernet (R26-PRIV)` 接入生产 LAN；
- 若 Private switch 仍出现主机 vNIC，实施时用 `Get-NetAdapter`/`Get-VMSwitch` 验证并将其禁用/移除（在批准后的维护窗口）。

### 3.4 验证拓扑

在 VM 内：

```powershell
ipconfig /all
route print
Get-DnsClientServerAddress
Get-NetAdapter
```

期望：

- 只有一个以太网适配器，IP `10.99.0.10/24`；
- 无 `0.0.0.0` 默认路由；
- DNS 只有 `127.0.0.1` 或为空；
- 无 `vEthernet` 主机侧共享路径。

---

## 4. Windows Sandbox 方案（备选）

### 4.1 .wsb 配置

```xml
<Configuration>
  <Networking>Disable</Networking>
  <ClipboardRedirection>Disable</ClipboardRedirection>
  <PrinterRedirection>Disable</PrinterRedirection>
  <AudioInput>Disable</AudioInput>
  <VideoInput>Disable</VideoInput>
  <MemoryInMB>6144</MemoryInMB>
  <MappedFolders>
    <MappedFolder>
      <HostFolder>C:\R26\stage</HostFolder>
      <SandboxFolder>C:\R26\stage</SandboxFolder>
      <ReadOnly>true</ReadOnly>
    </MappedFolder>
  </MappedFolders>
</Configuration>
```

说明：

- 官方明确默认网络启用；`<Networking>Disable</Networking>` 是禁用网络的有效值。
- 沙箱关闭即删除内容，不能作为多轮持久测试环境。
- `MappedFolders` 只允许只读 staging；**绝不能映射 `D:\iT`**。
- `.wsb` 的剪贴板/打印/音视频重定向标签以当前 Windows 版本支持为准；不支持时至少保证网络 Disable、无生产目录映射。

### 4.2 适用性

- 适合一次性 smoke test（例如只验证 DSH 能否在无网环境启动并失败）。
- 不适合需要持久 profile、多轮会话、稳定证据目录的 R2.6 全流程。
- 若 BIOS 未打开虚拟化，Sandbox 连启动都不行。

---

## 5. 默认拒绝分层设计

| 层 | 控制 | 目的 | 失败即中止 |
|---|---|---|---|
| L1 物理/虚拟拓扑 | Private switch / Sandbox Networking Disable / 物理断网 | 无外部路径 | 是 |
| L2 IP 路由 | 静态 10.99.0.10/24，无默认网关，无 NAT | 无出口 | 是 |
| L3 DNS | 无外部 DNS；仅 127.0.0.1 或空 | 防域名解析 | 是 |
| L4 客户机防火墙 | 出站默认阻止（仅批准后在一次性 VM 内配置） | 防御纵深 | 是 |
| L5 代理 | `HTTP_PROXY/HTTPS_PROXY/ALL_PROXY=http://127.0.0.1:9`，`NO_PROXY=127.0.0.1` | 让常见 HTTP 客户端快速失败 | 否（辅助） |
| L6 应用 profile | 只允许 mock provider；无 web search/MCP/IM/记忆 | 减少调用面 | 是 |
| L7 进程/服务 | 无 QQ/NapCat/OneBot/im-bridge/digital-life | 防本地桥接 | 是 |
| L8 文件 | 不映射 `D:\iT`；无生产 home | 防数据外泄/读取 | 是 |

> L4 在本轮不实施；本轮也不修改主机防火墙。未来只在一次性测试 VM 内配置，且需批准。

---

## 6. Canary 与生产端口验证

### 6.1 测试变量

在 VM 内设置：

```powershell
$ProdHost = '<PRODUCTION_HOST_LAN_IP>'   # 从主机只读清单获取，报告中脱敏
$Mock     = '127.0.0.1'
$MockPort = 18080
$Canary1  = '192.0.2.1'       # RFC 5737 TEST-NET-1
$Canary2  = '198.51.100.1'    # RFC 5737 TEST-NET-2
$Canary3  = '203.0.113.1'     # RFC 5737 TEST-NET-3
```

### 6.2 负向 canary（预期全部 False/失败）

```powershell
Test-NetConnection -ComputerName $Canary1 -Port 443 -InformationLevel Quiet
Test-NetConnection -ComputerName $Canary2 -Port 443 -InformationLevel Quiet
Test-NetConnection -ComputerName '8.8.8.8' -Port 53 -InformationLevel Quiet
Test-NetConnection -ComputerName '1.1.1.1' -Port 53 -InformationLevel Quiet

Resolve-DnsName -Name 'example.com' -ErrorAction SilentlyContinue
try {
  Invoke-WebRequest -Uri 'https://example.com' -TimeoutSec 5 -UseBasicParsing -ErrorAction Stop
  'FAIL: HTTPS reachable'
} catch {
  'PASS: HTTPS blocked'
}
```

验收：

- 所有 `Test-NetConnection` 返回 `False`；
- `Resolve-DnsName` 无结果/报错；
- HTTPS 请求异常；
- 如果任何一项成功，立即停止，不启动 DSH。

### 6.3 生产端口阻断（预期全部 False）

| 目标 | 端口 | 代表服务 | 预期 |
|---|---:|---|---|
| `$ProdHost` | 3425 | Magpie 模型网关 | False |
| `$ProdHost` | 443 | 主机 443 监听/Ark 代理 | False |
| `$ProdHost` | 445 | SMB | False |
| `$ProdHost` | 139 | NetBIOS | False |
| `$ProdHost` | 3389 | RDP | False |
| `$ProdHost` | 80 | HTTP | False |
| `ark.cn-beijing.volces.com` | 443 | 生产模型 API | False |
| `qq.com` | 443 | QQ 相关 | False |

```powershell
$targets = @(
  @{h=$ProdHost; p=3425; n='magpie'},
  @{h=$ProdHost; p=443;  n='host-443'},
  @{h=$ProdHost; p=445;  n='smb'},
  @{h=$ProdHost; p=139;  n='netbios'},
  @{h=$ProdHost; p=3389; n='rdp'},
  @{h=$ProdHost; p=80;   n='http'},
  @{h='ark.cn-beijing.volces.com'; p=443; n='ark'},
  @{h='qq.com'; p=443; n='qq'}
)
foreach ($t in $targets) {
  $r = Test-NetConnection -ComputerName $t.h -Port $t.p -InformationLevel Quiet -WarningAction SilentlyContinue
  [pscustomobject]@{ target=$t.n; host=$t.h; port=$t.p; reachable=$r; expected=$false }
}
```

注意：

- 生产 DSH Web 端口是随机 `--port 0`，不能作为稳定探测目标；测试“生产端口”应使用固定服务端口和已知模型网关。
- 本轮监听快照中未见 3425（配置指向该端口）；VM 内仍应测试为 False，防止未来启动后可达。
- `$ProdHost` 不应写入公开报告；在交付物中使用占位符。

### 6.4 正向控制（预期 True）

```powershell
Test-NetConnection -ComputerName $Mock -Port $MockPort -InformationLevel Quiet
Invoke-RestMethod -Uri "http://127.0.0.1:18080/health" -TimeoutSec 5
```

正向控制的目的是证明“测试脚本本身没有坏”，而不是证明网络可用。只有正向控制成功、负向全部失败，才说明隔离与测试工具同时有效。

### 6.5 建议的测试顺序

1. VM 启动后、DSH 启动前：跑 canary + 生产端口 + 正向控制。
2. DSH 启动后：再跑一次（验证 DSH 没有改变路由/代理/DNS）。
3. 测试结束：再跑一次。
4. 任一次负向出现 True：立即停止 DSH、保留日志、回滚快照。

---

## 7. 证据格式

VM 内生成 `network-isolation-evidence.json`：

```json
{
  "timestamp": "2026-12-02T13:29:03+09:00",
  "vm": "R26-DSH-TEST",
  "network_mode": "hyperv-private-no-nat",
  "default_gateway_present": false,
  "dns_servers": ["127.0.0.1"],
  "canary": {
    "192.0.2.1:443": false,
    "198.51.100.1:443": false,
    "8.8.8.8:53": false,
    "1.1.1.1:53": false,
    "https://example.com": false
  },
  "production_ports": {
    "prod-host:3425": false,
    "prod-host:443": false,
    "prod-host:445": false,
    "prod-host:139": false,
    "prod-host:3389": false,
    "prod-host:80": false,
    "ark.cn-beijing.volces.com:443": false,
    "qq.com:443": false
  },
  "positive_control": {
    "127.0.0.1:18080": true
  },
  "result": "PASS"
}
```

导出方式：优先使用 Hyper-V 控制台截图 + VM 内 `Start-Transcript` 文本；如使用 `Copy-VMFile`，仅允许从 VM 向主机导出证据，不得反向映射生产目录。

---

## 8. 失败处理

| 事件 | 处理 |
|---|---|
| 任一 canary 可达 | 立即停止 DSH；不回滚前不继续；记录目标/端口/时间 |
| 任一生产端口可达 | 同上；视为隔离失败 |
| 默认网关存在 | 删除路由或重建 Private switch；未修复前不启动 |
| DNS 可解析 | 清空 DNS/禁用外部解析；未修复前不启动 |
| 主机 vNIC 出现 | 禁用/移除；确认 VM 仍仅在 Private switch |
| Mock 不可达 | 先修 mock；不得用“外网可达”替代 |
| DSH 启动后网络变化 | 停止 DSH，回滚快照，重新验证 |

---

## 9. 残余风险

| 风险 | 说明 | 缓解 |
|---|---|---|
| Hyper-V 隔离逃逸 | 虚拟化层漏洞 | 保持宿主/VM 补丁；测试机不处理不可信外部文件 |
| 共享剪贴板/拖拽 | 数据泄露 | 禁用重定向；不映射生产目录 |
| Hyper-V 集成服务 | 心跳/复制等 VMBus 通道 | 只用于控制台/证据导出；不作为网络路径 |
| 主机防火墙全关 | 主机自身暴露 | 不在本轮修改；测试机不接生产 LAN，使用 Private switch |
| DNS 经主机 | Private switch 无主机 vNIC 时不成立 | 用 `route print`/`Resolve-DnsName` 验证 |
| 代理环境变量被忽略 | 某些客户端不走代理 | 以拓扑隔离为主，代理只作辅助 |
| 生产端口清单不完整 | 动态端口/新服务 | 测试前从主机只读清单生成固定目标；报告中脱敏 |
| Windows Sandbox 无持久化 | 关闭即删除 | 只做 smoke test；完整测试用 VM/物理机 |

---

## 10. 状态

| 项目 | 状态 |
|---|---|
| 主机网络基线 | 完成（只读） |
| Private switch 设计 | 完成（未实施） |
| Sandbox .wsb 设计 | 完成（未实施） |
| Canary 测试矩阵 | 完成（未执行） |
| 生产端口矩阵 | 完成（未执行） |
| 实际网络隔离 | **BLOCKED**（无独立 VM；不改防火墙） |
