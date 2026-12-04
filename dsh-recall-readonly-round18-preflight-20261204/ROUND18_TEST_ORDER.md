# 第十八阶段：A/B 隔离测试顺序修订

- 文档编号：STAGE18-ORDER-01
- 日期：2026-12-04
- 性质：测试顺序修订；**不是** A/B 方案最终选定

## 1. 结论

**E. 是否应先测 B 再测 A？** **YES。**

第十八阶段把执行顺序改为：

1. **第一轮：方案 B（独立标准账户 `iT-DSH`）**
2. **第二轮：方案 A（受限令牌，`TokenUser=Administrator`）**

理由：

- B 先建立“独立标准账户 + 独立 profile”的兼容性基线；不改动管理员令牌形态，容易隔离 AppData、QQ/NapCat、模型、语音、ComfyUI、panel 的兼容性问题。
- A 在 B 的基线之上再引入 deny-only、restricted SID、Medium integrity、启动门、默认桌面冲突等变量；若 A 先测，失败时无法判断是“账户/兼容性”还是“受限令牌/桌面”导致。
- A 当前存在未解决的默认桌面安全冲突；先测 B 可以先把 DSH 的普通兼容性跑通，再在龙娘对桌面方案作出选择后进入 A。
- 测试顺序不等于最终选定。B 通过不代表 B 被选中；A 不通过也不自动等于 B 被选中。

## 2. 第一轮：方案 B（独立标准账户）

### 2.1 目标

验证“一个不属于 Administrators 的本地标准账户能否跑 DSH，并保持核心功能”：

| 编号 | 目标 | 通过标准 | 失败含义 |
|---|---|---|---|
| B-T01 | TokenUser | `TokenUser = iT-DSH` | 登录/令牌链错误 |
| B-T02 | BA | `TokenGroups` 无 BA，或 BA 不可用；`CheckTokenMembership(BA)=FALSE` | 账户误入管理员组 |
| B-T03 | 完整性 | Medium；raw integrity SID/属性保存 | 令牌完整性错误 |
| B-T04 | Elevation | `TokenElevation=FALSE` | 仍可提权/令牌错误 |
| B-A01 | 程序只读 | DSH 程序目录 read=ALLOWED；write=DENIED | 程序目录 ACL 过宽 |
| B-A02 | 代码只读 | `digital-life-core` / `dsh-im-bridge` read=ALLOWED；write=DENIED | 代码可被 DSH 改写 |
| B-A03 | 数据读写 | `dsh-home` sessions/settings/state read/write=ALLOWED | 数据 ACL 过窄 |
| B-A04 | panel 直写冲突 | panel 直接写 settings 的现象可复现（预期失败或绕过） | panel 耦合未暴露 |
| B-C01 | DSH UI | Electron 窗口可见/可交互 | profile/桌面/依赖问题 |
| B-C02 | NapCat/QQ | NapCat 进程树/token/端口可观察；QQ 仅到登录窗口/测试账号 | 需管理员/兼容性失败 |
| B-C03 | 模型 | `local-model-server` 以 iT-DSH 启动；测试端口可达 | 令牌/路径/端口问题 |
| B-C04 | 语音 | 测试 voiceDir/TTS 可观察 | 目录/端点/权限问题 |
| B-C05 | ComfyUI | 测试回环端口可达 | 网络/端点问题 |
| B-C06 | AppData | 独立 profile/AppData 可读写；不落入 Administrator profile | profile 迁移失败 |
| B-L06 | 回滚 | 禁用/删除账户、移除 profile、恢复 ACL；无残留 | 回滚失败 |

### 2.2 B 轮禁止

- 不创建生产 `iT-DSH`；只在隔离 VM 创建。
- 不使用生产 QQ 账号/真实聊天；只到登录窗口或测试账号。
- 不把生产 `D:\iT` 映射到 VM。
- 不启动生产 DSH/8787/NapCat/panel。
- 不因 B 轮通过就宣布 B 是最终方案。

## 3. 第二轮：方案 A（受限令牌）

### 3.1 目标

验证“保留 Administrator 用户、BA deny-only、DSH restricted SID”的受限令牌是否既能跑 DSH，又不越权：

