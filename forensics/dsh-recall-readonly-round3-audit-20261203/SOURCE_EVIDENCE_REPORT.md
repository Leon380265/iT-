# 固定 commit 源码证据报告

## 1. 基线身份

| 项 | 值 |
|---|---|
| 审查包 | `dsh-recall-readonly-round2-audit-20261203` |
| 固定 commit | `3b81457377f9c8e61c0829c21dc3894cc0660b13` |
| GitHub 仓库 | `Leon380265/iT-`，分支 `main` |
| 固定包路径 | 仓库根 `dsh-recall-readonly-round2-audit-20261203/` |
| 本地固定副本 | `D:\iT\dsh-recall-readonly-round2-audit-20261203` |
| 本地 GitHub 克隆 | `D:\iT\r2.6-real-env-sandbox\round3-20261202\github-repo` |
| 审查日期 | 2026-12-03（Asia/Jakarta） |

## 2. 固定源码哈希与行数

以下文件均从固定 commit 的 Git 对象导出，并与本地审查包副本做 SHA256 对比；两者逐字节一致。

| 文件 | 字节数 | SHA256 | 行数 |
|---|---:|---|---:|
| `source/index.js` | 978,507 | `FD3059005FC7FDEFDD30240F16B41068E48D4E04E06F63509A347FF55BF000D7` | 12,294 |
| `source/memory-hub.js` | 39,066 | `F194C5D860870958C1429AD038A449F1124DBDC1CF8A7CE7D9BD3ED4CFA06887` | 311 |
| `source/local-persona-state.js` | 5,223 | `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67` | 53 |
| `source/memory-continuity.js` | 7,437 | `B1A70A3DD255A70E9D971ABC9CA4479D338ECBE60E62918383C1355E19ED550A` | 84 |
| `source/bridge-features.js` | 34,739 | `6DAA820BF94513A12ED21A32D61342DED173E312F6A4F21E80519E32D2BAFDB7` | 310 |

说明：

- `local-persona-state.js`、`memory-continuity.js` 不在第二轮审查包的 `source/` 目录中；本次从固定 commit 的 `deepseek-sandbox-review-20261202/source-code/src/` 导出，并与生产副本 `D:\iT\dsh-im-bridge\...` 做 SHA256 对比，两者一致。
- 没有读取任何 memory-hub 数据文件、`features.json`、`settings.json` 中的真实记忆内容；仅读取源码与运行时实现。
- `source/index.js` 的 12,294 行是 PowerShell `Get-Content` 的 1-based 行数；Git blob 未做 CRLF 转换。

## 3. 运行时实现证据

`webServer` 不是本仓库源码，而是 DSH 宿主进程内的服务。证据从本机已安装应用 `C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\resources\app.asar` 提取，使用 `evidence/probes/asar-extract.mjs` 按 ASAR header 的 integrity SHA256 校验后落盘。

| 文件 | 字节数 | SHA256 |
|---|---:|---|
| `dsh-host-webserver.src.index.ts` | 32,118 | `84BC7EEB1777F6A759ED880D81F04D15270AB533EB3206C32218A7D81C94CF2D` |
| `dsh-host-webserver.lib.index.js` | 26,614 | `81A85AB619D8977E090E23124FD4E0E135C944C99B8B199EADEA615532F2B2E3` |
| `dsh-web-app.cordis.patch.yml` | 24,174 | `58DFFAC57B73CD06B84FB81E6ADCFCF3BA7175952E607C0753B5535712388AFE` |
| `dsh-desktop-host.lib.index.js` | 20,252 | `A0615D7FF792EDA4DBD576DD4D0996EE150DD875D9DEAD8D72F1E9F1CD02FDB0` |
| `dsh-client-connection.src.rpc-host.ts` | 15,605 | `55CD4AAF34103ABA890146A8168EC88BA45C0373E55367A74D4F547ED579BCF7` |

