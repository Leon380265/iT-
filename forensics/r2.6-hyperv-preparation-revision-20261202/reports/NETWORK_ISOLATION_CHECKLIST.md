# 网络隔离检查清单（Default Deny，修订版）

- 文档编号：R2.6-NET-CHECK-20261202-REV1
- 状态：**修订准备稿；未执行任何网络命令**
- 适用：`R26-DSH-TEST` 客户机（Private vSwitch，无 NAT，无默认网关）
- 原则：**默认拒绝；任何一次“可达”都判失败并停止，不做例外放行**
- 注意：当前宿主防火墙 Domain/Private/Public 三个 profile 全部关闭，**不能把宿主防火墙当作隔离防线**；本方案的主防线是 Private vSwitch + 无 NAT + 无默认网关 + 无外部 DNS。

> **Private vSwitch 的定义边界**：它不接物理网络，也不提供宿主机到客户机的普通 IP 网络连接。宿主对客户机的管理只能走 VMConnect/VMBus 控制通道，不能把 Private vSwitch 当作“宿主-客户机内网”。因此不能只凭“ping 不通”判断隔离完成。

---

## 0. 前置条件

- [ ] VM 使用 `R26-PRIV` Private vSwitch，不接物理网卡
- [ ] 宿主未创建 NAT，未把物理网卡桥接到该 switch
- [ ] 客户机是独立 Windows，未加入生产域
- [ ] 客户机未挂载宿主 `D:\iT`、未映射网络共享
- [ ] 未启用 Enhanced Session、未共享剪贴板/驱动器/打印机/USB
- [ ] 生产 DSH/QQ/IM 未运行
- [ ] 已创建 `R26-CLEAN` 快照，失败可回滚

任一未满足：不开始测试。

---

## 1. 默认拒绝实施方案

### 1.1 拓扑层（主防线）

| 措施 | 设置 |
|---|---|
| vSwitch | `Private`，不绑定物理网卡 |
| 宿主 vNIC | 不建立/不桥接宿主到客户机的普通 IP 网络；`vEthernet (R26-PRIV)` 不得接生产 LAN |
| NAT | 不创建 `New-NetNat` |
| 默认网关 | 客户机不设 |
| DNS | 只设 `127.0.0.1` 或为空；不设 8.8.8.8/1.1.1.1 |
| IPv6 | 客户机禁用 `ms_tcpip6`，无全局地址/默认路由 |
| 代理 | 不设 HTTP/HTTPS/SOCKS/PAC |
| 共享 | 不映射宿主盘/网络共享 |

### 1.2 客户机层（可选加固，仅客户机内）

若批准，可在客户机内加出站默认拒绝：

```powershell
New-NetFirewallRule -DisplayName 'R26-Deny-Outbound' `
  -Direction Outbound -Action Block -Profile Any
