# 第四阶段：organ 与 settings watcher 补丁设计说明

- 性质：**设计说明，供龙娘独立审查；本阶段不修改任何生产文件，不装配、不回滚**
- 关联证据：第三阶段 `source\dlc\runtime\life-organ.ts`、`life-organ.js`、`organ-host.js`、`organ-loader.js`、`source\settings-watcher\index-settings-watcher-excerpt.js`
- 当前现象：
  - `energy-stipend`、`messenger` 两个旧器官 `kind` 分别为 `patch`、`effector`，均无 `getPromptContext`；host log 每次启动报 `def.getPromptContext is not a function`
  - 两个器官状态文件仍为 `status=loaded`、`lastError=null`、`calls=22`、`lastCallAt=15:47:53.494`；说明异常只进了日志，没有进入健康状态
  - settings watcher 的 `if (filename && filename !== 'settings.json') return;` 会让 `filename=null` 通过过滤；12-02 15:47:46.376 出现一次空重载

## 0. 设计原则

1. **不搞“万能空函数”**：不是所有器官都该有 `getPromptContext`；给缺失方法统一塞 `() => null` 会把 ABI 错误永久藏起来。
2. **只给两个语义上确实没有提示词贡献的旧器官补显式空实现**：`energy-stipend` 是 patch，`messenger` 是 effector，返回 `null` 是正确语义，不是遮掩。
3. **ABI 缺失必须在装载期失败**：新器官缺 `getPromptContext` 应明确拒装，而不是运行时才炸。
4. **运行时异常必须降级且可见**：`life-organ` 的 health 与 `organ-host` 的 `runtime.status` 要统一，WebUI/日志能看到 `degraded`。
5. **watcher 只接受明确的 `settings.json` 事件**：`null`、`undefined`、Buffer 其它文件名一律忽略。

## 1. 两个旧 organ 的最小兼容修复

### 1.1 `energy-stipend.ts`

当前结构：`manifest.kind='patch'`，`capabilities:['patch:runtime','state:read']`，有 `hook`，无 `getPromptContext`。

最小补丁（放在 `hook` 之后、`feedback` 之前或之后均可）：

```ts
  // 本器官是运行时补丁，不向人格提示词贡献任何文本。
  // 显式实现 ABI，返回 null；不是“万能空函数”，只适用于 patch 语义。
  getPromptContext() {
    return null;
  },
```

### 1.2 `messenger.ts`

当前结构：`manifest.kind='effector'`，`capabilities:['tools','net:webhook','state:read','fs:organ']`，注册 `send` / `can_reach` / `set_endpoint` 三个工具，无 `getPromptContext`。

最小补丁：

```ts
  // 本器官是 effector，只提供工具，不向人格提示词贡献文本。
  getPromptContext() {
    return null;
  },
```

### 1.3 为什么不是通用兜底

- 对 patch/effector 器官，`null` 是“没有提示词片段”的真实语义，不会改变提示词内容。
- 对 sensor/self-made 等应当提供提示词的器官，缺方法是缺陷；应该拒装或显式报错，而不是返回 `null` 让它“看起来正常”。
- 因此补丁只落在 `energy-stipend.ts`、`messenger.ts` 两个文件，不扩大到所有器官。

## 2. DLC 装载期 ABI 校验

### 2.1 `life-organ.ts` / `life-organ.js` 的 `defineOrgan`

在 `defineOrgan(def)` 里，`assertManifest(def)` 之后增加：

```js
function assertOrganAbi(def, manifest) {
  const required = ['onLoad', 'feedback', 'getPromptContext'];
  for (const name of required) {
    if (typeof def[name] !== 'function') {
      throw new Error(`[life-organ] 器官 ${manifest.name} 缺少必需 ABI 方法 ${name}()`);
    }
  }
}
```

调用位置：

```js
export function defineOrgan(def) {
  const manifest = assertManifest(def);
  assertOrganAbi(def, manifest);
  ...
}
```

注意：

- `onLoad`、`feedback` 现有类型已要求；`getPromptContext` 也应在 ABI 层强制。
- 这会**立刻暴露** `energy-stipend` / `messenger` 的缺失；所以必须先完成第 1 节的两个最小补丁，再启用该校验，避免一次性把所有旧器官打挂。
- 错误信息只写器官名和方法名，不写配置或私人文本。

### 2.2 `organ-loader.js` 的 `validateManifest`

`validateManifest` 目前只强制 `manifest` 和 `feedback`（L332–L334），不强制 `onLoad`/`getPromptContext`。增加：

```js
for (const key of ['onLoad', 'feedback', 'getPromptContext']) {
  if (typeof organ[key] !== 'function') {
    errors.push(`器官必须实现 ${key}()`);
  }
}
```

