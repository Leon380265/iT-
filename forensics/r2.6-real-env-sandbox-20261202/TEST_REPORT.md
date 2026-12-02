# TEST_REPORT

## 0. 结论

离线测试真实执行，不是模拟结果。最终 5 个套件共 **139 例**，连续 3 轮全部 `exit 0`；另做 1 轮 before/after 指纹对照，5 个套件同样全部 `exit 0`。所有运行都设置 `NODE_OPTIONS=--unhandled-rejections=strict`。TypeScript `--noEmit` `exit 0`。

但不能把这些结果当成真实 DSH 运行时证据：所有测试使用 fake Context/Agent/Tools/Session，没有启动 DSH，没有注册真实 listener，没有调用真实工具/记忆。

## 1. 运行环境

| 项目 | 值 |
|---|---|
| 主机 | Windows 本机，PowerShell |
| 测试根 | `D:\iT\r2.6-real-env-sandbox\round3-20261202\` |
| Node | `runtime\node\node.exe`，`v24.22.1` |
| tsx | `runtime\node_modules\tsx\dist\cli.mjs` |
| 依赖 | `runtime\node_modules`，1,727 文件，48,642,866 B |
| 依赖解析 | `testsrc\node_modules` → `runtime\node_modules` Junction |
| TypeScript | `runtime\node_modules\typescript\bin\tsc`，Version 5.9.2 |
| 审计根 | `evidence\runtime-audit\` |
| 严格模式 | `NODE_OPTIONS=--unhandled-rejections=strict` |

## 2. 实际命令

每个套件单独运行，命令模板：

```powershell
$work='D:\iT\r2.6-real-env-sandbox\round3-20261202'
$node=Join-Path $work 'runtime\node\node.exe'
$tsx=Join-Path $work 'runtime\node_modules\tsx\dist\cli.mjs'
$env:NODE_OPTIONS='--unhandled-rejections=strict'
& $node $tsx (Join-Path $work 'testsrc\<test-file>.test.ts')
'EXIT='+$LASTEXITCODE
```

实际套件：

```text
m1-test-tool-allowlist.test.ts
m2-test-authorization-prompt.test.ts
m3-test-session-audit.test.ts
r1-test-harness-lifecycle.test.ts
m1-test-identity-is-seeded.test.ts
```

类型检查：

```powershell
& $node $tsc --project (Join-Path $work 'tsconfig-round3-tests.json')
'EXIT='+$LASTEXITCODE
```

## 3. 最终结果

| 套件 | 基线（未修改候选） | 修订后 | 最终 3 轮 | 指纹轮 | 退出码 |
|---|---:|---:|---|---|---:|
| M1 tool allowlist | 71 | 75 | 75/75, 75/75, 75/75 | 75/75 | 0 |
| M2 authorization prompt | 6 | 10 | 10/10, 10/10, 10/10 | 10/10 | 0 |
| M3 session audit | 18 | 24 | 24/24, 24/24, 24/24 | 24/24 | 0 |
| Lifecycle | 24 | 24 | 24/24, 24/24, 24/24 | 24/24 | 0 |
| Identity is-seeded | 6 | 6 | 6/6, 6/6, 6/6 | 6/6 | 0 |

- 基线合计：119 例。
- 修订后合计：139 例。
- 最终通过执行：4 轮 × 5 套件 = 20 次套件执行，全部 `exit 0`。
- 类型检查：`tsc --noEmit`，`exit 0`，输出为空。
- 语法检查：TypeScript 源文件用 `tsc` 覆盖；`node --check` 不支持 `.ts` 直接检查，未把其失败当测试失败。

## 4. 覆盖点

### M1

- 原有白名单、单次调用、bridge 参数、organ 工具、审计失败、sourceVerifier、unprintable exception 等 71 例全部保留。
- 新增 4 例：
  - `r27_guard_table_recheck_blocks_missed_event`：事件漏投递，调用前复读发现表变化，拒绝。
  - `r27_foreign_tools_change_does_not_poison_own_agent`：其他 Agent 事件不污染当前 Agent 授权状态；记录 `table_change_observed`。
  - `r27_unattributed_change_is_caught_by_call_recheck`：未归因事件不直接设 violation；调用前复读拒绝真实表变化。
  - `r27_table_recheck_throw_fails_closed`：复读抛错，拒绝。

### M2

- 原有安装、渲染、观测、审计失败 6 例全部保留。
- 新增 4 例：
  - `r27_install_failure_preserves_original_and_separates_audit`
  - `r27_cleanup_failure_marks_uncertain_and_preserves_original`
  - `r27_dispose_failure_is_not_retried_as_success`
  - `r27_audit_failure_does_not_hide_cleanup_failure`

### M3

- 原有 18 例全部保留。
- 新增 6 例：
  - `r27_start_failure_before_registration`
  - `r27_start_failure_after_registration_rolls_back_listener`
  - `r27_dispose_failure_recorded_and_start_refused`
  - `r27_audit_write_failure_does_not_bubble_from_listener`
  - `r27_record_after_dispose_not_silently_dropped`
  - `r27_repeated_start_and_stop_deterministic`

### Lifecycle / 外层 setup

- 24 例全部通过。
- 覆盖：M1 install partial、M2 install partial、M3 start failure、M1/M2/M3 dispose failure、summary before release、M3 release failure、late M1/M2/M3 after transfer/failure/dispose、duplicate partial registration、rejected registration isolation、multiple partials while installing。
- 关键顺序：
  - `m2_install_partial_failure`: `m1.install → m2.install → m2.partial.dispose → m1.dispose`
  - `m3_start_failure`: `m1.install → m2.install → m3.start → m3.partial.dispose → m2.dispose → m1.dispose`
  - `multiple_cleanup_failures`: 仍执行 `m1.dispose → m2.dispose → m3.finish → m3.dispose`
- 这些只证明 fake 生命周期模型；真实 DSH 未验证。

### Identity

- 6 例全部通过：seeded 标记、prompt 头、identity 约束。

## 5. 重复运行与资源泄漏

执行方式：在最终 3 轮开始前和结束后统计：

```powershell
(Get-Process node -ErrorAction SilentlyContinue | Measure-Object).Count
(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Measure-Object).Count
```

结果：

| 指标 | before | after |
|---|---:|---:|
| node 进程数 | 9 | 9 |
| 监听端口数 | 40 | 40 |

说明：

- 测试进程全部退出，没有遗留新的 node 进程。
- 没有新增监听端口。
- 40 个监听端口是宿主原有端口，不是测试环境隔离证据；不能把它当作网络隔离证明。
- 没有做句柄/内存曲线；资源泄漏结论仅覆盖进程和监听端口两个指标。

## 6. 前后指纹

`evidence/fingerprints/before-run.json` 与 `after-run.json`：

- 范围：`candidates/*.ts`、`testsrc/*.ts`、`runtime/node/node.exe`、`tsconfig-round3-tests.json`，共 17 个文件。
- 方式：先记录大小/SHA256，再跑 5 个套件，再记录一次。
- 结果：17 个文件 SHA256 全部一致，0 差异。
- 对应日志：`logs/fingerprint-run-*.txt`。

这证明测试运行没有改写候选源码、测试源码、Node 二进制或 tsconfig；不证明运行时依赖目录内部没有被 tsx 写缓存（依赖目录未纳入哈希范围）。

## 7. 日志清单

| 日志 | 内容 |
|---|---|
| `logs/baseline-*.txt` | 未修改候选的基线输出 |
| `logs/afterpatch-*.txt` | 修改后旧测试输出 |
| `logs/afternew*.txt` | 新增用例的调试输出（含历史失败堆栈，保留） |
| `logs/final3-repeat1-*.txt` | 最终第 1 轮 |
| `logs/final3-repeat2-*.txt` | 最终第 2 轮 |
| `logs/final3-repeat3-*.txt` | 最终第 3 轮 |
| `logs/fingerprint-run-*.txt` | 指纹轮 |
| `logs/tsc-round3-tests-final.txt` | 最终类型检查输出（空） |

历史失败日志保留，是为了证明失败被定位和修正，不作为最终 PASS 依据。最终 PASS 只看 `final3-repeat*` 与 `fingerprint-run-*`。

## 8. 未覆盖边界

- 真实 DSH Context/Agent/Session/Tools 的运行时形状、事件时序、异常隔离未测。
- 真实 `tools/change` 跨 Agent 投递未测；只用 fake tools 模拟。
- 真实 system prompt 组装、模型请求、PTC/native executor 未测。
- 真实 DSH 外层 setup 失败和 disposer 必然执行未测。
- 真实网络隔离、生产端口阻断、canary 未测。
- 没有在多进程/多 Agent 并发下做压力测试。
- 没有做长时间运行的内存/句柄泄漏测试。
- 没有在独立 VM 中运行。

因此本报告的结论是“候选逻辑离线验证通过”，不是“真实 DSH 安全验证通过”。
