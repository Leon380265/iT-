# SOURCE_VERIFICATION

**核对时间：** 2026-12-03（本机 +08）
**性质：** 只读文件核对；未修改任何源码。
**沙盒：** `D:\iT\dsh-recall-readonly-round3-patch-20261203`

## 1. 路径核对

施工单要求核对：

`D:\iT\dsh-recall-readonly-round3-patch-20261203\index.js`

实际结果：**该顶层文件不存在**（`Test-Path = False`）。本机实际最终源码是：

`D:\iT\dsh-recall-readonly-round3-patch-20261203\source\index.js`

实际文件的字节数、SHA256、行数均与施工单给出的修改后信息一致；因此本轮按“实际源码一致、路径名不一致”继续固定，不修改源码、不伪造顶层副本。审查包中的 `index.js` 是 `source/index.js` 的逐字节副本。

## 2. 三方源码指纹

| 文件 | 实际路径 | 字节数 | SHA256 | 行数 | 换行 |
|---|---|---:|---|---:|---|
| 修改后 `index.js` | `source\index.js` | 981,405 | `BFD94572D1C036074C2502384DE99F6F626776A41D72F5A41925A34EAEE316DB` | 12,435 | CRLF 12,435；孤立 LF 0 |
| 修改前 `index.js` | `evidence\baseline\index.before.js` | 978,507 | `FD3059005FC7FDEFDD30240F16B41068E48D4E04E06F63509A347FF55BF000D7` | 12,294 | CRLF 12,294；孤立 LF 0 |
| `local-persona-state.js` | `source\local-persona-state.js` | 5,223 | `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67` | 53 | LF 53；CRLF 0 |
| `memory-hub.js` | `source\memory-hub.js` | 39,066 | `F194C5D860870958C1429AD038A449F1124DBDC1CF8A7CE7D9BD3ED4CFA06887` | 311 | LF 311；CRLF 0 |
| 基线 `local-persona-state.js` | `evidence\baseline\local-persona-state.js` | 5,223 | `DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67` | 53 | LF 53；CRLF 0 |
| 基线 `memory-hub.js` | `evidence\baseline\memory-hub.js` | 39,066 | `F194C5D860870958C1429AD038A449F1124DBDC1CF8A7CE7D9BD3ED4CFA06887` | 311 | LF 311；CRLF 0 |

结论：

- 修改后 `index.js` 与施工单的 981,405 B / `BFD945...16DB` **一致**。
- 基线 `index.before.js` 与施工单的 978,507 B / `FD305...00D7` **一致**。
- `local-persona-state.js` 与 `memory-hub.js` 的源文件与基线副本逐字节一致，未修改。
- `index.js` 新增 2,898 B、141 行（12,294 → 12,435）。
- `index.js` 保持 CRLF；两份额外 JS 源文件为 LF，未统一改写换行。

## 3. 语法复核

对三份源码执行 `node --check`：

| 文件 | 退出码 | 输出 |
|---|---:|---|
| `source/index.js` | 0 | 空 |
| `source/local-persona-state.js` | 0 | 空 |
| `source/memory-hub.js` | 0 | 空 |

这只证明 Node 能解析语法，不证明运行时正确性，也不证明真实宿主行为。

## 4. 生产边界指纹

| 对象 | 字节数 | SHA256 | 本轮状态 |
|---|---:|---|---|
| `D:\iT\dsh-im-bridge\index.js` | 978,578 | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` | 只读哈希；未写入 |
| `D:\iT\dsh-home\im-bridge\settings.json` | 12,868 | `1B509BE59883D48CADCA4FD6045CFCA9DB7A6322B047A34C8235165D8962515B` | 只读哈希；未写入 |
| `C:\Users\Administrator\AppData\Local\Programs\DeepSeek Harness\resources\app.asar` | 209,083,008 | `5EC8ACD9E72B93B6680C953C1BE44A729FD3A5170E472E8025690A1713D20F69` | 只读哈希；未写入 |

生产目录修改数（以 **2026-12-03 10:30 +08** 为界）：

| 目录 | LastWriteTime 晚于 10:30 的文件数 |
|---|---:|
| `D:\iT\dsh-im-bridge` | 0 |
| `D:\iT\dsh-home\im-bridge` | 0 |

**重要：** 生产 `index.js` 是 978,578 B，与本轮基线 978,507 B 不同，说明生产包含其他历史改动；本轮没有把沙盒补丁写入生产，也不能声称“生产等于基线”。

## 5. 六个生产开关

`D:\iT\dsh-home\im-bridge\settings.json` 中没有以下显式键；按“未开启”处理，全部为有效 false：

| 开关 | 显式键 | 有效值 |
|---|---|---|
| `agentIsolation` | 缺失 | false |
| `handoffMemo` | 缺失 | false |
| `soulDistill` | 缺失 | false |
| `importanceIndex` | 缺失 | false |
| `importanceFilter` | 缺失 | false |
| `unhandledGuard` | 缺失 | false |

本轮未启用、未写入任何开关。

## 6. 运行时证据指纹

以下文件从本机实际安装的 `app.asar` 提取；`app.asar` 指纹见上表。

| 文件 | 字节数 | SHA256 |
|---|---:|---|
| `runtime/connection-index.ts` | 6,978 | `33A14E80298E0A0BC7BAFEF515D853D13584CD2433844B3DC2A89D4980D315E1` |
| `runtime/rpc-host.ts` | 15,605 | `55CD4AAF34103ABA890146A8168EC88BA45C0373E55367A74D4F547ED579BCF7` |
| `runtime/rpc.ts` | 13,015 | `74BA5632FEA441A4C76DE677DDEB840DE51A775B42514C0908A3EF207339D94B` |
| `runtime/api-request-trust.ts` | 8,787 | `879A4F497AD41355771303A5956851DA04661BE24B08435FE7BF13D42E1E3B9B` |
| `runtime/browser-auth.ts` | 16,185 | `F1EBDB9FA8706414852420393D9F34B2D604A128928A2F5852D4832CE38B45F7` |
| `runtime/cordis-fiber.ts` | 28,013 | `B64C3A97F15F0381479DCF3D25965E56DC4CECFA4A0881FC055A49F65B9945DF` |
| `runtime/cordis-registry.ts` | 11,753 | `34BBD60AE502B4F85201C204AFB52A9ACABDE6878D9278493478C1B2183DEBD3` |
| `runtime/dsh-web-app.cordis.patch.yml` | 24,174 | `58DFFAC57B73CD06B84FB81E6ADCFCF3BA7175952E607C0753B5535712388AFE` |
| `runtime/profile-web.package.json` | 283 | `F415E458970D8BBD77DB0386757D3B04A9A74BDCF76160EB51B28E5AD25DF93A` |
| `runtime/im-bridge.cordis.patch.yml` | 233 | `56288110401B7272A5C23A1EE503612975232F254027FDC6B3414FB9CFA052AE` |
| `runtime/context-demand.js` | 6,339 | `55623D516D76F53FA8A2128711025FE94A4622AB9940E3C41C88596D7BAE3A24` |
| `frontend/console.html` | 615,903 | `EA10BDF243B4FBA75C8C563F95CE625BF5887B993D4FF4DFBF949032887A6126` |

## 7. 结论

- 施工单给出的修改后大小/SHA256与 `source\index.js` 一致。
- 施工单给出的顶层路径不存在；该差异已记录，未自行修正源码或伪造路径。
- 基线、两份额外源码、生产边界、六开关状态均有只读指纹。
- 本文件只证明文件一致性，不证明补丁逻辑合格；补丁是否合格由龙娘独立审查决定。
