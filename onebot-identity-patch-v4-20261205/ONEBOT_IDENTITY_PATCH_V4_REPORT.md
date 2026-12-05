# OneBot 身份核验 V4 最小修正报告

## 0. 结论

- V4 已按龙娘后续纠正后的授权执行；唯一生产源码输入为固定 V3 commit `b8e4cf3764b4f730a3f6f53db6492ff1abae13ba`。
- V3 commit 内 `PATCHED_INDEX.js` 的 Git blob SHA256 与固定 V3 候选完全一致：`82C61515F811F4DE82B22570EEFBE0E1E2ABD0EF45CD25B3901002D521CDDA44`。
- V4 候选 SHA256：`24AFE88AF7685C12DC04A7A653D75801DD5BF3D4A5D16AC74FFB61B0DE047679`；大小 `993,682 B`，`12,772` 行，CRLF，无孤立 LF。
- 生产源码只增加两行：服务端 TCP 四元组 `LocalAddress` 匹配，以及 `localhost` 末尾点规范化；没有修改其他生产源码。
- `node --check` 通过；V4 diff 可干净应用到 V3 输入并逐字节复现 V4 候选。
- 离线测试 `23/23 PASS`：V3 原有 19 项全部保留，新增 A–D 四项全部通过。
- 未部署，未启停 DSH/bridge/NapCat，未启动或连接 OneBot，未发送消息，未调用真实 PowerShell 查询。

## 1. 生产基线纠正

| 项目 | 值 |
|---|---|
| V4 初始指令 | `D:\iT\dsh-onebot-patch-20261205\work\v4\V4_INSTRUCTION.md` |
| 初始指令 SHA256 | `ADDDCEB1579585C555F999F82CF5DC7BBD7AB240F6F342E6B896B3CDB041C199` |
| 初始指令中的错误生产哈希 | `35B7B2E553F2B6801B1D99AC819B56DD02BD213EC569FCD3270E4312D7AB086A` |
| 龙娘后续确认 | 上述 `...C569FCD3270E4312D7AB086A` 为笔误，全部作废，不再作为 V4 验收条件 |
| 正确生产文件 | `D:\iT\dsh-im-bridge\index.js` |
| 正确生产 SHA256 | `35B7B2E553F2B6801B1D99AC819B56DD02BD213B924CF811F5B014F703D07174` |
| 正确生产大小 | `978,264 B` |

补充说明：

- 在 `D:\iT` 下扫描 3,214 个 `index.js`，未发现任何文件匹配 `...C569...`；实际生产文件从始至终为 `...D07174`。
- 本报告及 V4 交付均以龙娘纠正后的 `...D07174` 为生产基线；`...C569...` 不参与任何验收判断。
- 生产文件未被写入、替换、部署或启停。

## 2. 固定输入与基线

