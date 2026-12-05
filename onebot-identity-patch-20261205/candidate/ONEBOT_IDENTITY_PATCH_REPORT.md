# ONEBOT_IDENTITY_PATCH_REPORT

> 阶段：候选补丁制作与静态核验。未部署，未重启，未连接真实或假 OneBot，未发送消息。

## 1. 固定源码版本

| 项目 | 值 |
|---|---|
| 生产文件 | `D:\iT\dsh-im-bridge\index.js` |
| 生产大小 | 978,264 bytes |
| 生产 SHA256 | `35B7B2E553F2B6801B1D99AC819B56DD02BD213B924CF811F5B014F703D07174` |
| 用户指定 SHA256 | `35B7B2E553F2B6801B1D99AC819B56DD02BD213B924CF811F5B014F703D07174` |
| 版本门 | PASS |
| 源码依据 commit | `6a87fc747bb9d7481e5622400b8c094e82211818` |
| 源码依据 Raw | `https://raw.githubusercontent.com/Leon380265/iT-/6a87fc747bb9d7481e5622400b8c094e82211818/onebot-identity-patch-source-20261205/ONEBOT_IDENTITY_PATCH_SOURCE.md` |

候选来源 `ORIGINAL_INDEX.js` 是生产文件的只读副本，SHA256 与生产文件一致；生产文件未被修改。

## 2. 候选产物

| 文件 | 大小 | SHA256 |
|---|---:|---|
| `PATCHED_INDEX.js` | 984,557 bytes | `86BDE3FBEF2FFB99EBC51AA814714488ECD9F84D52C3371022FC64CEBC34C4EB` |
| `ONEBOT_IDENTITY_MINIMAL_PATCH.diff` | 16,665 bytes | `4F8C4F0122A320032A0F8EC3620BB5A117DBA13E32F19FF5FF862339E9B55D57` |
| `ONEBOT_IDENTITY_PATCH_REPORT.md` | 见 `SHA256SUMS.txt` | 见 `SHA256SUMS.txt` |

候选文件行尾：CRLF；`bareLf=0`。

## 3. 六处修改与锚点

| 编号 | 修改 | 生产原始锚点 | 候选位置 |
|---|---|---|---|
| M1 | 增加 `verifiedLocalAccountId`、`verifiedOneBotSocket` | L1057–L1058 | L1058–L1059 |
| M2 | `request()` 开头增加未核验拦截 | L2973 | 插入后从 L2976 起 |
| M3 | 用 `isLocalOneBotUrl()` + 新 `localLoginAccount()` 替换原单行函数 | L5523 | L5541–L5564 |
| M4 | 完整替换 `connectSocket()` | L5580–L5648（69 行） | L5621 起（260 行） |
| M5 | 删除 `payload.self_id` 对 `lastSelfId` 的写入 | L6392 | 已删除 |
| M6 | 账号切换时清除旧核验状态 | L9480–L9481 | L9711–L9714 |

六处锚点均唯一命中；没有使用模糊匹配或自行改写。

## 4. 代码来源一致性

以下代码块从用户提供的指令原文中提取，并与候选文件中的实际代码块逐字节比较：

| 代码块 | 行数 | SHA256 | 候选一致 |
|---|---:|---|---|
| M1 新变量 | 4 | `5E6C98DE578BD5211045C929AE8FA1A19AABDFD036A0AE1CAAB1AC22AEF21C17` | 是 |
| M2 `request()` 插入 | 16 | `CF415706ADAC93FDBFD035110B1AE9C737C943CC4C10356096D702503F66E0D1` | 是 |
| M3 新账号函数 | 24 | `32C5453DE7D9A4528C26965B61E6688D43DDAC3514C538112B50A7DDD3B2DD95` | 是 |
| M4 新 `connectSocket()` | 260 | `07B0D23650402A11E265558B9B7420812F0EF50AF6F49BF099B955128DB6DFA0` | 是 |
| M6 账号切换新块 | 4 | `C9F516368398DACF81B1FB6275CD3632693A94F763C481CAF9FC490F9C92F645` | 是 |

没有豆包自行生成、重写、压缩、格式化或补全的代码。

## 5. 静态检查结果

