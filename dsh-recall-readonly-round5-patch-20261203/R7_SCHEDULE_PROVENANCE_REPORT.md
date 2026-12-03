# R7 日程服装来源核实报告

## 0. 结论

**不能证明 `lifeScene()` 返回的 `scene.outfit` 只来自可靠实际场景。**

`lifeScene()` 可以返回 `actual:false` 的模型计划场景，也可以在没有任何“正在运行”的 `doc.activity` 时直接回退到 `plannedScene()`。`actual:true` 只表示“已选择开始/正在运行”，不等于“已经完成并被证据确认”；`lifeHint()` 自身就写明“开始不等于完成，实际结果以工具证据为准”。

因此第五轮按施工单边界关闭 `source==='schedule'` 的持久化资格：

- `source==='owner-request'` 仍可写盘；
- `source==='schedule'` 只作为只读展示上下文，不写 `localPersonaState`；
- 不把模型计划、模型补全或运行中的计划标记成实际事实。

## 1. 取证对象与哈希

| 文件 | 路径 | 字节数 | SHA256 |
|---|---|---:|---|
| `life-memory.js` | `D:\iT\dsh-im-bridge\life-memory.js` | 55,843 | `17242E2F5397E49378A9A8947ACAF6CE06CF0F1A035925AFF82679A200FFDFAA` |
| `life-execution.js` | `D:\iT\dsh-im-bridge\life-execution.js` | 24,124 | `7E14075A9DC8A244A07E20F54F470A84B387B8886A9563E09DAC076BBAC03CFB` |
| `local-persona-state.js` | `D:\iT\dsh-recall-readonly-round4-patch-20261203\evidence\local-persona-state.js` | 5,223 | `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67` |

