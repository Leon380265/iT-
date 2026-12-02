# 前置条件与风险清单（R2.6 独立测试环境）

- 文档编号：R2.6-PREREQ-RISK-20261202
- 状态：**只读调查结果，未实施**
- 用途：供龙娘审查、老大批准前核对

---

## 1. 前置条件总表

状态说明：

- **PASS**：当前已满足
- **ADMIN**：技术上需要管理员授权/系统变更
- **REBOOT**：必须重启（主机或客户机）
- **BLOCKED**：当前无法满足，需外部条件/批准
- **N/A**：不适用于本方案

### 1.1 操作系统与硬件

| ID | 条件 | 当前状态 | 结论 | 需要的动作 |
|---|---|---|---|---|
| OS-01 | Windows 11 Pro/Enterprise 64 位 | Windows 11 专业版，Build 26100，64 位 | PASS | 无 |
| OS-02 | Hyper-V/Sandbox 功能可用 | 功能全部 Disabled | BLOCKED | 启用功能（ADMIN+REBOOT） |
| OS-03 | 功能负载已安装 | 匹配包 0 个 | BLOCKED | Windows Update/ISO 安装负载 |
| HW-01 | 64 位 CPU + SLAT | SLAT=True | PASS | 无 |
| HW-02 | VM Monitor Mode Extensions | True | PASS | 无 |
| HW-03 | BIOS/UEFI 虚拟化开启 | **False** | **BLOCKED** | 进 BIOS 打开 AMD SVM（ADMIN+REBOOT） |
| HW-04 | 内存 ≥4 GiB | 15.91 GiB 总量 | PASS | 建 VM 前关闭重负载应用 |
| HW-05 | 可用内存足够 6 GiB VM | 当前 free 5.13 GiB | RISK | 关闭应用/降到 4–6 GiB；建议维护窗口 |
| HW-06 | 磁盘足够 | D 剩余 271.7 GiB；C 剩余 108.8 GiB | PASS | 预留 80 GiB VM + 快照 |
| HW-07 | UEFI/GPT/NVMe | UEFI，GPT，NVMe | PASS | 无 |
| HW-08 | TPM 2.0 | 存在，Spec 2.0 | PASS | 客户机需 vTPM |
| HW-09 | Secure Boot | 当前 False | RISK（非阻塞） | 评估客户机 Secure Boot 要求 |
| HW-10 | 无其他 hypervisor 冲突 | 未发现 VMware/VirtualBox/Docker 等 | PASS | 保持 |
| HW-11 | 反作弊兼容 | AntiCheatExpert 存在 | RISK | 批准前验证；可能拒绝 Hyper-V |
| HW-12 | 物理可进入 BIOS | 未验证；ASUS AMI UEFI | BLOCKED/UNKNOWN | 现场键鼠显示器；OEM 锁定未知 |

### 1.2 权限与授权

| ID | 条件 | 当前状态 | 结论 | 需要的动作 |
|---|---|---|---|---|
| AUTH-01 | 管理员权限 | High Mandatory Level | PASS（技术） | 仍需用户批准系统变更 |
| AUTH-02 | 启用 Windows 功能授权 | 未批准 | ADMIN | 老大批准 |
| AUTH-03 | 创建 VM/vSwitch 授权 | 未批准 | ADMIN | 老大批准 |
| AUTH-04 | BIOS 变更授权 | 未批准 | ADMIN | 老大批准 + 现场操作 |
| AUTH-05 | 主机重启维护窗口 | 未批准 | REBOOT | 安排窗口，通知受影响服务 |
| AUTH-06 | 客户机 ISO/授权 | 未准备 | BLOCKED | 评估版或独立授权 |
| AUTH-07 | 网络隔离变更授权 | 未批准；本轮禁止改防火墙 | ADMIN | 批准后只在测试 VM 内做 |

### 1.3 虚拟化平台

