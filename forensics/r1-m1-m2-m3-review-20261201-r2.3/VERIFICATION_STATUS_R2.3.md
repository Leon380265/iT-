# R2.3 验证状态

生成：2026-12-02
基线：R2.2 `bf4d0213fec1a62040577fd4ee57f2c4f4c07f34`

| 检查项 | 状态 | 证据 |
|---|---|---|
| 修改前 3 文件备份与逐字节验证 | 完成 | `BACKUP_BEFORE_EDIT_R2.3.csv`，3/3 `byte_verify=OK` |
| 修正 A：安装即 Active=true | 完成（fake/离线） | `candidates/m1-test-tool-allowlist.ts`；6 个副作用/非函数用例 |
| 修正 A：失败/未知保持 Active=true | 完成（fake/离线） | 36/36 M1 测试 |
| 修正 B：同步 disposer | 完成（fake/离线） | R2.2 24 例 + R2.3 同步用例 |
| 修正 B：异步 resolve 成功 | 完成（fake/离线） | `r23_async_dispose_success` |
| 修正 B：异步 reject 继续清理 | 完成（fake/离线） | `r23_async_reject_continues_cleanup` |
| 修正 B：异步显式失败 | 完成（fake/离线） | `r23_async_explicit_failure` |
| 修正 B：异步 pending 保持 disposing/Active | 完成（fake/离线） | `r23_async_pending_keeps_disposing_active` |
| 修正 B：安装失败 rollback 异步路径 | 完成（fake/离线） | `r23_async_rollback` |
| 修正 B：重复 dispose 不重复释放 | 完成（fake/离线） | `r23_async_dispose_not_repeated` |
| DSH 公开类型/源码证据 | 完成（静态核对） | `DSH_DISPOSER_EVIDENCE_R2.3.md` |
| M1 主测试 | 36/36，exit 0 | `evidence/r2.3/M1.txt` |
| M1 isSeeded | 6/6，exit 0 | `evidence/r2.3/M1_ISSEEDED.txt` |
| M2 | 6/6，exit 0 | `evidence/r2.3/M2.txt` |
| M3 | 18/18，exit 0 | `evidence/r2.3/M3.txt` |
| Lifecycle | 24/24，exit 0 | `evidence/r2.3/LIFECYCLE.txt` |
| TypeScript m1m2 | exit 0，无输出 | `evidence/r2.3/TSC_M1M2.txt`（空）、`EXIT_CODES.txt` |
| TypeScript m3 | exit 0，无输出 | `evidence/r2.3/TSC_M3.txt`（空）、`EXIT_CODES.txt` |
| TypeScript tests | exit 0，无输出 | `evidence/r2.3/TSC_TESTS.txt`（空）、`EXIT_CODES.txt` |
| 静态代码审查 | 完成 | `REVISION_20261202_R2.3.md` 第 6 节、`REVIEW_CHECKLIST_R2.3.md` |
| 真实 DSH/真实 agent 运行 | 未执行 | 本轮边界明确禁止 |
| GitHub 上传与 Raw 回读 | 完成 | 独立目录已上传；61/61 Raw 回读 OK，见 `DELIVERY_RECEIPT_R2.3.md`；最终树无临时 workflow |

## 结论

- 离线/fake 层面：修正 A/B 的实现与测试通过。
- 真实 DSH 层面：未验证；不能用本包声称真实 disposer 同步/异步行为或真实 listener 清理。
- 生产层面：未修改、未部署。