第五轮把 `life-memory.js`、`life-execution.js` 原样复制到 `evidence\` 供逐行复核；未修改生产文件。

## 2. 逐项回答施工单问题

| 问题 | 结论 | 直接证据 |
|---|---|---|
| `lifeScene()` 返回实际还是计划场景？ | **两者都可能**：有 `state==='running'` 的非过期睡眠活动时返回活动；否则返回 `plannedScene()`。 | `life-memory.js` L435-L440 |
| `scene.actual` 的定义是什么？ | `plannedScene()` 固定 `actual:false`；`lifeScene()` 对运行中的 `doc.activity` 返回 `actual:true`；`applyUserRequest()` 非 plan 模式把活动设为 `state:'running'` 并写 `actual:true`。它表示“已开始/正在运行”，不是“已完成”。 | L433、L439、L463-L465；L423 明说“开始不等于完成” |
| `scene.outfit` 由谁生成？ | 来自 `plannedScene()` 的 `active.outfit`（计划 slot）；`ensureLife()` 的模型规划 prompt 要求模型给出 outfit；`ensurePhotoScene()` 会让模型补全缺失的 outfit 并写回 slot；`applyUserRequest()` 则取用户 patch、上一段或默认“沿用当前角色形象”。 | L433、L300、L459、L476-L480 |
| 是否可能来自模型推测、计划或未确认内容？ | **是，至少四种路径**：模型规划、模型拍照场景补全、计划 slot、用户请求默认值。没有一种被工具执行证据确认成“实际穿着”。 | L300、L433、L459、L476-L480 |
| 是否会过期？ | 计划 slot 只在当前 phase 的活动时间段命中；但 `lifeScene()` 对非 sleep 的运行中 `activity` 只检查 `state==='running'`，没有检查 `until` 是否已过，因此存在旧运行状态继续被当作 actual 的风险。 | L427-L433、L439 |
| `plannedScene()` 与 `lifeScene()` 的关系？ | `plannedScene()` 是计划快照；`lifeScene()` 先取计划，离线直接返回计划，在线且没有运行活动时也返回计划，只有运行活动才覆盖计划。 | L425-L440 |
| 计划转实际的路径？ | `applyUserRequest()` 在 `patch.mode!=='plan'` 时把请求写入 `doc.activity`，状态 `running`、`actual:true`、`planned:false`；`chooseActivity()` 的 `finish` 只结束当前活动。`life-execution` 还会根据 scene 建立 job，状态从 `planned` 到 `queued/running`。 | L442-L467；`life-execution.js` L140-L163 |
| 是否有可靠时间、执行状态、来源 ID、完成证据？ | 有时间（start/end）、`requestId`、`simulated/planned/actual` 标记；执行侧有 job/step/evidence。但 `lifeScene()` 返回的对象没有把 job 完成证据和 outfit 绑定；`actual:true` 只到 running。`finish()` 明确要求 substantive evidence，`ended()` 对没有真实结果的活动标 `incomplete`。 | `life-memory.js` L433、L439、L459-L465；`life-execution.js` L14、L92-L97、L169 |

## 3. 关键源码原文

### 3.1 `plannedScene()` 返回计划，固定 `actual:false`

`life-memory.js` L425-L433：

```js
function plannedScene(meta){
  if(!config().life.enabled||!permitted(meta))return null;
  const d=get(meta),stamp=current(),phase=LIFE_PHASES.find(...);
  if(!phase)return null;
  const slots=d.plans[stamp.day]?.[phase.id]?.slots||[];
  const active=slots.find(s=>s.start<=stamp.minute&&s.end>stamp.minute);
  if(!online())return {...,activity:'离线睡眠',taskKind:'sleep',...,actual:true,simulated:false};
  if(!active)return null;
  return {...,activity:active.activity,...,outfit:active.outfit||'',...,simulated:true,planned:true,actual:false};
}
```

要点：正常在线计划 slot 的 `outfit` 直接来自 `active.outfit`，最终对象是 `planned:true,actual:false`。

### 3.2 `lifeScene()` 可回退到计划

`life-memory.js` L435-L440：

```js
function lifeScene(meta){
  const planned=plannedScene(meta);if(!permitted(meta)||!config().life.enabled)return null;
  if(!online())return planned;
  const activity=get(meta).activity;
  if(activity?.state==='running'&&!(activity.taskKind==='sleep'&&activity.until<=now()))return {...clone(activity),now:current().clock,actual:true,planned:false,simulated:true};
  return planned;
}
```

要点：没有运行中的 `activity` 时返回 `planned`，而 `planned` 是 `actual:false`。因此 `lifeScene()` 不是“只返回实际场景”的函数。

### 3.3 `lifeHint()` 明确 `actual` 只代表“已选择开始”

`life-memory.js` L423：

```js
return '【我的计划与当前活动】'+(scene.actual?'我已选择开始：':'我原先打算：')+...
```

同一行还写明：

```text
开始不等于完成，实际结果以工具证据为准。
```

这是 `actual` 语义最强的直接证据：`actual:true` 仍可能只是“开始”，不是“完成”，更不能证明 outfit 是实际穿着。

### 3.4 模型规划直接生成 outfit

`life-memory.js` L300 的规划 prompt：

```text
【模拟人生时段规划】...只返回 JSON {slots:[{start:"HH:mm",end:"HH:mm",activity:"打算做的具体活动",...,location:"数字形象场景",outfit:"衣着与颜色",...}]}
...日程是你自己选定、准备实际去做的安排...
...活动写计划，不写成已经完成或已经发消息；工具结果才是实际经历。
```

要点：`outfit` 是模型“打算”的计划内容，不是用户实际穿着，也不是工具确认结果。

### 3.5 `applyUserRequest()` 的 outfit 与 actual

`life-memory.js` L459：

```js
const requested={...,outfit:text(patch.outfit||latest.outfit||'沿用当前角色形象',180),requested:...,requestId:...};
```

L463-L467：

```js
if(patch.mode!=='plan'){
  ...
  doc.activity={...requested,...,state:'running',...,until:...,jobId:...,actual:true,planned:false};
}
save(doc);return lifeScene(role.meta);
```

要点：`outfit` 可能来自 patch、上一段或默认文案；`actual:true` 只设置在“非 plan 模式”启动的活动上。它没有完成证据，也没有校验衣物真实存在。

### 3.6 `ensurePhotoScene()` 让模型补全 outfit

`life-memory.js` L472-L480：

```js
const scene=lifeScene(role.meta);if(!scene||scene.location&&scene.outfit)return scene;
...
const raw=parse(await ask('【日程拍摄状态补全】只返回 JSON {"location":"当前具体地点与环境物件","outfit":"当前完整衣着与颜色"}。依据已有模拟日程补全这一个时段的视觉状态，不改变活动、地点或原文已给的衣着，不跳到新场景。...',...));
...
const location=slot.location||text(raw.location,140),outfit=slot.outfit||text(raw.outfit,180);
...
slot.location=location;slot.outfit=outfit;save(doc);
```

要点：这是模型根据计划“推断/补全”的视觉资料，明确不是用户事实或权限；写回的是 plan slot，而非实际穿着记录。

### 3.7 执行侧确实有完成证据，但没有回写到 `scene.outfit`

`life-execution.js` L14：

```text
...不能把计划直接说成正在做...
...结束调用bridge_life_finish，没有真实结果不能声明完成。
```

L92-L97：

```js
if(status==='completed'&&!j.evidence?.some(e=>e.ok&&e.substantive))
  throw Error('还没有真实作品或具体内容证据，不能把计划当作已完成');