| 检查 | 结果 |
|---|---|
| 候选来源 SHA256 与固定生产版本一致 | PASS |
| 六处修改锚点准确命中 | PASS（6/6） |
| `node --check PATCHED_INDEX.js` | PASS（退出码 0） |
| `git diff --check` | PASS（临时对照仓库，退出码 0） |
| diff 仅涉及 `index.js` | PASS（1 个文件） |
| diff hunk 数量 | 6 |
| diff 统计 | +262 / -29 |
| 新 `connectSocket()` 与给定原文逐字节一致 | PASS |
| 新 `localLoginAccount()` 与给定原文逐字节一致 | PASS |
| 旧 `localLoginAccount()`、旧 `connectSocket()` 已不存在 | PASS |
| 旧 `payload.self_id` 写入行已不存在 | PASS |
| `lastSelfId = verifiedUin` 仅 1 处 | PASS |
| `verifiedLocalAccountId` 四个关键标记各 1 处 | PASS |
| `recoverNapCat()` 的 `localLoginAccount(true)` 仅 1 处 | PASS |
| `localLoginAccount()` 的 `required=true` 分支只读 `verifiedLocalAccountId` | PASS |
| `required=false` 仍保留 `lastSelfId || cfg.napcat.qq` 原行为 | PASS |
| 身份核验前 `request()` 仅放行 `get_login_info`、`get_status` | PASS |
| 身份核验前 `connectSocket()` 不执行 outbox/catch-up/Qzone 恢复 | PASS（静态路径核对） |
| 账号切换同时清空 `lastSelfId`、`verifiedLocalAccountId`、`verifiedOneBotSocket` | PASS |

## 6. 语义核对

1. `payload.self_id` 不再写入 `lastSelfId`；普通事件无法直接改变生产账号身份。
2. `lastSelfId` 的新写入点只有身份核验成功后的 `lastSelfId = verifiedUin`，以及原有登录状态读取/账号切换清空路径。
3. 本机恢复门 `recoverNapCat()` 使用 `localLoginAccount(true)`；该分支只返回 `verifiedLocalAccountId`，不再回退到 `lastSelfId`。
4. 身份核验前，`request()` 只允许 `get_login_info`、`get_status`，其他本机 OneBot API 返回 `ONEBOT_IDENTITY_UNVERIFIED`。
5. 身份核验前，`connectSocket()` 不执行 `flushOutbox()`、`catchUpMissedMessages()`、Qzone 恢复；这些逻辑位于 `activateVerifiedSocket()`，该函数要求 `verifiedOneBotSocket === client`。
6. 本机路径先通过 `loginClient.getStatus()` / `getLoginInfo()` 读取 NapCat 实际登录账号，再与 OneBot `get_login_info` 的 `user_id` 比对；不一致时连接失败。
7. 远程 OneBot 保留原有连接方式和 5–20 位账号格式兼容性。
8. `onClose()` 清除 `verifiedOneBotSocket`；`verifiedLocalAccountId` 保留到账号切换时清空。
9. 账号切换时清空 `lastSelfId`、`verifiedLocalAccountId`、`verifiedOneBotSocket`，避免旧账号状态被新账号复用。
10. 没有修改 `local-onebot.js`、NapCat 配置、DSH 配置、settings、记忆、will、日历或定时任务。

## 7. 安全扫描

| 检查 | 结果 |
|---|---|
| `secretlint` 14.1.0 扫描 `PATCHED_INDEX.js` 与 diff | 退出码 0，未发现 secret |
| 本地补充规则：私钥、AWS/GitHub/OpenAI/Slack token、Bearer 字面量、password/token 字面量 | 0 命中 |
| 针对性 QQ/uin/self_id 数字字面量扫描 | 0 命中 |
| 宽泛 5–12 位连续数字扫描 | 219 行命中，均为超时、端口、尺寸、版本号、颜色值等常量；未发现账号字面量 |

GitHub 托管 secret scanning 未启用 GHAS，未把它当作通过依据。

## 8. GitHub 固定提交与 Raw

- 上传后只使用固定 commit 的 Raw，不使用可移动的 `main` 作为验收依据。
- 固定 commit、各文件 Raw 链接及远端 SHA256 由交付消息提供。
- 本地 SHA256 见第 2 节；远端 SHA256 在固定 commit 回读后核对。

## 9. 边界声明

本阶段只制作候选，不部署。未修改生产 `index.js`，未修改 `local-onebot.js` 或其他插件，未修改 NapCat/DSH/settings，未修改记忆、will、日历或定时任务；未重启、停止或启动 DSH、bridge、NapCat；未启动真实或假 OneBot；未向小鱼发送消息；未执行真实工具调用。等待龙娘审查。
