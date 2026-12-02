# 第四阶段源码与证据包说明

本目录是 `D:\iT\dsh-crash-review-20261202-phase4` 的源码/证据副本说明。所有文件均为只读取证副本，不是生产文件，不是可执行补丁。

## 目录

| 目录 | 内容 | 上传 GitHub |
|---|---|---|
| `bridge-current` | 五个 bridge 当前文件的只读副本 | 四个小文件上传；`index.js` 本地保留，不上传全文 |
| `bridge-backups` | 四个直接前基线 | 三个小文件上传；`index.js.bak-before-final-20261202` 本地保留，不上传全文 |
| `crashpad` | `debug.log`、host log 脱敏摘录、`app.asar/lib/main.js` 提取副本、宿主入口提取副本、环境证据 | `debug.log`、脱敏摘录、环境证据上传；`app-asar-lib-main.js`、`dsh-desktop-host-*.js` 本地保留，不上传全文 |
| `organs` | 三个安装树独有器官的元数据 CSV | 上传；不包含任何器官 `.ts` 正文 |
| `watcher` | settings watcher 源码摘录 | 上传 |
| `../evidence` | diff、开关证据、器官哈希对比 | 全部上传（均不含私人正文） |
| `../tools` | 观测/快照/asar 扫描脚本 | 上传 |
| `../observation-smoke` | 观测脚本冒烟测试输出 | 只上传脱敏后的 `system-samples.csv`；snapshot JSON/TXT 含本机进程清单，默认不上传 |

## 明确不上传的内容

1. `source\bridge-current\index.js`（978,578 B）与 `source\bridge-backups\index.js.bak-before-final-20261202`（976,526 B）：完整生产源码，含内部实现与可能的历史字符串；只上传 diff 与必要片段。
2. `source\crashpad\app-asar-lib-main.js`（870,293 B）：DSH `app.asar/lib/main.js` 全文，含产品内部实现；只上传报告中的必要片段与扫描结论。
3. `source\crashpad\dsh-desktop-host-index.js` / `dsh-desktop-host-cli.js`：宿主入口全文，不上传。
4. 三个安装树独有器官 `.ts` 正文：含用户-specific 人格/格式提示词，只上传元数据与哈希。
5. `digital-life-state` 下的记忆、人格、会话、状态正文：不上传；只引用器官状态字段（status/version/calls/lastError）。
6. `settings.json` 全文、`expression-learning.json` 全文、`importance-index.json` 全文、`bridge.log` 全文：不上传；只引用必要行与统计。
7. `observation-smoke\snapshot`：含本机进程清单与路径，默认不上传；报告只引用冒烟结果。

## 指纹

每个上传文件在 `MANIFEST.csv` 中记录相对路径、字节数、SHA256、角色、`upload=yes/no`。本地原件与副本的 SHA256 已在生成时核对；上传后以 GitHub Raw 回读为准。
