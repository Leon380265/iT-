# 第十八阶段：剩余阻塞项与 A–K 结论

- 文档编号：STAGE18-BLOCKERS-01
- 日期：2026-12-04
- 生产状态：未修改 ACL/Owner/继承；未改 launcher/settings；未建 VM/账户/交换机；未启停 DSH/8787/NapCat/panel；未部署
- 方案状态：A/B 均未选定；第十八阶段不替龙娘选择

## 1. A–K 直接回答

| 问题 | 结论 | 依据/边界 |
|---|---|---|
| A. A-TOK-02 是否已按 deny-only 正确修订？ | **YES（Stage18 修订版）；Stage17 原件仍保留错误** | `TOKEN_GROUPS_DENY_ONLY_CORRECTION.md` 给出 Raw Attributes、0x10/0x04/0x02 判定、`CheckTokenMembership`、AccessProbe 双 fixture；Stage17 三处旧表述作废。Stage17 文件未改写，保持不可变 |
| B. 是否能区分 BA 不存在、BA deny-only、BA enabled？ | **YES（设计上可区分；实测 NO/未验证）** | `BA_ABSENT`/`BA_DENY_ONLY`/`BA_ENABLED`/`BA_OTHER_DISABLED`/`BA_INCONSISTENT` 分类器 + Raw Attributes + `CheckTokenMembership` + AccessProbe；但 TokenProbe 尚无源码/二进制 |
| C. 方案 A 是否存在无法满足 DSH GUI 默认桌面需求的安全冲突？ | **YES** | 官方要求受限应用在非默认桌面运行；A 使用 `winsta0\default`；Medium 不能替代；冲突未解决 |
| D. 非默认桌面是否具有可接受的 DSH 用户体验？ | **NO / NOT VERIFIED（当前不可接受）** | `WinSta0\DSH` 可切换显示，但同一时刻只有一个输入桌面；托盘/任务栏/剪贴板/拖放/IME/通知/语音未验证；独立 Window Station 不能显示 UI |
| E. 是否应先测 B 再测 A？ | **YES** | `ROUND18_TEST_ORDER.md`；B 先建立标准账户/兼容性基线，A 再验证 deny-only/桌面/启动门；顺序不等于选定 |
| F. Windows 主机是否具备建立隔离 VM 的条件？ | **NO（当前）** | Hyper-V 全 Disabled；HypervisorPresent=False；vmms/vmcompute 不存在；固件虚拟化未启用；无 Internal Switch；资源紧张 |
| G. VM 网络是否能做到不连接生产环境？ | **YES（设计）；NOT PROVEN（当前）** | Internal Switch + 无 NAT + 无共享 + 无生产映射 + 主机防火墙/最小端口；当前防火墙全关、无交换机/VM |
| H. TokenProbe/AccessProbe/StartupGateProbe 设计是否可靠？ | **NO（当前不可批准）** | 无源码/SHA/编译产物；TokenProbe 缺 Raw Attributes/bit decode/CheckTokenMembership；AccessProbe 缺逐权利；StartupGateProbe 缺 fail-closed 源码证明 |
| I. 是否具备下一阶段创建隔离 VM 的条件？ | **NO** | F 的阻断项未解决；工具未实现；A 桌面方案未定；无授权启用 Hyper-V/BIOS |
| J. 是否允许生产 ACL 修改？ | **NO** | 本阶段明确禁止；未修改 |
| K. 是否允许生产部署？ | **NO** | 无隔离 VM、无 A/B 选定、无工具验证、无启动门实现、无回滚验证；禁止 |

## 2. 阻塞项清单