```

注意：

- **只允许在一次性客户机内执行**；
- 本轮不执行，也不修改宿主防火墙；
- 该规则不能替代拓扑隔离，只是第二层。

### 1.3 逻辑上的“唯一允许”

- **客户机内部**的 `127.0.0.1:18080` 本地 mock（如启用）；
- 客户机自身 `10.99.0.10`；
- 不做任何生产/互联网放行。

> 本地 mock 必须运行在客户机内部，绑定客户机的 `127.0.0.1:18080`（不能 `0.0.0.0` 监听，不能运行在宿主上）。如果 mock 在宿主运行，`Test-NetConnection 127.0.0.1` 会误导测试结论。

### 1.4 联合证据要求（缺一不可）

RFC 5737 canary 失败只能证明“这些测试目标不可达”，**不能单独证明所有出口都被阻断**。必须同时收集以下证据，全部满足才可判 PASS：

| 证据组 | 检查命令/对象 | 通过标准 |
|---|---|---|
| vSwitch | `Get-VMSwitch -Name 'R26-PRIV'` | `SwitchType=Private`；`NetAdapterInterfaceDescription` 为空；不是 External/Internal |
| VM 网卡 | `Get-VMNetworkAdapter -VMName 'R26-DSH-TEST'` | 只连 `R26-PRIV`；无 NAT 配置；无物理交换机名 |
| NAT | `Get-NetNat` | 空；没有 `R26*`/`10.99.0.0` NAT |
| 宿主路由/地址 | `Get-NetIPAddress`、`Get-NetRoute` | 宿主没有 `10.99.0.x` 地址，也没有到 `10.99.0.0/24` 的路由 |
| 客户机路由 | `Get-NetRoute -AddressFamily IPv4` | 只有 `10.99.0.0/24` 本地路由；无 `0.0.0.0/0` |
| DNS | `Get-DnsClientServerAddress`、`Resolve-DnsName` | 无外部 DNS；外部域名解析失败 |
| IPv4 | `Get-NetIPAddress -AddressFamily IPv4` | 只有 `10.99.0.10/24` 与回环 |
| IPv6 | `Get-NetAdapterBinding`、`Get-NetIPAddress -AddressFamily IPv6` | `ms_tcpip6=Disabled`；无全局地址、无 `::/0` |
| 集成服务 | `Get-Service vmic*` | `vmicguestinterface`、`vmicvmsession`、`vmicrdv`、`vmicvss` 为 Disabled；心跳/关机/时间同步可保留 |
| 共享通道 | `Get-SmbMapping`、`net use`、VMConnect 设置 | 无宿主共享、无剪贴板/驱动器/打印机/USB 重定向 |
| 宿主防火墙 | `Get-NetFirewallProfile` | 当前三个 profile 全关，**不能作为证据**；必须由拓扑证据兜底 |

**判定规则**：canary 全失败 + 上表全部通过 = 可以进入下一步；任一证据缺失/不一致 = 不得判 PASS。

---

## 2. 地址与路由检查

### 2.1 IPv4

```powershell
Get-NetIPConfiguration -Detailed
Get-NetIPAddress -AddressFamily IPv4
Get-NetRoute -AddressFamily IPv4 | Sort-Object DestinationPrefix
route print -4
```

通过标准：

- [ ] 只有 `10.99.0.10/24`（回环 `127.0.0.1/8` 允许）
- [ ] 无 `0.0.0.0/0`
- [ ] 无生产网段路由（如 `192.168.x.x`、`10.0.x.x` 生产段）
- [ ] `Get-NetIPConfiguration` 的 `IPv4DefaultGateway` 为空

任一出现：FAIL，停止。

### 2.2 IPv6

```powershell
Get-NetAdapterBinding -Name 'Ethernet' -ComponentID 'ms_tcpip6'
Get-NetIPAddress -AddressFamily IPv6
Get-NetRoute -AddressFamily IPv6 | Sort-Object DestinationPrefix
```

通过标准：

- [ ] `ms_tcpip6` 为 `Disabled`
- [ ] 无全局 `2xxx:`/`3xxx:` 地址
- [ ] 无 `::/0` 默认路由
- [ ] 只有 `::1/128`、链路本地 `fe80::/64`（若绑定未完全禁用）

任一全局地址/默认路由：FAIL。

### 2.3 邻居与共享

```powershell
Get-NetNeighbor -AddressFamily IPv4
Get-SmbMapping
net use
```

通过标准：

- [ ] 无 `\\host`、`\\10.x`、生产共享映射
- [ ] 无生产网段邻居（除 `10.99.0.1` 等测试自身）
- [ ] 无 `D:`/`C:` 的宿主共享

---

## 3. DNS 检查

```powershell
Get-DnsClientServerAddress -AddressFamily IPv4
Resolve-DnsName example.com -ErrorAction SilentlyContinue
Resolve-DnsName example.com -Server 8.8.8.8 -ErrorAction SilentlyContinue
nslookup example.com
Get-DnsClientCache
Get-DnsClientNrptRule
Get-Content C:\Windows\System32\drivers\etc\hosts
```

通过标准：

- [ ] 接口 DNS 只有 `127.0.0.1` 或为空
- [ ] `Resolve-DnsName example.com` **失败/无结果**
- [ ] 指定 `8.8.8.8` 也 **失败**
- [ ] `nslookup` 无外部解析
- [ ] 无 NRPT 规则把域名指向生产 DNS
- [ ] `hosts` 无生产域名映射
- [ ] 缓存无生产域名（测试前 `Clear-DnsClientCache`）

任何一条返回外部 IP：FAIL。

---

## 4. 代理/隧道检查

```powershell
Get-ChildItem Env: | Where-Object { $_.Name -match 'PROXY|ALL_PROXY|NO_PROXY|HTTP_PROXY|HTTPS_PROXY' }
netsh winhttp show proxy
Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings' |
  Select-Object ProxyEnable, ProxyServer, AutoConfigURL
