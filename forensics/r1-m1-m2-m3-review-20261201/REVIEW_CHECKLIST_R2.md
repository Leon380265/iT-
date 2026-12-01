# R1 M1/M2/M3 第二轮静态终审清单（R2，2026-12-02）

> 基线：第一轮最终 commit `739e4766c707862faa554e0410d29d3107832267`。  
> 逐项勾选“接受/不接受/需真实 DSH 验证”。离线测试通过只证明 fake 逻辑，不证明真实 DSH 通过。  
> 本清单未勾选；由龙娘二次静态终审裁定。

## M1：身份与 `isSeeded`

- [ ] M1 是否只有在 `header.isSeeded === false` 时才通过？
- [ ] `isSeeded` 缺失（字段不存在）是否拒绝，而不是转成 false 后放行？
- [ ] `isSeeded: undefined`、`isSeeded: null`、`isSeeded: "false"`、数字等是否全部拒绝？
- [ ] `isSeeded: true` 是否拒绝？
- [ ] `header` 缺失是否拒绝？
- [ ] 审计是否区分 `explicitly_false` / `true` / `missing` / `invalid_type`？
- [ ] 审计是否保留 `isSeededRaw`，且没有把 missing 自动转 false？
- [ ] M1 是否仍要求 `agent.id` 以 `r1-test-` 开头、`meta.agentPreset === 'r1-test-unpublished'`、无 `parentSession`、`origin !== 'subagent'`、`delegationDepth=0`？

## M1：来源与同对象边界

- [ ] 安装前是否同时取得 `tools.get(name, undefined)` 与 `tools.get(name, agent)`？
- [ ] 两者必须同一 definition 对象，不同对象是否在 `restrict`/`guard` 前 fail closed？
- [ ] global 缺失是否 fail closed？
- [ ] 安装后、`tools/change`、每次 guard、cleanup 是否都复核 global sentinel？
- [ ] 是否明确“same-object scoped re-register 公开 API 无法区分，body 仍同一 trusted object”？
- [ ] 是否明确“未证明注册层来源、未排除所有 scoped re-register”？
- [ ] 是否没有使用 private `view()` 或自造 API 伪造来源证明？
- [ ] `tools/change` 是否校验最终表恰好 `bridge_context` 与 global sentinel？
- [ ] guard 是否校验 `exec.agent === expectedAgent`，并在 body 前校验来源/名称/次数/参数？
- [ ] cleanup 后是否恢复表并复核来源；失败是否抛错？

## M2：精确 hash 未放宽

- [ ] 安装时是否记录 `renderPrompt` 全文 SHA256/长度？
- [ ] 安装时是否校验 section 存在且为最后一个非空 section？
- [ ] 安装时 marker 是否恰好 1 次？
- [ ] 最终 `system/message` 是否校验 marker 次数、完整文本、尾部位置？
- [ ] 最终全文 SHA256 是否必须等于安装时值？
- [ ] 不一致是否记录 `firstMismatchIndex`、`matchesInstallationRenderedSha256=false` 并 fail closed？
- [ ] 是否没有改成 `trimEnd` 后全文 hash、没有只看 suffix、没有只看 section 顺序？
- [ ] 是否仍然不写 prompt 全文？

## M3：错误语义

- [ ] `message.isError===true` 是否无论 `data.error` 是否存在都判错误？
- [ ] `message.isError===false` + 有效 `data.error` 是否判错误（修复旧误判）？
- [ ] `message.isError` 缺失 + 有效 `data.error` 是否判错误？
- [ ] 只有 `message.isError===false` 且 `data.error` 明确不存在是否才判成功？
- [ ] 两者都缺失是否 malformed/unknown，不计成功？
- [ ] `data.error` 类型异常是否 malformed/unknown，不计成功？
- [ ] `message.isError` 非布尔是否 malformed/unknown？
- [ ] summary 是否有 `dataErrorValidResults`、`dataErrorInvalidResults`、`errorEvidenceMalformedEvents`？
- [ ] `bridgeReturnedOk` 是否只在 `explicitNoError` 时 true？
- [ ] `testAuthorizationVerified` 是否要求 `errorEvidenceMalformedEvents=0`？

