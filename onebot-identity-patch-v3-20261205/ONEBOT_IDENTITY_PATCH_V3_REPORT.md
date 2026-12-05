# OneBot 身份核验 V3 最小修正报告

## 0. 结论

- V3 候选已按《OneBot 身份核验 V3 最小修正》原样生成，输入取自 V2 固定 commit，不取自 `main`。
- V3 候选 SHA256：`82C61515F811F4DE82B22570EEFBE0E1E2ABD0EF45CD25B3901002D521CDDA44`
- V3 候选大小/行数：`993,580 B / 12,770 行`，CRLF，无孤立 LF。
- 静态检查：`node --check` 通过；diff 可干净应用到 V2 输入并复现 V3 候选。
- 离线测试：`19/19 PASS`，无失败项。
- 未部署，未启停 DSH 或任何服务，未启动真实或假 OneBot，未建立真实 WebSocket，未发送消息。
- 未修改生产 `D:\iT\dsh-im-bridge\index.js`、V2 原文件、配置、记忆、日历、will、定时任务或其他插件。

## 1. 输入与基线

| 项目 | 值 |
|---|---|
| V2 固定 commit | `51afbe20466994364fdded4cc3f69ef5906360dc` |
| V2 分支 | `onebot-identity-patch-v2-20261205` |
| V2 输入文件 | `D:\iT\dsh-onebot-patch-20261205\work\v3\V2_FROM_COMMIT.js` |
| V2 输入 SHA256 | `E79567432D1F113BAEF99E4796842DCD56EB7CE56601584F8BC2E84AF148588A` |
| V2 输入大小/行数 | `989,686 B / 12,680 行`；CRLF 12,680；无孤立 LF |
| V2 输入来源 | `https://raw.githubusercontent.com/Leon380265/iT-/51afbe20466994364fdded4cc3f69ef5906360dc/onebot-identity-patch-v2-20261205/PATCHED_INDEX.js` |
| V3 指令 | `D:\iT\dsh-onebot-patch-20261205\work\v3\V3_INSTRUCTION.md` |
| V3 指令 SHA256 | `00B97114F3667E8ED1F7E5F4F8FF231D7F11616F3E1A852E909DFC0D22AD883C` |
| V2 修改前备份 | `D:\iT\dsh-onebot-patch-20261205\candidate-process-binding-v3\backup\PATCHED_INDEX.v2.js` |
| V2 备份 SHA256 | `E79567432D1F113BAEF99E4796842DCD56EB7CE56601584F8BC2E84AF148588A` |
| 旧候选（未覆盖） | `D:\iT\dsh-onebot-patch-20261205\candidate\PATCHED_INDEX.js`，SHA256 `86BDE3FBEF2FFB99EBC51AA814714488ECD9F84D52C3371022FC64CEBC34C4EB` |
| V2 交付候选（未覆盖） | `D:\iT\dsh-onebot-patch-20261205\candidate-process-binding\PATCHED_INDEX.js`，SHA256 `E79567432D1F113BAEF99E4796842DCD56EB7CE56601584F8BC2E84AF148588A` |
| 生产文件 | `D:\iT\dsh-im-bridge\index.js`，SHA256 `35B7B2E553F2B6801B1D99AC819B56DD02BD213B924CF811F5B014F703D07174` |

## 2. 修改范围与锚点

只修改以下四类区域；`localLoginAccount()`、M9 `action()` 身份门、Watchdog 区域均未修改。

