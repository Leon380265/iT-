# 第十七阶段：证据索引

- 阶段：第十七阶段
- 证据目录：`D:\iT\dsh-recall-readonly-round17-review-20261204\evidence`
- 生成时间：2026-12-04
- 敏感边界：证据中只登记敏感文件名称/大小/ACL；未读取 `.credentials.yaml`、`.env`、`settings.json`、sessions、messages、Cookie/Token/私钥正文。

## 1. 取证命令

| 目的 | 命令/方法 |
|---|---|
| 文件/目录 ACL | `Get-Acl -LiteralPath <path>`；`icacls.exe <path>` |
| 链接对象 ACL | `icacls.exe <link> /L`；`fsutil.exe reparsepoint query <link>` |
| 目录清点 | `Get-ChildItem -LiteralPath D:\iT\dsh-home -Recurse -Directory -Force`；按相对路径/深度/递归文件/字节统计 |
| 哈希 | `Get-FileHash -LiteralPath <file> -Algorithm SHA256` |
| 进程/令牌推断 | `Get-CimInstance Win32_Process`；当前无 DSH/QQ/NapCat 进程，实际 token 未采样 |
| 签名/执行策略 | `Get-AuthenticodeSignature`；`Get-ExecutionPolicy -List` |
| CSV 校验 | `Import-Csv`；检查列数与行数 |

## 2. 证据文件

| 文件 | 大小 | SHA256 | 用途 |
|---|---:|---|---|| `DSH_DATA_DIRECTORY_INVENTORY.csv` | 682699 | `04A5817568866FBFD84C15D7322DA0375573E69494A5F2C5885A2B5E99D734E0` | 2111 行目录记录（含 root） |
| `DSH_DATA_STATISTICS.txt` | 1758 | `6CEE56EE9DA264FEB5F15FDF1C327B9CFEEA7F2CF827C1FEC56A6302C04CB44E` | DSH 数据统计/一级目录汇总 |
| `DSH_HOME_TREE.txt` | 336950 | `79CCE7460DC49416481D47DA09EA5C57429B989A0725760DC5B01C80859FE136` | 2111 行目录树摘要 |
| `DSH_SENSITIVE_FILE_NAME_SCAN.csv` | 80472 | `F355281660BD8F9E8C3421E129FA6EBE94FA54555ED0DD8F1098BFA2A1C0A011` | 敏感文件名扫描（未读正文） |
| `LAUNCHER_ACL_RAW.csv` | 52437 | `F2A26A066A79A22A38965D9661FDB38388A754618E27B1F554F7841D6FA4EBE7` | launcher 相关 160 条 ACE 原始数据 |
| `LAUNCHER_CONFIG_RAW.txt` | 3802 | `8C197B3B0C70E2140B5E6AA0A10B4A2716EA90DAA9C22FC2A120A857407A8B67` | launcher.json/panel.bat/web-ui package.json 原文/哈希/ACL |
| `LAUNCHER_DEPENDENCY_ACL_MATRIX.csv` | 7486 | `3D67C9DC1DE49DF9E194992A974B2F0E3A06A371B6ACF6C4FE0648BE808BB007` | launcher/DSH 依赖节点 ACL 矩阵 |
| `LAUNCHER_ENTRY_RAW.txt` | 8025 | `514F0E61AD9652F44924BE6CA24204DC57856226E6DB1B466F1B1637A7A1862F` | 快捷方式/VBS/生成器原文/哈希/ACL |
| `LAUNCHER_STATIC_REFERENCES.txt` | 5399 | `09678C629AB0B55E9EA4F6684B9AF36F07C4C2E05ADC35FF54D006F92C2E0025` | launcher.ps1 静态引用/执行策略/签名 |
| `NAPCAT_RAW.txt` | 4376 | `2F923F70B49E5412B9CFBCBAC776180858AD8C8DE289D6A55C9C7DB438FF37D1` | NapCat/QQ 文件/ACL/签名/junction |
| `PANEL_DEPENDENCY_RAW.txt` | 12268 | `AC63402742C88BE480EF065AD1BFB366712AD5B9BFEF3D21CC8C88C41FC5104D` | npm/node 路径、panel package、bridge.mjs 写 settings、ACL |
| `SYMLINK_OBJECT_ACL_AUDIT.txt` | 11651 | `599F8B35A4FF98779F3C859FB4BFA84C7A18D2AF7C143C7DF3615F8BB92D5E70` | /L 自测、插件链接、NapCat junction |
## 3. 关键证据结论

| 证据 | 结论 |
|---|---|
| `LAUNCHER_STATIC_REFERENCES.txt` | `launcher.ps1` 491 行、NotSigned；LocalMachine/Process ExecutionPolicy Bypass；无 `Invoke-Expression`/dot-source；有 `Start-Process`、`RunAs`、`Start-Member` |
| `LAUNCHER_CONFIG_RAW.txt` | `launcher.json` 控制 exe/bat/log/health；`panel.bat` 调 `npm run dev:all` |
| `PANEL_DEPENDENCY_RAW.txt` | `web-ui`/`package.json`/`node_modules` AU Modify；`bridge.mjs` 直接写 settings |
| `NAPCAT_RAW.txt` | NapCat 启动器 NotSigned/AU Modify；QQ 签名有效但目录 AU Modify；Hook DLL AU Modify；config Junction AU Modify |
| `SYMLINK_OBJECT_ACL_AUDIT.txt` | `/L` 不跟随目标；插件链接对象/父目录/目标均 AU Modify；NapCat junction 对象 AU Modify |
| `DSH_DATA_STATISTICS.txt` | 2111 目录/37,963 文件/1,277,852,552 B；304 敏感目录标记；1 个 reparse point |
| `LAUNCHER_DEPENDENCY_ACL_MATRIX.csv` | 25 个节点，含程序/代码/数据/链接/入口/父目录 |

## 4. 未取证/未验证

- 未启动 DSH/QQ/NapCat/panel/模型/语音/ComfyUI；外部依赖端口/进程/token 未实测。
- 未读取真实记忆/会话/Cookie/Token/私钥。
- 未修改生产 ACL/Owner/继承、launcher/settings、账户/事务目录。
- 未建隔离 VM、未建 `iT-DSH`/`iT-User`/`iT-Admin`、未执行 57 条测试用例。
- A/B 未选定。
