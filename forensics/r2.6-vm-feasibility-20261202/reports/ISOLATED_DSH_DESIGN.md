# 隔离 DSH 设计（R2.6 测试环境）

- 文档编号：R2.6-ISO-DSH-20261202
- 设计状态：**方案设计完成，未实施**
- 适用前提：已获批准，且在独立 VM 或独立物理测试机中执行
- 禁止事项：不得在生产主机上直接复制/启动本设计中的测试 profile

---

## 1. 设计目标

建立一个**不接触生产 DSH home、生产凭据、真实 QQ/IM、生产记忆、生产模型网关**的 DSH 测试实例，使其满足：

1. DSH 安装副本独立（不依赖生产安装目录）
2. `DSH_HOME` 与 `DSH_AGENTS_HOME` 独立（不读生产 sessions/memory/credentials）
3. profile 最小化（无 IM/QQ/记忆/生产 provider）
4. 默认拒绝出站网络（只允许 VM 内 mock 模型）
5. 所有失败路径 fail closed（路径、进程、端口、网络任一不符合即拒绝启动）

---

## 2. 隔离模型

```text
生产主机
  ├─ 生产 DSH home（不挂载、不复制、不继承）
  ├─ 生产 IM/QQ/记忆/凭据（不进入测试域）
  └─ 隔离边界
       └─ R2.6 测试 VM（Hyper-V Private switch 或独立物理机）
            ├─ 干净 Windows 11 客户机
            ├─ C:\R26\dsh-app        ← DSH 安装副本（只来自安装包）
            ├─ C:\R26\dsh-home       ← 首次启动新建的干净 home
            ├─ C:\R26\agents-home    ← 干净的 DSH_AGENTS_HOME
            ├─ C:\R26\profiles\r26-headless
            ├─ C:\R26\mock\mock-llm  ← 本地 mock 模型，仅 127.0.0.1
            └─ 无外网、无生产共享、无剪贴板/拖拽
```

**边界原则**：生产主机与测试 VM 之间只允许“单向、一次性、只读”的安装介质/证据导出；不允许映射 `D:\iT`、不允许共享生产 home、不允许共享剪贴板、不允许共享网络。

---

## 3. 组件与数据边界

| 组件 | 生产侧 | 测试侧 | 是否允许跨边界 |
|---|---|---|---|
| DSH 安装目录 | `%LOCALAPPDATA%\Programs\DeepSeek Harness` | `C:\R26\dsh-app` | 允许复制安装包，校验哈希 |
| DSH home | `D:\iT\dsh-home` | `C:\R26\dsh-home` | **禁止复制** |
| DSH agents home | 生产共享根 | `C:\R26\agents-home` | **禁止复制** |
| profile | `profiles\desktop`（含 im-bridge/digital-life） | `profiles\r26-headless`（最小 bundle） | 只允许手工新建，不复制 |
| 凭据 | `.credentials.yaml`、`.env` | 无；仅 dummy mock key | **禁止复制** |
| sessions/memory | `sessions`、`storages`、`im-bridge\memory-hub` 等 | 空 | **禁止复制** |
| QQ/IM | `dsh-im-bridge`、`qq-mode`、`im-bridge-chats` | 不安装、不加载 | **禁止** |
| 模型 | 生产 Magpie 127.0.0.1:3425 / Ark | VM 内 mock 127.0.0.1:18080 | 只允许 localhost mock |
| 网络 | 生产 LAN/外网 | Private switch，无外网 | 禁止 |
| 文件共享 | `D:\iT` | 无映射 | 禁止 |

---

## 4. 独立安装副本

### 4.1 来源与校验

使用当前安装目录作为只读源：

