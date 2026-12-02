# SANDBOX_ISOLATION_REPORT

## 0. 结论

**独立测试环境：未真实建立。网络隔离：未实施、未验证。状态：BLOCKED。**

已经做的是沙箱目录内的运行时副本、依赖副本、审计目录、临时目录、空 profile 骨架和文件指纹。没有独立 VM、没有可加载的 DSH profile、没有默认拒绝互联网、没有生产端口阻断、没有 canary。不能把目录复制称为隔离环境。

## 1. 已准备的目录级隔离

工作根：`D:\iT\r2.6-real-env-sandbox\round3-20261202\`

| 组件 | 路径 | 事实 |
|---|---|---|
| 候选源码 | `candidates\` | 从 R2.6 原始候选复制；仅 `r1-test-constants.ts` 的审计根改为沙箱路径 |
| 测试源码 | `testsrc\` | 候选源码 + 六份测试；`node_modules` 为 Junction |
| 独立 Node | `runtime\node\node.exe` | v24.22.1，复制自本机 Node |
| 依赖 | `runtime\node_modules\` | 1,727 文件，48,642,866 B；从 R2.5 依赖复制 |
| 依赖解析 | `testsrc\node_modules` → `runtime\node_modules` | Junction，只在沙箱内解析 |
| 审计根 | `evidence\runtime-audit\` | 22 个 jsonl，测试写入 |
| 临时目录 | `tmp\` | 测试后为空 |
| profile 骨架 | `home\profiles\r2.6-test\` | 只有 README，**不是可加载 DSH profile** |
| 指纹 | `evidence\fingerprints\before-run.json`、`after-run.json` | 17 个文件，0 差异 |
| 类型检查配置 | `tsconfig-round3-tests.json` | 沙箱专用，`--noEmit` exit 0 |

## 2. 生产路径与测试路径

| 对象 | 生产/原始路径 | 本轮测试路径 | 是否修改 |
|---|---|---|---|
| 原始候选源码 | `D:\iT\r1-m1-m2-m3-review-20261201-r2.6\candidates` | 复制到 `round3-20261202\candidates` | 否 |
| 原始 REV2 六份文件 | `D:\iT\r2.6-real-env-sandbox` 根目录 | 只读引用 | 否 |
| DSH 安装包 | `%LOCALAPPDATA%\Programs\DeepSeek Harness\resources\app.asar` | 只读哈希，不启动 | 否 |
| DSH 运行时清单 | `D:\iT\dsh-home\dsh-runtimes\dsh-primary-runtime\runtime.json` | 只读哈希 | 否 |
| 生产 DSH home | 生产目录（不展开） | 未复制、未挂载到测试 profile | 否 |
| 测试审计 | `D:\iT\r1-m1-m2-m3-review-20261201\evidence\runtime-audit` | 改为 `round3-20261202\evidence\runtime-audit` | 只在测试副本改常量 |

生产安装包指纹：

- 大小：209,083,008 B
- SHA256：`5EC8ACD9E72B93B6680C953C1BE44A729FD3A5170E472E8025690A1713D20F69`

运行时清单：

- 大小：598 B
- SHA256：`67EB75D68A29871E04E245346351E89224C86D0D0D5298984F9A9DE519C074F6`

这些指纹只证明“本轮开始/结束时生产安装包和清单没有变”，不证明测试进程无法访问生产目录。

## 3. 为什么没有独立 VM

本机能力只读检查结果：

| 能力 | 状态 | 影响 |
|---|---|---|
| Windows Sandbox `Containers-DisposableClientVM` | `Disabled` | 不能直接用 `.wsb` 无网络沙箱 |
| Hyper-V `Microsoft-Hyper-V-All` | `Disabled` | 不能创建独立 Hyper-V VM |
| WSL | 未安装 | 不能使用 WSL 隔离 |
| Docker | 不在 PATH | 不能使用容器隔离 |
| DSH | 已安装，未启动 | 任务禁止启动；也没有独立 profile |

没有可用的独立 VM/沙箱。启用 Windows Sandbox 或 Hyper-V 可能需要管理员权限和重启；任务没有授权系统级变更，也没有重启窗口，因此没有做。不能把“目录复制 + 同机进程”写成“独立测试环境”。

## 4. 为什么没有 DSH profile

`home\profiles\r2.6-test\` 只有 README，没有：

- `cordis.yml`
- 插件清单
- 独立 provider/模型配置
- 独立记忆/IM 桥接禁用配置
- profile 根指向验证

原因：

1. 任务禁止启动 DSH，无法验证 profile 可加载；
2. 没有独立主机，无法验证 profile 不继承生产 home；
3. 生产 profile 可能含凭据/会话，不能复制到交付包；
4. 不能凭空发明 DSH profile schema，也不能用空目录冒充可加载 profile。

所以状态是 `NOT_A_VALID_DSH_PROFILE`，不是“已准备独立 profile”。

## 5. 网络隔离：未实施

### 5.1 没有做的事

- 没有创建防火墙规则。
- 没有设置默认拒绝出站。
- 没有阻断生产 IP/端口/域名。
- 没有创建 canary 域名/IP。
- 没有运行 canary 请求。
- 没有做 DNS/路由/网卡隔离。
- 没有做测试前后 PID/端口隔离基线。
- 没有连接任何生产服务、真实 QQ、记忆服务或 IM 桥接。

现有测试只使用 fake Context/Agent/Tools/Session，不发起网络请求；这是“测试代码没有联网”，不是“环境被网络隔离”。两者不能混为一谈。

### 5.2 设计要求（尚未执行）

强隔离方案（优先）：

1. 独立 VM，快照后测试；
2. 不挂载生产磁盘/共享文件夹；
3. 不添加生产网卡；需要 canary 时只加 host-only 网卡；
4. host-only 网卡上只放非生产 canary 服务；
5. 默认拒绝出站，拒绝生产网段/端口；
6. 测试前导出防火墙规则、路由表、网卡、PID、监听端口；
7. 测试后重复快照并对比；
8. 任何生产连接都视为停止条件。

Windows Sandbox 方案（次选）：

- `.wsb` 配置 `<Networking>Disable</Networking>`；
- 只挂载只读测试目录；
- 沙箱内运行 `Test-NetConnection` 到非生产 canary，预期失败；
- 当前 Sandbox 功能未启用，无法执行。

独立用户 + 防火墙方案（第三）：

- 新建专用本地用户，独立 `%USERPROFILE%`；
- 出站默认拒绝，只允许必要的本机回环/非生产 canary；
- 独立 DSH home/profile；
- 风险：同机内核、同机文件系统、同机网络栈；隔离强度低于 VM；防火墙误配可能影响宿主。

### 5.3 canary 设计（未执行）

只允许非生产目标，禁止拿生产服务做 canary：

- 合成 DNS 名称：例如 `canary.r2-6.invalid`；
- 合成 TEST-NET 地址：例如 `192.0.2.1`（RFC 5737，非生产）；
- 预期：DNS 解析失败或 TCP 连接超时/拒绝；
- 证据：命令、时间、退出码、错误码、防火墙规则导出；
- 不在 canary 中填写任何生产域名/IP/端口。

当前没有执行上述 canary，因此不能声称“默认拒绝互联网”或“生产端口不可达”。

## 6. 当前替代隔离及其风险

当前实际替代：**同一 Windows 主机上的独立目录 + 独立 Node 副本 + fake 组件测试**。

它能防：

- 测试源码/日志写到生产项目路径；
- 测试依赖解析到生产 node_modules；
- 测试审计写到生产审计根。

它不能防：

- 测试进程访问本机网络、生产端口、真实 IM/记忆服务；
- 测试 profile 继承生产 DSH home 的插件/凭据/会话；
- 测试进程读取同机生产文件；
- 测试崩溃影响同机生产进程；
- 端口、进程、临时文件、缓存与生产共用；
- 同机内核/文件系统级侧信道。

因此本轮测试结论只能用于候选逻辑审查，不能用于真实 DSH 安全验收。

## 7. 真正测试前必须补的清单

1. 独立 VM 或 Windows Sandbox（网络禁用）；
2. 独立 DSH home/profile，验证不继承生产配置；
3. 默认拒绝互联网；
4. 拒绝生产 IP/端口/域名；
5. 非生产 canary 阻断证据；
6. 测试前后 PID、端口、文件指纹；
7. 生产目录只读/不挂载；
8. 龙娘批准的测试窗口和回滚方案；
9. 真实 DSH 下的 M1/M2/M3 生命周期、事件时序、异常隔离验证。

在上述完成前，C 项保持 **BLOCKED**。
