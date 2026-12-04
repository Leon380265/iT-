# 管理员执行入口安全设计

## 1. 当前事实

| 入口 | 当前状态 | 证据 |
|---|---|---|
| `D:\iT\launcher\启动iT.vbs` | `NotSigned` | `Get-AuthenticodeSignature` |
| `D:\iT\launcher\launcher.ps1` | `NotSigned` | `Get-AuthenticodeSignature` |
| `D:\iT\launcher\launcher.json` | 非 PE，无 Authenticode 状态 | `Get-AuthenticodeSignature=UnknownError` |
| `D:\iT\launcher\panel.bat` | 非 PE，无 Authenticode 状态 | `Get-AuthenticodeSignature=UnknownError` |
| `C:\Users\[LOCAL_USER]\AppData\Local\Programs\DeepSeek Harness\DeepSeek Harness.exe` | `Valid` | 签名主体为 Hangzhou DeepSeek Artificial Intelligence Co., Ltd. |

VBS 使用：

```text
Shell.Application.ShellExecute powershell.exe, "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File launcher.ps1", base, "runas", 0
```

`launcher.ps1` 先 `Test-Admin`，非管理员则用 `RunAs` 自提权；没有签名、哈希或路径白名单校验。`panel.bat` 只做 `cd /d D:\iT\digital-life-core\web-ui` 后 `npm run dev:all`。

## 2. 威胁模型

1. **普通用户替换入口代码**：当前 `D:\iT\launcher` 继承 `Authenticated Users:Modify`，可在管理员双击前写 `launcher.ps1`、`launcher.json`、`panel.bat`，形成管理员代码执行链。
2. **入口路径被重定向**：`launcher.json` 指定 DSH exe、NapCat exe、panel 工作目录和日志路径。若配置可写，可把管理员启动引向任意可执行文件。
3. **TOCTOU**：VBS/launcher 先校验、后被替换；如果校验与执行之间存在时间窗，仍可能执行替换后的文件。
4. **日志/证据伪造**：普通用户可在 `D:\iT\launcher` 预创建或替换 `launcher.log`、`panel-stdout.log`、`panel-stderr.log`，也可以在未来诊断目录预创建伪造的 `StopFile`、`MONITOR_FAILED.txt` 或假证据。
5. **诊断输出被篡改**：未来 `D:\iT\dsh-diagnostic\runs` / `dumps` 若先创建后设 ACL，会在宽继承下生成。
6. **管理员链自身被攻破**：即使入口只读，launcher/DSH/NapCat/panel 仍以管理员运行时，被利用后可写记忆和配置；这是方案一不能完全消除的残余风险。

## 3. 设计原则

1. **代码与配置不可由普通用户写**：入口目录、入口文件、launcher.json、panel.bat、被加载的脚本和代码目录必须先落在受保护 ACL。
2. **只允许固定路径**：VBS 只从安装根解析 `launcher.ps1`；launcher.json 的 DSH/NapCat/panel 路径必须在固定 allowlist 内，拒绝相对路径、UNC、备用数据流和符号链接/重解析点。
3. **启动前校验，失败即停**：校验对象至少包括 `launcher.ps1`、`launcher.json`、`panel.bat`、DSH exe、NapCat exe、关键 bridge 入口和 panel 源码入口。
4. **校验值不由被校验对象提供**：哈希清单/签名策略放在受保护目录，不能放在 `D:\iT\launcher` 或普通用户可写目录。
5. **一次性校验不能替代 ACL**：先 ACL 保护，再做哈希/签名；否则普通用户可以直接改校验清单或替换文件。
6. **日志和证据目录不可预创建**：未来诊断目录在创建前由管理员先建立空目录并设 ACL；运行会话使用带会话 ID 的子目录，防跨会话覆盖。
7. **失败关闭**：哈希不匹配、签名无效、路径越界、父目录可写、ACL 异常、日志不可写，任一失败都停止启动并写受保护的失败记录。
8. **保持一键体验**：VBS/快捷方式仍是唯一用户入口；完整性检查在后台完成，不要求用户逐个启动服务。
9. **不隐藏 UAC**：`runas` 的 UAC 是安全边界，不能用计划任务/服务绕过提权提示；如需无人值守，必须单独设计凭据托管和用户确认。

## 4. 启动前完整性检查设计

### 4.1 检查顺序

