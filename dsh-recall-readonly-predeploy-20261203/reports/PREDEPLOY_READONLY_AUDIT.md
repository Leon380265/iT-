# R9 生产部署前只读审计报告

- 审计时间：2026-12-03 15:54:32 +08:00（采集时刻）
- 审计性质：只读；不是部署授权
- 候选来源：`e338472249cda9c745162cc430ad53bf7578a7df`
- 最终判定：**NO-GO / BLOCKED**，原因见 `DEPLOYMENT_BLOCKERS.md` 的 `BLK-01`

## 1. 审计范围与方法

本阶段只做以下动作：

1. 读取生产三文件、候选两文件和实际加载路径的元数据、哈希、ACL。
2. 读取进程、TCP 监听、快捷方式和启动脚本，不启动、不停止、不重启。
3. 复制生产与候选副本到独立预部署目录，设置副本只读，做模拟恢复校验。
4. 生成候选/生产 diff、依赖清单、部署清单、回滚方案和脚本。
5. 所有证据限制在 `D:\iT\dsh-recall-readonly-predeploy-20261203`。

本阶段明确没有：

- 修改生产 `index.js`、`console.html`、`settings.json`。
- 启停 DSH、8787、Vite 或任何插件。
- 读写真实 `features.json`、memory-hub、人格、会话、记忆索引、生活状态、情绪/表达状态。
- 运行 `DEPLOY.ps1` 或 `ROLLBACK.ps1`。
- 把 `settings.json` 原文上传 GitHub 或打进 zip。

## 2. 候选与生产当前真实值

### 2.1 生产文件