```

L169：

```js
j.status=unknown?'needs_reconcile':reason==='completed'?'incomplete':'paused';
```

要点：执行侧有 job、step、evidence；但 `lifeScene()` 返回的 `scene` 不包含 job 完成证据，`outfit` 也没有被 evidence 校验。因此不能拿执行侧的“有证据”来反推 `scene.outfit` 可靠。

## 4. 计划转实际的路径与缺口

| 路径 | 行为 | 缺口 |
|---|---|---|
| 模型规划 → plan slot | `ensureLife()` 生成 `doc.plans` slot，含 outfit | 只是计划，`planned:true,actual:false` |
| 用户请求 → `applyUserRequest()` | 非 plan 模式写 `doc.activity` running、`actual:true` | 只证明开始/运行，不证明完成，也不证明 outfit 实际穿在身上 |
| 计划 slot → `ensurePhotoScene()` | 模型补全缺失的 `location/outfit` 并写回 slot | 模型推断，不是实际证据 |
| 执行 job → finish | `life-execution` 要求 substantive evidence 才能 completed | evidence 不进入 `lifeScene().outfit`，无法建立一一对应 |
| 活动结束 → `chooseActivity(finish)` | 清空 `doc.activity`，随后 `lifeScene()` 回退到计划 | 结束后可能又显示同一计划 slot 的 outfit |

## 5. 第五轮代码决策

第五轮 `index.js` 的持久化门控改为：

```js
const persistableSource = value?.source==='owner-request';
```

保留：

- `owner-request`：号主明确换装，仍允许写盘；
- `schedule`：仍由 `sharedPersonaOutfit()` 计算并在界面/回复中作为只读上下文展示，但不再写 `localPersonaState`；
- `unknown`、`recent-confirmed-reply`、子 Agent、群聊、非号主：继续不写盘。

这不是把 schedule 删除，而是把“读上下文”和“写事实”拆开。

## 6. 未决边界

即使未来要恢复 `schedule` 写盘，至少还需要：

1. `scene` 明确绑定一个已完成的执行 job；
2. `job.evidence` 能证明活动完成，并且能证明 outfit 与完成画面/作品一致；
3. `scene` 有稳定的 `sourceId`/`jobId`、完成时间和有效期；
4. `lifeScene()` 不再把 `plannedScene()` 的 `actual:false` 对象直接返回给持久化层。

当前四项均不满足，所以本轮关闭 schedule 写盘是符合证据的 fail-closed 选择。

## 7. 结论摘要

- `lifeScene()` = 运行中的实际活动 **或** 计划场景；
- `actual` = 已开始/运行，不等于完成；
- `outfit` = 计划、模型补全、用户请求默认值，缺少实际完成证据；
- 运行中的 `doc.activity` 还可能超过 `until` 继续被当作 actual；
- 因此 schedule 只能只读，不能持久化。
