# 第十八阶段：方案 A 默认桌面安全冲突审查

- 文档编号：STAGE18-DESKTOP-REVIEW-01
- 日期：2026-12-04
- 对象：第十七阶段方案 A 的 `lpDesktop = "winsta0\\default"` 设计
- 性质：设计审查；不实施、不修改生产、不创建桌面/窗口站

## 1. 结论先行

**C. 方案 A 是否存在无法满足 DSH GUI 默认桌面需求的安全冲突？**

**YES。** 方案 A 当前把 DSH 放到 `winsta0\default`，而微软官方 `Restricted Tokens` 文档明确要求：使用受限令牌的应用程序应在默认桌面以外的桌面上运行受限应用；这是为了防止受限应用通过 `SendMessage`/`PostMessage` 攻击默认桌面上的非受限应用。方案 A 的当前写法与这条安全要求直接冲突。

**D. 非默认桌面是否具有可接受的 DSH 用户体验？**

**当前 NO / NOT VERIFIED。** 非默认桌面在 `WinSta0` 内可以显示 UI，但同一时刻只有一个桌面是活动/输入桌面；用户必须切换桌面才能看到并操作 DSH。托盘、任务栏、剪贴板、拖放、输入法、通知、语音/权限弹窗等均未验证，不能声称“可接受”。独立 Window Station 不是交互式窗口站，不能显示 UI/接收输入，因此不是 DSH GUI 的可行替代。

## 2. 官方依据

1. `Restricted Tokens`：
   - <https://learn.microsoft.com/en-us/windows/win32/secauthz/restricted-tokens>
   - 原文：“Applications that use restricted tokens should run the restricted application on desktops other than the default desktop. This is necessary to prevent an attack by a restricted application, using **SendMessage** or **PostMessage**, to unrestricted applications on the default desktop. If necessary, switch between desktops for your application purposes.”

2. `Window Stations`：
   - <https://learn.microsoft.com/en-us/windows/win32/winstation/window-stations>
   - 原文要点：窗口站包含剪贴板、atom table 和一个或多个 desktop；只有交互式窗口站 `WinSta0` 能显示 UI 或接收用户输入；其他窗口站是非交互式的。

3. `Desktops`：
   - <https://learn.microsoft.com/en-us/windows/win32/winstation/desktops>
   - 原文要点：`WinSta0` 的多个 desktop 中，同一时刻只有一个 active/input desktop；窗口消息只能在同一个 desktop 的进程之间发送。

4. `SwitchDesktop`：
   - <https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-switchdesktop>
   - 原文要点：desktop 必须与调用进程的当前 window station 关联；切换后该 desktop 才可见并接收输入。

5. `UIPI`：
   - <https://learn.microsoft.com/en-us/previous-versions/dotnet/articles/bb625963(v=msdn.10)>
   - 原文要点：UIPI 不干预同一完整性级别应用之间的窗口消息；剪贴板在跨完整性级别仍共享；Explorer shell 是标准用户进程。

## 3. 为什么 `winsta0\default` 与方案 A 冲突

方案 A 的启动链是：

- launcher 以管理员（High integrity）启动；
- `CreateRestrictedToken` 产生受限 primary token；
- `CreateProcessAsUser` 带 `lpDesktop = "winsta0\\default"`；
- DSH 在默认桌面显示 Electron 窗口。

这会产生两个同时存在的问题：

1. **桌面隔离缺失**：受限 DSH 与非受限的 Explorer、输入法、其他应用在同一个默认桌面上。受限令牌并没有改变 `WinSta0\Default` 这个 desktop 边界；它只是改变了 token 的 SID/privilege。官方要求把受限应用放到非默认桌面，正是为了阻断跨进程窗口消息攻击。
2. **完整性级别不是桌面隔离的替代品**：DSH 被设为 Medium，Explorer shell 也是标准用户 Medium；UIPI 对同一完整性级别的窗口消息不加干预。因此 Medium 不能阻止 DSH 向默认桌面上的 shell/同级别应用发送消息。High/Low 也不是官方给出的替代方案；Low 会带来兼容性和其他风险。

## 4. 可选桌面架构

