#!/usr/bin/env node
/**
 * build-review-md.mjs —— 生成独立审查材料（全代码 + 全证据）
 * 只读现有文件，拼装成单一 Markdown；不触碰生产。
 */
import {readFileSync, writeFileSync, statSync, existsSync} from 'node:fs';
import {createHash} from 'node:crypto';

const R = 'D:/iT/audit-archive-20261202';
const read = (p) => readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const size = (p) => statSync(p).size;
const fence = (lang, body) => '```' + lang + '\n' + body.replace(/\s+$/, '') + '\n```';

const inst = read(R + '/tools/install-artifact.mjs');
const instV1 = read(R + '/tools/install-artifact-v1.mjs');
const probe = read(R + '/obs-probe.ps1');
const health = read(R + '/tools/probe-health.ps1');
const runner = read(R + '/tools/run-defensive-tests.mjs');
const redline = read(R + '/tools/redline-tests.ps1');
const scan1 = read(R + '/tools/bypass-scan.mjs');
const scan2 = read(R + '/tools/bypass-scan-critical.mjs');
const manifest = JSON.parse(read(R + '/受控备份清单-20261202.json'));
const defTests = read(R + '/reports/defensive-tests.json');
const redTests = JSON.parse(read(R + '/reports/redline-tests.json'));
const bypassCrit = JSON.parse(read(R + '/reports/bypass-scan-critical.json'));
const bypassAll = JSON.parse(read(R + '/reports/bypass-scan.json'));
const env = JSON.parse(read(R + '/reports/evidence-env.json'));
const bom = read(R + '/reports/bom-evidence.txt');
const schtask = read(R + '/reports/schtask-dsh-baseline-probe.txt');
const acl = read(R + '/reports/acl-dsh-home-im-bridge.txt');

const md = [];
const P = (s) => md.push(s);

