# 小鱼 NapCat / OneBot V4 最小修复补丁 — 生产执行报告

- 执行时间：2026-12-05 19:37–19:43（Asia/Jakarta，UTC+7）
- 执行环境：Windows 本机 `SK-20260803JBVI`，生产目录 `D:\iT\dsh-im-bridge`
- 执行结论：**PASS**。两个生产源码已替换，两份离线测试已安装；13/13 离线测试通过；未发生自动回滚；未重启服务、未发送 QQ 消息、未恢复历史任务。
- 验收状态：**源码补丁与离线验收完成，等待龙娘验收**。本轮没有做生产加载、重启或真实 OneBot 连接验证；不能据此宣称 QQ 聊天已经恢复。

## 一、执行依据

| 文件 | 大小 | SHA256 |
|---|---:|---|
| `V4_MINIMAL_PATCH_TASKBOOK.md`（龙娘完整任务书） | 47,569 B | `5B78C54B130CEA087A13373EA20089C66C20D7E9A99BBCC49817732413FC2EFA` |
| `V4_FINAL_EXECUTION_ORDER.md`（最终执行令） | 3,946 B | `58A7ED4855A46ACE92406DEC0359943000DE17B10454479CA2596B124AE67AE0` |

任务书五部分代码均已读取；四段代码逐字保存到 `PATCH_STAGE`；仅按最终执行令对 `$accountPattern` 做了一处固定替换。

## 二、生产基线核对

| 文件 | 修改前大小 / 行数 | 修改前 SHA256 | 核对结果 |
|---|---:|---|---|
| `D:\iT\dsh-im-bridge\index.js` | 993,682 B / 12,772 行 | `24AFE88AF7685C12DC04A7A653D75801DD5BF3D4A5D16AC74FFB61B0DE047679` | 与执行令基线一致 |
| `D:\iT\dsh-im-bridge\napcat-login-client.js` | 10,072 B / 146 行 | `19EB9BA9D7E654A02A7A9573CD7B887678BCB5AA3D6528431B4E27268A676929` | 与执行令基线一致 |

基线核对通过后才执行备份和替换；未对基线做任何自行适配。

## 三、生产修改清单（共 4 个文件）

| # | 文件 | 修改前 | 修改后 | 修改性质 |
|---|---|---|---|---|
| 1 | `D:\iT\dsh-im-bridge\index.js` | 993,682 B / 12,772 行 / `24AFE88A...047679` | 999,217 B / 12,849 行 / `D987E55522C24CE91364DA6A0DD8CD40DC8C0ACF75A4AAB7E4888572A7DF9B98` | 两处代码替换 + 一处比较字段扩展 |
| 2 | `D:\iT\dsh-im-bridge\napcat-login-client.js` | 10,072 B / 146 行 / `19EB9BA9...676929` | 13,368 B / 372 行 / `5831895EB19AB63321B7042D4C4902DB3351F3B10A9A8783E439A8F1E171D7B2` | 完整文件替换 |
| 3 | `D:\iT\dsh-im-bridge\test\napcat-login-dynamic-dir.test.js` | 不存在 | 3,755 B / 128 行 / `9605225FAD2EFED8D092A41B6539ED099BD7177B95FEBC541C53CFFB426A6A45` | 新增离线测试（2 项） |
| 4 | `D:\iT\dsh-im-bridge\test\onebot-listener-identity.test.js` | 不存在 | 5,650 B / 191 行 / `4ACCBC8A02AF1A4D0413D282768844E8BF9519BE321650E0E63118891FBC77C0` | 新增离线测试（6 项） |

### 3.1 `index.js` 具体修改