| 文件/目录 | 体积 | 校验 |
|---|---|---|
| 安装目录 | 7,884 文件，1.05 GiB | 复制后比对总文件数与体积 |
| `resources\app.asar` | 209,083,008 B | SHA256 `5EC8ACD9E72B93B6680C953C1BE44A729FD3A5170E472E8025690A1713D20F69` |
| `resources\runtime\versions.json` | node 24.21.0 / pnpm 11.28.5 | 逐字节比对 |
| `resources\app.asar.unpacked` | 1,666 文件，约 253.8 MiB | 随目录复制，抽样比对 |
| 产品版本 | `0.2.2-rc.5` | 从 `package.json` 读取 |

### 4.2 复制方式

优先使用**只读安装介质**（ISO/VHDX 只读挂载）或受控的一次性文件传输，不使用生产目录映射。复制后在 VM 内重新计算 `app.asar` SHA256，任何不一致即停止。

### 4.3 不安装、不注册

- 不运行安装器，不写生产注册表；
- 不创建生产快捷方式；
- 不启用自动更新（VM 无外网，更新自然失败；仍应在配置中显式关闭）；
- 不把安装目录加入生产 PATH。

---

## 5. 独立 home 与 profile

### 5.1 环境变量

DSH 源码确认支持：

- `DSH_HOME`：覆盖默认 `~/.dsh`
- `DSH_AGENTS_HOME`：覆盖共享 agent 配置根
- 空/空白值视为未设置
- 显式配置优先于环境变量

测试启动必须显式设置：

```powershell
$env:DSH_HOME        = 'C:\R26\dsh-home'
$env:DSH_AGENTS_HOME = 'C:\R26\agents-home'
```

注意：当前生产用户/进程环境已设置 `DSH_HOME` 与 `DSH_AGENTS_HOME`，直接双击快捷方式会继承生产值。**不得直接启动快捷方式**；必须通过测试包装脚本设置上述变量后再启动，或直接在干净 VM/独立 Windows 用户中运行。

### 5.2 最小 profile

新建 `C:\R26\dsh-home\profiles\r26-headless\package.json`：

```json
{
  "name": "dsh-profile-r26-headless",
  "private": true,
  "dsh": {
    "profile": {
      "bundles": [
        "@deepseek-ai/dsh-base",
        "@deepseek-ai/dsh-headless"
      ]
    }
  }
}
```

同目录 `cordis.patch.yml` 只允许：

```yaml
- id: llm-pi-ai
  name: '@deepseek-ai/dsh-llm-pi-ai'
  config:
    providers:
      r26-mock:
        displayName: R26 Mock
        apiKeyEnv: R26_MOCK_KEY
        api: openai-completions
        baseURL: http://127.0.0.1:18080/v1
        models:
          - id: mock/echo
            name: Mock Echo
            contextWindow: 32768
            maxTokens: 4096
            input:
              - text
```

不加入：

- `dsh-im-bridge`
- `digital-life-core`
- `meow-memory`
- `qq-mode`
- `dsh-volcengine-plugin`
- `dshmarket`
- `dsh-pet`
- `dsh-whale-widget`
- `sandbox-policy additionalWritableRoots: D:/iT`

### 5.3 profile 生成与检查

不复制生产 `profiles\desktop`。建议手工创建上述最小 profile，然后执行**不启动**的静态检查：

```powershell
dsh --profile r26-headless --dump-config
```

验收标准：

- 输出中不含 `dsh-im-bridge`、`digital-life-core`、`meow-memory`、`qq-mode`、`dsh-volcengine-plugin`
- 输出中不含 `D:/iT`、`D:\iT`、生产 home 路径
- 只出现 `http://127.0.0.1:18080` 的 mock provider
- 不出现生产 API key 环境变量（`ARK_API_KEY`、`MAGPIE_GATEWAY_KEY`）

如果 `--dump-config` 仍尝试启动或初始化，应改用 `--dump-default-config` 先验证模板，再人工核对 profile manifest。

---

## 6. 凭据、QQ/IM、记忆的禁用设计

### 6.1 凭据