| # | 区域 | V2 锚点 | V3 锚点 | 实际内容 |
|---:|---|---|---|---|
| 1 | `node:net` 导入 | L140 `import { connect } from 'node:net';` | L140 `import { connect, isIP } from 'node:net';` | 仅新增 `isIP` 导入；出现次数 1 |
| 2 | 本机地址辅助函数及 `isLocalOneBotUrl()` | L5563–L5572（10 行） | L5563–L5604（42 行） | 新增 `normalizedIpAddress()`、`isLoopbackIpAddress()`；`isLocalOneBotUrl()` 改为 `host === 'localhost' || isLoopbackIpAddress(host)`；代码块 SHA256 `A9CF41C408AAD3883D2F6B1D57CFB3B294459F71C4B288F5545398D37E5DD9EE` |
| 3 | `verifyDesktopOneBotListenerProcess()` 完整替换 | L5588–L5690（103 行，旧签名 `(expectedUin)`） | L5620–L5780（161 行，新签名 `(expectedUin, client)`） | 增加当前 `client.socket` TCP 端点校验、PowerShell 监听/Established 双查询、唯一绑定校验、核验后二次确认；函数块 SHA256 `51DFFDD540D5F7662232F88FC3D9DDB1EAB1BFE4E1B62F30742D1FDBAFC9F135` |
| 4 | M8 两处调用 | L5835、L5850，均为 `verifyDesktopOneBotListenerProcess(localUin);` | L5925、L5940，均为 `verifyDesktopOneBotListenerProcess(localUin, client);` | 两处均只增加 `client` 参数；第一处仍在 M8 本机分支的 `get_login_info`（V3 L5928）之前，第二处仍在该 `get_login_info` 之后；V3 L5956 是远程分支的另一处 `get_login_info`，不属于本机 M8 分支；`verifiedOneBotSocket = client;` 位于 V3 L5972，未删除、未提前 |

补充证据：

- `localLoginAccount()` 起始于 V3 L5605，未修改。
- M8 前后比较 PID/EXE/createdTicks 的逻辑保留；V3 `listenerBefore`、`listenerAfter` 仍参与比较。
- `verifiedOneBotSocket = client;` 前后 17 行上下文与 V2 完全相同，SHA256 均为 `CD26517E22DA31BAE4C396FB434957184764FDA71DEEB3AA516969557D2C0638`。
- M9 `action()` 位于 V2/V3 L2965–L2993，共 29 行；块 SHA256 均为 `459E037037E944E402717B49ED3D6900752E2B795290E079342DDCF3441478F7`，完全一致。

## 3. Diff 统计

| 项目 | 值 |
|---|---|
| diff 文件 | `ONEBOT_IDENTITY_PROCESS_BINDING_V3.diff` |
| diff 大小/SHA256 | `9,760 B / 1F5FA63C63ADD6ECC51502BE2B01FC4D0D5BCDA8738E0E40C9133BE95CA0737A` |
| hunk 数 | 9 |
| 插入/删除 | `108 insertions(+) / 18 deletions(-)` |
| 文件统计 | `1 file changed, 108 insertions(+), 18 deletions(-)`，净增 90 行 |
| 涉及区域 | 全部落在导入、`isLocalOneBotUrl()` 及辅助函数、M7、M8 两处调用四类范围内 |

说明：M7 是从 103 行完整替换为 161 行，因此 `git diff` 在该函数内部形成多个连续 hunk；这不是额外修改区域。以 V2 输入重建预期 V3 文件后，重建结果与 V3 候选逐字节一致（`only_allowed_regions=true`），证明没有四类范围之外的改动。

## 4. 静态检查