1. **L5621 起：`verifyDesktopOneBotListenerProcess` 完整替换**
   - 新增 `napcatDir = String(cfg.napcat?.dir || '').trim()`，空值 fail-closed。
   - PowerShell 侧改为一次性读取 `Win32_Process` 全表，按 PID 建字典；查询 3001 的唯一 LISTEN PID。
   - 要求 listener 进程名为 `QQ.exe`、路径位于当前 `napcatDir` 内、`CreationDate` 可读。
   - 从 listener 沿 `ParentProcessId` 向上最多 24 层，检测父链循环；链中唯一出现 `NapCatWinBootMain.exe`，且路径精确等于 `Join-Path $napcatDir 'NapCatWinBootMain.exe'`。
   - 链中唯一识别 `QQ.exe` 根进程，其 `ParentProcessId` 等于 NapCat 启动器 PID，路径也在 `napcatDir` 内。
   - listener 与 QQ 根的 `ExecutablePath` 必须相同（大小写不敏感）。
   - Established 连接查询增加 `Where-Object {[int]$_.OwningProcess -eq $listenerPid}`，要求唯一一行，四元组与当前 WebSocket 一致。
   - 输出字段扩展为 `listenerPid`、`name`、`exe`、`createdTicks`、`napcatPid`、`napcatName`、`napcatExe`、`napcatCreatedTicks`、`qqRootPid`、`qqRootName`、`qqRootExe`、`qqRootCreatedTicks`、`account`、`connections`。
   - Node 侧校验 PID、进程名、账号、ticks、路径、目录归属、listener/QQ 根可执行文件一致性，以及 TCP 四元组；任一不符 fail-closed。
   - 返回对象含 14 个身份字段：`pid`、`exe`、`createdTicks`、`napcatPid`、`napcatExe`、`napcatCreatedTicks`、`qqRootPid`、`qqRootExe`、`qqRootCreatedTicks`、`account`、`clientLocalAddress`、`clientLocalPort`、`clientRemoteAddress`、`clientRemotePort`。
   - 账号命令行检查已按最终执行令固定替换为：
     `"$accountPattern='(?<![0-9])'+[regex]::Escape($account)+'(?![0-9])'",`
   - 代码中不再引用 `desktop-qq-process.json`（静态计数 0）。

2. **L9574 起：`loginClient` 构造替换**

   ```js
   const loginClient = createNapCatLoginClient({
     napcatDir: cfg.napcat.dir,
     getNapcatDir: () => cfg.napcat.dir,
     getWorkDir: () => process.env.NAPCAT_WORKDIR || cfg.napcat.dir,
   });
   ```

   旧单行构造匹配数已降为 0，新构造匹配数为 1。

3. **L5999 起：`verifySocketIdentity()` 核验前后比较字段扩展**
   - 新增 `listenerIdentityFields`，覆盖上述 14 个字段。
   - 使用 `listenerIdentityFields.some(key => listenerBefore[key] !== listenerAfter[key])` 比较。
   - 失败文案改为 `身份核验期间OneBot监听进程或TCP连接发生变化`。
   - 静态核对：旧 `listenerBefore.pid !== listenerAfter.pid` 计数 0；`listenerIdentityFields` 计数 1；`.some` 计数 1；新错误文案计数 1。

### 3.2 `napcat-login-client.js` 具体修改

- 完整替换为任务书第一部分代码：146 行 → 372 行。
- 构造函数同时接受 `napcatDir`、`workDir`、`getNapcatDir()`、`getWorkDir()`。
- 每次操作重新解析当前目录；目录或 WebUI 配置变化时递增 generation，使旧 token / pending 缓存失效。
- `load()` 每次读取当前 `workDir/config/webui.json`，以 `directories.key + '|' + base + '|' + hash` 形成 `configKey`。
- `assertCurrent()` 在认证后、请求后检查 `configKey` 与 generation；`call()` 在 `AUTH_EXPIRED` 重试时也检查配置是否已变。
- 旧异步认证结果不能覆盖新配置缓存；`clear()` 同时清空 `activeDirectoryKey`、`activeConfigKey` 并调用 `invalidate`。

### 3.3 新增测试

