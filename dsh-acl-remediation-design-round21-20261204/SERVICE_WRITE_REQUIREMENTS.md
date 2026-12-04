# 服务写权限需求与原子替换要求

## 1. 结论

最小权限不能简单理解成“所有目录都只给管理员”。本系统是代码、配置、运行数据、记忆、缓存和外部服务混在同一盘区的组合，必须按“代码只读、运行数据按进程角色写、配置单写者、事务目录可恢复”来分层。

当前关键矛盾有三个：

1. **代码目录与运行数据目录同源继承**：`D:\iT\launcher`、`dsh-im-bridge` 源码、`digital-life-core` 源码和 `dsh-home` 数据目录都继承同一组 `Authenticated Users:Modify`。
2. **panel 与 bridge 都可能写 `settings.json`**：panel 使用 `fs.writeFileSync` 直接覆盖，bridge 使用 `.tmp` + `renameSync` 原子替换；两者没有共同的写锁或单写者约束。
3. **部分运行路径不在当前 84 路径 ACL 基线中**：例如 panel 的用户级 `D:\iT\dsh-home\digital-life-core\genome.json` 当前不存在；`messages.json`、`memory-hub`、`operation-journal`、`device-sync` 等运行数据也不是全部在基线内。设计时必须把它们纳入角色边界，而不是只看 84 行。

## 2. 组件写权限表

| 组件/进程 | 当前账户证据 | 必须可写（运行数据） | 必须只读（代码/配置/模型） | 原子替换/临时文件 | 目标角色 | 验证状态 |
|---|---|---|---|---|---|---|
| `启动iT.vbs` | 当前会话 Administrator；未运行 | 无 | `launcher.ps1`、`launcher.json`、`panel.bat` | 不适用 | `BUILTIN\Users` 仅 Read/Execute | 源码已核验 |
| `launcher.ps1` | 静态推断管理员；无 live token | `D:\iT\launcher\launcher.log`、`launcher.crash.log`、`panel-stdout.log`、`panel-stderr.log` | `launcher.json`、`panel.bat`、DSH exe | 日志追加；不是数据事务 | 独立 `ADMIN_LAUNCHER` | `STATIC_INFERRED_ADMIN` |
| `panel.bat` / `npm run dev:all` | 继承 launcher 管理员；无 live token | 无（自身只负责启动） | `D:\iT\digital-life-core\web-ui` 源码、`node_modules` | 不适用 | `FUTURE_PANEL_RUN` | `UNKNOWN_LIVE` |
| `8787 bridge.mjs` | 继承 panel 管理员；无 live token | `D:\iT\digital-life-state\state.json`；`D:\iT\digital-life-state\organs`；`D:\iT\dsh-home\im-bridge\settings.json`；用户级 `D:\iT\dsh-home\digital-life-core\genome.json`（当前不存在，按需创建） | `D:\iT\digital-life-core\web-ui` 源码；`D:\iT\dsh-home\im-bridge\friends.json` 读；`digital-life-manual.md` 读 | `state.json` 直接 `fs.writeFileSync`；`settings.json` 直接 `fs.writeFileSync`；`genome.json` 直接 `fs.writeFileSync`；**均非原子** | `FUTURE_PANEL_RUN` | `UNKNOWN_LIVE` |
| `dsh-im-bridge` | 继承管理员；无 live token | `D:\iT\dsh-home\im-bridge` 下 `settings.json`、`messages.json`、`memory-hub`、`importance-index.json`、`handoff-memo.json`、`operation-journal`、`device-sync`、`persona-images`、`voice`、`photos`、`drawings`、`bridge.log`、`stickers` | `D:\iT\dsh-im-bridge` 源码、`assets` 默认只读 | `settings.json` 使用 `.tmp` + `renameSync`；state/操作日志有各自临时/原子路径；需逐文件复核 | `FUTURE_BRIDGE_RUN` | `UNKNOWN_LIVE` |
| `DeepSeek Harness.exe` | 未运行；无 live token | `D:\iT\dsh-home` 的 sessions/storages/cache/attachments/agents；插件数据按安装清单 | `D:\iT\dsh-home\profiles`、`dsh-runtimes`、`D:\iT\agent-memory` 读；settings 读 | `UNKNOWN`；不能把 DSH 的写行为当作已知 | `FUTURE_DSH_RUN` | `UNKNOWN_LIVE` |
| `NapCatWinBootMain.exe` | 未运行；静态继承管理员 | `D:\iT\NapCat.52230.Shell\guild1.db`、`guild1.db-shm`、`debug.log`、`config` | exe、`versions` 读/执行 | SQLite WAL/日志；不是普通文本替换 | `FUTURE_NAPCAT_RUN` | `UNKNOWN_LIVE` |
| `ComfyUI` | 未运行；无 live token | `input`、`output`、`temp`、`user`、日志 | `comfyui` 代码、`custom_nodes`、`models` 读/执行 | `temp`/output 可重命名；模型不写 | `FUTURE_COMFY_RUN` | `UNKNOWN_LIVE` |
| `local-model-server` 8777 | 未运行；端口未监听 | `D:\CodexData\work\qq-local-background-services`；`%LOCALAPPDATA%\local-ai-config.json` | 模型/服务代码（路径 `UNKNOWN`） | 启动状态 JSON 非事务 | `FUTURE_LOCAL_MODEL_RUN` | `UNKNOWN_LIVE` |
| 语音服务 | 未运行；端口未监听 | `D:\iT\dsh-home\im-bridge\voice`；外部缓存 `UNKNOWN` | 语音模型/配置读 | 音频文件写入；缓存按文件替换 | `FUTURE_VOICE_RUN` | `UNKNOWN_LIVE` |
| 诊断监控器（未来） | 未运行 | `D:\iT\dsh-diagnostic\runs`、监控日志、StopFile | 诊断脚本只读 | StopFile 是控制标记；必须不可被非授权账户预创建/替换 | `FUTURE_DIAG_RUN` | `NOT_RUN` |
| 诊断 dumps（未来） | 未运行 | `D:\iT\dsh-diagnostic\dumps` | 无 | 崩溃转储写入；不是原子文本替换 | `FUTURE_DIAG_RUN` | `NOT_RUN` |

