# SERVICE_STATE（第十二阶段只读快照）

- 采集时间：2026-12-03T20:52:02.6093508+08:00（宿主本地时钟 UTC+8）
- 采集方式：只读进程、监听端口、文件哈希；未启停、未请求、未修改
- 原始证据：`evidence/SERVICE_STATE_RAW.txt`

## 当前状态

| 项目 | 值 |
|---|---|
| DSH 宿主 PID | `31476` |
| DSH 父 PID | `30288` |
| DSH 版本 | `0.2.2-rc.5` / 产品版本 `0.2.2.0` |
| 监听端口 | `127.0.0.1:55003`、`127.0.0.1:54998`、`127.0.0.1:19483`，均属于 PID `31476` |
| `8787` 监听 | `127.0.0.1:8787`，PID `43824`；不是 DSH 宿主进程，本阶段未触碰 |
| 启动命令 | `DeepSeek Harness.exe --expose-internals ... D:\iT\dsh-home\profiles\desktop ...` |
| 生产插件入口 | `D:\iT\dsh-home\profiles\desktop\node_modules\dsh-im-bridge` |
| 入口链接类型 | `SymbolicLink`，Target `..\..\..\..\dsh-im-bridge` |

## 生产文件哈希

| 文件 | 字节 | SHA256 |
|---|---:|---|
| `index.js` | 978,578 | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` |
| `console.html` | 615,903 | `EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126` |
| `local-persona-state.js` | 5,223 | `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67` |
| `package.json` | 9,666 | `5C119DAF70F1C9A07C96F58CBD67C53BCBA97E64633D4E8CC8824DC0C8E52EEA` |

## 结论

DSH 仍在运行，三份生产文件仍为部署前基线；插件入口仍通过生产符号链接指向 `D:\iT\dsh-im-bridge`。本阶段没有执行部署/回滚脚本，没有启动、停止或重启任何服务。

第十一阶段 GitHub 固定审查目录不包含 `SERVICE_STATE.md`；本文件是第十二阶段的当前快照，不补写第十一阶段历史。

## 边界

- 未读取真实消息、记忆、人格或会话内容。
- 未向生产接口发送请求。
- 未修改生产文件、`settings.json`、ACL。
