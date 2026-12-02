#!/usr/bin/env node
/**
 * scan-writers.mjs —— 找出「仍会向生产树写文件」的脚本（只读扫描）
 * 判定：脚本里出现生产路径字面量或指向生产树的变量，且出现写 API；再按目录归类：
 *   production-runtime  生产自身（D:\iT\dsh-im-bridge 根下的运行代码/测试，运行时写日志/记忆）
 *   test-writes-prod    测试脚本（在 tests/ 或 test/ 下，却指向生产树）
 *   backup-tool         备份工具（只生成 .bak）
 *   external-writer     审计/诊断/外部工具
 * 输出 reports/prod-writers.json
 */
import {readdirSync, statSync, readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {join, extname} from 'node:path';

const ROOTS = ['D:/iT', 'D:/WorkBuddy'];
const SKIP = new Set(['node_modules', '.git', 'backup', '_backup', 'dsh-cache', '_up_tmp', 'r2.6-real-env-sandbox', 'r2.6-rev2-upload-20261202', 'audit-archive-20261202']);
const EXTS = new Set(['.js', '.mjs', '.cjs', '.ps1']);
const WRITE_RE = /(writeFileSync|appendFileSync|copyFileSync|renameSync|cpSync|rmSync|unlinkSync|mkdirSync|createWriteStream|Set-Content|Add-Content|Out-File|Copy-Item|Move-Item|Remove-Item|\[IO\.File\]::WriteAll)/;
const PROD_RE = /(D:\\iT\\dsh-im-bridge|D:\/iT\/dsh-im-bridge|D:\\iT\\dsh-home\\im-bridge|D:\/iT\/dsh-home\/im-bridge|dsh-im-bridge|dsh-home)/i;

const rows = [];
let scanned = 0;
function walk(dir) {
  let ents;
  try { ents = readdirSync(dir, {withFileTypes: true}); } catch { return; }
  for (const e of ents) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(p); continue; }
    if (!EXTS.has(extname(e.name).toLowerCase())) continue;
    scanned++;
    let text;
    try { if (statSync(p).size > 6 * 1024 * 1024) continue; text = readFileSync(p, 'utf8'); } catch { continue; }
    if (!PROD_RE.test(text) || !WRITE_RE.test(text)) continue;
    const lines = text.split('\n');
    const ev = [];
    lines.forEach((l, i) => {
      if (PROD_RE.test(l) && WRITE_RE.test(l)) ev.push({line: i + 1, text: l.trim().slice(0, 170), both: true});
      else if (PROD_RE.test(l)) ev.push({line: i + 1, text: l.trim().slice(0, 170), path: true});
      else if (WRITE_RE.test(l)) ev.push({line: i + 1, text: l.trim().slice(0, 170), write: true});
    });
    const bothLines = ev.filter((x) => x.both);
    let cls = 'external-writer';
    if (/D:\/iT\/dsh-im-bridge\/(?!persona-growth-diagnostic)/i.test(p.replace(/\\/g, '/')) && !/\/test\//i.test(p)) cls = 'production-runtime';
    if (/\/tests?\//i.test(p.replace(/\\/g, '/')) && /dsh-home|dsh-im-bridge/.test(text)) cls = 'test-writes-prod';
    if (/(backup|\.bak)/i.test(p) && !/\/tests?\//i.test(p)) cls = 'backup-tool';
    rows.push({file: p.replace(/\\/g, '/'), cls, prodLines: ev.filter((x) => x.path || x.both).length, writeLines: ev.filter((x) => x.write || x.both).length, direct: bothLines.length, sample: ev.slice(0, 10)});
  }
}
for (const r of ROOTS) walk(r);
const sorted = rows.sort((a, b) => (b.cls === 'test-writes-prod') - (a.cls === 'test-writes-prod') || b.direct - a.direct);
mkdirSync('D:/iT/audit-archive-20261202/reports', {recursive: true});
writeFileSync('D:/iT/audit-archive-20261202/reports/prod-writers.json', JSON.stringify({generatedAt: new Date().toISOString(), scannedFiles: scanned, candidates: sorted.length, byClass: sorted.reduce((m, x) => (m[x.cls] = (m[x.cls] || 0) + 1, m), {}), rows: sorted}, null, 2), 'utf8');
console.log('scanned', scanned, 'candidates', sorted.length);
for (const x of sorted.filter((y) => y.cls === 'test-writes-prod' || y.direct > 0)) console.log(`- [${x.cls}] ${x.file}  direct=${x.direct} prod=${x.prodLines} write=${x.writeLines}`);
