# 第四阶段远端导航 / REMOTE_INDEX

仓库：`Leon380265/iT-`  
分支：`main`  
目录：`forensics/dsh-crash-review-20261202-phase4`

## 目录入口

- 网页目录：<https://github.com/Leon380265/iT-/tree/main/forensics/dsh-crash-review-20261202-phase4>
- 文件清单：<https://github.com/Leon380265/iT-/blob/main/forensics/dsh-crash-review-20261202-phase4/FILES.md>
- 本地指纹/上传标记：<https://github.com/Leon380265/iT-/blob/main/forensics/dsh-crash-review-20261202-phase4/MANIFEST.csv>

## 五份报告（Raw）

- 五文件审查：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/bridge-five-files-review.md>
- Crashpad 调查：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/crashpad-init-packaging-report.md>
- 观测方案：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/observation-plan-next-crash.md>
- organ/watcher 设计：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/organ-watcher-patch-design.md>
- 部署漂移：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/deployment-drift-three-organs.md>

## 源码/证据（Raw）

- 源码包说明：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/source/README.md>
- 当前 importance-index.js：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/source/bridge-current/importance-index.js>
- 当前 agent-isolation.js：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/source/bridge-current/agent-isolation.js>
- 当前 expression-learning.js：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/source/bridge-current/expression-learning.js>
- 当前 soul.js：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/source/bridge-current/soul.js>
- 直接前 diff（importance）：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/evidence/diff-importance-index.js.txt>
- 直接前 diff（agent-isolation）：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/evidence/diff-agent-isolation.js.txt>
- 直接前 diff（soul）：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/evidence/diff-soul.js.txt>
- 直接前 diff（index）：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/evidence/diff-index.js.txt>
- expression 历史参照 diff：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/evidence/diff-expression-learning-vs-20261122.txt>
- Crashpad debug.log：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/source/crashpad/debug.log>
- host log 脱敏摘录：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/source/crashpad/host-log-redacted-excerpt.txt>
- Crashpad 环境证据：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/evidence/crashpad-env-evidence.json>
- 六开关证据：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/evidence/switches-20261202.json>
- 器官哈希对比：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/evidence/organ-hash-compare.csv>
- 三个独有器官元数据：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/source/organs/install-only-metadata.csv>
- watcher 源码摘录：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/source/watcher/index-settings-watcher-excerpt.js>
- 观测脚本：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/tools/observe-dsh.ps1>
- 事后快照脚本：<https://raw.githubusercontent.com/Leon380265/iT-/main/forensics/dsh-crash-review-20261202-phase4/tools/collect-crash-snapshot.ps1>

## 第三阶段对照

- 第三阶段目录：<https://github.com/Leon380265/iT-/tree/main/forensics/dsh-crash-review-20261202-phase3>
- 第三阶段 `REMOTE_INDEX.md`：<https://raw.githubusercontent.com/Leon380265/iT-/331cdc8c8372f7844a4f20c5503b02f668131e82/forensics/dsh-crash-review-20261202-phase3/REMOTE_INDEX.md>
- 第三阶段 `MANIFEST.csv`：<https://raw.githubusercontent.com/Leon380265/iT-/6fa5fd4dbaa115a6eb3dc5125febb2e32959f584/forensics/dsh-crash-review-20261202-phase3/MANIFEST.csv>

## 说明

- `MANIFEST.csv` 中的 SHA256 是本地原件指纹；上传后以 GitHub Blob/Raw 回读核对。
- 完整 `index.js`、完整 `app.asar/lib/main.js`、宿主入口全文、三个器官 `.ts` 正文、记忆/人格/settings 全文均未上传，原因见 `FILES.md` 与 `source/README.md`。
