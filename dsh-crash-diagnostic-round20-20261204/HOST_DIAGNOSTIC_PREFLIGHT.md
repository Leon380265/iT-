# HOST_DIAGNOSTIC_PREFLIGHT

生成时间：2026-12-04 13:03–13:12（UTC+08）
性质：只读预检；未启停任何服务/进程，未安装工具，未修改注册表/ACL/launcher。

## 1. 系统与执行身份

| 项 | 值 |
|---|---|
| 主机 | `SK-20260803JBVI` |
| Windows | Microsoft Windows 11 专业版 |
| 版本 | `10.0.26100`，Build `26100` |
| 架构 | 64 位 |
| 当前用户 | `SK-20260803JBVI\Administrator` |
| SID | `S-1-5-21-713698160-787917150-4291567767-500` |
| PowerShell | `7.6.4`，Core（当前工具运行时）；系统还装有 Windows PowerShell `5.1` |
| 当前时区 | UTC+08 |

## 2. 工具可用性

| 工具 | 可用 | 证据 |
|---|---|---|
| `Get-Counter` | 是 | `Get-Command` 返回；`\Memory\Committed Bytes`、`\Memory\Commit Limit`、`\Memory\Available Bytes` 采样成功 |
| `Get-CimInstance` | 是 | `Win32_OperatingSystem`、`Win32_Process`、`Win32_PageFileUsage` 查询成功 |
| `Get-NetTCPConnection` | 是 | 监听端口查询成功；8777/8787 当前无监听 |
| `Get-WinEvent` | 是 | Application/System/Security 日志与 provider 查询成功 |
| ProcDump | **否** | PATH、常见目录、`D:\iT` 均未发现；没有版本/签名/SHA256 |
| WER LocalDumps | 存在但未配置 DSH | `HKLM` 根键存在；只有 `Weixin.exe` 子键 |
| WER 服务 | 存在但停止 | `WerSvc`：Stopped / Manual |

## 3. DSH 可执行文件与运行时

| 项 | 值 |
|---|---|
| 路径 | `C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\DeepSeek Harness.exe` |
| 大小 | `246,341,104` B |
| FileVersion | `0.2.2-rc.5` |
| ProductVersion | `0.2.2.0` |
| SHA256 | `96062A66A78BAA8A4E8DDBF16F21057F9719043C37C8DE8C05D04FA062D3029A` |
| Authenticode | `Valid`，签名验证通过 |
| 签名者 | `CN="Hangzhou DeepSeek Artificial Intelligence Co., Ltd."` |
| 签名指纹 | `84032578657219876E273E0D1BD303CFE1B82E6F` |
| Electron | `44.7.0`（安装目录 `version` 文件） |
| Node | `24.21.0`（`resources\runtime\primary-runtime\dependencies\node\bin\node.exe`） |

## 4. 当前 DSH / 8777 / 相关进程

| 项 | 当前值 |
|---|---|
| `DeepSeek Harness.exe` 进程数 | 0 |
| `local-model-server` 进程数 | 0 |
| 8777 监听数 | 0 |
| 8787 监听数 | 0 |
| 当前 Crashpad pipe | `\\.\pipe\crashpad_48152_WBCMIRWODWNTICWY` |
| pipe owner PID | 48152，`Doubao.exe` |
| 当前候选 handler PID | 49056，`Doubao.exe` |
| 当前独立 `crashpad_handler.exe` | 34392，属于 `D:\wenjian\AweSun\flutter\crashpad_handler.exe`，与本机 DSH 无关 |

**注意：** 当前 `CHROME_CRASHPAD_PIPE_NAME` 只能说明 12-04 的豆包环境；不能把它当成 12-02 DSH 的历史环境，也不能把 49056 当成 DSH 的 handler。

## 5. WER LocalDumps 现有配置

### HKLM

根键：`HKLM\SOFTWARE\Microsoft\Windows\Windows Error Reporting\LocalDumps`

| 值 | 结果 |
|---|---|
| 根键 `DumpFolder` | ABSENT |
| 根键 `DumpCount` | ABSENT |
| 根键 `DumpType` | ABSENT |
| 根键 `CustomDumpFlags` | ABSENT |
| 子键 | 仅有 `Weixin.exe` |

`Weixin.exe` 子键：

| 值 | 结果 |
|---|---|
| `DumpType` | `0`（Custom dump） |
| `CustomDumpFlags` | `1312` |
| `DumpFolder` | `C:\Users\Administrator\AppData\Roaming\Tencent\xwechat\crashinfo\windows_error_report` |
| `DumpCount` | ABSENT |

