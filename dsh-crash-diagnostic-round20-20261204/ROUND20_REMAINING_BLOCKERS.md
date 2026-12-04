# ROUND20_REMAINING_BLOCKERS

## 1. 当前结论

第二十阶段是**准备阶段**，不是修复/部署阶段。

- 已完成：宿主只读预检、资源监控脚本与离线测试、WER/ProcDump/Node/Crashpad/事件/一键编排/风险审查设计；
- 已完成：资源监控离线测试、19 份顶层交付、SHA256SUMS/34 行 manifest、生产未变文件、GitHub 上传与 18/18 Raw 回读；
- 未完成：真实宿主验证、WER 配置、ProcDump 获取、Crashpad 身份确认、一键包装器实现；
- 当前 DSH 未运行；8777/8787 无监听；未启停任何生产服务；未改生产文件/注册表/ACL/launcher/Crashpad。

## 2. 按任务项状态

| 项 | 要求 | 状态 | 说明 |
|---|---|---|---|
| A | 宿主只读预检 | **完成** | Windows 11 26100、PS 7.6.4、工具可用；DSH/Electron/Node/端口/进程已核 |
| B | 工具清单与现状 | **完成** | 34 行清单；DSH 0 进程、8777/8787 0 监听 |
| C | WER/ProcDump/Node/Electron 设计 | **完成（设计）** | 4 份文档；均未生产启用 |
| D | 资源监控脚本+离线测试 | **完成（离线）** | 已兼容 5.1/7；真实 DSH 未测 |
| E | WER LocalDumps 方案 | **完成（设计）** | 未写注册表；未建目录/ACL |
| F | 一键编排 | **完成（设计）** | 未创建包装器；未改旧入口 |
| G | 风险审查 | **完成** | 22 项风险；红线明确 |
| H | 剩余阻塞项 | **本文件** | — |
| I | 证据索引 | **完成** | `EVIDENCE_INDEX.md` |
| J | Raw 回读 | **完成** | 18/18 MATCH；RAW 自身 SELF_REFERENTIAL；15 份 evidence LOCAL_ONLY |
| K | SHA256SUMS | **完成** | 31 个内容文件，校验 31/31 |
| L | manifest | **完成** | 34 行；哈希校验 0 BAD |
| — | 生产未变核验 | **完成** | 9 个生产对象 + DSH exe，10/10 MATCH；见 `PRODUCTION_UNCHANGED.txt` |
| — | GitHub 上传/commit/Raw 回读 | **完成** | 19 文件；目录固定到 main；逐文件 commit 见 `RAW_READBACK.csv`；18/18 MATCH |

## 3. 阻塞项

| ID | 阻塞项 | 为什么阻塞 | 需要谁批准/做什么 | 影响 |
|---|---|---|---|---|
| BLK-01 | WER LocalDumps 未配置 DSH 子键 | 需要写 `HKLM`，本阶段禁止 | 批准后：建 `DeepSeek Harness.exe` 子键、`DumpFolder`、`DumpType`、`DumpCount`；先 Mini | 没有 WER dump |
| BLK-02 | `WerSvc` Stopped/Manual | 启动服务是生产变更 | 批准后启动并验证；或接受无 1001 | 1001 可能缺失 |
| BLK-03 | ProcDump 不存在 | 未下载/未安装/未验证签名 | 批准后从 Sysinternals 官方获取，核验 Authenticode/SHA256，沙盒测试 | 无法 attach |
| BLK-04 | Crashpad handler 身份未知 | 安装树无独立 handler、无 DSH DB | 受控启动时记录进程/命令行/pipe/环境；不猜测 | 无法证明 dump 归属 |
| BLK-05 | 无 DSH dump / 无历史 dump | 12-02 未落 dump | 只能下一次受控启动采集；历史不能补 | 缺原始异常栈/faulting module |
| BLK-06 | 4688/4689 未启用 | 审计策略变更 | 单独批准短期开启；或接受无进程创建事件 | 无法补历史进程链 |
| BLK-07 | 真实宿主监控未测 | 当前 DSH 0 进程 | 下一阶段受控启动时测；不能现在造假 | Ctrl+C/真实退出/长跑未验证 |
| BLK-08 | 一键包装器未实现 | 本阶段不改 launcher | 批准后新增独立 `启动iT-诊断.vbs`，先无 DSH 干跑 | 仍只能手动准备 |
| BLK-09 | 系统无独立 PowerShell 7 | 旧 VBS 用 5.1 | 已把监控脚本改为 5.1/7 兼容；一键用系统 5.1 | 已缓解，未真实双击 |
| BLK-10 | GitHub 上传/回读 | **已完成** | `https://github.com/Leon380265/iT-/tree/main/dsh-crash-diagnostic-round20-20261204`；逐文件 commit 见 `RAW_READBACK.csv` | — |
| BLK-11 | README 过早声明 | **已修复** | README 与实际状态一致 | — |
| BLK-12 | Node/Electron 仅设计 | 无生产监听/无 diagnostic report | 沙盒验证 listener/参数；不改生产 | 仍可能无 JS 栈 |

## 4. 下一阶段最小顺序

1. **先修文档不实**：README 的 GitHub/Raw 声明改为实际状态；清单 Node 大小修正。
2. **完成离线证据**：`RESOURCE_MONITOR_TEST_SUMMARY.txt`；重跑 5.1/7 测试；记录最终 SHA。
3. **做无 DSH 干跑**：只启动监控器，验证停止/CSV/进程树，不启动 DSH。
4. **申请变更窗口**：WER 子键、WerSvc、ProcDump、4688、DumpFolder ACL，逐项批准。
5. **沙盒验证**：独立 profile + 独立端口 + 独立目录；先 Mini/`-m`，后 Full/`-ma`。
6. **受控生产启动**：监控先起，原一键入口启动；只启动一次；记录 PID/端口/时间。
7. **崩溃后保全**：先复制 dump/CSV/事件到只读目录，再分析。
8. **回滚**：删 WER 子键、停监控、恢复 ACL/服务状态。
9. **上传与回读**：已完成；文档 19 件、18/18 Raw MATCH；原始 evidence 保持本地。
10. **生产未变核验**：对比 9 个生产对象哈希与 DSH exe 哈希。

## 5. 需要用户明确批准的事项

| 事项 | 默认 |
|---|---|
| 下一次受控启动 DSH | **未批准**；当前只准备 |
| WER LocalDumps 写 DSH 子键 | **未批准** |
| 启动 `WerSvc` | **未批准** |
| 获取/运行 ProcDump | **未批准** |
| attach 生产 DSH | **未批准** |
| 开启 4688/4689 | **未批准** |
| 建 `DumpFolder`/改 ACL | **未批准** |
| 新增一键诊断包装器 | **未批准**；设计已给 |
| GitHub 上传 | **已完成**；未上传原始 evidence |

## 6. 结论

**第二十阶段可以交付“准备包”，但不能交付“已可采集”的结论。**

真实性边界：

- 资源监控：离线通过，真实 DSH 未验证；
- WER/ProcDump/Crashpad：只有设计，未配置、未获取、未 attach；
- 事件：默认事件可读，进程级事件不可补；
- 一键编排：只有设计，未实现；
- GitHub/Raw/SHA/manifest：已完成；19 文件、18/18 MATCH、RAW 自身自引用。

下一步必须先批准变更窗口，再做沙盒，不要直接上生产。