- `test\napcat-login-dynamic-dir.test.js`：2 项，验证设备切换后重新读取当前 NapCat 目录、旧 pending 认证不能覆盖新目录缓存。
- `test\onebot-listener-identity.test.js`：6 项，验证当前 NapCat/QQ 进程链接受、无法关联当前实例拒绝、不同 QQ 账号拒绝、TCP 四元组不匹配拒绝、多条匹配连接拒绝、核验期间 WebSocket 对象被替换拒绝。

## 四、2.3 补丁补执行说明（重要）

任务书第五部分部署脚本实际只覆盖了：

- `napcat-login-client.js` 完整替换；
- `index.js` 的 `loginClient` 构造替换；
- `index.js` 的 `verifyDesktopOneBotListenerProcess` 完整替换；
- 两份测试安装；
- 备份、原子替换、语法检查、回滚。

**脚本没有包含 2.3 的 `verifySocketIdentity()` 比较字段扩展。** 第一次脚本执行返回 `PATCH_RESULT=PASS` 后，按最终执行令逐项做静态标记核对，发现旧的三字段比较仍然存在；因此立即执行了独立的第二步：

| 步骤 | 结果 | 说明 |
|---|---|---|
| 第一步脚本 | `PATCH_RESULT=PASS` | 13/13 测试通过；index 中间哈希 `9F6B8C8C...` |
| 第二步补 2.3 | `STEP2_RESULT=PASS` | 旧三字段比较替换为 14 字段数组比较；13/13 重跑通过 |
| 最终 index | `D987E555...` | 基线 → 最终完整 diff 已生成 |

第二步只替换任务书 2.3 给出的旧/新代码块，未修改测试，未修改其他生产文件。中间版本备份在 `PATCH_BACKUP_STEP2_20261205_194328\index.js.before-step2`，哈希 `9F6B8C8CB13B0120F0B7092412ECDF892499C1F61794A7FDF322E04A80C76F32`。

## 五、备份

| 文件 | 备份路径 | SHA256 |
|---|---|---|
| `index.js` 原始备份 | `D:\iT\NAPCAT_V4_REPAIR_SOURCE_20261205\PATCH_BACKUP_20261205_194023\index.js.original` | `24AFE88AF7685C12DC04A7A653D75801DD5BF3D4A5D16AC74FFB61B0DE047679` |
| `index.js` 原子替换前副本 | `...\PATCH_BACKUP_20261205_194023\index.js.swap-original` | `24AFE88AF7685C12DC04A7A653D75801DD5BF3D4A5D16AC74FFB61B0DE047679` |
| `napcat-login-client.js` 原始备份 | `...\PATCH_BACKUP_20261205_194023\napcat-login-client.js.original` | `19EB9BA9D7E654A02A7A9573CD7B887678BCB5AA3D6528431B4E27268A676929` |
| `napcat-login-client.js` 原子替换前副本 | `...\PATCH_BACKUP_20261205_194023\napcat-login-client.js.swap-original` | `19EB9BA9D7E654A02A7A9573CD7B887678BCB5AA3D6528431B4E27268A676929` |
| 2.3 补丁前中间版本 | `...\PATCH_BACKUP_STEP2_20261205_194328\index.js.before-step2` | `9F6B8C8CB13B0120F0B7092412ECDF892499C1F61794A7FDF322E04A80C76F32` |

两份原始备份与执行令基线哈希一致；替换使用 `[System.IO.File]::Replace`，原文件先复制备份，再原子替换。

## 六、暂存与安装指纹