| ID | 条件 | 当前状态 | 结论 | 需要的动作 |
|---|---|---|---|---|
| VIRT-01 | Hyper-V 可用 | 功能 Disabled；hypervisor 未运行 | BLOCKED | 启用 + 重启 |
| VIRT-02 | vSwitch 管理命令 | 不可用 | BLOCKED | 启用 Hyper-V 管理工具 |
| VIRT-03 | Windows Sandbox 可用 | 功能 Disabled；BIOS 虚拟化 False | BLOCKED | BIOS + 功能 + 重启 |
| VIRT-04 | WSL/容器替代 | 全部 Disabled | BLOCKED | 不推荐；DSH 为 Windows Electron |
| VIRT-05 | 云 Windows VM 替代 | 未开通 | OPTION | 需云账号/预算/合规 |

### 1.4 独立 DSH

| ID | 条件 | 当前状态 | 结论 | 需要的动作 |
|---|---|---|---|---|
| DSH-01 | 安装副本可复制 | 1.05 GiB，含 runtime | PASS（设计） | 复制并校验 `app.asar` |
| DSH-02 | 独立 home 机制 | `DSH_HOME`/`DSH_AGENTS_HOME` 已确认 | PASS | 显式覆盖 |
| DSH-03 | 独立 profile | CLI 支持 `--profile`/`--from-default-profile` | PASS（设计） | 手工最小 profile |
| DSH-04 | 生产 home 可整体复制 | 含凭据/记忆/IM | **禁止** | 只新建干净 home |
| DSH-05 | 无生产凭据 | 当前未复制 | PASS（本轮） | 测试 home 禁止 `.credentials.yaml`/`.env` |
| DSH-06 | profile 无 IM/记忆 | 生产 `desktop` 含 im-bridge/digital-life/meow-memory | **需改造** | 最小 profile，排除 deny list |
| DSH-07 | 模型可离线 | 生产依赖 Magpie/Ark | BLOCKED | 本地 mock 127.0.0.1:18080 |
| DSH-08 | GUI/单实例可验证 | 未启动 | UNVERIFIED | 隔离 VM 内启动副本验证 |
| DSH-09 | 真实工具调用 | 本轮禁止 | BLOCKED | 批准后只在隔离环境做 |

### 1.5 网络隔离

| ID | 条件 | 当前状态 | 结论 | 需要的动作 |
|---|---|---|---|---|
| NET-01 | 主机防火墙可用 | 三个 profile 全部关闭 | RISK | 不能依赖；用拓扑隔离 |
| NET-02 | 物理网卡 | 1 个，已连接 LAN/外网 | 现状 | VM 不接物理网卡 |
| NET-03 | Private switch | 未建 | BLOCKED | Hyper-V 启用后创建 |
| NET-04 | 无默认网关 | 未实施 | BLOCKED | 客户机静态 IP，删默认路由 |
| NET-05 | 外部 DNS 禁用 | 未实施 | BLOCKED | 仅 127.0.0.1 或空 |
| NET-06 | Canary 测试 | 方案完成，未执行 | BLOCKED | 隔离环境内执行 |
| NET-07 | 生产端口阻断 | 方案完成，未执行 | BLOCKED | 隔离环境内执行 |
| NET-08 | QQ/IM 端口阻断 | 未安装/未运行 | PASS（当前） | 测试环境禁止安装 |
| NET-09 | 代理软件排除 | Steam++ 监听 443 | RISK | 测试 VM 不安装/不启动它 |

---

## 2. 风险登记册

