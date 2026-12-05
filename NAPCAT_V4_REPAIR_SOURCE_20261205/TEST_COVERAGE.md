# 相关测试与覆盖缺口

## 1. 已纳入包内的测试

| 文件 | 类型 | 覆盖点 |
|---|---|---|
| `tests/open-contacts.test.js` | `node:test` + `assert/strict` | `allowedPrivateUsers()` 的 disabled 剔除；`privateInitiativeAllowed()` 在 `open-nonpayment` 下的行为；`recipientDenial()` 对非白名单私聊的拒绝 |
| `tests/qq-login-state.test.js` | `node:test` + `vm` + mock | `readLoginState()` 在未连接时读取本机账号；账号不一致拒绝；`performLocalLogin()` 对已运行 NapCat 的复用；`createNapCatLoginClient().getLoginInfo()` 的认证端点 |
| `tests/nonpayment-policy.test.js` | `node:test` | `open-nonpayment` 归一化时保留 `whitelist/groups/disabledUsers/disabledGroups/owners/ownerPerms` 等权限字段 |

这些文件是生产测试源码的逐字节副本，位于 `tests/`；对应生产路径和哈希见 `SOURCE_HASHES.txt`。

## 2. 已执行结果

执行环境：Windows，主机本地 UTC+08:00；Node.js `v22.23.2`。

命令：

```text
Set-Location D:\iT\dsh-im-bridge
node --test test/open-contacts.test.js test/qq-login-state.test.js
```

结果：

```text
# tests 5
# pass 5
# fail 0
# cancelled 0
# skipped 0
# duration_ms 136.9941
```

说明：

- 这是只读测试运行；没有修改生产源码/配置，没有创建身份记录，没有重启服务，没有发送 QQ 消息。
- `qq-login-state.test.js` 的 `createNapCatLoginClient` 用例通过 `readFile`/`transport` 注入 mock，验证的是 `getLoginInfo()` 的认证路径，不是 `workDir` 的真实路径解析；因此它不能发现本次的目录固化问题。
- `open-contacts.test.js` 用的是测试数据，不读取 `D:\iT\dsh-home\im-bridge\settings.json`；它验证的是 `contact-policy.js` 的纯函数行为。

## 3. 覆盖缺口（重要）

以下路径没有纳入现有测试，属于本次修复前必须补的回归点：

| 缺口 | 为什么重要 | 建议测试方式 |
|---|---|---|
| `loginClient` 构造早于 `deviceProfiles.load()` | 当前 BLK-01 的直接根因；单元测试未覆盖 | 在 `device-profiles.test.js` 或 `local-bridge.test.js` 中注入默认目录/实际目录，断言 `loginClient` 读取的 `workDir` |
| `createNapCatLoginClient` 的 `workDir` 注入 | 现有测试只注入 `readFile`，没有断言 `join(workDir,...)` | 用临时目录/mock `readFile` 捕获路径；测字符串/函数两种形式 |
| `deviceProfiles.load()` 的 `apply` 顺序 | `load()` 在构造函数末尾执行，容易被后续重构破坏 | 用 fake `options.apply` 记录调用时 `cfg.napcat.dir` 的值 |
| `desktop-napcat.rememberProcess()` | 记录对象是启动器直接子进程，不是 listener | mock `spawnSync` 返回不同进程树：native/.bat、QQ 根/NodeService、缺失/多行 |
| `desktopLaunchPlan()` 的 `.bat` 分支 | 当前 profile 就是 `napcat.bat`，parent 是 `cmd.exe` | 断言 `file=cmd.exe`、`args` 形态、`child.pid` 不是 QQ |
| `verifyDesktopOneBotListenerProcess()` | 现有测试没有覆盖 PowerShell 进程/端口查询 | fake `spawnSync` 输出 listener/Process/TCP 行；测唯一/多 listener、PID 复用、四元组不匹配 |
| `setPrivateWhitelist()` | 现有测试没有覆盖面板移除/加回 | 断言 `disabledUsers` 差集、`whitelist` 去重、空列表行为 |
| `patch.groups` 与 `cfg.allowGroups` 回落 | 群移除可能被配置基线重新放行 | 设置 `settings.groups=[]`、`cfg.allowGroups=[G]`，断言 `effectiveGroups()` |
| `recordsAllowed()` 对 disabled 群 | 群分支用 `configuredGroups()`，未过滤 `disabledGroups` | 断言停用群是否仍可记录/读历史 |
| `denyReply` 实际发送 | `sendText()` 二次门控会吞掉拒绝回复 | mock `sendText`/`recipientDenial`，断言是否调用、是否入 outbox |
| 一键启动器 3001 记录 | `Wait-PortReady` 只数端口 owner，不记录 | 在 launcher 测试或受控脚本中 mock `Get-NetTCPConnection`，断言记录器输入 |
| bridge 自启顺序 | `localNapCat.start()` 后立刻 `connectSocket()` | fake start/connect，断言 connect 前记录已写、3001 已就绪 |
| 账号未知的 autoStart | `localLoginAccount(true)` 在核验前要求账号 | 断言 `autoStart=true` 且账号为空时 fail closed 且不写假记录 |

## 4. 回归原则

- 保留现有 5 个通过的测试，不删改断言。
- 新增测试必须能在没有真实 QQ、没有真实 WebUI、没有真实 3001 的环境下运行；进程/端口查询通过注入 fake 输出。
- 测试数据中的账号、群号必须是明显的假号；不要把生产 `settings.json` 或 `webui.json` 复制进测试夹具。
- 任何“修复”都必须先让当前失败用例复现，再让新用例通过；不能只靠手工连接验证。
