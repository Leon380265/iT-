# R2.6 REV2 下一阶段：阻塞项修订与隔离环境准备

日期：2026-12-02（UTC+9）
工作根：`D:\iT\r2.6-real-env-sandbox\round3-20261202\`
性质：只做源码调查、候选代码修订、离线测试和材料交付；没有修改生产源码/配置，没有启动或重启 DSH/小鱼，没有调用真实记忆工具或连接生产服务。

## 结论先行

| 项目 | 状态 | 结论 |
|---|---|---|
| A 跨 Agent `tools/change` 污染 | **功能修复完成；来源归因未解决** | `tools/change` 本质是全局广播，事件不带 Agent/session 身份，DSH 公共 API 无法可靠归因。候选改为“不把全局事件当成当前 Agent 的授权信号”，并在每次调用前复读当前 Agent 工具表，发现变化或复读失败即 fail closed。跨 Agent 事件不再直接污染当前 Agent 的授权状态；但事件级来源隔离仍不能声称完成。 |
| B M1/M2/M3 失败处理 | **候选修订完成；离线测试通过；真实 DSH 生命周期未验证** | M2 安装失败保留原始错误、审计错误分离、清理不确定显式标记；M3 监听器先注册后置 started、失败回滚、重复 start/stop 确定拒绝；M3 审计写入失败不冒泡、独立保存并让 summary 失效；Lifecycle 24 例覆盖外层 setup 失败与逆序清理。真实 DSH 下的 disposer 必然性仍未实测。 |
| C 独立测试环境 | **BLOCKED / 仅目录级准备** | 已复制独立 Node、依赖、审计目录和临时目录，建立空 profile 骨架；但本机 Windows Sandbox、Hyper-V、WSL、Docker 均不可用，没有独立 VM，没有可加载的 DSH profile，没有防火墙实施，没有 canary 验证。不能把目录复制称为隔离环境。 |
| D 离线回归测试 | **完成** | 5 个套件共 139 例，连续 3 轮全部 exit 0；另做 1 轮前后指纹对照，17 个文件 0 差异；strict unhandled rejection 全程开启；TypeScript `--noEmit` exit 0。资源计数：node 进程 9→9，监听端口 40→40。测试使用 fake Context/Agent/Tools/Session，不是真实 DSH 运行时证据。 |
| E 九份材料与 GitHub | **本地材料已完成；GitHub 待上传/回读** | 九份文档、候选源码、测试源码、日志、diff、指纹与隔离说明已落盘。GitHub 目标目录为 `forensics/r2.6-real-env-sandbox-20261202`，不得覆盖 R2.6/REV2 历史目录。 |

## 三个阻塞项

1. **A：跨 Agent 工具事件污染**
   - 已证明：`tools/change` 由 `ToolsService` 的全局 `layers` 变更回调触发，回调不接收 scope；Cordis `emit` 在没有 `thisArg` 时不做 `Context.filter`。
   - 已修订：`onChange` 只重读当前 Agent 工具表；未变化时记录 `authorization/table_change_observed`，不设置 violation；guard 在每次调用前执行 `verifyToolTable` 复读，变化或抛错都拒绝。
   - 未解决：事件本身没有 Agent/session 字段，无法从公共 API 证明“这条事件属于谁”。报告把它写成“来源不可归因、以调用前复读 fail closed”，不声称实现了事件级隔离。

2. **B：M1/M2/M3 失败路径**
   - B1 M2：原始安装错误保留；审计写入错误放独立字段；清理失败标记资源状态不确定。
   - B2 M3：注册确认后才 `started=true`；注册失败调用 `ctx.off` 回滚；重复 start/stop 有确定行为。
   - B3 M3：审计写入失败不冒泡；写入失败保存在 `auditWriteFailures`；尝试写 `audit/write_failed`；summary 置 `testAuthorizationVerified=false`。
   - B4 外层 setup：Lifecycle 24 例覆盖 M1/M2 安装 partial、M3 start 失败和逆序清理；真实 DSH 未验证。

3. **C：独立测试环境**
   - 已准备：独立 runtime 副本、依赖副本、审计根、tmp、空 profile 骨架、测试前后指纹。
   - 未准备：真实 DSH profile、独立 VM/Windows Sandbox、默认拒绝互联网、生产端口阻断、canary、PID/端口隔离基线。
   - 状态：**BLOCKED**。原因和替代方案见 `SANDBOX_ISOLATION_REPORT.md`。

## 离线测试

| 套件 | 基线（未修改候选） | 修订后 | 连续 3 轮 | 最近一次指纹轮 |
|---|---:|---:|---|---|
| M1 tool allowlist | 71 | 75 | 75/75，exit 0 | 75/75，exit 0 |
| M2 authorization prompt | 6 | 10 | 10/10，exit 0 | 10/10，exit 0 |
| M3 session audit | 18 | 24 | 24/24，exit 0 | 24/24，exit 0 |
| Lifecycle | 24 | 24 | 24/24，exit 0 | 24/24，exit 0 |
| Identity is-seeded | 6 | 6 | 6/6，exit 0 | 6/6，exit 0 |

合计：基线 119 例；修订后 139 例。所有运行使用 `NODE_OPTIONS=--unhandled-rejections=strict`。TypeScript `--noEmit` exit 0。完整命令、退出码和日志见 `TEST_REPORT.md`。

## 交付物

| 文件 | 内容 |
|---|---|
| `README.md` | 本轮完成情况与结论 |
| `BLOCKER_FIX_REPORT.md` | A/B/C 三个阻塞项逐条处理结果 |
| `SOURCE_EVIDENCE.md` | DSH/Cordis 源码路径、行号、哈希与行为证据 |
| `M1_M2_M3_DIFF.md` | 候选源码与测试源码的完整差异索引及补丁 |
| `TEST_REPORT.md` | 离线测试命令、退出码、数量、PASS/FAIL、日志、环境指纹 |
| `SANDBOX_ISOLATION_REPORT.md` | 隔离环境准备、网络隔离未实施证据、替代方案与风险 |
| `FILE_MANIFEST.json` | 交付文件大小、行数、MD5、SHA256 |
| `SHA256SUMS.txt` | 全部交付文件 SHA256 |
| `DELIVERY_RECEIPT.md` | 交付清单、限制说明、GitHub 上传与回读记录 |

## 明确没有做的事

- 没有修改生产源码或生产配置。
- 没有启动/重启 DSH 或小鱼。
- 没有调用真实记忆工具。
- 没有连接生产服务、真实 QQ、IM 桥接或生产端口。
- 没有部署或提交生产代码。
- 没有把离线 fake 测试说成真实 DSH 证据。
- 没有把普通目录复制说成网络隔离。

本任务完成不代表获得真实 DSH 测试或生产部署授权，仍需龙娘静态终审后再决定下一步。
