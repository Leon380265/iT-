# 第十五阶段：事务持久性与 ACL 边界补充审查

## 0. 本阶段性质

| 项目 | 内容 |
|---|---|
| 阶段 | 第十五阶段 |
| 日期 | 2026-12-03（本机 UTC+8） |
| 性质 | **只读取证 + 设计修正** |
| 是否部署 | **否** |
| 是否回滚 | **否** |
| 是否改 ACL | **否** |
| 是否启停 DSH/8787 | **否** |
| 是否改生产/候选/settings/launcher | **否** |
| 交付目录 | `D:\iT\dsh-recall-readonly-round15-review-20261203` |

## 1. 结论先行 A–F

| 项 | 结论 | 说明 |
|---|---|---|
| **A. ReplaceFileW 替换与持久性边界是否明确** | **YES（已明确）** | `REPLACEFILE_WRITE_THROUGH` 官方明确 **not supported**；`ReplaceFileW` 是正常进程语义下的单文件发布，不是断电持久性保障 |
| **B. 是否有不依赖不受支持标志的实现方案** | **YES（有条件）** | `ReplaceFileW` flags=0 + 临时文件 `WriteThrough` + `Flush(true)` + journal + 备份 + 启动恢复；只能“可检测、可恢复”，不能宣称绝对断电安全 |
| **C. 事务目录 ACL 是否完整设计** | **YES（设计完整）**；当前 **NO** | 事务目录尚不存在；已给出 protected DACL、Owner、子项、journal/备份/暂存权限、普通用户阻断、部署账户能力 |
| **D. 插件、settings、事务目录三套 ACL 是否不存在权限冲突** | **设计层面 YES；当前现状 FAIL** | 三套 ACL 按职责分离、无 Deny、统一移除 AU Modify；但当前三处仍继承 AU Modify，事务目录未创建 |
| **E. 一键启动恢复门是否有足够安全校验** | **YES（设计）**；未实现/未测试 | 校验祖先路径、事务目录 ACL/Owner/重解析点、ACTIVE/txn、journal 链、备份/暂存哈希、目标状态；失败 fail-closed |
| **F. 是否具备由龙娘编写部署/回滚代码的条件** | **YES（设计条件）**；生产部署审批 **NO** | 持久性边界、ACL 方案、启动门、测试矩阵已给出；仍需隔离 ACL/断电测试、P1 定论、代码审查 |

## 2. 基线与本机状态

### 2.1 固定源码

| 项 | 值 |
|---|---|
| 固定 commit | `ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a` |
| 固定候选 `index.js` | 981,561 B / `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862` |
| Git blob | `4cfceedd3f7bbea7961449b2d6ee48f3c75e3c8e` |
| 候选 `console.html` | 630,095 B / `25175210BE548DB24E816E3DAEB9A54436BA208A4CCC5CC3B39AD6B949001B88` |
| 候选 `local-persona-state.js` | 6,246 B / `D92A76866DAE624AF5585A997A18990935BF0C90F1D8B3976F0E46B35E7BCD43` |

### 2.2 生产基线

