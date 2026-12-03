/**
 * Gemini 终审补证：3 个真实子进程并发写同一个 soul 文件。
 * 断言：恰好 1 个成功、2 个 SOUL_CONFLICT；最终文件是完整 JSON；
 * 最终 text 只能来自唯一赢家；无残留 .tmp.* / .lock。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const DATA = join(ROOT, 'data', 'soul-multiprocess-test');
const CHILD = join(ROOT, 'soul-multiprocess-child.mjs');
const meta = {accountId: 'acct', personaId: 'p1'};
const file = 'soul-' + createHash('sha256').update(JSON.stringify([meta.accountId, meta.personaId])).digest('hex') + '.json';
const pathOf = join(DATA, file);
const oldText = '旧的自述：这条基线用于验证多进程并发写入不会把文件写成半截。';
const eventText = '主人原话：这次只验证并发写入的顺序和完整性，任何子进程都不能覆盖别人的结果。';

function runChild(id, startAt) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [CHILD, DATA, String(startAt), id], {cwd: ROOT, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']});
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('close', code => resolve({id, code, stdout, stderr, pid: child.pid}));
  });
}

test('3 个子进程并发写同一 soul 文件：1 成功、2 冲突、最终完整不互相覆盖', async () => {
  rmSync(DATA, {recursive: true, force: true});
  mkdirSync(DATA, {recursive: true});
  writeFileSync(pathOf, JSON.stringify({
    version: 1, level: 'soul', meta, text: oldText,
    evidence: [{quote: '长期陪伴比一时热闹更重要', sourceIds: ['evt-1']}],
    updatedAt: 1, lastAt: 1, lastFullAt: 1, status: null,
  }, null, 2));

  const startAt = Date.now() + 3000;
  const runs = await Promise.all(['A', 'B', 'C'].map(id => runChild(id, startAt)));
  for (const run of runs) console.log(`CHILD-${run.id} exit=${run.code} pid=${run.pid} stdout=${run.stdout.trim()} stderr=${run.stderr.trim()}`);

  const reports = runs.map(run => {
    const line = run.stdout.trim().split(/\r?\n/).filter(Boolean).at(-1) || '{}';
    return {...JSON.parse(line), exitCode: run.code};
  });
  assert.equal(reports.length, 3, '必须有 3 个子进程报告');
  assert.ok(reports.every(r => r.exitCode === 0), '子进程必须以 0 退出并返回结构化结果');
  assert.equal(new Set(reports.map(r => r.pid)).size, 3, '必须是 3 个不同 PID');
  assert.equal(reports.filter(r => r.ok === true).length, 1, '只允许 1 个写入成功');
  assert.equal(reports.filter(r => r.ok === false && r.code === 'SOUL_CONFLICT').length, 2, '另外 2 个必须明确 SOUL_CONFLICT');

  const winner = reports.find(r => r.ok === true);
  const final = JSON.parse(readFileSync(pathOf, 'utf8'));
  assert.equal(final.text, winner.text, '最终 text 必须来自唯一赢家，不能被后写者覆盖');
  assert.equal(final.status?.state, 'completed', '最终状态必须是 completed');
  assert.match(final.text, /并发写入 [ABC]/, '最终 text 必须是三个候选之一');
  assert.equal(readdirSync(DATA).filter(name => name.includes('.tmp.') || name.endsWith('.lock')).length, 0, '不得残留临时文件或锁文件');

  const indexSource = readFileSync(join(ROOT, 'src', 'index.js'), 'utf8');
  const soulSource = readFileSync(join(ROOT, 'src', 'soul.js'), 'utf8');
  assert.match(indexSource, /const temp = `\$\{file\}\.tmp\.\$\{process\.pid\}\.\$\{Date\.now\(\)\}\.\$\{randomUUID\(\)\}`/, 'index.js 必须使用唯一临时文件名');
  assert.match(indexSource, /function withFileLock/, 'index.js 必须有跨进程写锁');
  assert.match(soulSource, /SOUL_CONFLICT/, 'soul.js 必须有 mtime 冲突错误');
});
