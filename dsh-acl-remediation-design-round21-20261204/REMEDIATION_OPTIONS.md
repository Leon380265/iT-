# 最小权限整改方案比较

## 0. 前提

- 本轮只设计，不实施。
- 不使用广泛 `Deny Authenticated Users`，不使用递归 `icacls` 清理或重置继承。
- 不创建/删除账户，不修改注册表，不修改 launcher/VBS/settings/生产源码。
- 不启动 DSH 或生产服务。
- 方案一/方案二都不在本轮选择；最终由用户/龙娘审核后拍板。

## 1. 方案一：保留当前账户模型，精确隔离关键管理员入口和代码

### 1.1 思路

保留“双击 VBS → UAC → launcher.ps1 管理员 → NapCat/panel/DSH”的现有启动链，只收紧“普通用户不应写”的目录：

- `D:\iT\launcher` 及其入口文件：`BUILTIN\Administrators` / `SYSTEM` Full，`BUILTIN\Users` Read/Execute，`Authenticated Users` 无写/删除。
- `D:\iT\dsh-im-bridge` 源码（不含需要写的 `assets`）：管理员/SYSTEM Full，bridge 运行账户 Read/Execute，普通用户 Read/Execute。
- `D:\iT\digital-life-core`、`web-ui`、`node_modules`、ComfyUI 代码、NapCat exe/versions、工具脚本：只读+执行。
- `settings.json`、`profiles`、`agent-memory`、`digital-life-state` 等敏感配置/记忆：仅管理员/SYSTEM 与对应运行账户写，普通用户不写。
- 运行数据目录：保留现有运行账户（当前就是管理员链）写；如果未来改为标准账户，再按方案二细分。
- 未来 `D:\iT\dsh-diagnostic\runs` / `dumps`：创建时先落保护 ACL，再允许诊断会话写。

### 1.2 需要保留的原有权限

- `BUILTIN\Administrators` / `SYSTEM` 的 FullControl。
- 当前管理员账户对 launcher、panel、DSH 的启动/停止/端口清理能力。
- `BUILTIN\Users` 对入口的 Read/Execute（否则用户无法双击启动）。
- 当前服务对运行数据、settings、日志的写能力。
- 现有 Job Object、`taskkill`、端口清理语义。

### 1.3 需要收紧的权限

- 从 `D:\iT` 及其子树移除 `Authenticated Users` 的 `Modify` 和 `SDGXGWGR` 继承（不是 Deny，而是移除 Allow 并让受保护 DACL 截断继承）。
- 对 `D:\iT\launcher`、代码目录、settings、profiles、memory、state、logs 设置显式 DACL；只给需要的人/进程。
- `BUILTIN\Users` 在入口和代码上只保留 Read/Execute；在数据上按需只读，不写。
- 不允许普通用户对 `D:\iT` 根创建任意新文件；至少不能让新文件成为管理员执行链的一部分。

### 1.4 对一键启动的影响

- 双击 VBS、UAC、launcher 自提权、端口清理、Job Object、NapCat/panel/DSH 顺序不变。
- 因为 launcher/panel/DSH 仍是管理员链，当前功能预计保持不变。
- 需要验证：`D:\iT\launcher` 日志仍可写；`panel.bat` 可读；`settings.json` 可写；Job Object 仍能纳管子进程。
- 需要验证：普通用户双击 VBS 时只读入口是否能正常触发 UAC；如果 VBS 需要写临时文件，必须改为不使用可写入口目录。

### 1.5 对 DSH 插件的影响

- 插件代码只读，插件安装/更新由管理员执行。
- 插件运行时写数据目录仍由当前管理员链完成；如果插件在代码目录内写（例如 ComfyUI custom_nodes、assets），需要单独列入例外，不能默认全目录写。
- `dsh-im-bridge` 的 `assets` 当前有 workflow 资产写入需求；方案一可以先把 `assets` 保留为 bridge run 可写，而不是把整个 `dsh-im-bridge` 都设为可写。

### 1.6 对 settings 写入的影响

- 当前 panel 和 bridge 都可能写 `settings.json`。方案一只改 ACL，不改代码，因此仍存在双写者竞争。
- 方案一必须明确：`settings.json` 是 panel 可写、bridge 可写，还是两者都可写；如果两者都可写，至少要有锁或单写者约束。
- 因为本轮不改代码，这个一致性问题记为后续阻塞项，不在 ACL 层掩盖。

### 1.7 对 memory-hub 的影响