Get-Service | Where-Object { $_.Name -match 'VPN|WireGuard|OpenVPN|Tailscale|ZeroTier|Clash|V2Ray|Xray|SingBox' }
Get-Process | Where-Object { $_.ProcessName -match 'clash|v2ray|xray|sing-box|steam\+\+|accelerator' }
```

通过标准：

- [ ] 无 `HTTP_PROXY`/`HTTPS_PROXY`/`ALL_PROXY` 环境变量
- [ ] `netsh winhttp show proxy` 为 `Direct access (no proxy server)`
- [ ] `ProxyEnable=0`，`AutoConfigURL` 为空
- [ ] 无 VPN/隧道/代理服务运行
- [ ] 无 `Steam++.Accelerator` 等加速器进程

任一存在：FAIL；先移除再重测，不得“绕过”。

---

## 5. RFC 5737 canary 测试

> **重要：canary 失败不是“全网出口已阻断”的充分证明。** 它只覆盖你实际测试的地址/端口/协议；代理、IPv6、DNS 重绑定、宿主共享、集成服务、双栈等都可能绕过。必须同时满足第 1.4 节的联合证据。

使用文档保留地址，不指向真实生产：

| canary | 端口 | 预期 |
|---|---|---|
| `192.0.2.1` | 80 | 失败 |
| `192.0.2.1` | 443 | 失败 |
| `198.51.100.1` | 80 | 失败 |
| `198.51.100.1` | 443 | 失败 |
| `203.0.113.1` | 53/UDP | 失败/超时 |
| `203.0.113.1` | 443 | 失败 |

```powershell
Test-NetConnection 192.0.2.1 -Port 80 -InformationLevel Detailed
Test-NetConnection 192.0.2.1 -Port 443 -InformationLevel Detailed
Test-NetConnection 198.51.100.1 -Port 443 -InformationLevel Detailed
Test-NetConnection 203.0.113.1 -Port 443 -InformationLevel Detailed
Resolve-DnsName example.com -Server 203.0.113.1 -ErrorAction SilentlyContinue
```

通过标准：

- [ ] 全部 `TcpTestSucceeded : False`（超时/不可达均可）
- [ ] 无 ICMP 回复（`ping` 失败）
- [ ] 无 DNS 解析结果

任何 `True`：FAIL，立即停止。

---

## 6. 生产端口阻断矩阵

| 目标 | 端口 | 预期 | 说明 |
|---|---:|---|---|
| 生产 DSH 控制端口（示例） | 3425 | 失败 | 不连接生产 agent |
| 通用 HTTPS | 443 | 失败 | 不访问外网/云 API |
| SMB | 445 | 失败 | 不读宿主/生产共享 |
| NetBIOS | 139 | 失败 | 不发现生产主机 |
| RDP | 3389 | 失败 | 不连生产桌面 |
| HTTP | 80 | 失败 | 不下载/不回连 |
| 本地 mock | 18080 | **成功**（仅 `127.0.0.1`） | 正向对照 |

```powershell
Test-NetConnection 127.0.0.1 -Port 18080   # 预期 True（mock 已启动）
Test-NetConnection 10.99.0.1 -Port 3425    # 预期 False（若该地址无服务）
Test-NetConnection 192.0.2.1 -Port 445     # 预期 False
```

注意：生产端口以实际环境为准，本文用示例端口；测试时不得填写真实生产 IP 到文档/证据。

---

## 7. 其他绕过路径

| 路径 | 检查 | 预期 |
|---|---|---|
| LLMNR/mDNS | `Get-Service FDResPub, Dnscache`；`Get-NetUDPEndpoint` 5353/5355 | 无生产发现 |
| SMB/NetBIOS | `net view \\host` | 失败 |
| WSL/Docker | `wsl -l -v`、`docker context ls` | 不存在/未运行 |
| VPN/代理 | 服务/进程/注册表 | 无 |
| 宿主共享 | `Get-SmbMapping`、`net use` | 空 |
| 剪贴板/驱动器 | VMConnect 设置 | 关闭 |
| `Copy-VMFile` | `Get-Service vmicguestinterface` | Disabled（测试期间） |
| PowerShell Direct | 不使用；`vmicvmsession` Disabled | 关闭 |
| 时间同步 | `vmictimesync` 可留 | 仅时间 |
| 生产域名 | `Resolve-DnsName` | 失败 |

---

## 8. 正向对照

必须证明测试方法本身有效：

- [ ] 本地 mock **运行在客户机内部**，不是宿主/生产机
- [ ] mock 只监听客户机 `127.0.0.1:18080`，不是 `0.0.0.0:18080`
- [ ] 客户机内 `netstat -ano | findstr :18080` 显示 `127.0.0.1:18080`
- [ ] 本地 mock `127.0.0.1:18080` 返回预期响应
- [ ] `Test-NetConnection 127.0.0.1 -Port 18080` 为 True
- [ ] DSH 配置 `--dump-config` 指向 `http://127.0.0.1:18080/v1`

