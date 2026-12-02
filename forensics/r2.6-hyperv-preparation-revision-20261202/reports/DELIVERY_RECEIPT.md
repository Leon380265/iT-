# 交付回执：R2.6 Hyper-V 准备包修订

- 文档编号：R2.6-HV-RECEIPT-20261202-REV1
- 交付时间：2026-12-02
- 状态：**修订准备完成，交龙娘复核；本轮未执行任何系统级动作**
- 修订目录：`forensics/r2.6-hyperv-preparation-revision-20261202`
- 基线目录：`forensics/r2.6-hyperv-preparation-20261202`（提交 `aba945e`，不改动）
- 仓库：`Leon380265/iT-`，分支 `main`

---

## 1. 修订范围

| 文件 | 修订内容 |
|---|---|
| `RESOURCE_BUDGET.md` | 明确 6 GiB 是初步启动门槛、不是安全保证；增加启动后实时检查；明确 <1.5 GiB 立即停止；禁止擅自增加 VM 内存；4 GiB 客户机 OOM 即停止 |
| `NETWORK_ISOLATION_CHECKLIST.md` | 明确 Private vSwitch 不接物理网络、不提供宿主机到客户机普通网络；canary 失败不能单独证明全出口阻断；增加 vSwitch/VM 网卡/NAT/路由/DNS/IPv4/IPv6/集成服务/共享通道联合证据；mock 必须在客户机内部；禁止增加外网出口 |
| `HOME_OPERATION_GUIDE.md` | 增加 0.1a 只读核实主板具体型号；未确认型号前不把 ASUS 菜单路径当确定步骤；BIOS 只改 AMD SVM，其他项一律不动 |
| `HYPERV_PREPARATION.md` | 未改内容，按原包复制 |
| `DSH_ISOLATED_COPY_PLAN.md` | 未改内容，按原包复制 |
| `evidence/*` | 未改内容，按原包复制 |

### 1.1 主板只读核实

本轮只读查询到：

| 字段 | 值 |
|---|---|
| 主板厂商 | `ASUSTeK COMPUTER INC.` |
| 主板型号 | `PRIME B550M-K ARGB` |
| 主板版本 | `Rev X.0x` |
| BIOS 版本 | `3621` |
| BIOS 日期 | `2025-01-13` |

查询命令：

```powershell
Get-CimInstance Win32_BaseBoard | Select-Object Manufacturer, Product, Version
Get-CimInstance Win32_BIOS | Select-Object Manufacturer, SMBIOSBIOSVersion, ReleaseDate
```

未记录/未导出主板序列号。该信息只用于把 BIOS 菜单路径从“假定 ASUS”降级为“已确认型号的参考路径”，仍要求现场以屏幕实际菜单为准。

---

## 2. 交付文件

| # | 文件 | 字节 | SHA256 | 状态 |
|---:|---|---:|---|---|
| 1 | `reports/HYPERV_PREPARATION.md` | 7,866 | `a28707b945a00545c199a105af90869010186280e47afa79b640831919605288` | 原包复制，未改 |
| 2 | `reports/DSH_ISOLATED_COPY_PLAN.md` | 9,399 | `6ba2528ce21c5942bd71130087e6fb2385becd6531b9431a76b52780b7d15e07` | 原包复制，未改 |
| 3 | `reports/NETWORK_ISOLATION_CHECKLIST.md` | 12,209 | `f63659dae492386b57278760cfbe832712e909d180dc321bd3b9917bef67d18a` | 已修订 |
| 4 | `reports/HOME_OPERATION_GUIDE.md` | 18,629 | `e8549bc4a8a6b6d1ac299b07af920218d691260add5cdd3a9e0bd86e6cd862d1` | 已修订 |
| 5 | `reports/RESOURCE_BUDGET.md` | 8,933 | `278ea984ae63280d89d8a41ab525c05a1823d128c12b0d6af8cf0563bde39888` | 已修订 |
| 6 | `reports/DELIVERY_RECEIPT.md` | 本文件 | 见 `SHA256SUMS.txt` | 本回执 |
| 7 | `evidence/dsh-copy-manifest.csv` | 1,544,650 | `d7bc3462e9d2952455f9a838789bca0f8fb6f0c54727ebd6962e5fb168db7f47` | 原包复制，未改 |
| 8 | `evidence/dsh-copy-summary.json` | 1,572 | `ed1ec651367db4d1ae98fb5f9e0ccbbed52bc6e0fd162d5b5988784a1419fc41` | 原包复制，未改 |
| 9 | `SHA256SUMS.txt` | 见清单 | 见文件自身 | 覆盖除自身外的 8 个文件 |

