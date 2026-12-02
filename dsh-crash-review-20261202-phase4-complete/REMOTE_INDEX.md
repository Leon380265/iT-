# GitHub 远端索引 / Remote Index

状态：**待上传**。

- 目标仓库：`https://github.com/Leon380265/iT-`
- 目标目录：`dsh-crash-review-20261202-phase4-complete`
- 本地包：`D:\iT\dsh-crash-review-20261202-phase4-complete`
- 固定 commit：待上传后回填
- 逐文件 Raw 回读：待上传后回填

## 上传后必须记录

1. 内容 commit SHA（40 位）。
2. 远端目录树 URL。
3. 逐文件 Raw URL + 本地 SHA256 + 远端 SHA256 + 是否一致。
4. 失败/跳过文件及原因。
5. 元数据 commit SHA（如果更新了本文件/清单）。

> 本文件不参与 `MANIFEST.csv` / `SHA256SUMS.txt` 的本地内容指纹，避免“commit 哈希依赖清单、清单依赖 commit 哈希”的循环。上传完成后由本文件单独记录。
