# ROUND12_INTEGRITY_AUDIT（第十二阶段审查包完整性复核）

## 0. 复核对象与边界

- 复核对象：`D:\iT\dsh-recall-readonly-round12-review-20261203`
- 对照基准：GitHub `Leon380265/iT-`、`main`、固定 HEAD `d85e2140e05a7f1541a9881db6415fb772dde32e`
- 对照目录：`dsh-recall-readonly-round12-review-20261203`
- 方式：只读目录、文件哈希、Git tree、GitHub Raw；未修改第十二阶段任何文件，未改生产文件、候选源码、settings、ACL 或记忆数据。
- 本阶段不复用第十一阶段 `ac9ef2d...` 候选作为“第十二阶段本机材料”；三份候选仅按固定哈希做独立核验。

## 1. 目录存在性与文件计数

| 项目 | 结果 | 说明 |
|---|---:|---|
| 第十二阶段目录存在 | 是 | `D:\iT\dsh-recall-readonly-round12-review-20261203` |
| 目录内全部文件 | 75 | 含临时 Raw 下载副本 |
| 官方交付文件（排除 `tests\raw_tmp`） | **38** | 与 GitHub `d85e214...` 目录一致 |
| `tests\raw_tmp` 临时文件 | 37 | 不属于官方 38 文件清单 |
| 分类计数 | root 5；reports 8；diffs 3；tests 4；evidence 18 | 合计 38 |

`tests\raw_tmp` 的 37 个文件已逐文件与同路径官方文件比对：字节和 SHA256 **37/37 一致**。它是第十二阶段执行 Raw 回读时的临时下载目录，不是额外交付物，也不代表混用了其他版本。

## 2. 本机 38 文件 vs GitHub 固定 HEAD

逐文件比较 GitHub tree 中的 38 个 blob 与本机同路径文件：

| 指标 | 结果 |
|---|---:|
| GitHub 文件数 | 38 |
| 本机官方文件数 | 38 |
| 缺失 | 0 |
| 多余（相对 GitHub 官方清单） | 0 |
| 字节不一致 | 0 |
| SHA256 不一致 | 0 |

逐文件证据：`evidence/ROUND12_GITHUB_TREE_VS_LOCAL.csv`，38 行全部 `bytes_match=TRUE`、`hash_match=TRUE`。

## 3. 提交与目录数量

| Commit | 角色 | 目录文件数 | 说明 |
|---|---|---:|---|
| `211a1faf539371a4d559016791bd475e7de041c8` | 第十二阶段内容提交 | 37 | 主体 37 文件；父提交为 `ac9ef2d...` |
| `d85e2140e05a7f1541a9881db6415fb772dde32e` | 第十二阶段最终 HEAD | 38 | 仅新增 `RAW_READBACK.csv`，父提交为 `211a1fa...` |

证据：`evidence/ROUND12_COMMIT_TREE_COUNTS.txt`。

## 4. 哈希清单与文件清单自校验

| 清单 | 行数 | 失败 | 结论 |
|---|---:|---:|---|
| `SHA256SUMS.txt` | 35 | 0 | 35/35 哈希匹配 |
| `FILE_MANIFEST.csv` | 36 | 0 | 36/36 字节与 SHA256 匹配 |
| `RAW_READBACK.csv` | 37 | 0 | 37/37 行内自洽（本地 = Raw 记录值） |

说明：三份清单按“自排除”设计。`SHA256SUMS.txt` 不含 `FILE_MANIFEST.csv`、`RAW_READBACK.csv` 和自身；`FILE_MANIFEST.csv` 不含自身和 `RAW_READBACK.csv`；`RAW_READBACK.csv` 不含自身。该自排除不构成缺件，但需要在使用时明确。

证据：

- `evidence/ROUND12_SHA256SUMS_VERIFY.csv`
- `evidence/ROUND12_FILE_MANIFEST_VERIFY.csv`
- `evidence/ROUND12_RAW_READBACK_RECHECK.csv`

## 5. GitHub Raw 重新下载复核

对 `RAW_READBACK.csv` 中 37 个 URL 逐项重新下载：

| 指标 | 结果 |
|---|---:|
| HTTP 200 | 37/37 |
| 下载字节与本地一致 | 37/37 |
| 下载 SHA256 与本地一致 | 37/37 |
| 失败 | 0 |

另对最终 `d85e214...` 下的 `RAW_READBACK.csv` 单独 Raw 回读：

| 文件 | HTTP | 字节 | SHA256 | 结果 |
|---|---:|---:|---|---|
| `RAW_READBACK.csv` | 200 | 12,641 | `DD42097EE23C773A3A700C00317C39F1EDA5D4AA97FC2A44A413DD644010A123` | 与本地一致 |

证据：`evidence/ROUND12_RAW_REDOWNLOAD_RECHECK.csv`。

## 6. 关键文件哈希

| 文件 | 字节 | SHA256 |
|---|---:|---|
| `README.md` | 5,781 | `E54C2422D04ED77E4861AC5B8544993CA9EC39AAA922DEE1726304D3B99747FF` |
| `RAW_READBACK.csv` | 12,641 | `DD42097EE23C773A3A700C00317C39F1EDA5D4AA97FC2A44A413DD644010A123` |
| `SHA256SUMS.txt` | 3,428 | `0A328FCB3AF9CD3845404ABD7B9FB4716CBD884F8CABAC50C872D0F5DE246B96` |
| `FILE_MANIFEST.csv` | 3,740 | `9D30A08019D28A0D4AEB344CCAE42A6DAFE0185942F2B10A2EA6F11FDEF23FC5` |
| `reports/SOURCE_INTERFACE_AUDIT.md` | 10,068 | `501328726627DD821CB1CFC495D2B94C4CB35C72EC9CD3EF83905A73457EA06A` |
| `reports/SERVICE_STATE.md` | 1,900 | `93F46A60694665BF355725573C4072DD99BBC9E8D5269C70547E9BB300ABDE32` |

完整表：`evidence/ROUND12_KEY_HASHES.csv`。

## 7. 发现

| ID | 级别 | 发现 | 影响 |
|---|---|---|---|
| R12-DOC-01 | 低 | `README.md` 的目录结构树未列出根目录 `.gitattributes`，但 38 文件清单和 GitHub tree 均包含它 | 仅为文档展示瑕疵；不影响文件完整性、哈希或 Raw 回读，不建议为此改动已固定的第十二阶段包 |
| R12-DOC-02 | 信息 | `tests\raw_tmp` 有 37 个临时 Raw 副本，导致“目录全部文件”为 75，而官方交付为 38 | 不影响官方完整性；后续复核不得把 `raw_tmp` 当成交付文件或混入 GitHub 清单 |

## 8. 结论

**第十二阶段官方审查包完整性：PASS。**

- 官方 38 文件与固定 HEAD `d85e214...` 逐文件字节、SHA256 一致；
- 三份清单自校验通过；
- 37 个 Raw 下载可重复验证；
- `tests\raw_tmp` 37 个临时文件与官方同源，但不属于交付清单，已明确隔离。

本项 PASS 只回答“第十二阶段材料是否完整、是否与固定 HEAD 一致”，不改变第十二阶段原结论中的 A（第十一阶段材料完整性）FAIL，也不改变 C/D/E 的失败或未验证状态。