| 检查 | 命令/方法 | 结果 |
|---|---|---|
| JavaScript 语法 | `node --check PATCHED_INDEX.js` | 退出码 0 |
| diff 空白错误 | `git apply --check --whitespace=error-all ONEBOT_IDENTITY_PROCESS_BINDING_V3.diff` | 退出码 0 |
| diff 实际应用 | 在 V2 副本上 `git apply --whitespace=error-all` | 退出码 0；应用后 SHA256 为 `82C61515F811F4DE82B22570EEFBE0E1E2ABD0EF45CD25B3901002D521CDDA44`，大小 `993,580 B`，与候选一致 |
| diff 空白诊断 | `git diff --no-index --check V2_FROM_COMMIT.js PATCHED_INDEX.js` | 退出码 1，输出 0 行；`--check` 在文件有差异时返回 1，未报告任何空白错误；另有 `git apply --check --whitespace=error-all` 退出码 0 作为补充 |
| 精确替换 | 从 V3 指令按行号提取 import/local/M7 代码块，与候选逐字符比较 | `import_count=1`、`local_equal=true`、`m7_equal=true`、`call_new_count=2` |
| 修改范围重建 | 对 V2 输入应用四类预期替换，与候选比较 | `only_allowed_regions=true`，逐字节一致 |
| 行尾 | 统计 CRLF/LF | V2 `12,680` 个 CRLF、无孤立 LF；V3 `12,770` 个 CRLF、无孤立 LF |
| V2 原文件未变 | 重新计算 V2 交付候选 SHA256 | `E79567432D1F113BAEF99E4796842DCD56EB7CE56601584F8BC2E84AF148588A` |
| V2 备份 | 重新计算备份 SHA256 | `E79567432D1F113BAEF99E4796842DCD56EB7CE56601584F8BC2E84AF148588A` |
| 生产文件未变 | 重新计算 `D:\iT\dsh-im-bridge\index.js` SHA256 | `35B7B2E553F2B6801B1D99AC819B56DD02BD213B924CF811F5B014F703D07174`，与指令要求一致 |

## 5. 离线测试

- 脚本：`OFFLINE_IDENTITY_TEST.mjs`
- 脚本 SHA256：`746D423CADB70D4C88D226E1786FA26095380AEC2059047A240B263939F9EE5C`
- 执行：`node OFFLINE_IDENTITY_TEST.mjs`
- 结果：`TOTAL=19 PASS=19 FAIL=0`，退出码 0
- 方法：从候选按锚点提取实际函数，mock `cfg`、`readFileSync`、`spawnSync`、`client`；不启动 DSH、不连接 NapCat、不监听/连接真实端口、不发送消息、不调用真实 PowerShell。

| # | 场景 | 实际结果 |
|---:|---|---|
| 1 | 正常 NapCat 监听，当前 WebSocket 服务端连接 PID 一致 | PASS，返回 `pid=4242`、`clientLocalPort=54321`、`clientRemotePort=3001` |
| 2 | 假 WS 占用端口 | PASS，抛出 `OneBot监听进程与NapCat启动记录不一致` |
| 3 | 假 WS 已建立连接，随后 NapCat 接管监听端口 | PASS，抛出 `当前WebSocket连接无法唯一绑定到NapCat服务端进程` |
| 4 | 监听 PID 是 NapCat，但当前 Established 连接 PID 不一致 | PASS，抛出 `当前WebSocket连接无法唯一绑定到NapCat服务端进程` |
| 5 | Established 连接 remotePort 与当前客户端 localPort 不一致 | PASS，抛出 `当前WebSocket连接无法唯一绑定到NapCat服务端进程` |
| 6 | Established 连接 remoteAddress 与当前客户端 localAddress 不一致 | PASS，抛出 `当前WebSocket连接无法唯一绑定到NapCat服务端进程` |
| 7 | Established 连接不存在 | PASS，抛出 `当前WebSocket连接无法唯一绑定到NapCat服务端进程` |
| 8 | 监听端口存在多个 PID | PASS，抛出 `无法读取OneBot监听进程或当前TCP连接归属`；并确认脚本含 `$listeners.Count -ne 1` 唯一性门 |
| 9 | 进程路径、PID、创建时间与 NapCat 记录不一致 | PASS，三种变体均抛出 `OneBot监听进程与NapCat启动记录不一致` |
| 10 | 当前 client 在核验期间被替换 | PASS，抛出 `身份核验期间当前WebSocket连接发生变化` |
| 11 | 当前 client 在核验期间关闭 | PASS，抛出 `身份核验期间当前WebSocket连接发生变化` |
| 12 | `127.0.0.1` 识别为本机 | PASS |
| 13 | `127.0.0.2` 识别为本机 | PASS |
| 14 | `127.255.255.254` 识别为本机 | PASS |
| 15 | `::1` 识别为本机 | PASS |
| 16 | `::ffff:127.0.0.1` 识别为本机 | PASS，归一化为 `127.0.0.1` |
| 17 | `::ffff:7f00:1` 识别为本机 | PASS，归一化为 `127.0.0.1` |
| 18 | 普通公网 IPv4/IPv6 不识别为本机 | PASS，`8.8.8.8`、`2001:db8::1` 均被拒绝 |
| 19 | 非法 URL 安全拒绝 | PASS，抛出 `本机OneBot地址无效` |

