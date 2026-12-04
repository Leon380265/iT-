# Windows 内存/资源耗尽分析

## 1. 结论摘要

- **能证明**：2026-12-02 15:47:45.742 发生系统级“Windows - 虚拟内存不足”弹窗；15:48:54.879 launcher 报“内存不足”；15:53:19 与 15:56:11 WMI 查询 DSH 进程返回 `0x8007000E E_OUTOFMEMORY`。这三组证据说明崩溃窗口存在**系统级内存/提交压力**。
- **不能证明**：具体是哪个进程、哪一类提交（Private Bytes、Commit、Paged Pool、Nonpaged Pool、Heap、映射文件）耗尽；不能证明 DSH 自身发生 OOM；不能证明页面文件耗尽。
- **页面文件事实**：崩溃后（不是崩溃瞬间）`C:\pagefile.sys` 分配 15,360 MB，峰值 2,490 MB；峰值远低于上限。该数字不能反推 15:47；但至少说明“页面文件被写满”不是现有快照能支持的结论。
- **逐进程数据**：15:47 窗口没有 DSH、Electron、Node、豆包、8777 的 Working Set / Private Bytes / Commit / Handle / Thread 历史数据；15:32 探针只有 PID、名称、创建时间，`Cmd` 为空。  
- **结论等级**：C（是否查明虚拟内存不足的具体资源来源）= **NO**，不是“未发生”，而是“现有证据不足”。

## 2. 关键证据

| 时间（UTC+08） | 证据 | 原始值 | 能说明什么 | 不能说明什么 |
|---|---|---|---|---|
| 15:47:45.742 | System `Application Popup` 26，RecordId 14527，PID 820 | “Windows - 虚拟内存不足：你的系统虚拟内存不足。” | 系统层虚拟内存/提交压力存在 | 不记录肇事进程；不等于页面文件耗尽 |
| 15:48:54.879 | `launcher.log` L606 | “主进程查询失败，状态不重置: 内存不足” | launcher 侧内存分配失败 | 不是 DSH 内部 OOM 的直接证据 |
| 15:53:19.075 | WMI 5858，RecordId 19397，ClientProcessId 46448 | `0x8007000E E_OUTOFMEMORY`，查询 `Win32_Process` | 15:53 仍有系统级分配/查询压力 | 不能定位到 DSH 进程内部 |
| 15:56:11.866 | WMI 5858，RecordId 19398，同 client、同查询 | `0x8007000E` | 压力持续到 15:56 | 不能证明 15:49 host 退出就是 OOM |
| 15:40–16:00 | System/Application/WMI/Resource-Exhaustion 检索 | 无 Application Error 1000、WER 1001、BugCheck、Kernel-Power 41、Resource-Exhaustion-Detector | 没有内核级崩溃或 WER 记录 | 没有记录≠没有异常；只是证据缺失 |
| 18:35 旧基线 | Phase3/4 既有记录 | Commit 14.3/33.2 GB；Pagefile Peak 2,490 MB；空闲物理约 8.9 GiB | 崩溃后系统已恢复 | 不能代表 15:47 现场 |
| 12-04 当前基线 | 本轮只读快照 | 物理 15.91 GiB；Commit Limit 30.91 GiB；Pagefile Peak 2,490 MB | 当前机器资源充足 | 不能代表 15:47 现场 |

## 3. “虚拟内存不足”到底指什么

Windows 的“虚拟内存不足”通常指以下一层或多层压力：

1. **Commit Limit 接近耗尽**：Commit Limit ≈ 物理内存 + 页面文件可扩展上限；当所有进程提交的 Private Bytes 接近上限时，系统会弹窗。
2. **页面文件无法扩展/磁盘空间不足**：页面文件增长失败，或所在卷空间不足。
3. **系统 Paged/Nonpaged Pool 或内核地址空间压力**：可能由驱动/大量句柄/线程引起。
4. **单进程 address-space / native allocation 失败**：进程自身的虚拟地址或堆分配失败，可能向系统报错，但不一定触发系统弹窗。

现有证据只直接支持第 1 类或“系统 commit 压力”这一层；**不支持页面文件耗尽**，也**没有** Paged/Nonpaged Pool、Handle、Thread 的历史数据。

## 4. 页面文件与提交内存

### 4.1 崩溃后快照

| 指标 | 值 | 来源/时间 | 限制 |
|---|---:|---|---|
| 物理内存总量 | 17,085,890,560 B ≈ 15.91 GiB | 12-04 当前 `Win32_OperatingSystem` | 非 15:47 现场 |
| 当前空闲物理 | 7,319,269,376 B ≈ 6.82 GiB | 12-04 当前 | 非 15:47 现场 |
| Commit Limit | 33,192,017,920 B ≈ 30.91 GiB | 12-04 当前 | 非 15:47 现场 |
| Commit Available | 16,568,967,168 B ≈ 15.43 GiB | 12-04 当前 | 非 15:47 现场 |
| Pagefile 分配 | 15,360 MB | `Win32_PageFileUsage` | 系统管理页面文件 |
| Pagefile 峰值 | 2,490 MB | `Win32_PageFileUsage` | 峰值不是 15:47 现场 |
| Pagefile 当前 | 694 MB | 12-04 当前 | 非 15:47 现场 |

### 4.2 解释边界

