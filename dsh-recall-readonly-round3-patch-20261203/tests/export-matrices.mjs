import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests', 'results.json'), 'utf8'));
const rows = data.results;
const q = v => '"' + String(v).replaceAll('"', '""') + '"';
function write(name, subset) {
  const header = 'case_id,scenario,expected,actual,result,evidence';
  const lines = [header, ...subset.map(r => [r.id, r.name, r.expected, r.actual, r.pass ? 'PASS' : 'FAIL', r.note ? 'see results.json' : 'tests/results.json'].map(q).join(','))];
  fs.writeFileSync(path.join(ROOT, name), lines.join('\n'), 'utf8');
  console.log(name, subset.length, subset.filter(x => x.pass).length);
}
write('R6_AUTH_TEST_MATRIX.csv', rows.filter(r => r.group === 'R6_AUTH'));
write('R6_MEMORY_HUB_TEST_MATRIX.csv', rows.filter(r => r.group === 'R6_MEMORY'));
write('R7_OUTFIT_TEST_MATRIX.csv', rows.filter(r => r.group === 'R7'));
write('REGRESSION_TEST_MATRIX.csv', rows.filter(r => r.group === 'REGRESSION'));
