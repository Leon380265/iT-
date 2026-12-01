# R2.5 验证状态（2026-12-02）

## 1. 已离线验证

| 项目 | 状态 | 原始输出 | 退出码 |
|---|---|---|---|
| M1 主测试 | 59/59 `CASE PASS` | `evidence/r2.5/M1.txt` | 0 |
| M1 重复 1 | 与主 M1 同 SHA256 | `M1_REPEAT_1.txt` | 0 |
| M1 重复 2 | 与主 M1 同 SHA256 | `M1_REPEAT_2.txt` | 0 |
| M1 重复 3 | 与主 M1 同 SHA256 | `M1_REPEAT_3.txt` | 0 |
| M1 isSeeded | 6/6 | `M1_ISSEEDED.txt` | 0 |
| M2 | 6/6 | `M2.txt` | 0 |
| M3 | 18/18 | `M3.txt` | 0 |
| Lifecycle | 24/24 | `LIFECYCLE.txt` | 0 |
| tsc m1m2 | 无诊断 | `TSC_M1M2.txt` | 0 |
| tsc m3 | 无诊断 | `TSC_M3.txt` | 0 |
| tsc tests | 无诊断 | `TSC_TESTS.txt` | 0 |

`EXIT_CODES_RUNTIME.txt` 记录 11 项运行时检查全部为 0。

## 2. 输出指纹

| 文件 | bytes | SHA256 |
|---|---:|---|
| `M1.txt` / `M1_REPEAT_1/2/3.txt` | 3,230 | `B1A16CA2DE2386EA4DC2EB28E42FF78FAE5EE2A23BDAC195D8321E70682D1A26` |
| `M1_ISSEEDED.txt` | 321 | `B26D0F1EC1F03924E61BC298F3138A2A357C8C6134ED5FD7870D57D0C20FC543` |
| `M2.txt` | 314 | `B7D39A8347258678ABDBC0DE1EA53ABCBCF21B320E31DDCAD1F5C3A005B069E0` |
| `M3.txt` | 766 | `640CA729D1486EF78B46DC3CB8B2A6BC015A71A6332405A825F4A5B56397D2BD` |
| `LIFECYCLE.txt` | 6,352 | `4C24FC07C5C31AB9A64C192C9C038DA50A7E2CF024C9F9F3CABA83F285B1EB62` |
| `TSC_M1M2.txt` / `TSC_M3.txt` / `TSC_TESTS.txt` | 11 | `A04BCC6E545E25FD15533F009729724B8C6F0ECD8C8CCB36F3621A6540BE68FA` |
| `EXIT_CODES_RUNTIME.txt` | 115 | `ACA18BD3B532793A5F2579B2209BFFACD8F139BE3F59439E846EF6F12A092278` |

`TSC_*.txt` 只有 `EXITCODE=0`，无诊断文本；这不是“tsc 有输出被截断”，而是该次编译没有产生诊断。

## 3. 测试计数

- M1 实际 `CASE PASS` 行：59。
- JSON：`{"ok":true,"cases":59,"note":"fake tools only; no real agent, tool, or memory call"}`。
- 既有 R2.4 用例：47 个（R2.4 evidence 实际 47 行；R2.4 README/JSON 的 48 是旧计数，R2.4 未被修改）。
- R2.5 新增：12 个。
- 合计：47 + 12 = 59。

## 4. 未验证

- 真实 DSH 运行、真实 Agent、真实工具/记忆插件。
- 真实审计 sink 的磁盘满、权限拒绝、序列化失败。
- 真实 `tools/change` 事件的同步/异步宿主行为。
- 真实生产 TypeScript 编译（只跑了候选 `tooling` 的 3 个 tsconfig）。

## 5. GitHub 上传状态

- 仓库：`Leon380265/iT-`，分支 `main`
- R2.5 包提交：`1c759d32f75320032649bfa67af06f0d0ed8ff08`
- 父提交：`7e28b956b301d219aa80543310de530548257aed`
- 远端目录：`forensics/r1-m1-m2-m3-review-20261201-r2.5`
- 种子 zip：`D:\iT\r1-m1-m2-m3-review-20261201-r2.5.zip`，296,100 B，SHA256 `A2964C14CD4521A76DF885143C59615639C4E376E771D455F316F78BC5C5EDD3`
- 上传方式：临时分支 `r25-seed-1` 上的 one-shot workflow；workflow 只存在于临时分支，main 不含 workflow 文件。
- 最终文档提交与 Raw 回读：见本地 `DELIVERY_RECEIPT_R2.5.md` 与 `REMOTE_READBACK_R2.5.csv`。

## 6. 结论

离线层面：R2.5 的 12 个新增用例、59 个 M1 用例、M1 isSeeded、M2、M3、Lifecycle 和 3 个 tsc 检查均 exit 0。  
但不能把离线 exit 0 等同于真实 DSH 通过；本包等待龙娘静态终审。