| 文件 | 字节 | SHA256 |
|---|---:|---|
| `D:\iT\dsh-im-bridge\index.js` | 978,578 | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` |
| `D:\iT\dsh-im-bridge\console.html` | 615,903 | `EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126` |
| `D:\iT\dsh-im-bridge\local-persona-state.js` | 5,223 | `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67` |
| `D:\iT\dsh-im-bridge\package.json` | 9,666 | `5C119DAF70F1C9A07C96F58CBD67C53BCBA97E64633D4E8CC8824DC0C8E52EEA` |
| `D:\iT\dsh-home\im-bridge\settings.json` | 12,868 | `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B` |

`settings.json` 只核哈希/ACL，**未读正文**。

### 2.3 一键启动基线

| 文件 | 字节 | SHA256 |
|---|---:|---|
| `D:\iT\launcher\启动iT.vbs` | 510 | `0FB0BEFBBD48BA37549F4C152E888F16640005C02B2E411C53D8DFFFA7FADB76` |
| `D:\iT\launcher\launcher.ps1` | 22,127 | `E71EFFCFCAACC7E07293E9D6884F78AD9CD9870B994D90D9691CD1FCED7F3882` |
| `D:\iT\launcher\launcher.json` | 1,279 | `E0369098691030D708AE3B5AAD2776D06D3BA2B0B5D3AADFB0EE0E3839ABFE79` |
| `D:\iT\launcher\生成一键启动快捷方式.ps1` | 5,544 | `3B0694CEDD095A1A99B6DA2B42197C51732E5B5C9698B189371FD0DFF15E285C` |

### 2.4 服务/端口

| 项 | 状态 |
|---|---|
| DSH 进程 | **未运行**（本机仅有 Doubao/WorkBuddy 的 node 进程，不是 DSH） |
| 55003 / 54998 / 19483 / 8787 / 5173 / 8777 / 6099 / 3000 / 3001 | **均无监听** |
| 事务目录 `D:\iT\dsh-deploy-state` | **不存在** |
| 插件入口符号链接 | 存在，Target `..\..\..\..\dsh-im-bridge`，解析到 `D:\iT\dsh-im-bridge` |

## 3. 本阶段修正的核心

### 3.1 第十四阶段的错误

第十四阶段 `TRANSACTION_RECOVERY_DESIGN.md:167` 写：

```text
- 标志：包含 REPLACEFILE_WRITE_THROUGH（若当前平台/API 可用）；
```

这是**错误表述**。微软 `ReplaceFileW` 文档明确：

> `REPLACEFILE_WRITE_THROUGH 0x00000001` — **“This value is not supported.”**

来源：`https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-replacefilew`

### 3.2 正确边界

| 层次 | 结论 |
|---|---|
| 单文件发布原子性 | `ReplaceFileW` 可用于“写新文件再替换”的正常单文件发布 |
| 断电持久性 | **没有官方绝对保证**；目录项、硬件缓存、同卷 rename 的掉电语义均需实测 |
| 三文件整体原子性 | **不存在**；必须 journal + 逐文件恢复 |
| ACL 保留 | `ReplaceFileW` 会保留目标 DACL，但前提是替换文件有 `WRITE_DAC`；不能使用 `IGNORE_ACL_ERRORS` |
| 失败现场 | 1175/1176/1177 可能留下不同组合；必须按实际 SHA256 分类 |

### 3.3 新方案

```text
临时文件 WriteThrough -> Flush(true) -> 关闭 -> SHA256
-> journal TEMP_VERIFIED/REPLACE_INTENT + Flush(true)
-> ReplaceFileW(target, temp, backup, 0, NULL, NULL)
-> 重新读取目标 SHA256
-> 三份成功 -> COMMITTED
-> 失败/未知 -> 启动门回滚或停止
```

**不传 `REPLACEFILE_WRITE_THROUGH`；不使用 `IGNORE_*`。**

## 4. 事务目录 ACL 结论

### 4.1 当前事实

| 路径 | 当前状态 | 风险 |
|---|---|---|
| `D:\iT\dsh-deploy-state` | **不存在** | 没有事务日志/备份/暂存 |
| `D:\iT` | `Protected=False`；AU `Modify` 继承 | AU 可改名/删除 `D:\iT` |
| `D:\iT\dsh-im-bridge` | `Protected=False`；AU `Modify` 继承 | 普通用户可改生产文件 |
| `D:\iT\dsh-home\im-bridge\settings.json` | `Protected=False`；AU `Modify` 继承 | 普通用户可改 settings |
| `D:\iT\dsh-home\profiles\desktop\node_modules` | AU `Modify` 继承 | 插件 symlink 可被替换风险 |
| `D:\` | AU 直接 `Modify` + 继承 ACE | 卷根过宽；本阶段不改 |

### 4.2 设计目标

- 事务根：`BA/SYSTEM FullControl`；`DEPLOY` 可创建/写入/验证/恢复；`AU/BU` 无访问；无 Deny；protected DACL。
- 插件：`BU` 只读；`DEPLOY` 可替换；`DSH` 只读。
- settings：`DSH` 可写 temp + rename；`BU/AU` 无访问；父目录与文件 ACL 等价。
- `saveSettings()`：保留父目录创建文件、目标删除/改名权限；不因 ACL 改动破坏现有保存。

详见 `ACL_DESIGN_REVISION.md`。

## 5. 启动恢复门结论

| 项目 | 设计 |
|---|---|
| 插入点 | `launcher.ps1` 第 210 行后、第 212 行前 |
| 是否拆流程 | 否；内联 |
| 失败行为 | `exit 90`；不启动 NapCat/panel/8787/DSH |
| 检查项 | 祖先路径/事务根 ACL、Owner、重解析点、ACTIVE/txn、journal 链、备份/暂存哈希、目标状态 |
| 普通账户改动 | ACL/owner/哈希任一异常 -> 停止 |
| journal 损坏 | 截断/跳号/hash 链断裂 -> 停止 |
| 恢复失败 | 停止，不自动跳过 |
| 是否实现 | **否**；本阶段只设计 |

详见 `STARTUP_RECOVERY_SECURITY_GATE.md`。

## 6. 交付文件

| 文件 | 内容 |
|---|---|
| `README.md` | 本文件：A–F、基线、修正、交付索引 |
| `REPLACEFILE_DURABILITY_AUDIT.md` | `ReplaceFileW` 边界、错误码、旧设计修正 |
| `WINDOWS_FLUSH_GUARANTEES.md` | `Flush`/`WriteThrough`/`FlushFileBuffers`/`MoveFileEx` 保证矩阵 |
| `TRANSACTION_DIRECTORY_ACL_AUDIT.md` | 事务目录/相关路径 ACL 只读审计 |
| `ACL_DESIGN_REVISION.md` | 插件/settings/事务目录三套 ACL 方案与冲突矩阵 |
| `STARTUP_RECOVERY_SECURITY_GATE.md` | 启动恢复门设计、失败码、伪代码 |
| `POWER_FAILURE_TEST_PLAN.md` | 强杀/断电/重启恢复测试矩阵 |
| `DEPLOYMENT_BLOCKERS.md` | 历史 10 项 + 新增 14 项阻塞 |
| `EVIDENCE_INDEX.md` | 证据索引与哈希 |
| `P1_LINE_CONFLICT.md` | 固定 Raw 行号冲突保留说明 |
| `STAGE14_MISSTATEMENT.md` | 第十四阶段错误表述修正记录 |
| `RAW_READBACK.csv` | GitHub Raw 逐文件回读记录 |
| `SHA256SUMS.txt` | 本地稳定文件哈希清单 |
| `FILE_MANIFEST.csv` | 文件清单（名称/字节/SHA256） |
| `evidence/` | 官方文档事实、ACL、基线、服务状态、源码证明、扫描等 |

## 7. 残余风险与未决项

| 项 | 状态 |
|---|---|
| 绝对断电安全 | **NOT VERIFIED**；只能声明“可检测、可恢复、测试范围内有效” |
| 事务目录 ACL 实施 | **未实施** |
| 普通用户有效权限 | **未实测** |
| 隔离卷强杀/断电 | **未执行** |
| 启动恢复门 | **未实现** |
| 部署/回滚代码 | **未编写** |
| P1 行号冲突 | **未定论** |
| `D:\iT` 窄修复 | **未实施**；不实施则门禁应失败 |
| `D:\` 根 | **不改**；残余风险 |
| 插件 symlink 父目录 | **未保护**；门禁校验目标 |

## 8. 边界声明

本阶段没有：

- 修改 `D:\iT\dsh-im-bridge` 任何生产文件；
- 修改候选源码；
- 修改 `settings.json`；
- 修改 `launcher.ps1`；
- 创建/修改 `D:\iT\dsh-deploy-state`；
- 修改任何 ACL；
- 启动/停止 DSH、NapCat、panel、8787、5173；
- 读取 settings 正文、真实记忆、会话内容、Cookie/Token/私钥。

## 9. 大白话总结

这次就是把上一轮“`ReplaceFileW` 带写穿标志就安全”的错误说法纠正了：**那个标志微软根本不支持，`ReplaceFileW` 只负责把新文件换到目标名字上，不负责断电后名字一定还在。** 所以新方案改成“先写临时文件并尽量刷盘，再替换，再用日志和备份在下次启动时检查/恢复”，并且明确哪些能保证、哪些只能实测。

ACL 这边也查清楚了：**事务目录现在还没建；如果直接建，默认会继承普通已认证账户的修改权限，日志和备份都能被改。** 插件目录和 settings 现在也一样，普通账户能改。设计上给出三套分开的权限：插件普通用户只读、settings 只给 DSH 写、事务目录只给部署账户写，管理员和 SYSTEM 保留完全控制；不用 Deny 去硬压，而是用受保护 DACL 把不该继承的权限切断。

一键启动门的位置还是第 210 行后、212 行前；它会先查 ACL、Owner、符号链接、日志链、备份和候选哈希，任何一项不对就停，不启动后面的 NapCat/panel/8787/DSH。现在这些都只是设计，没改生产、没改 ACL、没启停服务，所以还不能上线。