这样可以覆盖“没有走 `defineOrgan` 的手写器官”，避免只修一条路径。

### 2.3 兼容顺序

建议龙娘按以下顺序审查/装配：

1. 先给 `energy-stipend.ts`、`messenger.ts` 加显式 `getPromptContext(){return null;}`。
2. 再启用 `defineOrgan` 与 `validateManifest` 的 ABI 强制。
3. 最后跑装载测试：两个旧器官应正常 loaded；新建缺方法器官应被明确拒装；抛出异常的器官应 degraded 且不阻断其它器官。

## 3. 运行时异常降级链路

### 3.1 `life-organ.js` 的 wrapper

当前 `getPromptContext()`：

```js
getPromptContext() {
  if (!ctxRef) return null;
  try {
    return def.getPromptContext(config);
  } catch (error) {
    health.lastError = error instanceof Error ? error.message : String(error);
    ctxRef.log('warn', `getPromptContext 异常：${health.lastError}`);
    return null;
  }
}
```

问题：只写 `lastError`，没有把 `health.status` 置 `degraded`。

建议：

```js
getPromptContext() {
  if (!ctxRef) return null;
  if (typeof def.getPromptContext !== 'function') {
    health.status = 'degraded';
    health.lastError = 'getPromptContext is not a function';
    ctxRef.log('warn', `getPromptContext 缺失：${health.lastError}`);
    return null;
  }
  try {
    return def.getPromptContext(config);
  } catch (error) {
    health.status = 'degraded';
    health.lastError = error instanceof Error ? error.message : String(error);
    ctxRef.log('warn', `getPromptContext 异常：${health.lastError}`);
    return null;
  }
}
```

说明：

- 缺失方法也走降级，避免只有 wrapper 内部 catch 才可见。
- `health.status` 采用“粘性 degraded”，不自动恢复；需要显式重新装载或人工重置，避免一次异常被下一次成功悄悄洗掉。
- 如果龙娘希望“成功即恢复”，应在 `onLoad` 成功或显式 `health.reset()` 时恢复，不在每次 `getPromptContext` 自动恢复。

### 3.2 `organ-host.js` 的提示词聚合

当前 L383–L391：

```js
for (const runtime of this.runtimes.values()) {
  if (runtime.status.status !== 'loaded') continue;
  const raws = [];
  try {
    raws.push(runtime.organ.getPromptContext());
  } catch (error) {
    runtime.status.lastError = String(error);
    this.record(runtime.manifest.name, 'error', `getPromptContext 抛错：${String(error)}`);
  }
  ...
}
```

问题：

- 没有 `typeof` 检查；旧器官直接 TypeError。
- catch 只写 `lastError`，`runtime.status.status` 仍是 `loaded`。
- 没有把 `life-organ` 的 `health.status` 同步到 `runtime.status`。

建议改成：

```js
for (const runtime of this.runtimes.values()) {
  if (runtime.status.status !== 'loaded') continue;
  const raws = [];
  if (typeof runtime.organ.getPromptContext !== 'function') {
    runtime.status.status = 'degraded';
    runtime.status.lastError = 'getPromptContext is not a function';
    this.record(runtime.manifest.name, 'error', runtime.status.lastError);
  } else {
    try {
      raws.push(runtime.organ.getPromptContext());
    } catch (error) {
      runtime.status.status = 'degraded';
      runtime.status.lastError = String(error);
      this.record(runtime.manifest.name, 'error', `getPromptContext 抛错：${String(error)}`);
    } finally {
      this.syncHealth(runtime);
    }
  }
  ...
}
```

新增 helper：

```js
syncHealth(runtime) {
  let health = null;
  try {
    health = typeof runtime.organ.health === 'function' ? runtime.organ.health() : null;
  } catch (error) {
    runtime.status.lastError = String(error);
    return;
  }
  if (!health) return;
  if (health.status === 'degraded') runtime.status.status = 'degraded';
  if (health.status === 'unloaded') runtime.status.status = 'unloaded';
  if (health.lastError) runtime.status.lastError = health.lastError;
}
```

并在 `feedback` 聚合结束后也调用 `syncHealth(runtime)`，让 `feedback` 异常同样进入 `runtime.status`。

注意：

- `runtime.status.status === 'failed'` 优先级最高，`syncHealth` 不应把 failed 改回 degraded/loaded。
- `degraded` 的 runtime 不应该继续参与 prompt 聚合；当前 `if (status !== 'loaded') continue` 已满足。
- `record` 保留，用于审计轨迹；`health` 用于状态一致性。

