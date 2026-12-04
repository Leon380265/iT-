# 根因结论（A–L）

## 1. 一句话结论

**没有找到能解释“为什么触发 DSH host 崩溃”的原始异常；只查清了终止链：系统级内存压力背景下，DSH desktop host 走了 Crashpad `DumpAndCrash` 路径，但 handler 未连接，最终以 `0xFFFF7003` 退出且没有 dump。**

因此：

- `0xFFFF7003` 是**次生终止码**，不是根因；
- Crashpad `not connected` 是**无 dump 的原因**，不是 DSH 崩溃的原始原因；
- 系统“虚拟内存不足”是**真实背景**，但现有数据不能证明它直接杀死 DSH；
- 五个生产文件、8777 都只有静态/生命周期风险，**没有直接因果证据**。

## 2. 终止链（已证实）

| 步骤 | 时间（UTC+08） | 证据 | 性质 |
|---|---|---|---|
| 1 | 15:47:45.742 | System `Application Popup` 26，RecordId 14527，csrss PID 820，“Windows - 虚拟内存不足” | 系统级内存压力，真实发生 |
| 2 | 15:48:54.879 | launcher.log L606“主进程查询失败，状态不重置: 内存不足” | launcher 侧分配失败 |
| 3 | 15:49:17.942 | Crashpad `crashpad_client_win.cc:867] not connected` | 客户端无法连接 handler |
| 4 | 15:49:18.027 | host crash log；desktop host 退出 4294930435 = `0xFFFF7003`；shell pid 43432 | 进程终止 |
| 5 | 15:53:19 / 15:56:11 | WMI 5858；ClientProcessId 46448；`Win32_Process` 查询 `0x8007000E E_OUTOFMEMORY` | 系统压力持续 |

**这条链证明“怎么死的、为什么没有 dump”，不证明“为什么触发 DumpAndCrash”。**

## 3. 四个层次必须分开

| 层次 | 结论 | 证据 |
|---|---|---|
| DSH 原始异常 | **UNKNOWN** | 无 dump、无异常栈、无 faulting module、无 Application Error/WER |
| Crashpad 无法连接 handler | **已证实** | 15:49:17.942 `not connected`；此前 297 条 `0xEA` |
| Crashpad 终止码 | **已证实** | `0xFFFF7003` = `kTerminationCodeNotConnectedToHandler` |
| 最终进程退出 | **已证实** | host crash log；15:49:18.027；退出码 4294930435 |

## 4. 根因候选排序

| 排名 | 候选 | 分档 | 为什么排这里 | 关键缺口 |
|---:|---|---|---|---|
| 1 | DSH desktop host 发生**未捕获的 Node/native 致命异常** | 高度怀疑 | 只有这条路径能解释“进程走 `DumpAndCrash` 并以 Crashpad 次生码退出”；时间上与 15:47 压力窗口重合 | 原始异常类型、异常码、faulting module、线程/地址全未知 |
| 2 | **系统提交内存/原生分配失败**作为触发条件 | 有可能 | 15:47 System 26 + launcher OOM + WMI E_OUTOFMEMORY 三条直接系统证据 | 没有 15:47 的逐进程 Commit/Private Bytes；页面文件峰值 2,490 MB 远低于上限；不能证明 DSH 自身 OOM |
| 3 | Electron/Chromium 原生崩溃 | 有可能 | DSH 是 Electron 44.7.0；host 退出；与第 1 项部分重叠 | 无 faulting module/stack/dump |
| 4 | Node/V8 JS heap OOM | 证据不足 | 没有 `FATAL ERROR: Reached heap limit` / `JavaScript heap out of memory` | 无 V8 heap 统计、无 dump |
| 5 | 8777 资源叠加 | 证据不足（低） | 33672 疑似 8777；启动时间与网关日志相差 16 ms | 无 8777 资源曲线/命令行/父 PID；窗口内 `local-ai.log` 0 行 |
| 6 | 五个生产文件直接因果 | 证据不足（低） | 12-02 13:33–13:36 修改并在 15:13 加载；有静态风险 | 窗口内无 `bridge_context`/`soul`/`handoff`/`importance` 日志；改动多为收紧；同类崩溃在修改前已出现 |
| — | Crashpad 自身作为原始原因 | **已排除（作为原始原因）** | 它只解释“无 dump/次生码”；不能解释为何触发 | — |
| — | launcher Job Object 关闭杀 DSH | **已排除** | launcher 46448 在 15:53/15:56/17:05 仍存活；DSH 15:49 已退出 | — |
| — | 外部 `TerminateProcess` / Job kill | **已排除** | 退出码是 Crashpad 次生码；无外部终止记录 | — |
| — | organ `getPromptContext` 警告 | **已排除（直接）** | 6 份历史 host log 均有，退出码各异 | — |
| — | Windows 服务 7009/7000 | **已排除（直接）** | 15:49:04 在 host 退出前 14 秒，属下游症状 | — |
| — | 过热/电源/BSOD | **已排除** | 无 BugCheck、Kernel-Power 41、MEMORY.DMP | — |

**排序不是“已选根因”。** 第 1 与第 2 不是互斥关系：系统压力可能是触发条件，host 内部异常可能是直接终止路径；当前无法判定哪一项是实际触发。

