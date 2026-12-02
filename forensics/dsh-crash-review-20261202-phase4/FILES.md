# 第四阶段审查包文件清单

远端目录：`forensics/dsh-crash-review-20261202-phase4`

## 报告

| 文件 | 内容 |
|---|---|
| `bridge-five-files-review.md` | 五个 bridge 文件变更、直接前基线、diff 结论、风险分级 |
| `baseline-provenance.md` | 五个文件修改前后版本、备份可信度、历史副本与不可精确 diff 声明 |
| `crashpad-init-packaging-report.md` | Crashpad 初始化、打包、0xEA/0xFFFF7003 因果链、假设与未知 |
| `observation-plan-next-crash.md` | 下一次故障观测方案、采样字段、阈值、脚本用法 |
| `organ-watcher-patch-design.md` | 两个旧 organ 最小修复、ABI 校验、降级链路、watcher 过滤设计 |
| `deployment-drift-three-organs.md` | 源码/安装树逐文件哈希对比、三个独有器官、漂移风险与建议 |

## 源码/证据

| 路径 | 说明 | 上传 |
|---|---|---|
| `.gitattributes` | `* -text`，保证上传文件按原始字节存储 | 是 |
| `source/README.md` | 源码包说明与排除清单 | 是 |
| `source/bridge-current/importance-index.js` | 当前 8,126 B 副本 | 是 |
| `source/bridge-current/agent-isolation.js` | 当前 8,104 B 副本 | 是 |
| `source/bridge-current/expression-learning.js` | 当前 9,658 B 副本 | 是 |
| `source/bridge-current/soul.js` | 当前 9,861 B 副本 | 是 |
| `source/bridge-current/index.js` | 当前 978,578 B 全文 | 否（仅 diff） |
| `source/bridge-backups/importance-index.js.bak-before-final-20261202` | 直接前基线 | 是 |
| `source/bridge-backups/agent-isolation.js.bak-before-final-20261202` | 直接前基线 | 是 |
| `source/bridge-backups/soul.js.bak-before-final-20261202` | 直接前基线 | 是 |
| `source/bridge-backups/index.js.bak-before-final-20261202` | 直接前基线全文 | 否（仅 diff） |
| `source/crashpad/debug.log` | 298 行 crashpad 日志 | 是 |
| `source/crashpad/host-log-redacted-excerpt.txt` | host log 1–12、23–30 脱敏摘录 | 是 |
| `source/crashpad/app-asar-lib-main.js` | app.asar/lib/main.js 提取全文 | 否 |
| `source/crashpad/dsh-desktop-host-index.js` | 宿主入口全文 | 否 |
| `source/crashpad/dsh-desktop-host-cli.js` | 宿主 CLI 全文 | 否 |
| `source/watcher/index-settings-watcher-excerpt.js` | settings watcher 源码摘录 | 是 |
| `source/organs/install-only-metadata.csv` | 三个独有器官元数据（无正文） | 是 |
| `evidence/*.txt` | 四份直接前 diff + expression 历史参照 diff | 是 |
| `evidence/*.json` | 开关证据、Crashpad 环境证据 | 是 |
| `evidence/organ-hash-compare.csv` | 15 个共有器官哈希对比 | 是 |
| `evidence/baseline-inventory.csv` | 76 行：5 个当前版本、67 个 `.bak*`、4 个 expression 历史副本 | 是 |
| `tools/observe-dsh.ps1` | 低频采样脚本 | 是 |
| `tools/collect-crash-snapshot.ps1` | 事后快照脚本 | 是 |
| `tools/scan-asar-crashpad.js` | 只读 asar 扫描脚本 | 是 |
| `observation-smoke/system-samples.csv` | 冒烟测试 1 行样本 | 是 |
| `observation-smoke/snapshot/*` | 冒烟快照，含本机进程清单 | 否 |
| `MANIFEST.csv` | 本地文件字节/SHA256/上传标记 | 是 |
| `REMOTE_INDEX.md` | 远端导航与 Raw 链接 | 是 |

## 明确排除

- 完整 `index.js` 当前/备份：只上传精确 diff，不上传 978KB 全文。
- 完整 `app.asar/lib/main.js`、宿主入口：只上传报告中的必要片段与扫描结论。
- 三个安装树独有器官 `.ts` 正文：含用户-specific 人格/格式提示词，只上传元数据与哈希。
- 记忆、人格、会话、settings 全文、`bridge.log` 全文：不上传。
