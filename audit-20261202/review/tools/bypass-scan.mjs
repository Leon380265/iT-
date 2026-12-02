#!/usr/bin/env node
/**
 * bypass-scan.mjs —— 「绕过装配器直接写生产」静态排查
 * 扫描 D:\iT、D:\WorkBuddy 下全部 .js/.mjs/.cjs/.ps1/.cmd/.bat，
 * 找出「同时出现 dsh-home 路径 且 出现写文件 API」的文件，逐条列出命中行。
 * 只读：不修改任何文件。输出 reports/bypass-scan.json
 */
import {readdirSync, statSync, readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {join, extname} from 'node:path';

const ROOTS = ['D:/iT', 'D:/WorkBuddy'];
const SKIP = new Set(['node_modules', '.git', 'audit-archive-20261202', 'dist', 'build', '.cache']);
const EXTS = new Set(['.js', '.mjs', '.cjs', '.ps1', '.cmd', '.bat']);
const WRITE_RE = /(writeFileSync|appendFileSync|copyFileSync|renameSync|createWriteStream|writeSync|Set-Content|Add-Content|Out-File|Copy-Item|Move-Item|\[IO\.File\]::WriteAll|fs\.write|fs\.promises\.write|fs\.copy|fs\.rename)/;
const PROD_RE = /(dsh-home|dsh-im-bridge)/i;

const hits = [];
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
    if (!PROD_RE.test(text) || !WRITE_RE.test(text)) continue;
    const lines = text.split('\n');
    const ev = [];
    lines.forEach((l, i) => {
      if (PROD_RE.test(l) || WRITE_RE.test(l)) ev.push({line: i + 1, text: l.trim().slice(0, 180), kind: PROD_RE.test(l) ? 'prod-path' : 'write-api'});
    });
    hits.push({file: p.replace(/\\\\/g, '/'), prodPathLines: ev.filter((x) => x.kind === 'prod-path').length, writeLines: ev.filter((x) => x.kind === 'write-api').length, sample: ev.slice(0, 12)});
  }
}
for (const r of ROOTS) walk(r);
mkdirSync('D:/iT/audit-archive-20261202/reports', {recursive: true});
const out = {generatedAt: new Date().toISOString(), roots: ROOTS, scannedFiles: scanned, candidateFiles: hits.length, hits};
writeFileSync('D:/iT/audit-archive-20261202/reports/bypass-scan.json', JSON.stringify(out, null, 2));
console.log(`scanned=${scanned} candidates=${hits.length}`);
for (const h of hits) console.log(`- ${h.file}  [prodPath:${h.prodPathLines} write:${h.writeLines}]`);
