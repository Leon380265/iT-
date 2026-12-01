# R2.5 交付回执（2026-12-02）

## 结论

R2.5 最小修正已完成本地实现、离线测试、回归、敏感扫描、GitHub 独立目录上传和逐文件 Raw 回读。当前状态为“已上传并回读通过，等待龙娘静态终审”，不是已批准的生产补丁。

未修改 DSH 生产源码、配置、prompt、记忆或运行数据；未启动/重启 DSH；未创建真实 Agent；未调用真实工具或记忆插件；未运行 TLS 上传脚本；未部署；未覆盖 R2.3/R2.4。

## 基线

- R2.4 最终 commit（R2.5 基线）：`7e28b956b301d219aa80543310de530548257aed`
- R2.5 本地包：`D:\iT\r1-m1-m2-m3-review-20261201-r2.5`
- R2.5 修改前备份：`backup-r2.5-before-edit/`，指纹 `BACKUP_BEFORE_EDIT_R2.5.csv`
- R2.5 修改后指纹：`FINGERPRINTS_AFTER_EDIT_R2.5.csv`

## 本次修改

- `candidates/m1-test-tool-allowlist.ts`：Guard 6 个拒绝分支 + attempt 的审计异常隔离；审计失败独立保留；attempt 失败 fail-closed 并粘性阻断；thenable 审计按失败处理。
- `candidates/m1-test-tool-allowlist.test.ts`：M1 59 例（既有 47 + R2.5 12）。
- `tooling/src/m1-test-tool-allowlist.ts/.test.ts`：与 candidates 同字节副本。
- `r1-test-constants.ts` 未改；M2/M3/Lifecycle 未改。

## 本地验证

| 项目 | 结果 |
|---|---|
| M1 主测试 | 59/59，exit 0 |
| M1 重复 3 次 | 3/3 exit 0，输出 SHA256 同主 M1 |
| M1 isSeeded | 6/6，exit 0 |
| M2 | 6/6，exit 0 |
| M3 | 18/18，exit 0 |
| Lifecycle | 24/24，exit 0 |
| tsc m1m2 / m3 / tests | 3/3 exit 0 |

M1 输出 SHA256：`B1A16CA2DE2386EA4DC2EB28E42FF78FAE5EE2A23BDAC195D8321E70682D1A26`。

## 敏感扫描与打包

- 敏感扫描：0 hits，`evidence/r2.5/SECRET_SCAN.txt`
- 最终扫描（含回执与回读 CSV）：100 个文本文件，0 hits，`evidence/r2.5/SECRET_SCAN_FINAL.txt`
- 种子 zip：`D:\iT\r1-m1-m2-m3-review-20261201-r2.5.zip`
- zip 字节：296,100
- zip SHA256：`A2964C14CD4521A76DF885143C59615639C4E376E771D455F316F78BC5C5EDD3`
- zip 内文件：98 个（97 个清单文件 + `hashes.txt`），无 `node_modules`

## GitHub 交付

- 仓库：`Leon380265/iT-`，分支 `main`
- 临时种子分支：`r25-seed-1`（包上传 workflow）、`r25-seed-2`（仅文档刷新 workflow，未产生 main 提交，已由直接 `push_files` 取代）
- workflow commit（仅临时分支）：`c78db116c88afd8d3984519eeaa0b9cd81779d0d`
- R2.5 包提交：`1c759d32f75320032649bfa67af06f0d0ed8ff08`
- 包提交父 commit：`7e28b956b301d219aa80543310de530548257aed`
- 最终文档提交：`52239a63c4e127e64e8499f987096d1a93524795`
- 最终文档提交父 commit：`1c759d32f75320032649bfa67af06f0d0ed8ff08`
- 远端目录：`https://github.com/Leon380265/iT-/tree/52239a63c4e127e64e8499f987096d1a93524795/forensics/r1-m1-m2-m3-review-20261201-r2.5`
- Raw 基址：`https://raw.githubusercontent.com/Leon380265/iT-/52239a63c4e127e64e8499f987096d1a93524795/forensics/r1-m1-m2-m3-review-20261201-r2.5/`
- main 不含 `.github/workflows` 临时 workflow 文件；临时 workflow 仅在 `r25-seed-1`/`r25-seed-2` 分支。

## 远端回读

- 回读文件：98/98
- HTTP 200：98/98
- 字节与 SHA256 全部一致：98/98
- mismatch：0
- error：0
- 明细：`REMOTE_READBACK_R2.5.csv`（37,290 B，SHA256 `E6206531A2ECF273C7F8C01A99E7F2E702326868DEE8869631CC45AC1044E8C0`，含每个文件的 Raw URL、HTTP 状态、字节、SHA256、match）

## 交付边界

- 未运行真实 DSH、真实 Agent、真实工具/记忆插件。
- 未验证真实磁盘满、权限拒绝、真实审计 sink 的异步行为。
- 审计失败证据在 sink 写不进去时只保留在内存/denial info，进程退出前未读取则不会持久化。
- 等待龙娘静态终审；不得声称 R1 真实测试通过。

## 停止状态

GitHub 上传与 Raw 回读已完成，按任务边界停止。未部署、未修改生产、未运行真实测试 Agent、未接入真实 DSH。