### 3.3 状态文件可见性

当前 `D:\iT\digital-life-state\organs\energy-stipend.json`：

- `status=loaded`
- `lastError=null`
- `calls=22`
- `lastCallAt=15:47:53.494`

`messenger.json` 同样 `loaded` / `lastError=null`。这说明 host 的 `getPromptContext` 异常没有进入持久化状态。修复后应满足：

- 第一次 prompt 聚合时，`energy-stipend` / `messenger` 为 `degraded`，`lastError='getPromptContext is not a function'`（如果未先补两个空实现）。
- 补两个空实现后，二者保持 `loaded`，`lastError=null`，prompt 不新增内容。
- 任何抛出异常的器官为 `degraded`，但其它器官的 prompt 仍正常返回。

## 4. settings watcher 的 `filename=null` 修复

当前 L1389–L1392：

```js
watcher = watch(dir, (_event, filename) => {
  if (filename && filename !== 'settings.json') return;
  clearTimeout(timer);
  timer = setTimeout(reload, 500);
});
```

问题：

- `filename === null` / `undefined` 时，`filename && ...` 为假，条件不 return，继续 arm reload。
- Windows 上 `fs.watch` 在目录监听、rename/coalesce、文件被占用时可能给出 null；这会触发“无明确文件”的空重载。
- 空重载会 `loadSettings()` 后清空并重 assign 整个 settings 对象；在消息处理中可能造成瞬时配置抖动与额外磁盘读。

建议：

```js
watcher = watch(dir, (_event, filename) => {
  const name = Buffer.isBuffer(filename) ? filename.toString('utf8') : filename;
  if (name !== 'settings.json') return;
  clearTimeout(timer);
  timer = setTimeout(reload, 500);
});
```

可选增强（不属于最小修复）：

```js
watcher.on('error', (error) => {
  log('settings watcher error (non-fatal): ' + String((error && error.message) || error));
});
```

说明：

- 只接受精确 `settings.json`；`settings.json.tmp`、`bridge.log`、`null`、Buffer 其它名字全部忽略。
- 保留 500ms 去抖；一次 burst 仍只 reload 一次。
- 该修复只减少空重载与配置抖动，**不把 watcher 写成 12-02 崩溃原因**；12-02 的空重载与宿主终止时间相邻，但没有因果证据。

## 5. 测试矩阵

| 用例 | 期望 |
|---|---|
| `energy-stipend.ts` 加空实现后装载 | `loaded`，`getPromptContext()` 返回 null，prompt 不新增文本 |
| `messenger.ts` 加空实现后装载 | `loaded`，`getPromptContext()` 返回 null，prompt 不新增文本 |
| 新建器官缺 `getPromptContext` | `defineOrgan` 抛明确错误；`validateManifest` 返回错误；拒装 |
| 新建器官 `getPromptContext` 抛错 | runtime `degraded`，`lastError` 写入；其它器官 prompt 正常 |
| `feedback` 抛错 | runtime `degraded`，下一轮不参与 prompt；主循环不崩 |
| watcher 收到 `null` | 不 reload，无 `settings.json hot-reloaded` |
| watcher 收到 `undefined` | 不 reload |
| watcher 收到 `Buffer('settings.json')` | reload 一次 |
| watcher 收到 `Buffer('bridge.log')` | 不 reload |
| watcher 收到 `settings.json.tmp` | 不 reload |
| watcher 连续多个 `settings.json` 事件 | 500ms 去抖后只 reload 一次 |

## 6. 装配与回滚（供龙娘决定，本阶段不执行）

- 装配前备份：`life-organ.ts`、`life-organ.js`、`life-organ.d.ts`、`organ-host.js`、`organ-loader.js`、`energy-stipend.ts`、`messenger.ts`、`index.js` watcher 段。
- 装配顺序：旧器官空实现 → DLC ABI 校验 → host 降级同步 → watcher 过滤。
- 回滚：按备份逐文件恢复；不改 settings/profile/记忆；六个拟人化开关保持 false。
- 验收：装载测试 + watcher 单测 + 一次只读启动观察（由龙娘执行）。

## 7. 大白话总结

两个旧器官不是“坏”，是它们本来就不该往人格提示词里塞东西，但 ABI 又要求这个函数，所以给它们一个明确的“我没有提示词”返回值就行，别给所有器官都塞万能空函数。真正要修的是：新器官缺这个函数就该在装载时明确拒装；运行时抛错就该把器官标成“降级”，而不是日志里响一声、状态还写“正常”。watcher 这边更简单：只认死 `settings.json` 这个名字，`null` 一律不理，别再因为一个模糊事件把整份配置空重载一遍。
