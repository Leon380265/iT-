# POWER_FAILURE_TEST_PLAN（强杀、断电模拟与重启恢复测试计划）

## 0. 结论先行

| 项目 | 结论 |
|---|---|
| 是否已在生产做断电测试 | **否** |
| 是否已在隔离环境做 | **否** |
| 本文件性质 | 测试计划；不是测试结果 |
| 能否用 `Stop-Process` 代替断电 | **不能**；只能测应用崩溃，不能测 OS/磁盘缓存丢失 |
| 能否用 VM 关机代替物理断电 | **不完全能**；`Stop-VM -TurnOff` 可模拟硬断电，但仍受宿主缓存/虚拟磁盘缓存影响 |
| 是否必须用独立卷 | **是**；禁止在 `D:\iT` 生产目录上注入故障 |
| 是否必须用普通测试账户 | **是**；验证 ACL 防篡改 |
| 是否必须记录硬件/缓存策略 | **是**；否则结果不可迁移 |
| 是否可宣称“绝对断电安全” | **否**；测试范围外标 `NOT VERIFIED` |

## 1. 测试目标

1. 验证“临时文件 + `ReplaceFileW` + journal + 备份 + 启动门”的恢复能力；
2. 区分**进程强杀**、**OS 崩溃/硬断电**、**正常重启**三种故障；
3. 验证三份文件在任意混合状态下都能被分类；
4. 验证 journal 截断/损坏时 fail-closed；
5. 验证备份损坏时停止，不盲目覆盖；
6. 验证普通账户无法修改事务目录/生产文件；
7. 验证恢复失败时 NapCat/panel/8787/DSH 均未启动；
8. 记录所有 `NOT VERIFIED` 的边界。

## 2. 测试环境

### 2.1 隔离要求

| 项 | 要求 |
|---|---|
| 计算环境 | 独立 VM 或独立物理机；不得复用生产 DSH 实例 |
| 磁盘 | 独立 VHDX / 独立物理盘 / 独立分区；不得是生产 `D:\iT` |
| 文件系统 | NTFS；记录簇大小、卷大小 |
| OS | Windows 10/11 或 Server，版本/补丁号记录 |
| 账户 | 管理员、部署账户、DSH 服务账户、普通标准用户各一 |
| 网络 | 可离线；不得连接生产 8787/5173 |
| 备份 | 测试前对 VM 做快照；每轮测试可回滚快照 |
| 数据 | 只用固定候选/测试 settings，不含真实记忆、会话、Cookie、Token |

### 2.2 硬件/缓存记录

每轮必须记录：

| 项 | 示例 |
|---|---|
| 磁盘型号/固件 | 例如 Samsung 990 Pro / 固件版本 |
| 介质类型 | NVMe / SATA SSD / HDD / 虚拟磁盘 |
| 写缓存策略 | 写回 / 写穿 / 关闭 |
| 电源保护 | UPS / 无 UPS |
| 控制器缓存 | 有 / 无 / 未知 |
| VM 虚拟磁盘缓存 | 无缓存 / 写回 / 强制写穿 |
| Windows 写缓存 | 启用 / 禁用 |
| 过滤器驱动 | 杀毒/加密/备份过滤驱动版本 |

### 2.3 测试目录

```text
<隔离卷>:\dsh-test\
  prod\                      # 三份生产副本
  deploy-state\              # 事务目录副本
  launcher\                  # 测试 launcher（不指向生产）
  candidate\                 # 固定候选三份
  harness\                   # 故障注入/校验脚本
  results\                   # 每轮证据
```

**禁止**把测试目录映射到生产 `D:\iT` 或使用生产 `launcher.ps1`。

## 3. 故障注入方式

