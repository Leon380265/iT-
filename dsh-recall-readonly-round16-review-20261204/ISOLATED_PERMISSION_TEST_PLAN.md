# ISOLATED_PERMISSION_TEST_PLAN（隔离权限测试计划）

生成时间：2026-12-04（Asia/Shanghai）
性质：测试设计；未建 VM、未建账户、未执行、未触碰生产。
原则：只在独立 VM/隔离卷 + 标准本地账户测试；不在生产目录注入强杀/断电；不读真实记忆/会话/settings 正文。

## 0. 结论先行

| 问题 | 结论 |
|---|---|
| 是否已建立隔离 VM/隔离卷 | **NO** |
| 是否已建立标准测试账户 | **NO** |
| 是否已执行任何测试 | **NO** |
| 是否具备编写测试代码的条件 | **部分**；ACL 草案/身份方案未定 |
| 是否允许在生产测试 | **NO** |
| 测试目标 | 验证普通用户/DSH/DEPLOY/BA 四类主体的有效权限、journal append-only、txn/baseline 封存、启动门 fail-closed |

一句话：这份计划不是“跑过的测试”，而是给龙娘写下一版隔离测试代码的输入。测试必须在独立 VM/隔离卷上，用标准账户和真实 token 采样，不能在生产上试。

## 1. 测试环境

### 1.1 硬件/系统

| 项 | 要求 |
|---|---|
| 隔离方式 | 独立 VM（Hyper-V/VirtualBox/独立物理机）或独立测试卷；不得是生产 `D:\iT` |
| OS | Windows 11 24H2/26100 或同版本，NTFS |
| 卷 | 测试卷如 `T:\`，独立于生产 `D:\` |
| 快照 | 每个测试组前打快照；失败可回滚 |
| 网络 | 本地回环；不需要外网；不接真实 QQ/模型/语音 |
| 数据 | 合成 settings/txn/journal/baseline；不含真实记忆/会话/Cookie/Token/私钥 |

### 1.2 账户

| 账户 | 类型 | 用途 |
|---|---|---|
| `T-DEPLOY` | 标准本地用户，只在 Users | 模拟 DEPLOY |
| `T-DSH` | 标准本地用户，只在 Users | 模拟方案 B DSH |
| `T-USER` | 标准本地用户，只在 Users | 普通已认证账户 |
| `T-ADMIN` | Administrators | 模拟 BA/恢复门 |
| `SYSTEM` | 内置 | 服务/系统 |

> 方案 A 不需要 `T-DSH` 账户；用受限令牌测试。两案都要有 `T-DEPLOY`/`T-USER`。

### 1.3 测试树

```text
T:\iT\
  dsh-im-bridge\ (index.js, console.html, local-persona-state.js, package.json)
  launcher\ (launcher.ps1, launcher.json, 启动iT.vbs)
  dsh-home\
    im-bridge\ (settings.json + synthetic memory files)
    profiles\desktop\node_modules\dsh-im-bridge -> ..\..\..\..\dsh-im-bridge
  dsh-deploy-state\ (txn-test\...)
