# DSH recallReadOnly 第三轮修复准备包

**包名：** `dsh-recall-readonly-patch-preparation-20261203`  
**用途：** 为龙娘编写最小补丁准备源码、行号、调用点和认证/服装流程说明。  
**本包不包含补丁，不包含可直接应用的修改。**

## 基线

| 项目 | 值 |
|---|---|
| 第三轮审查包 | `forensics/dsh-recall-readonly-round3-audit-20261203` |
| 第三轮审查最终 commit | `78de96306b7d76645afb5e8d1929422501d90719` |
| 第二轮固定源码 commit | `3b81457377f9c8e61c0829c21dc3894cc0660b13` |
| 本包性质 | 只读源码提取；未修改生产、原沙箱、第三轮审查包、设置或记忆数据 |

## 重要来源说明

第二轮固定 commit 只包含 QQ 桥接源码。以下文件来自该 commit：

- `dsh-recall-readonly-round2-audit-20261203/source/index.js`
- `dsh-recall-readonly-round2-audit-20261203/source/memory-hub.js`
- `dsh-recall-readonly-round2-audit-20261203/source/bridge-features.js`
- `deepseek-sandbox-review-20261202/source-code/src/local-persona-state.js`
- `deepseek-sandbox-review-20261202/source-code/src/memory-continuity.js`

同一固定 commit 里还有另一份 `deepseek-sandbox-review-20261202/source-code/src/index.js`（978,576 B，SHA256 `511A9ABF02EB9682F7DA00C7690FB93DDAAD7D2C55EA88433183516A6D53AF33`），与第二轮审查包使用的 `source/index.js` 相差 69 B。**本包不采用这份副本，避免混用不同版本。**

`WebServer`、`HostConnectionService`、`BrowserAuth`、桌面宿主和 `dsh-web-app` 的 `cordis.patch.yml` **不在该固定 commit 中**。它们来自本机安装包：

`C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\resources\app.asar`

这些运行时文件由第三轮审查包从 ASAR 提取并按 ASAR integrity 校验，本包直接沿用该运行时证据；它们不冒充固定 commit 的仓库源码。除此之外，没有混用当前生产 `index.js` 或其他提交版本。

## 核心发现

1. **R6 认证缺口不只在 `/im-bridge/features/memory-hub`。**  
   `registerFeatureRoutes` 在 L9012 还注册了不带 method/Origin/认证的 exact 路由 `/im-bridge/features`，直接返回 `featureSnapshot()`。该对象包含 `memoryHub.snapshot(...)`、`memories`、`profiles`、`outbox` 等。只给 `/features/memory-hub` 加认证，会留下这个更大的未认证读取入口。

2. **现有桌面 launch token 和浏览器 cookie 可用，但从未在 `/im-bridge` 路由上校验。**  
   桌面 URL 由 `authenticatedUrl()` 注入进程 launch token；浏览器换取的是 `HttpOnly; SameSite=Strict; Path=/` 的签名 cookie。`/im-bridge/features/*` 的处理函数没有读取或验证 cookie/token。

3. **最小认证应放在桥接 feature 路由的统一入口，且必须同时覆盖 `/features` 和 `/features/*`。**  
   最省改动是让 `registerFeatureRoutes` 在读取 body 之前调用一个宿主提供的 `verifyBrowserRequest(req)`，内部复用 `isTrustedApiRequest` 和 `BrowserAuth.isAuthenticated`。当前 bridge 没有这个公开入口，需要宿主新增一个很薄的验证方法，或把 `BrowserAuth` 以只读服务暴露给桥接层。

4. **面板 search 不需要返回完整 snapshot。**  
   `featureAction` 的 memory-hub 分支 L8975 对所有 action 都附带 `memoryHub.snapshot(m)`；search 可以只返回 `result` 和必要元数据。若面板确实需要 snapshot，必须与 owner 认证绑定并做字段裁剪。

5. **R7 的“读取即写盘”成立。**  
   `localCurrentPersonaState` 只有 agentIsolation + 合法 agent key 才只读；其他场景 L6203 无条件 `saveFeatures()`。`bridge_context`、群聊、非号主私聊、自拍准备都可能触发。

6. **R7 可以拆成纯读取和显式更新，不必重构整个服装系统。**  
   `sharedPersonaOutfit` 本身是纯函数；副作用在 `localCurrentPersonaState` 的赋值和 `saveFeatures()`。新增 `readOnly/persist` 或拆成 `readSharedPersonaOutfit()` / `updateSharedPersonaOutfit()` 即可。

## 文件清单

| 文件 | 内容 |
|---|---|
| `README.md` | 包说明、来源边界、核心发现 |
| `R6_SOURCE_EXTRACT.md` | R6 源码清单、函数行号、路由与认证证据 |
| `R7_SOURCE_EXTRACT.md` | R7 源码清单、函数行号、调用链证据 |
| `AUTH_FLOW.md` | launch token、cookie、HostConnectionService、认证放置点、A-F 回答 |
| `OUTFIT_FLOW.md` | 服装读写流程、场景矩阵、A-G 回答 |
| `CALLSITE_MATRIX.csv` | 关键函数/路由/调用点矩阵 |
| `SOURCE_HASHES.csv` | 每个源码文件的路径、commit、字节、SHA256、提取范围 |
| `SHA256SUMS.txt` | 本包全部文件的 SHA256 校验清单 |
| `source/` | 固定 commit 的完整桥接源码副本 |
| `runtime/` | app.asar 提取的 WebServer/认证/桌面启动/配置源码 |
| `excerpts/` | 关键函数与上下文的带行号范围摘录 |

## 使用限制

- 本包是源码提取和补丁前置分析，不是补丁、不是部署包。
- `runtime/` 只用于安全审查，不要当作可再分发代码。
- 未启动或重启 DSH、launcher、bridge、NapCat、8777。
- 未调用真实面板接口，未读取真实 memory-hub 记忆正文，未操作 `features.json` 或设置。
- 未生成第三轮补丁；等待龙娘审查后自行编写。