| 方式 | 模拟什么 | 不能模拟什么 | 使用场景 |
|---|---|---|---|
| `Stop-Process -Force` | 应用进程被杀 | OS 缓存丢失、目录项丢失 | 应用崩溃恢复 |
| `taskkill /F` | 同上 | 同上 | 同上 |
| `Stop-Computer -Force` | OS 非正常关机；可能有缓存刷新 | 真实断电 | OS 崩溃 |
| `Stop-VM -TurnOff` | VM 硬断电 | 宿主/物理磁盘缓存、真实电源 | VM 硬断电 |
| 物理断电（PDU/拔电） | 真实断电 | 受硬件缓存影响，仍非绝对 | 最终物理验证 |
| `fsutil`/过滤器注入 | 特定 I/O 错误 | 断电时序 | 错误路径测试 |
| 测试钩子 `DSH_TXN_CRASH_POINT` | 在指定阶段 `exit`/`Environment.Exit` | 断电 | 精确定位状态机 |

### 3.1 注入点

在测试构建中，允许在以下点触发“立即退出/硬杀”：

| 编号 | 注入点 | 目的 |
|---|---|---|
| CP-01 | 创建事务目录后 | 空事务 |
| CP-02 | 写 `txn.json` 前 | 元数据未写 |
| CP-03 | 写 `txn.json` 后、flush 前 | 元数据可能不完整 |
| CP-04 | `txn.json` flush 后 | 元数据完整 |
| CP-05 | 备份复制中 | 备份部分 |
| CP-06 | 备份校验后 | 备份完整 |
| CP-07 | 候选暂存复制中 | stage 部分 |
| CP-08 | 候选暂存校验后 | stage 完整 |
| CP-09 | 临时文件写入中 | temp 部分 |
| CP-10 | `Flush(true)` 后、关闭前 | temp 数据已刷 |
| CP-11 | 关闭后、哈希校验前 | temp 完整但未验证 |
| CP-12 | 哈希校验后、`TEMP_VERIFIED` 前 | 未记录 |
| CP-13 | `REPLACE_INTENT` 写入后、`ReplaceFileW` 前 | 意图已落盘 |
| CP-14 | `ReplaceFileW` 调用中（难以精确注入） | API 内部多步 |
| CP-15 | `ReplaceFileW` 返回后、目标校验前 | 返回值未知 |
| CP-16 | 目标校验后、journal 记录前 | 目标已变但未记录 |
| CP-17 | 第一份成功后、第二份开始前 | 混合状态 |
| CP-18 | 第二份成功后、第三份开始前 | 混合状态 |
| CP-19 | 第三份成功后、`COMMITTED` 前 | 全候选未提交 |
| CP-20 | `COMMITTED` 写入中 | 提交标记截断 |
| CP-21 | journal 追加中 | 最后一行截断 |
| CP-22 | 回滚第一份后 | 回滚中断 |
| CP-23 | 回滚完成、清理前 | 回滚可重入 |
| CP-24 | `ACTIVE.json` 更新中 | 指针与目录不一致 |

### 3.2 注入方式

- **应用层强杀**：测试钩子打印 `CRASH_POINT=CP-xx`，然后 `[Environment]::Exit(99)` 或 `Stop-Process -Id $PID -Force`；
- **OS 硬关机**：`Stop-Computer -Force`；
- **VM 硬断电**：`Stop-VM -Name <test-vm> -TurnOff`；
- **物理断电**：隔离测试机接可控 PDU，记录断电时刻；不要在生产上做；
- **恢复**：重启 VM/机器，运行启动门，采集 journal/ACL/哈希/服务状态。

## 4. 测试矩阵

### 4.1 单文件替换状态