### HKCU

`HKCU\SOFTWARE\Microsoft\Windows\Windows Error Reporting\LocalDumps`：**NOT_CONFIGURED**。
按 Microsoft 文档，LocalDumps 的 `DumpCount`/`DumpType` 不支持 HKCU。

### 服务与默认目录

- `WerSvc`：**Stopped / Manual**。
- `%LOCALAPPDATA%\CrashDumps` 存在，但现有 dump 均不是 DSH：`douyin_guard.exe`、`Jianying_...installer.exe`、`Nexus.exe`、`SnippingTool.exe`、`TASLogin.exe`、`YuanShen.exe`。
- 没有任何 `DeepSeek Harness*.dmp`。

## 6. Crashpad 工件

| 检查项 | 结果 |
|---|---|
| DSH 安装树 `crashpad_handler.exe` / `chrome_crashpad_handler.exe` | **NONE_FOUND** |
| DSH 安装树 `crashpad`/`breakpad`/`minidump` 文件 | **0** |
| `%APPDATA%\@deepseek-ai\dsh-desktop` 下 Crashpad 数据库 | **NONE_FOUND** |
| DSH host crash log | 6 份 |
| DSH renderer crash log | 6 份 |
| DSH minidump / WER dump / Crashpad database | **无** |

DSH `debug.log`（`C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\debug.log`）：

| 项 | 值 |
|---|---|
| 大小 | `47,730` B |
| 行数 | `325` |
| 最后写入 | `2026-12-03T12:41:05.8912076+08:00` |
| SHA256 | `46FF670DF401AF4DAF871C5749AB13AA87E65D72FB15F0CE8635F11AA3B53D96` |
| `not connected` | `1`（第 298 行，12-02 15:49:17.942） |
| `(0xEA)` | `324` |

`0xEA` 是 `TransactNamedPipe` 的 `ERROR_MORE_DATA`，不是“找不到 pipe”；只能说明 pipe 存在但协议/实例不匹配。当前日志的 324 条 `0xEA` 与 12-02 快照的 297 条不是同一时点数据。

## 7. 系统资源快照

| 项 | 值 |
|---|---|
| 物理总内存 | `17,085,890,560` B（约 15.91 GiB） |
| 物理空闲 | `7,336,837,120` B（约 6.83 GiB） |
| Commit 已用 | `16,529,108,992` B |
| Commit Limit | `33,192,017,920` B |
| Commit 使用率 | 约 `49.8%` |
| Pagefile 分配 | `15,360` MB |
| Pagefile 当前 | `692` MB |
| Pagefile 峰值 | `2,490` MB |
| C: 剩余 | 约 `113.41` GB |
| D: 剩余 | 约 `266.82` GB |

这些均为 **12-04 事后值**，不能用于反推 12-02 15:47 的瞬时状态。

## 8. 事件日志与采集能力

| 日志/Provider | 状态 |
|---|---|
| Application | Enabled；Max 20 MB；Circular；约 7,636 条 |
| System | Enabled；Max 20 MB；Circular；约 13,165 条 |
| Security | Enabled；Max 20 MB；Circular；约 26,358 条 |
| `Application Error` | Provider 存在；Application log |
| `Windows Error Reporting` | Provider 存在；Application log |
| `Application Popup` | Provider 存在；System log |
| `Microsoft-Windows-Resource-Exhaustion-Detector` | Provider 存在；System + Operational log |
| Resource Exhaustion 事件 | `1003` 收到虚拟内存不足通知；`2004` 成功诊断并列出主要占用程序 |
| 4688/4689 进程创建/退出 | 24 小时内无 4688；当前未启用进程创建审计 |

## 9. 结论与限制

- 当前可以做的：资源采集、事件日志读取、现有 Crashpad 工件清点、受控启动前的环境快照。
- 当前不能直接做的：抓 DSH 原始异常栈、确认 DSH 实际 handler、断言 WER LocalDumps 一定能拿到 dump。
- 当前没有 DSH 进程，也没有 8777 进程；任何“现在抓到 DSH 异常”的说法都不成立。
- 本预检没有读取真实记忆、会话、Cookie、Token、私钥或聊天内容；进程清单不含命令行。
- 原始输出：`evidence/HOST_PREFLIGHT_RAW.txt`、`evidence/PROCESS_INVENTORY.csv`、`evidence/WER_LOCALDUMPS_RAW.txt`、`evidence/CRASHPAD_INVENTORY_RAW.txt`、`evidence/EVENT_LOG_CONFIG_RAW.txt`、`evidence/DSH_CRASH_LOG_INVENTORY.csv`。

