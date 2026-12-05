# 脱敏与上传前扫描报告

## 1. 不上传的原始文件

以下文件留在生产机，不进入交付包、不进入 GitHub：

| 文件 | 原因 | 本包替代物 |
|---|---|---|
| `D:\iT\NapCat.52230.Shell\config\webui.json` | 含 WebUI token、`autoLoginAccount` 等敏感字段 | `config/WEBUI_CONFIG_SAFE_FIELDS.json`（只保留 host/port/开关/token 存在性/长度/哈希/证书存在性） |
| `D:\iT\dsh-home\im-bridge\settings.json` | 含完整账号、号主、用户备注等 | `CONFIG_EFFECTIVE_VALUES.md` 只给计数、布尔关系和哈希 |
| `D:\iT\NapCat.52230.Shell\config\onebot11_<QQ>.json` 原件 | 文件名含账号；可能含 token | `config/ONEBOT11_CONFIG_REDACTED.json`（文件名与 token 字段脱敏；当前 token 原值为空） |
| `D:\iT\launcher\launcher.json` 原件 | `napcat.args` 含 10 位 QQ 账号 | `config/LAUNCHER_JSON_REDACTED.json`（`args` 改为 `<QQ_REDACTED>`） |
| `D:\iT\NapCat.52230.Shell\napcat.bat` 原件 | 启动参数含 QQ 账号 | `source/NAPCAT_BAT_REDACTED.bat`（账号改为 `<QQ_REDACTED>`） |
| `D:\iT\dsh-home\im-bridge\device-sync\profiles\runtime-desktop.json` 原件 | `accessToken` 字段可能含令牌 | `config/RUNTIME_DESKTOP_PROFILE_REDACTED.json`（当前原值为空） |

## 2. 本包内的敏感字段处理

- `WEBUI_CONFIG_SAFE_FIELDS.json`：
  - 保留 `host`、`port`、`disableWebUI`、`enable2FA`、`tokenPresent`、`tokenLength`、`tokenSha256`、`certPemExists`、`keyPemExists`；
  - 不保留 `token` 明文、`autoLoginAccount` 值、`totpSecret` 值、`ipWhitelist/ipBlacklist` 值；
  - 顶层字段名列表只用于说明文件结构，不含值。
- `ONEBOT11_CONFIG_REDACTED.json`：
  - 文件名不含账号；
  - `httpServers[].token` / `websocketServers[].token` 已脱敏；当前原值为空；
  - `websocketClients` 为空。
- `LAUNCHER_JSON_REDACTED.json`：
  - `napcat.args` 改为 `<QQ_REDACTED>`；其他路径/端口/时序保留，用于证明启动器行为。
- `NAPCAT_BAT_REDACTED.bat`：
  - QQ 参数改为 `<QQ_REDACTED>`；其余命令保留。
- `SOURCE_HASHES.txt`：
  - 源路径中的 `onebot11_<QQ>.json` 账号文件名已替换为 `<QQ_REDACTED>`；
  - 不包含完整账号。

## 3. 扫描结果

扫描对象：本包内全部文件（报告生成前 30 个文件；后续报告/哈希文件会再次扫描）。

| 检查 | 方法 | 结果 |
|---|---|---|
| 实际 QQ 账号明文 | 用生产账号精确匹配全部文件 | **0 hits** |
| WebUI token 明文 | 用生产 token 精确匹配全部文件（不打印 token） | **0 hits** |
| `password/cookie/Authorization: Bearer/token="..."` 形态 | 正则扫描 | **0 hits** |
| 完整群号 | 本包未包含 `settings.json`；测试数据为假号 | 未发现生产群号 |
| 二维码 URL / Cookie / 密码 | 本包未包含运行态日志/配置原件 | 未发现 |

说明：扫描使用只读 `Select-String`，没有把 token 或账号写入命令行输出；`actual_token_hits=0`、`actual_qq_hits=0` 是扫描时的计数。

## 4. 仍需注意

- `tests/` 中的 `12345678`、`23456789` 等是测试假号，不是生产账号。
- `prior_round/` 中的报告使用 `3200****84` 形式，已经是掩码；不是完整账号。
- `source/INDEX_JS_CURRENT.js` 是生产源码原文，可能包含代码中的示例号/正则；这些不是运行态凭据。上传前已按上述精确匹配确认不含生产账号/token。
- GitHub 上传后仍需逐文件 Raw 回读并比对哈希；如果 GitHub 对 Markdown/文本换行做了转换，以 `UPLOAD_VERIFICATION.md` 的实际回读结果为准，不能只信本地哈希。