---

## 3. 关键修订结论

### 3.1 资源

- 6 GiB 只是**初步启动门槛**，不是安全保证；达到 6 GiB 也只能“尝试启动”。
- 启动后必须实时检查宿主可用内存：前 10 分钟每 2 分钟，稳定后每 5–10 分钟，每个测试阶段前后各一次。
- 宿主可用 **<1.5 GiB** 或提交电荷持续 >80%，立即停止 VM；必要时 `Stop-VM -TurnOff`。
- **不得**为了继续测试把 VM 从 4 GiB 调到 6/8 GiB，也不得开 Dynamic Memory 变相扩容。
- 4 GiB 客户机 OOM（事件 2004、DSH 被杀、持续高分页）即停止；改用独立物理机。

### 3.2 网络

- Private vSwitch **不接物理网络**，**不提供宿主机到客户机的普通 IP 网络连接**；宿主管理只走 VMConnect/VMBus。
- RFC 5737 canary 失败只证明测试目标不可达，**不能单独证明所有出口都被阻断**。
- 必须同时收集联合证据：vSwitch、VM 网卡、NAT、宿主/客户机路由、DNS、IPv4、IPv6、集成服务、共享通道。
- 本地 mock **必须运行在客户机内部**，只监听 `127.0.0.1:18080`；跑在宿主判 FAIL。
- 不得为测试增加 External vSwitch、NAT、默认网关、端口转发、代理或任何外网出口。

### 3.3 BIOS

- 先只读核实主板型号；未确认前不把 ASUS 菜单路径当确定步骤。
- 已确认型号 `PRIME B550M-K ARGB`、BIOS `3621`，但菜单仍以屏幕实际为准。
- BIOS **只改 AMD SVM**；不改 Secure Boot、TPM、CSM、启动顺序、XMP/PBO、电压、风扇等。
- 找不到 `SVM Mode` 或菜单不符：停止，不改相邻项。

---

## 4. 本轮明确未执行

| 禁止项 | 状态 |
|---|---|
| 进入 BIOS | 未执行 |
| 启用 Hyper-V | 未执行 |
| 改防火墙 | 未执行 |
| 重启 | 未执行 |
| 创建 VM | 未执行 |
| 启动 DSH | 未执行 |
| 连接生产服务 | 未执行 |
| 复制生产凭据/记忆/聊天 | 未执行 |
| 修改生产源码 | 未执行 |

---

## 5. Raw 回读

上传后对修订目录全部 9 个文件逐文件 Raw 回读，核对字节数与 SHA256；结果以最终提交的回读记录为准。若任一不一致，修订包判 FAIL，不交复核通过。

---

## 6. 交龙娘复核的问题

1. 6 GiB 仅作“初步启动门槛”的表述是否足够，是否还要把 1.5 GiB 中止线写成硬性验收项？
2. 联合证据表是否覆盖了所有已知绕过路径，特别是 DNS 重绑定、IPv6、集成服务和宿主共享？
3. 已确认 `PRIME B550M-K ARGB`/BIOS `3621` 后，BIOS 路径仍保留“以屏幕为准”的降级表述是否合适？
4. 客户机内部 mock 的监听地址是否必须强制 `127.0.0.1`，还是允许 `10.99.0.10`？
5. 4 GiB OOM 后“改用物理机”是否作为唯一结论，还是允许重新审批后改 VM 规格？

---

## 7. 结论

**修订准备完成，交复核；仍不可直接执行。** 只有复核通过、宿主内存达到初步门槛并在运行中守住 1.5 GiB 中止线、网络联合证据全部通过后，才允许进入实际测试。