- `agent-memory`、`im-bridge\memory-hub`、人格/会话历史不应给普通用户写。
- 当前管理员链仍可写，因此功能不变；但管理员被攻破时仍可改记忆，这是方案一不能消除的残余风险。
- 方案一可以立即阻止普通用户预置伪造记忆/人格文件。

### 1.8 对 NapCat 及依赖的影响

- NapCat DB/log/config 仍由当前管理员链写，功能不变。
- NapCat exe/versions 只读；避免普通用户替换 exe 或版本目录。
- 8777/ComfyUI/语音的当前启动路径不变；如果它们由 DSH/panel 以管理员链启动，仍继承管理员令牌，方案一不解决这一层。

### 1.9 回滚条件

- 任一关键目录 `Get-Acl` 与变更前快照不一致。
- `launcher.ps1` 不能启动、UAC 后不出现主窗口、`taskkill`/端口清理失败。
- `settings.json` 不能读/写，或 panel 健康检查失败。
- DSH 不能启动或插件不能加载（但本轮禁止启动 DSH，因此只能在未来维护窗口验证）。
- 任一失败即按原始 SDDL 回滚，不继续扩大变更。

### 1.10 断电/中途失败风险

- 逐路径 ACL 变更不是跨目录原子事务；断电可能造成部分路径新 ACL、部分旧 ACL。
- 因此必须单路径小批量、每步记录、失败停止；不能一次递归刷全盘。
- 如果先移除继承再设置显式 ACE，顺序错误可能短时间让目录不可访问；设计必须“先加显式允许，再移除宽继承”，且每步验证。

## 2. 方案二：DEPLOY / DSH 运行账户 / 管理员 / SYSTEM 分离

### 2.1 思路

把“部署”“管理员编排”“DSH 运行”“panel/bridge 运行”“NapCat / ComfyUI / 语音”分成不同安全主体：

- `DEPLOY`：仅在维护窗口写代码、模型、插件和配置。
- `ADMIN_LAUNCHER`：只做 UAC 后的编排、端口清理、taskkill、Job Object。
- `DSH_RUN`：标准用户，读代码/模型，写 DSH 运行数据。
- `PANEL_RUN` / `BRIDGE_RUN`：标准用户，分别写 state/settings 和 bridge 数据。
- `NAPCAT_RUN`、`COMFY_RUN`、`VOICE_RUN`、`LOCAL_MODEL_RUN`：各自最小权限。
- `DIAG_RUN`：只写诊断 runs/dumps，不能读 memory/persona。
- `SYSTEM` 只做 OS 级备份/恢复。

### 2.2 需要保留的原有权限

- 一键入口仍需用户可读/执行。
- 管理员编排仍需在 UAC 后执行 `taskkill`、端口清理、Job Object、启动子进程。
- DSH/插件仍需要写自己的运行数据。
- panel 仍需写 state/settings；bridge 仍需写 settings/memory/transaction。
- 现有数据路径、端口、启动顺序和一键体验不变。

### 2.3 需要收紧的权限

- `Authenticated Users` 不再有任何生产写权限。
- `BUILTIN\Users` 只保留入口/代码 Read/Execute，不读 memory/settings。
- 每个运行账户只写自己的资源类；不能跨读 memory、不能写 launcher。
- DSH 运行账户不能写代码、不能写 settings（除非证明 DSH 自己写 settings）。
- panel/bridge 不能互相写对方事务目录；settings 需要单写者或锁。

### 2.4 对一键启动的影响

方案二会直接触碰当前一键启动的四个硬依赖：

1. `launcher.ps1` 先 `Test-Admin`，非管理员会 `RunAs` 自提权；如果 orchestrator 改为标准账户，这段逻辑需要重写。
2. `taskkill /PID <pid> /T /F` 清理既有 DSH 进程树；标准账户不能杀高完整性进程。
3. `Remove-StaleByPort` 清理 6099/3000/3001/8787/5173/8777；标准账户通常不能杀其他账户的端口占用。
4. `Add-ToJob` 把子进程加入 `KILL_ON_JOB_CLOSE` Job Object；低完整性 orchestrator 不能把高完整性子进程加入 Job（需要同完整性或更高权限）。

因此方案二不能简单“把 DSH 改成标准账户”就结束；必须保留一个管理员编排器，或者改用计划任务/服务 + 受控令牌。用户仍然只点一次，但部署复杂度和故障面显著增加。

### 2.5 对 DSH 插件的影响

