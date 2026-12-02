# 测试文件说明

本目录中的 `probe-invalid-agent-owner.mjs` 是原沙箱 `tests/round2/` 的原样副本；它按原沙箱的相对路径寻找 `source/bridge-current/agent-isolation.js`。在本审查包内直接运行会找不到该路径，这是**原样保留**的结果，不是失效证据。

原探针输出已固化为：

- `invalid-agent-owner.stdout.txt`
- `invalid-agent-owner.exit-code.txt`

本轮可复现的只读探针在 `../probes/`：

- `probe-guard-order.mjs`：验证 `valid()` 在 `parseAgentKey` 之前、`recordsAllowed` 闸门、`ensureSession` 的 `recipientDenial` 顺序、`lifeMemory.recall` 无持久化写、`memoryHub.recall` 的 `!readOnly` 门控。
- `probe-parse-agent-key-matrix.mjs`：Agent key 格式矩阵。
- `probe-owner-provenance.mjs`：`recipientDenial` 对 agent key 的拒绝，以及 `isOwner` 重算来源。

`results-round2.json` 和 `results-round2-matrix.csv` 是第二轮 12/12 PASS 的原始记录，未修改。
