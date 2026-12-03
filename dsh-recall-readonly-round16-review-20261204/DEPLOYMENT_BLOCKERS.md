# DEPLOYMENT_BLOCKERS（第十六阶段部署阻塞项）

生成时间：2026-12-04（Asia/Shanghai）
性质：只读审计；没有关闭任何阻塞项，没有生产修改。
结论：当前**不允许生产部署**。

## 0. 结论先行

| 项目 | 结论 |
|---|---|
| 第十三阶段历史 10 项 | **10/10 未关闭** |
| 第十五阶段新增 14 项 | **14/14 未关闭** |
| 第十六阶段新增 14 项 | **14/14 OPEN** |
| 当前是否允许生产部署 | **NO** |
| 当前是否允许生产 ACL 修改 | **NO** |
| 当前是否允许启停 DSH | **NO** |
| 当前是否允许写生产部署补丁 | **NO** |

## 1. 历史阻塞项（仍未关闭）

来源：`D:\iT\dsh-recall-readonly-round13-recheck-20261203\reports\DEPLOYMENT_BLOCKERS_RECHECK.md`、`round15/DEPLOYMENT_BLOCKERS.md`。

### 1.1 第十三阶段 10 项

| ID | 等级 | 阻塞项 | 状态 | 关闭条件 |
|---|---|---|---|---|
| BLK-12-01 | 高 | 第十一阶段固定 commit 缺 `SERVICE_STATE.md`、`RAW_READBACK.csv` | OPEN | 历史入口标注缺口或龙娘书面接受 |
| BLK-12-02 | 高 | 部署/回滚不是同目录临时文件 + 原子替换 | OPEN（仅设计） | 脚本实现 + 隔离测试 + 代码审查 |
| BLK-12-03 | 高 | 断电/强杀不能识别部分成功 | OPEN（仅设计） | 事务脚本 + 启动门 + 强杀/断电测试 |
| BLK-12-04 | 高 | 回滚不能处理只成功一份/两份 | OPEN（仅设计） | 回滚脚本支持混合状态 + 测试 |
| BLK-12-05 | 高 | ACL 允许普通已认证账户修改三份生产文件 | OPEN；当前 AU Modify 仍在 | 实施 ACL + 普通用户测试 |
| BLK-12-06 | 中 | 脚本无 ACL 预检、无 reparse point 检查 | OPEN | 脚本加预检 + 测试 |
| BLK-12-07 | 高 | 真实宿主 `connection.requestRejection` 未验证 | OPEN | 隔离宿主/单元覆盖 503/401/403/undefined/异常 |
| BLK-12-08 | 中 | 认证服务缺失时 features 全量 503 的可用性风险 | OPEN | 确认 connection 可解析或降级方案 |
| BLK-12-09 | 中 | `settings.json` 不在插件目录 ACL 保护范围 | OPEN；当前仍 AU Modify | 实施 ACL + saveSettings 回归 |
| BLK-12-10 | 中 | 候选包根目录没有 `local-persona-state.js` | OPEN（装配注意） | 部署脚本装配校验 |

### 1.2 第十五阶段 14 项

