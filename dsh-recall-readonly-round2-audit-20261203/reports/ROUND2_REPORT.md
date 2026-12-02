# recallReadOnly 第二轮最小修复与验收报告

- 日期：2026-12-02
- 沙箱：`D:\iT\dsh-recall-readonly-fix-20261202`
- 固定审查基线：`2c5430d14a4bf54f8b8beb9f31567a20aa716879`
- 本轮范围：只追加两处代码修改；不新建沙箱、不覆盖原成果、不修改生产、不启动服务、不访问真实 memory-hub 数据。

## 1. 前置核对

读取沙箱当前源码后，上一轮 `recallReadOnly` 单行补丁仍然存在：

```js
const recallReadOnly=Boolean(recallAgent?.agentId)||!privateOwner;
```

当前文件指纹与上一轮交付完全一致：

| 项目 | 值 |
|---|---|
| 文件 | `source/bridge-current/index.js` |
| 大小 | 978,535 B |
| SHA256 | `D6D0D56530D0A51C5757E9031C9EB5739F585CB79B5A09B5D997499E74A2C387` |
| MD5 | `A562FC9963A6C8213FD284383EB41392` |
| 结论 | 与上一轮 `D6D0D565...` 一致，未停止，继续追加本轮两处修改 |

## 2. 本轮两处精确修改

### 2.1 子 Agent 身份识别脱离功能开关

文件 `source/bridge-current/index.js`，第 11269 行：

```diff
-const recallAgent=settings.agentIsolation?.enabled===true?parseAgentKey(chat.key):null;
+const recallAgent=parseAgentKey(chat.key);
```

### 2.2 只读读取不记录使用痕迹

同文件第 11319 行：

```diff
-if(options.trace===false)rememberContextUsage(chat,result);
+if(options.trace===false&&!recallReadOnly)rememberContextUsage(chat,result);
```

保留上一轮修改，未改动第 11273 行：

```js
const recallReadOnly=Boolean(recallAgent?.agentId)||!privateOwner;
```

累计相对固定基线只有三行变化，行号分别为 `11269`、`11273`、`11319`。

## 3. 源码指纹与差异

