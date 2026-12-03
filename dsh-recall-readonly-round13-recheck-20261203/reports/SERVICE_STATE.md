# SERVICE_STATE（第十三阶段只读快照）

- 采集时间：2026-12-03T22:24:02.3490823+08:00（宿主本地时区 `China Standard Time`，UTC+8）
- 采集方式：只读进程、TCP 监听、文件哈希、符号链接、ACL；未启停、未请求、未修改。
- 原始证据：`evidence/SERVICE_STATE_RAW.txt`

## 当前状态

| 项目 | 值 |
|---|---|
| DSH 进程 | **未运行**；未发现 `DeepSeek Harness` 进程 |
| 55003 / 54998 / 19483 监听 | 无 |
| 8787 监听 | 无 |
| 生产插件入口 | `D:\iT\dsh-home\profiles\desktop\node_modules\dsh-im-bridge` |
| 入口链接类型 | `SymbolicLink`，Target `..\..\..\..\dsh-im-bridge` |
| 生产插件目录 | `D:\iT\dsh-im-bridge` |

> 这是本阶段开始时的真实快照。第十二阶段 20:52 快照曾显示 DSH PID `31476` 运行；当前 DSH 不在运行。本阶段没有启动、停止或重启任何服务，也不对“为什么停止”作推断。

## 生产文件哈希

| 文件 | 字节 | SHA256 |
|---|---:|---|
| `index.js` | 978,578 | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` |
| `console.html` | 615,903 | `EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126` |
| `local-persona-state.js` | 5,223 | `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67` |
| `package.json` | 9,666 | `5C119DAF70F1C9A07C96F58CBD67C53BCBA97E64633D4E8CC8824DC0C8E52EEA` |

`settings.json`：12,868 B / `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B`（只核对哈希，未读正文）。

## 一键启动入口

| 文件 | 字节 | SHA256 | 最后写入 |
|---|---:|---|---|
| `D:\iT\launcher\启动iT.vbs` | 510 | `0FB0BEFBBD48BA37549F4C152E888F16640005C02B2E411C53D8DFFFA7FADB76` | 2026-11-15 17:29:26 |
| `D:\iT\launcher\launcher.ps1` | 22,127 | `E71EFFCFCAACC7E07293E9D6884F78AD9CD9870B994D90D9691CD1FCED7F3882` | 2026-11-17 21:51:44 |
| `D:\iT\launcher\launcher.json` | 1,279 | `E0369098691030D708AE3B5AAD2776D06D3BA2B0B5D3AADFB0EE0E3839ABFE79` | 2026-11-23 19:00:35 |
| `D:\iT\launcher\生成一键启动快捷方式.ps1` | 5,544 | `3B0694CEDD095A1A99B6DA2B42197C51732E5B5C9698B189371FD0DFF15E285C` | 2026-11-15 17:39:12 |

本阶段前后哈希与时间戳均未变：`evidence/LAUNCHER_UNCHANGED.csv`。

## 生产/候选未变

本阶段开始与结束两次指纹比对：

| 对象 | 结果 |
|---|---|
| 三份生产文件 | 8/8 路径（含 package/settings/候选）哈希与字节不变 |
| 三份候选 | 哈希与字节不变 |
| `settings.json` | 哈希不变；未复制正文 |
| 一键启动入口 | 哈希与 mtime 不变 |

证据：`evidence/NO_PRODUCTION_CHANGE.csv`、`evidence/POST_RECHECK_FINGERPRINTS.csv`。

## 结论

- DSH 与 8787 当前未运行；无法在“不启停服务”的约束下做真实宿主请求验证；
- 三份生产文件仍为部署前基线；
- 插件入口仍通过符号链接指向 `D:\iT\dsh-im-bridge`；
- 本阶段没有部署、回滚、启停服务、改 ACL、改生产文件、改 settings 或改一键启动入口。