- `Pagefile PeakUsage=2,490 MB` 远低于 `AllocatedBaseSize=15,360 MB`，因此**不能**把“虚拟内存不足”直接解释为“页面文件写满”。
- 但 Windows 的 Commit Limit 包含物理内存；即使页面文件只用了 2.5 GB，只要 Private Bytes 提交总量接近“物理 + 页面文件上限”，仍可能触发 26。
- 当前 30.91 GiB 的 Commit Limit、15.43 GiB 的可用提交是 12-04 的值；15:47 的实际值未知。
- 没有 `Win32_PerfFormattedData_PerfOS_Memory` 的历史序列；没有 15:47 的 `Committed Bytes`、`Commit Limit`、`Pool Paged Bytes`、`Pool Nonpaged Bytes`、`Handle Count`、`Thread Count` 采样。

## 5. 逐进程资源数据可用性

| 对象 | 15:32 进程数 | Working Set | Private Bytes | Commit | Handle | Thread | 命令行 | 结论 |
|---|---:|---|---|---|---|---|---|---|
| DSH / Electron | 7 | 无 | 无 | 无 | 无 | 无 | `Cmd` 为空 | 只能看到存在与消失，不能判断增长 |
| launcher PowerShell | 46448 存在 | 无 | 无 | 无 | 无 | 无 | 无 | 只能看到 15:53/15:56/17:05 仍存在 |
| 8777 helper（疑似 33672） | 1（疑似） | 无 | 无 | 无 | 无 | 无 | 无 | 只能按创建时间推测，不能定责 |
| 豆包 / 其他 Electron | 有 | 无 | 无 | 无 | 无 | 无 | 无 | 没有历史资源曲线 |
| ComfyUI / 模型 / 语音 | 无历史采样 | 无 | 无 | 无 | 无 | 无 | 无 | 不能计算其贡献 |

15:32 的 `probe-hourly-20261202-153254.json` 明确只有 `ProcessId`、`Name`、`CreationDate`、`Cmd`；`Cmd` 全空。它不是资源快照，不能用于“某进程内存增长”的结论。

## 6. 与崩溃时间的关系

- 15:47:45 的系统弹窗比 15:49:17 的 Crashpad `not connected` 早 **1 分 32 秒**；这给出“资源压力在前、DSH 终止在后”的时序，但**不是因果证明**。
- 15:48:54 launcher 报内存不足，说明 launcher 自身/其查询路径也受到压力；但 launcher 46448 在 15:53、15:56、17:05 仍存活。
- 16:05/17:05 仍有 6 个 DSH 进程；18:05 才全部消失。这不符合“系统级 OOM 立即杀死整个 DSH 进程组”的简单叙事；更可能是单个 host 子进程先崩溃，父壳/其他进程随后被清理。
- 15:49:04 的 Microsoft Account Sign-in Assistant 7009/7000 是系统服务超时/启动失败，可能是资源压力的旁证，但没有证据表明它与 DSH 有直接关系。

## 7. 资源根因候选评估

| 候选 | 判定 | 依据 | 缺口 |
|---|---|---|---|
| 系统 Commit Limit 耗尽 | 有可能 | 事件 26 + launcher OOM + WMI E_OUTOFMEMORY | 无 15:47 的 Commit/Private Bytes 值；页面文件峰值低 |
| 页面文件写满/扩展失败 | 证据不足/倾向排除 | 当前/事后 Peak 2,490 MB；无 15:47 页面文件失败事件 | 无 15:47 的 pagefile 使用值 |
| 单进程 native allocation 失败 | 有可能 | Crashpad 终止码、系统压力 | 无 dump、无 `bad_alloc`/异常栈 |
| V8 JS heap OOM | 证据不足 | 没有 `FATAL ERROR: Reached heap limit`/`JavaScript heap out of memory` | 无 V8 heap 统计、无 dump |
| Paged/Nonpaged Pool 耗尽 | 证据不足 | 无 Pool 历史数据 | 需要性能计数器/池标签 |
| Handle/Thread 耗尽 | 证据不足 | 无句柄/线程历史数据 | 需要逐进程采样 |
| 8777 资源叠加 | 证据不足（低置信度） | 独立进程、疑似 33672、窗口内无任务 | 无 8777 资源数据、无命令行 |
| 五个 bridge 文件 | 证据不足（非直接） | 静态风险、时间相邻 | 无风险路径实际调用证据；改动多为收紧 |

## 8. 下一步需要的最小资源证据

在**另行批准**的一次受控启动中，按 30–60 秒采样：

1. 每个 DSH/Electron/Node 进程的 `ProcessId`、`ParentProcessId`、`CommandLine`、`CreationDate`。
2. `WorkingSetSize`、`PrivatePageCount`/Private Bytes、`PageFileUsage`、`HandleCount`、`ThreadCount`。
3. 系统 `Committed Bytes`、`Commit Limit`、`Available MBytes`、`Pool Paged Bytes`、`Pool Nonpaged Bytes`、`Handle Count`、`Thread Count`。
4. 8777 的 `/health`、`/v1/local/status` 与 `local-ai.log`，确认是否 idle。
5. 不修改 settings/index/launcher，不重启生产；先做隔离环境或只读采集。

## 9. 结论

**资源压力存在，归因未知。** 当前最稳妥的表述是：

> 15:47:45 出现系统级虚拟内存不足弹窗；15:48:54 launcher 报内存不足；15:53/15:56 WMI 查询返回 E_OUTOFMEMORY。现有证据没有 15:47 的逐进程 Working Set/Private Bytes/Commit/句柄数据，页面文件峰值也远低于分配上限，因此不能认定 DSH 因 OOM 退出，更不能把 8777、ComfyUI 或五个 bridge 文件单独定为主因。
