# PATCH_DIFF — Watchdog 长任务误清理最小补丁

**状态：仅生成候选文件，未部署生产。**

- 生产文件：`D:\iT\dsh-im-bridge\index.js`（只读）
- 候选文件：`D:\iT\dsh-watchdog-longtask-fix-20261204\PATCHED_INDEX.js`
- 固定参考：GitHub `e338472249cda9c745162cc430ad53bf7578a7df`，文件 `dsh-recall-readonly-round9-patch-20261203/index.js`
- 本机工作目录：`D:\iT\dsh-watchdog-longtask-fix-20261204`
- 生成时间：2026-12-04

## 1. 输入核对

| 项目 | 结果 |
|---|---|
| 本机生产 `index.js` SHA256 | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` |
| 本机生产 `index.js` 大小 | 978,578 B |
| 固定参考 `index.js` SHA256 | `AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862` |
| 固定参考 `index.js` 大小 | 981,561 B |
| 缺陷函数 `hasActiveExecutionProtection` 生产/参考是否逐字节一致 | 是（1,342 B，SHA256 `F62DB1EA34C71F632D6F4D38C730C5F4BB5B56374FF333B5A516792D63B5FFC2`） |
| 缺陷函数 `__fpOf` 生产/参考是否逐字节一致 | 是（566 B，SHA256 `4D64361822370CDF46DB1E80F23E7C8883833E33468DFB5E1804C3601859E5EA`） |

结论：本次缺陷区域在本机生产源码与固定参考中逐字节相同，补丁按任务给出的文本原样适配，不需要做结构性改写，也没有用 Round9 候选整文件覆盖生产源码。

## 2. 改动概览

共 4 处改动，全部在 `D:\iT\dsh-im-bridge\index.js` 的看门狗区域：

| # | 位置（生产行号） | 改动 | 目的 |
|---|---|---|---|
| 1 | 6705-6708 | 删除 20 分钟硬保护常量及其 3 行说明注释 | 该常量在函数改写后已无任何读取点；保留会误导后续维护者重新引入时间上限 |
| 2 | 6709-6746 → 候选 6705-6738 | 重写 `hasActiveExecutionProtection` | 保护判定改为真实生命周期（登记存在且未 Abort），删除 20 分钟上限与 80 分钟回收 |
| 3 | 6760-6769 → 候选 6752-6770 | 重写 `__fpOf` | 进度指纹由“最后一段长度”改为真实内容哈希 `textHash` |
| 4 | 6773 → 候选 6774 | 调用改为 `hasActiveExecutionProtection(key)` | 去掉已无意义的时间参数；同步修正一行相邻注释 |

未改动：`activeToolExecutions` 的登记与 `rawHost.then(__releaseActiveTool, __releaseActiveTool)` 释放机制、`Promise.race` 的 180 秒等待、`TOOL_TIMEOUT` 分支、`executionRuntime.beginHost/finish`、`NO_PROGRESS_MS`、`STALE_MS`、`EXEC_STALE_MS`、`HOST_TOOL_TIMEOUT_MS`、`TURN_TIMEOUT_MS`、60 秒 prompt admission、本地任务 `AbortSignal.timeout(900000)`、任务队列/发送队列/pendingCalls、session 创建/切换/取消、记忆/人格/索引/settings。

## 3. 完整 diff

对比对象：`evidence\SOURCE_INDEX_PROD.js`（生产副本）→ `PATCHED_INDEX.js`（候选）。

```diff
--- a/dsh-im-bridge/index.js
+++ b/dsh-im-bridge/index.js
@@ -6697,52 +6697,44 @@ async function zzzSleepyPing(key) {
 
   // === 外部看门狗：清理火山引擎假死留下的僵尸 single-flight 锁 ===
   let watchdogClearing = false;
   const lateExecWatch = new Map(); // [patch 2026-11-24] late result delivery
   const __progWatch = new Map();
   const __turnAborts = new Map();
   // 正在执行的宿主工具独立登记，不依赖 Runtime 的许可登记快照。
   const activeToolExecutions = new Map();
-  // 20 分钟：覆盖目前最长的 900 秒本地/ComfyUI 执行期限，
-  // 额外留出 300 秒用于工具包装、结果回传和正常收尾。
-  // 超过该期限不再无限保护，由原 Watchdog 恢复路径接管。
-  const WATCHDOG_EXECUTION_PROTECTION_MS = 20 * 60 * 1000;
-  function hasActiveExecutionProtection(key, now = Date.now()) {
+  function hasActiveExecutionProtection(key) {
     let protectedWork = false;
+    // activeToolExecutions 的登记由 rawHost Promise 的真实完成事件释放。
+    // 因此，记录存在且未被 Abort，代表底层宿主工具仍处于执行生命周期。
     for (const [id, item] of activeToolExecutions) {
-      const startedAt = Number(item?.startedAt);
-      if (!item || !Number.isFinite(startedAt) || startedAt <= 0) {
-        activeToolExecutions.delete(id);
-        continue;
-      }
-      const age = now - startedAt;
-      // 对超过硬保护期限一小时的孤立记录进行内存回收。
-      if (age > WATCHDOG_EXECUTION_PROTECTION_MS + 60 * 60 * 1000) {
+      if (
+        !item ||
+        typeof item !== 'object' ||
+        typeof item.key !== 'string' ||
+        !item.key ||
+        !Number.isFinite(Number(item.startedAt)) ||
+        Number(item.startedAt) <= 0
+      ) {
         activeToolExecutions.delete(id);
         continue;
       }
       if (
         String(item.key) === String(key) &&
-        age >= 0 &&
-        age < WATCHDOG_EXECUTION_PROTECTION_MS &&
         item.signal?.aborted !== true
       ) {
         protectedWork = true;
       }
     }
-    // 本地任务不经过 API tools/execute，需要读取 localTurns 的真实执行状态。
+    // 本地任务同样以 localTurns 的真实生命周期判断。
+    // 正常完成后 finally 会删除登记；真正被取消时 AbortSignal 会标记 aborted。
     const local = localTurns.get(String(key));
-    const localStartedAt = Number(local?.startedAt);
     if (
       local &&
-      Number.isFinite(localStartedAt) &&
-      localStartedAt > 0 &&
-      now >= localStartedAt &&
-      now - localStartedAt < WATCHDOG_EXECUTION_PROTECTION_MS &&
       local.controller?.signal?.aborted !== true
     ) {
       protectedWork = true;
     }
     return protectedWork;
   }
   function watchdogSweep() {
     if (stopped || watchdogClearing) return;
@@ -6756,26 +6748,35 @@ async function zzzSleepyPing(key) {
         const staleLimit = (now - rotatedAt < 600000) ? 600000 : STALE_MS;
         const EXEC_STALE_MS = 900000;   // [patch 2026-11-24] executing turn stale after 15min
         // [P1 2026-11-26] stuck means NO MOVEMENT, not long runtime
         const NO_PROGRESS_MS = 240000;
         const __fpOf = function (_t) {
           try {
             const p = Array.isArray(_t.parts) ? _t.parts.length : 0;
             const v = Array.isArray(_t.visibleParts) ? _t.visibleParts.length : 0;
-            const last = (Array.isArray(_t.parts) && _t.parts.length) ? _t.parts[_t.parts.length - 1] : null;
-            let tail = 0;
-            if (last) { try { tail = String(typeof last === 'string' ? last : JSON.stringify(last)).length; } catch { tail = 0; } }
+            const last = (Array.isArray(_t.parts) && _t.parts.length)
+              ? _t.parts[_t.parts.length - 1]
+              : null;
+            let tail = '';
+            if (last !== null && last !== undefined) {
+              const serialized = typeof last === 'string'
+                ? last
+                : JSON.stringify(last);
+              tail = textHash(String(serialized ?? ''));
+            }
             return p + '.' + v + '.' + tail;
-          } catch { return 'err'; }
+          } catch {
+            return 'err';
+          }
         };
         let stuckAudit = null, stuckAgeMs = 0, stuckWhere = '';
         // 三条 Watchdog 清理路径共同使用同一份真实执行保护状态。
-        // 活跃宿主工具或本地任务尚未超过保护期限时，不清理当前会话。
-        let openProgressing = hasActiveExecutionProtection(key, now);
+        // 活跃宿主工具或本地任务仍处于执行生命周期时，不清理当前会话。
+        let openProgressing = hasActiveExecutionProtection(key);
         if (chat.turns && chat.turns.size) {
           const __turns = [...chat.turns.values()].filter(function (_t) { return _t && _t.startedAt; });
           if (__turns.length) {
             const __fp = __turns.map(__fpOf).join('|');
             const __prev = __progWatch.get(key);
             if (!__prev || __prev.fp !== __fp) __progWatch.set(key, { fp: __fp, at: now });
             const __idle = now - ((__progWatch.get(key) || {}).at || now);
             if (__idle < NO_PROGRESS_MS) openProgressing = true;
```

## 4. 逐处说明

### 4.1 删除 20 分钟硬保护常量

原常量 `WATCHDOG_EXECUTION_PROTECTION_MS = 20 * 60 * 1000` 只被 `hasActiveExecutionProtection` 使用。函数改写后它没有任何读取点，属于死代码；配套注释写的是“超过该期限不再无限保护”，与修复后的语义相反。按“删除 20 分钟硬保护期限”的要求一并移除，未触碰其他常量。

### 4.2 活跃执行保护改为真实生命周期

修改前：
- 登记只保护 `0 <= age < 20min`；
- `age > 80min` 时直接把仍然有效的登记从 Map 删除；
- 本地任务同样受 20 分钟限制。

修改后：
- 登记存在、`key` 匹配、`signal.aborted !== true` 即受保护；
- 不再用运行时长推断 Promise 已失效；
- 仍然清理结构非法的记录（`null`、非对象、`key` 非字符串/空串、`startedAt` 非正数）；
- 仍然尊重 `AbortSignal`：被取消的任务不继续获得保护；
- 本地任务改为“登记存在且 `controller.signal.aborted !== true`”。

这符合登记语义：`activeToolExecutions` 只在 `rawHost` 真正 resolve/reject 时由 `__releaseActiveTool` 删除；`Promise.race` 的 180 秒超时不会删除登记，因此“登记还在”就等于“底层工具还在跑”。

### 4.3 进度指纹比较真实内容

修改前 `tail` 是最后一段序列化后的字符长度，内容等长替换无法识别；修改后使用 `textHash`（来自 `bridge-features.js`，已在 index.js 第 144 行导入）计算内容哈希。指纹结构仍为 `parts.length + '.' + visibleParts.length + '.' + hash`，比较方式、`__progWatch` 的写入时机和 `NO_PROGRESS_MS` 判定均未改变。

注意：`textHash` 会做 NFKC、去空白和小写归一化，因此“只改空格/大小写”的变化不会被视为进度；这是既有哈希函数的行为，本次未修改该函数。

### 4.4 调用点

`hasActiveExecutionProtection(key, now)` → `hasActiveExecutionProtection(key)`。函数已不使用时间参数，保留传参会让读者误以为仍有时间窗口。相邻一行注释同步改为“仍处于执行生命周期”，避免继续暗示存在保护期限。

## 5. 明确未修改

- `NO_PROGRESS_MS = 240000`、`STALE_MS = 300000`、`EXEC_STALE_MS = 900000`
- `HOST_TOOL_TIMEOUT_MS` 与 shell 工具 180 秒 `Promise.race` 等待
- `TURN_TIMEOUT_MS`、60 秒 prompt admission 超时
- 本地任务 `AbortSignal.timeout(900000)`
- `activeToolExecutions` 的登记字段、登记时机、`rawHost.then(...)` 释放、`TOOL_TIMEOUT` 分支保留逻辑
- `executionRuntime.beginHost/finish`、`startedSnapshot` 的 180 秒 recent-tool 判定
- 任务队列、发送队列、`pendingCalls` 清理、`lateExecWatch` 补偿、session 创建/切换/取消
- 记忆、人格、索引、settings 与全部业务功能

## 6. 边界

- 生产 `D:\iT\dsh-im-bridge\index.js` 未修改，SHA256 仍为 `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A`。
- 补丁只写入独立候选文件 `PATCHED_INDEX.js`。
- 未启动、停止或重启 DSH，未启停任何服务。
- 未创建生产 runs/dumps，未创建诊断包装器。
- 未部署，未替换生产文件。
