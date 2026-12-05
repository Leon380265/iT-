# OneBot 身份校验 V2：进程归属验证补丁报告

## 1. 基线与结论

- 旧候选：`D:\iT\dsh-onebot-patch-20261205\candidate\PATCHED_INDEX.js`
- 旧候选 SHA256：`86BDE3FBEF2FFB99EBC51AA814714488ECD9F84D52C3371022FC64CEBC34C4EB`
- 旧候选固定 commit：`36f7c4d40de700575e41ce6cdb3d1aa82a4a0e30`
- 新候选：`D:\iT\dsh-onebot-patch-20261205\candidate-process-binding\PATCHED_INDEX.js`
- 新候选 SHA256：`E79567432D1F113BAEF99E4796842DCD56EB7CE56601584F8BC2E84AF148588A`
- 旧候选大小 / 行数：`984,557 B / 12,528 行`
- 新候选大小 / 行数：`989,686 B / 12,680 行`
- 净变化：`+5,129 B`，`+152 行`
- 结论：已按龙娘指令完成 M7、M8、M9 三段替换；未部署，未启动、停止或重启任何生产服务，未启动 WebSocket，未发送测试消息，未修改生产 `index.js`，未修改其他 JS 模块。

说明：旧候选使用 CRLF 行尾；写入新代码时保持 CRLF，因此三块代码在文件中按 CRLF 存储。将 CRLF 归一化为 LF 后，M7、M8、M9 三块与指令代码逐字节一致。

## 2. 修改位置

| 修改 | 旧文件位置 | 新文件位置 | 内容 |
|---|---:|---:|---|
| M7 | 插入点在 `localLoginAccount()` L5564 结束后、L5566 注释前 | `verifyDesktopOneBotListenerProcess()` L5588–L5690，103 行 | 新增 Windows 监听进程归属核验函数 |
| M8 | `verifySocketIdentity()` 内 L5679–L5724，46 行 | L5805–L5876，72 行 | 重写本机身份核验流程，加入进程归属前后双检 |
| M9 | `action()` L2965–L2972，8 行 | L2965–L2994，30 行 | 给 `action()` 增加防绕过身份门 |

### M7

- 插入位置在 `localLoginAccount()` 的闭合 `}` 之后、兼容别名注释之前。
- 新增函数 `verifyDesktopOneBotListenerProcess(expectedUin)`，新文件 L5588–L5690。
- 使用现有 `spawnSync`、`readFileSync`、`join`、`resolve`、`basename`、`isDesktop`；未增加导入。
- 读取 `cfg.dataDir\desktop-qq-process.json`，核对 `qq`、`pid`、`exe`、`createdTicks`。
- 通过 `Get-NetTCPConnection -State Listen -LocalPort <port>` 获取唯一监听 PID，再用 `Get-CimInstance Win32_Process` 读取进程名、路径和创建时间。
- 监听者为空、多个 PID、查询失败、记录不匹配、路径不同或创建时间不同，均抛出错误。

### M8

- 替换旧 `verifySocketIdentity()` 内从 `let verifiedUin = '';` 到本机/远程分支结束的完整身份判断块。
- 本机分支顺序：`getStatus()` → `getLoginInfo()` → 配置账号一致性 → `verifyDesktopOneBotListenerProcess(localUin)` → `request('get_login_info')` → 再执行一次进程核验 → 设置 `verifiedUin`。
- 远程分支保持原行为，未加入 Windows 进程核验。
- 后续 `lastSelfId = verifiedUin`、`verifiedOneBotSocket = client` 保持原位置和原逻辑。

### M9

- 完整替换 `action()` 函数。
- `send_msg` 分支仍只进入 `queueOutgoing()` 队列。
- 在 `socket.send()` 前增加 `isLocalOneBotUrl() && verifiedOneBotSocket !== socket` 检查，未通过时直接 `return false`。
- `request()` 原有身份门未修改。

## 3. 静态检查