| ID | 风险 | 可能性 | 影响 | 等级 | 缓解 |
|---|---|---|---|---|---|
| R-01 | BIOS 虚拟化无法开启/OEM 锁定 | 中 | 高 | 高 | 现场确认；改用独立物理测试机 |
| R-02 | 启用 Hyper-V 后反作弊/游戏异常 | 中 | 中 | 中 | 维护窗口验证；必要时专用测试机 |
| R-03 | 主机重启中断生产/IM/QQ/记忆 | 高 | 中 | 中 | 当前均未运行；仍按维护窗口通知 |
| R-04 | 8 GiB VM 挤压宿主（free 5.13 GiB） | 高 | 中 | 中 | 关闭应用；4–6 GiB；动态内存 |
| R-05 | 功能负载无法从 WU 获取 | 中 | 高 | 高 | 准备 Windows ISO/离线源 |
| R-06 | 客户机 Windows 未授权 | 高 | 中 | 中 | 评估版/独立授权；法务确认 |
| R-07 | 同机目录复制被误当隔离 | 高 | 高 | 高 | 明令禁止；必须 VM/物理机 |
| R-08 | 生产 `DSH_HOME` 被继承 | 高 | 高 | 高 | 包装脚本覆盖 + fail-closed 检查 |
| R-09 | `.credentials.yaml`/`.env` 被复制 | 中 | 高 | 高 | 禁止复制；启动前路径扫描 |
| R-10 | IM/QQ 桥接被加载 | 中 | 高 | 高 | 最小 profile + 进程/目录 deny list |
| R-11 | 记忆数据混入 | 中 | 高 | 高 | 不复制 `storages`/`sessions`/`memory-hub` |
| R-12 | 主机防火墙全关导致隔离失效 | 高 | 高 | 高 | Private switch；不接主机/外网 |
| R-13 | DSH 仍访问 Magpie/Ark | 中 | 高 | 高 | 最小 profile + 网络 canary + mock |
| R-14 | Windows Sandbox 无持久化 | 高 | 中 | 中 | 只做 smoke test；完整测试用 VM |
| R-15 | 复制安装目录后启动失败 | 中 | 中 | 中 | 先 `--dump-config`；失败改用安装包 |
| R-16 | Electron userData/单实例与生产冲突 | 中 | 高 | 高 | 独立 VM/Windows 用户；不共享 `%APPDATA%` |
| R-17 | 快照占满 D 盘 | 低 | 中 | 低 | 预留空间；限制检查点数 |
| R-18 | 证据导出污染生产 | 中 | 高 | 高 | 只读/单向导出；不映射 `D:\iT` |
| R-19 | 客户机 Secure Boot/vTPM 配置失败 | 中 | 中 | 中 | 先建 Gen 2 + vTPM；按官方流程 |
| R-20 | 生产端口清单不完整 | 中 | 中 | 中 | 测试前只读生成固定目标；报告中脱敏 |

---

## 3. 影响清单（启用 Hyper-V/Sandbox/重启）

| 对象 | 影响 | 备注 |
|---|---|---|
| 生产 DSH | 重启会停止；当前未运行 | 不得在生产窗口启动测试 |
| 小鱼/桌面 UI | 随 DSH 停止 | 同上 |
| IM bridge | 重启会停止；当前未运行 | 不在测试环境加载 |
| QQ/NapCat | 当前未运行；重启影响登录态 | 测试环境不安装 |
| 记忆服务 | 重启会停止；数据不得复制 | 生产数据只读保留 |
| 网络代理 `Steam++` | 443 监听；Hyper-V 网络变更可能冲突 | 测试时排除 |
| 反作弊 | Hyper-V 可能触发兼容性问题 | 需实测 |
| 电源/睡眠 | Hyper-V 可能改变行为 | 维护窗口验证 |
| 备份/快照 | D 盘空间占用 | 预留 80 GiB + 快照 |
| 主机启动 | hypervisor/BCD 变化 | 准备回滚 |

---

## 4. 批准前必须回答的问题

