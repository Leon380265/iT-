# NapCat / OneBot V4 修复前源码证据包

- 包名：`NAPCAT_V4_REPAIR_SOURCE_20261205`
- 生成时间：2026-12-05（主机本地 UTC+08:00）
- 生产包：`D:\iT\dsh-im-bridge`，`dsh-im-bridge@1.59.1`
- 生产入口：`index.js`，993,682 bytes，SHA256 `24AFE88AF7685C12DC04A7A653D75801DD5BF3D4A5D16AC74FFB61B0DE047679`
- 采集方式：只读复制、只读配置读取、只读静态分析；未改生产代码/配置，未创建身份记录，未重启或停止服务，未改白名单，未发送 QQ 消息。
- 运行态基线：复用第二轮 `D:\iT\NAPCAT_POST_LOGIN_AUDIT_20261205` 的结论，不重新扫码、不重新核验端口。

## 先看什么

1. `IDENTITY_AND_ALLOWLIST_SOURCE_MAP.md`：三类问题的源码证据链、行号、调用顺序、A/B 设计比较。
2. `CONFIG_EFFECTIVE_VALUES.md`：当前生效目录、配置哈希、白名单计数与脱敏后的关键字段。
3. `PATCH_DESIGN_REQUIREMENTS.md`：交给龙娘决定的设计约束、验收标准与测试矩阵，不是补丁。
4. `SOURCE_HASHES.txt`：每个源码/配置副本与原始文件的哈希对照。
5. `EVIDENCE_INDEX.md`：逐文件证据索引；`RAW_LINKS.md` 记录 GitHub 固定 commit 与逐文件 Raw 链接。

## 结论速览

| 问题 | 结论 |
|---|---|
| `loginClient` 初始化顺序 | 已在源码层确认：`index.js L9501` 先构造并固化 `workDir`，`deviceProfiles` 到 `L12573` 才构造，`device-profiles.js L76` 的 `load()` 在构造末尾才执行 `apply()`，`index.js L12578` 才把 `cfg.napcat.dir` 改成实际目录。`loginClient` 仍读默认目录 `C:\Users\Administrator\NapCat`，该目录不存在。 |
| 真实 3001 监听 PID 的身份记录 | 当前记录文件缺失；现有写入器只记录启动器直接子进程 `QQ.exe`（通常是 QQ 根进程），V4 却要求记录 PID 等于 3001 的唯一监听 PID（当前为 QQ NodeService）。写入模型与校验模型不一致；一键启动器根本不写记录。报告给出 A（受控启动时记录真实监听 PID）与 B（运行时联合核验）的比较和建议。 |
| `allowUsers/allowGroups` 来源与合并/拒绝 | `cfg.allowUsers/allowGroups` 来自 `cordis.patch.yml`，当前均为空；持久化 `settings.whitelist` 有 2 个有效用户，`settings.groups` 为 0；因此 `effectiveUsers=2`、`effectiveGroups=0`。启动日志“两个都为空、所有入站都会被拒绝”只读了 `cfg`，是误报。私聊拒绝路径最终被 `sendText()` 的收件人门控再次拦下，`denyReply` 实际不会发出。 |

## 重要更正

第二轮报告的“附加风险：当前 `allowUsers` 与 `allowGroups` 均为空，所有入站消息会被拒绝”需要细化为：

- `cfg.allowUsers = []`、`cfg.allowGroups = []`，这是 `cordis.patch.yml` 的默认值。
- `D:\iT\dsh-home\im-bridge\settings.json` 的 `whitelist` 有 **2** 个有效用户，`disabledUsers` 为 **0**，`owners` 为 **1**，且号主在 `whitelist` 内。
- `effectiveUsers()` 返回 `allowedPrivateUsers(settings)`，所以实际私聊有效名单是 **2**，不是 0。
- `settings.groups` 为 **0**，`cfg.allowGroups` 也为 **0**，所以群有效名单仍是 **0**。
- `apply` 的启动告警在 `index.js L917` 只检查 `cfg.allowUsers` 和 `cfg.allowGroups`，没有检查持久化 `settings.whitelist`，所以该告警是**误报**，不能作为“入站必被拒绝”的结论。

这条更正只影响“入站白名单是否为空”的判断，不改变第二轮 `NAPCAT_ONEBOT_CHAIN=BLOCKED` 的结论。

## 目录结构

```text
NAPCAT_V4_REPAIR_SOURCE_20261205/
├─ README.md
├─ IDENTITY_AND_ALLOWLIST_SOURCE_MAP.md
├─ CONFIG_EFFECTIVE_VALUES.md
├─ PATCH_DESIGN_REQUIREMENTS.md
├─ EVIDENCE_INDEX.md
├─ TEST_COVERAGE.md
├─ REDACTION_REPORT.md
├─ SOURCE_HASHES.txt
├─ SHA256SUMS.txt
├─ RAW_LINKS.md                  # 上传后生成/更新
├─ UPLOAD_VERIFICATION.md        # 上传后生成/更新
├─ source/
│  ├─ INDEX_JS_CURRENT.js
│  ├─ DESKTOP_NAPCAT_CURRENT.js
│  ├─ LOCAL_ONEBOT_CURRENT.js
│  ├─ DEVICE_PLATFORM_CURRENT.js
│  ├─ DEVICE_PROFILES_CURRENT.js
│  ├─ LOGIN_CLIENT_IMPLEMENTATION.js
│  ├─ CONTACT_POLICY_CURRENT.js
│  ├─ LOCAL_LOGIN_CURRENT.js
│  ├─ LAUNCHER_PS1_CURRENT.ps1
│  ├─ HIDE_NAPCAT_CONSOLE_CURRENT.ps1
│  ├─ PACKAGE_JSON_CURRENT.json
│  ├─ CORDIS_PATCH_CURRENT.yml
│  ├─ NAPCAT_CONFIG_CURRENT.json
│  └─ NAPCAT_BAT_REDACTED.bat
├─ config/
│  ├─ LAUNCHER_JSON_REDACTED.json
│  ├─ ONEBOT11_CONFIG_REDACTED.json
│  ├─ RUNTIME_DESKTOP_PROFILE_REDACTED.json
│  └─ WEBUI_CONFIG_SAFE_FIELDS.json
├─ tests/
│  ├─ open-contacts.test.js
│  ├─ qq-login-state.test.js
│  └─ nonpayment-policy.test.js
└─ prior_round/
   ├─ 00_FINAL_VERDICT.md
   ├─ 07_IDENTITY_RECORD_AUDIT.md
   └─ 08_CONFIG_PATH_AUDIT.md
```

## 边界与未决事项

- 本包不包含 `webui.json` 原件、OneBot token 原件、Cookie、密码、二维码 URL、完整 QQ 账号或完整群号。
- `config/WEBUI_CONFIG_SAFE_FIELDS.json` 只保留主机、端口、WebUI 开关、2FA 开关、token 存在性/长度/哈希、证书存在性；不包含 token 明文。
- `settings.json` 未上传；只上传计数、布尔关系、哈希和脱敏后的派生结论。
- 当前没有 `desktop-qq-process.json`；本包没有创建、补写或修复它。
- 具体补丁方案、代码改动、是否保留/替换 V4 的记录门，均由龙娘决定。
- GitHub 上传完成后，`RAW_LINKS.md` 与 `UPLOAD_VERIFICATION.md` 会给出固定 commit、每个文件的 Raw URL 和逐文件回读哈希。