P('# 小鱼拟人化独立项目 · 工程规范独立审查材料（2026-12-02）');
P('');
P('> 发起人：DeepSeek → 龙娘审查要求；执行：豆包。');
P('> 性质：**离线审计材料整理**。本轮未启动 DSH、未重装索引、未做回滚演练、未修改任何生产文件。');
P('> 六开关保持 false；`install-journal` 生产目录仍不存在；生产索引与 settings 指纹与观察基线一致（见第 0.3 节）。');
P('');
P('## 0. 元信息与结论摘要');
P('');
P('### 0.3 生产状态快照（本轮开始时与结束时一致）');
P('');
P('| 对象 | 字节 | SHA256 | 时间 |');
P('|---|---|---|---|');
P(`| settings.json | ${env.production.settings.bytes} | \`${env.production.settings.sha256}\` | mtime ${env.production.settings.mtime} |`);
P(`| importance-index.json | ${env.production.importanceIndex.bytes} | \`${env.production.importanceIndex.sha256}\` | ctime ${env.production.importanceIndex.ctime} / mtime ${env.production.importanceIndex.mtime} |`);
P(`| install-journal\\ 目录 | — | — | 存在：${env.production.installJournalDirExists} |`);
P('');
P(`索引条目数：**${env.production.importanceIndex.entries}**（应为 2959）。环境：${env.os}，node ${env.node}，Windows PowerShell ${env.pwsh51}。`);
P('');
P('### 0.4 结论摘要（先给判断，证据在后文）');
P('');
P('| # | 审查问题 | 结论 | 关键证据 |');
P('|---|---|---|---|');
P('| 1 | 装配器是否强制审批、能否防未授权调用 | **能（v2）**：`--apply` 必须同时给 `--change-id` 与 `--approval`，且审批里的 dst/changeId/srcSha256 必须逐项匹配 | 第 1、2 节；T5 退出码 2 |');
P('| 2 | journal 写失败会不会先改生产 | **不会（v2）**：journal `pending` 预检先于备份与替换；写不进直接退出 4 | T1：退出 4、生产哈希未变、无 staging 残留 |');
P('| 3 | 装配后哈希不符会不会静默 | **不会**：重算哈希不符 → 留 `*.failed-<tag>.json` 现场、journal 记 `failed-hash`、退出 3，备份保留 | T2 五项全过 |');
P('| 4 | 原子替换有无跨卷/锁/断电风险 | 同目录 staging + `fsync` + `rename`（同卷原子元数据操作）；目标被锁时 rename 失败→清理 staging、退出 3、生产不动。**断电窗口仍存在**（见 2.4 残留风险 R-01） | T3 五项全过 |');
P('| 5 | 是否真的只有装配器能改生产 | **否，文件系统层面没有强制独占**：`Authenticated Users:(M)` 可写。目前靠「流程 + 探针红线 + journal」约束 | 3.3 ACL 原文；3.4 真实绕过样例 |');
P('| 6 | 探针自己停摆会不会没人知道 | **会被告警**：元探针检查快照超时 / 任务 `Last Result≠0` / 调度间隔异常，退出码 1 | T4：5 小时旧快照→告警；`-FakeLastResult 1`→告警 |');
P('| 7 | 同一文件能否被重复装配（重放） | **不能**：同 `changeId` 已有 `completed` → 退出 5；备份已存在 → 退出 3；目标已同哈希 → no-op（不写日志） | T5、T6 |');
P('');
P('> 结论口径：v2 是**候选正式工具**，本轮只作为审查材料，不替代现行流程、不投入生产使用；是否转正需龙娘/DeepSeek 批准（第 11 节）。');
P('');
P('## 1. 装配器 `install-artifact.mjs`（v2）完整源码');
P('');
P(`- 路径：\`D:\\iT\\audit-archive-20261202\\tools\\install-artifact.mjs\``);
P(`- 字节：${size(R + '/tools/install-artifact.mjs')}；SHA256：\`${sha(R + '/tools/install-artifact.mjs')}\``);
P(`- 语言/运行：Node ESM（生产 \`package.json\` 为 \`"type":"module"\`），node ${env.node}`);
P('- 设计目标：任何「把产物装进生产」的替换都从这里走；默认 dry-run，`--apply` 才写，且强制留审计日志。');
P('');
P('### 1.1 完整源码');
P('');
P(fence('js', inst));
P('');
P('### 1.2 关键辅助函数（源码内定义，调用点已在 1.1 全文）');
P('');
P('| 函数 | 作用 | 失败行为 |');
P('|---|---|---|');
P('| `shaFile(p)` / `shaBuf(b)` | 文件/内存 Buffer 的 SHA256 | 读失败向上抛；调用点包了 try/catch |');
P('| `ensureDir(p, code)` | 建目录（递归） | 失败 `die(msg, code)`，不继续 |');
P('| `appendJournal(dir, obj)` | JSONL 追加一行（`appendFileSync`） | 抛异常；pending 阶段由调用点转成退出码 4 |');
P('| `journalFile(dir)` | 按日期分文件 `install-YYYY-MM-DD.jsonl` | — |');
P('| `markFailed(dir, base, status, note)` | 尽力补记失败行 | 自身异常被吞（不掩盖主错误） |');
P('| `findInJournal(dir, changeId, status)` | 扫全部 JSONL 找同 `changeId` + `completed` | 目录不存在时返回 null |');
P('| `jetId()` | `install-<时间戳>-<随机>` 行 id | — |');
P('| `norm(p)` | 路径归一化（斜杠、去尾斜杠、小写）用于审批比对 | — |');
P('');
P('### 1.3 与 v1 的差异（对照副本已保留）');
P('');
P(`v1 副本：\`tools/install-artifact-v1.mjs\`，${size(R + '/tools/install-artifact-v1.mjs')} 字节，SHA256 \`${sha(R + '/tools/install-artifact-v1.mjs')}\`。`);
P('');
P('| 项 | v1 | v2 |');
P('|---|---|---|');
P('| journal 时机 | 替换成功后才写 | 替换前先写 `pending` 预检；完成/失败各补一行 |');
P('| 审批 | 无 | `--apply` 强制 `--change-id` + `--approval` |');
P('| 重放 | 无 | 同 changeId 已完成 → 退出 5 |');
P('| 备份 | 存在即报错（`--force-same` 例外） | 存在即退出 3，并先校验备份哈希 |');
P('| fsync | 无 | staging 写入后 `fsyncSync` |');
P('| 替换失败 | `renameSync` 一次 | 对 EPERM/EACCES/EBUSY 重试 3 次；失败清理 staging |');
P('| 装配后校验 | 有 | 有，且失败写 `.failed-<tag>.json` 现场 |');
P('| 目标被锁/不可读 | 未处理 | 读取即失败 → 退出 3，生产不动 |');
P('| 测试钩子 | 无 | `INSTALL_ARTIFACT_TEST_CORRUPT=1` |');
P('');
P('## 2. 装配流程执行顺序与失败处理');
P('');
P('### 2.1 正常路径（9 步）');
P('');
P('| 步 | 动作 | 关键代码 | 失败时 |');
P('|---|---|---|---|');
P('| 1 | 参数校验（src/dst/actor/reason 必填） | 1.1 第 50–53 行 | 退出 2 |');
P('| 2 | 源哈希 + 可选 `--expect-sha256` 比对 | `srcSha` / `EXPECT` | 不符退出 2 |');
P('| 3 | 目标哈希；同哈希且未 `--force-same` → no-op | 第 59–67 行 | no-op 退出 0，不写日志/不备份 |');
P('| 4 | 审批文件校验（dst/changeId/srcSha256/approvedBy/approvedAt） | 第 100–112 行 | 退出 2 |');
P('| 5 | 重放检测（journal 内同 changeId 且 completed） | `findInJournal` | 退出 5 |');
P("| 6 | **journal pending 预检** | `appendJournal(...status:'pending')` | 退出 4，生产未动 |");
P('| 7 | 备份（存在即拒）→ 校验备份哈希 | `copyFileSync` + `shaFile(backup)` | 退出 3（补记 `failed-backup`） |');
P('| 8 | 载荷（可选 `--json-meta` 注入元数据）→ 同目录 staging → `fsync` → `rename` 重试 | `openSync/writeSync/fsyncSync/renameSync` | 退出 3（补记 `failed-stage` / `failed-rename`） |');
P('| 9 | 装配后哈希校验 → journal `completed` → sidecar | `shaFile(DST)` vs `expectedAfter` | 不符退出 3（`failed-hash` + `.failed` 现场） |');
P('');
P('### 2.2 退出码契约');
P('');
P('| 码 | 含义 | 生产是否可能已被改 |');
P('|---|---|---|');
P('| 0 | 成功 / no-op | 成功时已改（且已校验）；no-op 未改 |');
P('| 2 | 参数或审批不合格 | 否 |');
P('| 3 | 备份/哈希/替换失败 | 备份失败：否；替换失败：否（rename 未发生或已清理 staging）；**哈希核对失败：是（已替换但未通过校验，现场与备份都在）** |');
P('| 4 | journal 不可写 | 否 |');
P('| 5 | 重放被拒 | 否 |');
P('');
P('> 注意第 3 行的诚实边界：哈希核对只能在替换之后做。此时生产已是新内容，v2 的处理是「留现场 + 保留备份 + 明确报错 + journal 记录」，而不是假装没发生。这也是把「备份 + 可回滚」列为硬要求的原因。');
P('');
P('### 2.3 失败处理代码位置');
P('');
P('| 场景 | 代码 | 行为 |');
P('|---|---|---|');
P('| journal 写不进 | `catch → die(' + "'journal 目录不可用，已终止，生产文件未动'" + ', 4)` | 直接终止，未备份、未 staging |');
P('| 备份已存在 | `if (existsSync(backupPath)) … die(...,3)` | 拒绝覆盖旧备份 |');
P('| 备份哈希不符 | `if (shaFile(backupPath) !== dstShaBefore)` | 记 `failed-backup`，退出 3 |');
P('| staging 写失败 | `catch → unlinkSync(staging); markFailed(...); die(...,3)` | 清理临时文件 |');
P('| rename 失败 | 重试 3 次（120/240 ms 退避） | 仍失败则清理 staging、记 `failed-rename`、退出 3 |');
P('| 装配后哈希不符 | 写 `DST.failed-<tag>.json` + `failed-hash` | 退出 3，备份保留 |');
P('| 完成日志写失败 | `catch` 打印「生产已替换，请人工补记」 | **不改变退出码 0**（诚实说明：日志缺失但装配已完成） |');
P('| sidecar 写失败 | `catch` 打印告警 | 不影响主流程 |');
P('');
P('### 2.4 原子替换风险分析（T3 对应）');
P('');
P('| 风险 | 现状 | 结论 |');
P('|---|---|---|');
P('| 跨卷 | staging 路径 = `DST + ".staging-<tag>"`，与目标**同目录**，必然同卷 | 已消除（同卷 rename 是原子元数据操作） |');
P('| 文件锁 | 目标被独占/只读共享时：读取阶段直接退出 3；rename 阶段重试 3 次后退出 3，清理 staging | 已测（T3），生产不被破坏 |');
P('| 进程中断 | staging 写一半被杀 → 生产未动，残留 `.staging-*` 文件（可人工清）；rename 后被杀 → 生产已是新内容，journal 只有 `pending`（无 completed），可据此发现「装配未收尾」 | 部分覆盖；残留 staging 需清理规则 |');
P('| 断电 | `fsync` 只保证 staging 内容落盘，**不保证 rename 元数据落盘**；断电可能回到旧文件或新文件，但不会出现半截文件（NTFS 日志 + 同卷 rename） | **残留风险 R-01**：极端断电下「新文件已可见但 journal 未完成」；缓解=开机后查 `pending` 无 completed 的记录并人工核对 |');
P('| 目标目录不存在 | `ensureDir(dirname(DST), 3)` 失败即退出 3 | 覆盖 |');
P('');
P('## 3. 绕过装配器直接写生产的排查');
P('');
P('### 3.1 方法（可复现）');
P('');
P('- 扫描根：`D:\\iT`、`D:\\WorkBuddy`；扩展名 `.js/.mjs/.cjs/.ps1/.cmd/.bat`；跳过 `node_modules/.git/backup/_backup/dsh-cache/_up_tmp/沙箱副本` 等。');
P('- 第一遍（宽）：文件内同时出现 `dsh-home|dsh-im-bridge` 与写 API（`writeFileSync/copyFileSync/renameSync/Set-Content/Copy-Item/[IO.File]::WriteAll` 等）。');
P('- 第二遍（精）：只盯三个关键目标 `importance-index.json`、`settings.json`、`memory-hub.js`，命中行 ±6 行内出现写 API。');
P(`- 规模：宽扫 ${bypassAll.scannedFiles} 个文件 → 候选 ${bypassAll.candidateFiles} 个；精扫 ${bypassCrit.scannedFiles} 个文件 → 提及 ${bypassCrit.mentions} 处 → **写点邻近 ${bypassCrit.writeNearby} 处**。`);
P('- 脚本：`tools/bypass-scan.mjs`、`tools/bypass-scan-critical.mjs`（全文见第 9.5、9.6 节）；机读结果 `reports/bypass-scan.json`、`reports/bypass-scan-critical.json`（随本材料上传）。');
P('');
P('### 3.2 精筛 16 个写点逐条判定');
P('');
P('| 目标 | 文件:行 | 判定 | 说明 |');
P('|---|---|---|---|');
const verdicts = {
  'importance-backfill.mjs': '否（测试自用目录）',
  'migrate-legacy-v2.mjs': '待核（测试读配置）',
  'test-confidence.mjs': '**是（写生产树）**',
  'test-importance-wiring.mjs': '**是（本行只读取；写点在第 78 行，见 3.4）**',
  'test-step3.mjs': '待核（测试读配置）',
  'device-sync.js': '生产自身运行时（读配置）',
  'mobile-device-sync.test.js': '测试（读配置）',
  'install.ps1': '第三方连接器（无关路径）',
  'backup.mjs': '**是（只写 .bak 备份，不改生效文件）**',
  'backup-final.mjs': '**是（只写 .bak 备份）**',
  'backup.ps1': '**是（只写 .bak 备份）**',
  'build-report3.mjs': '否（只写报告）',
};
for (const r of bypassCrit.rows) {
  const key = Object.keys(verdicts).find((k) => r.file.includes(k));
  const v = key ? verdicts[key] : '待核';
  const short = r.file.replace('D:/', '').replace(/\\/g, '/');
  P(`| ${r.target} | \`${short}:${r.line}\` | ${v} | ${r.text.replace(/\|/g, '\\|').slice(0, 90)} |`);
}
P('');
P('> 说明：上表 `insideProductionTree` 字段因扫描器用反斜杠判断失效，本表已人工按路径重新判定；机读 JSON 里该布尔值不可信，以本表为准。');
P('');
P('### 3.3 为什么「只有装配器能改」在文件系统层面不成立');
P('');
P('`icacls D:\\iT\\dsh-home\\im-bridge` 实测（原文见 `reports/acl-dsh-home-im-bridge.txt`）：');
P('');
P(fence('text', acl));
P('');
P('关键行：`NT AUTHORITY\\Authenticated Users:(I)(M)` —— **任何已登录用户上下文都有 Modify（改/删/建）权限**。因此：');
P('');
P('1. 装配器无法在 OS 层阻止别的脚本直接 `Copy-Item` / `writeFileSync` 覆盖生产文件；');
P('2. 「唯一入口」只能靠流程制度 + 事后取证（journal/探针/哈希）实现，不能靠工具自身；');
P('3. 若要硬约束，需改 ACL（移除 Authenticated Users 的写权限，仅留 Administrators/SYSTEM + 专用服务账号），这是**生产变更**，本轮不做，列为待批准项 P-03。');
P('');
P('### 3.4 真实绕过样例（不是假设）');
P('');
P('1. `D:\\iT\\dsh-home\\im-bridge\\persona-growth-diagnostic\\tests\\test-importance-wiring.mjs:78`：');
P('   `cpSync(join(SRC, \'memory-hub.js.bak-before-importance-20261202\'), origPath)`，其中 `SRC=D:/iT/dsh-im-bridge`，`origPath=SRC/.tmp-memhub-orig-importance.mjs` —— 测试**往生产树写临时模块**再 import，结束 `rmSync`。');
P('2. `test-confidence.mjs:109`：`cpSync(join(SRC, \'memory-hub.js.bak-before-step2-20261201\'), origPath)` —— 同类写法。');
P('3. 历史「幽灵更新」本身：`importance-index.json` 于 10:22:46 被一次性复制安装，无装配器、无 journal —— 这就是一次真实的绕过。');
P('');
P('### 3.5 结论');
P('');
P('- **技术上**：无法证明「只有装配器能改生产」；反例已找到（3.4）。');
P('- **流程上**：可以做到「改动必留痕、留痕必可查」——装配器强制 journal + 探针红线 + 受控备份清单，三者叠加后，绕过者要么留下文件变化（探针红线一/三），要么留下 journal 缺失（人工核对）。');
P('- **建议**（未执行）：P-03 ACL 收紧；P-04 生产树内禁止放测试脚本（tests 移出 `dsh-home`）；P-05 CI 式「装配前后指纹对比」。');
P('');
P('## 4. `install-journal`：格式、写入代码、失败处理、真实记录');
P('');
P('### 4.1 落盘位置与分片');
P('');
P('- 默认目录：`D:\\iT\\dsh-home\\im-bridge\\install-journal\\`（**当前不存在**，从未真正装配过生产）。');
P('- 分片：`install-YYYY-MM-DD.jsonl`，一行一条 JSON，追加写，不重写历史。');
P('');
P('### 4.2 行 schema（v2）');
P('');
P('| 字段 | 类型 | 说明 |');
P('|---|---|---|');
for (const [k, v] of Object.entries({
  kind: '固定 "install"', id: '行 id（install-时间戳-随机）', changeId: '变更单号（审批与重放键）',
  actor: '执行人', host: '主机名', osUser: 'OS 账号', reason: '变更原因',
  approvedBy: '审批人', approvedAt: '审批时间', 'target{src,dst,backup}': '源/目标/备份三元组',
  srcSha256: '源文件哈希', dstSha256Before: '装配前目标哈希', dstSha256After: '装配后目标哈希（completed 才有）',
  bytes: '源字节数', jsonMeta: '是否注入元数据', at: '开始时间(epoch ms)', recordedAt: '写日志时间(epoch ms)',
  status: 'pending / completed / failed-backup / failed-stage / failed-rename / failed-hash',
  verified: '是否通过装配后校验', phase: 'preflight / completed / failed', note: '失败原因原文',
})) P(`| \`${k}\` | ${v.split('（')[0]} | ${v} |`);
P('');
P('### 4.3 写入与失败处理代码（摘自 1.1，行号为源文件行号）');
P('');
P(fence('js', [
  'function journalFile(dir) { return join(dir, `install-${new Date().toISOString().slice(0, 10)}.jsonl`); }',
  "function appendJournal(dir, obj) { appendFileSync(journalFile(dir), JSON.stringify(obj) + '\\n', 'utf8'); }",
  "function markFailed(dir, base, status, note) { try { appendJournal(dir, {...base, id: jetId(), status, verified: false, phase: 'failed', note}); } catch {} }",
  'function findInJournal(dir, changeId, status) {',
  '  try {',
  "    for (const f of readdirSync(dir).filter((x) => x.endsWith('.jsonl'))) {",
  "      for (const l of readFileSync(join(dir, f), 'utf8').split('\\n').filter(Boolean)) {",
  "        try { const o = JSON.parse(l); if (o.changeId === changeId && o.status === status) return join(dir, f); } catch {}",
  '      }',
  '    }',
  '  } catch {}',
  '  return null;',
  '}',
].join('\n')));
P('');
P('关键调用点：');
P('');
P('| 时机 | 调用 | 失败处理 |');
P('|---|---|---|');
P("| 替换前 | `appendJournal(JOURNAL_DIR, {...jbase, status:'pending'})` | `catch → die(...,4)`，生产未动 |");
P("| 备份失败 | `markFailed(...,'failed-backup',...)` | 尽力补记，不掩盖退出码 3 |");
P("| rename 失败 | `markFailed(...,'failed-rename',...)` | 同上 |");
P("| 哈希不符 | `markFailed(...,'failed-hash',...)` | 同上 + 写 .failed 现场 |");
P("| 装配成功 | `appendJournal(..., status:'completed', verified:true, dstSha256After)` | 失败只告警（生产已替换） |");
P('');
P('### 4.4 真实测试记录（离线沙箱，非生产）');
P('');
P('以下 4 行来自 `%TEMP%\\ia-tests\\t0-happy` 与 `t2-hash-mismatch` 的 journal，由 v2 实际运行产生（T0 成功 2 行；T2 失败 2 行）：');
P('');
P(fence('jsonl', env.journalSample.map((x) => JSON.stringify(x)).join('\n')));
P('');
P('解读：');
P('');
P('- 同一 `changeId` 的 `pending` 与 `completed` 共享 `at`（开始时间）与 `srcSha256/dstSha256Before`，但 `id` 不同、`recordedAt` 不同 —— 可据此判断「是否同一笔装配」。');
P('- T2 的失败行 `status=failed-hash` 且 `note` 同时给 expected/actual 哈希，即使人不在现场也能复原「装了什么、哪一步对不上」。');
P('');
P('## 5. 受控备份清单（15 项）');
P('');
P('来源：`受控备份清单-20261202.json`（generatedAt ' + manifest.generatedAt + '，total=' + manifest.total + '）。本轮用 `Get-FileHash -Algorithm SHA256` **逐项重新回读**：15/15 与清单登记一致（机读见 `reports/backup-verify.json`）。');
P('');
P('| # | 文件名 | 字节 | mtime | SHA256 | 对应回滚目标 |');
P('|---|---|---|---|---|---|');
manifest.entries.forEach((e, i) => {
  P(`| ${i + 1} | \`${e.file}\` | ${e.bytes} | ${e.mtime} | \`${e.sha256}\` | ${e.correspondsTo} |`);
});
P('');
P('**缺失登记**：');
P('');
for (const m of manifest.missing) P(`- \`${m.file}\`：${m.reason}（对照见 \`${m.counterpartDiff}\`）`);
P('');
P('> 两套备份不可混用：');
P('- `*.bak-before-importance-20261202` = **10:22:46 importance 接线批次**被覆盖前原件（index.js 958610 B、memory-hub.js 34173 B）；');
P('- `*.bak-before-final-20261202` = **13:19 终审 6 处死穴批次**被覆盖前原件（12 个文件）；');
P('- 回滚必须成组进行，单文件回滚会产生「新 index.js + 旧 memory-hub.js」这种半套状态（第 8 节 B-02 停止条件）。');
P('');
P('## 6. 每小时探针：源码、计划任务、运行日志、三条红线正反向测试');
P('');
P('### 6.1 探针源码 `obs-probe.ps1`（UTF-8 BOM，6107 B）');
P('');
P(fence('powershell', probe));
P('');
P('### 6.2 计划任务配置（`schtasks /Query /TN DSH-Baseline-Probe /V /FO LIST`）');
P('');
P(fence('text', schtask));
P('');
P('要点：`Schedule Type: One Time Only, Hourly`、`Repeat: Every: 1 Hour(s)`、动作是 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File D:\\iT\\audit-archive-20261202\\obs-probe.ps1 -Tag hourly`、`Last Result: 0`、`Next Run Time 2026/12/2 15:05:00`。');
P('');
P('### 6.3 最近运行日志（快照）');
P('');
P('| 快照文件 | 时间 | tag | anyNewOn | 索引变化 | entries | alerts |');
P('|---|---|---|---|---|---|---|');
for (const o of env.observation) P(`| ${o.file} | ${o.at} | ${o.tag} | ${o.anyNewOn} | ${o.indexChanged} | ${o.entries} | ${(o.alerts || []).length} |`);
P('');
P('> `anyNewOn=false`、`indexChanged=false`、`entries=2959`、`alerts=0` —— 与前几轮基线一致；索引绝对路径与哈希仍与 `8b815d49…` 相同。');
P('');
P('### 6.4 三条红线正反向测试（离线沙箱，5/5）');
P('');
P(`方法：把 \`obs-probe.ps1\` 逐字复制到 \`%TEMP%\\redline-tests-20261202\`，仅替换 \`$base\`/\`$outDir\` 为沙箱路径；对沙箱制造红线状态，验证「该报就报、不该报不报」。机读结果见 \`reports/redline-tests.json\`。`);
P('');
P('| 用例 | 期望告警数 | 实际告警 | 结果 |');
P('|---|---|---|---|');
for (const r of redTests.results) {
  const a = (r.actualAlerts || []).map((x) => x.replace(/\|/g, '\\|')).join('<br>') || '（空）';
  P(`| ${r.case} | ${r.expectAlerts} | ${a} | ${r.pass ? 'PASS' : 'FAIL'} |`);
}
P('');
P('> R1 的告警文本 `entries=` 为空是**预期副作用**：测试故意破坏 JSON 尾部字节，探针解析不到条目数，但仍按哈希差异触发红线一。这恰好证明红线判定不依赖 JSON 可解析。');
P('');
P('### 6.5 元探针 `probe-health.ps1`（解决「探针自己死了没人知道」）');
P('');
P('检查四件事：最新快照超时（默认 90 分钟）、计划任务 `Last Result≠0`、快照自带 `alerts` 非空、最近快照间隔异常；任一命中 → 退出码 1。');
P('');
P(fence('powershell', health));
P('');
P('### 6.6 元探针实测（T4，5 项全过）');
P('');
P('- 5 小时旧快照 → 退出码 1，告警含「疑似停摆」；');
P('- `-FakeLastResult 1` → 告警含「Last Result = 1」；');
P('- 当前生产 `observation` 目录 → 退出码 0、`alerts=[]`（不误报）。');
P('- 全部输出见 `reports/defensive-tests.json` 的 T4 用例（快照超时、假 Last Result、健康不误报三项的 stdout/alerts 都在其中）。');
P('');
P('## 7. PowerShell 5.1 UTF-8 BOM 修复前后对比');
P('');
P('### 7.1 修复前后字节对比');
P('');
P(fence('text', bom));
P('');
P('### 7.2 诚实结论（不夸大）');
P('');
P('- 实测能看到的是：**同一段脚本，无 BOM 时中文全部乱码**（`鎺㈤拡…`），加 BOM 后正常。');
P('- 乱码本身不等于语法错误；本轮**没有复现**出历史上的 `Unexpected token` 报错（历史现象为任务 `Last Result=1`、无快照产出）。');
P('- 因此把修复定性为「编码一致性修复」：确保 `powershell.exe`（5.1）按 UTF-8 读取脚本，消除乱码与由此引发的解析/字符串异常风险；生产探针与工具脚本现均为 `EF BB BF` 开头。');
P('');
P('### 7.3 计划任务实际运行证据');
P('');
P('- `Last Result: 0`（见 6.2），`Last Run Time 2026/12/2 14:14:32`，`Next Run Time 15:05:00`；');
P('- 快照 `probe-hourly-20261202-141433.json` 存在且 `alerts=0`、`entries=2959`。');
P('');
P('## 8. 两套 `.bak` 回滚演练方案（仅方案，**未执行**）');
P('');
P('通用前置：DSH 未启动、六开关 false、无并发写入；演练全程在 `%TEMP%\\rollback-drill-<A|B>` 的**镜像沙箱**里做，生产路径只读引用、不写入。');
P('');
P('### 8.1 方案 A：撤回 importance 接线批次（`*.bak-before-importance-20261202`）');
P('');
P('| 项 | 内容 |');
P('|---|---|---|');
P('| 回滚对象 | `index.js` ← `index.js.bak-before-importance-20261202`（958610 B，`cfa4296d56e3…`）；`memory-hub.js` ← `memory-hub.js.bak-before-importance-20261202`（34173 B，`954777a25665…`） |');
P('| 目标状态 | 生产恢复为「无 importance 接线」版本，`importanceIndexEnabled` 传参消失，六开关仍 false |');
P('| 沙箱构造 | 在 `%TEMP%\\rollback-drill-A` 建 `home/`、`src/`；把生产两文件复制进沙箱 `src/`，把两个 .bak 复制进沙箱 `backup/` |');
P('| 执行 | `install-artifact.mjs --src <沙箱bak> --dst <沙箱src/文件> --actor drill --reason "回滚演练A" --change-id DRILL-A --approval <沙箱审批> --apply --journal-dir <沙箱journal> --backup-dir <沙箱backup2>` |');
P('| 预期 | 退出 0；沙箱目标 SHA256 = `cfa429…` / `954777…`；journal 2 行 completed；`node --check` 两文件通过 |');
P('| 失败停止条件 | 任一哈希不符 / `node --check` 失败 / rename 报 EPERM / 沙箱内出现非预期文件 → 立即停止，不迁移到生产 |');
P('| 不执行原因 | 龙娘本轮只授权材料整理；回滚属生产变更 |');
P('');
P('### 8.2 方案 B：撤回终审 6 处死穴批次（`*.bak-before-final-20261202`，12 文件）');
P('');
P('| 项 | 内容 |');
P('|---|---|---|');
P('| 回滚对象 | 清单第 1–12 项（index.js/soul.js/handoff-memo.js/importance-index.js/memory-hub.js/agent-isolation.js/operation-policy.js/learning-memory.js/meme-knowledge.js/package.json/life-memory.js/persona-growth.js） |');
P('| 目标状态 | 生产代码指纹回到 13:19 前的基线集合（各自 .bak 的 SHA256 见第 5 节） |');
P('| 沙箱构造 | `%TEMP%\\rollback-drill-B`；只复制 12 个 .bak 与 12 个当前生产文件；**不复制整个 dsh-home**（避免 700MB 索引与记忆目录） |');
P('| 执行 | 逐文件调用装配器（12 次，各自 changeId `DRILL-B-01…12`），每次先 dry-run 核对计划再 apply |');
P('| 预期 | 12/12 退出 0；12 个沙箱目标哈希 = 清单值；`node --check` 全过；随后在沙箱副本上跑 `t0-full-suite`，期望与基线同集合（757 例 / 745 过 / 12 已知失败） |');
P('| 失败停止条件 | 任一文件哈希不符 / 语法失败 / 测试失败集合与基线不同 / 出现「只回滚了部分文件」的半套状态 → 停止，不迁移 |');
P('| 额外红线 | 两套备份**禁止混用**：A 与 B 的 index.js 基线不同（958610 vs 976526 B），混用会产生不可解释状态 |');
P('| 不执行原因 | 同上；且回滚演练需老大在机器旁确认 |');
P('');
P('## 9. 五个防御性测试：代码与完整结果');
P('');
P('### 9.1 测试执行器 `run-defensive-tests.mjs`（全文）');
P('');
P(fence('js', runner));
P('');
P('### 9.2 结果总表（7 组，全部 PASS）');
P('');
P('| 用例 | 覆盖问题 | 退出码 | 结论 |');
P('|---|---|---|---|');
for (const r of JSON.parse(defTests).results) {
  P(`| ${r.case} | ${r.checks.map((c) => c.desc).slice(0, 2).join('；')}… | ${r.exitCode} | ${r.pass ? 'PASS' : 'FAIL'}（${r.checks.filter((c) => c.ok).length}/${r.checks.length}） |`);
}
P('');
P('### 9.3 逐项判定明细');
P('');
for (const r of JSON.parse(defTests).results) {
  P(`**${r.case}**（退出码 ${r.exitCode}）`);
  P('');
  for (const c of r.checks) P(`- ${c.ok ? '✓' : '✗'} ${c.desc}`);
  P('');
}
P('### 9.4 原始机读结果（`reports/defensive-tests.json` 全文）');
P('');
P(fence('json', defTests));
P('');
P('### 9.5 宽扫脚本 `bypass-scan.mjs`（全文）');
P('');
P(fence('js', scan1));
P('');
P('### 9.6 精筛脚本 `bypass-scan-critical.mjs`（全文）');
P('');
P(fence('js', scan2));
P('');
P('### 9.7 三条红线测试脚本 `redline-tests.ps1`（全文）');
P('');
P(fence('powershell', redline));
P('');
P('## 10. 交付文件清单与 SHA256');
P('');
P('| 文件（repo 相对路径） | 本地字节 | SHA256 |');
P('|---|---|---|');
const files = [
  ['tools/install-artifact.mjs', R + '/tools/install-artifact.mjs'],
  ['tools/install-artifact-v1.mjs', R + '/tools/install-artifact-v1.mjs'],
  ['tools/probe-health.ps1', R + '/tools/probe-health.ps1'],
  ['tools/run-defensive-tests.mjs', R + '/tools/run-defensive-tests.mjs'],
  ['tools/redline-tests.ps1', R + '/tools/redline-tests.ps1'],
  ['tools/bypass-scan.mjs', R + '/tools/bypass-scan.mjs'],
  ['tools/bypass-scan-critical.mjs', R + '/tools/bypass-scan-critical.mjs'],
  ['obs-probe.ps1', R + '/obs-probe.ps1'],
  ['reports/defensive-tests.json', R + '/reports/defensive-tests.json'],
  ['reports/redline-tests.json', R + '/reports/redline-tests.json'],
  ['reports/bypass-scan.json', R + '/reports/bypass-scan.json'],
  ['reports/bypass-scan-critical.json', R + '/reports/bypass-scan-critical.json'],
  ['reports/evidence-env.json', R + '/reports/evidence-env.json'],
  ['reports/bom-evidence.txt', R + '/reports/bom-evidence.txt'],
  ['reports/schtask-dsh-baseline-probe.txt', R + '/reports/schtask-dsh-baseline-probe.txt'],
  ['reports/acl-dsh-home-im-bridge.txt', R + '/reports/acl-dsh-home-im-bridge.txt'],
  ['受控备份清单-20261202.json', R + '/受控备份清单-20261202.json'],
  ['reports/backup-verify.json', R + '/reports/backup-verify.json'],
];
for (const [rel, p] of files) P(`| ${rel} | ${size(p)} | \`${sha(p)}\` |`);
P('');
P('## 11. 待批准项（本轮不执行）');
P('');
P('| 编号 | 事项 | 影响 | 需要谁批 |');
P('|---|---|---|---|');
P('| P-01 | v2 装配器是否转正为唯一生产装配入口 | 改变团队后续装配方式；`--apply` 将强制审批文件 | 龙娘 / DeepSeek |');
P('| P-02 | 是否在生产正式创建 `install-journal\\` 并开始记账 | 首次真实装配会触发探针红线三（届时需把「有日志」纳入正常态） | 龙娘 |');
P('| P-03 | ACL 收紧：移除 `Authenticated Users:(M)`，仅留 Administrators/SYSTEM + 专用账号 | 可硬性阻断绕过；但会影响 DSH 自身写日志/记忆，需先验证服务账号 | 老大（生产变更） |');
P('| P-04 | 把 `persona-growth-diagnostic\\tests` 移出 `dsh-home` | 消除测试写生产树的通道 | 龙娘 |');
P('| P-05 | 两套 .bak 回滚演练（方案 A/B）是否在观察期后授权 | 演练本身不碰生产，但需人在场 | 老大 |');
P('| P-06 | 索引 `installedBy/installedAt` 注入 | 会改生产索引（哈希必变），需先停探针红线或同步改期望哈希 | 龙娘 |');
P('');
P('---');
P('');
P('**红线声明（本轮实际遵守）**：六开关 false 未动；未启动 DSH；未重装索引；未做回滚演练；未修改任何生产文件（settings 与索引指纹见 0.3）。');
P('');
P(`生成时间：${new Date().toISOString()}　生成脚本：\`tools/build-review-md.mjs\`（构建后即本文件）。`);

const out = R + '/独立审查材料-工程规范-20261202.md';
writeFileSync(out, md.join('\n'), 'utf8');
console.log('written', out, md.join('\n').length, 'chars');
