# 内存指标口径勘误

## 1. 结论

第二十阶段 v1.2.0 资源监控器的采样逻辑不修改；本文件只纠正指标语义，避免把不同计数器当成同一件事。

## 2. 指标定义

| 指标/来源 | 对应语义 | 能不能代表“进程私有内存” | 能不能代表“系统提交压力” | 备注 |
|---|---|---|---|---|
| `System.Diagnostics.Process.PrivateMemorySize64` | Private Bytes（进程私有提交内存） | 是 | 否 | 单进程视角；不含共享内存的完整系统压力 |
| `Win32_Process.PageFileUsage` | 进程当前页面文件使用量（page file usage） | 近似但不完全等价 | 否 | 受系统提交/页面文件状态影响；不是系统总提交 |
| `Memory\Committed Bytes` | 系统已提交字节 | 否 | 是 | 系统提交压力核心指标之一 |
| `Memory\Commit Limit` | 系统提交上限 | 否 | 是（分母/上限） | 与 Committed Bytes 一起看 |
| `Working Set` | 进程工作集（物理内存驻留） | 否 | 否 | 不能替代 Private Bytes |
| `Private Working Set` | 进程私有工作集 | 否 | 否 | 与 Private Bytes 不同 |

## 3. 关键纠正

1. `PrivateMemorySize64` 对应 **Private Bytes**，不是 Working Set，也不是 PageFileUsage 的同义词。
2. `Win32_Process.PageFileUsage` 表示进程当前页面文件使用量；它与 Private Bytes 在不少样本中可能接近，但语义和计数路径不同。
3. 第二十阶段的四个 dummy 样本数值相等，只能说明“在这些 dummy 样本/该采样时刻，两个值碰巧相同或接近”，**不能推导为所有场景完全等价**。
4. `PrivateMemorySize64` 与 `PageFileUsage` **不得直接相加**；相加会重复计算/混淆口径。
5. 判断系统提交压力，应使用 `Memory\Committed Bytes` 与 `Memory\Commit Limit`（可计算提交使用率），而不是把单进程 Private Bytes 求和当作系统提交。
6. 单进程内存排查可以同时记录 Private Bytes、Working Set、Private Working Set、PageFileUsage，但必须标明各自语义，不能混用为“内存占用”一个数。

## 4. 对资源监控器的影响

- v1.2.0 保留不变；本勘误不要求改脚本。
- 如果未来报告使用 `PrivateMemorySize64`，应标注 “Private Bytes”。
- 如果未来报告使用 `Win32_Process.PageFileUsage`，应标注 “Page File Usage”，不要写成 “Private Bytes”。
- 如果未来报告系统级压力，应单列 `Committed Bytes` / `Commit Limit`，不要用进程指标代替。
- 四个 dummy 样本相等只能作为样本观察，不作为等价性证明。

## 5. 与诊断停止的关系

内存指标勘误不改变诊断停止设计：

- StopFile 是正常停止方式，离线验证通过。
- 真实 Ctrl+C 仍为 `NOT_VERIFIED`。
- 30 秒采样间隔可能导致最多约 30 秒的停止响应延迟；该延迟必须写入运行说明。
- 正常停止后仍需验证 `META_END`，不能只看 StopFile 存在。

## 6. 本轮状态

- 未修改 v1.2.0 脚本。
- 未修改任何生产文件或监控器。
- 本文件仅作为语义勘误和后续报告口径。
