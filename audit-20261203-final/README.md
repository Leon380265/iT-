# audit-20261203-final — soul 并发写 & 特权工具权限终审整改

## 0. 边界声明

- 所有代码、测试、日志均来自沙盒 `D:\iT\dsh-test-lab`。
- 生产 `D:\iT\dsh-im-bridge` 本轮**只读核验，未写入**。
- 生产根级 `.js` 文件数：174；canonical 合并 SHA256：
  `97220dc9c1f35f04b72c9df2cd36eee63ada8b893b9656c670b4c8f49736633a`（与整改前一致）。
- 生产 `index.js` SHA256：
  `865b23d1dd48bf0acbcedf9decbca242607a113ec569fcd3270e4312d7ab086a`。
- 本包只声称实际运行过的测试，未重跑依赖主机 `md5sum` 的 8 项极限驱动。

## 1. 漏洞 1：soul 多进程并发写互相覆盖

### 1.1 修复点

1. `src/index.js` 的 `writeAtomic(file, value)` 临时文件名由固定 `${file}.tmp` 改为：
   `` `${file}.tmp.${process.pid}.${Date.now()}.${randomUUID()}` ``
   并在 `finally` 中清理本进程残留 temp。
2. `src/index.js` 新增 `withFileLock(file, fn, timeoutMs=8000)`：
   - 同目录 `file + '.lock'`，`openSync(lock, 'wx')` 原子抢锁；
   - 抢不到时每 20ms 重试，超过 8s 抛 `SOUL_LOCK_TIMEOUT`；
   - 锁文件 mtime 超过 8s 视为陈旧锁并清理；
   - `finally` 释放锁文件。
3. `src/soul.js` 新增 `conflictFor()`，错误码 `SOUL_CONFLICT`，附带
   `file / expectedMtimeMs / actualMtimeMs`。
4. `createSoulStore` 新增 `mtimes` 缓存与 `mtimeOf()`：
   - `get()` 在 `storage.withLock` 内读取文件并记录当前 mtime；
   - `save()` 写入前比较“读取时 mtime”和“当前 mtime”，不一致立即抛
     `SOUL_CONFLICT`，不调用 `storage.write`；
   - 写入成功后刷新 mtime；
   - `tick()` 的 catch 对 `SOUL_CONFLICT` 直接重抛，避免失败状态回写二次覆盖；
   - `reload()` 同时清空 cache 与 mtimes。
5. `src/index.js` 注入 storage：
   - `stat: f => statSync(join(growthDir(), f))`
   - `withLock: (f, fn) => withFileLock(join(growthDir(), f), fn)`
6. 兼容性：旧测试 storage 没有 `stat / withLock` 时，mtime/锁校验自动跳过，不破坏既有 soul 防覆盖测试。

`src/index.js` 本轮完整差异补丁：`patches/index.js.final.patch`（基于
`src/index.js.bak-20261203-before-final2`，仅作人工复核用；本包 `src/index.js`
为完整最终文件）。

### 1.2 真实多进程测试

测试文件：`test-soul-multiprocess.mjs`、`test-soul-storage.mjs`、`soul-multiprocess-child.mjs`。

- 父测试写入旧 soul 种子文件；
- 用 `child_process.spawn` 同时拉起 3 个真实子进程 A/B/C，使用 3 个不同 PID；
- 3 个子进程先各自 `snapshot()` 把旧 mtime 装入缓存，等到同一 `START_AT` 后
  同时 `tick({force:true})`；
- 断言：恰好 1 个成功、恰好 2 个 `SOUL_CONFLICT`、最终文件 JSON 完整、
  `text` 等于唯一赢家、`status.state='completed'`、目录无残留 `.tmp.* / .lock`。

运行命令：

```powershell
cd D:\iT\audit-20261203-final
node --test test-soul-multiprocess.mjs
```

原始日志：`logs/SOUL-MULTIPROCESS-RAW-20261203.txt`（TAP 1/1 PASS）。

## 2. 漏洞 2：特权工具跳过权限检查

### 2.1 修复点

1. `src/execution-runtime.js` 的 `createExecutionRuntime()` 新增可选
   `hostDenial=()=>undefined`。
2. 新增 `privilegeGate(exec, context)`：
   - 先执行 `hostDenial(exec, context)`；
   - 工具名在 `ADMIN` 集合或匹配 `/^bridge_/` 时，显式调用
     `policy.check(metaFor(context), actual, trusted(...), {allowMatchingGrant:true})`；
   - 任一检查失败返回 `{ok:false, reason, error, source}`。