`asar-extract.mjs` 的处理链：

1. 读取 ASAR 前 24 字节，定位 header JSON（本机为 offset 16、size 5,671,389）；
2. 读取 entry 的 `offset`、`size`、`integrity.hash`；
3. 尝试候选 data base，只有 SHA256 与 header integrity 完全一致才写出；
4. 输出 `OK path=... bytes=... sha256=... base=... offset=...`。

实际提取时 `base=5,671,408`，与文件数据起点一致；未解包其他文件。

## 4. 关键行号地图（固定 commit）

| 主题 | 文件 | 行号 | 说明 |
|---|---|---|---|
| `featureAction('memory-hub')` | `source/index.js` | 8968-8975 | L8968 route；L8969 key 校验；L8970 search recall；L8975 snapshot |
| 面板路由注册 | `source/index.js` | 9009-9019 | L9013 注册；L9014 POST；L9015 Origin；L9018 `featureAction` |
| `panelOperationKey` | `source/index.js` | 1417-1420 | 非空 key 校验；空 key 选第一个号主 |
| `recordsAllowed` | `source/index.js` | 2847-2850 | private/group 数字 ID + 白名单 |
| `chatKeyValid` | `source/bridge-features.js` | 8 | `^(private\|group):\d{5,20}$` |
| `localCurrentPersonaState` | `source/index.js` | 6191-6204 | L6194 agentIsolation 只读；L6203 写 `localPersonaState` + `saveFeatures` |
| `readConversationContext` outfit | `source/index.js` | 11277-11280 | L11279 调用 `localCurrentPersonaState` |
| `featureFile` | `source/index.js` | 7644 | `join(cfg.dataDir,'features.json')` |
| `writeAtomic` | `source/index.js` | 7736 | `.tmp` + `rename` |
| `saveFeatures` | `source/index.js` | 7737-7746 | 写整个 featureState |
| `recall` 默认 readOnly | `source/memory-hub.js` | 128 | `readOnly=false` |
| `lastRecall` 写点 | `source/memory-hub.js` | 156 | `!readOnly` 时写 `lastRecall` + `save(d)` |
| `hubScope` | `source/memory-hub.js` | 36 | `hash([accountId,key])` |
| `documents` | `source/memory-hub.js` | 69-77 | 扫描同账号允许范围 |
| `submitCandidate` | `source/memory-hub.js` | 277-287 | agent pending 写 owner scope |
| `registerMemoryAgentTools` | `source/index.js` | 11520-11536 | 隔离开启才注册 |
| `sharedPersonaOutfit` | `source/local-persona-state.js` | 24-40 | stored、sceneKey、owner request、history、baseline |
| `disclosureProjection` | `source/memory-continuity.js` | 21-48 | 跨 key 披露过滤 |
| `WebServer.Config` | `dsh-host-webserver.src.index.ts` | 357-367 | host/port required；拒绝 wildcard |
| `WebServer.listen` | `dsh-host-webserver.src.index.ts` | 621 | `listen(port,host)` |
| web profile 默认 | `dsh-web-app.cordis.patch.yml` | 183-188 | `127.0.0.1:3080` |
| 桌面启动 | `dsh-desktop-host.lib.index.js` | 364-369 | `--host 127.0.0.1 --port 0` |
| 桌面 URL | `dsh-desktop-host.lib.index.js` | 515 | `127.0.0.1:${webServer.port}` + `authenticatedUrl` |
| `/api` admit | `dsh-client-connection.src.rpc-host.ts` | 129-134 | Host/Origin + browser auth |
| `authenticatedUrl` | `dsh-client-connection.src.rpc-host.ts` | 194-199 | 仅应用 URL 加 launch token |

## 5. 行号一致性结论

### 5.1 第二轮报告的行号

逐项核对后，第二轮报告中的以下引用与固定源码一致，**没有真实偏移**：

