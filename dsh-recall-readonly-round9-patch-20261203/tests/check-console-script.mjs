import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(root, 'console.html'), 'utf8');
const blocks = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(m => m[1]).filter(Boolean);
let total = 0;
for (const [i, code] of blocks.entries()) {
  try { new vm.Script(code, { filename: `console-script-${i}.js` }); }
  catch (e) { console.error(`script ${i} syntax error: ${e.message}`); process.exitCode = 1; }
  total += code.length;
}
console.log(JSON.stringify({ scripts: blocks.length, chars: total, ok: process.exitCode !== 1 }));