1. 解析安装根；拒绝 `\\`、相对路径、重解析点和非固定盘符。
2. 检查入口目录 DACL：`Authenticated Users` 无写/删除；`BUILTIN\Users` 最多 Read/Execute；Owner 为 Administrators 或 SYSTEM。
3. 检查 `launcher.ps1` 的 SHA256 与受保护清单一致；若启用签名策略，再检查 Authenticode 状态。
4. 检查 `launcher.ps1` 是否被替换/重解析；比较文件 ID/创建时间不可靠，必须重新计算哈希。
5. 在提权前做一次校验；提权后、执行关键子步骤前再做一次校验，缩小 TOCTOU 窗口。
6. 检查 `launcher.json`：所有 exe/workDir/log 路径在固定 allowlist；禁止新增未知路径。
7. 检查 `panel.bat` 和 `web-ui` 入口：工作目录固定，脚本/配置只读；`npm` 从受保护路径执行。
8. 检查 DSH exe：签名 `Valid` 或哈希在清单内；路径必须是固定的 DeepSeek Harness 安装路径。
9. 检查 NapCat exe、ComfyUI/语音/8777 的可执行入口（如果由 launcher 启动）。
10. 校验失败：不启动任何子进程；写 `ENTRY_INTEGRITY_FAILED` 到受保护日志；退出非零。

### 4.2 需要的清单字段

| 字段 | 示例 | 说明 |
|---|---|---|
| `path` | `D:\iT\launcher\launcher.ps1` | 固定绝对路径 |
| `sha256` | 64 hex | 由受保护清单提供 |
| `size` | 字节 | 辅助校验，不作为唯一依据 |
| `signature` | `Valid` / `NotSigned` / `NotRequired` | PE 用 Authenticode；脚本用哈希 |
| `owner` | `BUILTIN\Administrators` | 必须与预期一致 |
| `acl_profile` | `ENTRY_READ_EXECUTE_USERS` | 对应本阶段角色矩阵 |
| `allow_relative` | `false` | 禁止相对/UNC |
| `required` | `true` | 缺失即失败 |

### 4.3 失败关闭输出

- `ENTRY_INTEGRITY_FAILED.txt` 写入受保护目录，包含时间、检查项、期望/实际哈希、失败原因、会话 ID。
- 不把完整异常堆栈或凭据写入公开日志。
- 失败后不启动 NapCat/panel/DSH；不留下半启动进程；如果已有进程，按现有 Job Object 语义清理，但必须先证明清理路径本身可信。

## 5. 诊断输出与证据防伪

### 5.1 runs/dumps

- 未来 `D:\iT\dsh-diagnostic` 创建前，先由管理员创建空目录并设置 DACL：Administrators/SYSTEM Full；诊断账户仅对自己创建的会话目录写；普通用户无写。
- 每次诊断使用 `sessionId` 子目录；禁止复用父目录或覆盖旧会话。
- `META_START.json`、`META_END.json`、`monitor.log`、`summary.json` 写入前检查父目录 ACL；写入用临时文件 + rename。
- `dumps` 单独目录，禁止与 `runs` 共用写权限；诊断账户可以写 dumps，但不能读 memory/persona。

### 5.2 StopFile 与 `MONITOR_FAILED.txt`

- StopFile 必须在受保护的会话目录内，文件名带 sessionId；普通用户不能创建同名文件。
- 监控器只接受“本次会话目录”的 StopFile，拒绝路径穿越、重解析点和其他会话的标记。
- `MONITOR_FAILED.txt` 也必须在同一受保护目录；普通用户不能预创建或替换。
- 正常停止后验证 `META_END`；StopFile 只是请求，不是成功证明。
- 当前 30 秒采样间隔可能导致最多约 30 秒的停止响应延迟；设计必须明确这个上限，不把 StopFile 当成即时停止。
- 真实 Ctrl+C 仍为 `NOT_VERIFIED`，不能作为生产停止保障。

## 6. 与一键启动的兼容

- VBS 仍是唯一入口；完整性检查不增加用户点击步骤。
- UAC 仍会弹出；这是安全设计的一部分，不隐藏。
- 如果校验失败，用户看到的是“入口完整性失败，请修复/联系管理员”，而不是静默启动。
- 不要求用户逐个启动 8777/ComfyUI/语音/插件；这些仍由 launcher 或受控编排统一处理。
- 如果未来采用方案二，VBS 可以只启动一个受保护的 bootstrap，由 bootstrap 通过计划任务/服务/受控令牌启动各运行账户；用户仍然只点一次。

## 7. 本轮不实施

- 不添加哈希校验代码。
- 不修改 VBS、launcher.ps1、launcher.json、panel.bat。
- 不创建诊断包装器、runs/dumps 或 StopFile。
- 不启用/停止任何服务。
- 以上设计仅作为后续变更的验收基线。

