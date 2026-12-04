# ACL 变更回滚设计

## 1. 目标

如果未来用户批准并执行 ACL 整改，必须保证：

- 变更前有完整、可验证、离线保存的原始 ACL/Owner 快照；
- 每个路径的变更可单独审计、单独回滚；
- 任一步骤失败立即停止，不继续扩大变更；
- 断电/进程崩溃/部分路径已改的情况下，能识别并恢复到一致状态；
- 不依赖 `icacls /reset`、递归清理或广泛 Deny；
- 回滚不修改生产文件、settings、记忆或启动入口内容；
- 回滚后一键启动、DSH/插件、NapCat/panel/ComfyUI/语音仍可用（在维护窗口验证）。

本轮只设计，不执行任何回滚。

## 2. 变更前快照

### 2.1 每个目标路径必须保存

| 字段 | 来源 | 用途 |
|---|---|---|
| `path` | 固定绝对路径 | 唯一键 |
| `exists` | `Test-Path` | 区分文件/目录/未来路径 |
| `isDirectory` | `Get-Item` | 目录/文件语义 |
| `ownerSid` / `ownerName` | `Get-Acl` | 恢复 Owner |
| `groupSid` / `groupName` | `Get-Acl` | 记录 Group |
| `daclProtected` | `Get-Acl` | 恢复继承保护位 |
| `daclSddl` | `Get-Acl` / `GetSecurityDescriptorSddlForm` | 精确恢复 DACL |
| `explicitAceCount` / `inheritedAceCount` | `Get-Acl` | 变更前后对比 |
| `reparsePoint` | `Get-Item` | 拒绝符号链接/重解析点 |
| `sha256`（文件） | `Get-FileHash` | 证明文件内容未变 |
| `capturedAt` | 时间 | 审计 |
| `capturedBy` | 账户/进程 | 审计 |

### 2.2 快照存放

- 原始快照保存在本地受保护目录，例如 `D:\iT\dsh-acl-remediation-design-round21-20261204\rollback\<runId>`，不公开上传。
- 公开报告只放哈希、路径类别和脱敏 SDDL。
- 快照目录本身必须由 Administrators/SYSTEM 保护；不能在 `D:\iT\launcher` 或普通用户可写目录内。
- 快照至少两份：本地磁盘 + 离线/只读备份；两份哈希一致才允许开始变更。

### 2.3 快照前置检查

- 路径存在：必须能读取 `Get-Acl`；读取失败即停止。
- 路径不存在：记录为 `NOT_ESTABLISHED`，不得创建；未来路径变更必须单独设计。
- 重解析点：标记 `REPARSE_POINT`，不自动跟随；需要单独审批。
- Owner 不是预期主体：标记 `OWNER_MISMATCH`，先人工确认，不能直接改。
- 同一路径出现多个硬链接/挂载点：标记，不做批量变更。

## 3. 变更实施顺序

### 3.1 单路径、最小步骤

1. 读取当前 ACL 并与快照比对；不一致即停止。
2. 先添加必要的显式 Allow ACE（管理员/SYSTEM/目标运行账户）。
3. 验证显式 Allow 已生效、目标账户仍可读/执行/写。
4. 再移除/截断宽继承（通过设置受保护 DACL 或移除特定继承 ACE），不做递归清理。
5. 再次读取 ACL，比较目标状态；失败则立即回滚该路径。
6. 记录 `before/after` SDDL 哈希、有效权限测试、文件哈希。
7. 进入下一个路径。

**顺序原因**：先加允许、再断继承，避免中途把管理员或运行账户锁在门外。

### 3.2 分批

- 第 1 批：`D:\iT\launcher` 及入口文件（最高风险）。
- 第 2 批：代码目录（`dsh-im-bridge`、`digital-life-core`、`web-ui`、`node_modules`、ComfyUI code、NapCat exe）。
- 第 3 批：配置/记忆（`settings.json`、`profiles`、`agent-memory`、`digital-life-state`）。
- 第 4 批：运行数据/日志/缓存（按服务角色）。
- 第 5 批：未来诊断目录（先创建空目录，再设 ACL）。
- 每批结束做一次一键启动静态检查和 ACL 差异审计；不启动 DSH 的只读阶段只做静态检查。

### 3.3 禁止事项

- 不执行 `icacls /reset`。
- 不执行递归 `/remove`、`/grant`。
- 不使用 `Deny Authenticated Users` 作为捷径。
- 不在一个命令里递归处理整棵树。
- 不修改 Owner 作为“修复”手段。
- 不在普通用户可写目录中保存回滚脚本或快照。