| 项目 | 值 |
|---|---|
| V3 固定 commit | `b8e4cf3764b4f730a3f6f53db6492ff1abae13ba` |
| V3 父提交 | `51afbe20466994364fdded4cc3f69ef5906360dc` |
| V3 分支 | `onebot-identity-patch-v3-20261205` |
| V3 commit 内候选路径 | `onebot-identity-patch-v3-20261205/PATCHED_INDEX.js` |
| V3 commit blob SHA256 | `82C61515F811F4DE82B22570EEFBE0E1E2ABD0EF45CD25B3901002D521CDDA44` |
| V3 commit blob 大小/行数 | `993,580 B / 12,770 行`；CRLF 12,770；无孤立 LF |
| V3 本地候选 | `D:\iT\dsh-onebot-patch-20261205\candidate-process-binding-v3\PATCHED_INDEX.js` |
| V3 本地候选 SHA256 | `82C61515F811F4DE82B22570EEFBE0E1E2ABD0EF45CD25B3901002D521CDDA44` |
| V3 修改前备份 | `D:\iT\dsh-onebot-patch-20261205\candidate-process-binding-v4\backup\PATCHED_INDEX.v3.js`，SHA256 `82C6...` |
| V3 测试脚本 | `OFFLINE_IDENTITY_TEST.mjs`，SHA256 `746D423CADB70D4C88D226E1786FA26095380AEC2059047A240B263939F9EE5C` |
| V4 目标目录 | `D:\iT\dsh-onebot-patch-20261205\candidate-process-binding-v4\` |

固定输入核验方法：

- `git cat-file blob b8e4cf3764b4f730a3f6f53db6492ff1abae13ba:onebot-identity-patch-v3-20261205/PATCHED_INDEX.js` 的结果与 V3 本地候选逐字节一致。
- V3 commit 的父提交确认为 `51afbe20466994364fdded4cc3f69ef5906360dc`。
- V3 原文件、V3 测试脚本和 V3 交付文件均未被 V4 覆盖；V4 备份副本的 SHA256 仍为 `82C6...`。

## 3. 修改范围

V4 生产源码仅允许并实际发生以下两处新增条件。

| # | 区域 | V4 行号 | 实际变化 | 保留条件 |
|---:|---|---|---|---|
| 1 | `verifyDesktopOneBotListenerProcess()` 的 `matchingConnections` 过滤器 | L5750–L5757；新增行在 L5755 | 在 `normalizedIpAddress(row?.remoteAddress) === clientLocalAddress` 前增加 `normalizedIpAddress(row?.localAddress) === clientRemoteAddress &&` | PID、localPort、remotePort、state、remoteAddress 等原有条件全部保留 |
| 2 | `isLocalOneBotUrl()` 的 host 处理链 | L5595–L5605；新增行在 L5600 | 在 `.toLowerCase()` 后增加 `.replace(/\.$/, '')` | URL 解析、去方括号、`localhost`/回环 IP 判断逻辑不变 |

修改后的关键片段：

```text
      const host = new URL(cfg.wsUrl).hostname
        .replace(/^\[|\]$/g, '')
        .toLowerCase()
        .replace(/\.$/, '');
      return host === 'localhost' || isLoopbackIpAddress(host);
```

```text
    const matchingConnections = rows.filter(row =>
      Number(row?.pid) === recordPid &&
      Number(row?.localPort) === port &&
      Number(row?.remotePort) === clientLocalPort &&
      String(row?.state || '').toLowerCase() === 'established' &&
      normalizedIpAddress(row?.localAddress) === clientRemoteAddress &&
      normalizedIpAddress(row?.remoteAddress) === clientLocalAddress
    );
```

未修改范围：

- `localLoginAccount()`：V4 L5606–L5620，15 行；与 V3 对应块 SHA256 均为 `E564D02EDF86B77AE2B5560113346C7ED5FD297C53A9D12B8450393D6B831375`，未修改。
- M8 两处调用：V4 L5927、L5942，均为 `verifyDesktopOneBotListenerProcess(localUin, client);`；调用次数与内容未变。
- `verifiedOneBotSocket = client;`：V4 L5974，仍为 1 处，未删除、未提前。
- M9 `action()`：V4 L2965–L2994，30 行；块 SHA256 `459E037037E944E402717B49ED3D6900752E2B795290E079342DDCF3441478F7`，与 V3 一致。
- Watchdog：V4 L7174–L7335，162 行；含尾随换行的块 SHA256 `7C38CAC95765A00EB3C9DC68220C34357A87EBD447F902760638E206B4C1D789`，与 V3 一致。
- `node:net` 导入、M7 其他逻辑、M8、M9、Watchdog、配置、记忆、日历、will、定时任务及插件均未修改。

## 4. Diff 与静态检查

| 项目 | 值 |
|---|---|
| diff 文件 | `ONEBOT_IDENTITY_PROCESS_BINDING_V4.diff` |
| diff 大小/SHA256 | `843 B / 0B2E7E22E1062815A9B8CE6E3FED488A4D301101BBB1958A1164766B57C1FDCB` |
| hunk 数 | 2 |
| 插入/删除 | `3 insertions(+) / 1 deletion(-)`，净增 2 行 |
| 涉及区域 | 仅 `isLocalOneBotUrl()` 与 `matchingConnections` 两处；无生产源码之外的 hunk |

静态检查结果：

| 检查 | 方法 | 结果 |
|---|---|---|
| JavaScript 语法 | `node --check PATCHED_INDEX.js` | 退出码 0 |
| diff 空白检查 | `git apply --check --whitespace=error-all` | 退出码 0 |
| diff 实际应用 | 在 V3 副本上 `git apply --whitespace=error-all` | 退出码 0；应用后 SHA256 为 `24AF...`，大小 `993,682 B` |
| 修改范围重建 | 对 V3 候选应用 V4 指令中的两处完整替换，再与 V4 候选逐字节比较 | `only_two_changes=true` |
| 旧片段残留 | 统计旧 `matchingConnections` 块、旧 host 处理链 | 均为 0 次；新片段各 1 次 |
| 行尾 | 统计 CRLF/LF | V4 `12,772` 个 CRLF；无孤立 LF |
| V3 原文件未变 | 重新计算 V3 候选 SHA256 | `82C6...`，与固定输入一致 |
| 生产文件未变 | 重新计算 `D:\iT\dsh-im-bridge\index.js` | `35B7...D07174`，`978,264 B` |

## 5. 离线测试

- 脚本：`OFFLINE_IDENTITY_TEST.mjs`。
- 脚本 SHA256：`27AB2661EF490DED031F226D769CD1E80E7F25AEAEF47FEBB4AD989F689CF4BE`。
- 执行命令：`node OFFLINE_IDENTITY_TEST.mjs`。
- 结果：`TOTAL=23 PASS=23 FAIL=0`，退出码 `0`。
- 详细逐项结果见 `OFFLINE_IDENTITY_TEST_REPORT.md`，SHA256 `37DA95C6C30DD8AD76515671EF8F84B961B06D88F568A874598A0E551FCFD82E`。

测试覆盖：

- V3 原有 19 项全部保留并通过。
- 新增测试 A：服务端 `LocalAddress=127.0.0.1` 与客户端 `remoteAddress=127.0.0.1` 正确匹配，核验通过。
- 新增测试 B：服务端 `LocalAddress=127.0.0.2` 与客户端 `remoteAddress=127.0.0.1` 不匹配，核验拒绝。
- 新增测试 C：`ws://localhost.:3001` 被 `isLocalOneBotUrl()` 识别为本机，本机分支条件成立，不走远程 OneBot 分支。
- 新增测试 D：`ws://example.com:3001` 不被识别为本机。
- 测试全程使用 mock，不启动 DSH、不连接 NapCat、不监听真实端口、不发送消息、不调用真实 PowerShell。

