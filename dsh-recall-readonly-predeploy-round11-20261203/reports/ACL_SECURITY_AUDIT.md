# ACL 专项审计（第十一阶段）

- 采集时间：2026-12-03T16:25:54.6700089+08:00
- 采集方式：只读 `Get-Acl` / `whoami`；未修改 ACL、未写目标文件、未做写句柄测试
- 范围：`D:\`、`D:\iT`、`D:\iT\dsh-im-bridge`，以及 `index.js`、`console.html`、`local-persona-state.js`
- 原始证据：`tests/ACL_RAW.txt`、`tests/ACL_PARENT_RAW.txt`
- 结构化摘要：`reports/ACL_SUMMARY.csv`

## 1. 结论

三份生产文件的 Owner 均为 `BUILTIN\Administrators`，Group 均为 `SK-20260803JBVI\None`；没有显式 ACE、没有 Deny ACE；全部 Allow ACE 都来自父目录继承。

部署账户 `SK-20260803JBVI\Administrator` 同时属于 `BUILTIN\Administrators`、`BUILTIN\Users`、`NT AUTHORITY\Authenticated Users`，且处于 High Mandatory Level。由于 `BUILTIN\Administrators` 继承 `FullControl`，该账户对三份目标文件具备写权限；本次没有实际打开写句柄，以保持只读取证边界。

**风险点**：`D:\` 根目录有一条直接 ACE，允许 `NT AUTHORITY\Authenticated Users` 对该卷执行 `Modify, Synchronize`，并设置 `ContainerInherit, ObjectInherit` 继承。该 ACE 沿 `D:\` → `D:\iT` → `D:\iT\dsh-im-bridge` → 三份生产文件一路继承。结果是：任何能通过本机身份认证的账户，默认都能修改生产插件代码，而不只是管理员。

这不是本轮候选审查的技术阻断项，但对生产完整性是高风险。生产部署前应由龙娘决定：收紧 ACL，或书面接受该风险。本轮按约束未改 ACL。

## 2. 父目录与继承链

| 路径 | Owner | Group | 直接 ACE | 继承 ACE | 关键继承权限 |
|---|---|---|---|---|---|
| `D:\` | `NT AUTHORITY\SYSTEM` | `NT AUTHORITY\SYSTEM` | 8 条（全部为直接 Allow） | 0 | `Authenticated Users`：`Modify, Synchronize`；`Administrators` / `SYSTEM`：`FullControl`；`Users`：`ReadAndExecute, Synchronize` |
| `D:\iT` | `BUILTIN\Administrators` | `SK-20260803JBVI\None` | 0 | 8 条 | 与 `D:\` 相同；SDDL 中 ACE 均带 `ID`（inherited）标志 |
| `D:\iT\dsh-im-bridge` | `BUILTIN\Administrators` | `SK-20260803JBVI\None` | 0 | 8 条 | 与 `D:\iT` 相同 |
| `index.js` | `BUILTIN\Administrators` | `SK-20260803JBVI\None` | 0 | 4 条 | `Administrators` / `SYSTEM` FullControl；`Authenticated Users` Modify；`Users` ReadAndExecute |
| `console.html` | 同上 | 同上 | 0 | 4 条 | 同上 |
| `local-persona-state.js` | 同上 | 同上 | 0 | 4 条 | 同上 |

`D:\` 的 SDDL：

```text
O:SYG:SYD:(A;OICIIO;SDGXGWGR;;;AU)(A;;0x1301bf;;;AU)(A;;FA;;;SY)(A;OICIIO;GA;;;SY)(A;OICIIO;GA;;;BA)(A;;FA;;;BA)(A;;0x1200a9;;;BU)(A;OICIIO;GXGR;;;BU)
```

`D:\iT` 与目标目录的 SDDL 均带 `ID`（inherited）前缀，说明是继承而非直接设置：

```text
O:BAG:S-1-5-21-713698160-787917150-4291567767-513D:(A;ID;FA;;;BA)(A;OICIIOID;GA;;;BA)(A;ID;FA;;;SY)(A;OICIIOID;GA;;;SY)(A;ID;0x1301bf;;;AU)(A;OICIIOID;SDGXGWGR;;;AU)(A;ID;0x1200a9;;;BU)(A;OICIIOID;GXGR;;;BU)
```

## 3. 部署账户实际权限

`whoami /user`：

```text
sk-20260803jbvi\administrator  S-1-5-21-713698160-787917150-4291567767-500
```

`whoami /groups` 关键成员：

- `BUILTIN\Administrators`（Enabled，Group owner）
- `BUILTIN\Users`（Enabled）
- `NT AUTHORITY\Authenticated Users`（Enabled）
- `Mandatory Label\High Mandatory Level`

有效权限判断：

- 通过 `BUILTIN\Administrators` 继承 `FullControl`，具备读、写、改 ACL 的能力。
- 通过 `NT AUTHORITY\Authenticated Users` 继承 `Modify, Synchronize`，也具备写权限。
- 没有显式 Deny，未发现拒绝项。
- 因此部署账户满足三文件替换所需写权限；但这是 ACL 静态判断，不是实际写测试。本轮没有在 `D:\iT\dsh-im-bridge` 创建、覆盖或重命名任何文件。

## 4. 其他普通账户风险

`Authenticated Users` 的 `Modify` 是卷级直接 ACE，并向下继承到目标目录和三份文件。任何通过本机认证的普通账户，只要属于 `Authenticated Users`，都能：

- 覆盖 `index.js` / `console.html` / `local-persona-state.js`；
- 在 `D:\iT` 下创建或修改其他插件文件；
- 在不改变文件哈希基线的审计中制造“部署后漂移”。

`BUILTIN\Users` 只有 `ReadAndExecute, Synchronize`，单独看是只读；但普通域/本地账户通常同时属于 `Authenticated Users`，所以不能把 `Users` 的只读权限当成实际只读。

风险评级：

| 维度 | 评级 | 说明 |
|---|---|---|
| 完整性影响 | 高 | 可篡改生产插件代码与状态模块 |
| 触发可能性 | 中 | 当前是本机单管理员工作站，但不能排除其他登录账户或凭据泄露 |
| 本轮阻断性 | 中 | 不阻断候选静态审查；生产部署前应处理或书面接受 |
| 检测难度 | 中 | 哈希基线可发现漂移，但不能阻止写入 |

## 5. 建议（本轮不执行）

1. 生产部署前，至少对 `D:\iT\dsh-im-bridge` 设置显式 ACL：只允许 `BUILTIN\Administrators` 与 `NT AUTHORITY\SYSTEM` 写入，保留 `BUILTIN\Users` 读取与执行；是否从 `D:\` 根移除 `Authenticated Users Modify` 需单独评估，因为会影响 `D:\` 下其他应用。
2. 若不改 ACL，则由龙娘书面接受“任何已认证本机账户可改生产插件”的风险，并在部署后立即做哈希回读与异常监控。
3. 部署账户继续使用管理员账户，但部署前后都必须核对三文件哈希与 `settings.json` 哈希；不能只依赖 ACL。
4. 不建议本轮直接改 ACL：会改变生产安全边界，且可能影响 `D:\` 下其他应用；应先由龙娘审批具体目标与继承策略。

## 6. 边界声明

- 未修改任何 ACL、Owner、Group 或继承标志。
- 未创建、覆盖、重命名、删除任何生产文件。
- 未启停 DSH、launcher、bridge 或其他服务。
- 未读取真实消息、记忆、人格、会话或生活数据；只读取了 ACL 元数据与必要的文件哈希/大小。
