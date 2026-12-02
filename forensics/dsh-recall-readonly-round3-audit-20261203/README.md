# DSH recallReadOnly 第三轮只读取证包

**包名：** `dsh-recall-readonly-round3-audit-20261203`  
**固定基线：** `dsh-recall-readonly-round2-audit-20261203`，commit `3b81457377f9c8e61c0829c21dc3894cc0660b13`  
**日期：** 2026-12-03  
**性质：** 只读源码/运行时实现审查；无生产修改、无接口调用、无服务启动、无记忆正文读取。

## 本轮做了什么

1. 复核固定 commit 的 `source/index.js`、`source/memory-hub.js` 哈希与字节数，确认与本地第二轮包逐字节一致。
2. 从本机 DSH 安装包 `app.asar` 提取 `@deepseek-ai/dsh-host-webserver`、`dsh-web-app`、`dsh-desktop-host`、`dsh-client-connection` 的实现，按 ASAR integrity SHA256 校验后作为运行时证据。
3. 审计 R6：面板 `memory-hub search` 的监听地址、路由认证、Origin/Host、key 白名单、`recall` 的 `readOnly`/`lastRecall`/`save`、跨会话边界。
4. 审计 R7：`localCurrentPersonaState` 的调用点、`sharedPersonaOutfit` 覆盖条件、场景矩阵、`saveFeatures` 路径与原子性、用户可见影响。
5. 行号审计：逐项核对第二轮报告与固定源码，发现第三轮指令给出的两组“实际行号”反而错误；旧报告行号是对的。
6. 生成独立目录、清单、哈希、安全扫描；上传 GitHub 后逐文件 Raw 回读，生成 `RAW_READBACK.csv`。

## 核心结论

- **R6 高风险点**：`/im-bridge/features/memory-hub` 没有 token/cookie/session/CSRF/owner 校验，只有 POST + 可选 Origin/Host 同源检查；`/api` 的认证不覆盖它。桌面默认回环随机端口，但非回环绑定会变成网络可达。面板 `search` 还返回 `memoryHub.snapshot`（含 facts/diaries）。
- **R6 中风险点**：面板 `search` 未传 `readOnly`，会写当前 key 的 `lastRecall` 并重写状态文件；不写正文/facts/views/索引/人格，不跨 key 写。
- **R7 中风险点**：`outfit` 上下文读取无条件调用 `localCurrentPersonaState`，非 agent-isolation 分支每次 `saveFeatures()`；值不变也写整个 `features.json`。历史过滤不含 chat，群聊/私聊会互相影响。
- **行号纠偏**：memory-hub 实际 L8968-L8975（search L8970），`localCurrentPersonaState` 实际 L6191-L6204（写入 L6203）。指令声称的 L8917-L8924、L6153/L6165 分别属于 persona-growth/sharing 和 localPersonaReferenceDiagnostics/prioritizeLocalQq。

## 文件清单

| 文件 | 作用 |
|---|---|
| `README.md` | 包说明与结论摘要 |
| `MASTER_REVIEW.md` | 九问总答、风险等级、最小修正范围 |
| `R6_WEB_ACCESS_AUDIT.md` | R6 访问/写入边界详细取证 |
| `R7_OUTFIT_SIDE_EFFECT_AUDIT.md` | R7 读取副作用详细取证 |
| `LINE_REFERENCE_CORRECTIONS.csv` | 旧/新行号、函数、证据摘要、指令声明纠偏 |
| `SOURCE_EVIDENCE_REPORT.md` | 基线哈希、行号地图、复现命令、证据缺口 |
| `evidence/` | 固定源码副本、运行时提取源码、行号摘录、ASAR 提取脚本 |
| `MANIFEST.csv` | 文件字节数/SHA256/来源 |
| `SHA256SUMS.txt` | 校验清单 |
| `SECURITY_SCAN.txt` | 敏感信息扫描结果 |
| `RAW_READBACK.csv` | 上传后逐文件 Raw URL、HTTP 状态、字节数、SHA256 |

## 使用限制

- 本包不包含任何真实 memory-hub 记忆正文、`features.json`、`settings.json` 或 QQ 聊天记录。
- 运行时源码仅用于安全审查；不要把 `evidence/runtime/` 当作可再分发代码。
- `RAW_READBACK.csv` 的 HTTP 状态来自上传后实际 Raw 请求；不把“下载成功”当作未验证的 200。
- 本包不包含第三轮补丁；是否实施由复核者另行决定。
