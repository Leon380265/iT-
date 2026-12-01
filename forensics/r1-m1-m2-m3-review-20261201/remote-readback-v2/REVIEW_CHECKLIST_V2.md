# R1 M1/M2/M3 修订版审查清单（2026-12-02）

> 逐项勾选“接受/不接受/需真实 DSH 验证”。离线测试通过只证明 fake 逻辑。

## M1

- [ ] M1-01：安装前 `tools.get(name, undefined)` 与 `tools.get(name, agent)` 是否必须同一对象？
- [ ] M1-01：不同对象是否在 `restrict`/`guard` 前 fail closed？
- [ ] M1-01：global 缺失是否 fail closed？
- [ ] M1-01：安装后、`tools/change`、每次 guard、cleanup 是否都复核 global sentinel？
- [ ] M1-01：是否明确“same-object scoped re-register 公开 API 无法区分，body 仍同一 trusted object”？
- [ ] M1-02：是否要求 `agent.id` 以 `r1-test-` 开头？
- [ ] M1-02：是否要求 `meta.agentPreset === 'r1-test-unpublished'`？
- [ ] M1-02：是否要求 `isSeeded=false`、无 `parentSession`、`origin !== 'subagent'`、`delegationDepth=0`？
- [ ] M1-03：`tools/change` 是否同时校验最终表恰好 `bridge_context` 与 global sentinel？
- [ ] M1-03：guard 是否校验 `exec.agent === expectedAgent`？
- [ ] M1-03：guard 是否在 body 前校验来源、名称、次数、参数？
- [ ] M1：cleanup 后是否恢复表并复核来源；失败是否抛错？
- [ ] M1：恶意/未知同名 body 是否在安装前被拒绝，测试是否证明 body 未执行？
- [ ] M1：是否仍存在“guard 放行未知同名工具”的路径？

## M2

- [ ] 安装时是否校验 section 存在且为最后一个非空 section？
- [ ] 安装时 marker 是否恰好 1 次？
- [ ] 是否记录安装时 `renderPrompt` 的全文 SHA256/长度？
- [ ] 是否新增实际 `system/message` 的 marker 次数/完整文本/尾部位置校验？
- [ ] 实际 `system/message` 全文 hash 是否与安装时 assembly 比较？
- [ ] 不一致时是否记录 `firstMismatchIndex`、`matchesInstallationRenderedSha256=false` 并 fail closed？
- [ ] 是否仍然不写 prompt 全文？
- [ ] 是否明确“prompt 不是安全边界，M1 才是”？

## M3

- [ ] `header.tools` 缺失是否与 `[]` 区分？缺失是否不写 `toolCount`？
- [ ] 有效空数组是否 `valid=true`、`toolCount=0`？
- [ ] 最终工具表是否必须是 `bridge_context`，含 organ 是否 overall false？
- [ ] `event.data.error` 存在但 `message.isError` 缺失，是否识别为 error？
- [ ] `errorResults`/`authorizationDeniedResults`/`unknownErrorResults` 是否分开？
- [ ] organ 调用次数是否按调用累加，不是按不同名称数？
- [ ] 空/缺失/非法 callId 是否不写入 Map、不共用 key？
- [ ] duplicate callId、pending call、orphan result、duplicate result、malformed event 是否显式记录？
- [ ] `authorizationActiveAtBridgeCall` 是否只表示调用时授权状态？
- [ ] `testAuthorizationVerified` 是否纳入最终表、prompt、bridge 结果、organ/unknown、次数、异常配对、cleanup？
- [ ] `cleanupSuccess` 是否由 harness 显式传入，未传入时 status unknown？
- [ ] bridge topics 是否只写白名单 `['memory']`？query 是否只写 hash？
- [ ] auditPath 是否限定专用 root，拒绝 `..`/symlink/非 `.jsonl`/目录？
- [ ] 构造时是否只清空通过校验的测试文件？

## 测试/证据

- [ ] M1 9 例是否覆盖：同对象、不同对象、global 缺失、tools/change、第二次、organ、非法参数、cleanup 失败、错误身份？
- [ ] M2 6 例是否覆盖：marker 缺失/重复、section 不在最后、最终文本缺失/尾部多余/与安装不同？
- [ ] M3 11 例是否覆盖：路径拒绝、clean 通过、缺失/空表、含 organ、data.error、organ 两次、callId 异常、空 callId、pending/malformed、授权 false？
- [ ] 三个 tsc 配置是否 exit 0？
- [ ] `evidence/v2` 是否是原始 stdout，不是手写摘要？
- [ ] `evidence/v2/runtime-audit` 是否只含测试 root 下的 fake-event JSONL？
- [ ] 是否明确“离线测试通过 ≠ 真实 DSH 测试通过”？

## 真实 DSH 未验证（不可勾成已通过）

- [ ] `tools.get()` 对象稳定性、`tools/change` 时序。
- [ ] agent-scope 自注册同名工具的真实 shadow 行为。
- [ ] `systemPrompt.assemble().tools` 在 native/PTC 下的形状。
- [ ] `system/message` 的 content 块/尾部换行/次数。
- [ ] `request/header.header.tools` 缺失/空数组/非数组的真实形状。
- [ ] `tool/result` 的 `message.isError` + `data.error` 真实组合。
- [ ] M2 模型服从度。
- [ ] hippocampus 跨会话隔离。
- [ ] 专用 test agent profile 的创建与身份字段。
