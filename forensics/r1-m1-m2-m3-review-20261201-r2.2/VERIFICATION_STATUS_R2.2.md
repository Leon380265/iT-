# R2.2 验证状态

生成时间：2026-12-02（UTC+9）

## 已完成

| 项目 | 状态 | 证据 |
|---|---|---|
| R2.1 基线 5 文件备份与逐字节核对 | 完成 | `BASELINE_R2.1_FILES.csv`，5/5 `backup_match=True` |
| Lifecycle owner 状态机与注册窗口关闭 | 完成（fake/离线） | `candidates/r1-test-harness-lifecycle.ts`、`diff-v5/r1-test-harness-lifecycle.patch` |
| M1 资源级回滚状态 | 完成（fake/离线） | `candidates/m1-test-tool-allowlist.ts`、`diff-v5/m1-test-tool-allowlist.patch` |
| M1 主测试 | 24/24，exit 0 | `evidence/r2.2/M1.txt` |
| M1 isSeeded | 6/6，exit 0 | `evidence/r2.2/M1_ISSEEDED.txt` |
| M2 | 6/6，exit 0 | `evidence/r2.2/M2.txt` |
| M3 | 18/18，exit 0 | `evidence/r2.2/M3.txt` |
| Lifecycle | 24/24，exit 0 | `evidence/r2.2/LIFECYCLE.txt` |
| TypeScript m1m2 | exit 0，无输出 | `evidence/r2.2/TSC_M1M2.txt`（空）、`EXIT_CODES.txt` |
| TypeScript m3 | exit 0，无输出 | `evidence/r2.2/TSC_M3.txt`（空）、`EXIT_CODES.txt` |
| TypeScript tests | exit 0，无输出 | `evidence/r2.2/TSC_TESTS.txt`（空）、`EXIT_CODES.txt` |
| 静态代码审查 | 完成 | `REVISION_20261202_R2.2.md` 第 4 节、`REVIEW_CHECKLIST_R2.2.md` |
| GitHub 上传与 Raw 回读 | 待执行/以上传回执为准 | `DELIVERY_RECEIPT_R2.2.md` |

## 未完成/未验证

| 项目 | 状态 | 说明 |
|---|---|---|
| 真实 DSH 运行 | 未验证 | 未启动 DSH/agent，未调用真实工具 |
| 真实 disposer 语义 | 未验证 | 真实 restrict/guard/on disposer 的同步性、幂等性、资源覆盖未知 |
| 真实异步 disposer | 未验证 | 当前 M1 按同步 disposer 处理；返回 Promise 的语义未在真实 API 确认 |
| 生产环境 | 未修改 | 只改 `D:\iT` 工作包 |
| R1 专项整体 | 未重跑 | R2.2 不替代 R1 |

## 结论

- **离线测试通过**：是（5 个测试套件，78 个用例）。
- **静态代码审查完成**：是（见修订说明第 4 节）。
- **GitHub 上传及回读完成**：由 `DELIVERY_RECEIPT_R2.2.md` 和 `REMOTE_READBACK_R2.2.csv` 记录。
- **真实 DSH 尚未验证**：是。
- **生产环境尚未修改**：是。
- **真实工具调用尚未执行**：是。