| 文件 | 字节 | UTC+8 修改时间 | 属性 | SHA256 |
|---|---:|---|---|---|
| `D:\iT\dsh-im-bridge\index.js` | 978,578 | `2026-12-02T13:36:54.0698962+08:00` | `Archive, NotContentIndexed` | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` |
| `D:\iT\dsh-im-bridge\console.html` | 615,903 | `2026-11-12T23:13:36.1913722+08:00` | `Archive` | `EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126` |
| `D:\iT\dsh-home\im-bridge\settings.json` | 12,868 | `2026-11-27T19:47:40.7600224+08:00` | `Archive, NotContentIndexed` | `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B` |

三文件均与历史基线一致，未发现哈希漂移或人工替换。

### 2.2 候选文件

| 文件 | 字节 | SHA256 |
|---|---:|---|
| `D:\iT\dsh-recall-readonly-round9-patch-20261203\index.js` | 981,561 | `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862` |
| `D:\iT\dsh-recall-readonly-round9-patch-20261203\console.html` | 630,095 | `25175210BE548DB24E816E3DAEB9A54436BA208A4CCC5CC3B39AD6B949001B88` |

两个候选文件均符合固定值。候选包没有 `package.json`；候选 `index.js` 运行时读取生产 `package.json`，生产插件版本为 `1.59.1`。

### 2.3 实际加载路径

DSH 的 profile 依赖项 `dsh-im-bridge` 是符号链接：

`D:\iT\dsh-home\profiles\desktop\node_modules\dsh-im-bridge -> D:\iT\dsh-im-bridge`

链接内读取到的 `index.js`、`console.html`、`package.json` 哈希与生产源一致。部署目标必须是 `D:\iT\dsh-im-bridge`，不能误替换 `node_modules` 下的链接或缓存副本。

## 3. 候选与生产差异

| 文件 | insertions | deletions | 主要变化 |
|---|---:|---:|---|
| `index.js` | 166 | 28 | 桌面端 `inject` 增加 `connection`；`rejectFeatureRequest()` 认证失败关闭；`/im-bridge/features` 与动态子路由接入认证；`memory-hub` 响应拆分；`featureSnapshot()` 移除旧 `memoryHub`；`localCurrentPersonaState` 改为显式持久化门控；子 Agent 只读判定与 `rememberContextUsage` 门控调整 |
| `console.html` | 225 | 7 | R9 `getValidHubKeys()` 三态校验；`load()`、`requestHubSnapshot()`、`sharedMemoryMarkup()`、写操作、重试路径的状态机；旧 snapshot 晚到拒绝；故障/空列表/重试 UI 分离 |

完整 diff 证据：

- `reports/INDEX_CANDIDATE_DIFF.txt`
- `reports/CONSOLE_CANDIDATE_DIFF.txt`
- `reports/LOCAL_PERSONA_STATE_DIFF.txt`

### 3.1 关键契约核对

| 项目 | 结果 |
|---|---|
| `console.html` 使用的 18 个 features 子路由 | 全部存在于候选 `index.js` 的 25 个动态路由列表中；`MISSING=` |
| `memory-hub` snapshot | 候选返回 `{ok:true,memoryHub:...}`，候选 console 只从 `r.memoryHub` 取值，匹配 |
| `memory-hub` search/consolidate/forget/clear | 候选返回 `{ok:true,result:...}`；console 的写操作成功后重新 `load()` 再显式 snapshot，匹配 |
| `featureSnapshot()` 移除 `memoryHub` | 当前生产 `console.html` 未引用 `featureData.memoryHub`；旧备份中仍有历史引用，不属于当前运行时消费者 |
| `connection` 运行时服务 | 候选 `inject` 需要 `connection`；DSH `0.2.2-rc.5` 的已安装插件 `dsh-whale-widget`、`dshmarket` 均引用 `ctx.connection.requestRejection`，存在服务证据；尚未做真实宿主 E2E |
| 候选 `index.js` 语法 | `node --check` exit 0 |
| 生产 `local-persona-state.js` 语法 | `node --check` exit 0 |

## 4. 依赖审查

### 4.1 本地 import

从候选 `index.js` 提取到 117 个 `./...` 本地依赖，逐一检查 `D:\iT\dsh-im-bridge` 下对应路径均存在，结果 `ALL_IMPORTED_FILES_EXIST`。这只证明路径存在，不等于版本兼容。

### 4.2 证据副本比对

候选包 `evidence/` 下 4 个模块与生产同名模块比对：

| 模块 | 生产字节/哈希 | 候选证据字节/哈希 | 结果 |
|---|---|---|---|
| `life-memory.js` | 55,843 / `17242E2F...` | 55,843 / `17242E2F...` | 一致 |
| `life-execution.js` | 24,124 / `7E14075A...` | 24,124 / `7E14075A...` | 一致 |
| `context-demand.js` | 6,339 / `55623D51...` | 6,339 / `55623D51...` | 一致 |
| `local-persona-state.js` | 5,223 / `DAE3CCA8...` | 6,246 / `D92A7686...` | **不一致** |

`local-persona-state.js` 的证据副本新增 `explicitOutfitRequest()`，并替换了 `sharedPersonaOutfit()` 中的显式换装判定。生产旧版没有这个函数。候选 `index.js` 新增的 `localCurrentPersonaState()` 把 `persist` 门控和 `source==='owner-request'` 作为写盘条件，但实际调用的是生产旧版 `sharedPersonaOutfit()`，其显式判定仍会接受部分“想看/评价/假设”类句子。

候选第九轮测试通过的是 `evidence/local-persona-state.js`，不是生产旧版。因此：

- 只替换两个生产文件，测试证明不能完整迁移到生产运行时。
- 若要让生产行为与候选测试一致，必须把 `local-persona-state.js` 作为第三个部署文件；但本阶段任务明确禁止把它自行加入部署清单。
- 这构成额外部署依赖，按任务停止条件记录为 `BLK-01`，不自行补文件。

## 5. 服务状态

### 5.1 DSH 与插件

| 对象 | 证据 |
|---|---|
| DSH 主进程 | PID `30288`，`DeepSeek Harness.exe` |
| DSH 宿主/Web | PID `31476`，父 PID `30288`，命令行包含 `D:\iT\dsh-home\profiles\desktop` |
| DSH 版本 | `FileVersion=0.2.2-rc.5`，`ProductVersion=0.2.2.0` |
| DSH 监听 | `127.0.0.1:55003`、`54998`、`19483`，OwningProcess `31476`；HEAD `/` 均返回 `401 Unauthorized` |
| 插件加载 | profile 的 `dsh-im-bridge` 符号链接指向 `D:\iT\dsh-im-bridge`；链接内文件哈希与生产源一致 |
| 插件版本 | 生产 `package.json` 为 `1.59.1` |

### 5.2 8787 的正确归属

`127.0.0.1:8787` 的 OwningProcess 是 PID `43824`，命令行 `node server/bridge.mjs`，父链为：

`46668 concurrently -n bridge,web ...` → `39332 npm run bridge` → `41320 cmd /d /s /c node server/bridge.mjs` → `43824 node server/bridge.mjs`

该进程工作目录归属 `D:\iT\digital-life-core\web-ui`，是 `digital-life-core` 的只读数据桥，不是 `dsh-im-bridge` 插件。部署 `dsh-im-bridge` 后需要让 DSH 重新加载插件，不能把“重启 8787”当作插件重载。

### 5.3 启动入口

- 快捷方式：`C:\Users\Administrator\Desktop\一键启动iT.lnk`
- 目标：`C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`
- 参数：`-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "D:\iT\launcher\launcher.ps1"`
- 工作目录：`D:\iT\launcher`
- `launcher.ps1`：22,127 B，`E71EFFCFCAACC7E07293E9D6884F78AD9CD9870B994D90D9691CD1FCED7F3882`
- `panel.bat`：68 B，`4F3FA91BA85FABBB81C67DD162EB5539D70201F6B1FB9624CAC82DB9EECA97B6`

`launcher.ps1` 会做“双击=重启”清场，包含停止既有 DSH 进程树、清理 8787/5173 等端口、启动 8787 数据桥、启动 DSH。因此未来执行受控部署时，必须把整条启动链作为重启范围评估，不能只手工替换文件后假设插件已生效。

## 6. 备份与回滚证据

备份目录：`D:\iT\dsh-recall-readonly-predeploy-20261203\production-snapshot`

| 文件 | 字节 | SHA256 | 只读 |
|---|---:|---|---|
| `index.js` | 978,578 | `865B23D1...AB086A` | True |
| `console.html` | 615,903 | `EA10BDF2...7A6126` | True |
| `settings.json` | 12,868 | `1B509BE5...2515B` | True |

模拟恢复到 `restore-test` 后，三文件字节和 SHA256 全部与快照一致。没有向生产路径执行恢复。

`settings.json` 可能含敏感配置，原始内容不进入 GitHub/zip 交付包；包内只保留 `settings.sha256.txt`。

## 7. 精确部署文件清单

只允许这两个文件作为部署组合：

| 顺序 | 文件 | 生产目标 | 当前生产 SHA256 | 候选 SHA256 |
|---:|---|---|---|---|
| 1 | `index.js` | `D:\iT\dsh-im-bridge\index.js` | `865B23D1...AB086A` | `AFF1C5E6...C862` |
| 2 | `console.html` | `D:\iT\dsh-im-bridge\console.html` | `EA10BDF2...7A6126` | `25175210...1B88` |

`settings.json` 不在部署清单中，不得修改；`local-persona-state.js` 也不在本阶段部署清单中，但它已被识别为候选语义所需的额外依赖，见 `BLK-01`。

## 8. 风险与边界

| 编号 | 风险 | 等级 | 处理 |
|---|---|---|---|
| `BLK-01` | 生产 `local-persona-state.js` 与候选证据不一致，候选 R7 语义不能保证 | 高 | NO-GO，等待龙娘决定 |
| `BLK-02` | 本阶段没有部署授权，服务正在运行 | 治理 | 不执行部署 |
| `RISK-01` | 三个生产文件 ACL 允许 `Authenticated Users Modify` | 中 | 部署脚本必须哈希失败关闭；是否先收紧 ACL 未拍板 |
| `RISK-02` | `connection` 服务只有已安装插件引用证据，没有真实宿主 E2E | 中 | 部署后必须做认证/未认证双向验证 |
| `RISK-03` | 候选离线测试不是真实宿主浏览器 E2E | 中 | 未来受控部署后做 console 实机验收 |

## 9. 最终结论

**NO-GO。** 生产文件基线正确、候选文件哈希正确、备份可恢复、服务状态已取证；但候选 `index.js` 与生产 `local-persona-state.js` 存在语义版本缺口，且该文件被本阶段明确禁止加入部署。只部署 `index.js` + `console.html` 无法证明生产行为与第九轮测试一致。

在龙娘给出书面处理决定前，不部署、不回滚、不启停服务。

## 10. 大白话总结

这次该查的都查了：生产文件和候选文件没被偷换，备份能还原，服务也还活着。但发现一个关键坑：候选后端用到了一个“更聪明的换装判断”，生产环境里的旧文件没有这版逻辑；测试用的是候选包里的新版，不是生产旧版。只按清单换两个文件，测试通过不等于线上行为一致。所以这轮结论是“先别部署”，等龙娘决定是补第三个文件、还是接受旧行为，再谈上线。