3. 新增 `gateError()`：优先保留 `policy.check` 原始错误码；否则包装成
   `AGENT_DENIED`，并带 `tool` 字段。
4. `preview()` 第一行执行 `privilegeGate`，未通过直接返回拒绝原因。
5. `beginHost()` 第一行执行 `privilegeGate`，未通过直接抛 `gateError`。
6. `nativeDesktopDelegation` 分支位于 `privilegeGate` 之后；parent 未 started 时，
   先对实际 `pwsh` 操作执行一次 `policy.check`，再写 delegate entry。
7. `src/index.js` 的 `currentOwnerToolDenial()` 新增：
   - `AGENT_SAFE_TOOLS = new Set(['bridge_context','bridge_memory_submit','bridge_memory_candidates'])`；
   - 子 Agent 调任何 `bridge_` 工具，除上述三个安全通道外，一律
     `AGENT_DENIED: 子 Agent 禁止特权工具 <name>`；
   - 工具执行入口构造 `error.code='AGENT_DENIED'`、`error.tool=exec.name` 后再抛。
8. `src/index.js` 注入 `hostDenial`：

```js
hostDenial: (exec, context) =>
  currentOwnerToolDenial(
    context?.chat || chats.get(String(exec.agent?.id || '')),
    exec
  )
```

### 2.2 特权拦截测试

测试文件：`test-privileged-tools.mjs`，9 个 test：

1. 子 Agent 调 `bridge_life_qq`：`preview` 返回 `AGENT_DENIED`
2. 子 Agent 调 `bridge_life_qq`：`beginHost` 抛 `code=AGENT_DENIED`
3. 子 Agent 调 ADMIN `bridge_recharge`：`preview` 被拦
4. 子 Agent 调 ADMIN `bridge_recharge`：`beginHost` 被拦
5. 子 Agent 只读 `bridge_context(list)` 仍放行
6. 号主私聊 `bridge_life_qq` 正常放行
7. `hostDenial` 对普通工具入口先执行
8. 源码顺序断言：`privilegeGate` 在 `nativeDesktopDelegation` 之前
9. `index currentOwnerToolDenial` 对子 Agent 的 `bridge_` 特权工具有硬编码拒绝

运行命令：

```powershell
cd D:\iT\audit-20261203-final
node --test test-privileged-tools.mjs
```

原始日志：`logs/PRIVILEGED-RAW-20261203.txt`（TAP 9/9 PASS，duration 约 110ms）。

## 3. 回归结果

| 测试 | 结果 | 说明 |
|---|---|---|
| `test-privileged-tools.mjs` | 9/9 PASS | 新增特权拦截 |
| `test-soul-multiprocess.mjs` | 1/1 PASS | 3 真实子进程，1 成功 + 2 冲突 |
| `test-soul-overwrite-guard.mjs` | 4/4 PASS | 旧 soul 防覆盖回归 |
| `test-hardening-permissions.mjs` | 10/10 PASS | 子 Agent 原生写工具硬隔离回归 |
| `test-hardening-lifecycle.mjs` + `test-hardening-env.mjs` | 12/12 PASS | 生命周期/环境回归 |
| `test-deep-model-abuse.mjs` | 7/7 PASS | 模型乱搞/证据伪造回归 |

合计本轮实际运行 43 项通过。

## 4. `sandbox-memory-lifecycle.js` / `importance-index.js`

这两个文件本包内为当前硬化版完整源码，本轮未再修改：

- `src/sandbox-memory-lifecycle.js`：71 行，级联顺序
  `hub.snapshot → collectFactIds → importance.remove → hub.clear`；
  `importance.remove` 在 degraded 时抛异常，`hub.clear` 不执行；人格默认保留。
- `src/importance-index.js`：157 行，`remove()` 在 degraded 时抛错；
  `save()` 仍使用固定 `path + '.tmp'`，与本轮 soul 并发修复无关。

## 5. 复现

```powershell
# 全量定向回归
node --test test-privileged-tools.mjs test-soul-multiprocess.mjs test-soul-overwrite-guard.mjs

# 单独跑多进程证据
node --test test-soul-multiprocess.mjs

# 单独跑特权拦截证据
node --test test-privileged-tools.mjs
```

## 6. 文件指纹

见 `SHA256SUMS.txt`。GitHub 最终 Commit Hash 与目录链接在交付消息中给出。