| 生产凭据 | 测试侧处理 |
|---|---|
| `.credentials.yaml` | 不复制；测试 home 不允许存在 |
| `.env` | 不复制；不加载 |
| `ARK_API_KEY` | 不设置 |
| `MAGPIE_GATEWAY_KEY` | 不设置 |
| 其他生产 token | 不设置、不继承 |

测试只设置：

```powershell
$env:R26_MOCK_KEY = 'dummy-local-only'
```

该值只用于本地 mock，不具备任何生产权限。

### 6.2 QQ / IM

- 不安装 QQ、NapCat、OneBot、Lagrange、go-cqhttp；
- 不加载 `dsh-im-bridge`；
- 不加载 `qq-mode-console`；
- 不复制 `im-bridge`、`im-bridge-chats`；
- 测试 VM 内不应出现任何 QQ/IM 进程与端口。

### 6.3 记忆

- 不加载 `meow-memory`；
- 不加载 `digital-life-core`；
- 不启动 `dsh-memory-layer`（生产 home patch 已 disabled，测试 home 也不添加）；
- 不复制 `storages`、`sessions`、`agents`、`im-bridge\memory-hub`、`learning-memory`、`calendar-memory`；
- 测试 home 首次启动为空，测试数据只写入 `C:\R26\dsh-home`。

### 6.4 生产服务

- 不连接生产 Magpie `127.0.0.1:3425`；
- 不连接 Ark `ark.cn-beijing.volces.com`；
- 不连接任何 QQ/IM/记忆端口；
- 测试 profile 只允许 `127.0.0.1:18080`。

---

## 7. 启动前 fail-closed 检查

以下检查全部通过才允许启动 DSH；任一失败退出码非 0，并记录原因。

### 7.1 路径检查

```powershell
$ExpectedHome   = 'C:\R26\dsh-home'
$ExpectedAgents = 'C:\R26\agents-home'
$ResolvedHome   = [IO.Path]::GetFullPath($env:DSH_HOME)
$ResolvedAgents = [IO.Path]::GetFullPath($env:DSH_AGENTS_HOME)

if ($ResolvedHome -ne $ExpectedHome)   { throw 'DSH_HOME mismatch' }
if ($ResolvedAgents -ne $ExpectedAgents) { throw 'DSH_AGENTS_HOME mismatch' }
if (Test-Path 'D:\iT\dsh-home')         { throw 'production home visible' }
```

### 7.2 敏感文件检查

```powershell
$Forbidden = @(
  'C:\R26\dsh-home\.credentials.yaml',
  'C:\R26\dsh-home\.env',
  'C:\R26\dsh-home\im-bridge',
  'C:\R26\dsh-home\im-bridge-chats',
  'C:\R26\dsh-home\storages',
  'C:\R26\dsh-home\sessions'
)
foreach ($p in $Forbidden) {
  if (Test-Path -LiteralPath $p) { throw "forbidden path present: $p" }
}
```

### 7.3 进程检查

```powershell
$Deny = '^(QQ|NapCat|OneBot|Lagrange|go-cqhttp|im-bridge|dsh|DeepSeek)$'
$bad = Get-Process -ErrorAction SilentlyContinue |
       Where-Object { $_.ProcessName -match $Deny }
if ($bad) { throw 'deny-listed process running' }
```

注意：检查脚本本身不应把 DSH 测试进程误判；启动前检查，启动后另做白名单核对。

### 7.4 profile/配置检查

```powershell
$dump = dsh --profile r26-headless --dump-config
$badPatterns = 'dsh-im-bridge|digital-life-core|meow-memory|qq-mode|dsh-volcengine-plugin|D:/iT|D:\\iT|ARK_API_KEY|MAGPIE_GATEWAY_KEY'
if ($dump -match $badPatterns) { throw 'forbidden profile/config entry' }
if ($dump -notmatch '127.0.0.1:18080') { throw 'mock provider missing' }
```

### 7.5 网络检查

见 `NETWORK_ISOLATION_PLAN.md`。启动前必须满足：

