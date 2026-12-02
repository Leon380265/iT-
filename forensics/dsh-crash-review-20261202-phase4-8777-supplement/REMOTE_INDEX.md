# GitHub Raw 回读索引：8777 辅助进程生命周期与资源占用调查

- 仓库：`Leon380265/iT-`
- 分支：`main`
- 目录：`forensics/dsh-crash-review-20261202-phase4-8777-supplement`
- 目录页：<https://github.com/Leon380265/iT-/tree/main/forensics/dsh-crash-review-20261202-phase4-8777-supplement>
- 回读时间：2026-12-02T21:11:49+08:00
- 回读方法：对每个文件用 `Invoke-WebRequest` 下载 `raw.githubusercontent.com` 原始内容，逐字节保存，再用 `Get-FileHash -Algorithm SHA256` 与本地文件比对；同时比对本地/远端字节数。
- 总结果：**16/16 文件字节数一致、SHA256 一致**。其中 `SHA256SUMS.txt` 列出的 14 个内容文件全部 `equal=true`；`SHA256SUMS.txt` 与 `MANIFEST.csv` 自身也分别与远端一致。

## 1. 最终提交

| 内容 | 提交 |
|---|---|
| 报告 `8777-lifecycle-and-resource-review.md` | `bd55dd8ff2f1d92f61b6687d54eed527df839db3` |
| 最终 `SHA256SUMS.txt` + `MANIFEST.csv` | `e613c576b3b6284afa0e607ef277183232fa1f0c` |
| 目录最终 HEAD | `e613c576b3b6284afa0e607ef277183232fa1f0c` |

## 2. 逐文件回读

| # | 文件 | Bytes | SHA256（本地=远端） | 最后提交 | Raw URL | 结果 |
|---:|---|---:|---|---|---|---|
| 1 | `8777-lifecycle-and-resource-review.md` | 28,326 | `8E95A6EFE6F30606CC0E287432A92127C77886D8CA64E4FE8A36FE3B2EC49C51` | `bd55dd8ff2f1d92f61b6687d54eed527df839db3` | <https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4-8777-supplement/8777-lifecycle-and-resource-review.md> | equal |
| 2 | `SECURITY_SCAN.txt` | 1,089 | `BC792C5EE1CFF0678A1AF3813470852DBA2029BB62F60A29BB1F7BC2D96A0F03` | `18e7563c80679a25709cf262564783966a5e1623`（内容未再变更） | <https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4-8777-supplement/SECURITY_SCAN.txt> | equal |
| 3 | `evidence/01-index-spawn-context.txt` | 3,713 | `DFD212F6B45C7DE8AD61BF3E9435AC6ED7CA088F3DDF77B388D02F2FAB0CC125` | `6393be5d27c71279cc8facc64e03b5227604a5d7` | <https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4-8777-supplement/evidence/01-index-spawn-context.txt> | equal |
| 4 | `evidence/02-local-model-server-boundary.txt` | 4,984 | `25097C5186A5F6CE4E4CAF7CE4868978F70B3149EC29789D0CCAE8EB57E06517` | `6393be5d27c71279cc8facc64e03b5227604a5d7` | <https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4-8777-supplement/evidence/02-local-model-server-boundary.txt> | equal |
| 5 | `evidence/03-tool-broker-reverse-only.txt` | 2,216 | `15BDC43E1CBFC041A6ABB302823D50C4829A9369A3D9C9880C70781E91BF50EB` | `6393be5d27c71279cc8facc64e03b5227604a5d7` | <https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4-8777-supplement/evidence/03-tool-broker-reverse-only.txt> | equal |
| 6 | `evidence/04-launcher-8777-lifecycle.txt` | 2,755 | `EFC6491BB019A4051F4F6A5466C9891B1B84989915438E27B479E3DCA54893FE` | `6393be5d27c71279cc8facc64e03b5227604a5d7` | <https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4-8777-supplement/evidence/04-launcher-8777-lifecycle.txt> | equal |
| 7 | `evidence/05-routing-and-necessity.txt` | 7,871 | `902830E6D45AFDE4643B269E426E62A44B896039C870EFF4F66F651D22E6694D` | `59a18252741ce2e4f1ba16a1a35b02012ea81357` | <https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4-8777-supplement/evidence/05-routing-and-necessity.txt> | equal |
| 8 | `evidence/06-observation-process-timeline.csv` | 557 | `D1D3AAED9E6CB51C58F5AA462C6FCE3F9356129DDFCE90A45FE7E6F7415D7915` | `59a18252741ce2e4f1ba16a1a35b02012ea81357` | <https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4-8777-supplement/evidence/06-observation-process-timeline.csv> | equal |
| 9 | `evidence/07-bridge-gateway-starts.csv` | 916 | `F6F131539C2DF2A824EEE57F8F3620D7948B36268FECC64E62188E3433BA39E3` | `59a18252741ce2e4f1ba16a1a35b02012ea81357` | <https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4-8777-supplement/evidence/07-bridge-gateway-starts.csv> | equal |
| 10 | `evidence/08-launcher-8777-cleanups.csv` | 15,700 | `251C0351A1F3F6ADA9679E704E0FFC21BDB99524CC3BF0D98BA9C0FAA8CB2E5D` | `72df3c1b1249cf406452527125b9919f070ba1b8` | <https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4-8777-supplement/evidence/08-launcher-8777-cleanups.csv> | equal |
| 11 | `evidence/09-local-ai-log-window.csv` | 713 | `36A1B8699BD69D89B23A5ECA1644A9A6129007A9E1F0470924A792A34B6FAE81` | `59a18252741ce2e4f1ba16a1a35b02012ea81357` | <https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4-8777-supplement/evidence/09-local-ai-log-window.csv> | equal |
| 12 | `evidence/10-current-state.txt` | 435 | `5C551FFA7ED4D438B4F491B0DB8407347B7D81F32FD65C0E52C964252EC81935` | `564c384f706b8edf46265a067d6bf1afdbd5b3ed` | <https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4-8777-supplement/evidence/10-current-state.txt> | equal |
| 13 | `evidence/11-source-hashes.csv` | 3,844 | `171D0A802586FDAA379D116880BD6B1C055EF775BB1C93472B453A4462CF0FCD` | `6393be5d27c71279cc8facc64e03b5227604a5d7` | <https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4-8777-supplement/evidence/11-source-hashes.csv> | equal |
| 14 | `evidence/12-recursive-import-scan.txt` | 391 | `DBF607B639BE41B85A3113A1E8DEB4C1A317207C985656760FD08CDE54BE1BE7` | `6393be5d27c71279cc8facc64e03b5227604a5d7` | <https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4-8777-supplement/evidence/12-recursive-import-scan.txt> | equal |
| 15 | `SHA256SUMS.txt` | 1,435 | `16D007611B27EC7C2B709ABEB4150F55F223C1FE588F27E0BA13F6C1C92BCAB0` | `e613c576b3b6284afa0e607ef277183232fa1f0c` | <https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4-8777-supplement/SHA256SUMS.txt> | equal |
| 16 | `MANIFEST.csv` | 1,595 | `CF002F9FFE0B75161700E4E87F66C68C4E2519B56612278E7AE72610CA03EAAD` | `e613c576b3b6284afa0e607ef277183232fa1f0c` | <https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4-8777-supplement/MANIFEST.csv> | equal |