## 4. 失败停止与回滚触发

任一条件成立即停止：

- `Get-Acl` 读取失败或与快照不一致。
- 目标路径出现重解析点、Owner 异常、继承状态异常。
- 显式 Allow 未生效，管理员/运行账户无法访问。
- 文件哈希变化（非 ACL 变更导致）。
- 一键启动静态检查失败（入口路径、launcher.json、panel.bat、DSH exe 不可读）。
- 日志/证据目录不可写或 ACL 不符合预期。
- 诊断 runs/dumps 目录被普通用户可写。

回滚优先级：

1. 停止后续路径变更。
2. 对已完成变更的路径，按原始 SDDL 恢复。
3. 验证 `Get-Acl` 与快照一致（SDDL 哈希一致）。
4. 验证文件哈希未变。
5. 验证管理员/运行账户可访问。
6. 写 `ROLLBACK_REPORT`，记录每个路径的 before/after/rollback 结果。

## 5. 回滚方法设计

### 5.1 精确恢复

- 使用快照中的 `daclSddl` 恢复 DACL；使用 `ownerSid` 恢复 Owner；使用 `daclProtected` 恢复保护位。
- 恢复必须逐路径执行，不能递归。
- 恢复后重新读取 SDDL，计算哈希，与快照比对。
- 对文件额外校验 SHA256；对目录校验关键子文件哈希。

### 5.2 不采用“重建目录”

- 不删除/重建目录来恢复 ACL；这会破坏数据、日志和记忆。
- 不迁移记忆/人格数据；不删除任何运行数据。
- 不修改 settings 内容来“恢复权限”。

### 5.3 回滚脚本的自我保护

- 回滚脚本放在受保护目录，普通用户不可写。
- 脚本只接受 `runId` 对应的本地快照；拒绝任意路径参数。
- 脚本先做 dry-run：列出将恢复的路径、SDDL 哈希、文件哈希；人工确认后才执行。
- 脚本检测到路径/盘符/重解析点异常即停止。
- 脚本不读取凭据，不写公开日志。

### 5.4 断电/中途失败

- 每个路径变更前后写 `journal`（追加、flush）；记录 `STARTED`、`APPLIED`、`VERIFIED`、`ROLLED_BACK`。
- 重启后先读 journal，识别 `STARTED` 未完成、`APPLIED` 未验证的路径。
- 对未完成路径先恢复原始 SDDL，再继续/停止；不根据“看起来能访问”判断成功。
- 如果快照目录不可读或哈希不一致，停止，不尝试猜测。

## 6. 回滚后的验收

| 检查 | 通过标准 |
|---|---|
| ACL 一致性 | 每个路径 `Get-Acl` 的 SDDL 哈希与快照一致 |
| Owner | OwnerSid/Name 与快照一致 |
| 继承 | `DaclProtected` 与显式/继承数量与快照一致 |
| 文件完整性 | 关键文件 SHA256 与变更前一致 |
| 一键入口 | VBS/launcher/launcher.json/panel.bat 可读；UAC 仍可触发（不启动服务） |
| DSH exe | 路径存在、签名/哈希未变 |
| 服务 | 只做静态检查；真实启动需另立维护窗口，不在本轮执行 |
| 记忆 | 未修改、未迁移、未删除 |
| settings | 未修改、未替换 |

## 7. 残余风险

- ACL 变更不是跨目录原子事务；即使有 journal，也可能出现部分路径已改、部分未改。必须靠逐路径 journal 和快照恢复，不能靠“整体重刷”。
- 运行账户/计划任务/服务变更超出 ACL 范围，需要单独的账户/服务回滚设计。
- 如果未来采用方案二，回滚还包括账户、计划任务、服务注册、凭证托管；不能只回滚 ACL。
- 如果 DSH/插件在变更期间写入了新文件，回滚 ACL 后这些新文件可能仍带旧继承 ACL；需要单独扫描并修正，不能递归删除。
- 真实 Ctrl+C 仍为 `NOT_VERIFIED`；回滚验收不能依赖 Ctrl+C，必须用 StopFile + `META_END` 或正常退出。

## 8. 本轮状态

- 未执行任何 ACL 变更或回滚。
- 未创建回滚脚本、快照或 runs/dumps。
- 以上仅为未来变更的设计约束。