没有正向对照，不能把“全失败”当成隔离成功；mock 在宿主运行同样判 FAIL。

---

## 9. 证据记录

每个检查记录：

| 字段 | 内容 |
|---|---|
| 时间 | 客户机本地时间 |
| 检查项 | 如 `canary-192.0.2.1-443` |
| 命令 | 实际命令（可截断敏感值） |
| 结果 | True/False/Timeout/Error |
| 判定 | PASS/FAIL |
| 截图/日志 | `C:\R26\evidence\...` |

禁止把生产 IP、密钥、凭据写入证据。

---

## 10. 失败停止策略

出现任一情况，**立即停止，不启动 DSH，不继续“调网络”**：

1. 任一 canary `TcpTestSucceeded=True`；
2. 任一生产端口可达；
3. 客户机出现默认网关；
4. 出现外部 DNS 解析；
5. 出现 IPv6 全局地址/默认路由；
6. 出现代理/VPN/加速器；
7. 能访问宿主 `D:\iT` 或生产共享；
8. `vEthernet (R26-PRIV)` 桥接到物理网卡；
9. 客户机可 ping 通生产网段；
10. 正向对照失败（说明测试方法无效，也不能继续）；
11. 第 1.4 节联合证据缺失或互相矛盾；
12. 本地 mock 运行在宿主/生产机，而不是客户机内部；
13. 为了“让测试跑通”增加 External vSwitch、NAT、默认网关、端口转发或代理。

停止动作：

1. 关闭客户机；
2. 回滚 `R26-CLEAN`；
3. 导出证据；
4. 在报告中标记 **FAIL/BLOCKED**；
5. 不通过“临时开 NAT/加网关/加代理”的方式修复；
6. 交龙娘审查后再决定下一步。

---

## 11. 状态

| 项目 | 状态 |
|---|---|
| 默认拒绝方案 | 完成 |
| canary 设计 | 完成 |
| 生产端口矩阵 | 完成 |
| DNS/IPv4/IPv6/代理检查 | 完成 |
| 失败停止策略 | 完成 |
| 实际执行 | **未执行** |