## 3. 代码与启动入口只读清单

以下路径应只保留 Read/Execute（普通用户最多 Read/Execute 入口，部署账户临时 Write）：

- `D:\iT\launcher`：`启动iT.vbs`、`launcher.ps1`、`launcher.json`、`panel.bat`、快捷方式生成脚本
- `D:\iT\dsh-im-bridge`：`index.js`、`memory-hub.js`、`importance-index.js`、`agent-isolation.js`、`package.json`、`tools`、`ui`、`locale`、`test`、`docs`
- `D:\iT\digital-life-core`：`index.ts`、`package.json`、`web-ui` 源码、`node_modules`
- `D:\iT\comfyui`：代码、`custom_nodes`、`models`
- `D:\iT\NapCat.52230.Shell`：exe、`versions`、启动脚本
- `D:\iT\scripts`：工具脚本
- 历史诊断目录：只读证据，不应可写

## 4. 运行数据写清单

| 数据类 | 路径示例 | 写角色 | 是否允许普通用户写 | 备注 |
|---|---|---|---|---|
| DSH 运行数据 | `dsh-home\sessions`、`storages`、`cache`、`attachments`、`agents` | `FUTURE_DSH_RUN` | 否 | 会话和缓存可重建，但不得让普通用户注入 |
| bridge 数据 | `dsh-home\im-bridge` 下 messages/memory/importance/handoff/journal/device-sync/persona-images/voice/photos/drawings | `FUTURE_BRIDGE_RUN` | 否 | 包括记忆和人格相关数据；不得被普通用户或诊断账户写 |
| 状态 | `digital-life-state\state.json`、`organs` | `FUTURE_PANEL_RUN`（bridge 读） | 否 | 写入非原子；后续需要单写者或临时文件+rename |
| 插件市场/宠物 | `dsh-home\dsh-market`、`dsh-pet` | 插件管理/对应运行账户 | 否 | 安装时由 deploy 写 |
| ComfyUI IO | `comfyui\input`、`output`、`temp`、`user` | `FUTURE_COMFY_RUN` | 否 | 临时文件/输出可删除自己的文件 |
| NapCat | `NapCat.52230.Shell` 的 DB/log/config | `FUTURE_NAPCAT_RUN` | 否 | SQLite WAL 文件需要同目录写 |
| 日志/缓存 | `launcher` 日志、`dsh-cache`、`im-bridge\bridge.log` | 对应运行账户 | 否 | 日志轮转用对象级 Delete/rename，不给 `FILE_DELETE_CHILD` 全权 |
| 事务/操作日志 | `im-bridge\operation-journal`、`handoff-memo`、`device-sync` | `FUTURE_BRIDGE_RUN` | 否 | 需要原子替换和恢复校验 |
| 诊断输出 | `dsh-diagnostic\runs`、`dumps` | `FUTURE_DIAG_RUN` | 否 | 未来目录当前不存在；创建前必须先落 ACL |
| 沙盒测试 | `dsh-test-lab` | `BUILTIN\Users`/测试账户 | 是（仅沙盒） | 与生产入口、生产数据物理隔离 |