## M3：工具表、配对、授权

- [ ] `header.tools` 缺失是否与 `[]` 区分？缺失是否不写 `toolCount`？
- [ ] 有效空数组是否 `valid=true`、`toolCount=0`？
- [ ] 最终工具表是否必须是 `bridge_context`，含 organ 是否 overall false？
- [ ] organ 调用次数是否按调用累加，不是按不同名称数？
- [ ] 空/缺失/非法 callId 是否不写入 Map、不共用 key？
- [ ] duplicate callId、pending call、orphan result、duplicate result、malformed event 是否显式记录？
- [ ] `authorizationActiveAtBridgeCall` 是否只表示调用时授权状态？
- [ ] `testAuthorizationVerified` 是否纳入最终表、prompt、bridge 结果、organ/unknown、次数、异常配对、cleanup？
- [ ] bridge topics 是否只写白名单 `['memory']`？query 是否只写 hash？
- [ ] auditPath 是否限定专用 root，拒绝 `..`/symlink/非 `.jsonl`/目录？
- [ ] 构造时是否只清空通过校验的测试文件？

## Lifecycle / cleanup

- [ ] 是否有独立 `candidates/r1-test-harness-lifecycle.ts`？
- [ ] 正常顺序是否 M1 install → M2 install → M3 start → M1 dispose → M2 dispose → M3 finish → M3 dispose？
- [ ] 是否实际调用 M1 dispose，而不是仅检查对象存在？
- [ ] M1 dispose 正常完成是否是 `cleanupSuccess=true` 的必要条件？
- [ ] M1 dispose 抛异常时是否 `cleanupSuccess=false`、记录清理错误、最终验收不通过？
- [ ] M1/M2 安装中途失败是否清理已成功安装组件的逆序？
- [ ] M2 dispose 是否执行？
- [ ] M3 是否先记录最终 summary，再停止监听/释放？
- [ ] 是否没有 catch 后传 `cleanupSuccess:true`？
- [ ] 是否没有未执行 dispose 默认 true？
- [ ] 多个清理一个失败时，其他清理是否继续？
- [ ] cleanup 未完成时 `cleanupSuccess` 是否保持 false？
- [ ] 最终 summary 是否在 M3 释放前记录？
- [ ] 是否明确 M3 summary 的 `cleanupSuccess` 覆盖 M1/M2，而 M3 release 由单独字段参与最终验收？
- [ ] 是否只使用 fake 组件，没有创建/启动真实 agent、没有执行真实工具？

## 测试/证据

- [ ] M1 主测试 9 例是否仍通过？
- [ ] M1 isSeeded 专项 6 例是否覆盖 false/true/undefined/null/字符串/header 缺失？
- [ ] M2 6 例是否仍通过且未放宽？
- [ ] M3 18 例是否包含 7 类错误矩阵？
- [ ] Lifecycle 10 例是否覆盖正常、M1/M2 dispose 失败、安装中途失败、M3 启动失败、多清理失败、summary 顺序、M3 release 失败、cleanup 未完成？
- [ ] 三套 tsc 是否 exit 0？
- [ ] `evidence/r2` 是否是原始 stdout，不是手写摘要？
- [ ] `evidence/runtime-audit` 是否只含测试 root 下的 fake-event JSONL？
- [ ] 是否明确“离线测试通过 ≠ 真实 DSH 测试通过”？

## 真实 DSH 未验证（不可勾成已通过）

- [ ] `tools.get()` 对象稳定性、`tools/change` 时序。
- [ ] agent-scope 自注册同名工具的真实 shadow 行为。
- [ ] `systemPrompt.assemble().tools` 在 native/PTC 下的形状。
- [ ] `system/message` 的 content 块/尾部换行/次数。
- [ ] `request/header.header.tools` 缺失/空数组/非数组的真实形状。
- [ ] `tool/result` 的 `message.isError` + `data.error` 真实组合；`data.error` 有效形状。
- [ ] M2 模型服从度。
- [ ] hippocampus 跨会话隔离。
- [ ] 专用 test agent profile 的创建与身份字段。
- [ ] 真实 lifecycle driver 的接线、异常传播、幂等性。
