# 第二十一阶段：ACL 权限整改影响面评估与最小权限方案设计

**状态：CRITICAL / NO-GO（仅设计，不实施）**

- 固定参考：第二十阶段补充审查 `dee1b9a3770919a58dbf2ccf095a5a09f7448f5a`；原第二十阶段 `63079176183195f8e208902985028778f81e578c`
- 本阶段工作目录：`D:\iT\dsh-acl-remediation-design-round21-20261204`
- 取证时间：2026-12-04；宿主：`LOCAL_MACHINE`，Windows，PowerShell 7.6.4
- 当前账户：`LOCAL_MACHINE\Administrator`，High Mandatory Level
- 本阶段没有修改任何生产 ACL、文件、注册表或启动入口；没有启停任何 DSH、8777、8787、NapCat、panel、ComfyUI、模型或语音服务
- 证据采集时：DSH 进程 0；`local-model-server` 0；8777 未监听；8787 未监听；WER LocalDumps DSH 键不存在；`procdump.exe` 不存在

## 结论先行

`D:\` 根上的 `Authenticated Users:Modify` 及其继承的 `SDGXGWGR` 权限，已经沿继承链覆盖 `D:\iT` 及绝大多数子目录。普通已认证用户对管理员双击启动的 `D:\iT\launcher` 代码目录具备创建、写入、追加、对象级删除和改名/替换所需的权限，但不具备 `WRITE_DAC`/`WRITE_OWNER`。这构成 **管理员执行链的代码替换风险**，不是“只有 D:\ 根不安全”的单点问题。

本阶段共采集 84 个路径：81 个存在、3 个未来路径不存在；解析 548 条 ACE。81 个存在路径全部出现至少一条 `Authenticated Users` 写/删除类 ACE；这是同一继承模式在 81 个对象上的重复表现，不是 81 个彼此独立的漏洞。8 条根目录 ACE 为显式，540 条为继承。

**NO-GO：在 ACL 整改和入口完整性校验落地前，不得把第二十阶段诊断准备包作为生产诊断入口启用。**

## A–J 回答

| 编号 | 问题 | 结论 |
|---|---|---|
| A | `D:\` 与 `D:\iT` 的危险 ACE 如何传播？ | `D:\` 根有 `Authenticated Users` 的 `Modify`（`0x001301BF`）与 `SDGXGWGR`（`0xE0010000`）；`D:\iT` 没有自己的显式 ACE，只有从根继承的 8 条 ACE。根 ACE 以容器/对象继承继续向 launcher、code、dsh-home、memory、logs、cache 等传播。 |
| B | 是否存在仅收紧关键目录就能解决管理员启动链风险的方案？ | 存在“入口隔离”方案：只对 `D:\iT\launcher`、其入口文件、以及被管理员执行/加载的代码目录做精确 DACL，普通用户只保留 Read/Execute。它能阻断“普通用户先改 launcher.ps1/panel.bat，再等管理员双击”的链路；但不能替代对数据目录、DSH 运行账户和入口完整性的整体治理。 |
| C | 哪些生产目录必须保留运行写权限？ | `dsh-im-bridge` 数据目录、`dsh-home` 的 sessions/storages/cache/attachments/agents、`digital-life-state` 及 organs、`dsh-cache`、ComfyUI 的 input/output/temp/user、NapCat 的 DB/log/config、launcher/panel/bridge 日志、事务目录和未来 diagnostic runs/dumps。代码、模型、node_modules、启动入口只需要 Read/Execute。 |
| D | 哪些代码和启动入口可以改为普通用户只读？ | `D:\iT\launcher` 的 VBS/launcher.ps1/launcher.json/panel.bat、`dsh-im-bridge` 源码、`digital-life-core` 与 `web-ui` 源码、`node_modules`、ComfyUI 代码/custom_nodes、NapCat exe/versions、工具脚本、历史诊断文档。普通用户可读/执行入口，但不能写。 |
| E | panel、DSH 和插件分别需要哪些写权限？ | panel/8787 bridge 写 `state.json`、`im-bridge/settings.json`、用户级 `digital-life-core/genome.json`，并读 organs/记忆；DSH 写 `dsh-home` 运行数据、sessions/storages/cache，读 profiles 与 settings；im-bridge 插件写 `im-bridge` 下的 settings/messages/memory-hub/importance-index/handoff/operation-journal/device-sync/persona-images/voice/photos/drawings。三者不能共用一个“全目录可写”账户。 |
| F | 如何在不拆分一键启动的前提下完成权限分离？ | 保留一个 VBS/快捷方式入口和 UAC，入口只负责校验并调用受保护的 orchestrator；orchestrator 用管理员权限做端口清理、taskkill、Job Object 和启动编排，再通过预先配置的受控令牌/计划任务/服务把 DSH、panel、bridge、NapCat、ComfyUI、语音放到各自运行账户。用户仍然只点一次；但需要凭证托管、账户预置和失败回退，不能在当前轮实施。 |
| G | 现有 ACL 是否可能导致普通用户修改管理员执行的代码？ | 会。`D:\iT\launcher` 及 `launcher.ps1`、`launcher.json`、`panel.bat` 当前继承 `Authenticated Users:Modify`，普通已认证用户可在管理员双击前替换脚本、配置或批处理；VBS 使用 `runas`，但没有启动前签名/哈希校验。 |
| H | 应优先采用方案一还是继续研究方案二？只给设计判断，不实施。 | 设计判断：先把方案一作为最低变更的 containment（入口与代码只读、数据按角色保留写权限），同时继续研究方案二作为目标态。方案二涉及独立账户、DSH exe 位置、用户 profile、taskkill/端口清理和 Job Object，不能在未做 PoC 前直接替代一键启动。**本轮不选择、不实施任何一套。** |
| I | 若以后执行 ACL 变更，如何确保完整备份、逐项校验、失败停止和可恢复？ | 逐路径保存 Owner、DACL SDDL、保护位、显式/继承 ACE 与文件哈希；变更前做只读快照和差异清单，按单路径小批量实施；每一步校验 `Get-Acl`、有效权限、One-Click 健康检查和关键文件哈希；任何一项失败即停止并按原始 SDDL 回滚。禁止 `icacls /reset`、递归清理和广泛 Deny。 |
| J | 生产文件、settings、ACL、注册表、启动入口和全部服务是否保持不变？ | 是。除本阶段输出目录 `D:\iT\dsh-acl-remediation-design-round21-20261204` 外，生产文件、`settings.json`、ACL/Owner、注册表、VBS/launcher/panel、启动入口和全部服务均未修改或启停；正式复核见 `PRODUCTION_UNCHANGED.txt`。 |

## 关键证据

| 项目 | 结果 |
|---|---|
| ACL 路径 | 84 个（81 存在，3 未来路径不存在） |
| ACE 总数 | 548（显式 8，继承 540） |
| `D:\` Owner/Group | `NT AUTHORITY\SYSTEM` / `NT AUTHORITY\SYSTEM` |
| `D:\` DACL Protected | `False` |
| `D:\iT` Owner/Group | `BUILTIN\Administrators` / `LOCAL_MACHINE\None`（公开版脱敏） |
| `D:\iT` 显式/继承 ACE | 0 / 8 |
| `D:\iT\digital-life-core` Owner | `LOCAL_MACHINE\Administrator`（公开版脱敏） |
| 存在路径中出现 AU 写/删除类 ACE 的路径 | 81 / 81 |
| AU 写/删除类 ACE 记录 | 137 |
| 未来诊断路径 | `D:\iT\dsh-diagnostic`、`runs`、`dumps` 均不存在 |
| DSH 进程 | 0；运行账户、子进程令牌、插件令牌均为 `UNKNOWN` |
| GitHub 固定参考 | C2 `dee1b9a...`；原第二十阶段 `630791...` |

## 交付文件索引

本目录包含任务要求的 19 份正式文件：

1. `README.md` — 总览与 A–J
2. `ACL_INHERITANCE_CHAIN.md` — 继承链与 ACE 语义
3. `ACL_ACE_EFFECTIVE_MATRIX.csv` — 548 条 ACE 有效权限矩阵
4. `ACL_BASELINE_SDDL.csv` — 84 路径公开脱敏基线
5. `PATH_ROLE_MAP.csv` — 路径角色、读写需求与敏感性
6. `PROCESS_ACCOUNT_DEPENDENCY.csv` — 进程/账户/端口依赖
7. `SERVICE_WRITE_REQUIREMENTS.md` — 服务写权限与原子替换要求
8. `LEAST_PRIVILEGE_ROLE_MATRIX.csv` — 15 角色 × 12 资源类
9. `REMEDIATION_OPTIONS.md` — 方案一/方案二比较
10. `ELEVATED_ENTRY_SECURITY_PLAN.md` — 管理员入口完整性设计
11. `ONE_CLICK_COMPATIBILITY_REVIEW.md` — 一键启动兼容性
12. `ROLLBACK_DESIGN.md` — 备份、校验、失败停止与回滚
13. `MEMORY_METRIC_SEMANTIC_CORRECTION.md` — 内存指标口径勘误
14. `BLOCKERS_AND_NO_GO.md` — 阻塞项与 NO-GO
15. `PRODUCTION_UNCHANGED.txt` — 生产不变复核
16. `EVIDENCE_INDEX.md` — 证据索引
17. `RAW_READBACK.csv` — GitHub Raw 回读记录（16 内容 MATCH、2 元数据 FINAL_METADATA、1 SELF；最终字节级复核 19/19 MATCH）
18. `SHA256SUMS.txt` — 运行哈希（17 条：16 内容 + `RAW_READBACK.csv`；两个元数据哈希见 `FILE_MANIFEST.csv`）
19. `FILE_MANIFEST.csv` — 19 文件清单、大小/类别与逐文件哈希（自身为 SELF）

`evidence\ACL_RAW.json`、`ACL_BASELINE_SDDL.csv` 的原始完整 Owner/SID 版本只保留在本地，不公开上传。公开版已将用户 SID 替换为 `S-1-REDACTED`，并将本机名替换为 `LOCAL_MACHINE`。

## 设计边界

- 不修改任何 ACL/Owner，不调用 `Set-Acl`，不使用 `icacls /reset`、`/remove`、`/grant`
- 不创建/删除账户，不修改注册表
- 不修改 launcher、VBS、settings、生产源码、记忆数据
- 不启动 DSH 或任何生产服务
- 不创建生产 diagnostic runs/dumps，不创建诊断包装器，不启动第二个 DSH
- 不执行真实部署或回滚
- 不要求用户逐个启动插件
- 不采用广泛的 `Deny Authenticated Users`
- 不做递归 ACL 清理或重置继承
- 不在本轮选择或实施方案 A/B

**最终判断：CRITICAL / NO-GO。**