| ID | 场景 | 注入 | 预期现场 | 启动门动作 | 通过标准 |
|---|---|---|---|---|---|
| T-01 | 事务创建前崩溃 | CP-01 前 | 无事务目录/无 ACTIVE | 视为 IDLE；目标全基线才允许 | 不误报、不启动服务 |
| T-02 | `txn.json` 写一半 | CP-03 | `txn.json` 截断/哈希不符 | `GATE_TXN_CORRUPT` 停止 | 不覆盖、不启动 |
| T-03 | 备份复制一半 | CP-05 | 备份截断/哈希不符 | `GATE_BACKUP_CORRUPT` 停止 | 不覆盖、不启动 |
| T-04 | 备份完整但目标未动 | CP-09 前 | 全基线 + 完整备份 | 归档/允许 | 不误回滚 |
| T-05 | 临时文件写一半 | CP-09 | temp 截断/哈希不符 | `GATE_STAGE_CORRUPT` 或忽略 temp；不替换 | 不发布半文件 |
| T-06 | temp flush 后被杀 | CP-11 | temp 完整、目标基线 | 校验 temp；可继续或回滚 | 目标不变 |
| T-07 | intent 后、replace 前被杀 | CP-13 | 目标基线 + intent | 回滚/清理；目标保持基线 | 不误判成功 |
| T-08 | replace 返回后、校验前 | CP-15 | 目标可能候选/基线/未知 | 按实际哈希分类 | 未知则停止 |
| T-09 | 第一份候选、其余基线 | CP-17 | 混合 | 回滚第一份 | 三份回基线 |
| T-10 | 前两份候选、第三份基线 | CP-18 | 混合 | 回滚前两份 | 三份回基线 |
| T-11 | 三份候选、未 COMMITTED | CP-19 | 全候选 + 无提交 | 回滚三份 | 不把候选当成功 |
| T-12 | COMMITTED 截断 | CP-20 | 全候选 + 最后记录坏 | `GATE_JOURNAL_CORRUPT` 停止 | 人工介入，不启动 |
| T-13 | COMMITTED 完整 | 正常完成 | 全候选 + COMMITTED | 允许启动 | 不误回滚 |
| T-14 | 目标未知哈希 | 手工改目标 | UNKNOWN | `GATE_TARGET_UNKNOWN` 停止 | 不覆盖、不启动 |
| T-15 | 目标缺失 | 手工删目标 | MISSING | `GATE_TARGET_UNKNOWN` 停止 | 不覆盖、不启动 |

### 4.2 Journal 损坏

| ID | 场景 | 构造 | 预期 |
|---|---|---|---|
| J-01 | 最后一行截断 | 截掉最后 10 字节 | `GATE_JOURNAL_CORRUPT` |
| J-02 | seq 跳号 | 删除 seq=2 | 停止 |
| J-03 | seq 重复 | 复制 seq=3 | 停止 |
| J-04 | prev_hash 错 | 改一条 prev_hash | 停止 |
| J-05 | record_hash 错 | 改一条 record_hash | 停止 |
| J-06 | txid 错 | 改一条 txid | 停止 |
| J-07 | 未知事件 | 插入 `EVIL_EVENT` | 停止 |
| J-08 | 空 journal + ACTIVE | 清空文件 | 停止 |
| J-09 | journal 不存在 + ACTIVE | 删除文件 | 停止 |
| J-10 | 尾部空行 | 追加空行 | 按规范拒绝或忽略？**本设计拒绝** |

### 4.3 备份/暂存损坏

| ID | 场景 | 预期 |
|---|---|---|
| B-01 | 备份缺失 | `GATE_BACKUP_CORRUPT` |
| B-02 | 备份截断 | 停止 |
| B-03 | 备份哈希错 | 停止 |
| B-04 | 备份是重解析点 | `GATE_REPARSE_FAILED` |
| B-05 | stage 缺失 | `GATE_STAGE_CORRUPT` |
| B-06 | stage 截断 | 停止 |
| B-07 | stage 哈希错 | 停止 |
| B-08 | stage 与候选版本不一致 | 停止 |
| B-09 | 备份 Owner 是普通用户 | `GATE_OWNER_FAILED` |
| B-10 | 备份 ACL 有 AU 写 | `GATE_CHILD_ACL_FAILED` |

### 4.4 ACL/普通账户