| ID | 等级 | 阻塞项 | 状态 | 关闭条件 |
|---|---|---|---|---|
| BLK-15-01 | 高 | 第十四阶段 `REPLACEFILE_WRITE_THROUGH` 错误表述仍在历史文档 | OPEN | 标注以第十五阶段为准或龙娘接受 |
| BLK-15-02 | 高 | `D:\iT\dsh-deploy-state` 不存在 | OPEN | 显式 protected DACL 创建 + 验证 |
| BLK-15-03 | 高 | 三套 ACL 当前均未实施 | OPEN | 实施 + 普通用户/服务账户测试 |
| BLK-15-04 | 高 | `D:\iT` 可被 AU 改名/删除 | OPEN | 窄修复或书面接受残余风险 |
| BLK-15-05 | 高 | `D:\` 根对 AU 过宽 | OPEN | 单独风险接受；不改卷根 |
| BLK-15-06 | 高 | 启动恢复门未实现 | OPEN | 实现 + 静态检查 + 隔离测试 |
| BLK-15-07 | 高 | 无普通测试账户/有效权限实测 | OPEN | 建标准用户 + 逐项 ACL 测试 |
| BLK-15-08 | 高 | 无隔离卷强杀/断电测试 | OPEN | 按 POWER_FAILURE_TEST_PLAN 执行 |
| BLK-15-09 | 高 | 无部署/回滚代码 | OPEN | 写代码 + 审查 + 隔离测试 |
| BLK-15-10 | 高 | P1 行号冲突未定论 | OPEN | 附件提供源码 commit/SHA256 或书面接受固定 Raw 口径 |
| BLK-15-11 | 中 | `settings.json.tmp` 固定名/无 fsync/无重解析点检查 | OPEN | 代码加固或 ACL + 启动门补偿 + 测试 |
| BLK-15-12 | 中 | 插件入口符号链接父目录可写，链接对象 DACL 未验证 | OPEN | 保护链接/父目录，或启动门校验 + 接受 DoS |
| BLK-15-13 | 高 | 无“绝对断电安全”证据 | OPEN | 只能按测试范围声明；生产接受 NOT VERIFIED |
| BLK-15-14 | 中 | 门禁依赖 `D:\iT` 受保护；未实施则门禁失败 | OPEN | 先做 `D:\iT` 修复或接受启动阻断 |

## 2. 第十六阶段新增 14 项

| ID | 等级 | 阻塞项 | 当前事实 | 关闭条件 |
|---|---|---|---|---|
| BLK-16-01 | 高 | launcher 可被普通账户改，且会自提权 | `launcher.ps1`/`launcher.json`/`启动iT.vbs` AU Modify；`RunAs` 自提权 | Protected DACL + BU 只读 + 哈希/签名校验 + 普通用户测试 |
| BLK-16-02 | 高 | 生产代码可被普通账户改 | `D:\iT\dsh-im-bridge` 及三文件 AU Modify | Protected ACL + DEPLOY 限定 + 普通用户测试 |
| BLK-16-03 | 高 | settings 可被普通账户改 | `settings.json` AU Modify | Protected ACL + DSH 专用写 + 普通用户测试 |
| BLK-16-04 | 高 | 插件目录可被普通账户写 | `node_modules` AU Modify；symlink 父目录可写 | Protected ACL + 链接对象 DACL 验证 + 普通用户测试 |
| BLK-16-05 | 高 | journal 继承事务根宽权限 | 根 `DeleteSubdirectoriesAndFiles`、文件 `Modify/ChangePermissions` 继承 | journal 独立 Protected DACL + Owner BA + 测试 |
| BLK-16-06 | 高 | `Write` 含 `WriteData`，journal 不是 append-only | 第十五阶段设计给 `ReadAndExecute, Write` | 只给 `FILE_APPEND_DATA`；应用改用对应 access mask；测试 |
| BLK-16-07 | 高 | `txn.json` 封存未闭环 | 完成后只读；Owner 仍可能是 DEPLOY | Owner 转 BA/SYSTEM + Protected DACL + BA 唯一写 |
| BLK-16-08 | 高 | baseline 封存未闭环 | 写完后只读；Owner 仍可能是 DEPLOY；`DeleteSubdirectoriesAndFiles` | BA 创建/封存 + Owner BA + DEPLOY 只读 |
| BLK-16-09 | 高 | anchors 继承 ChangePermissions | 无独立 Protected DACL | Owner BA + Protected DACL + BA 写 |
| BLK-16-10 | 高 | DSH 可能是管理员，BA FullControl 绕过只读 | 启动链自提权；实际 token NOT VERIFIED | 方案 A/B 选定 + token 实测 + 启动门 |
| BLK-16-11 | 高 | 无 DEPLOY/DSH 独立账户或凭据方案 | 本机只有 Administrator；无 iT-Deploy/iT-DSH | 建账户/凭据/计划任务 + 隔离测试 |
| BLK-16-12 | 高 | `D:\iT` 窄修原文不可行 | `D:\iT` 0 显式/8 继承；AU Modify 含 DELETE 作用于自身 | 采用 Protected 重建并隔离验证，或书面接受 DoS 风险 |
| BLK-16-13 | 高 | DSH 程序目录只给 BA/SYSTEM/Administrator | `DeepSeek Harness` 目录无 BU/DSH 读执行 ACE | 方案 A 用 Administrator；方案 B 加 DSH ReadAndExecute/迁移 |
| BLK-16-14 | 高 | 启动门未实现 DSH token 校验 | 第十五阶段伪代码只校验 ACL/事务 | 实现启动前/后 token 校验 + fail-closed 测试 |

## 3. 阻塞项分类

### 3.1 必须优先关闭

| 顺序 | 阻塞项 | 原因 |
|---|---|---|
| 1 | BLK-16-01 | launcher 可被改 + 自提权 = 管理员代码执行；不修则一切门禁可绕过 |
| 2 | BLK-16-02/03/04 | 普通账户可直接改生产代码/settings/插件；不需要 DSH |
| 3 | BLK-16-10/11/13 | DSH 身份未定；不解决就无法隔离 |
| 4 | BLK-16-05/06/07/08/09 | 事务 ACL/封存/append-only |
| 5 | BLK-16-12 | `D:\iT` 窄修原文不可行；需重新决策 |
| 6 | BLK-16-14 | 启动门 token 校验 |

### 3.2 需要人工/审批

| 项目 | 原因 |
|---|---|
| 生产 ACL 变更 | 高风险；需维护窗口 + 回滚方案 |
| `D:\iT` Protected 重建 | 影响所有子项目；需隔离验证 + 龙娘审查 |
| `D:\` 根 | 影响整卷；本阶段明确不改 |
| 建 `iT-Deploy`/`iT-DSH` 账户 | 涉及凭据/桌面/QQ/模型依赖 |
| 生产部署/回滚 | 本阶段不授权 |
| 启停 DSH/NapCat/panel | 本阶段不授权 |

### 3.3 仍需证据

| 证据 | 用途 |
|---|---|
| 标准用户实际 access mask 测试 | 证明不能写 |
| DSH 实际 token（TokenUser/Groups/Integrity/Elevation/Privileges） | 证明是否管理员 |
| `FILE_APPEND_DATA` vs `FILE_WRITE_DATA` 测试 | 证明 append-only |
| `ReplaceFileW` DELETE/WRITE_DAC 测试 | 证明三文件替换/回滚 |
| 符号链接对象 DACL | 证明插件入口不可替换 |
| `D:\iT` 副本影响测试 | 证明窄修/Protected 重建影响 |
| 启动门 fail-closed 测试 | 证明失败不启动服务 |
| 隔离 VM/账户 | 测试前提 |

## 4. 关闭顺序建议

1. **BLK-16-01**：保护 launcher；这是最高优先级。
2. **BLK-16-02/03/04**：保护生产代码/settings/插件。
3. **BLK-16-10/11/13**：选方案 A/B，建账户/令牌，实测 DSH token。
4. **BLK-16-05..09**：事务 ACL 重设计 + 实施 + 测试。
5. **BLK-16-12**：`D:\iT` 决策（接受 DoS 或 Protected 重建）。
6. **BLK-16-14**：启动门实现 + 测试。
7. 历史 `BLK-12-*`/`BLK-15-*`：按依赖顺序关闭；不能跳过关卡。

## 5. 当前结论

| 问题 | 答案 |
|---|---|
| 是否可部署 | **NO** |
| 是否可回滚 | **NO**（现有回滚仍不是事务恢复） |
| 是否可改 ACL | **NO**（未授权） |
| 是否可启动 DSH | **NO**（本阶段不启停） |
| 是否可写部署/回滚代码 | **NO（本阶段不授权）**；设计条件也不完整 |
| 是否可上线 | **NO**；10 + 14 + 14 项未关闭 |
