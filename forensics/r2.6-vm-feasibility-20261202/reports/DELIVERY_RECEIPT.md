# 交付回执（R2.6 独立测试环境可行性调查）

- 回执编号：R2.6-VM-RECEIPT-20261202
- 日期：2026-12-02（Asia/Seoul）
- 任务：R2.6 REV2 真实 DSH 测试前 C 项阻塞的只读环境调查
- 执行环境：当前 Windows 本机（主机名/用户名已脱敏）
- 交付状态：**调查与设计完成；系统级实施未开始；C 项仍为 BLOCKED**
- GitHub 目标：`Leon380265/iT-`，分支 `main`，目录 `forensics/r2.6-vm-feasibility-20261202`

---

## 1. 交付物清单

以下文件位于本工作根：

`D:\iT\r2.6-real-env-sandbox\vm-feasibility-20261202`

| 序号 | 文件 | 字节 | SHA256 | 用途 |
|---:|---|---:|---|---|
| 1 | `reports/VM_FEASIBILITY_REPORT.md` | 21,721 | `F9641326372EFA7CDAAA7B9E98E2D1E2F4E91749FC878192B51816D473F55FE3` | Windows Sandbox/Hyper-V/独立 VM 可行性、四分类判定 |
| 2 | `reports/ISOLATED_DSH_DESIGN.md` | 12,734 | `49B53D9D43700B403DD8F4D84793630D765DAA29A8FE3B9CF80F78B15F3BFD19` | 独立安装副本、独立 home/profile、禁用 QQ/IM/记忆/凭据 |
| 3 | `reports/NETWORK_ISOLATION_PLAN.md` | 13,214 | `11D817CB37523C05CACBE46210B2A20D4773B273F26250105C8884CA5154A295` | 默认拒绝出站、canary、生产端口阻断验证 |
| 4 | `reports/PREREQUISITES_AND_RISKS.md` | 11,820 | `8801244F7926C3B2FE3F9794DDBABC5508D4A7C727A27FB671193E4A04DD5DB2` | 前置条件、风险、批准清单、回滚 |
| 5 | `reports/DELIVERY_RECEIPT.md` | 本文件 | 见 `SHA256SUMS.txt` | 交付回执 |

### 1.1 支撑证据

| 文件 | 字节 | SHA256 | 说明 |
|---|---:|---|---|
| `evidence/system-baseline.json` | 4,446 | `C93524C8C77D63591FCF807A8212914ED5F8984038DBA6FA8E613CFF350925AC` | 系统/CPU/内存/磁盘/功能/网络只读基线 |
| `evidence/dsh-inventory.json` | 4,323 | `AC726505524D8634CC53C0738FE854E777267BEBB376D7C7E77B4BF8BC6C068B` | DSH 安装/home/profile/版本/指纹 |
| `evidence/dsh-home-paths-src.ts` | 8,798 | `143A1583D9F5203F000DA672DE1DD27FE9994DB9332D8C25F101C149C91CB643` | 证明 `DSH_HOME`/`DSH_AGENTS_HOME` 覆盖机制 |
| `evidence/dsh-home-paths-readme.zh.md` | 6,533 | `F6A06212519F264F25718C5253C1A4B7F5A26DB8DB60F16A45D2D1B0A69823B2` | 包说明 |
| `evidence/dsh-cli-readme.zh.md` | 8,174 | `24537293E8810D5F889B541F264DDD1207181A4AA0E1A1DB6C56E00DB8AA60E2` | CLI/profile/`--dump-config` 说明 |
| `evidence/dsh-package.json` | 18,905 | `EF1E65E27F16FEEB54ADEAD68173E52A5A755D0D02602335BBF5D41CE3554FD9` | 安装包版本/依赖清单 |

`SHA256SUMS.txt` 覆盖上述四个报告与六个证据文件；不覆盖回执自身，避免哈希自指。

---

## 2. GitHub 上传与回读

| 项目 | 值 |
|---|---|
| 仓库 | `https://github.com/Leon380265/iT-` |
| 分支 | `main` |
| 目标目录 | `forensics/r2.6-vm-feasibility-20261202` |
| 目标目录上传前状态 | 不存在（已用 GitHub 目录读取确认；未覆盖历史目录） |
| 旧目录保护 | 未改动 `forensics/r2.6-real-env-sandbox-20261202`、`forensics/r2.6-rev2-review-20261202` |
| 上传方式 | 本地 git 提交 + HTTPS Basic 认证；提交前 `core.autocrlf=false`，避免 CRLF 归一化 |
| 回读方式 | GitHub Raw 逐文件下载，SHA256/字节比对 |
| 回读结果 | 见最终回执/外部回读记录；以 GitHub 目录最新提交为准 |

