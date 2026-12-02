# ACL 最小权限方案（只读取证 + 建议，不执行）

- 项目：小鱼拟人化独立项目（dsh-im-bridge）
- 日期：2026-12-02
- 状态：**只读取证与方案，不改任何 ACL、不改计划任务、不建服务账号**
- 证据原文：`reports/acl-audit-raw.txt`

## 一、现状（只读结论）

1. **没有独立服务账号**：`Get-Service` 未发现 napcat / qq / node 相关自建服务；DSH 是由 `launcher.ps1` 以当前登录用户（Administrator）拉起 `node` 进程，而不是 Windows 服务。
2. **计划任务只有一个**：`\DSH-Baseline-Probe`，运行身份 `Administrator`，`RunLevel=Limited`，每小时执行 `obs-probe.ps1 -Tag hourly`。
3. **当前用户组成员**：`Administrators`、`Authenticated Users` 等；生产目录继承 `Authenticated Users:(I)(M)`（修改权限），这是「任何登录用户都能改生产代码/数据」的根因。
4. **启动器读写需求**：`launcher.ps1` 设置 `DSH_HOME=D:\iT\dsh-home`、`DL_IM_DIR=D:\iT\dsh-home\im-bridge`、`DL_SETTINGS=...\settings.json`，然后 `Start-Process node`；启动器本身只需要**读取**代码与配置、**启动**进程。
5. **更新程序写需求**：`D:\iT\scripts\sync-plugins.mjs` 把 `D:/iT/dsh-im-bridge` 复制到 `D:/iT/dsh-home/profiles/{desktop,web}/node_modules/dsh-im-bridge`；`fix-14-paths-20261115.mjs`、`fix-lock-paths.mjs` 会 `writeFileSync + renameSync` 改写 `D:/iT/dsh-im-bridge` 下代码。这些是**发布/维护动作**，不应由运行时账号执行。

## 二、读写需求矩阵

| 主体 | 对象 | 需要的权限 | 说明 |
|---|---|---|---|
| DSH 运行时（node） | `D:\iT\dsh-im-bridge`（代码） | 读 + 执行（RX） | 加载 ESM、读配置模板 |
| DSH 运行时 | `D:\iT\dsh-home\im-bridge`（数据） | 修改（M） | 写 `settings.json`、`bridge.log`、`state.json`、`messages.json`、`importance-index.json`、memory-hub 等 |
| DSH 运行时 | `install-journal`（若启用） | **只读** | 装配日志应由装配器/发布账号写，运行时不写 |
| 启动器 launcher | 代码、配置、日志目录 | RX + 启动进程 | 不需要写代码 |
| 更新器 sync-plugins | 源 `D:/iT/dsh-im-bridge`、目标 `profiles/*/node_modules` | 源 RX、目标 M | 只做复制发布 |
| 修复脚本 fix-* | `D:/iT/dsh-im-bridge` | M（仅发布窗口） | 应归发布账号，运行时禁止 |
| 探针 obs-probe | 数据目录 R、observation 目录 M | R + M | 不写生产数据、不写代码 |
| 装配器 install-artifact | 目标生产文件 M、journal M、backup M | M（仅发布窗口） | 需签名审批，不接受运行时账号调用 |

## 三、最小权限方案（建议）

### 3.1 账号拆分（本地账号，不建域账号）

| 账号 | 用途 | 登录权限 |
|---|---|---|
| `DSH-Runner` | 运行 DSH node 进程 | 拒绝交互登录（Deny interactive logon），仅作为计划任务/服务身份 |
| `DSH-Deploy` | 装配器、sync-plugins、fix-* 等发布动作 | 拒绝交互登录，仅发布窗口启用 |
| `DSH-Probe` | 运行 obs-probe | 拒绝交互登录，仅计划任务 |
| `Administrator` | 应急维护 | 保留，但不用于日常运行 |

### 3.2 ACL 目标

1. **代码目录** `D:\iT\dsh-im-bridge`
   - `DSH-Runner`: `ReadAndExecute`（RX）
   - `DSH-Deploy`: `Modify`（M）
   - `Administrators` / `SYSTEM`: `FullControl`
   - **删除** `Authenticated Users:(I)(M)` 与 `Users:(I)(M)` 的写权限（保留 RX）
2. **数据目录** `D:\iT\dsh-home\im-bridge`
   - `DSH-Runner`: `Modify`（M，非 F）
   - `DSH-Probe`: `Read` + `ReadAndExecute`
   - `DSH-Deploy`: `Modify`（仅 journal/backup）
   - 删除 `Authenticated Users` 写权限
3. **审计目录** `D:\iT\audit-archive-20261202`
   - `DSH-Probe`: 只对 `observation\` 有 `Modify`，其余 `Read`
   - `DSH-Runner`: `Read`（不得写审计）
   - `DSH-Deploy`: `Modify`（写报告/证据）
4. **journal 目录**（未来若创建）
   - `DSH-Deploy`: `Modify`
   - `DSH-Runner`: `Read`（只读校验）
   - `DSH-Probe`: `Read`
5. **profiles 下 node_modules**
   - `DSH-Deploy`: `Modify`
   - `DSH-Runner`: `ReadAndExecute`

### 3.3 计划任务调整（建议）

- `DSH-Baseline-Probe` 改为以 `DSH-Probe` 运行，`RunLevel=Limited`，只授予 observation 写权限；
- 若将来 DSH 作为服务运行，服务账号设为 `DSH-Runner`，并移除「允许服务与桌面交互」。

### 3.4 落地顺序（建议，未执行）

1. 创建三个本地账号（强随机口令，口令入受控密码库，不入代码库）；
2. 先在**测试目录**复制一份 ACL 做验证（icacls 导出/导入），确认 DSH 可启动、可写数据、探针可写 observation；
3. 再对生产目录应用；应用前导出 `icacls` 备份；
4. 计划任务切换身份并试跑一轮；
5. 验证失败回滚：用导出的 ACL 文件恢复。

### 3.5 风险与注意

- 直接去掉 `Authenticated Users` 写权限可能影响当前用户手动维护脚本；需同时把维护动作切到 `DSH-Deploy`。
- `sync-plugins.mjs` 以复制方式更新 `profiles`，若 `DSH-Runner` 对 profiles 只读，运行时不会自查更新，符合最小权限。
- 装配器必须在 `DSH-Deploy` 身份下运行，且审批验签通过；运行时账号不应持有装配器执行权限。
- ACL 不能替代审批与审计：它只缩小「谁能写」，不能证明「写得合法」。
- 本方案未执行，任何 ACL 变更需龙娘/老大另行授权。
