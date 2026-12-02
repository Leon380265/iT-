# `parseAgentKey` 接受/拒绝格式

定义：`source/agent-isolation.js` L11–15

```js
export const AGENT_KEY_RE = /^agent:([a-z0-9_-]{1,40})-([a-z0-9]{1,24})$/i;
```

## 接受

| 输入 | 解析结果 | 说明 |
|---|---|---|
| `agent:sub1-run01` | `{agentId:'sub1', runId:'run01'}` | 标准样例 |
| `agent:a-b` | `{agentId:'a', runId:'b'}` | 最短结构 |
| `agent:A_1-R2` | `{agentId:'A_1', runId:'R2'}` | 大小写不敏感；id 可含下划线 |
| `agent:sub_1-run-1` | `{agentId:'sub_1-run', runId:'1'}` | id 字符类包含 `-`，正则贪心会把倒数第二个 `-` 前的部分作为 id |
| `agent:sub1-run01-extra` | `{agentId:'sub1-run01', runId:'extra'}` | 正则**不强制恰好一个连字符** |

## 拒绝

| 输入 | 结果 | 原因 |
|---|---|---|
| `agent:sub1-run01!` | `null` | 尾部 `!` 不匹配 |
| `agent:sub1` | `null` | 缺少 `-runId` |
| `agent:sub1-` | `null` | runId 为空 |
| `agent:-run01` | `null` | agentId 为空 |
| `agent:sub1-run_01` | `null` | runId 字符类不允许 `_`，且不是合法分隔 |
| `private:10001` | `null` | 非 `agent:` 前缀 |
| `group:20001` | `null` | 非 `agent:` 前缀 |
| `agent:sub1-run01\n` | `null` | `$` 不接受尾随换行（无 `m` 标志） |
| `agent:sub1-run01;` | `null` | 非法尾字符 |

## 关键结论

- `parseAgentKey` 只做格式解析，不验证该 key 是否由宿主创建、是否在白名单、是否有对应 chat。
- 因为 id 类允许 `-`，不要把“包含多个连字符”当作天然非法；`agent:sub1-run01-extra` 实际会被接受。
- `agent:sub1-run01!` 被拒绝，是现有探针使用的“非法 key”。

原始矩阵输出：`../probes/probe-parse-agent-key-matrix.stdout.json`。