| 文件 | 暂存大小 / 行数 | 暂存 SHA256 | 安装位置 |
|---|---:|---|---|
| `PATCH_STAGE\napcat-login-client.js` | 13,368 B / 372 | `5831895EB19AB63321B7042D4C4902DB3351F3B10A9A8783E439A8F1E171D7B2` | `D:\iT\dsh-im-bridge\napcat-login-client.js` |
| `PATCH_STAGE\verifyDesktopOneBotListenerProcess.js` | 11,390 B / 219 | `508AE449FECB4C82DEC527DAB8552F52ADE1F7CD6853734F70EB3B2E3CC58075` | 嵌入 `index.js` |
| `PATCH_STAGE\napcat-login-dynamic-dir.test.js` | 3,755 B / 128 | `9605225FAD2EFED8D092A41B6539ED099BD7177B95FEBC541C53CFFB426A6A45` | `D:\iT\dsh-im-bridge\test\napcat-login-dynamic-dir.test.js` |
| `PATCH_STAGE\onebot-listener-identity.test.js` | 5,650 B / 191 | `4ACCBC8A02AF1A4D0413D282768844E8BF9519BE321650E0E63118891FBC77C0` | `D:\iT\dsh-im-bridge\test\onebot-listener-identity.test.js` |

安装后的两份测试哈希与暂存一致；生产 `index.js` / `napcat-login-client.js` 最终哈希见第三节。

## 七、`node --check` 结果

| 文件 | 结果 |
|---|---|
| 暂存 `napcat-login-client.js` | PASS（exit 0） |
| 暂存 `verifyDesktopOneBotListenerProcess.js` | PASS（exit 0） |
| 暂存 `napcat-login-dynamic-dir.test.js` | PASS（exit 0） |
| 暂存 `onebot-listener-identity.test.js` | PASS（exit 0） |
| 生产 `index.js`（最终） | PASS（exit 0） |
| 生产 `napcat-login-client.js`（最终） | PASS（exit 0） |

## 八、离线测试逐项结果

执行命令（工作目录 `D:\iT\dsh-im-bridge`）：

```text
node --test test/open-contacts.test.js test/qq-login-state.test.js test/napcat-login-dynamic-dir.test.js test/onebot-listener-identity.test.js
```

| # | 测试文件 | 用例 | 结果 |
|---:|---|---|---|
| 1 | `napcat-login-dynamic-dir.test.js` | login client rereads the active NapCat directory after device switch | PASS |
| 2 | `napcat-login-dynamic-dir.test.js` | older pending authentication cannot overwrite the new directory cache | PASS |
| 3 | `onebot-listener-identity.test.js` | accepts one real listener tied to the current NapCat and QQ process ancestry | PASS |
| 4 | `onebot-listener-identity.test.js` | rejects a listener that cannot be tied to the current NapCat instance | PASS |
| 5 | `onebot-listener-identity.test.js` | rejects a different QQ account in the process ancestry result | PASS |
| 6 | `onebot-listener-identity.test.js` | rejects a TCP four-tuple that does not match the current WebSocket | PASS |
| 7 | `onebot-listener-identity.test.js` | rejects more than one matching server connection | PASS |
| 8 | `onebot-listener-identity.test.js` | rejects a WebSocket object replaced during identity verification | PASS |
| 9 | `open-contacts.test.js` | open permission removes proactive opt-out only within enabled allowlist | PASS |
| 10 | `qq-login-state.test.js` | login reads the live local account before the bridge is connected, even when paused and no account was configured | PASS |
| 11 | `qq-login-state.test.js` | a live account different from the configured bot is not silently adopted | PASS |
| 12 | `qq-login-state.test.js` | first QR login can reuse an already running NapCat without a configured account, never restarts an unidentified QQ process | PASS |
| 13 | `qq-login-state.test.js` | NapCat login info uses authenticated read-only endpoint and validates account identifiers | PASS |

| 统计项 | 数值 |
|---|---:|
| 测试文件 | 4 |
| 原有测试用例 | 5 |
| 新增测试用例 | 8 |
| 测试总数 | 13 |
| PASS | 13 |
| FAIL | 0 |
| 自动回滚 | 否 |

## 九、完整 Git diff

`D:\iT\dsh-im-bridge` 不是 Git 仓库（无 `.git`），因此没有可用的仓库内 `git diff`。本轮使用 `git diff --no-index` 对“原始备份目录 vs 最终目录”生成等价完整 diff；这不会修改生产仓库或创建提交。

