# R2.4 交付回执（2026-12-02）

## 结论

R2.4 最小修正已完成本地实现、验证、敏感扫描、打包、GitHub 独立目录上传和逐文件 Raw 回读。R2.3 包与最终 commit 未被覆盖。当前交付状态为“已上传并回读通过，等待龙娘静态终审”，不是已批准的生产补丁。

## 基线

- R2.3 最终 commit：`ead3198d664fca092b9e4dd34f36e598f177de74`
- R2.3 本地包：`D:\iT\r1-m1-m2-m3-review-20261201-r2.3`（完整保留）
- R2.3 上传 zip：`D:\iT\r1-m1-m2-m3-review-20261201-r2.3.zip`（完整保留）
- R2.4 修改前 3 文件已逐字节备份，见 `BACKUP_BEFORE_EDIT_R2.4.csv` 与 `backup-r2.4-before-edit/`
- R2.4 基线使用真实 R2.3 候选文件，见 `history/r2.3/`；未使用 R2.3 包中名为 `backup-r2.3-before-edit` 的 R2.2 基线

## 本次修改

- `candidates/m1-test-tool-allowlist.ts`：审计写入失败独立记录；`setAuthorization`/`record` 失败不再跳过 disposer；资源 Active 仍只由 disposer 结果决定；清理/回滚状态区分资源失败与审计失败
- `candidates/m1-test-tool-allowlist.test.ts`：48 例，新增 12 例 R2.4 审计失败场景
- `candidates/r1-test-constants.ts`：新增 `R1TestAuditFailure`

其余候选文件保持 R2.3 语义，仅作为回归集运行；没有部署、没有修改生产、没有启动/重启 DSH 或小鱼、没有运行 R1 真实测试。

## 本地验证

| 项目 | 结果 |
|---|---|
| M1 主测试 | 48/48，exit 0 |
| M1 重复 3 次 | 3 × 48/48，exit 0 |
| M1 isSeeded | 6/6，exit 0 |
| M2 | 6/6，exit 0 |
| M3 | 18/18，exit 0 |
| Lifecycle | 24/24，exit 0 |
| tsc m1m2 / m3 / tests | 3 × exit 0 |
| R2.3 源码 + R2.4 测试反证 | exit 1，首个 R2.4 用例失败 |

证据位于 `evidence/r2.4/`，包括 `M1.txt`、`M1_REPEAT_1..3.txt`、`M1_ISSEEDED.txt`、`M2.txt`、`M3.txt`、`LIFECYCLE.txt`、`TSC_*.txt`、`EXIT_CODES.txt`、`REPEATABILITY.txt`、`R2.3_SOURCE_WITH_R24_TESTS.txt`、`REGRESSION_PROOF_NOTE.txt`。

## 敏感扫描与打包

- 敏感扫描：0 hits；输出 `evidence/r2.4/SECRET_SCAN.txt`
- 包内文本在最终哈希/上传前统一为 LF；备份目录保持修改前原样
- 上传 zip（GitHub 初始提交用）：`D:\iT\r1-m1-m2-m3-review-20261201-r2.4.zip`
- zip 字节：167,636
- zip SHA256：`2F772F6135BD9C0A9039FDD86DB9E1D59891F2C97BC5C31D2D86072EFA900050`
- zip 内文件：60 个（59 个清单文件 + `hashes.txt`），无 `node_modules`
- 说明：该 zip 是 GitHub 初始提交的种子包；上传后为记录 60/60 回读，远端又做了一次 docs 收尾提交，远端最终源码/测试/证据未变
- `hashes.txt`（最终）：9,115 B，SHA256 `1209EE910590BCFD43810820FF42CBFD945E132E6CBDFEB4F519185FA47D8B90`
- 清单行：59 个文件；逐行重算 MD5/SHA256/字节，0 mismatch

## GitHub 交付

- 仓库：`Leon380265/iT-`，分支 `main`
- 临时 workflow commit：`25d5c9384cde7fe66d4f5102af1f5b9de140d0ea`
- R2.4 包提交：`746586c453c984e618c9b7bb939ba16266039b52`
- 删除 workflow commit：`eb04f152d8305d9ec5421bdc26bd099bbb795561`
- 文档收尾/最终 commit：`7e28b956b301d219aa80543310de530548257aed`
- 远端目录：`https://github.com/Leon380265/iT-/tree/7e28b956b301d219aa80543310de530548257aed/forensics/r1-m1-m2-m3-review-20261201-r2.4`
- Raw 基址：`https://raw.githubusercontent.com/Leon380265/iT-/7e28b956b301d219aa80543310de530548257aed/forensics/r1-m1-m2-m3-review-20261201-r2.4/`
- 最终树已删除 `.github/workflows/r24-upload.yml`；R2.3 目录与 commit 未改动

## 远端回读

- 回读文件：60/60
- HTTP 200：60/60
- 字节与 SHA256 全部一致：60/60
- mismatch：0
- error：0
- 明细：`REMOTE_READBACK_R2.4.csv`（含每个文件的 Raw URL）

## 交付边界

- 真实 DSH disposer、真实磁盘满/权限拒绝/阻塞、真实 Agent 生命周期未验证
- 真实审计 sink 每次 `setAuthorization` 都失败时，外部持久化文件最后一行可能仍为 `complete`；当前只保证内存状态与抛出 details 为 `partial_failure`
- 新增 `authorization/audit_failure` 事件尚未登记到 M3 公开 schema
- 安装阶段/初始阶段的审计失败处理属于清理路径之外的最小扩展，已在 `UNRESOLVED_20261202_R2.4.md` 标注可回退
- R2.4 是候选补丁，等待龙娘静态终审；不得声称 R1 真实测试通过

## 停止状态

GitHub 上传与 Raw 回读已完成，按任务边界停止。未部署、未修改生产、未运行真实测试 Agent。