| 检查项 | 结果 | 证据 |
|---|---|---|
| 1. `node --check` | 通过，退出码 0 | 对新候选执行 `node --check` |
| 2. M7/M8/M9 原文锚点准确命中 | 通过 | 旧注释锚点 1 处；M8 起点 1 处；M9 旧函数 1 处；M7 插入前缀匹配 |
| 3. 新代码与指令逐字节一致 | 通过 | CRLF 归一化后，M7/M8/M9 块 SHA256 分别与指令提取块一致 |
| 4. `git diff --check` | 无空白错误 | 无输出；退出码 1 仅因两文件存在差异 |
| 5. diff 只涉及三个区域 | 通过 | 3 个 hunk，分别为 M9、M7、M8 |
| 6. 进程核验发生在 `get_login_info` 之前 | 通过 | M8 内第一次 `verifyDesktopOneBotListenerProcess(localUin)` 位于 `request('get_login_info')` 之前；第二次位于其后 |
| 7. 失败时不会设置 `verifiedOneBotSocket` | 通过 | `verifiedOneBotSocket = client` 仅 1 处，位于身份块完成后；抛错路径不会执行到该赋值 |
| 8. `action()` 未核验时不会直接发送 | 通过 | 本机且 `verifiedOneBotSocket !== socket` 时在 `socket.send()` 前返回 `false` |
| 9. `recoverNapCat()` 仍只允许已核验账号 | 通过 | L5723 `try { localLoginAccount(true); }` 仍在清理进程之前；失败时拒绝自动重启 |
| 10. 旧候选 Watchdog 代码未变化 | 通过 | 区域（含与 `admit` 之间的分隔空行）旧 L6930–L7091、新 L7082–L7243，均为 162 行；SHA256 均为 `7C38CAC95765A00EB3C9DC68220C34357A87EBD447F902760638E206B4C1D789` |

### 代码块指纹

| 代码块 | 行数 | SHA256（LF 归一化） |
|---|---:|---|
| M7 新代码 | 103 | `78F322B07BE07038D8A019EE30046DB8370423F592CCEE583212A4561B16F799` |
| M8 新代码 | 72 | `B1DB7C127FDD75D93B35F1B1F8C39EFBC3507B352689C0C4224246435392FDDA` |
| M9 旧代码 | 8 | `B5461957C89BB1E66C0DD10EF50FA9880C7466ACADE3C79A2B60DA8F71DC01CA` |
| M9 新代码 | 30 | `459E037037E944E402717B49ED3D6900752E2B795290E079342DDCF3441478F7` |
| M8 旧代码 | 46 | `24AA6A60E8FA63F7FCC4A7CABA4A2FAD80D26D9F49C50A4AD03D521330D4A4FF` |

## 4. Diff 统计

- Diff 文件：`ONEBOT_IDENTITY_PROCESS_BINDING_V2.diff`
- Diff 大小：`10,289 B`
- Diff SHA256：`490300DD202BC484C5F960D425872F3B7851434BCFCB4442A6182766C338152A`
- `git diff --stat`：`1 file changed, 167 insertions(+), 15 deletions(-)`
- Hunk 数量：3
- Hunk 头：
  - `@@ -2963,11 +2963,33 @@ export function apply(ctx, rawConfig) {`
  - `@@ -5563,6 +5585,110 @@ async function zzzSleepyPing(key) {`
  - `@@ -5678,48 +5804,74 @@ async function zzzSleepyPing(key) {`
- `git apply --check`：退出码 0
- 将 diff 应用到旧候选临时副本后，结果 SHA256 为 `E79567432D1F113BAEF99E4796842DCD56EB7CE56601584F8BC2E84AF148588A`，与新候选一致。

## 5. 未修改项

以下均保持原样：

1. `request()` 现有身份门。
2. `onMessage()` 现有身份门。
3. `handlePayloadCore()` 中已经删除的 `payload.self_id` 写入。
4. `localLoginAccount()`。
5. `killNapCatProcesses()`。
6. `recoverNapCat()`。
7. `startNapCatLauncher()`。
8. 原有 `lastSelfId`、`verifiedLocalAccountId` 更新位置。
9. 账号切换时三个核验变量的清理。
10. 远程 OneBot 连接逻辑。
11. Watchdog 区域。
12. 生产 `index.js` 及其他 JS 模块。

## 6. GitHub 交付

本轮按用户要求使用新的固定 commit，不以 `main` 作为验收依据。固定 commit 和 Raw 链接由任务最终回复记录；本报告不写入自身 commit，避免自引用。

**本报告生成后未部署、未重启服务、未运行任何真实或假 OneBot、未发送消息。**
