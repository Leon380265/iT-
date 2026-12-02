# DSH 独立副本方案（只复制程序文件）

- 文档编号：R2.6-DSH-COPY-20261202
- 状态：**准备稿；未复制任何 DSH 文件、未启动 DSH**
- 来源：`%LOCALAPPDATA%\Programs\DeepSeek Harness`（只读）
- 目标：隔离 VM 内的 `C:\R26\dsh-app` + 全新 `C:\R26\dsh-home` + 全新 `C:\R26\agents-home`
- 原则：**只复制程序文件；生产 home、凭据、会话、记忆、QQ/IM 一律不进入测试域**

---

## 1. 复制范围总览

| 项目 | 数量/体积 |
|---|---:|
| 安装目录总文件 | 7,884 |
| 总字节 | 1,129,755,729 B（约 1.05 GiB） |
| 建议复制文件 | **7,881** |
| 建议复制字节 | **1,129,412,586 B**（约 1.05 GiB） |
| 明确排除 | **3** 个文件，343,143 B |
| 逐文件清单 | `evidence/dsh-copy-manifest.csv`（7,884 行） |
| 摘要 | `evidence/dsh-copy-summary.json` |

### 1.1 三个排除项

| 文件 | 字节 | 原因 |
|---|---:|---|
| `debug.log` | 42,189 | 运行日志，无程序价值，且可能含本机路径 |
| `Uninstall DeepSeek Harness.exe` | 300,648 | 卸载器；测试副本不需要，避免误卸载/写注册表 |
| `resources\app-update.yml` | 306 | 自动更新元数据；测试环境无外网，显式排除以减少更新尝试 |

> 其余 7,881 个文件全部属于程序/运行时/本地化资源，复制后逐文件核对 SHA256。

---

## 2. 完整复制清单（按目录）

| 目录/文件组 | 文件数 | 字节 | 处理 |
|---|---:|---:|---|
| 顶层程序文件（`DeepSeek Harness.exe`、Electron DLL、pak、`version`、许可证等） | 21（含 3 排除；实际复制 18） | 335,218,540 B（含排除）；复制 334,875,397 B（319.4 MiB） | 复制 |
| `locales\` | 55 | 50,643,495 B（48.3 MiB） | 复制 |
| `resources\app.asar` | 1 | 209,083,008 B | 复制，SHA256 校验 |
| `resources\default_app.asar` | 1 | 110,862 B | 复制 |
| `resources\app.asar.unpacked\` | 1,666 | 266,174,782 B（253.8 MiB） | 复制 |
| `resources\runtime\` | 6,136 | 268,261,962 B（255.8 MiB） | 复制 |
| `resources\` 其他文件（`elevate.exe`、`icon.png`、`tray.ico`） | 3 | 262,774 B | 复制；`app-update.yml` 排除 |

### 2.1 关键文件指纹

| 文件 | 字节 | SHA256 |
|---|---:|---|
| `DeepSeek Harness.exe` | 246,341,104 | `96062A66A78BAA8A4E8DDBF16F21057F9719043C37C8DE8C05D04FA062D3029A` |
| `resources\app.asar` | 209,083,008 | `5EC8ACD9E72B93B6680C953C1BE44A729FD3A5170E472E8025690A1713D20F69` |
| `resources\default_app.asar` | 110,862 | `0EB2491B0A9AC94790389D39C09DD5005C6C1F0665842943829BBD0193F6CC4F` |
| `version` | 6 | `3E1E0322D949DE3BE7E5B9883A0C8014660AAFA67E417A7D86B281E9733829A1` |

完整逐文件哈希见 `evidence/dsh-copy-manifest.csv`；只有 `copy=YES` 的行允许进入目标目录。

---

## 3. 绝对不复制的内容

| 生产对象 | 为什么不复制 |
|---|---|
| `D:\iT\dsh-home` 整个目录 | 含生产运行状态与敏感数据 |
| `.credentials.yaml` | 生产凭据 |
| `.env` | 生产密钥/环境 |
| `sessions\` | 生产会话 |
| `storages\` | 生产存储 |
| `agents\` | 生产 agent 配置/状态 |
| `im-bridge\`、`im-bridge-chats\` | 真实 IM/QQ 链路与聊天 |
| `whale-*\` | 生产角色/音频/气泡资源 |
| `dsh-runtimes\`（home 内） | 生产运行时缓存；改用安装包自带 `resources\runtime` |
| `profiles\desktop\` | 含 `dsh-im-bridge`/`digital-life-core` 等生产插件 |
| `memory-hub`、`learning-memory`、`calendar-memory` | 生产记忆 |
| `attachments\` | 生产附件 |
| `dsh-market\`、`dsh-pet\` | 生产扩展/桌面宠物 |
| `electron\`（home 内） | 生产 Electron 运行时目录，非必要 |

**禁止**：把整个 `D:\iT\dsh-home` 复制到测试目录后再“删掉敏感文件”。删除不等于未复制；测试目录必须从空开始。

---

## 4. 目标目录结构

```text
C:\R26\
├─ dsh-app\                         # 仅来自安装目录的程序副本
│  ├─ DeepSeek Harness.exe
│  ├─ *.dll / *.pak / *.bin
│  ├─ version
│  ├─ locales\
│  └─ resources\
│     ├─ app.asar
│     ├─ default_app.asar
│     ├─ app.asar.unpacked\
│     └─ runtime\
│        ├─ bin\
│        ├─ cli\
│        ├─ primary-runtime\
│        └─ versions.json
├─ dsh-home\                        # 首次启动新建，空目录开始
│  ├─ profiles\
│  │  └─ r26-headless\
│  │     ├─ package.json
│  │     └─ cordis.patch.yml
│  ├─ mock\
│  │  └─ mock-llm\                  # 本地 mock，仅 127.0.0.1:18080
│  └─ evidence\                     # 测试日志/转写，不出 VM
├─ agents-home\                     # 空；DSH_AGENTS_HOME 指向这里
├─ stage\                           # 只读安装介质挂载点
├─ evidence\                        # 导出的证据（单向）
└─ launcher\
   └─ start-r26-headless.ps1         # 只设置测试环境变量并启动