- `memory-hub`：L8968-L8970；
- `localCurrentPersonaState`：L6191-L6204；写点 L6199-L6203；
- 面板路由 method/Origin：L9013-L9016；
- outfit 分支：L11277-L11280；
- `memory-hub.js`：L128、L156、L277-L287；
- `bridge_memory_submit` 注册：L11520-L11536。

### 5.2 指令中的两组“实际行号”

本轮指令给出的两组“固定源码实际行号”均不成立：

1. **memory-hub 不是 L8917-L8924。**  
   固定源码 L8917-L8924 实际是 `persona-growth` 与 `sharing`：L8917 `if(route==='persona-growth')`，L8919 `personaId`/成长 key，L8922 `if(route==='sharing')`，L8924 `panelOperationKey`/分享文本。memory-hub 在 L8968，search 在 L8970。

2. **`localCurrentPersonaState` 不是 L6153 开始、L6165 写入。**  
   固定源码 L6153 是 `localPersonaReferenceDiagnostics` 的 `return` 语句；L6165 是 `prioritizeLocalQq` 的结束花括号。真正的函数在 L6191-L6204，写入点是 L6203。

这不是“旧报告偏移”，而是**第三轮指令把别的代码段误标成了 memory-hub 和 outfit 的行号**。`LINE_REFERENCE_CORRECTIONS.csv` 将这两条标为 `CLAIM_REJECTED`，不把旧报告改成错误行号。

### 5.3 `source-snippets.md`

第二轮审查包中**没有** `source-snippets.md`。实际存在的是 `source/index-key-sections.txt`，19,940 B，文件头写明：

```text
# source/index.js key sections
# file_bytes=978507
# sha256=FD3059005FC7FDEFDD30240F16B41068E48D4E04E06F63509A347FF55BF000D7
# md5=64E2D7A8FFA3687B92579A820314D601
```

该 header 与固定源码完全一致；`index-key-sections.txt` 的 `## L8966-8972 panel memory-hub search` 段落也确实从 L8966 的 `return` 到 L8968 的 route，属于同一版本摘录。没有证据表明它来自不同版本。

## 6. 复现命令（只读）

```powershell
$repo='D:\iT\r2.6-real-env-sandbox\round3-20261202\github-repo'
$commit='3b81457377f9c8e61c0829c21dc3894cc0660b13'
git -C $repo cat-file -t $commit
git -C $repo show "$commit:dsh-recall-readonly-round2-audit-20261203/source/index.js" |
  Set-Content -LiteralPath $env:TEMP\index.fixed.js -Encoding utf8
Get-FileHash $env:TEMP\index.fixed.js -Algorithm SHA256
```

注：上面的 `Set-Content` 仅用于说明“从 Git 对象读取”；本次实际导出使用 `cmd /c git show > file` 保留原始字节，再以 `Get-FileHash` 对比，避免 PowerShell 文本编码改变字节。

ASAR 提取：

```powershell
node evidence/probes/asar-list.mjs `
  'C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\resources\app.asar' `
  'dsh-host-webserver'

node evidence/probes/asar-extract.mjs `
  'C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\resources\app.asar' `
  'dsh/node_modules/@deepseek-ai/dsh-host-webserver/src/index.ts' `
  'evidence/runtime/dsh-host-webserver.src.index.ts'
```

## 7. 证据缺口

- 没有读取 `features.json`、`memory-hub/*.json` 或任何记忆正文；R7 的“实际当前服装值”未采样，只做代码级判定。
- 没有启动 DSH 或面板，未验证运行中的 `webServer` 实际绑定地址；地址结论来自 `dsh-desktop-host`/`dsh-web-app` 启动参数与组合默认值。
- 没有做动态 HTTP 请求；没有验证防火墙、反向代理、容器端口映射的实际状态。
- 没有审计第三方依赖 `MiniSearch` 的运行时行为；只看 memory-hub 的调用边界。