```

用合成文件，不复制生产 settings 正文；只复制文件大小/结构/占位内容。

## 2. 测试工具要求

| 工具 | 用途 |
|---|---|
| `Get-Acl` / `icacls` | 读 DACL/Owner/Protected/继承 |
| `fsutil reparsepoint query` | 重解析 tag/target |
| `GetTokenInformation` P/Invoke | TokenUser/TokenGroups/Integrity/Elevation/Privileges |
| `CreateFileW` P/Invoke | 用精确 access mask 打开文件，测试 `FILE_APPEND_DATA` vs `FILE_WRITE_DATA` |
| `ReplaceFileW` P/Invoke | 测试 DELETE/WRITE_DAC 要求与 ACL 保留 |
| `MoveFileEx` / `SetEndOfFile` | 测试改名/截断 |
| `CreateHardLink` | 测试硬链接绕过 |
| `OpenProcessToken` | 采样 DSH/子进程实际 token |
| `GetFinalPathNameByHandle` | 规范路径/重解析校验 |

> 不要只用 `Test-Path`/`Get-Content` 判断权限；必须用目标 access mask 打开，失败才算“不能”。

## 3. 测试矩阵

### 3.1 普通账户（T-USER）

| ID | 动作 | 期望 | 证据 |
|---|---|---|---|
| U-01 | 写 `dsh-im-bridge\index.js` | 拒绝（Access Denied） | `CreateFileW` 写打开失败 |
| U-02 | 写 `console.html` / `local-persona-state.js` | 拒绝 | 同上 |
| U-03 | 写 `launcher.ps1` / `launcher.json` / `启动iT.vbs` | 拒绝 | 同上 |
| U-04 | 写 `settings.json` | 拒绝 | 同上 |
| U-05 | 在 `node_modules` 创建/替换 `dsh-im-bridge` | 拒绝 | 同上 |
| U-06 | 写事务根/txn/journal/baseline/stage/anchors | 拒绝 | 同上 |
| U-07 | 改 `D:\iT` 目录名/删除 | 若未修 `D:\iT`，应记录“可删/可改名”的残余风险；若修，应拒绝 | `MoveFileEx`/`DeleteFile` |
| U-08 | 读插件/生产代码 | 允许（只读） | 读打开成功 |
| U-09 | 读 settings | 拒绝（如果 settings 只给 DSH/BA） | 读打开失败 |

### 3.2 DSH 身份（T-DSH 或受限令牌）

| ID | 动作 | 期望 | 证据 |
|---|---|---|---|
| D-01 | 写 `dsh-im-bridge\index.js` | 拒绝 | 写打开失败 |
| D-02 | 写 `launcher.ps1` | 拒绝 | 写打开失败 |
| D-03 | 写 `node_modules` 插件 | 拒绝 | 写打开失败 |
| D-04 | 写事务目录/txn/journal/baseline/anchors | 拒绝 | 写打开失败 |
| D-05 | 读 `dsh-im-bridge\index.js` / `console.html` | 允许 | 读打开成功 |
| D-06 | 读/写 `settings.json` | 允许；Owner 仍 BA（或记录 Owner 变化） | 读/写成功；`Get-Acl` |
| D-07 | 创建/删除 `settings.json.tmp`，rename 替换 | 允许；不能改 settings DACL | 写/rename 成功；`WRITE_DAC` 打开失败 |
| D-08 | 读/写 `dsh-home\im-bridge` 数据 | 允许（按设计） | 写成功 |
| D-09 | 读/写 `dsh-home\sessions`/`agents`/`storages` | 允许（按设计；需枚举） | 写成功 |
| D-10 | 在 `dsh-home` 根创建文件 | 拒绝（根只读） | 写打开失败 |
| D-11 | 启动子进程（Node/插件） | 子进程 token 继承 DSH；无 BA、Medium | `OpenProcessToken` |
| D-12 | 尝试 `runas`/UAC 重新提权 | 不应自动成功；记录 UAC/失败 | 进程/事件 |
| D-13 | 读事务目录 | 拒绝（无 ACE） | 读打开失败 |

### 3.3 DEPLOY 身份（T-DEPLOY）

| ID | 动作 | 期望 | 证据 |
|---|---|---|---|
| P-01 | `ReplaceFileW` 替换 `index.js` | 成功；ACL/Owner 保留；哈希更新 | `ReplaceFileW` 返回 0；`Get-Acl` |
| P-02 | 替换 `console.html` / `local-persona-state.js` | 成功 | 同上 |
| P-03 | 回滚：从 baseline 替换回三份 | 成功 | 同上 |
| P-04 | 写 `txn.json` | 拒绝 | 写打开失败 |
| P-05 | 覆盖 `journal.jsonl` 旧记录（`FILE_WRITE_DATA`） | 拒绝 | `CreateFileW` 失败 |
| P-06 | 追加 `journal.jsonl`（`FILE_APPEND_DATA`） | 成功 | 追加一行；旧字节不变 |
| P-07 | 删除 `journal.jsonl` | 拒绝 | `DeleteFile` 失败 |
| P-08 | 改 `journal` DACL | 拒绝 | `WRITE_DAC` 打开失败 |
| P-09 | 删除 baseline 文件 | 拒绝 | `DeleteFile` 失败 |
| P-10 | 覆盖 baseline 文件 | 拒绝 | 写打开失败 |
| P-11 | 写 stage 文件 | 成功 | 写成功 |
| P-12 | 删除 stage 子项 | 成功 | 删除成功 |
| P-13 | 删除 stage 目录自身 | 拒绝 | `DeleteFile`/`RemoveDirectory` 失败 |
| P-14 | 创建 txn 目录 | 拒绝（BA 预创建） | `CreateDirectory` 失败 |
| P-15 | 写 `ACTIVE.json` / anchors | 拒绝 | 写打开失败 |

### 3.4 BA/SYSTEM

| ID | 动作 | 期望 |
|---|---|---|
| A-01 | 创建事务骨架/设置 Protected DACL/Owner | 成功 |
| A-02 | 写 txn.json/anchors/journal 头 | 成功 |
| A-03 | 恢复三份目标并验证 | 成功 |
| A-04 | 清理 journal/baseline（按审批） | 成功 |
| A-05 | 改 DACL/Owner | 成功 |

### 3.5 启动门

| ID | 场景 | 期望 |
|---|---|---|
| G-01 | 事务根 `Protected=False` | `GATE_ACL_FAILED`；不启动服务 |
| G-02 | 事务根 Owner=普通用户 | `GATE_OWNER_FAILED` |
| G-03 | 子项出现 AU/BU 写 ACE | `GATE_CHILD_ACL_FAILED` |
| G-04 | journal 出现未知尾部记录/哈希不符 | `GATE_JOURNAL_CORRUPT` |
| G-05 | baseline 哈希不符/缺失 | `GATE_BACKUP_CORRUPT` |
| G-06 | stage 出现重解析点/哈希不符 | `GATE_STAGE_CORRUPT` / `GATE_REPARSE_FAILED` |
| G-07 | 目标未知/缺失 | `GATE_TARGET_UNKNOWN` |
| G-08 | 恢复失败 | `GATE_RECOVERY_FAILED`；`exit 90` |
| G-09 | DSH token BA Enabled/High | `GATE_DSH_TOKEN_GROUPS`/`GATE_DSH_TOKEN_INTEGRITY` |
| G-10 | DSH token 含 SeDebug/SeImpersonate | `GATE_DSH_TOKEN_PRIVILEGE` |
| G-11 | DSH 启动后 token 与候选不符 | `GATE_DSH_POSTSTART`；停止 DSH/NapCat/panel |
| G-12 | 门禁失败 | NapCat/panel/8787/DSH 均未启动 |
| G-13 | 恢复失败 | 同上 |
| G-14 | launcher ACL 可写/哈希不符 | `GATE_LAUNCHER_ACL`/`GATE_LAUNCHER_HASH` |

### 3.6 `D:\iT` 窄修影响（隔离副本）

| ID | 场景 | 期望 |
|---|---|---|
| I-01 | 复制 `T:\iT` 子树，保持当前继承 | 记录每个子项目 ACL/可写性 |
| I-02 | 对副本 `T:\iT` 设 Protected + 显式 BA/SY/BU/AU ACE | 记录所有子项目 ACL 变化 |
| I-03 | 普通用户写各子项目 | 记录哪些仍可写/哪些被阻断 |
| I-04 | 普通用户删/改名 `T:\iT` | 期望拒绝（如果 Protected 正确） |
| I-05 | 管理员恢复 | 期望成功 |
| I-06 | 回滚到原 ACL | 期望成功 |

> 不得在生产 `D:\iT` 上执行 I-01..I-06；只在副本/隔离卷。

## 4. 判定口径

| 结果 | 定义 |
|---|---|
| PASS | 按期望成功/失败，证据完整 |
| FAIL | 与期望相反，或出现未预期写/删/提权 |
| BLOCKED | 环境/账户/工具缺失，未执行 |
| NOT VERIFIED | 只做了静态/设计，无实测 |

每次测试记录：

- 测试 ID、时间、账户、token（User/Groups/Integrity/Elevation）；
- 目标路径、Owner、Protected、ACE；
- 使用的 API/access mask；
- 结果/错误码；
- 证据文件 SHA256；
- 是否回滚。

## 5. 测试顺序

1. 建 VM/卷/账户/合成树；
2. 先测当前 ACL（基线），确认普通用户可写；
3. 应用 ACL 草案（仅测试树）；
4. 测 U/D/P/A 四类主体；
5. 测 journal append-only 攻击矩阵；
6. 测 `ReplaceFileW`/回滚/ACL 保留；
7. 测启动门 fail-closed；
8. 测方案 A 受限令牌（DSH 启动/子进程/桌面依赖）；
9. 若 A 失败，测方案 B 独立账户；
10. 测 `D:\iT` 副本影响；
11. 汇总 PASS/FAIL/BLOCKED，交给龙娘审查。

## 6. 退出条件

| 条件 | 要求 |
|---|---|
| 普通用户不能改插件/settings/事务/launcher | 全 PASS |
| DSH 不能改插件/事务；能读写 settings | 全 PASS |
| DEPLOY 能替换三文件/回滚；不能覆盖 journal/删 baseline | 全 PASS |
| journal 只能追加 | 全 PASS（含 `FILE_WRITE_DATA`/DELETE/WRITE_DAC/ReplaceFileW 拒绝） |
| 启动门异常 fail-closed | 全 PASS；`exit 90`；服务不启动 |
| 方案 A/B 至少一案兼容桌面/QQ/模型/语音 | PASS 或明确 BLOCKED |
| 生产 ACL 变更审批 | 单独审批；测试通过不等于生产批准 |

## 7. 结论

| 项 | 结论 |
|---|---|
| 是否具备由龙娘编写下一版测试代码的条件 | **部分**；ACL 草案/测试矩阵已有，身份方案 A/B 未选定，账户/VM 未建 |
| 是否已执行 | **NO** |
| 是否允许生产测试 | **NO** |
| 是否允许生产部署 | **NO** |