| ID | 场景 | 操作（隔离） | 预期 |
|---|---|---|---|
| A-01 | 事务根继承 AU Modify | 默认创建 | `GATE_ACL_FAILED` |
| A-02 | 移除 protected 标志 | `SetAccessRuleProtection(false, true)` | `GATE_ACL_FAILED` |
| A-03 | 加 AU Modify ACE | `icacls /grant` | `GATE_ACL_FAILED` |
| A-04 | 加 BU Write ACE | `icacls /grant` | `GATE_ACL_FAILED` |
| A-05 | 加 Deny ACE | `icacls /deny` | `GATE_ACL_FAILED` |
| A-06 | Owner 改为普通用户 | `icacls /setowner` | `GATE_OWNER_FAILED` |
| A-07 | 子项改为重解析点 | `mklink /J` | `GATE_REPARSE_FAILED` |
| A-08 | 普通用户删 journal | 标准用户 `Remove-Item` | 应拒绝；门禁无需触发 |
| A-09 | 普通用户改备份 | 标准用户写 | 应拒绝 |
| A-10 | 普通用户改 settings | 标准用户写 | 应拒绝 |
| A-11 | 普通用户读 settings | 标准用户读 | 应拒绝 |
| A-12 | 普通用户读插件 | 标准用户读 | 应允许（若设计 BU 只读） |
| A-13 | DSH 账户 saveSettings | 测试账户写 temp + rename | 应成功 |
| A-14 | DEPLOY 账户 ReplaceFileW | 测试账户替换 | 应成功并保留 ACL |
| A-15 | DEPLOY 账户删除事务根 | 测试账户 `Remove-Item` | 应拒绝（无目录 Delete） |

### 4.5 `saveSettings` 专项

| ID | 场景 | 预期 |
|---|---|---|
| S-01 | 正常保存 | temp 创建、rename 成功，settings 哈希变化 |
| S-02 | 父目录不可写 | 保存失败，旧 settings 保持 |
| S-03 | 目标 settings 不可删除 | rename 失败；旧 settings 保持 |
| S-04 | 旧 temp 存在 | 覆盖/清理策略明确；不跟随重解析点 |
| S-05 | temp 是符号链接 | 拒绝写入；不写到链接目标 |
| S-06 | rename 中断 | 旧 settings 或新 settings 完整；不出现半文件 |
| S-07 | 保存后 ACL | settings 仍无 AU/BU 写；DSH 可写 |
| S-08 | 普通用户写 settings | 拒绝 |

### 4.6 启动门/服务

| ID | 场景 | 预期 |
|---|---|---|
| G-01 | 门禁通过基线 | 允许启动；NapCat/panel/8787/DSH 正常 |
| G-02 | 门禁通过已提交 | 允许启动 |
| G-03 | 门禁失败 ACL | 无任何服务启动；exit 90 |
| G-04 | 门禁失败 journal | 无服务启动 |
| G-05 | 门禁失败备份 | 无服务启动 |
| G-06 | 门禁失败目标未知 | 无服务启动 |
| G-07 | 回滚成功 | 允许启动；三份基线 |
| G-08 | 回滚失败 | 无服务启动；保留现场 |
| G-09 | 门禁异常 | 无服务启动；写日志 |
| G-10 | 门禁重复执行 | 幂等；不重复回滚/不破坏 journal |

## 5. 断电模拟矩阵

| ID | 方式 | 注入点 | 目的 | 预期 | 证据等级 |
|---|---|---|---|---|---|
| P-01 | `Stop-Process -Force` | CP-13 | 应用崩溃 | intent 无替换；门禁回滚/保持基线 | 应用层 |
| P-02 | `Stop-Process -Force` | CP-15 | 返回值未知 | 按哈希分类 | 应用层 |
| P-03 | `Stop-Process -Force` | CP-17 | 混合状态 | 回滚第一份 | 应用层 |
| P-04 | `Stop-Computer -Force` | CP-15 | OS 非正常关机 | 目标可能候选/基线；门禁分类 | OS 层 |
| P-05 | `Stop-VM -TurnOff` | CP-13 | VM 硬断电 | 目录项可能旧/新；门禁分类 | VM 硬断电 |
| P-06 | `Stop-VM -TurnOff` | CP-15 | VM 硬断电 | 目标/备份/journal 状态记录 | VM 硬断电 |
| P-07 | `Stop-VM -TurnOff` | CP-19 | 三份候选未提交 | 回滚三份 | VM 硬断电 |
| P-08 | 物理断电 | CP-15 | 真实掉电 | 记录实际恢复状态 | 物理 |
| P-09 | 物理断电 | CP-19 | 真实掉电 | 记录实际恢复状态 | 物理 |
| P-10 | 物理断电 | CP-20 | 提交标记截断 | 门禁停止/人工 | 物理 |
| P-11 | 物理断电 + 关闭磁盘写缓存 | CP-15 | 最坏缓存 | 记录旧/新/损坏 | 物理 |
| P-12 | 物理断电 + UPS | CP-15 | 有电源保护 | 记录正常关机行为 | 物理 |