## 5. 原子替换与失败恢复

| 写入点 | 当前方式 | 风险 | 设计要求 |
|---|---|---|---|
| panel `state.json` | `fs.writeFileSync(STATE_PATH, ...)` | 中途断电/崩溃可能留下半截 JSON；下一次读取可能失败 | 单写者；临时文件写入后 `rename`；保留上一版可回退 |
| panel `settings.json` | `fs.writeFileSync(settingsPath, ...)` | 与 bridge 的 `.tmp` + `renameSync` 并发写会互相覆盖 | 指定唯一写者或跨进程锁；写入前后校验 schema 和 mtime |
| panel `genome.json` | `fs.writeFileSync(writeTarget, ...)` | 用户级 genome 目录当前不存在；首次创建时会按父目录 ACL 继承宽权限 | 预创建受保护目录；写入使用原子替换；失败不创建半文件 |
| bridge `settings.json` | `.tmp` + `renameSync` | 比 panel 安全，但仍可能和 panel 竞争 | 保留原子方式；统一写者/锁 |
| bridge `messages.json` | 写入 + 缓存目录可移动 | 日志/消息增长可能截断；缓存迁移时路径变化 | 按文件写入；确保缓存目录 ACL 只给 bridge run |
| `operation-journal` | 运行时写入 | 不是完整数据库事务；断电恢复需扫描 | 保留 journal；设计恢复门；不把“文件存在”当作成功提交 |
| `StopFile`（未来） | 轮询文件存在 | 普通用户预创建可伪造停止；采样 30 秒可能导致最多约 30 秒停止延迟 | 目录不可被非授权账户写；文件带会话 ID；正常停止验证 `META_END` |
| `MONITOR_FAILED.txt`（未来） | 失败标记 | 普通用户可伪造/删除 | 目录受保护；内容和哈希校验；失败停写 |

## 6. 结论

- 代码和启动入口可以且应当改为普通用户只读。
- 运行数据不能一刀切为管理员独占；必须按 DSH、bridge、panel、NapCat、ComfyUI、语音、诊断分别授权。
- 目前 panel 与 bridge 共同写 `settings.json` 的模型不满足最小权限和一致性要求；本轮只记录，不改代码。
- `D:\iT\dsh-home\digital-life-core\genome.json` 是“运行时才创建”的写路径，必须纳入未来 ACL 预创建清单，否则它会在宽继承下生成。