| 版本 | 大小 | SHA256 | MD5 |
|---|---:|---|---|
| 固定基线 | 978,578 B | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` | `A292FFCCFEDE38D7209570341B9797DF` |
| 第二轮修改前 | 978,535 B | `D6D0D56530D0A51C5757E9031C9EB5739F585CB79B5A09B5D997499E74A2C387` | `A562FC9963A6C8213FD284383EB41392` |
| 第二轮修改后 | 978,507 B | `FD3059005FC7FDEFDD30240F16B41068E48D4E04E06F63509A347FF55BF000D7` | `64E2D7A8FFA3687B92579A820314D601` |

- 第二轮相对修改前：`-28 B`。
- 累计相对固定基线：`-71 B`。
- `node --check`：补丁源文件与全部测试脚本均为 `0`。
- `git diff --no-index`：存在差异时退出码 `1`，属正常。
- 单行校验：第二轮仅 `2` 行变化，累计仅 `3` 行变化，行数保持 `12,295`。
- 反向替换可完整还原修改前文件和固定基线文件，证明没有夹带其他改动。

精确 diff：

- `diffs/round2-two-lines.diff`
- `diffs/cumulative-three-lines.diff`

## 4. 12 项测试结果

测试脚本从打补丁后的真实 `index.js` 按函数边界提取：

- `rememberContextUsage`：第 11238–11247 行
- `readConversationContext`：第 11252–11326 行

测试使用 `new Function` 编译，外部依赖全部为 stubs，`options.trace=false`；不启动 bridge、不连 OneBot、不读写真实 memory-hub。

| 编号 | 场景 | 期望只读 | 实际只读 | 结果 |
|---|---|---:|---:|---|
| 1 | `agentIsolation=false`，合法 `agent:` 会话必须识别为 Agent | true | true | PASS |
| 2 | `agentIsolation=true`，同一 Agent 会话必须识别为 Agent | true | true | PASS |
| 3 | `agentIsolation=false`，真实号主私聊保持正常可写权限 | false | false | PASS |
| 4 | 非号主私聊必须只读 | true | true | PASS |
| 5 | 群聊必须只读 | true | true | PASS |
| 6 | Agent 会话即使 `chat.isOwner` 意外为 true 也必须只读 | true | true | PASS |
| 7 | 非法或伪造 Agent key 不得获得号主权限 | true | true | PASS |
| 8 | 只读会话读取 memory 后不得调用 `rememberContextUsage` | true | true | PASS |
| 9 | 只读会话读取 learning 后不得调用 `recordUsage` | true | true | PASS |
| 10 | 只读会话读取 expression 后不得调用 `recordUsage` | true | true | PASS |
| 11 | 号主正常会话仍可按原逻辑记录使用痕迹 | false | false | PASS |
| 12 | memory / learning / expression 三路收到一致只读状态 | 只读 true，号主 false | 一致 | PASS |

汇总：`total=12`、`passed=12`、`failed=0`，退出码 `0`，`stderr` 为空。

补充回退检查：`memoryHub=null` 时 `lifeMemory.recall` 被调用 1 次，`rememberContextUsage` 调用 0 次；`lifeMemory.recall` 未收到 `readOnly` 参数。该补充项 PASS，但不计入 12 项。

逐项断言明细：`tests/round2/results-round2.json`、`tests/round2/results-round2.csv`。

## 5. 写入副作用证据

号主用例（第 11 项）确认原有写入链仍工作：

| 计数 | 实际 |
|---|---:|
| `rememberContextUsage` | 1 |
| `saveFeatures` | 1 |
| `learningMemory.recordUsage` | 1 |
| `expressionLearning.recordUsage` | 1 |
| `memeStudy.recordUsage` | 1 |
| `audit.hubMemoryIds` | 1 |
| `audit.learningIds` | 1 |
| `audit.expressionIds` | 1 |
| `audit.memeStudyIds` | 1 |

只读用例（第 8–10 项）三项写入计数均为 `0`，`rememberContextUsage` 也为 `0`。

测试脚本未使用 `some()` 做全量替代；源码统计 `some_call_count=0`。12 个样本逐项生成 `checks`，累计 `106` 个断言，全部 PASS。

## 6. 上一轮 7/7 记录保留

未改写 `tests/results.json`、`tests/stdout.txt` 或上一轮报告。

| 文件 | 当前 SHA256 | 与修改前一致 |
|---|---|---|
| `tests/results.json` | `E4B2FCE433E54747D409AEFCD1A4DE18410EFEAC19007D4C3801F96A8AAA58EA` | true |
| `tests/stdout.txt` | `86E6316533954D2737CB008631AF6F5348BCF693A6F5AE16B3DF6029719E8F63` | true |

## 7. 生产文件与六开关

| 对象 | 修改前 | 修改后 | 结论 |
|---|---|---|---|
| `D:\iT\dsh-im-bridge\index.js` | 978,578 B / `865B...086A` | 978,578 B / `865B...086A` | 完全一致 |
| `D:\iT\dsh-home\im-bridge\settings.json` | 12,868 B / `1B50...515B` | 12,868 B / `1B50...515B` | 完全一致 |

六开关运行时有效值：

| 开关 | 配置是否存在 | 有效值 |
|---|---:|---:|
| `agentIsolation.enabled` | false | false |
| `handoffMemo.enabled` | false | false |
| `soulDistill.enabled` | false | false |
| `memory.importanceIndex` | false | false |
| `memory.importanceFilter` | false | false |
| `reliability.unhandledGuard` | false | false |

结果：`allEffectiveFalse=true`、`allExplicitFalse=false`、`allPresent=false`。也就是说，六项运行时有效值全部 false；但 `settings.json` 没有六个显式键，本轮没有改配置。

服务状态只读检查：8787 监听 `0`、8777 监听 `0`、bridge 进程 `0`、DSH 进程 `0`；本轮未启动或重启任何服务。

## 8. 额外源码核对

### 8.1 `memoryHub` 不存在时的 `lifeMemory.recall` 回退

调用点 `index.js` 第 11296 行：

```js
const recalled=memoryHub?await memoryHub.recall(recallMeta,query,{...,readOnly:recallReadOnly,...}):lifeMemory?.recall(calendarMeta(chat.key),query,{maxChars:settings.memory.maxChars,speakerId,after:featureState.floors[chat.key]||0});
```

- 回退分支没有传 `readOnly` 参数。
- `life-memory.js` 第 484–490 行的 `recall()` 只调用 `get()`、`recallMemory()`，没有 `save()`、`storage.write()`、`appendFile` 等写入。
- `memory-engine.js` 第 90–113 行的 `recallMemory()` 也没有写入。
- 结论：当前回退路径是只读的；但参数缺口是未来风险，若以后 `lifeMemory.recall` 增加落盘逻辑，需要另行补 `readOnly`。

### 8.2 `memeStudy.hint` 是否存在写入副作用

- `meme-study.js` 第 39 行 `hint(meta,sources)` 只 `load(meta)`、筛选、拼接文本并返回，没有 `save()`。
- 第 40 行 `blocked(meta)` 也只读。
- 第 41 行 `recordUsage()` 确实会 `save(v)`，这是写入口。
- `index.js` 第 11245 行在 `rememberContextUsage` 内调用 `memeStudy.recordUsage`；`rememberContextUsage` 已由第 11319 行 `!recallReadOnly` 门控。
- `meme-knowledge.js` 第 41–43 行 `memeKnowledgeHint()` 与第 14–33 行 `memeKnowledge.recall()` 均无 `save()`、`storage.write()`。
- 结论：`memeStudy.hint` 本身无写入；它的写入口 `recordUsage` 在本轮读取链上已被只读门控。

静态核对结果：`13/13 PASS`，见 `evidence/round2/source-audit.json`。

## 9. 发现但未扩大修改的边界

详细调用链与代码位置见 `ROUND2_RESIDUAL_RISKS.md`。

1. `index.js` 第 11268、11272 行旧注释仍写“隔离开关开启时才解析/启用只读判定”，与已改代码不一致；本轮只批准两行，未动注释。
2. `lifeMemory.recall` 回退路径没有 `readOnly` 参数；当前实现只读，属于未来风险，不是当前写副作用。
3. `memeStudy.recordUsage` 在 `index.js` 第 7916 行还有另一个调用点，不在 `readConversationContext` 读取链内；本轮未扩大检查范围。
4. 第 7 项测试使用真实路由可能的 `isOwner=false` 场景；补充探针 `tests/round2/probe-invalid-agent-owner.mjs` 实测 `parseAgentKey=null`、`privateOwner=true`、`recallReadOnly=false`。如果人工构造 `chat.isOwner=true` 且 key 非法，本函数会按号主私聊放行。这是宿主状态被伪造的边界，当前批准的两行补丁不覆盖，未擅自改。
5. 本轮是离线函数级回归，不是整插件启动测试；未验证 HTTP/QQ/OneBot 全链路，也未部署。

## 10. 交付文件

- 完整修改后源码：`source/bridge-current/index.js`
- 修改前副本：`artifacts/round2/index.before-round2.js`
- 修改后副本：`artifacts/round2/index.after-round2.js`
- 精确 diff：`diffs/round2-two-lines.diff`、`diffs/cumulative-three-lines.diff`
- 测试代码：`tests/round2/run-tests-round2.mjs`
- 测试输出：`tests/round2/stdout.txt`、`tests/round2/stderr.txt`、`tests/round2/exit-code.txt`
- 逐项结果：`tests/round2/results-round2.json`、`tests/round2/results-round2.csv`、`tests/round2/results-round2-matrix.csv`
- 回退补充：`tests/round2/results-round2.json` 的 `supplemental` 字段
- 源码核对：`tests/round2/check-source-side-effects.mjs`、`evidence/round2/source-audit.json`
- 指纹与差异证据：`evidence/round2/diff-verification.json`
- 生产前后：`evidence/round2/production-after-round2.json`、`production-compare-round2.json`
- 设置前后：`evidence/round2/settings-after-round2.json`、`settings-compare-round2.json`
- 六开关：`evidence/round2/switches.json`、`tests/round2/switches.stdout.txt`
- 原审查包未改：`evidence/round2/original-review-package-round2.json`
- 上一轮记录保留：`evidence/round2/old-round1-preserved.json`
- 交付清单：`ROUND2_MANIFEST.csv`、`ROUND2_SHA256SUMS.txt`
- 清单校验：`evidence/round2/manifest-verification.json`
- 残留边界：`ROUND2_RESIDUAL_RISKS.md`

## 11. 大白话总结

这轮就是在原来那个沙箱里又补了两行：子 Agent 身份不再看开关，开关关着也认；只读会话读完资料后不再写“用过”的痕迹，号主自己读还是照常记。原来那行只读判定没动，一共只改了这两处。

12 项测试全过，3 条读路径都说自己是只读，只读时三个记录函数一次没调；号主那条该记的都记了。生产 `index.js` 和设置文件的哈希前后一模一样，六个开关有效值还是全 false，上一轮 7/7 记录也没被覆盖。原审查包还是 95 个文件，没碰。

只发现一个以后要注意的点：`memoryHub` 不在时会走 `lifeMemory.recall`，这条回退没传 `readOnly`，但它当前确实不写盘；以后要是给它加写入，得再补。现在停在这里交龙娘审，没有部署。