| ID | 阻塞项 | 当前事实 | 影响 | 本阶段处理 | 需要谁决定 |
|---|---|---|---|---|---|
| RB18-01 | Hyper-V 功能未启用 | `Microsoft-Hyper-V-All` 及功能族全部 `Disabled`；`HypervisorPresent=False` | 无法创建/枚举 VM/交换机/VHDX | 只读记录；未启用 | 龙娘：是否授权启用 Hyper-V（需重启） |
| RB18-02 | 固件虚拟化未启用 | `Virtualization Enabled In Firmware: No`；`VirtualizationFirmwareEnabled=False` | Hyper-V 无法启动 | 只读记录；未改 BIOS | 龙娘：是否授权 BIOS 启用 AMD-V/SVM 并重启 |
| RB18-03 | 无 Internal Switch | `Get-VMSwitch` 不可用；无交换机证据 | VM 无隔离网络 | 设计见 `VM_NETWORK_ISOLATION_REVIEW.md`；未创建 | 龙娘：授权创建 Lab 交换机 |
| RB18-04 | 主机防火墙全关 | Domain/Private/Public 均 `Enabled=False` | Internal Switch 也不等于隔离；主机服务可能暴露 | 记录；未改 | 龙娘/运维：恢复防火墙与 Lab 规则 |
| RB18-05 | `D$` 默认共享 | `Get-SmbShare` 有 `D$` | VM 若获得凭据/网络可达性可访问生产 D: | 记录；未改 | 龙娘/运维：VM 不保存主机凭据；必要时限制 |
| RB18-06 | 资源紧张 | 空闲 7.51 GiB；D: 空闲 266.97 GiB；最低预算余 16.97 GiB | 6 GiB VM 可用但紧；8 GiB 不 fit；推荐 380 GiB 不 fit | `VM_RESOURCE_BUDGET.csv`；未分配 | 龙娘：接受最低预算/加内存/加盘 |
| RB18-07 | 默认桌面安全冲突 | A 使用 `winsta0\default`；官方要求非默认桌面 | A 不能按安全要求通过 | 审查；未实施 | 龙娘：非默认 desktop、UI broker，或明确接受风险 |
| RB18-08 | 非默认桌面 UX 未验证 | 无 `WinSta0\DSH`/切换器/托盘代理 | D 不能答 YES | 设计审查；未创建 | 龙娘：是否投入 UI broker/desktop 切换设计 |
| RB18-09 | 测试工具不存在 | Stage17/18、D:\Lab 无源码/二进制 | A-TOK-02/权限/fail-closed 无法执行 | 设计审查；未编译 | 龙娘：授权在 VM 编写/编译/审查 |
| RB18-10 | A/B 未选定 | 第十七阶段未选；本阶段只改顺序 | 不能进入实施/部署 | 不替龙娘选 | 龙娘：最终选择 A/B |
| RB18-11 | panel 直写 settings | `bridge.mjs:596` 直接写 settings；settings ACL 收紧会破坏 panel | 方案 A 数据/设置隔离受阻 | 记录；未改 | 龙娘：panel 改 API 或接受耦合 |
| RB18-12 | `settings.json.tmp` 竞态 | 固定 tmp 路径；当前不存在；代码无 `O_NOFOLLOW`/独占创建 | 符号链接/硬链接/rename 竞态可能越界 | 记录；未测 | 龙娘：是否列为 P0 并先修 |
| RB18-13 | 生产依赖仍可写 | `D:\iT` AU Modify 含 DELETE；launcher/panel/NapCat/插件代码 AU Modify | 普通用户可替换管理员执行链 | 第十七阶段已登记；未改 | 龙娘：是否重建 `D:\iT` DACL/收敛入口 |
| RB18-14 | 生产 DSH 实际 token 未采样 | 当前无 DSH 进程 | “管理员推断”仍非实测 | 未启动 | 龙娘：是否允许在隔离 VM 采样，不在生产 |
| RB18-15 | 无 VM 创建授权 | 本阶段明确只做前置核验 | 不能自行建 VM/账户/交换机 | 未创建 | 龙娘：下一阶段授权 |

## 3. 生产回归核对

本阶段只读复核，结果如下：

| 项 | 实测 | 判定 |
|---|---|---|
| Stage17 13 个 SHA256SUMS 条目 | 13/13 PASS | Stage17 内容未被本阶段改写 |
| 生产 `index.js` | 978,578 B；`865B23D1...AB086A` | 与第十七阶段基线一致 |
| 候选 `index.js` | 981,561 B；`AFF1C5E6...50C862` | 一致 |
| `launcher.ps1` | 22,127 B；`E71EFFCF...7F3882` | 一致 |
| `launcher.json` | 1,279 B；`E0369098...9ABFE79` | 一致 |
| `panel.bat` | 68 B；`4F3FA91B...CA97B6` | 一致 |
| `启动iT.vbs` | 510 B；`0FB0BEFB...FADB76` | 一致 |
| `settings.json` | 12,868 B；`1B509BE5...62515B` | 一致 |
| `DeepSeek Harness.exe` | 246,341,104 B；`96062A66...D3029A` | 一致 |
| `settings.json.tmp` | 不存在 | 一致 |
| `D:\iT` ACL | Owner BA；Protected False；AU `Modify, Synchronize` 含 DELETE；BU RX | 与第十七阶段一致；未修改 |
| `iT-DSH` 用户/组 | 不存在 | 未创建生产账户 |
| 管理员组 | 仅 `Administrator` | 未新增管理员 |
| txn.json | 检查根目录未发现 | 未新建事务 |
| DSH/8787/NapCat/panel | 无 DSH 进程；无相关监听端口；无相关服务 | 未启停 |
| 生产部署 | 未执行 | 未部署 |

详细原始输出：`evidence/PRODUCTION_REGRESSION_AND_STAGE17_IMMUTABILITY.txt`。

## 4. 当前允许/不允许

| 动作 | 状态 |
|---|---|
| 读取 Stage17/生产文件、ACL、服务、端口 | 允许（已完成） |
| 写 Stage18 工作目录 | 允许（已完成/进行中） |
| 修改 Stage17 文件 | **禁止**；保持不可变 |
| 修改生产 ACL/Owner/继承 | **禁止** |
| 修改 launcher/config/settings/VBS/panel | **禁止** |
| 创建生产账户/组/事务目录 | **禁止** |
| 启用 Hyper-V/改 BIOS/建交换机/建 VM/建 VHDX | **禁止（本阶段）**；只报告缺口 |
| 修改主机网络/防火墙/SMB | **禁止** |
| 启停 DSH/8787/NapCat/panel | **禁止** |
| 生产部署/回滚 | **禁止** |
| 编译/运行 TokenProbe/AccessProbe/StartupGateProbe | **禁止（本阶段）** |
| 读取真实记忆/会话/Cookie/Token/私钥 | **禁止** |

## 5. 下一阶段准入条件

1. 龙娘授权启用 Hyper-V 与 BIOS 虚拟化，并重启；
2. 创建 Internal Switch + 主机防火墙最小规则；
3. 资源按最低预算落实，接受 16.97 GiB 余量；
4. 实现并审查 `TokenProbe`/`AccessProbe`/`StartupGateProbe`，有源码/SHA；
5. 龙娘对 A 的桌面方案作出选择；
6. 先 B 后 A 执行；
7. 生产 ACL/部署继续禁止，直到隔离测试通过并另行授权。
