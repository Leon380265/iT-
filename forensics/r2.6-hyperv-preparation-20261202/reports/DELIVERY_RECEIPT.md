# 交付回执：R2.6 Hyper-V 远程准备

- 文档编号：R2.6-HV-RECEIPT-20261202
- 交付时间：2026-12-02
- 状态：**准备完成，交龙娘审查；本轮未执行任何系统级变更**
- 内容提交：`83d8573`（`docs(r2.6): add Hyper-V remote preparation package`）
- 最终提交：本回执所在提交（以仓库 `main` HEAD 为准）
- 独立目录：`forensics/r2.6-hyperv-preparation-20261202`
- 仓库：`Leon380265/iT-`，分支 `main`
- 目录树：https://github.com/Leon380265/iT-/tree/main/forensics/r2.6-hyperv-preparation-20261202

---

## 1. 交付清单

| # | 文件 | 字节 | SHA256 | 状态 |
|---:|---|---:|---|---|
| 1 | `reports/HYPERV_PREPARATION.md` | 7,866 | `a28707b945a00545c199a105af90869010186280e47afa79b640831919605288` | 已上传，Raw 一致 |
| 2 | `reports/DSH_ISOLATED_COPY_PLAN.md` | 9,399 | `6ba2528ce21c5942bd71130087e6fb2385becd6531b9431a76b52780b7d15e07` | 已上传，Raw 一致 |
| 3 | `reports/NETWORK_ISOLATION_CHECKLIST.md` | 9,069 | `6f4051fbaca6c79e60f640e29a5f021f8dadf0d9fd6c222bb98902319f6e38e5` | 已上传，Raw 一致 |
| 4 | `reports/HOME_OPERATION_GUIDE.md` | 15,839 | `b67c2fca3c7373b1fa40fbb5964161c2937858150b9c7f331222d5c498ae845d` | 已上传，Raw 一致 |
| 5 | `reports/RESOURCE_BUDGET.md` | 6,122 | `8be0ab8f7b7025f9589c095d2cfd13cd54f4f82fe37c996924e11f277c4cb51d` | 已上传，Raw 一致 |
| 6 | `reports/DELIVERY_RECEIPT.md` | 本文件 | 见最终提交回读 | 本回执，最终提交单独回读 |
| 7 | `evidence/dsh-copy-manifest.csv` | 1,544,650 | `d7bc3462e9d2952455f9a838789bca0f8fb6f0c54727ebd6962e5fb168db7f47` | 已上传，Raw 一致 |
| 8 | `evidence/dsh-copy-summary.json` | 1,572 | `ed1ec651367db4d1ae98fb5f9e0ccbbed52bc6e0fd162d5b5988784a1419fc41` | 已上传，Raw 一致 |
| 9 | `SHA256SUMS.txt` | 686 | `d916b571070e2b25125eca3ce74b07235ae85d51e67bdee550ca9097aed1e9c0` | 已上传，Raw 一致 |

> `SHA256SUMS.txt` 覆盖 1–5、7–8；`DELIVERY_RECEIPT.md` 与 `SHA256SUMS.txt` 自身不参与自引用校验。

---

## 2. Raw 回读结果

对内容提交 `83d8573` 的 8 个内容文件逐文件访问 `raw.githubusercontent.com` 并计算 SHA256：

- 回读文件：8/8
- 字节一致：8/8
- SHA256 一致：8/8
- 失败：0

回读方式：`curl --noproxy '*' --ssl-no-revoke -fsSL <raw-url>`，本地 `Get-FileHash -Algorithm SHA256`，与上传前哈希逐项比对。

本回执随最终提交再单独回读；最终提交合计 9 个文件，按同样方式逐文件核对。

---

## 3. 本轮实际完成

| 项目 | 结果 |
|---|---|
| DSH 安装目录完整清单 | 7,884 行；7,881 可复制，3 排除 |
| 可复制字节 | 1,129,412,586 B（约 1.05 GiB） |
| 排除字节 | 343,143 B |
| 新 home/agents 设计 | `C:\R26\dsh-home`、`C:\R26\agents-home` |
| profile 设计 | `r26-headless`，仅 base + headless + 本地 mock |
| Hyper-V 规格 | 4 GiB / 2 vCPU / 80 GiB 动态 VHDX |
| 网络 | Private `R26-PRIV`，无 NAT，无默认网关 |
| 客户机网络 | `10.99.0.10/24`，无外部 DNS，IPv6 禁用 |
| 隔离验证 | RFC 5737 canary + 生产端口矩阵 + DNS/代理/IPv6 检查 |
| 回家手册 | BIOS SVM、Hyper-V、重启检查、vSwitch、VM、DSH、profile、隔离验证 |

---

## 4. 本轮明确未执行

| 禁止项 | 状态 |
|---|---|
| 进入 BIOS | 未执行 |
| 启用 Hyper-V / Sandbox | 未执行 |
| 修改防火墙 | 未执行（宿主三个 profile 仍为关闭状态） |
| 重启 | 未执行 |
| 创建/启动 VM | 未执行 |
| 安装软件 | 未执行 |
| 启动 DSH | 未执行 |
| 连接生产服务 | 未执行 |
| 复制生产凭据/记忆/聊天 | 未执行 |
| 修改生产源码 | 未执行 |

---

## 5. 关键结论与风险

1. **4 GiB 方案可行但很紧**：当前宿主 free 5.13 GiB，低于保守启动门槛 6.0 GiB；启动后约剩 1.1 GiB，必须关应用或改用物理机。
2. **不要擅自升 6 GiB**：用户明确要求先按 4 GiB 评估；若 OOM，正确动作是停止/换物理机，不是加内存硬扛。
3. **宿主防火墙全部关闭**：隔离不能依赖防火墙，必须依赖 Private vSwitch + 无 NAT + 无默认网关 + 无 DNS。
4. **DSH 副本可能启动失败**：复制目录可能依赖原安装路径/更新元数据；失败时改用 VM 内正式安装，不能回退到生产 home。
5. **Windows 11 离线 OOBE 可能受阻**：不得为 OOBE 临时开 NAT；准备 unattend/离线介质，否则停止。
6. **生产插件必须排除**：`dsh-im-bridge`、`digital-life-core`、`meow-memory`、`qq-mode`、`dsh-volcengine-plugin`、`dshmarket`、`dsh-pet`、`dsh-whale-widget`、`sandbox-policy` 的 `D:/iT` 可写根。
7. **当前 C 项仍 BLOCKED**：固件虚拟化未开、Hyper-V 未启用；本轮只是准备，不是验收通过。

---

## 6. 交龙娘审查的问题

1. 4 GiB/2 vCPU 是否作为最低验收配置，还是必须等物理机？
2. 当前 free 5.13 GiB 的门槛判定是否接受“关应用后 ≥6.0 GiB 才启动”？
3. `r26-headless` 手工 profile 是否需要改为 `--from-default-profile headless` 初始化？
4. 复制目录启动失败时，是否允许在 VM 内用正式安装包重装（仍不接生产）？
5. 生产端口矩阵的示例端口是否要替换为实际端口清单（只写入内部，不写入公开文档）？
6. 回执是否接受“本回执在最终提交单独回读”，还是要求回执也纳入同一 `SHA256SUMS`？

---

## 7. 结论

**准备完成，可交审查；不可直接执行。** 回家后先按 `HOME_OPERATION_GUIDE.md` 逐步操作，任何一步失败即停；网络隔离未全部通过前，不启动 DSH。
