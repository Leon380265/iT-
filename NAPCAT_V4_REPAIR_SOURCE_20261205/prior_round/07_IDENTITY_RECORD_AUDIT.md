# 07 身份记录 `desktop-qq-process.json` 审计

## 预期路径

V4 在 `index.js L5668-L5671` 使用：

```text
join(cfg.dataDir, 'desktop-qq-process.json')
```

当前 `cfg.dataDir` 与 bridge `cacheDir` 均为：

```text
D:\iT\dsh-home\im-bridge
```

因此本轮预期路径是：

```text
D:\iT\dsh-home\im-bridge\desktop-qq-process.json
```

## 实际检查

| 路径 | 是否存在 | 说明 |
|---|---|---|
| `D:\iT\dsh-home\im-bridge\desktop-qq-process.json` | **否** | V4 预期路径 |
| `D:\iT\dsh-im-bridge\desktop-qq-process.json` | **否** | 旧源码目录旁的副本也不存在 |
| `D:\iT` 下同名文件递归检索 | **0 个** | 没有找到可替代记录；检索仅限 `D:\iT`，未扫描 D 盘其他目录 |

结论：当前没有任何 `desktop-qq-process.json` 可供 V4 读取。

## 如果第一层修复，V4 仍会在这里失败

`index.js L5672-L5677`：

```js
try {
  record = JSON.parse(readFileSync(recordPath, 'utf8'));
} catch {
  throw Error('缺少NapCat启动进程记录，拒绝信任本机OneBot');
}
```

因此，即使 WebUI 配置读取问题修复，当前缺失记录也会让 V4 在 `verifyDesktopOneBotListenerProcess()` 内抛出：

```text
缺少NapCat启动进程记录，拒绝信任本机OneBot
```

这是独立的第二层阻塞，不是同一个错误的重复描述。

## 记录写入机制的结构性问题

`desktop-napcat.js L44-L47` 的 `rememberProcess(parent)`：

- 只查询 `Name='QQ.exe'`；
- 只查询 `ParentProcessId` 等于传入 `parent` 的**直接子进程**；
- 找到后把该 QQ 进程的 `pid`、`createdTicks`、`exe` 写入记录。

当前进程树：

```text
NapCatWinBootMain.exe 25156
└─ QQ.exe 2116                 <-- 启动器的直接 QQ 子进程
   ├─ QQ.exe 16172
   ├─ QQ.exe 17568
   └─ QQ.exe 24680             <-- 3000/3001/6099 的实际监听者
```

假设以启动器 PID `25156` 作为 `parent` 调用 `rememberProcess(25156)`，查询会命中 `2116`，记录很可能是：

```json
{
  "pid": 2116,
  "exe": "D:\\iT\\NapCat.52230.Shell\\QQ.exe",
  "createdTicks": "<2116 的创建时间 ticks>",
  "qq": "3200****84"
}
```

而 V4 要求：

```text
recordPid === 3001 的唯一监听 PID
```

当前监听 PID 是 `24680`，不是 `2116`。因此即使记录文件被写入，`index.js L5737-L5743` 的 `listenerPid !== recordPid` 判断仍会失败。这是进程模型层面的第三层阻塞。

## 为什么当前没有写入

- 当前 NapCat 由外部启动器 `NapCatWinBootMain.exe 25156` 启动；
- 没有观察到 bridge 调用 `localNapCat.start()` 并执行 `rememberProcess()` 的记录；
- 自动恢复日志持续为：

```text
napcat automatic restart skipped: account is unconfirmed or remote; websocket reconnection remains active
```

身份未通过 V4，自动恢复不会触发破坏性重启；因此也没有通过恢复路径生成记录。

## 结论

`IDENTITY_RECORD=MISSING`，并且写入模型存在“记录根 QQ 进程、V4 要求监听 NodeService”的结构性不一致。该问题必须在 V4 重测前解决，不能通过降低 V4 条件绕过。