| 项目 | 值 |
|---|---|
| 完整 diff | `D:\iT\NAPCAT_V4_REPAIR_SOURCE_20261205\PATCH_FULL.diff` |
| 大小 / 行数 | 45,721 B / 1,038 行 |
| SHA256 | `3AB82DD453C87A70880C22CE4DE1A5D2BA6BD3F1DABEB0AF629C61A40E82C30F` |
| 统计文件 | `PATCH_DIFF_STAT.txt` |
| 统计结果 | 4 files changed, 736 insertions(+), 114 deletions(-) |

| 文件 | diff 变更行数 |
|---|---:|
| `index.js` | 189 |
| `napcat-login-client.js` | 342 |
| `test\napcat-login-dynamic-dir.test.js` | 128（新增） |
| `test\onebot-listener-identity.test.js` | 191（新增） |

完整 diff 已包含：`verifyDesktopOneBotListenerProcess` 全量替换、`loginClient` 构造替换、`listenerIdentityFields` 14 字段比较扩展、`$accountPattern` 固定修正、两份新增测试全文。

## 十、生产边界确认

| 项目 | 结果 | 说明 |
|---|---|---|
| 重启 DSH / bridge / NapCat / QQ | **NO** | 未执行任何重启、停止、启动、`taskkill` 命令 |
| 启动第二个实例 | **NO** | 未启动新进程；测试中的 `spawnSync` 为 mock |
| 发送 QQ 消息 | **NO** | 未连接 OneBot，未调用发送接口 |
| 触发小鱼真实任务 | **NO** | 未触发任何真实任务 |
| 恢复历史 inbox / outbox / 事故任务 | **NO** | 未读写历史队列 |
| 修改白名单 | **NO** | 未写白名单文件 |
| 修改记忆 / 人格 / 日历 / will | **NO** | 未写相关文件 |
| 修改 NapCat / OneBot 配置 | **NO** | 未写 `webui.json` 或 OneBot 配置 |
| 删除或清理事故数据 | **NO** | 未删除证据或事故数据 |
| 修改 `desktop-napcat.js` 停止进程逻辑 | **NO** | 该文件未改动；大小 7,764 B，SHA256 `7E21510F3BB9C4755CE2F0E858BEE90B2CA520C4B54A51A1D68A85D4FBE2E7A9` |
| 生产加载 / 真实连接验证 | **NO** | 按执行令停在源码补丁完成，等待龙娘验收 |

补充只读证据：相关 NapCat / QQ 进程启动时间仍为 `2026-12-05 17:11:22`，早于本次 19:40 的补丁时间；说明本轮没有重启这些进程。当前 3001 监听仍由 `QQ.exe` PID 24680 持有（只读查询，未建立真实 WebSocket 测试连接）。

## 十一、执行偏差与注意事项

