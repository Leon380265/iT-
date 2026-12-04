# EVIDENCE_INDEX

## 1. 本目录证据

| 证据 | 路径 | 用途 | 是否上传 |
|---|---|---|---|
| 固定提交 Raw 脚本 | `evidence/GITHUB_RESOURCE_MONITOR.ps1` | A 项本机/GitHub 三方对账 | 否（本地原始证据，避免与 15 份交付重复） |
| ACL 原始 JSON | `evidence/ACL_RAW.json` | D 项 Owner/DACL/SDDL/ACE 原始记录 | 否 |
| 正常/StopFile 结果 | `offline-tests/results/PS51_MAXSAMPLES.csv` | 5.1 正常完成 | 否 |
| 正常/StopFile 结果 | `offline-tests/results/PS7_MAXSAMPLES.csv` | 7.x 正常完成 | 否 |
| 正常/StopFile 结果 | `offline-tests/results/PS51_STOPFILE.csv` | 5.1 StopFile | 否 |
| 正常/StopFile 结果 | `offline-tests/results/PS7_STOPFILE.csv` | 7.x StopFile | 否 |
| 正常/StopFile 汇总 | `offline-tests/results/NORMAL_STOP_RESULTS.json` | 退出码、目标存活、META_END | 否 |
| CSV 完整性汇总 | `offline-tests/results/CSV_INTEGRITY.json` | 行数、列数、重复表头、坏列 | 否 |
| 内存实测 | `offline-tests/results/MEMORY_PROCESS_ROWS.json` | Private/Commit/WorkingSet 对照 | 否 |
| Ctrl+C PS5.1 记录 | `offline-tests/CTRL_PS51.json` | AttachConsole 失败、信号未送达 | 否 |
| Ctrl+C PS5.1 CSV | `offline-tests/results/CTRL_PS51.csv` | 失败尝试的 478 行 CSV；无 META_END | 否 |
| Ctrl+C PS7 记录 | `offline-tests/CTRL_PS7_ATTEMPT.txt` | 两次 PS7 尝试无有效记录 | 否 |
| 测试脚本 | `offline-tests/RESOURCE_MONITOR.ps1` | 与原脚本同哈希的测试副本 | 否 |
| 测试目标 | `offline-tests/TEST_TARGET.ps1` | 独立 dummy 进程 | 否 |
| Ctrl+C helper | `offline-tests/Invoke-CtrlCTest.ps1` | 尝试 console attach 注入 | 否 |
| AST helper | `offline-tests/Check-AST.ps1` | PS5.1/7 AST 解析 | 否 |

## 2. 只读引用的原第二十阶段证据

| 文件 | 用途 |
|---|---|
| `D:\iT\dsh-crash-diagnostic-round20-20261204\RESOURCE_MONITOR.ps1` | A 项本机基线 |
| `...\RESOURCE_MONITOR_TEST_REPORT.md` | 397 行/哈希/版本对照 |
| `...\RESOURCE_MONITOR_DESIGN.md` | v1.2.0/哈希对照 |
| `...\README.md` | v1.2.0 对照 |
| `...\SHA256SUMS.txt` | 脚本哈希引用 |
| `...\FILE_MANIFEST.csv` | 脚本字节/哈希 |
| `...\RAW_READBACK.csv` | 原阶段 Raw 行 |
| `...\ONE_CLICK_DIAGNOSTIC_ORCHESTRATION.md` | E 项设计审查 |
| `D:\iT\launcher\启动iT.vbs` | 管理员 `runas` 入口 |
| `D:\iT\launcher\launcher.ps1` | mutex / Job / 双击重启逻辑 |
| `D:\iT\launcher\launcher.json` | DSH/端口/进程配置 |

## 3. 未上传证据

- 原第二十阶段 15 份原始 evidence（`LOCAL_ONLY`）没有上传；本轮未重新上传。
- 本目录 `offline-tests/results/*` 是离线测试原始结果，含测试 PID/时间戳；按原阶段约定保留本地，不进入 GitHub 交付目录。
- 未上传任何 dump、聊天内容、Token、凭据、生产日志。

## 4. 证据限制

- ACL 只读取证；没有修改任何 ACL。
- Ctrl+C 失败尝试的 CSV 只作为“未送达”的证据，不作为中断 PASS 证据。
- `evidence/GITHUB_RESOURCE_MONITOR.ps1` 是固定提交 Raw 下载副本；其 SHA 与 `RESOURCE_MONITOR.ps1` 相同。
