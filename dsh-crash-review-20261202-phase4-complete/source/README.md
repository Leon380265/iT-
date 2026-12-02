# 源码索引 / Source Index

本目录只保存**只读取证副本**，不代表生产文件已被修改。所有文件均从生产路径或既有审查包复制；复制后重新计算 SHA256，并与生产源逐文件比对。

## 1. 五个 bridge 生产文件（当前全文）

| 目录文件 | 生产路径 | 字节 | 行数 | SHA256 |
|---|---|---:|---:|---|
| `bridge-current/index.js` | `D:\iT\dsh-im-bridge\index.js` | 978,578 | 12,294 | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` |
| `bridge-current/agent-isolation.js` | `D:\iT\dsh-im-bridge\agent-isolation.js` | 8,104 | 136 | `FC7C483597529AB46F9122CD3618813D612579268AE9A4E457D6E8E9F802597E` |
| `bridge-current/expression-learning.js` | `D:\iT\dsh-im-bridge\expression-learning.js` | 9,658 | 54 | `32C0FE29687C18F1C0C77A5B508A0D61A1404DB99BE648FDDA831DAD5078142C` |
| `bridge-current/soul.js` | `D:\iT\dsh-im-bridge\soul.js` | 9,861 | 141 | `C05CAC53B277481832235367256589B3B5BEC21ABEE0071B2901CFC2D35577E1` |
| `bridge-current/importance-index.js` | `D:\iT\dsh-im-bridge\importance-index.js` | 8,126 | 143 | `1FB9BFCD569EA93BB2963430B182A191A53FB228C505054407C8E2A42F651DBB` |

修改时间（生产）：

- `importance-index.js`：2026-12-02 13:33:53.548 +08
- `agent-isolation.js`：2026-12-02 13:34:01.345 +08
- `expression-learning.js`：2026-12-02 13:34:20.197 +08
- `soul.js`：2026-12-02 13:35:44.640 +08
- `index.js`：2026-12-02 13:36:54.070 +08

## 2. 直接前备份

| 目录文件 | 来源 | 字节 | SHA256 | 说明 |
|---|---|---:|---|---|
| `bridge-backups/index.js.bak-before-final-20261202` | `D:\iT\dsh-im-bridge` | 976,526 | `BACFE988631C9EE74B2B4F71EFE887E20D8800467F267574A1971C850D6BE5E9` | 12-02 13:19:37 直接前备份 |
| `bridge-backups/agent-isolation.js.bak-before-final-20261202` | 同上 | 8,094 | `2BFC636B7994598C067D557946902A62F464AFB0D7AA8032B2129C6EB917C46A` | 12-02 13:15:45 直接前备份 |
| `bridge-backups/soul.js.bak-before-final-20261202` | 同上 | 9,529 | `54BFA8B5E99476E686FAF51B1373F5253B6DD2F298EA73C4FBDFE5B2B9EC9553` | 12-02 13:19:48 直接前备份 |
| `bridge-backups/importance-index.js.bak-before-final-20261202` | 同上 | 7,797 | `CEDD2D0CA300F72CFB0C04358E2E380CA35DE7F5452BADF2093B18A80CAF0653` | 12-02 10:22:53 直接前备份 |

**`expression-learning.js` 没有 12-02 直接前备份。** 本包只保留 phase4 的历史参照 diff（与 2026-11-22 副本比较），不作为精确前后基线。

## 3. 8777 源码（全文）

| 目录文件 | 生产路径 | 字节 | 行数 | SHA256 |
|---|---|---:|---:|---|
| `bridge-8777/local-model-server.mjs` | `D:\iT\dsh-im-bridge\local-model-server.mjs` | 83,837 | 1,199 | `210E586406DF9C8DD58C79FC1BF3693822BC47C2F84AEDBB7FBD1A607061AC1F` |
| `bridge-8777/local-tool-broker.js` | `D:\iT\dsh-im-bridge\local-tool-broker.js` | 6,481 | 105 | `53BA56711F417C1FE9726D35A8D20C2A4FBB86FF2D6EB270A85DAA47655874AB` |

`bridge-8777/index-8777-context.txt` 是从生产 `index.js` 按行号抽取的调用链上下文（L38–L40、L1275–L1292、L1845–L1852、L1870–L1875、L2010–L2015），不是独立源码文件。

## 3.1 支持源码：agentWriteVerdict 调用链

| 目录文件 | 生产路径 | 字节 | 行数 | SHA256 |
|---|---|---:|---:|---|
| `bridge-support/operation-policy.js` | `D:\iT\dsh-im-bridge\operation-policy.js` | 11,868 | 123 | `EA1D9A0B93C1CA93783EB58DAE9F7F3000AEA60671875F0705468B4057D41FE0` |
| `bridge-support/execution-runtime.js` | `D:\iT\dsh-im-bridge\execution-runtime.js` | 9,971 | 113 | `A0A59D9F68420E73D7FA6FACBF0A793A9300FF858E18E92D82EF7FCB18197DC2` |
| `bridge-support/README.md` | 本包说明 | — | — | — |

这两个文件用于更正旧报告“`agentWriteVerdict` 0 个调用点 / 白名单是死代码”的错误结论：`operation-policy.js` L3 import、L103 调用；`execution-runtime.js` L37 调用 `policy.check(...)`。它们不是任务书要求的“五个 bridge 文件”，但属于必要的调用链证据。

## 4. organ 与 watcher 全文

| 目录文件 | 生产路径 | 字节 | 行数 | SHA256 |
|---|---|---:|---:|---|
| `organs/life-organ.js` | `D:\iT\digital-life-core\lib\src\life-organ.js` | 13,404 | 287 | `D33097C05E57F921663315D9528E011EA3B7E328CB9F4B0CCD47CB62D3ECDE4B` |
| `organs/organ-loader.js` | `D:\iT\digital-life-core\lib\src\organ-loader.js` | 30,728 | 606 | `B73FC4981B2D8CC08EEAB4798D818690221896846E3B87C31F1F1F8876E07764` |
| `organs/organ-host.js` | `D:\iT\digital-life-core\lib\src\organ-host.js` | 58,863 | 1,117 | `8CE333AE50857E0B50D97AF67E9F67BF198D25F3AB0FA776AC2DCBDF3CFA1179` |
| `organs/energy-stipend.ts` | `D:\iT\digital-life-core\web-ui\organs\self-made\energy-stipend.ts` | 4,623 | 117 | `92F687B01C05FD2DD9FECCBEC4B6CA3AF85A0BDB2E6D5192B7F742B94256D255` |
| `organs/messenger.ts` | `D:\iT\digital-life-core\web-ui\organs\self-made\messenger.ts` | 7,520 | 174 | `7128B0E85E7728BDB4FE64D80EA6535CBF8F16364B0E01BA9421596FA843EFFC` |
| `organs/index-settings-watcher-excerpt.js` | 从 `D:\iT\dsh-im-bridge\index.js` 抽取 | 6,844 | 239 | `34C039A659CFFFCEF857A1D1C1CD0E35DACC2BBD721E8DF86785B08BFAFEBD59` |

**settings watcher 的完整宿主源码是 `bridge-current/index.js`**；`index-settings-watcher-excerpt.js` 只是 watcher 相关函数与上下文的独立摘录，便于审查。完整文件已在本包内，因此不把“摘录”冒充为“全文”。

`organs/install-only-metadata.csv` 只记录三个安装树独有器官的名称、大小、时间、SHA256、版本、kind、capabilities 和“正文为私人提示词，未复制”的说明；**本包不包含这三个 `.ts` 正文**。这是隐私边界，不是遗漏。

## 5. Crashpad / DSH 证据

| 目录文件 | 内容 | 来源 / 备注 |
|---|---|---|
| `crashpad/app-asar-lib-main.js` | `app.asar/lib/main.js` 全文 | phase4 提取副本；870,293 B |
| `crashpad/dsh-desktop-host-index.js` | DSH desktop host `lib/index.js` 全文 | phase4 提取副本；20,252 B |
| `crashpad/dsh-desktop-host-cli.js` | DSH desktop host CLI 全文 | phase4 提取副本；3,436 B |
| `crashpad/debug.log` | Crashpad 调试日志全文 | 298 行；含 297 条 `0xEA` 与 1 条 `not connected` |
| `crashpad/host-log-redacted-excerpt.txt` | 宿主崩溃日志脱敏摘录 | 920 B；排除含私人文本的 L13–L22 |
| `crashpad/crashpad-env-evidence.json` | 当前 shell 的 Crashpad 管道/handler 环境 | 证明当前变量指向 Doubao，不是 DSH |
| `crashpad/binary-info.txt` | `DeepSeek Harness.exe` 大小/哈希/版本 | 未复制 246 MB 二进制本体 |

Crashpad 的 `registration_protocol_win.cc` / `crashpad_client_win.cc` 原始源码未在本机保存，报告中的片段来自既有调查记录；不能把报告片段当成完整第三方源码副本。`debug.log`、`app-asar` 全文、host 全文、环境 JSON 是原始证据。

## 6. 明确未纳入的内容

- `memory-hub` 及真实记忆正文、索引、人格数据：未读取、未复制、未上传。
- `settings.json` 全文：未复制；只保留 `evidence/phase4/switches-20261202.json` 中的六个开关有效值。
- `bridge.log` 全文：未复制；只保留时间线/脱敏摘录和公开事实。
- 私人聊天正文：未复制；host log 的 L13–L22 被排除。
- 三个安装树独有器官的正文：只保留元数据与哈希。
- `DeepSeek Harness.exe` / `app.asar` 二进制：只保留哈希、大小、版本与提取出的 JS 源文件。

## 7. 复制后核验

构建完成后，`source/` 下每个副本都与生产源重新比对 SHA256；结果写入 `MANIFEST.csv` 与 `SHA256SUMS.txt`。若某个副本与生产源不一致，必须在报告中标注，不得当作生产全文。