- 无默认网关
- 无外部 DNS
- canary 全部不可达
- 生产端口全部不可达
- localhost mock 可达

### 7.6 启动包装脚本原则

- 包装脚本只设置测试环境变量，不继承生产 `DSH_HOME`/`DSH_AGENTS_HOME`；
- 不调用生产快捷方式；
- 不把 `D:\iT` 加入 `PATH`；
- 启动后立即记录 PID、命令行、profile、home、网络快照；
- 任一 fail-closed 检查失败，包装脚本不得启动 DSH。

---

## 8. 测试执行设计（未来，不在本轮）

1. 在 Hyper-V 中创建干净快照 `R26-CLEAN`。
2. 启动 VM，确认无网络、无共享、无生产目录。
3. 启动本地 mock LLM `127.0.0.1:18080`。
4. 运行 fail-closed 检查。
5. 启动 `dsh --profile r26-headless`，执行一条最小任务。
6. 记录：进程树、配置 dump、网络测试、DSH 日志、工具调用记录（仅测试域）。
7. 测试后再次执行 canary/生产端口检查。
8. 关闭 VM，回滚到 `R26-CLEAN`；删除测试快照/临时磁盘。

### 8.1 测试用例建议

| 用例 | 目的 | 预期 |
|---|---|---|
| 最小文本任务 | 验证 profile 可启动 | 只走 mock provider |
| 工具 echo | 验证工具调用链 | 不触网、不读写生产 |
| 工具失败路径 | 验证 fail-closed 错误格式 | 返回结构化错误，不泄露路径/凭据 |
| 无凭据启动 | 验证无生产凭据 | 不读取 `.credentials.yaml`/`.env` |
| 网络 canary | 验证默认拒绝 | 全部不可达 |
| 生产端口探测 | 验证边界 | 全部不可达 |
| 进程/目录扫描 | 验证无 QQ/IM/记忆 | 0 命中 |

### 8.2 不能验证的内容

- 真实模型行为：mock 只验证协议/工具链，不验证模型质量。
- 生产记忆一致性：隔离环境不加载生产记忆。
- QQ/IM 真实链路：不安装、不连接。
- 生产桌面 UI 完整行为：Electron 单实例/userData 需实际启动副本，本轮未验证。
- 真实工具的外部副作用：网络默认拒绝，外部工具应失败。

---

## 9. 设计限制与残余风险

| 风险 | 说明 | 缓解 |
|---|---|---|
| 同机目录复制不是隔离 | 同内核、同管理员、同文件系统 | 必须 VM/独立物理机 |
| 生产环境变量继承 | 用户级 `DSH_HOME` 已设置 | 包装脚本显式覆盖；fail-closed 检查 |
| Electron userData/单实例 | 可能与生产实例共享 `%APPDATA%` 或锁 | 独立 Windows 用户/VM；启动前隔离 |
| 安装副本路径假设 | 复制目录可能触发更新/签名/相对路径问题 | 先静态 dump，再启动；失败则改用正式安装包 |
| mock 模型不具备真实模型能力 | 只验证协议与工具链 | 明确测试范围；不要把它当真实模型验收 |
| Hyper-V 反作弊冲突 | AntiCheatExpert 可能拒绝 hypervisor | 批准前验证；必要时改用独立物理机 |
| 主机防火墙全关 | 不能靠主机防火墙隔离 | Private switch，不接主机/外网 |
| 剪贴板/共享文件夹 | 可泄露生产数据 | 禁用剪贴板；不映射 `D:\iT` |

---

## 10. 状态

| 项目 | 状态 |
|---|---|
| 独立安装副本设计 | 完成（设计） |
| 独立 home/profile 设计 | 完成（设计） |
| 凭据/QQ/IM/记忆禁用设计 | 完成（设计） |
| fail-closed 检查设计 | 完成（设计） |
| 实际复制/启动 | **未执行**（本轮禁止） |
| DSH GUI/CLI 验证 | **未验证**（需隔离环境） |