## 5. A–L 逐项回答

### A. 是否找到根因

**NO。**  
找不到“原始异常类型/异常码/faulting module/具体代码路径”。只找到终止链和 Crashpad 失败机制。

### B. 是否找到直接异常证据

**PARTIAL。**  
直接证据：System 26、launcher OOM、WMI `E_OUTOFMEMORY`、Crashpad `not connected`、host 退出 `0xFFFF7003`、48212 消失。  
缺失：原始异常栈、异常码、faulting module、dump、Application Error/WER/BugCheck。

### C. 是否查明虚拟内存不足的具体资源来源

**NO。**  
只证明系统级内存/提交压力存在；没有 15:47 的逐进程 Working Set/Private Bytes/Commit/句柄/线程数据；页面文件峰值 2,490 MB 远低于 15,360 MB 分配，不能证明页面文件耗尽；Paged/Nonpaged Pool 无历史数据。

### D. 是否查明 Crashpad 失败原因

**PARTIAL。**  
已查明：`not connected`；297 条 `0xEA`（`TransactNamedPipe` `ERROR_MORE_DATA`）；DSH 安装树无专属 `crashpad_handler.exe`；无 DSH dump/WER；`0xFFFF7003` 是次生终止码。  
未查明：12-02 DSH 实际 pipe 名/创建者/handler 产品；是否继承豆包 `CHROME_CRASHPAD_PIPE_NAME`；handler 是否提前退出；原始异常。

### E. 五个生产文件是否存在可信崩溃关联

**NO（直接因果证据不足）。**  
12-02 13:33–13:36 修改，15:13:08 加载；有静态风险（`soul.collectEvents` 全量物化、`importance.save` 同步全量写、`bridge_context` 群聊只读回归、`takeHandoffMemo` 同步删除）。  
但 15:47 窗口没有 `bridge_context`/`soul`/`[handoff-memo]`/`importance index` 日志；`soulDistill`/`handoffMemo`/`agentIsolation`/`importanceIndex` 当前均未开启；同类 host 崩溃在 11-22/11-25 已出现。  
**不能排除，也不能认定。**

### F. 8777 是否有参与证据

**NO（直接证据）。**  
33672 很可能是 8777 helper；15:13:10.520 创建，比网关日志早 16 ms；15:32/16:05/17:05 存在；18:05 与 launcher 一起消失。  
没有 8777 的 Working Set/Private Bytes/Commit/Handle；没有命令行/父 PID；`local-ai.log` 在窗口内 0 行；没有多实例/异常退出/重启证据。  
**低置信度叠加项，不是已证实主因。**

### G. 当前最可信根因排序

**1. DSH host 未捕获的 Node/native 异常；2. 系统提交内存/原生分配失败作为触发条件；3. Electron/Chromium 原生崩溃；4. V8 JS heap OOM；5. 8777 资源叠加；6. 五文件直接因果。**  
Crashpad 不是原始原因；它只解释无 dump/次生终止码。

### H. 是否具备编写最小修复补丁条件

**NO（针对根因）。**  
没有原始异常、没有 dump、没有可复现路径；任何“修复”都会是猜测。可以做**诊断性加固**（见 `REPAIR_READINESS.md`），但不能叫根因修复。

### I. 下一步最重要工作

**在受控下一次启动中抓原始异常与资源曲线：**

- 父/子进程环境变量（脱敏）；
- Crashpad handler/pipe/数据库；
- WER LocalDumps 或 ProcDump；
- 逐进程 Working Set/Private Bytes/Commit/Handle/Thread；
- `uncaughtException`/`unhandledRejection`/`process.on('exit')`；
- 8777 PID/健康/资源。

需要另行批准；本阶段未执行。

### J. 生产文件是否保持原样

**YES。**  
五文件哈希与 Stage17/18 基线一致；未写生产源码/配置/settings/ACL/launcher；详见 `PRODUCTION_UNCHANGED.txt`。

### K. 是否启停过任何生产服务

**NO。**  
未启动/停止 DSH、8777、NapCat、panel、ComfyUI、模型、语音；未重启 Windows；未制造内存压力。

### L. GitHub Raw 回读和 SHA256 是否全部通过

**待上传后验证；目标全部 PASS。**  
上传完成后填写 `RAW_READBACK.csv`，逐文件 Raw 下载 + SHA256 对比；`SHA256SUMS.txt` 覆盖全部交付文件。

## 6. 结论使用限制

可以说：

- “15:47–15:56 存在系统级内存/提交压力。”
- “DSH host 以 Crashpad 次生码 `0xFFFF7003` 退出，且没有 dump。”
- “五个文件在崩溃前约 2 小时被修改，存在静态风险，但没有因果闭环。”
- “8777 很可能存在，窗口内倾向 idle；不是已证实主因。”

不能说：

- “五文件导致崩溃。”
- “8777 导致 OOM。”
- “页面文件耗尽。”
- “DSH 的 Crashpad handler 是它自己的。”
- “没有找到证据 = 证明没有发生。”
- “18:35/12-04 的内存快照 = 15:47 现场。”
