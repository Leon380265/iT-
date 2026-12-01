# R2.6 验证状态（2026-12-02）

## 已离线验证

| 项目 | 证据 |
|---|---|
| M1 主测试 71 例 | `evidence/r2.6/M1.txt`；71 条 `CASE PASS`；JSON `cases:71`；exit 0 |
| M1 重复性 | `M1_REPEAT_1/2/3.txt`、`REPEATABILITY.txt`；5 份输出同 SHA256 |
| M1 严格 rejection 模式 | `M1_STRICT_UNHANDLED.txt`；exit 0；同 SHA256 |
| isSeeded 6 例 | `M1_ISSEEDED.txt` |
| M2 6 例 | `M2.txt` |
| M3 18 例 | `M3.txt` |
| Lifecycle 24 例 | `LIFECYCLE.txt` |
| 三套 tsc | `TSC_M1M2.txt`、`TSC_M3.txt`、`TSC_TESTS.txt`；均 `EXITCODE=0` |
| 运行时退出码 | `EXIT_CODES_RUNTIME.txt`；12 项全 0 |
| 新增用例逐项 | `R26_NEW_TESTS.txt`、`R26_CASE_MATRIX.csv` |
| 文件指纹 | `FINGERPRINTS_AFTER_EDIT_R2.6.csv`、`BACKUP_BEFORE_EDIT_R2.6.csv` |

## 未验证

- 未运行真实 DSH / 真实 Agent / 真实工具 / 真实记忆插件。
- 未验证真实审计 sink 的磁盘、权限、网络、进程失败模式。
- 未验证真实 `tools/guard` 调用时序与 denial 传播。
- 未运行 R1 真实授权测试。
- 未验证恶意忙等 getter、OOM、栈溢出、信号等极端条件。

## 环境

- Windows 本地环境 `client:582478:3950990851843482`
- PowerShell 7.6.4
- Node v22.23.2
- TypeScript 5.9.2
- tooling 依赖通过 junction 复用 R2.5 的 `tooling/node_modules`

## 结论

R2.6 的 A/B/C 三类修正已在离线 fake Tools 测试中验证；R2.6 未获真实环境验证，也未获龙娘静态终审通过。