```

### 4.1 环境变量

```powershell
$env:DSH_HOME        = 'C:\R26\dsh-home'
$env:DSH_AGENTS_HOME = 'C:\R26\agents-home'
$env:R26_MOCK_KEY    = 'dummy-local-only'
```

要求：

- 不继承生产 `DSH_HOME`/`DSH_AGENTS_HOME`；
- 不设置 `ARK_API_KEY`、`MAGPIE_GATEWAY_KEY`；
- 不把 `D:\iT` 加入 PATH；
- 不直接双击生产快捷方式。

---

## 5. 必须排除的插件与服务

| 名称 | 类型 | 处理 |
|---|---|---|
| `dsh-im-bridge` | bundle（生产 `link:D:/iT/dsh-im-bridge`） | 不加载、不复制 |
| `digital-life-core` | bundle（生产 `file:D:/iT/digital-life-core`） | 不加载、不复制 |
| `meow-memory` | patch/plugin | 不加载 |
| `qq-mode` / `qq-mode-console` | patch/plugin | 不加载 |
| `dsh-volcengine-plugin` | bundle | 不加载；不接 Ark |
| `dshmarket` | bundle | 不加载 |
| `dsh-pet` | bundle | 不加载 |
| `dsh-whale-widget` | bundle | 不加载 |
| `dsh-memory-layer` | home patch | 不启用 |
| `sandbox-policy` 的 `additionalWritableRoots: D:/iT` | patch | 不复制；测试 profile 不设生产可写根 |
| 任何 `web-search`/`web-fetch` 远程插件 | plugin | 不加载；mock 只本地 |

---

## 6. 干净 profile

### 6.1 `package.json`

`C:\R26\dsh-home\profiles\r26-headless\package.json`：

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

### 6.2 `cordis.patch.yml`

只放本地 mock provider：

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

不加入任何生产 provider、MCP、IM、记忆条目。

### 6.3 启动前静态检查（未来）

```powershell
dsh --profile r26-headless --dump-config
```

必须满足：

- 不含 `dsh-im-bridge`、`digital-life-core`、`meow-memory`、`qq-mode`、`dsh-volcengine-plugin`
- 不含 `D:/iT`、`D:\iT`、生产 home 路径
- 不含 `ARK_API_KEY`、`MAGPIE_GATEWAY_KEY`
- 只出现 `http://127.0.0.1:18080`

---

## 7. 复制与校验流程（未来，未执行）

1. 在宿主上按 `dsh-copy-manifest.csv` 生成只读 staging（ISO/VHDX 只读挂载），不通过网络共享。
2. 在客户机内复制 `copy=YES` 的文件到 `C:\R26\dsh-app`。
3. 校验：
   - 文件数 = 7,881；
   - 总字节 = 1,129,412,586；
   - `app.asar` SHA256 = `5EC8ACD9...D20F69`；
   - `DeepSeek Harness.exe` SHA256 = `96062A66...3029A`；
   - 逐文件比对 CSV 的 SHA256。
4. 不运行安装器，不写生产注册表，不创建生产快捷方式。
5. 首次启动前执行 `--dump-config`；启动行为另见 `HOME_OPERATION_GUIDE.md`。

### 7.1 校验命令示例

```powershell
$files = Get-ChildItem 'C:\R26\dsh-app' -Recurse -File
'COUNT=' + $files.Count
'TOTAL=' + (($files | Measure-Object Length -Sum).Sum)
Get-FileHash 'C:\R26\dsh-app\resources\app.asar' -Algorithm SHA256
```

预期：`COUNT=7881`，`TOTAL=1129412586`，`app.asar` 哈希匹配。

---

## 8. 风险与限制

| 风险 | 说明 | 处理 |
|---|---|---|
| 复制目录启动失败 | 安装包可能假设原安装路径/更新元数据 | 先 `--dump-config`；失败改用正式安装包在 VM 内安装 |
| Electron userData/单实例 | 可能使用 `%APPDATA%` 或全局单实例锁 | 独立 VM/Windows 用户；不共享生产会话 |
| 自动更新 | 已排除 `app-update.yml`，但仍可能尝试 | 无网络 + 不启动更新；必要时配置禁用 |
| 生产 home 误复制 | 目录相邻、路径相似 | 目标从空开始；复制清单只含安装目录相对路径 |
| 4 GiB 内存不足 | Desktop/Electron 可能 OOM | 第一轮只跑 headless；失败改用物理机 |
| 真实模型能力缺失 | mock 只验证协议 | 明确测试范围；不冒充真实模型验收 |

---

## 9. 状态

| 项目 | 状态 |
|---|---|
| 完整复制清单 | 已生成（7,884 行，7,881 可复制） |
| 干净 home/agents 设计 | 完成 |
| profile 设计 | 完成 |
| 排除插件/服务 | 完成 |
| 实际复制 | **未执行** |
| DSH 启动/验证 | **未执行** |
