# WER_LOCALDUMPS_DESIGN

## 1. 当前事实

| 项 | 状态 |
|---|---|
| `HKLM\SOFTWARE\Microsoft\Windows\Windows Error Reporting\LocalDumps` | 存在 |
| 根键 `DumpFolder`/`DumpCount`/`DumpType` | 全部 ABSENT |
| 子键 | 只有 `Weixin.exe` |
| `DeepSeek Harness.exe` 子键 | **不存在** |
| `HKCU` LocalDumps | NOT_CONFIGURED |
| `WerSvc` | **Stopped / Manual** |
| 本机已有 DSH dump | 无 |
| 本阶段是否修改注册表 | **否** |

`Weixin.exe` 的现有配置是其他应用，不得当作 DSH 的配置：

- `DumpType=0`（Custom dump）
- `CustomDumpFlags=1312`
- `DumpFolder=C:\Users\Administrator\AppData\Roaming\Tencent\xwechat\crashinfo\windows_error_report`
- `DumpCount` 未设置（默认 10）

## 2. 官方语义

依据 Microsoft Learn：

- [Collecting User-Mode Dumps](https://learn.microsoft.com/en-us/windows/win32/wer/collecting-user-mode-dumps)
- [WER Settings](https://learn.microsoft.com/en-us/windows/win32/wer/wer-settings)

LocalDumps 的注册表结构：

```text
HKLM\SOFTWARE\Microsoft\Windows\Windows Error Reporting\LocalDumps
  DumpFolder   REG_EXPAND_SZ   default %LOCALAPPDATA%\CrashDumps
  DumpCount    REG_DWORD       default 10
  DumpType     REG_DWORD       0=Custom, 1=Mini, 2=Full
  CustomDumpFlags REG_DWORD    only when DumpType=0
  [Application Name]           per-application override
```

关键约束：

1. `HKCU` 的 LocalDumps 不支持 `DumpCount`/`DumpType`；本机 `HKCU` 也没有配置。
2. 根键值会被 per-application 子键覆盖；没有 DSH 子键时，根键值也不存在，所以当前 DSH 没有 LocalDumps 策略。
3. `DumpFolder` 默认是 `%LOCALAPPDATA%\CrashDumps`；如果指定自定义目录，必须保证崩溃进程有写入权限。
4. `DumpCount` 超过上限会替换最旧 dump；默认 10。
5. `DumpType=2` 是 Full dump；`DumpType=1` 是 Mini dump；`DumpType=0` 使用 `CustomDumpFlags`。

## 3. 是否支持 DeepSeek Harness.exe 的按程序配置

**支持，理论上可以。**

- 可以创建 `...\LocalDumps\DeepSeek Harness.exe` 子键；
- 该子键对**所有映像名为 `DeepSeek Harness.exe` 的进程**生效，包括 Electron 主进程、renderer、utility、GPU 等子进程；
- 这既是优点（能覆盖 Node/Electron host），也是风险（可能产生多个 dump，磁盘和数量上限需控制）。

但“能配置”不等于“能抓到 DSH 崩溃”：如果 Crashpad 先接管异常并 `DumpAndCrash`，WER 可能根本收不到异常；WER LocalDumps 只能作为**后备通道**，不能替代 Crashpad/ProcDump。

## 4. 推荐设计（未来受控启动前，未执行）

### 4.1 目录

建议：

```text
D:\iT\dsh-crash-diagnostic-round20-20261204\dumps\wer
```

要求：

- 目录必须允许**崩溃进程账户**写入；DSH 当前由 Administrator 启动，但未来可能变化，必须按实际运行身份验证。
- 最小权限：`Administrators:(OI)(CI)M`、`SYSTEM:(OI)(CI)M`；不要给 `Everyone` 写权限。
- 目录不得位于生产源码目录或 `D:\iT` 的 launcher/数据目录。
- 建议独立磁盘配额/监控，剩余空间低于 20 GB 时停止 full dump。

### 4.2 注册表候选值

> 仅为设计，不在本阶段写入。

```text
HKLM\SOFTWARE\Microsoft\Windows\Windows Error Reporting\LocalDumps\DeepSeek Harness.exe
  DumpFolder = D:\iT\dsh-crash-diagnostic-round20-20261204\dumps\wer
  DumpCount  = 3
  DumpType   = 2   ; Full dump
```

备选：

```text
DumpType = 1       ; Mini dump，体积小，先验证链路
DumpType = 0       ; Custom，需明确 CustomDumpFlags
```

建议第一轮用 `DumpType=1` 验证“能不能落盘”，确认链路后再切 `DumpType=2` 抓 full dump；不要一开始就用 full dump 叠加 Crashpad/ProcDump 三套机制。

### 4.3 权限

| 操作 | 需要 |
|---|---|
| 写 HKLM LocalDumps | 管理员 |
| 创建/修改 DumpFolder ACL | 管理员 |
| 启动 `WerSvc` | 管理员；本阶段未执行 |
| 读取 dump | 管理员/调试权限；dump 可能含敏感内容 |

### 4.4 服务状态

当前 `WerSvc` 为 **Stopped / Manual**。是否需要启动它才能让 LocalDumps 落盘，必须通过受控测试确认；本阶段**没有启动服务**。如果不启动 `WerSvc`，不能声称 LocalDumps 一定工作。

### 4.5 磁盘影响

- Mini dump 通常几十 MB 到几百 MB；
- Full dump 取决于进程提交内存和共享内存，DSH/Electron 可能数百 MB 到数 GB；
- `DumpCount=3` 最坏可能数 GB；
- D: 当前剩余约 266.82 GB，足够，但仍应设置 20 GB 保留线和 dump 数量上限。

## 5. 是否可能捕获目标 Electron/Node host

| 目标 | 可能性 | 说明 |
|---|---|---|
| DSH 主进程 `DeepSeek Harness.exe` | 中 | 若异常到达 WER，且 Crashpad 没有先接管 |
| DSH renderer/utility | 中 | 同一映像名，per-app 键覆盖；会产生多份 dump |
| DSH 内部 Node runtime | 低-中 | Node 子进程可能是 `node.exe`，不会命中 `DeepSeek Harness.exe` 键；需要单独 per-app 键 |
| 8777 `node.exe` helper | 低-中 | 需要单独 `node.exe` 键，但会命中所有 Node 进程，风险大 |
| 豆包进程 | 不适用 | 不应把豆包 dump 混入 DSH 调查 |

**结论：** WER LocalDumps 适合“后备抓取”，不适合作为唯一手段；对 `node.exe` 的全局 per-app 键要非常谨慎，可能抓到大量无关 Node 进程。

## 6. 是否改变 DSH 原本崩溃行为

- 不改变应用异常处理链；
- 可能在崩溃后增加 dump 写入 I/O，延长退出时间；
- 可能生成多个 dump，占用磁盘；
- 不能阻止 Crashpad 先处理；
- 不会让 DSH 更稳定，也不会修复根因。

## 7. 实施顺序（未来，需批准）

1. 导出 LocalDumps 现有键（只导出，不修改）；
2. 创建 dump 目录；
3. 设置最小 ACL；
4. 先设置 `DumpType=1`、`DumpCount=1`，验证链路；
5. 启动 `WerSvc`（如需）；
6. 受控启动 DSH；
7. 触发一次**沙盒/无害测试进程**的崩溃，确认 dump 可读；
8. 再切 `DumpType=2`/`DumpCount=3`；
9. 受控 DSH 启动后，记录 dump 文件、时间、SHA256、可读性；
10. 采集结束后回滚注册表和服务状态。

## 8. 回滚

- 删除 `...\LocalDumps\DeepSeek Harness.exe` 子键；
- 恢复导出前的根键值（本机根键无值）；
- 如启动过 `WerSvc`，恢复原 StartType/Status；
- 保留 dump 文件供审查，不自动删除；
- 回滚后重新检查 `WerSvc` 和 LocalDumps。

## 9. 结论

**WER LocalDumps：有条件适合，当前未配置，未验证。**

- 适合：作为 Crashpad 之外的后备 user-mode dump 通道；
- 不适合：单独承担“捕获原始异常”的唯一责任；
- 当前阻塞：无 DSH 子键、`WerSvc` 停止、DumpFolder 权限未建立、Crashpad 可能先接管、未做受控崩溃验证。