完整 mock 参数、预期错误和逐项说明见 `OFFLINE_IDENTITY_TEST_REPORT.md`。

## 6. Watchdog 未变化证据

| 项目 | V2 | V3 |
|---|---|---|
| 区域 | `let watchdogClearing = false;` 至 `async function admit(chat, text, payload) {` 之前 | 同左 |
| 行号 | L7082–L7243 | L7172–L7333 |
| 行数 | 162 | 162 |
| SHA256 | `7C38CAC95765A00EB3C9DC68220C34357A87EBD447F902760638E206B4C1D789` | `7C38CAC95765A00EB3C9DC68220C34357A87EBD447F902760638E206B4C1D789` |
| 比较结果 | — | 逐字节一致 |

## 7. 生产文件未修改证据

| 项目 | 值 |
|---|---|
| 路径 | `D:\iT\dsh-im-bridge\index.js` |
| 大小 | `978,264 B` |
| SHA256 | `35B7B2E553F2B6801B1D99AC819B56DD02BD213B924CF811F5B014F703D07174` |
| 是否与要求一致 | 是 |
| 是否被本次操作写入 | 否；仅执行 `Get-FileHash` 和 `Get-Item` 读取 |

## 8. 行为边界确认

- 未部署 V3 候选。
- 未启动、停止或重启 DSH 及任何服务。
- 未启动真实或假 OneBot。
- 未连接 NapCat WebSocket，未监听或占用 3001 等真实端口。
- 未发送任何 OneBot、QQ 或其他消息。
- 未执行真实 PowerShell `Get-NetTCPConnection`；离线测试中的 `spawnSync` 全部为 mock。
- 未修改生产 `index.js`、V2 原文件、旧候选、配置、记忆、日历、will、定时任务或其他插件。
- 未使用 `main` 作为 V3 输入或验收依据。

## 9. 交付物

目录：`D:\iT\dsh-onebot-patch-20261205\candidate-process-binding-v3\`

| 文件 | 大小 | SHA256 |
|---|---:|---|
| `PATCHED_INDEX.js` | 993,580 B | `82C61515F811F4DE82B22570EEFBE0E1E2ABD0EF45CD25B3901002D521CDDA44` |
| `ONEBOT_IDENTITY_PROCESS_BINDING_V3.diff` | 9,760 B | `1F5FA63C63ADD6ECC51502BE2B01FC4D0D5BCDA8738E0E40C9133BE95CA0737A` |
| `OFFLINE_IDENTITY_TEST.mjs` | 10,676 B | `746D423CADB70D4C88D226E1786FA26095380AEC2059047A240B263939F9EE5C` |
| `OFFLINE_IDENTITY_TEST_REPORT.md` | 5,337 B | `984AE2CEC873B9A0469FB05D965C5D95F331C617DE21816DDD1F5040DB2E55B1` |
| `ONEBOT_IDENTITY_PATCH_V3_REPORT.md` | 本文件 | 由 `SHA256SUMS.txt` 固定 |
| `SHA256SUMS.txt` | 上传前生成 | 覆盖除自身外的交付文件 |

Git 交付分支：`onebot-identity-patch-v3-20261205`。固定 commit 以该分支上传后的 HEAD 为准，并在最终交付说明中给出；不以 `main` 验收。

## 10. 最终判断

V3 已满足“原样替换、静态检查通过、离线测试通过、未部署、未启动服务、未发送消息”的交付条件。当前没有需要按 V3 指令停止交付的失败项；真实 Windows 进程/TCP 查询仍需另行授权后才能验证。