- DSH 插件若在代码目录写文件，会被只读 ACL 拒绝；必须列白名单（例如特定 `assets`、`custom_nodes`）。
- DSH 运行账户需要读 `profiles`、`dsh-runtimes`、`settings.json`；但当前 DSH exe 在 `C:\Users\[LOCAL_USER]\AppData\Local\Programs\DeepSeek Harness`，ACL 只给 SYSTEM/Administrators/Administrator，标准账户默认不能读/执行。
- 必须把 DSH 安装到所有运行账户可读的位置，或给 DSH 安装目录精确 Read/Execute；否则一键启动会在 DSH 启动阶段失败。
- DSH 的插件/子进程令牌继承必须现场验证；当前 DSH 未运行，全部 `UNKNOWN`。

### 2.6 对 settings 写入的影响

- panel 与 bridge 都需要写 settings；方案二必须指定单写者，或让两者用同一受控 service/pipe 串行化。
- 如果 DSH 也写 settings，则需要三方协调；当前没有证据证明 DSH 写 settings，不能假设。
- 方案二不改代码时，双写者竞争仍在；ACL 分离不能解决数据竞争。

### 2.7 对 memory-hub 的影响

- DSH_RUN 和 BRIDGE_RUN 都可写 memory 时，仍不是最小权限；需要确定 memory-hub 的唯一所有者。
- 如果要把 memory 只给 bridge，DSH 只能通过 bridge API 读写，不能直接写文件；这会改变调用链，必须另做设计。
- 本轮禁止迁移/删除记忆，因此方案二不能以“重建目录”实现权限分离。

### 2.8 对 NapCat 及依赖的影响

- NapCat 标准账户需要写 DB/log/config；当前路径在 `D:\iT`，可由 ACL 授予。
- NapCat 可能需要 QQ 客户端交互/桌面会话；标准账户 + 无桌面服务可能无法启动 GUI 或登录；必须 PoC。
- ComfyUI/语音/8777 的启动父进程和端口归属需要现场确认；当前全部 `UNKNOWN`。
- 方案二可能要求把 8777/ComfyUI/语音从 DSH 子进程改为独立服务，增加编排复杂度，但不要求用户逐个启动。

### 2.9 回滚条件

- 任一运行账户无法读 DSH exe/代码、无法写自己的数据、无法启动或健康检查失败。
- 管理员编排器无法 `taskkill`/清端口/纳管 Job。
- settings 双写导致 JSON 损坏或配置丢失。
- 记忆/人格数据出现任何非预期写入。
- 任一失败即恢复原账户模型和原 ACL，不保留半分离状态。

### 2.10 断电/中途失败风险

- 账户创建、ACL、计划任务、服务注册、凭证托管是多组件变更，不是单文件事务。
- 断电可能留下“账户已建、ACL 未配、计划任务未注册”的半状态；必须提供幂等检查、分阶段验收和完整回滚。
- 运行账户的 DPAPI/凭证存储如果损坏，可能导致一键启动无法自动登录；必须设计恢复密码/重新托管流程。

## 3. 方案比较

| 维度 | 方案一：入口/代码精确隔离 | 方案二：账户分离 |
|---|---|---|
| 改动范围 | 中；以 DACL 为主 | 大；账户、ACL、启动器、服务/任务、凭证 |
| 对一键启动 | 预计保持 | 需要重写编排，风险高 |
| 对 DSH 插件 | 基本保持；需处理 assets 例外 | 代码只读会导致插件写代码失败，需要白名单/PoC |
| 对 settings | 仍双写者 | 仍双写者，除非改代码/加锁 |
| 对记忆 | 普通用户不可写；管理员仍可写 | 可做到运行账户最小化，但需要唯一所有者设计 |
| 对 NapCat/ComfyUI/语音 | 基本保持 | 需要独立账户/桌面/端口 PoC |
| 抵御“普通用户替换管理员代码” | 直接有效 | 直接有效 |
| 抵御“管理员/DSH 被攻破后改记忆” | 有限 | 更好，但依赖运行账户隔离和代码改造 |
| 回滚复杂度 | 中；逐路径 SDDL 快照 | 高；账户/任务/服务/凭证 |
| 当前可实施性 | 需要维护窗口和逐项验证 | 当前证据不足，不能实施 |

## 4. 设计判断

- **短期 containment：方案一更可控。** 它直接切断“普通用户改 launcher/代码 → 管理员双击执行”的链路，并且对一键启动影响最小。
- **目标态：方案二更彻底，但不能直接替代当前一键启动。** 需要先解决 DSH exe 位置、标准账户读权限、taskkill/端口/Job Object、settings 单写者、记忆唯一所有者、NapCat GUI 等问题。
- 本轮不选择、不实施任何一套；建议用户在审阅本报告后，先批准方案一的 PoC 设计，再决定是否投入方案二。