| 方案 | 机制 | 可见/可交互 | 安全性 | DSH 兼容性 | 当前结论 |
|---|---|---|---|---|---|
| A1 默认桌面 | `winsta0\default` | 直接可见 | 与官方建议冲突；可向同桌面非受限应用发消息 | 最高 | **不通过安全要求**；只能由龙娘明确接受残余风险，不能称为“安全等价” |
| A2 `WinSta0` 内独立 desktop | `CreateDesktop("DSH")`，`lpDesktop="winsta0\\DSH"` | 切换后可见；同一时刻只有一个桌面活动 | 窗口消息不能跨 desktop；剪贴板仍属同一窗口站，需实测 | 托盘/任务栏/输入法/拖放/通知风险高 | 设计上可行，但 UX **未验证/大概率不可接受** |
| A3 独立 Window Station | `CreateWindowStation("iT-DSH")` + desktop | **不能显示 UI/接收输入**（非交互式窗口站） | 隔离强 | 不可用于 GUI | **不可行** |
| A4 UI broker + 非默认桌面核心 | DSH 核心/敏感逻辑在非默认 desktop；默认桌面只放受限 UI broker | 默认桌面有 UI；核心不可直接见 | 取决于 broker 的 IPC/消息白名单；broker 是新攻击面 | 需要重写 UI/IPC；未实现 | **仅设计概念，不能作为当前通过依据** |
| A5 无 GUI/服务化 | DSH 核心作为无 UI 进程，另设客户端 | 默认桌面客户端可见 | 需重新设计产品形态 | 不再是现有 DSH | 超出本阶段范围 |

### 4.1 `WinSta0` 内的独立 desktop

官方事实：

- `WinSta0` 是唯一交互式窗口站；
- `WinSta0` 可以有多个 desktop；
- 同一时刻只有一个 desktop 是 active/input；
- 窗口消息只在同一个 desktop 内传递；
- `SwitchDesktop` 只能切换当前窗口站内的 desktop。

因此 A2 的可行形态是：

1. 在 `WinSta0` 创建 `DSH` desktop；
2. DSH 进程以受限令牌启动到 `winsta0\DSH`；
3. 用户通过受控的切换器/快捷键切换到 `DSH` desktop；
4. 离开 DSH 时切回 `Default`。

但这条路径的 UX 代价很高：

- DSH 窗口不是“和桌面上的其他窗口并排”；用户必须切换整个桌面；
- 默认桌面的任务栏/托盘不覆盖 DSH desktop；
- 拖放、剪贴板、输入法、屏幕截图、通知、语音权限弹窗、文件打开对话框等都要重新验证；
- 切换器的权限/热键本身是新的攻击面；
- 如果 DSH 需要与默认桌面应用协作，跨 desktop 的窗口消息被阻断，必须另设 IPC。

### 4.2 独立 Window Station 为什么不可行

官方明确：只有交互式窗口站 `WinSta0` 能显示 UI 或接收用户输入；其他窗口站是非交互式的，服务创建的进程不能显示 UI。故 `CreateWindowStation("iT-DSH")` 不能作为“既有 GUI、又能隔离”的方案。

### 4.3 UI broker 的概念边界

可能的 broker 形态：

- 默认桌面运行一个**受限的** UI 代理（只负责窗口/托盘/输入转交）；
- 敏感 DSH 核心运行在非默认 desktop；
- 两者通过命名管道/本地 RPC 通信，消息白名单、长度限制、无任意句柄传递；
- broker 不持有 DSH 数据 ACL，不执行任意命令。

但这不是当前 DSH 的实现；broker 自身会成为新的攻击面。若 broker 以非受限令牌运行，受限核心可通过 broker 间接攻击默认桌面；若 broker 也受限，broker 可能无法完成托盘/输入法/拖放。该方案必须先做威胁建模和原型，不能在本阶段写成“已解决”。

## 5. UX 风险清单