1. **物理访问**：能否在维护窗口到机器前进入 BIOS/UEFI？是否有 OEM 锁？
2. **重启窗口**：是否允许至少一次主机重启（BIOS 后一次、功能后一次，可能两次）？
3. **客户机授权**：Windows 11 客户机用评估版、独立授权，还是改独立物理机？
4. **反作弊**：是否接受 Hyper-V 可能影响 `AntiCheatExpert`/游戏？
5. **隔离等级**：是否接受 Hyper-V VM，还是要求独立物理机？
6. **网络**：是否允许创建 Private vSwitch（不接外网）？本轮不改主机防火墙。
7. **测试范围**：R2.6 是否只需要 headless 工具链验证，还是必须完整 Desktop UI？
8. **模型**：是否接受本地 mock，还是必须真实模型（若必须真实模型，默认拒绝出站就与需求冲突，需要单独设计受控 egress）。

---

## 5. 建议的批准路径

### 路径 A（推荐）：独立物理 Windows 测试机

- 不改生产机 BIOS/功能/启动；
- 物理断网或隔离 VLAN；
- 干净 Windows 11 + DSH 副本；
- 隔离强度最高，风险最低；
- 成本：额外机器/授权/部署时间。

### 路径 B：当前主机 + Hyper-V

前置：

1. 现场进 BIOS 打开 AMD SVM；
2. 启用 Hyper-V（含管理工具）；
3. 重启；
4. 创建 Private vSwitch；
5. 安装 Windows 11 客户机（vTPM/Secure Boot）；
6. 干净 DSH 副本 + 最小 profile；
7. 网络 canary + 生产端口验证；
8. 测试后回滚快照。

风险：RAM 紧、反作弊、主机重启、功能负载、客户机授权。

### 路径 C：Windows Sandbox

- 仅在 BIOS/功能完成后做一次性 smoke test；
- 不能作为 R2.6 全流程环境；
- 无持久化，不适合多轮证据。

---

## 6. 回滚设计

| 变更 | 回滚 |
|---|---|
| BIOS SVM | 回 BIOS 关闭 SVM；保存重启 |
| Hyper-V 功能 | `Disable-WindowsOptionalFeature -Online -FeatureName Microsoft-Hyper-V-All`；重启 |
| Sandbox 功能 | `Disable-WindowsOptionalFeature -Online -FeatureName Containers-DisposableClientVM`；重启 |
| vSwitch | `Remove-VMSwitch -Name R26-PRIV`（先删 VM/解除绑定） |
| VM | 删除 VM/磁盘/快照；保留测试证据 |
| BCD hypervisorlaunchtype | 如手动设置，改回 `off`；重启 |
| 网络 | 删除静态 IP/路由；恢复原网卡配置 |
| DSH 测试副本 | 删除 `C:\R26`；不影响生产 home |

回滚前必须确认：没有生产数据被写入测试目录，测试目录没有凭据/记忆副本。

---

## 7. 本轮约束遵守证明

| 约束 | 执行情况 |
|---|---|
| 不启用 Windows 功能 | 未执行 `Enable-WindowsOptionalFeature`/DISM |
| 不安装/卸载 VM 软件 | 未安装任何软件 |
| 不修改防火墙规则 | 只 `Get-NetFirewallProfile` 读取 |
| 不重启 | 未重启 |
| 不启动/重启 DSH/小鱼 | 未启动；进程扫描为 0 |
| 不复制生产凭据/记忆 | 未读取/复制 `.credentials.yaml`、`.env`、sessions、memory、QQ 聊天 |
| 不连接生产服务 | 未发起生产连接 |
| 不修改生产源码/配置 | 只读；未写入 `D:\iT` 生产目录 |
| 不进行真实工具调用 | 未启动 DSH，未调用任何 DSH 工具 |

---

## 8. 状态汇总

| 维度 | 状态 |
|---|---|
| 系统能力调查 | 完成 |
| 硬件可行性 | 部分满足；固件虚拟化 BLOCKED |
| 功能可用性 | BLOCKED |
| 独立 DSH 设计 | 完成（设计） |
| 网络隔离设计 | 完成（设计） |
| 实施 | **未开始** |
| R2.6 C 项 | **BLOCKED** |
