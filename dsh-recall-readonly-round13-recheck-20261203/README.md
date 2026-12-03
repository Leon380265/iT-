# 第十三阶段：第十二阶段审查包独立复核（Round 13 Recheck）

- 阶段性质：只读取证、独立复核、离线测试、证据整理；不部署、不回滚、不启停服务、不修改生产文件/候选/settings/ACL/记忆数据。
- 审查主机：`SK-20260803JBVI`，Windows 本机；宿主本地时区 `China Standard Time`（UTC+8）。
- 审查时间：2026-12-03。
- 本机目录：`D:\iT\dsh-recall-readonly-round13-recheck-20261203`
- 复核对象：`D:\iT\dsh-recall-readonly-round12-review-20261203`
- 固定对照：GitHub `Leon380265/iT-`、`main`、`d85e2140e05a7f1541a9881db6415fb772dde32e`
- 生产插件：`D:\iT\dsh-im-bridge`
- 生产配置：`D:\iT\dsh-home\im-bridge\settings.json`（仅核对哈希，未读正文、未修改）

## 核心结论

| 项目 | 结论 | 说明 |
|---|---|---|
| 第十二阶段官方包完整性 | **PASS** | 本机官方 38 文件与 GitHub 固定 HEAD `d85e214...` 逐文件字节、SHA256 一致；missing=0、extra=0、hash mismatch=0 |
| 第十二阶段原 A 项：第十一阶段材料完整性 | **FAIL（维持）** | 第十一阶段固定 commit `ac9ef2d...` 仍缺 `SERVICE_STATE.md`、`RAW_READBACK.csv`；第十二阶段新包不能补写历史 |
| B. 三文件候选源码 | **PASS（静态/离线，维持）** | 候选哈希一致；103/103×3 轮、R7 8/8、认证包装器单元 6/6；真实宿主认证仍 NOT VERIFIED |
| C. 部署/回滚脚本 | **FAIL（维持）** | 仍为直接 `Copy-Item`，无原子替换、无事务日志、无断电恢复；回滚不接受部分部署 |
| D. ACL 风险 | **FAIL（维持）** | `D:\` 的 `Authenticated Users` `Modify` 仍继承到三份生产文件；最小权限方案未实施 |
| E. 进入部署审批条件 | **NO（维持）** | A/C/D 未通过，真实宿主 `connection.requestRejection` 未验证 |

**一句话结论：** 第十二阶段审查包本身是完整、可复现的；复核没有推翻其 A FAIL / B PASS（静态/离线）/ C FAIL / D FAIL / E NO 结论，也没有关闭任何部署阻塞项。

## 本阶段做了什么

1. 核对第十二阶段本机目录、官方 38 文件、`tests\raw_tmp` 37 个临时文件。
2. 用 GitHub tree、blob SHA、文件 SHA256、字节数做 38/38 逐文件对照。
3. 复算 `SHA256SUMS.txt`、`FILE_MANIFEST.csv`、`RAW_READBACK.csv`，并从 GitHub Raw 重新下载 37 个内容文件。
4. 在隔离测试环境重跑 103 项离线测试 3 轮，并重跑 R7 八条精确换装矩阵。
5. 从候选 `index.js:9099` 提取 `rejectFeatureRequest()`，用假 `ctx`/`req`/`res` 做 6 条包装器单元模拟。
6. 复核 `DEPLOY.ps1` / `ROLLBACK.ps1` 的替换方式、事务能力、回滚门控。
7. 重新采集 ACL、生产/候选/启动器哈希、当前服务状态与 DSH asar 静态行号。
8. 生成报告、证据、SHA256SUMS、FILE_MANIFEST、RAW_READBACK，上传 GitHub 后逐文件 Raw 回读。

## 目录结构（分组）

```text
dsh-recall-readonly-round13-recheck-20261203/
├─ .gitattributes
├─ README.md
├─ FILE_MANIFEST.csv
├─ SHA256SUMS.txt
├─ RAW_READBACK.csv
├─ reports/
│  ├─ ROUND12_INTEGRITY_AUDIT.md
│  ├─ A_E_RECHECK.md
│  ├─ INDEPENDENT_TEST_RECHECK.md
│  ├─ DEPLOYMENT_BLOCKERS_RECHECK.md
│  └─ SERVICE_STATE.md
├─ evidence/
│  ├─ 服务/指纹/ACL：SERVICE_STATE_RAW.txt、PRODUCTION_CANDIDATE_FINGERPRINTS.csv、
│  │  POST_RECHECK_FINGERPRINTS.csv、NO_PRODUCTION_CHANGE.csv、LAUNCHER_FINGERPRINTS.csv、
│  │  LAUNCHER_UNCHANGED.csv、ACL_RAW.txt
│  ├─ 第十二阶段完整性：ROUND12_LOCAL_INVENTORY.txt、ROUND12_GITHUB_TREE_VS_LOCAL.csv、
│  │  ROUND12_SHA256SUMS_VERIFY.csv、ROUND12_FILE_MANIFEST_VERIFY.csv、
│  │  ROUND12_RAW_READBACK_RECHECK.csv、ROUND12_RAW_REDOWNLOAD_RECHECK.csv、
│  │  ROUND12_RAW_TMP_VS_OFFICIAL.csv、ROUND12_KEY_HASHES.csv、
│  │  ROUND12_COMMIT_TREE_COUNTS.txt
│  ├─ 源码/脚本/宿主：SOURCE_INTERFACE_RECHECK.txt、DSH_HOST_ASAR_RECHECK.txt、
│  │  SCRIPT_STATIC_RECHECK.txt
│  ├─ 测试证据：ROUND13_OFFLINE_103_RUNS.txt、ROUND13_RESULTS_run1..3.json/csv、
│  │  ROUND13_R7_MATRIX.json/csv/err.txt、ROUND13_AUTH_WRAPPER_UNIT.json/err.txt
│  └─ 安全扫描：SECURITY_SCAN.txt
├─ tests/
│  ├─ explicit_outfit_matrix.mjs
│  └─ auth_wrapper_unit.mjs
└─ （本机临时目录 raw_tmp/ 不进入官方清单，不上传）
```

完整文件名、字节与 SHA256 以 `FILE_MANIFEST.csv` 为准；`RAW_READBACK.csv` 记录 GitHub 上传后的逐文件 Raw 回读结果。

## 关键事实

| 事实 | 值 |
|---|---|
| 第十二阶段官方文件 | 38 |
| 本机目录全部文件 | 75（含 `tests\raw_tmp` 37 个临时 Raw） |
| GitHub `d85e214...` 目录文件 | 38 |
| 38 文件字节/SHA256 不一致 | 0 |
| `SHA256SUMS.txt` | 35/35 通过 |
| `FILE_MANIFEST.csv` | 36/36 通过 |
| `RAW_READBACK.csv` | 37/37 行内自洽 |
| Raw 重新下载 | 37/37 HTTP 200 + 哈希一致 |
| 103 项离线测试 | 3 轮 103/103 |
| R7 八条矩阵 | 8/8 |
| 认证包装器单元 | 6/6 |
| 生产三文件 | 哈希仍为部署前基线 |
| 当前 DSH | 未运行；55003/54998/19483 无监听 |
| 当前 8787 | 未监听 |
| 一键启动入口 | `启动iT.vbs`、`launcher.ps1` 哈希已记录，本阶段未修改 |

## 固定基线

- 第十一阶段固定审查 commit：`ac9ef2dde2f287d9b9dbcea66eae02bbd5a2760a`
- 第十一阶段内容提交：`3cb1fb665201eccc81a77e6b2b68c3269e9f29ee`
- 第十二阶段内容提交：`211a1faf539371a4d559016791bd475e7de041c8`
- 第十二阶段最终 HEAD：`d85e2140e05a7f1541a9881db6415fb772dde32e`
- 第十二阶段目录 URL：`https://github.com/Leon380265/iT-/tree/d85e2140e05a7f1541a9881db6415fb772dde32e/dsh-recall-readonly-round12-review-20261203`

## 结论边界

- 本阶段不授权部署；即使 B 的静态/离线证据通过，也不能替代龙娘独立复核。
- 本阶段不修改生产文件、候选源码、settings、ACL、记忆数据、生产配置或一键启动入口。
- 本阶段不执行 `DEPLOY.ps1` / `ROLLBACK.ps1`，不启动/停止 DSH、launcher、8787 或其他服务。
- 真实宿主认证未验证；当前 DSH 未运行，无法在不启停服务的前提下做真实请求验证。
- `tests\raw_tmp` 为本机临时 Raw 下载目录，不属于官方交付文件，也不应上传 GitHub。
