import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const src = fs.readFileSync(path.join(ROOT, 'source', 'index.js'), 'utf8').split(/\r?\n/);
const rows = [];
for (let i = 0; i < src.length; i += 1) {
  const line = src[i];
  if (!/isOwner/.test(line)) continue;
  let kind = 'read';
  if (/chat\.isOwner=(?!=)/.test(line)) kind = 'authoritative-assignment';
  else if (/chat\.isOwner\s*=(?!=)/.test(line)) kind = 'assignment';
  else if (/isOwner\s*:/.test(line)) kind = 'object-literal';
  rows.push({line: i + 1, kind, code: line.trim()});
}
const csv = ['line,kind,code', ...rows.map(r => `${r.line},${r.kind},"${r.code.replace(/"/g, '""')}"`)].join('\n');
fs.writeFileSync(path.join(ROOT, 'evidence', 'isOwner-sites.csv'), csv + '\n');
console.log(JSON.stringify({count: rows.length, output: path.join(ROOT, 'evidence', 'isOwner-sites.csv')}, null, 2));