> 回执不嵌入自身 commit SHA，避免“回执引用提交、提交又改变回执哈希”的自指问题。最终 commit SHA 以 GitHub 目录最新提交和外部回读记录为准。

---

## 3. 调查结论（摘要）

| 项目 | 结论 |
|---|---|
| Windows 版本 | Windows 11 专业版 64 位，Build 26100 |
| 管理员权限 | 当前进程 High Mandatory Level |
| CPU 虚拟化能力 | AMD-V/VM Monitor Mode Extensions=True，SLAT=True |
| 固件虚拟化 | **False**（`systeminfo`：Virtualization Enabled In Firmware: No） |
| Hypervisor | **HypervisorPresent=False** |
| Windows Sandbox | 功能 Disabled；功能包 0；需 BIOS+功能+重启 |
| Hyper-V | 功能 Disabled；功能包 0；需 BIOS+功能+重启 |
| 独立 VM | **当前无法建立**（无 hypervisor/vSwitch/客户机镜像） |
| 独立 DSH 副本 | 设计可行；安装目录 1.05 GiB 可复制；生产 home 1.19 GiB 禁止整体复制 |
| 独立 profile | `DSH_HOME`/`DSH_AGENTS_HOME`/`--profile` 支持；需最小 profile |
| 网络隔离 | 主机防火墙三 profile 全部关闭；不能依赖防火墙；建议 Hyper-V Private switch 或独立物理机 |
| R2.6 C 项 | **BLOCKED**，等待龙娘审查与老大批准 |

---

## 4. 约束遵守证明

| 约束 | 执行情况 |
|---|---|
| 不启用 Windows 功能 | 未运行 `Enable-WindowsOptionalFeature`/DISM |
| 不安装/卸载 VM 软件 | 未安装任何 VM/容器软件 |
| 不修改防火墙规则 | 仅 `Get-NetFirewallProfile` 读取 |
| 不重启 | 未重启主机 |
| 不启动/重启 DSH/小鱼 | 未启动；进程扫描为 0 |
| 不复制生产凭据/记忆 | 未读取/复制 `.credentials.yaml`、`.env`、sessions、memory、QQ 聊天 |
| 不连接生产服务 | 未发起生产服务连接 |
| 不修改生产源码/配置 | 只读；未写入 `D:\iT` 生产目录 |
| 不进行真实工具调用 | 未启动 DSH，未调用任何 DSH 工具 |

---

## 5. 未完成/未验证事项

1. BIOS 是否可进入、AMD SVM 是否被 OEM 锁定。
2. 功能负载能否从 Windows Update 获取，或必须使用 ISO。
3. 客户机 Windows 授权/评估版来源。
4. 复制安装目录后 DSH GUI/CLI 的实际启动行为。
5. Electron userData/单实例锁是否与生产冲突。
6. Hyper-V 下 `AntiCheatExpert`/游戏兼容性。
7. 生产端口完整清单（本轮只确认代表性端口）。
8. 网络隔离实测（本轮禁止建 VM/改网络）。
9. 任何真实 DSH 工具调用（本轮禁止）。

---

## 6. 下一步

1. 龙娘审查四份正文与风险表。
2. 老大决定：独立物理测试机（推荐）或当前主机 Hyper-V（需 BIOS/功能/重启）。
3. 若批准当前主机路径：安排 BIOS 物理操作 + 两次重启维护窗口 + 客户机授权。
4. 批准后再执行 `ISOLATED_DSH_DESIGN.md` 与 `NETWORK_ISOLATION_PLAN.md` 中的实施步骤。
5. 实施后重新生成证据、回读 GitHub，并更新 R2.6 C 项状态。

---

## 7. 状态

| 维度 | 状态 |
|---|---|
| 只读调查 | 完成 |
| 方案设计 | 完成 |
| 系统变更 | 未实施 |
| GitHub 上传 | 完成（详见目录与回读记录） |
| R2.6 C 项 | **BLOCKED** |
