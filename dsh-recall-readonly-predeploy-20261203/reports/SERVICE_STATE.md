# 生产服务状态证据

采集时间：`2026-12-03T15:54:32.2163048+08:00`

本文件只记录只读查询结果。没有启动、停止、重启或重载任何进程、服务、插件。

## 1. 进程树

| PID | 父 PID | 进程 | 关键命令行 | 归属 |
|---:|---:|---|---|---|
| `30288` | `45196` | `DeepSeek Harness.exe` | `"C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\DeepSeek Harness.exe"` | DSH 主进程 |
| `31476` | `30288` | `DeepSeek Harness.exe` | 同上，附加 `--expose-internals ...\dsh-desktop-host\lib\index.js ... D:\iT\dsh-home\profiles\desktop ...` | DSH 宿主/Web |
| `45196` | `47376` | `powershell.exe` | `-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "D:\iT\launcher\launcher.ps1"` | launcher |
| `46668` | `32140` | `node.exe` | `concurrently -n bridge,web ...` | digital-life-core web-ui |
| `39332` | `47536` | `node.exe` | `npm run bridge` | digital-life-core web-ui |
| `41320` | `39332` | `cmd.exe` | `/d /s /c node server/bridge.mjs` | digital-life-core web-ui |
| `43824` | `41320` | `node.exe` | `node server/bridge.mjs` | 8787 只读桥 |
| `39756` | `37756` | `node.exe` | `vite` | digital-life-core web-ui 前端 |
| `32228` | `39756` | `esbuild.exe` | `--service=0.25.12 --ping` | Vite 依赖服务 |

## 2. 监听端口

| 地址 | 端口 | OwningProcess | 归属/验证 |
|---|---:|---:|---|
| `127.0.0.1` | `55003` | `31476` | DSH Web；HEAD `/` 返回 `401 Unauthorized` |
| `127.0.0.1` | `54998` | `31476` | DSH Web；HEAD `/` 返回 `401 Unauthorized` |
| `127.0.0.1` | `19483` | `31476` | DSH Web；HEAD `/` 返回 `401 Unauthorized` |
| `127.0.0.1` | `8787` | `43824` | digital-life-core 只读数据桥；不是 `dsh-im-bridge` 插件 |

**重要纠正：** `8787` 的命令行 `node server/bridge.mjs` 来自 `D:\iT\digital-life-core\web-ui`，是 Life-OS 只读数据桥。`dsh-im-bridge` 插件由 DSH 主进程加载，部署后要让 DSH 重新加载，不能只重启 8787。

## 3. DSH 与插件

| 项目 | 值 |
|---|---|
| DSH FileVersion | `0.2.2-rc.5` |
| DSH ProductVersion | `0.2.2.0` |
| DSH profile | `D:\iT\dsh-home\profiles\desktop` |
| 插件依赖声明 | `"dsh-im-bridge": "link:D:/iT/dsh-im-bridge"` |
| node_modules 链接 | `D:\iT\dsh-home\profiles\desktop\node_modules\dsh-im-bridge` → `D:\iT\dsh-im-bridge`（SymbolicLink） |
| 链接内 `index.js` | 978,578 B，`865B23D1...AB086A` |
| 链接内 `console.html` | 615,903 B，`EA10BDF2...7A6126` |
| 生产 `package.json` | `1.59.1`，9,666 B，`5C119DAF...EEA` |

## 4. 启动入口

| 项目 | 值 |
|---|---|
| 快捷方式 | `C:\Users\Administrator\Desktop\一键启动iT.lnk` |
| Target | `C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe` |
| Arguments | `-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "D:\iT\launcher\launcher.ps1"` |
| WorkingDirectory | `D:\iT\launcher` |
| `launcher.ps1` | 22,127 B，`E71EFFCF...F3882` |
| `panel.bat` | 68 B，`4F3FA91B...97B6` |

`launcher.ps1` 的“双击=重启”逻辑会清理既有 DSH 进程树，并清理/启动 8787、5173 相关进程。未来部署的重启范围必须按这条启动链评估。

## 5. 服务控制结论

- 当前 DSH、8787、Vite 均在运行。
- 本阶段没有服务控制授权，未执行任何启停或重载。
- 真正需要重载的是 DSH 插件宿主（`30288/31476`），不是 8787 数据桥。
- 在 `BLK-01` 未解决前，不进入服务控制阶段。
