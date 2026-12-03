import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const summary = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'results.json'), 'utf8'));
const quote = value => '"' + String(value ?? '').replaceAll('"', '""') + '"';
const header = ['id', 'name', 'kind', 'result', 'detail'];
function writeCsv(name, rows) {
  const csv = [header, ...rows.map(row => [row.id, row.name, row.kind, row.pass ? 'PASS' : 'FAIL', row.detail].map(quote).join(','))].join('\n') + '\n';
  fs.writeFileSync(path.join(root, name), csv, 'utf8');
}
writeCsv('R6_FRONTEND_TEST_MATRIX.csv', summary.results.filter(r => r.suite === 'R6_frontend'));
writeCsv('R7_OUTFIT_TEST_MATRIX.csv', summary.results.filter(r => r.suite === 'R7_outfit'));
writeCsv('R7_SCHEDULE_SOURCE_MATRIX.csv', summary.results.filter(r => r.suite === 'R7_schedule_provenance'));
writeCsv('REGRESSION_TEST_MATRIX.csv', summary.results.filter(r => r.suite === 'regression'));
writeCsv('TEST_CASE_MATRIX.csv', summary.results);
console.log(JSON.stringify({
  r6: summary.results.filter(r => r.suite === 'R6_frontend').length,
  r7: summary.results.filter(r => r.suite === 'R7_outfit').length,
  regression: summary.results.filter(r => r.suite === 'regression').length,
  total: summary.results.length
}, null, 2));