## 3. 提交链（按上传批次）

1. `7708bdacdac6da90f8d8ec89d9feb834ccb96334` — 初次 `10-current-state`（含多余尾换行，已弃用）
2. `0f6bca6a4b747579eace2fd02dc767bd7a671886` — `10-current-state` 去尾换行（旧时间戳）
3. `564c384f706b8edf46265a067d6bf1afdbd5b3ed` — `10-current-state` 最终快照
4. `6393be5d27c71279cc8facc64e03b5227604a5d7` — `01/02/03/04/11/12`
5. `59a18252741ce2e4f1ba16a1a35b02012ea81357` — `05/06/07/09`
6. `18e7563c80679a25709cf262564783966a5e1623` — 旧版 `SECURITY_SCAN`/`SHA256SUMS`/`MANIFEST`
7. `72df3c1b1249cf406452527125b9919f070ba1b8` — `08-launcher-8777-cleanups.csv`（65 行）
8. `bd55dd8ff2f1d92f61b6687d54eed527df839db3` — 最终报告
9. `e613c576b3b6284afa0e607ef277183232fa1f0c` — 最终 `SHA256SUMS`/`MANIFEST`

## 4. 边界说明

- `build-evidence.ps1` 是本地复现脚本，**未上传**，也不在 `SHA256SUMS.txt`/`MANIFEST.csv` 中。
- `REMOTE_INDEX.md`（本文件）是交付索引，**不参与** `SHA256SUMS.txt` 的自校验，避免自引用循环。
- 本索引只证明“GitHub Raw 内容与本地文件逐字节一致”，不改变任何生产文件、不启动任何进程。
