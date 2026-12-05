# 08 WebUI 配置路径与 `loginClient` 构造顺序审计

## 核心事实

| 项 | 值 |
|---|---|
| 实际 NapCat 安装目录 | `D:\iT\NapCat.52230.Shell` |
| 实际 `webui.json` | `D:\iT\NapCat.52230.Shell\config\webui.json`，存在 |
| 默认目录 `C:\Users\Administrator\NapCat` | **不存在** |
| 默认目录下的 `config\webui.json` | **不存在** |
| 当前 bridge 生效设备目录 | `D:\iT\NapCat.52230.Shell`（`/im-bridge/login` 的 `dir`） |
| 当前 bridge 登录读取结果 | `WEBUI_CONFIG`：无法读取本机 NapCat WebUI 配置 |

**生效目录正确，但登录客户端仍读不到配置**。这不是文件权限或文件缺失问题，而是 `loginClient` 内部使用的 `workDir` 与当前 `cfg.napcat.dir` 不一致。

## 代码顺序

`D:\iT\dsh-im-bridge\index.js`：

```js
// L9501
const loginClient = createNapCatLoginClient({
  napcatDir: cfg.napcat.dir,
  workDir: process.env.NAPCAT_WORKDIR || cfg.napcat.dir
});
```

```js
// L12573-L12578
deviceProfiles = createDeviceProfiles({
  ...
  current: () => ({
    wsUrl: cfg.wsUrl,
    accessToken: cfg.accessToken,
    napcatDir: cfg.napcat.dir,
    launcher: cfg.napcat.launcher
  }),
  apply: (profile, {startup}) => {
    ...
    cfg.wsUrl = profile.wsUrl;
    cfg.accessToken = profile.accessToken;
    cfg.napcat.dir = profile.napcatDir;
    cfg.napcat.launcher = profile.launcher;
    ...
  }
});
```

`device-profiles.js`：

```js
// L34-L45：load() 读取 runtime-desktop.json
// L43：如果本机 desktop profile 已配置，立即 apply
if (state.profiles[own].configured !== false) {
  options.apply(effective(state.profiles[own]), {startup: true});
}

// L76：createDeviceProfiles() 在构造末尾执行 load()
load();
```

### 执行顺序

1. `L9501` 先构造 `loginClient`，把当时的 `cfg.napcat.dir` 作为**字符串**捕获进闭包。
2. `L12573` 才构造 `deviceProfiles`。
3. `device-profiles.js L76` 的 `load()` 读取 `runtime-desktop.json`，并在 `L43` 调用 `apply()`。
4. `index.js L12578` 把 `cfg.napcat.dir` 改成 `D:\iT\NapCat.52230.Shell`。

第 1 步捕获的是旧值，后续修改 `cfg.napcat.dir` 不会改变已经构造好的 `loginClient.workDir`。`loginClient` 每次调用 `load()` 只是重新读取 `join(workDir, 'config', 'webui.json')`，`workDir` 仍是旧字符串。

## 当前设备配置

`D:\iT\dsh-home\im-bridge\device-sync\profiles\runtime-desktop.json`：

```json
{
  "wsUrl": "ws://127.0.0.1:3001",
  "napcatDir": "D:\\iT\\NapCat.52230.Shell",
  "launcher": "D:\\iT\\NapCat.52230.Shell\\napcat.bat",
  "configured": true,
  "tokenConfigured": true,
  "hasAccessToken": false
}
```

- SHA256：`013282A9E3B9BAFAC7DDC78C583195356AF1EAEE33CA5E4477DFA5246542897E`
- `configured=true`，所以 `deviceProfiles.load()` 会执行 `apply()`，确实会把 `cfg.napcat.dir` 改为实际目录。
- 这也解释了 `/im-bridge/login` 返回的 `dir` 已经是实际目录，而 `loginClient` 仍然失败。

## 受控对比

用同一个 `napcat-login-client.js`，分别以默认目录和实际目录构造客户端，调用只读 `getStatus()`：

| 构造目录 | 结果 | 错误码/状态 |
|---|---|---|
| `C:/Users/Administrator/NapCat` | 失败 | `WEBUI_CONFIG`，错误文本与 bridge 日志完全一致 |
| `D:/iT/NapCat.52230.Shell` | 成功 | `isLogin=true`、`loginPhase=ready` |

这说明：

- 实际 `webui.json` 本身可读、格式有效、令牌有效；
- 失败只由目录选择造成；
- bridge 的 `loginClient` 使用的目录行为与默认目录完全一致。

## `NAPCAT_WORKDIR` 检查

- `D:\iT\launcher\launcher.ps1`：未出现 `NAPCAT_WORKDIR`。
- `D:\iT\NapCat.52230.Shell\napcat.bat`：未出现 `NAPCAT_WORKDIR`。
- 当前审计 shell 的进程/用户/机器环境变量：均未定义 `NAPCAT_WORKDIR`。
- 本轮没有直接枚举 PID `1492` 的进程环境块；因此不能把“环境变量一定为空”写成绝对事实。但启动脚本未设置、默认目录不存在、默认目录构造能稳定复现同一错误，三者已足以定位当前生产路径。

## 结论

`CONFIG_PATH=FAIL`。直接根因是 **`loginClient` 在设备配置应用之前构造并捕获旧目录**，不是 WebUI 文件损坏，也不是令牌错误。

修复方向需由龙娘决定，例如在设备配置应用后构造 `loginClient`，或让其 `workDir` 惰性读取当前 `cfg.napcat.dir`。本轮不修改代码、不重启 bridge。
