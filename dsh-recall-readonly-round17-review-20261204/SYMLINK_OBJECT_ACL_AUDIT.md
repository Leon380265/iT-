# 第十七阶段：符号链接 / Junction 对象 ACL 审计

- 阶段：第十七阶段（只读取证 + 隔离测试设计）
- 对象：
  - `D:\iT\dsh-home\profiles\desktop\node_modules\dsh-im-bridge`（SymbolicLink）
  - `D:\iT\NapCat.52230.Shell\config`（Junction）
- 证据：`evidence\SYMLINK_OBJECT_ACL_AUDIT.txt`
- 生产修改：无。自测链接建在 stage17 `evidence` 下，测试后已删除；不是生产对象。

## 1. 为什么必须单独审计链接对象

Windows 的重解析点（SymbolicLink / Junction）有两个不同的安全对象：

1. **链接对象自身**：位于父目录中，有自己的 DACL/Owner；决定谁可以删除、重命名、重定向这个链接。
2. **链接目标**：链接解析后实际访问的目录/文件；有自己的 DACL/Owner。

`icacls` 默认跟随重解析点，读的是目标 ACL；`icacls /L` 读链接对象自身。只用 `icacls` 会把“目标 ACL”误当成“链接 ACL”，从而漏掉“链接可被替换/重定向”的风险。第十六阶段的初稿曾出现这个混淆，本阶段重新做了自测。

## 2. 自测：证明 `/L` 不跟随链接

在 `D:\iT\dsh-recall-readonly-round17-review-20261204\evidence` 下创建临时 SymbolicLink `icacls-link-selftest-20261204`，目标 `C:\Windows`：

- `fsutil reparsepoint query`：Tag `0xa000000c`，Symbolic Link，Target `C:\Windows`。
- `icacls /L`：显示**链接对象自身**的 ACL：BA/SYSTEM FullControl、AU Modify、BU ReadAndExecute（来自 stage17 evidence 父目录继承）。
- 普通 `icacls`：显示 `C:\Windows` 的 ACL：`NT SERVICE\TrustedInstaller`、SYSTEM、BA、Users 等。
- 测试后 `Remove-Item` 删除，`Test-Path` 为 False。

结论：`icacls /L` 确实读链接对象自身，不跟随目标；可以用于本阶段链接 ACL 取证。

> 备注：本机 `SeCreateSymbolicLinkPrivilege` 在 `whoami /priv` 中显示 Disabled；`mklink /D` 创建时返回 `The handle is invalid.`，但链接对象实际建立并可查询。此为取证环境现象，不影响 `/L` 与普通 `icacls` 的差异结论；测试链接已删除。

## 3. 插件 SymbolicLink

对象：`D:\iT\dsh-home\profiles\desktop\node_modules\dsh-im-bridge`

| 项 | 值 |
|---|---|
| 类型 | SymbolicLink |
| Target | `..\..\..\..\dsh-im-bridge` → `D:\iT\dsh-im-bridge` |
| Reparse Tag | `0xa000000c` |
| `icacls /L`（链接对象） | BA/SYSTEM FullControl；AU `Modify`；BU `ReadAndExecute`（来自 `node_modules` 父目录继承） |
| 普通 `icacls`（目标） | BA/SYSTEM FullControl；AU `Modify`；BU `ReadAndExecute`（来自 `D:\iT` 继承） |
| 父目录 `node_modules` | AU `Modify`，BU `ReadAndExecute` |
| 目标 `D:\iT\dsh-im-bridge` | AU `Modify`，BU `ReadAndExecute` |

关键结论：

- 链接对象自身没有独立、收紧的 DACL；它是父目录 `node_modules` 的继承 ACL，AU 可 `Modify`。
- 父目录 `node_modules` 也是 AU `Modify`；普通已认证用户可以删除/重命名这个链接，并创建同名链接指向别的目录。
- 目标 `D:\iT\dsh-im-bridge` 同样是 AU `Modify`；即使链接对象被保护，目标代码仍可被改写。
- 因此，只改链接对象 DACL 不够；必须同时满足：
  1. 链接对象自身不可被普通用户写/删除/重定向；
  2. 链接父目录不可被普通用户写；
  3. 链接目标不可被普通用户写；
  4. DSH 运行时对链接/目标只有读执行，没有写。
- 链接 ACL 与目标 ACL “看起来一样”不代表安全；这里两者都宽，恰好证明风险不是误报。

## 4. NapCat Junction

对象：`D:\iT\NapCat.52230.Shell\config`

| 项 | 值 |
|---|---|
| 类型 | Junction |
| Target | `D:\iT\NapCat.52230.Shell\versions\9.9.33-52230\resources\app\napcat\config` |
| Reparse Tag | `0xa0000003` |
| `icacls /L`（链接对象） | BA/SYSTEM FullControl；AU `Modify`；BU `ReadAndExecute`（来自 `NapCat.52230.Shell` 父目录继承） |
| 普通 `icacls`（目标） | 同父目录继承；目标目录也在同一 AU 可写树内 |
| 父目录 `NapCat.52230.Shell` | AU `Modify` |

关键结论：

- Junction 对象和父目录都是 AU `Modify`，普通用户可以删除/重定向或替换配置目录。
- 配置目录的内容可被改写；NapCat/QQ 以管理员启动时会读取这些配置。
- 这与 `NapCatWinBootMain.exe`、`NapCatWinBootHook.dll` 的可写风险叠加；仅保护 exe 不足以保护 NapCat 启动链。

## 5. 设计含义（不实施）

对方案 A/B 都一样：

1. 禁止把“链接 ACL = 目标 ACL”当作结论；必须分别取证。
2. 设置链接对象 ACL 时，不能用普通 `Set-Acl`/`icacls`（会跟随目标）；需要用带 `FILE_FLAG_OPEN_REPARSE_POINT` 的句柄 + `WRITE_DAC`（或等价的 `NtSetSecurityObject`）来改链接对象自身。
3. 删除/重定向链接需要父目录的 `DELETE`/`DELETE_CHILD` 权限；因此父目录必须收紧。
4. DSH 运行时不应拥有链接父目录、链接对象、链接目标的写权限。
5. 启动门应把链接解析结果固定到预期目标；如果链接 target 不是白名单路径，拒绝启动。

以上只是设计约束；本阶段没有对生产链接执行任何 ACL 修改、重定向或删除。
