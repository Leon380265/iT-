# R2.6 交付回执（2026-12-02）

## 结论

R2.6 独立候选包已完成离线实现、测试、回归、diff、指纹、敏感扫描、GitHub 独立目录上传与逐文件 Raw 回读。当前状态为“等待龙娘静态终审”，不是生产补丁，不是 R1 真实测试通过。

## 基线

- 基线：R2.5 最终文档 commit `52239a63c4e127e64e8499f987096d1a93524795`
- 本地包：`D:\iT\r1-m1-m2-m3-review-20261201-r2.6`
- R2.3/R2.4/R2.5 本地包、zip、远端目录均未覆盖。

## 远端

- 仓库：`Leon380265/iT-`
- 分支：`main`
- 独立目录：`forensics/r1-m1-m2-m3-review-20261201-r2.6`
- 包数据 commit：`d9e497c2e49df221201933f5ea8574ef713298f8`
- Raw 基址：
  `https://raw.githubusercontent.com/Leon380265/iT-/d9e497c2e49df221201933f5ea8574ef713298f8/forensics/r1-m1-m2-m3-review-20261201-r2.6/`

## 回读

- 逐文件 Raw 回读：134/134 `match=True`，HTTP 200，curl exit 0，本地与远端字节数、SHA256 全部一致。
- 回读明细：`REMOTE_READBACK_R2.6.csv`，134 行数据，51,357 B，SHA256 `5AF78487A4ECFD40D757D2FF6E871FABAAC8AFB05E446AC255CFCD2238F10170`。
- 远端 commit 文件分页统计：第 1 页 100 个、第 2 页 34 个，合计 134 个文件，无多余。
- manifest：`hashes.txt` 133 行数据 + `hashes.txt` 自身 = 134；manifest 每行 MD5/SHA256/字节/行数已本地复核，0 不一致。

## 本地 zip

- `D:\iT\r1-m1-m2-m3-review-20261201-r2.6.zip`
- 416,890 B，SHA256 `343C37E447F11F7DFE9BBEE7750EDC0A94B223357F2C97394050ACB2285E0838`
- 134 个 entry，不含 `tooling/node_modules`，不含回执/回读/最终扫描。
- CDN：`https://aka.doubaocdn.com/s/N7BUnFJJix`

## 关键修正

1. 任意异常对象的安全格式化：`safeErrorDescriptor()` / `safeErrorText()`，不可读返回 `<unreadable error>`；格式化失败独立记为 `<phase>-format`，原始审计失败保留。
2. `sourceVerifier` 抛异常时 Guard fail-closed：先写粘性 `state.violation`，再审计 `authorization/table_violation`，返回 denial；后续调用继续拒绝。
3. 安装阶段 `audit.record()`：`strictInstallAudit()` 处理同步异常与 thenable rejection；identity/source-check 在资源安装前 await；install 失败按 listener -> guard -> restriction 回滚。

## 回归

- M1：71/71，exit 0，JSON `cases:71`。
- M1 重复 1/2/3：均同 SHA256 `1C9CD63079A4649770423008A3A876539C281DE6DE9D449A7AC3ECC066247A7B`。
- M1 strict unhandled rejection：exit 0，同 SHA。
- isSeeded 6/6；M2 6/6；M3 18/18；Lifecycle 24/24。
- tsc 三套 `EXITCODE=0`；运行时退出码 12 项全 0。

## 敏感扫描

- 初次扫描：133 个文本文件，0 hits（`evidence/r2.6/SECRET_SCAN.txt`）。
- 最终扫描：覆盖 R2.6 包 134 个文件 + 回读 CSV + 本回执；结果见 `evidence/r2.6/SECRET_SCAN_FINAL.txt`。

## 文档提交

- 本回执、`REMOTE_READBACK_R2.6.csv`、`SECRET_SCAN_FINAL.txt` 由同一个后续提交上传；该提交 SHA 见 `main` 分支提交历史。
- 包数据 commit `d9e497c2e49df221201933f5ea8574ef713298f8` 不包含本回执、回读 CSV、最终扫描，避免自引用。

## 未声称

- 未运行真实 DSH / 真实 Agent / 真实工具 / 真实记忆插件。
- 未验证真实审计 sink 的磁盘、权限、网络、进程失败模式。
- 未获龙娘静态终审通过。
- 不能称为生产补丁，不能声称 R1 真实授权测试通过。