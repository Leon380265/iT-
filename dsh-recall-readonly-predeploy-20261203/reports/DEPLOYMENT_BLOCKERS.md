# 部署阻塞项与 NO-GO 判据

**总判定：NO-GO。** 本阶段只生成审查包，不执行部署。

## BLK-01 — 候选 index.js 的 persona 换装语义依赖生产缺失的 local-persona-state.js 版本

**等级：高。状态：OPEN，阻止部署。**

### 证据

| 项目 | 生产 | 候选证据 |
|---|---|---|
| 路径 | `D:\iT\dsh-im-bridge\local-persona-state.js` | `D:\iT\dsh-recall-readonly-round9-patch-20261203\evidence\local-persona-state.js` |
| 字节 | 5,223 | 6,246 |
| SHA256 | `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67` | `D92A76866DAE624AF5585A9971A18990935BF0C90F1D8B3976F0E46B35E7BCD43` |
| 差异 | — | 15 insertions / 1 deletion |
| 关键函数 | 无 `explicitOutfitRequest()` | 新增 `explicitOutfitRequest()`；`sharedPersonaOutfit()` 改为 `owner?explicitOutfitRequest(request):''` |

候选 `index.js`：

- 第 6193 行：`function localCurrentPersonaState(chat,request='',{persist=false}={})`
- 第 6229 行：`const persistableSource = value?.source==='owner-request';`
- 第 11415 行：`persist:privateOwner&&trustedWords.trim().length>0`

候选 `index.js` 新逻辑只有在 `sharedPersonaOutfit()` 返回 `source==='owner-request'` 时才允许写盘。生产旧版 `sharedPersonaOutfit()` 第 31 行的显式判定仍是：

`owner && /(?:换上|换成|穿上|改穿|穿)/.test(request) && !排除...`

它缺少候选证据版的“疑问、评价、偏好、假设、否定、观看请求整体拒绝，且只认句首明确换装命令”的约束。结果是：

1. 候选第九轮 R7 测试使用的是 `evidence/local-persona-state.js`，不是生产旧版；测试通过不能证明生产运行语义一致。
2. 只部署 `index.js` + `console.html` 时，生产仍调用旧版 `sharedPersonaOutfit()`，部分“想看/评价/假设”类句子可能被误判为明确换装并持久化。
3. 若要让生产与候选测试一致，`local-persona-state.js` 必须成为第三个部署文件；但本阶段明确禁止自行加入部署清单，且任务规定发现额外部署依赖时停止。

### 可选处理（需龙娘/用户书面决定，助手不自行选择）

| 方案 | 说明 | 当前状态 |
|---|---|---|
| A. 不部署 | 保持生产现状，等待后续版本把依赖合并进合法候选 | 默认建议 |
| B. 批准第三文件 | 由龙娘明确批准 `local-persona-state.js` 作为部署文件，并更新清单、脚本、测试与回滚 | 需新授权 |
| C. 风险接受 | 书面接受生产旧版换装判定差异，仅部署两个文件 | 需书面风险接受 |

在上述任一决定前，`DEPLOY.ps1` 的预检会失败关闭，不进入替换步骤。

## BLK-02 — 本阶段没有部署授权

**等级：治理。状态：OPEN。**

任务明确这是“部署前只读取证与部署准备”，不是生产部署授权。当前 DSH 正在运行，任何替换文件、停进程、重启插件都属于生产变更，本阶段不得执行。

## RISK-01 — 生产 ACL 允许 Authenticated Users 修改

三文件 ACL 摘要一致：

- Owner：`BUILTIN\Administrators`
- Group：`SK-20260803JBVI\None`
- `BUILTIN\Administrators`：FullControl
- `NT AUTHORITY\SYSTEM`：FullControl
- `NT AUTHORITY\Authenticated Users`：Modify, Synchronize
- `BUILTIN\Users`：ReadAndExecute, Synchronize
- 未发现显式 Deny

这说明当前不是只读锁定环境。部署脚本必须逐文件校验当前哈希，任何漂移即失败关闭；是否先收紧 ACL 尚未由龙娘/用户拍板。

## RISK-02 — connection 服务与真实宿主 E2E 缺口

候选 `index.js` 在桌面端把 `inject` 改为 `['sessionController','connection']`，并新增 `rejectFeatureRequest()` 调用 `ctx.connection.requestRejection`。DSH `0.2.2-rc.5` 的已安装插件 `dsh-whale-widget`、`dshmarket` 均引用该服务，说明服务存在；但本阶段没有做真实宿主插件重载和认证 E2E。

部署后必须验证：

1. 未认证访问 `/im-bridge/features` 返回 401/403，而不是 200。
2. 已登录桌面端可正常读取 features。
3. `connection` 缺失或抛异常时走 503/失败关闭，不 fail-open。

## RISK-03 — 离线测试不是真实宿主 E2E

第九轮 103/103 PASS 是离线 DOM harness + 源码函数抽取 + mock API，不是生产 DSH 宿主浏览器 E2E。候选 console 的 R9 状态机、认证跳转和写后刷新仍需未来受控环境验收。

## 当前允许/不允许

| 动作 | 是否允许 |
|---|---|
| 继续只读审计、生成报告、生成脚本 | 允许 |
| 修改生产 `index.js` / `console.html` / `settings.json` | 不允许 |
| 启动/停止/重启 DSH、8787、Vite、插件 | 不允许 |
| 读写真实 features.json / memory-hub / 人格 / 会话 / 记忆 | 不允许 |
| 运行 `DEPLOY.ps1` / `ROLLBACK.ps1` | 不允许 |
| 自行把 `local-persona-state.js` 加入部署 | 不允许 |

## 大白话总结

坑不在两个候选文件本身，而在候选后端“换装状态”用到了一个更严格的新判断，这个判断在生产旧文件里没有。测试测的是候选包里的新版，线上跑的是旧版，所以“测试全过”不等于“上线就对”。这轮只能先卡住，等龙娘决定补不补第三个文件。