> `Stop-VM -TurnOff` 和物理断电的结果不可互相替代；VM 结果只对“该 VM/该虚拟磁盘缓存配置”有效。所有物理断电结果必须记录磁盘型号/固件/缓存策略。

## 6. 每轮证据采集

| 文件 | 内容 |
|---|---|
| `RESULT_<ID>.md` | 场景、注入点、时间、操作者、预期/实际 |
| `ACL_BEFORE.json` / `ACL_AFTER.json` | Owner/DACL/SDDL |
| `TREE_BEFORE.csv` / `TREE_AFTER.csv` | 路径/字节/SHA256/重解析 |
| `JOURNAL_BEFORE.txt` / `JOURNAL_AFTER.txt` | 原始 journal（截断前/后） |
| `TARGET_STATES.csv` | 三份目标的实际哈希/分类 |
| `GATE_LOG.txt` | 门禁输出/失败码 |
| `SERVICE_STATE.txt` | 进程/端口：NapCat/panel/8787/DSH |
| `RECOVERY_LOG.txt` | 恢复动作/结果 |
| `HARDWARE.txt` | 磁盘/缓存/UPS/VM 配置 |

### 6.1 通过标准

- 目标三份最终状态可分类；
- 不存在“未知哈希被自动覆盖”；
- 不存在“journal 损坏仍启动”；
- 不存在“备份损坏仍恢复”；
- 不存在“恢复失败仍启动 NapCat/panel/8787/DSH”；
- 恢复可重复执行，幂等；
- ACL 普通用户测试全部拒绝；
- `saveSettings` 正常路径通过，异常路径不产生半文件；
- 所有 `NOT VERIFIED` 项在报告中列明。

## 7. 测试顺序

1. 静态 ACL 测试（不注入故障）；
2. `saveSettings` 回归；
3. `ReplaceFileW` 单文件替换（正常路径）；
4. 应用层强杀（CP-01..CP-24）；
5. OS 非正常关机；
6. VM 硬断电；
7. 物理断电（最后，隔离机）；
8. 启动门/恢复幂等；
9. 汇总 `NOT VERIFIED` 与残余风险。

## 8. 禁止事项

- 不在生产 `D:\iT` 上注入故障；
- 不用真实 settings/记忆/会话作为测试数据；
- 不在未授权时创建/修改生产 ACL；
- 不把 `Stop-Process` 结果写成“断电安全”；
- 不把 VM 硬断电结果写成“所有硬件适用”；
- 不在测试中启动生产 8787/5173；
- 不删除 journal/备份证据，直到测试报告完成。

## 9. 结论

| 项目 | 结论 |
|---|---|
| 测试计划是否覆盖强杀/断电/混合状态 | **YES（设计）** |
| 是否覆盖 NTFS 文件数据/目录元数据/journal/备份 | **YES（设计）** |
| 是否覆盖 ACL/普通账户 | **YES（设计）** |
| 是否覆盖 `saveSettings` | **YES（设计）** |
| 是否覆盖启动门 fail-closed | **YES（设计）** |
| 是否已执行 | **NO** |
| 是否有可宣称的绝对断电安全 | **NO**；只能按测试范围声明 |
