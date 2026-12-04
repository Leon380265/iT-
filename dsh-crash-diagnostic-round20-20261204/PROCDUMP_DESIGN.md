# PROCDUMP_DESIGN

## 1. 当前事实

| 项 | 状态 |
|---|---|
| PATH 中 `procdump`/`procdump64` | 未找到 |
| `C:\Sysinternals`、`C:\Program Files\Sysinternals`、`C:\Tools`、`C:\Windows`、`D:\iT` | 未找到 `procdump*.exe` |
| 版本/签名/SHA256 | 无，无法核验 |
| 本阶段是否下载/安装 | **否** |
| 本阶段是否 attach DSH | **否** |
| 本阶段是否运行 ProcDump | **否** |

结论：**ProcDump 当前不存在；本机没有可信来源、签名和哈希。**

## 2. 可信来源要求

后续只能从以下来源获取：

- Microsoft Sysinternals 官方页面：<https://learn.microsoft.com/en-us/sysinternals/downloads/procdump>
- 官方下载的 ZIP；
- 使用前必须记录：
  - 文件名、大小、版本；
  - Authenticode 状态与签名者；
  - SHA256；
  - 下载时间、来源 URL；
  - 解压路径。

要求：

1. 不接受第三方镜像、破解版、绿色版；
2. 签名无效/未知/自签名 → 拒绝；
3. 签名者应为 Microsoft/Sysinternals 可信签名；
4. 版本应满足 Windows 11 兼容性；官方页面当前为 **ProcDump v12.01**；
5. 首次运行前在隔离目录做 `-?` 帮助与无害进程测试。

## 3. 官方参数语义

依据官方文档：

| 参数 | 语义 |
|---|---|
| `-ma` | Full dump：所有 image/mapped/private 内存 + 元数据 |
| `-mm` | Mini dump（默认） |
| `-mp` | MiniPlus；私有内存 + 可读写 image/mapped，最大私有区 >512MB 会被排除 |
| `-e` | 未处理异常（second chance）时写 dump |
| `-e 1` | 第一 chance 异常也写 dump；开销大，不建议首次使用 |
| `-w` | 等待指定进程启动；适合“监控先启动、DSH 后启动” |
| `-n <Count>` | 写 N 份 dump 后退出 |
| `-s <Seconds>` | 连续满足触发条件 N 秒后写 dump（默认 10） |
| `-t` | 进程终止时写 dump；正常退出也会触发，首次不建议 |
| `-m <MB>` | commit 超过阈值时写 dump |
| `-p <Counter> <Threshold>` | 性能计数器触发；**`-p` 不是 PID** |
| `-wer` | 将最大 dump 排队到 WER |
| `-x <DumpFolder> <Image>` | 启动指定映像并监控 |
| `-accepteula` | 自动接受 EULA |

## 4. 候选命令（未执行）

### 4.1 等待 DSH 启动并抓未处理异常

```powershell
procdump64.exe -accepteula -ma -e -w "DeepSeek Harness.exe" `
  "D:\iT\dsh-crash-diagnostic-round20-20261204\dumps\procdump"
```

用途：监控器先启动，随后一键启动 iT；DSH 启动后 ProcDump attach，遇到 second-chance 未处理异常写 full dump。

### 4.2 已知道 DSH host PID 时 attach

```powershell
procdump64.exe -accepteula -ma -e 12345 `
  "D:\iT\dsh-crash-diagnostic-round20-20261204\dumps\procdump"
```

用途：受控启动后已识别 host PID，再 attach；**不用于本阶段**。

### 4.3 限制 dump 数量

```powershell
procdump64.exe -accepteula -ma -e -n 3 -w "DeepSeek Harness.exe" `
  "D:\iT\dsh-crash-diagnostic-round20-20261204\dumps\procdump"
```

用途：最多 3 份，避免异常循环刷盘。

### 4.4 资源阈值触发（需沙盒验证）

```powershell
procdump64.exe -accepteula -ma -m 1500 -n 2 -s 5 -w "DeepSeek Harness.exe" `
  "D:\iT\dsh-crash-diagnostic-round20-20261204\dumps\procdump"
```

用途：commit 超过 1,500 MB 并持续 5 秒时抓 dump；这只是**候选**，阈值必须根据实际基线调整。

### 4.5 不建议的用法

```powershell
# 不建议首次使用：第一 chance 异常会产生大量 dump/暂停
procdump64.exe -ma -e 1 -w "DeepSeek Harness.exe" ...

# 不建议首次使用：正常退出也写 dump，噪声大
procdump64.exe -ma -t "DeepSeek Harness.exe" ...

# 不建议把 -p 当 PID；-p 是性能计数器
procdump64.exe -p 12345 ...
```

## 5. 捕获目标与限制

| 目标 | 是否可抓 | 说明 |
|---|---|---|
| DSH 主进程 | 是（若 attach 成功） | 需要正确 PID/名称；同名 renderer 可能也命中 |
| DSH renderer/utility | 是（按名称） | 可能抓到多个进程；需要 `-n` 限制 |
| 内部 `node.exe` | 是（按名称/PID） | 会命中所有 node.exe；必须用 PID 或路径筛选，不能只按名称 |
| 8777 helper | 是（PID） | 需端口 → owner PID 后 attach；本阶段不执行 |
| 豆包进程 | 不适用 | 不能混入 DSH 调查 |

## 6. 对崩溃行为的影响

ProcDump attach 后会作为调试器/异常监视器介入：

- 未处理异常时可能暂停目标，写入 full dump 后再决定继续/终止；
- Full dump 写入可能造成数百毫秒到数秒停顿；
- `-e 1` 会在 first-chance 异常时反复介入，开销和噪声大；
- `-t` 在正常退出也会 dump，可能误判；
- 多实例/多 PID 同时 attach 会显著增加负担；
- 不能保证抓到 Crashpad 已经接管的 native crash。

## 7. 权限与磁盘

| 项 | 要求 |
|---|---|
| 运行身份 | 管理员；需要 `SeDebugPrivilege` |
| Dump 目录 | 专用目录，Administrator/SYSTEM 可写；不要放生产源码目录 |
| Full dump 体积 | 约数百 MB 到数 GB，取决于进程提交内存和共享内存 |
| 数量上限 | 第一轮建议 `-n 1`；确认后再 `-n 3` |
| 磁盘保留 | D: 当前约 266.82 GB；保留至少 20 GB |
| 敏感内容 | dump 可能包含聊天/记忆/Token；禁止上传 GitHub，限制访问，审查后删除 |

## 8. 沙盒验证方案（未来，需批准）

1. 获取官方 ProcDump，记录签名/SHA；
2. 在隔离目录用无害测试进程验证 `-ma` dump 可生成、可打开；
3. 验证 `-w` 等待启动；
4. 验证 `-e` 对测试进程的未处理异常；
5. 验证 `-n` 数量限制；
6. 验证 dump 大小与磁盘；
7. 验证 attach 对测试进程退出码/时序的影响；
8. 通过后才考虑对 DSH 使用；**本阶段不执行**。

## 9. 结论

**ProcDump：不存在、不可信、未验证。**

- 不能把“计划中的命令”写成“已经可用的采集能力”；
- 不能在当前机器上直接 attach DSH；
- 下一步必须先完成可信二进制获取、签名/SHA 核验、沙盒异常测试，才可进入受控 DSH 启动。
