#!/usr/bin/env node
/**
 * bypass-scan-critical.mjs —— 精筛：谁有能力写「关键生产文件」
 * 关键目标：importance-index.json / settings.json / memory-hub.js
 * 判定：文件里出现目标文件名，且 ±6 行内出现写 API → 记为候选写点
 * 只读扫描，输出 reports/bypass-scan-critical.json
 */
import {readdirSync, statSync, readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {join, extname} from 'node:path';

const ROOTS = ['D:/iT', 'D:/WorkBuddy'];
const SKIP = new Set(['node_modules', '.git', 'audit-archive-20261202', 'backup', '_backup', 'dist', 'build', '.cache', 'dsh-cache', '_up_tmp', 'r2.6-real-env-sandbox', 'r2.6-rev2-upload-20261202']);
const EXTS = new Set(['.js', '.mjs', '.cjs', '.ps1', '.cmd', '.bat']);
const TARGETS = [
  {name: 'importance-index.json', re: /importance-index\.json/},
  {name: 'settings.json', re: /settings\.json/},
  {name: 'memory-hub.js', re: /memory-hub\.js/},
];
const WRITE_RE = /(writeFileSync|appendFileSync|copyFileSync|renameSync|createWriteStream|writeSync|Set-Content|Add-Content|Out-File|Copy-Item|Move-Item|\[IO\.File\]::WriteAll|fs\.write)/;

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
    try { if (statSync(p).size > 8 * 1024 * 1024) continue; text = readFileSync(p, 'utf8'); } catch { continue; }
    const lines = text.split('\n');
    for (const t of TARGETS) {
      lines.forEach((l, i) => {
        if (!t.re.test(l)) return;
        let near = false;
        for (let k = Math.max(0, i - 6); k <= Math.min(lines.length - 1, i + 6); k++) {
          if (WRITE_RE.test(lines[k])) { near = true; break; }
        }
        rows.push({target: t.name, file: p.replace(/\\\\/g, '/'), line: i + 1, writeNearby: near, text: l.trim().slice(0, 200)});
      });
    }
  }
}
for (const r of ROOTS) walk(r);
const prodTree = (f) => /D:\/iT\/dsh-im-bridge\//i.test(f) && !/persona-growth-diagnostic/i.test(f);
const grouped = rows.filter((x) => x.writeNearby).map((x) => ({...x, insideProductionTree: prodTree(x.file)}));
mkdirSync('D:/iT/audit-archive-20261202/reports', {recursive: true});
writeFileSync('D:/iT/audit-archive-20261202/reports/bypass-scan-critical.json',
  JSON.stringify({generatedAt: new Date().toISOString(), scannedFiles: scanned, mentions: rows.length, writeNearby: grouped.length, rows: grouped}, null, 2));
console.log(`scanned=${scanned} mentions=${rows.length} writeNearby=${grouped.length}`);
for (const r of grouped) console.log(`- [${r.target}] ${r.file}:${r.line} ${r.insideProductionTree ? '(生产树内)' : '(生产树外!)'}`);
