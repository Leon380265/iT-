# MEMORY_METRIC_SEMANTICS

## 1. 结论

**`PrivateBytes` 与 `CommitSizeBytes` 是同一类“进程提交”语义的近似重复指标，不能相加；`WorkingSetBytes` 也不能与 `PrivateBytes` 直接相加当作系统总量。**

- `WorkingSetBytes`：进程当前驻留物理内存，含共享页，不等于私有提交。
- `PrivateBytes`：进程私有已提交内存（`PrivateMemorySize64`）。
- `CommitSizeBytes`：`Win32_Process.PageFileUsage × 1024`，即进程 pagefile/commit 口径；在本次测试中与 `PrivateBytes` 数值相等，属于重叠指标，不是额外增量。
- `PrivateBytes + CommitSizeBytes` 会把同一份进程提交重复计算。
- 系统级提交应使用 `SystemCommittedBytes` / `SystemCommitLimitBytes`，不能把各进程的 `PrivateBytes`/`CommitSizeBytes` 相加替代。

## 2. 字段来源与语义

| CSV 字段 | 代码来源 | 原始单位 | 写入单位 | 语义 | 主要用途 | 陷阱 |
|---|---|---|---|---|---|---|
| `WorkingSetBytes` | `Get-Process.WorkingSet64` | byte | byte | 进程工作集（驻留物理内存，含共享页） | 观察物理内存压力/驻留规模 | 不是私有内存；跨进程求和会重复共享页 |
| `PrivateBytes` | `Get-Process.PrivateMemorySize64` | byte | byte | 进程私有已提交内存（private commit） | 观察进程私有提交规模 | 与 `CommitSizeBytes` 重叠，不能相加 |
| `CommitSizeBytes` | `Win32_Process.PageFileUsage * 1KB` | KB | byte | 进程 pagefile/commit 口径 | 与 `PrivateBytes` 交叉核对 | 不是系统总提交；不是“额外内存”；不可与 `PrivateBytes` 相加 |
| `MonitorWorkingSetBytes` | `Get-Process` 自身 `WorkingSet64` | byte | byte | 采集器自身工作集 | 采集开销观察 | 只代表采集器，不代表目标 |
| `MonitorPrivateBytes` | `Get-Process` 自身 `PrivateMemorySize64` | byte | byte | 采集器自身私有提交 | 采集开销观察 | 只代表采集器 |
| `Monitor...CommitSizeBytes` | 不写入（`UNAVAILABLE`） | n/a | n/a | 采集器没有 `PageFileUsage` 采样 | 避免伪造 | 不能用 0 填充 |
| `SystemTotalPhysicalBytes` | `Win32_OperatingSystem.TotalVisibleMemorySize * 1KB` | KB | byte | 可见物理内存总量 | 系统容量分母 | 不是 commit limit |
| `SystemFreePhysicalBytes` | `Win32_OperatingSystem.FreePhysicalMemory * 1KB` | KB | byte | 当前空闲物理内存 | 物理压力 | 与 `Available Bytes` 口径可能不同 |
| `SystemCommittedBytes` | `Get-Counter '\\Memory\\Committed Bytes'` | byte | byte | 系统范围已提交虚拟内存 | 系统 commit 使用量 | 不是进程 `PrivateBytes` 之和的替代 |
| `SystemCommitLimitBytes` | `Get-Counter '\\Memory\\Commit Limit'` | byte | byte | 系统可提交上限 | 计算 commit 百分比 | 可能受 pagefile 配置影响 |
| `SystemCommitPercent` | 计算字段 | % | % | `Committed / Limit * 100` | 系统 commit 压力 | 不是物理内存使用率 |
| `PagefileAllocatedBytes` | `Win32_PageFileUsage.AllocatedBaseSize * 1MB` | MB | byte | 页面文件分配大小 | pagefile 容量 | 不是当前使用量 |
| `PagefileCurrentBytes` | `Win32_PageFileUsage.CurrentUsage * 1MB` | MB | byte | 页面文件当前使用 | pagefile 使用量 | 不是进程 commit 之和 |
| `PagefilePeakBytes` | `Win32_PageFileUsage.PeakUsage * 1MB` | MB | byte | 页面文件峰值使用 | 历史峰值 | 不是当前值 |

## 3. 实测对照

测试对象是独立 dummy `TEST_TARGET.ps1`，不是 DSH。

| 主机 | Sample | PID | WorkingSet | PrivateBytes | CommitSizeBytes | Private - Commit | WorkingSet - Private |
|---|---:|---:|---:|---:|---:|---:|---:|
| PS 5.1 | 1 | 47,660 | 75,292,672 | 65,753,088 | 65,753,088 | 0 | 9,539,584 |
| PS 5.1 | 2 | 47,660 | 75,309,056 | 65,753,088 | 65,753,088 | 0 | 9,555,968 |
| PS 7.6.4 | 1 | 36,392 | 75,571,200 | 66,056,192 | 66,056,192 | 0 | 9,515,008 |
| PS 7.6.4 | 2 | 36,392 | 75,579,392 | 66,121,728 | 66,121,728 | 0 | 9,457,664 |

- 4 个样本的 `PrivateBytes - CommitSizeBytes` 都为 `0`；这支持“重叠，不是两个可相加的独立量”结论。
- `WorkingSetBytes` 比 `PrivateBytes` 大约 9.5 MB；差值不是“额外提交”，其中包含共享/映射等物理驻留部分。
- 不能把 `WorkingSetBytes` 与 `PrivateBytes` 相加当作“进程总内存”。

系统级样本（同一 CSV 的 `SYSTEM` 行）：

| 字段 | 值 |
|---|---:|
| SystemTotalPhysicalBytes | 17,085,890,560 |
| SystemFreePhysicalBytes | 7,234,211,840 |
| SystemCommittedBytes | 16,664,846,336 |
| SystemCommitLimitBytes | 33,192,017,920 |
| SystemCommitPercent | 50.21 |
| PagefileAllocatedBytes | 16,106,127,360 |
| PagefileCurrentBytes | 728,760,320 |
| PagefilePeakBytes | 2,610,954,240 |

## 4. 报告与聚合规则

1. **不要相加** `PrivateBytes + CommitSizeBytes`；它们是同一提交类别的两个视角。
2. **不要相加** `WorkingSetBytes + PrivateBytes` 当作进程总量；工作集含共享页，私有提交是另一维度。
3. 系统 commit 使用 `SystemCommittedBytes` / `SystemCommitLimitBytes`；不要用各进程字段求和替代。
4. 单个进程的“内存压力”建议并列报告 `WorkingSetBytes`、`PrivateBytes`、`CommitSizeBytes`，并注明三者不是可加分量。
5. 跨进程汇总工作集会产生共享页重复计数；如需系统级物理使用，使用系统计数器/可用内存字段。
6. `CommitSizeBytes` 在 `MONITOR_SELF` 行保持 `UNAVAILABLE` 是有意设计，不是漏采；不要填 0。
7. `Pagefile*` 字段与 `CommitSizeBytes` 不是同一层级：前者是页面文件容量/使用，后者是单进程 pagefile/commit 口径。

## 5. 结论

- 字段命名可以保留，但报告必须明确 `CommitSizeBytes = PageFileUsage`，避免读者误以为它是“另一个可加的 commit 值”。
- 本次补充审查**不改脚本字段和公式**；只补充语义说明。
- 任何后续仪表盘/汇总不得对 `PrivateBytes` 与 `CommitSizeBytes` 做求和。
