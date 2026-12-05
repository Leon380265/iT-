# 证据索引

- 生产源码根：`D:\iT\dsh-im-bridge`
- 生产启动器：`D:\iT\launcher`
- NapCat 安装：`D:\iT\NapCat.52230.Shell`
- 运行时数据：`D:\iT\dsh-home\im-bridge`
- 逐文件哈希：`SOURCE_HASHES.txt`
- GitHub Raw：上传后见 `RAW_LINKS.md`；逐文件回读见 `UPLOAD_VERIFICATION.md`

## 1. `loginClient` 初始化顺序

| 包内文件 | 原始来源 | 关键行 | 证明 |
|---|---|---|---|
| `source/INDEX_JS_CURRENT.js` | `D:\iT\dsh-im-bridge\index.js` | L301-L337、L9501-L9502、L12573-L12582、L12625-L12626 | 配置归一化；`loginClient` 先构造；`deviceProfiles` 后构造；`apply` 改 `cfg.napcat.dir`；启动顺序 |
| `source/DEVICE_PROFILES_CURRENT.js` | `D:\iT\dsh-im-bridge\device-profiles.js` | L21-L45、L76 | `createDeviceProfiles()` 构造末尾 `load()`；`load()` 内 `apply()`；`apply` 才写回路径 |
| `source/DEVICE_PLATFORM_CURRENT.js` | `D:\iT\dsh-im-bridge\device-platform.js` | L9-L13、L22 | 默认 `napcatDir = join(homedir(),'NapCat')`；桌面工厂选择 |
| `source/LOGIN_CLIENT_IMPLEMENTATION.js` | `D:\iT\dsh-im-bridge\napcat-login-client.js`（本机实现，非第三方） | L77-L84 | `workDir` 字符串闭包；`join(workDir,'config','webui.json')`；`WEBUI_CONFIG` 错误 |
| `source/LOCAL_LOGIN_CURRENT.js` | `D:\iT\dsh-im-bridge\local-login.js` | L17、L20 | 扫码/快捷登录复用同一 `loginClient`，旧目录同样影响 |
| `source/LOCAL_ONEBOT_CURRENT.js` | `D:\iT\dsh-im-bridge\local-onebot.js` | L2-L8 | OneBot token 读取使用调用时 `napcatDir`，不是 `loginClient`；用于排除“token 读取器”误判 |
| `config/RUNTIME_DESKTOP_PROFILE_REDACTED.json` | `D:\iT\dsh-home\im-bridge\device-sync\profiles\runtime-desktop.json` | 全部 | profile 实际 `napcatDir`、`launcher`、`configured`、`tokenConfigured` |
| `prior_round/08_CONFIG_PATH_AUDIT.md` | 第二轮报告 | 全部 | 受控对比：默认目录 `WEBUI_CONFIG`，实际目录 `isLogin=true` |

## 2. 真实 3001 监听 PID 与身份记录

| 包内文件 | 原始来源 | 关键行 | 证明 |
|---|---|---|---|
| `source/INDEX_JS_CURRENT.js` | `index.js` | L5621-L5782、L5896-L5977 | V4 记录路径/字段/PID/exe/ticks/TCP 四元组校验；`verifySocketIdentity` 层级 |
| `source/INDEX_JS_CURRENT.js` | `index.js` | L5606-L5617、L5971-L5974 | `localLoginAccount(required)` 在核验前要求 `verifiedLocalAccountId`；核验成功才赋值 |
| `source/DESKTOP_NAPCAT_CURRENT.js` | `desktop-napcat.js` | L6-L18、L21-L48 | `desktopLaunchPlan` 的 native/.bat 分支；`rememberProcess` 只记录直接子进程；记录 schema |
| `source/LAUNCHER_PS1_CURRENT.ps1` | `D:\iT\launcher\launcher.ps1` | L88-L93、L290-L297、L349-L355、L388 | 端口 owner 查询；`Wait-PortReady` 只数 owner；NapCat 启动/等待；DSH 启动；不写记录 |
| `config/LAUNCHER_JSON_REDACTED.json` | `D:\iT\launcher\launcher.json` | 全部 | `readyPorts`、`processNames`、`napcat.exe`、`workDir`；账号参数已脱敏 |
| `source/HIDE_NAPCAT_CONSOLE_CURRENT.ps1` | `tools/hide-napcat-console.ps1` | L16-L24 | 隐藏控制台会读 `LaunchRecord`，但它不是身份记录写入器 |
| `prior_round/07_IDENTITY_RECORD_AUDIT.md` | 第二轮报告 | 全部 | 记录缺失、进程树 `25156 -> 2116 -> 24680`、记录根 PID 与 listener PID 不一致 |
| `prior_round/00_FINAL_VERDICT.md` | 第二轮报告 | 全部 | `NAPCAT_ONEBOT_CHAIN=BLOCKED`、三层阻塞、复用基线 |