| 能力 | 默认桌面（A1） | `WinSta0\DSH`（A2） | 独立 Window Station（A3） | 需要验证 |
|---|---|---|---|---|
| 窗口可见 | 是 | 切换后是 | 否 | A2 切换器 |
| 任务栏/托盘 | 是 | 默认桌面任务栏不覆盖；托盘图标可能不可见 | 否 | A2 托盘代理 |
| 窗口消息 | 同桌面可发 | 跨 desktop 被阻断 | 跨 window station 阻断 | A2 是否需要跨 desktop IPC |
| 剪贴板 | 共享 | 同一 window station 的剪贴板；跨 desktop 行为需实测 | 独立窗口站剪贴板，默认不可用 | A2 复制/粘贴 |
| 拖放 | 可用 | 跨 desktop 很可能不可用 | 不可用 | A2 拖放 |
| 输入法 | 可用 | 需切换后输入；IME 能否附着需实测 | 不可用 | A2 中文输入 |
| 语音/麦克风 | 可用 | 可能可用；权限弹窗在默认桌面 | 不可用 | A2 语音 |
| 通知/权限弹窗 | 可用 | 可能出现在默认桌面，用户看不到 DSH 上下文 | 不可用 | A2 通知 |
| 屏幕截图/共享 | 可用 | 只能截当前 desktop；跨 desktop 需特殊 API | 不可用 | A2 截图 |
| 文件打开对话框 | 可用 | 可能可用，但跨 desktop 焦点/权限需测 | 不可用 | A2 文件对话框 |

## 6. Medium Integrity 能否替代非默认桌面？

**不能。** 理由：

1. 官方受限令牌文档的桌面要求是独立要求，没有“Medium 可以替代”的表述。
2. UIPI 只阻止低完整性向高完整性发送消息；**同一完整性级别之间不干预**。DSH 设为 Medium，Explorer shell 也是标准用户进程；默认桌面上的同级别应用仍可收到 DSH 的窗口消息。
3. Medium 仍保留 `TokenUser=Administrator`（方案 A）；它降低的是完整性级别，不是桌面边界。
4. 把 Medium 写成“默认桌面安全问题的解决办法”没有官方依据；本审查明确拒绝这种写法。

如果龙娘选择接受 A1 的默认桌面残余风险，必须把它记录为**风险接受**，不能记录为“已满足官方桌面隔离要求”。风险接受还需限定：

- DSH 不处理不可信插件/不受信输入；
- 默认桌面上的同级别应用被视为可信；
- 有窗口消息/剪贴板/拖放的监控或限制；
- 发生安全事件时可回滚。

## 7. 建议的通过/失败标准

方案 A 的桌面安全评审建议采用以下标准（最终由龙娘确认）：

| 编号 | 标准 | 通过条件 |
|---|---|---|
| D-01 | 桌面位置 | DSH 运行在非默认 desktop（`WinSta0\DSH`），或使用经验证的 UI broker；不得直接使用 `winsta0\default` |
| D-02 | 窗口消息边界 | 从 DSH 到默认桌面非受限应用的 `SendMessage`/`PostMessage` 测试必须被阻断，或证明目标不可达 |
| D-03 | 剪贴板 | 明确 DSH 与默认桌面之间的剪贴板策略；不得无意共享敏感内容 |
| D-04 | 输入法/拖放/托盘 | 至少一种可接受的输入与托盘方案；否则 UX 判定失败 |
| D-05 | 语音/权限弹窗 | 语音、麦克风、UAC/权限提示有明确路径，不能把用户锁在不可见 desktop |
| D-06 | 切换器安全 | 切换器有认证/授权，不能被任意进程滥用 |
| D-07 | 回滚 | 切回默认 desktop、终止 DSH、恢复快照可执行 |

当前 D-01 至 D-07 全部 **NOT VERIFIED**；A1 直接违 D-01。

## 8. 对 A/B 顺序的影响

- 本轮仍按第十八阶段要求：先测 B，后测 A。
- 在 B 测试期间，不创建/不切换 DSH 专用 desktop；B 用标准账户在默认桌面验证兼容性基线。
- 进入 A 之前，龙娘必须先对 D-01 作出选择：非默认 desktop、UI broker，或明确接受 A1 残余风险。否则 A 的桌面测试没有合法通过标准。
- 本审查不替龙娘选 A/B；它只指出 A 当前设计的桌面安全冲突。