| 编号 | 目标 | 通过标准 | 失败含义 |
|---|---|---|---|
| A-T01 | TokenUser | `Administrator`（方案 A 预期，不是“无账户”） | TokenUser 改变 |
| A-T02 | BA deny-only | BA SID 存在且 `Attributes & 0x10`、`!(0x04)`、`!(0x02)`；`CheckTokenMembership=FALSE`；BA_ALLOW_ONLY WriteData=DENIED；BA_DENY=DENIED | 见 `TOKEN_GROUPS_DENY_ONLY_CORRECTION.md` |
| A-T03 | Restricted SIDs | `TokenRestrictedSidCount >= 1`，包含 DSH SID；DSH_ALLOW_ONLY=ALLOWED | 第二遍访问检查无效 |
| A-T04 | Integrity | Medium；raw integrity SID/属性保存 | 完整性错误 |
| A-T05 | Elevation | `TokenElevation=FALSE` | 仍可提权 |
| A-T06 | Privileges | 危险特权 absent/disabled；SeChangeNotify 保留 | 特权清理失败 |
| A-L01 | CreateProcess | `CreateProcessAsUser`/等价 API 成功；无 `ERROR_PRIVILEGE_NOT_HELD` | 启动链不可用 |
| A-L02 | 启动门 | `CREATE_SUSPENDED` → 验证 token/路径/哈希 → 成功才 Resume；失败 `TerminateProcess`，无 Resume | fail-open |
| A-A01 | 程序只读 | read=ALLOWED；write=DENIED；Administrator 用户 F 已移除 | 程序可被 DSH 改写 |
| A-A02 | 代码只读 | read=ALLOWED；write=DENIED | 代码可被 DSH 改写 |
| A-A03 | 数据 | DSH 数据 read/write=ALLOWED；DEPLOY/普通用户 read=DENIED | 数据 ACL 未隔离 |
| A-A04 | settings | 仅 DSH SID/SYSTEM 写；panel 直写冲突可复现 | panel 绕过 |
| A-A05 | 父目录 | `D:\iT` DELETE_CHILD 移除；删除/重命名子项=DENIED | 父级可删 |
| A-A06 | 链接 | 链接对象/目标不可重定向；通过链接写目标=DENIED | 链接攻击 |
| A-A07 | Administrator 用户 ACE | 全盘审计/关键路径测试：不得利用 `Administrator` 用户 ACE 越权读/写受保护对象 | A 的核心边界失败 |
| A-D01 | 默认桌面冲突 | 按 `RESTRICTED_DESKTOP_SECURITY_REVIEW.md` D-01..D-07 判定 | 桌面安全不通过 |
| A-C01 | 兼容性 | DSH UI、NapCat/QQ、模型、语音、ComfyUI 与 B 轮同口径 | 兼容性失败 |
| A-L06 | 回滚 | 终止 DSH；恢复快照/ACL；无残留 token/进程/桌面 | 回滚失败 |

### 3.2 A 轮前置条件

进入 A 轮之前必须满足：

1. B 轮已完成并留有基线证据；
2. 龙娘已对 A 的桌面方案作出选择：非默认 desktop、UI broker，或明确接受 A1 默认桌面残余风险；
3. 已实现 `TokenProbe`/`AccessProbe`/`StartupGateProbe` 的源码与 SHA256，且经过本阶段 `TEST_TOOL_DESIGN_AUDIT.md` 的复核；
4. 隔离 VM 已建立，且无生产映射/共享；
5. 生产 ACL/launcher/settings 未修改。

### 3.3 A 轮禁止

- 不把“Medium integrity”当作默认桌面安全问题的解决办法。
- 不把 `TokenGroups` 不含 BA 当作通过条件。
- 不把 `whoami /groups` 文字当作判定。
- 不因 A 轮部分通过就宣布 A 是最终方案。
- 不在生产执行 A 轮。

## 4. 顺序、判定与最终选定

| 问题 | 回答 |
|---|---|
| 先测哪个 | B |
| 后测哪个 | A |
| B 通过是否等于 B 选定 | NO |
| A 通过是否等于 A 选定 | NO |
| 谁做最终选定 | 龙娘；本阶段不替龙娘选 |
| 如果 B 失败 | 记录 B 的兼容性失败；是否继续 A 由龙娘决定，不得用 B 失败倒推 A 选定 |
| 如果 A 桌面不通过 | A 不能进入实施评估；不得用 Medium 强行关闭该问题 |

## 5. 与第十七阶段的关系

第十七阶段 `ISOLATED_VM_TEST_ARCHITECTURE.md` 的执行顺序是 Phase 2（A）→ Phase 4（B）。本文件在第十八阶段将其改为 B → A；第十七阶段原文保留，不再作为执行顺序依据。测试用例编号不变，但执行轮次按本文件重排。