## 3. `allowUsers/allowGroups` 来源与拒绝

| 包内文件 | 原始来源 | 关键行 | 证明 |
|---|---|---|---|
| `source/CORDIS_PATCH_CURRENT.yml` | `D:\iT\dsh-im-bridge\cordis.patch.yml` | 全部 | 默认 `allowUsers: []`、`allowGroups: []`、`groupRequireAt: true` |
| `source/INDEX_JS_CURRENT.js` | `index.js` | L301-L337、L1848-L1859、L1992、L2096 | 配置归一化；settings 默认值；whitelist/groups 解析 |
| `source/INDEX_JS_CURRENT.js` | `index.js` | L2178-L2200 | `setPrivateWhitelist`、`effectiveUsers`、`configuredGroups`、`effectiveGroups` |
| `source/INDEX_JS_CURRENT.js` | `index.js` | L8538-L8545、L8660、L6905-L6921 | 入站门；`handlePayloadCore` 群/私聊拒绝分支 |
| `source/INDEX_JS_CURRENT.js` | `index.js` | L5305-L5309、L8424 | `sendText`/`queueOutgoing` 的 `recipientDenial` 二次门控；`denyReply` 实际被吞 |
| `source/INDEX_JS_CURRENT.js` | `index.js` | L917-L918、L8082-L8084、L9660-L9662、L9967-L9968、L9819-L9823、L9741-L9749 | 启动误报告警；状态 `allowUsers/allowGroups`；面板写入私聊/群/停用群/号主 |
| `source/CONTACT_POLICY_CURRENT.js` | `contact-policy.js` | L1-L11、L26-L31、L40-L45 | `allowedPrivateUsers` 去重/校验/剔除 disabled；`recipientDenial`；号主白名单命令 |
| `tests/open-contacts.test.js` | `test/open-contacts.test.js` | 全部 | 纯函数级白名单/主动联系/拒绝测试 |
| `config/WEBUI_CONFIG_SAFE_FIELDS.json` | `webui.json`（安全派生） | 全部 | token 存在性/长度/哈希；host/port/2FA/证书存在性；不含明文 |
| `config/ONEBOT11_CONFIG_REDACTED.json` | `onebot11_<QQ>.json`（脱敏） | 全部 | 3000 HTTP、3001 WS、host 127.0.0.1、enable、token 空、websocketClients 空 |
| `CONFIG_EFFECTIVE_VALUES.md` | 本包派生 | 全部 | 当前 `effectiveUsers=2`、`effectiveGroups=0`；`settings.json` 哈希/计数；启动器/运行态基线 |

## 4. 测试与验证

| 包内文件 | 原始来源 | 证明 |
|---|---|---|
| `tests/qq-login-state.test.js` | `test/qq-login-state.test.js` | `readLoginState`/`performLocalLogin`/`createNapCatLoginClient.getLoginInfo` 的现有测试；不覆盖 `workDir` 路径 |
| `tests/nonpayment-policy.test.js` | `test/nonpayment-policy.test.js` | 权限归一化保留白名单/号主字段 |
| `TEST_COVERAGE.md` | 本包派生 | 已运行 5 项测试全过；列出未覆盖路径和回归建议 |
| `SOURCE_HASHES.txt` | 本包派生 | 源文件与副本逐字节/脱敏哈希对照 |
| `SHA256SUMS.txt` | 本包派生 | 交付包整体完整性清单 |
| `REDACTION_REPORT.md` | 本包派生 | 未上传原件、脱敏字段、扫描结果 |

## 5. 包内文件性质

- `source/*_CURRENT.*`：生产源码/脚本的逐字节副本（`SOURCE_HASHES.txt` 标 `EXACT`）。
- `source/LOGIN_CLIENT_IMPLEMENTATION.js`：`napcat-login-client.js` 的逐字节副本；它是本机实现，不是第三方包。若龙娘需要第三方实现，另行提供。
- `config/*_REDACTED.*`：脱敏副本，不能当作生产原件；哈希差异已记录。
- `config/WEBUI_CONFIG_SAFE_FIELDS.json`：安全派生视图，不是 `webui.json` 的替代运行配置。
- `prior_round/*`：第二轮报告原文副本，只用于复用结论；本轮没有重新采集运行态。
- `tests/*`：生产测试源码副本，用于独立复核；本轮只运行了 `open-contacts` 与 `qq-login-state` 两项。