1. **测试目录名 `tests` → `test`**
   - 任务书第三、四、五部分写作 `D:\iT\dsh-im-bridge\tests\`；
   - 实际仓库唯一测试目录是 `D:\iT\dsh-im-bridge\test`，`package.json` 的测试脚本是 `node --test test/*.test.js`；
   - 为避免创建平行的重复测试树，本轮把两份新增测试安装到 `test\`，并让部署脚本的 `$testsDir` 指向 `test`；
   - 两份测试代码内容零修改，测试哈希与暂存一致；未创建 `tests\` 目录。

2. **2.3 比较字段扩展不在部署脚本内**
   - 第五部分脚本没有包含 2.3；第一次脚本 PASS 后发现旧三字段比较仍在；
   - 已按任务书 2.3 的旧/新代码块单独补执行，并重跑全部 13 项测试；
   - 最终 diff 已体现 14 字段比较；这是本轮最需要龙娘复核的过程偏差。

3. **2.3 块尾部空行**
   - 2.3 替换后，`}` 与 `verifiedUin = localUin;` 之间保留了一个空行；
   - 不影响语法、测试或运行行为；未为这一个空行再做第三次生产替换。

4. **Git diff 方式**
   - 生产目录不是 Git 仓库，使用 `git diff --no-index` 生成等价完整 diff；
   - 未初始化 Git、未提交、未推送。

5. **未做真实运行验证**
   - 本轮只做源码补丁与离线验收；
   - 未重启、未加载新代码、未建立真实 OneBot 连接；
   - QQ 聊天是否恢复，需龙娘验收后另行安排生产加载和连接验证。

## 十二、交付物

| 交付物 | 路径 | SHA256 |
|---|---|---|
| 本报告 | `D:\iT\NAPCAT_V4_REPAIR_SOURCE_20261205\V4_PATCH_EXECUTION_REPORT.md` | 生成后见文件本身 |
| 完整 diff | `D:\iT\NAPCAT_V4_REPAIR_SOURCE_20261205\PATCH_FULL.diff` | `3AB82DD453C87A70880C22CE4DE1A5D2BA6BD3F1DABEB0AF629C61A40E82C30F` |
| diff 统计 | `D:\iT\NAPCAT_V4_REPAIR_SOURCE_20261205\PATCH_DIFF_STAT.txt` | `143401F42C621AF2ACE31EA2D7EA4B12F732BD3AF647F18210237C05D2127400` |
| 第一次部署日志 | `D:\iT\NAPCAT_V4_REPAIR_SOURCE_20261205\PATCH_DEPLOY.log` | `0A2161C02446CAFD1AA3F1ACB0AC5884814C755D136582B04AC3E497ABFDAEDF` |
| 2.3 补丁日志 | `D:\iT\NAPCAT_V4_REPAIR_SOURCE_20261205\PATCH_STEP2.log` | `FE3B6074F9F6D4FF3244D546C7BFC2D481DCEE54CDC3A75C0881688C61C47D19` |
| 部署前清单 | `D:\iT\NAPCAT_V4_REPAIR_SOURCE_20261205\PATCH_PREFLIGHT.json` | `5FB4EB320BE98A8AAD3FADB860490173C618D8412C8526A073BEE7A58DDD47C6` |
| 第一次部署后状态 | `D:\iT\NAPCAT_V4_REPAIR_SOURCE_20261205\PATCH_AFTER.json` | `310E9CC768FA6A25006DCBCFB102853B1D9C6043B4D72A9547592BBFBC999B79` |
| 最终状态 | `D:\iT\NAPCAT_V4_REPAIR_SOURCE_20261205\PATCH_FINAL_STATE.json` | `6715BE0B5BA83FFC5986B2438BC5C50844B8267FD30D60F9F3A88C9A28FFF29E` |
| 交付物指纹清单 | `D:\iT\NAPCAT_V4_REPAIR_SOURCE_20261205\PATCH_ARTIFACTS.sha256` | 见文件本身 |

## 十三、大白话总结

- 龙娘给的两处生产源码已经换好：登录客户端会动态认当前 NapCat 目录，身份核验也按新的“NapCat 启动器 → QQ 根进程 → 3001 监听进程 → TCP 四元组”逻辑走。
- 两份新测试已经放进现有的 `test` 目录，和原来两份测试一起跑，**13 项全过，0 失败**。
- 原文件都备份了，完整 diff 也生成了；没有重启 DSH/bridge/NapCat/QQ，没有发 QQ 消息，没有动白名单、配置、记忆、人格、日历、will 或历史任务。
- 中间发现部署脚本漏了“核验前后比较 14 个字段”这一小段，我按任务书 2.3 单独补上，又重跑了 13 项，还是全过。这是本轮唯一需要龙娘重点看一眼的过程偏差。
- 现在就停在“源码补丁完成、离线验收通过”，等龙娘验收后再安排生产加载和真实连接验证；**现在不能说 QQ 聊天已经恢复**。