## 6. 交付文件

| 文件 | 说明 | SHA256 |
|---|---|---|
| `PATCHED_INDEX.js` | V4 独立候选 | `24AFE88AF7685C12DC04A7A653D75801DD5BF3D4A5D16AC74FFB61B0DE047679` |
| `ONEBOT_IDENTITY_PROCESS_BINDING_V4.diff` | V3 → V4 生产源码 diff | `0B2E7E22E1062815A9B8CE6E3FED488A4D301101BBB1958A1164766B57C1FDCB` |
| `OFFLINE_IDENTITY_TEST.mjs` | V4 测试脚本 | `27AB2661EF490DED031F226D769CD1E80E7F25AEAEF47FEBB4AD989F689CF4BE` |
| `OFFLINE_IDENTITY_TEST_REPORT.md` | V4 测试报告 | `37DA95C6C30DD8AD76515671EF8F84B961B06D88F568A874598A0E551FCFD82E` |
| `ONEBOT_IDENTITY_PATCH_V4_REPORT.md` | 本报告 | 见 `SHA256SUMS.txt` |
| `SHA256SUMS.txt` | V4 交付清单 | 见最终交付消息 |

`backup\PATCHED_INDEX.v3.js` 为 V4 修改前的 V3 备份，SHA256 为 `82C6...`；不覆盖 V3 原交付目录中的任何文件。

## 7. Git 交付

- V4 使用独立分支：`onebot-identity-patch-v4-20261205`。
- 父提交必须且已核对为：`b8e4cf3764b4f730a3f6f53db6492ff1abae13ba`。
- V4 commit 包含上述候选、diff、报告、测试脚本、测试报告和 `SHA256SUMS.txt`；不基于 `main`，不修改 V3 目录。
- commit 哈希与 GitHub Raw 双路回读结果由最终交付消息给出；本报告不写入自身 commit 哈希，以避免自引用。

## 8. 边界声明

- 未部署。
- 未启停 DSH、bridge、NapCat 或任何服务。
- 未启动或连接 OneBot；未建立真实 WebSocket。
- 未发送任何消息。
- 未调用真实 PowerShell 查询。
- 未修改生产 `D:\iT\dsh-im-bridge\index.js`。
- 未修改 V3 原文件、V3 测试或 V3 交付目录。
- 本次仅验证离线逻辑；真实 Windows 上的 `Get-NetTCPConnection` 与真实 NapCat 监听验证仍需龙娘另行授权。
