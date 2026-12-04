# ACL 继承链重新核验

## 1. 取证方法

- 工具：PowerShell `Get-Acl`，逐路径只读；没有调用 `Set-Acl`、`icacls` 或任何写 ACL 的 API。
- 范围：84 个路径，覆盖 `D:\`、`D:\iT`、launcher、bridge、dsh-home、代码、状态、缓存、ComfyUI、NapCat、记忆、历史诊断目录和 3 个未来诊断路径。
- 结果：81 个路径存在；3 个未来路径不存在；共 548 条 ACE。
- 原始证据：`evidence\ACL_RAW.json`（430,681 B，含完整本地 Owner/SID/SDDL，仅本地保留）。
- 公开基线：`ACL_BASELINE_SDDL.csv`（SID 已替换为 `S-1-REDACTED`，本机名替换为 `LOCAL_MACHINE`）。
- 逐 ACE 矩阵：`ACL_ACE_EFFECTIVE_MATRIX.csv`（548 行）。

## 2. 根目录 `D:\` 的 ACE

`D:\` Owner/Group 均为 `NT AUTHORITY\SYSTEM`，`AreAccessRulesProtected=False`，有 8 条 ACE，PowerShell 将其记录为显式 ACE（根没有可继承的父对象，因此 `IsInherited=False`）。

| # | Identity | Type | Inheritance / Propagation | Mask | 展开后的实际权限 | 是否可写 DAC/Owner |
|---|---|---|---|---|---|---|
| 1 | Authenticated Users | Allow | ContainerInherit + ObjectInherit / InheritOnly | `0xE0010000` (`SDGXGWGR`) | Generic Read + Generic Write + Generic Execute + Delete | 否 |
| 2 | Authenticated Users | Allow | None / None | `0x001301BF` (`Modify`) | Read/Write/Append/Execute/Delete/ReadControl/Synchronize，不含 WriteDac/WriteOwner | 否 |
| 3 | SYSTEM | Allow | None / None | `FA` | FullControl | 是 |
| 4 | SYSTEM | Allow | ContainerInherit + ObjectInherit / InheritOnly | `GA` | Generic All | 是 |
| 5 | BUILTIN\Administrators | Allow | ContainerInherit + ObjectInherit / InheritOnly | `GA` | Generic All | 是 |
| 6 | BUILTIN\Administrators | Allow | None / None | `FA` | FullControl | 是 |
| 7 | BUILTIN\Users | Allow | None / None | `0x1200A9` (`ReadAndExecute, Synchronize`) | Read/Execute + ReadControl + Synchronize | 否 |
| 8 | BUILTIN\Users | Allow | ContainerInherit + ObjectInherit / InheritOnly | `0xA0000000` (`GXGR`) | Generic Read + Generic Execute | 否 |

**关键解释**

- `0xE0010000` 不是“普通 Modify”。它包含 `Generic Read`、`Generic Write`、`Generic Execute` 和 `Delete`，因此对每个子对象具有写数据、追加数据、执行和对象级删除能力；但 `FILE_DELETE_CHILD` 位不在其中。
- `0x001301BF` 是 `Modify` 掩码，`FileDeleteChild=False`、`DeleteSubdirectoriesAndFiles=False`、`WriteDac=False`、`WriteOwner=False`。因此它不能直接改 ACL/Owner，也不能递归删除整棵子树；但可以通过写文件、创建临时文件、改名/替换来替换代码或配置。
- `BUILTIN\Users` 的 `ReadAndExecute` 不是主要问题；主要问题是 `Authenticated Users` 的写/删除类 ACE，因为 `Authenticated Users` 的范围比 `BUILTIN\Users` 更宽。

## 3. 继承链与 `D:\iT`

`D:\iT` 的公开 SDDL 为：

```
O:BAG:S-1-REDACTEDD:(A;ID;FA;;;BA)(A;OICIIOID;GA;;;BA)
(A;ID;FA;;;SY)(A;OICIIOID;GA;;;SY)
(A;ID;0x1301bf;;;AU)(A;OICIIOID;SDGXGWGR;;;AU)
(A;ID;0x1200a9;;;BU)(A;OICIIOID;GXGR;;;BU)
```

其中 `ID` 表示 inherited。`D:\iT` 的 `DaclProtected=False`，`ExplicitAceCount=0`，`InheritedAceCount=8`；Owner 为 `BUILTIN\Administrators`，Group 为 `LOCAL_MACHINE\None`（公开版脱敏）。

因此：

1. `D:\iT` 没有自己写入的 `Authenticated Users:Modify` ACE。
2. 该 ACE 是 `D:\` 根的有效权限沿容器继承传播下来的。
3. `D:\iT` 再把同样的 8 条继承 ACE 继续向子目录/文件传播。
4. 不能只看 `DaclProtected=False` 就下结论；必须同时看实际 ACE、掩码展开和对象级/子对象级差别。这里的实际 ACE 已经足够支撑 CRITICAL 判定。

## 4. 各层实际结果

| 层级 | Owner | 显式 ACE | 继承 ACE | AU 写/删除 | 结论 |
|---|---|---|---|---|---|
| `D:\` | SYSTEM | 8 | 0 | 有 | 根级来源；`Modify` + `SDGXGWGR` |
| `D:\iT` | BUILTIN\Administrators | 0 | 8 | 有 | 纯继承；无自身显式缓冲 |
| `D:\iT\launcher` | BUILTIN\Administrators | 0 | 8 | 有 | 管理员启动入口可被普通用户替换 |
| `D:\iT\dsh-im-bridge` | BUILTIN\Administrators | 0 | 8 | 有 | 插件代码/依赖可被替换 |
| `D:\iT\dsh-home` | BUILTIN\Administrators | 0 | 8 | 有 | 运行数据、配置、记忆可被写 |
| `D:\iT\digital-life-core` | LOCAL_MACHINE\Administrator | 0 | 8 | 有 | Owner 异质性；仍继承宽权限 |
| `D:\iT\digital-life-state` | BUILTIN\Administrators | 0 | 8 | 有 | 状态文件可被写 |
| `D:\iT\agent-memory` | BUILTIN\Administrators | 0 | 8 | 有 | 记忆/人格数据可被写 |
| `D:\iT\comfyui` | BUILTIN\Administrators | 0 | 8 | 有 | 代码/模型/输入输出均在同一继承链 |
| `D:\iT\NapCat.52230.Shell` | BUILTIN\Administrators | 0 | 8 | 有 | DB/日志/config 可被写 |
| 原第二十阶段目录 | BUILTIN\Administrators | 0 | 8 | 有 | 历史证据也可被篡改 |
| 第二十阶段补充审查目录 | BUILTIN\Administrators | 0 | 8 | 有 | 审查证据也可被篡改 |
| `D:\iT\dsh-diagnostic` / `runs` / `dumps` | 不存在 | 0 | 0 | 无 ACL | 未来路径；本轮未创建 |

## 5. 统计口径

- 84 个路径：81 存在，3 不存在。
- 548 条 ACE：8 条显式（全部在 `D:\` 根），540 条继承。
- 81/81 个存在路径至少有一条 `Authenticated Users` 写/删除类 ACE。
- `Authenticated Users` 的写/删除类 ACE 共 137 条；这是 ACE 记录数，不是独立漏洞数。
- `BROAD_PRINCIPAL` 标签跨 81 个路径重复出现，说明同一继承模式在多个对象上重复，不说明有 81 个独立入口。
- `FileDeleteChild=True` 的 ACE 只出现在管理员/SYSTEM 的 FullControl 类记录中；`Authenticated Users` 的 `Modify` 与 `SDGXGWGR` 均未包含该位。
- `DeleteSubdirectoriesAndFiles=True` 在 548 条记录中为 0；不能把本问题描述成“普通用户可以直接递归删掉整棵目录树”。真实风险是**替换/覆盖/创建/对象级删除**，而不是无差别递归删除。

## 6. 与上一阶段的关系

第二十阶段补充审查固定 commit `dee1b9a3770919a58dbf2ccf095a5a09f7448f5a` 已记录 `Authenticated Users:Modify` 风险；本阶段不是重复发现，而是把根因、传播层、统计口径、路径角色和最小权限边界重新核验并结构化。

原第二十阶段 `63079176183195f8e208902985028778f81e578c` 和 C2 `dee1b9a...` 均未被修改；本阶段输出目录是独立目录。

## 7. 证据限制

- 原始 SDDL、完整 SID、详细路径证据保留在本地 `evidence\ACL_RAW.json`，不公开上传。
- 公开 CSV 已脱敏：用户 SID → `S-1-REDACTED`，本机名 → `LOCAL_MACHINE`。
- `D:\iT\dsh-home\.credentials.yaml` 只做路径角色标记；没有读取文件内容，也没有在公开报告中输出凭据内容。
- DSH 未运行，因此 ACL 证据能证明“文件系统允许普通用户写”，但不能证明“DSH 的实际运行令牌一定允许利用”；运行令牌保持 `UNKNOWN`。
