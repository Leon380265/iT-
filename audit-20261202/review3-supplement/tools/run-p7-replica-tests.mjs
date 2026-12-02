#!/usr/bin/env node
/**
 * run-p7-replica-tests.mjs —— P7 外部独立审计副本模拟测试
 * 仅操作本目录 sandbox，不触碰生产 journal。
 *
 * 覆盖：
 *   T0 初始镜像一致
 *   T1 本地 journal 被删 → 不一致（LOCAL_FILE_MISSING）
 *   T2 本地台账被删 → 不一致（LOCAL_FILE_MISSING）
 *   T3 历史回滚（本地 journal 截断） → 不一致（RECORD_COUNT_MISMATCH / FILE_SHA_MISMATCH）
 *   T4 外部副本目录不可用 → verify 退 70（fail-closed）
 *   T5 外部副本不可用时 append → 退 70，且本地 journal 不新增记录（先外部后本地）
 *   T6 manifest 锚点被改 → 告警（MANIFEST_ANCHOR_MISMATCH）
 */
import {spawnSync} from 'node:child_process';
import {readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, renameSync, appendFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const CLI = join(HERE, 'audit-replica.mjs');
const ROOT = join(HERE, '.p7-tests');
const results = [];

function run(args) {
  const r = spawnSync(process.execPath, [CLI, ...args], {encoding: 'utf8', timeout: 30000});
  return {code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim()};
}
function caseDir(name) { const d = join(ROOT, name); rmSync(d, {recursive: true, force: true}); mkdirSync(d, {recursive: true}); return d; }
function seedJournal(jdir, records) {
  mkdirSync(jdir, {recursive: true});
  const lines = records.map((r) => JSON.stringify(r)).join('\n') + '\n';
  writeFileSync(join(jdir, 'install-2026-12-02.jsonl'), lines, 'utf8');
  writeFileSync(join(jdir, 'approval-ledger.jsonl'), JSON.stringify({approvalId: 'AP-TEST-1', changeId: 'P7-T', usedAt: '2026-12-02T07:00:00.000Z'}) + '\n', 'utf8');
}
function record(name, checks, extra = {}) {
  const pass = checks.every((c) => c.ok);
  results.push({case: name, pass, checks, ...extra});
  console.log(`[${pass ? 'PASS' : 'FAIL'}] ${name}`);
  checks.forEach((c) => console.log(`   ${c.ok ? '✓' : '✗'} ${c.desc}`));
}

// T0
{
  const d = caseDir('t0-healthy'); const j = join(d, 'journal'); const rdir = join(d, 'replica');
  seedJournal(j, [
    {kind: 'install', changeId: 'P7-T', status: 'pending', id: 'i1'},
    {kind: 'install', changeId: 'P7-T', status: 'completed', id: 'i2', verified: true},
  ]);
  const init = run(['init', '--journal-dir', j, '--replica-dir', rdir]);
  const v = run(['verify', '--journal-dir', j, '--replica-dir', rdir, '--json']);
  record('T0 初始镜像一致', [
    {desc: 'init 退 0', ok: init.code === 0},
    {desc: 'verify 退 0', ok: v.code === 0},
    {desc: 'verify ok=true', ok: (() => { try { return JSON.parse(v.out).ok === true; } catch { return false; } })()},
  ], {initCode: init.code, verifyCode: v.code});
}

// T1 本地 journal 被删
{
  const d = caseDir('t1-local-journal-deleted'); const j = join(d, 'journal'); const rdir = join(d, 'replica');
  seedJournal(j, [{kind: 'install', changeId: 'P7-T', status: 'pending', id: 'i1'}]);
  run(['init', '--journal-dir', j, '--replica-dir', rdir]);
  rmSync(join(j, 'install-2026-12-02.jsonl'), {force: true});
  const v = run(['verify', '--journal-dir', j, '--replica-dir', rdir, '--json']);
  const doc = JSON.parse(v.out);
  record('T1 本地 journal 被删', [
    {desc: 'verify 退 2（告警）', ok: v.code === 2},
    {desc: '原因含 LOCAL_FILE_MISSING', ok: doc.reasons.some((x) => x.code === 'LOCAL_FILE_MISSING')},
  ], {verifyCode: v.code, reasons: doc.reasons.map((x) => x.code)});
}

// T2 本地台账被删
{
  const d = caseDir('t2-local-ledger-deleted'); const j = join(d, 'journal'); const rdir = join(d, 'replica');
  seedJournal(j, [{kind: 'install', changeId: 'P7-T', status: 'completed', id: 'i1', verified: true}]);
  run(['init', '--journal-dir', j, '--replica-dir', rdir]);
  rmSync(join(j, 'approval-ledger.jsonl'), {force: true});
  const v = run(['verify', '--journal-dir', j, '--replica-dir', rdir, '--json']);
  const doc = JSON.parse(v.out);
  record('T2 本地台账被删', [
    {desc: 'verify 退 2（告警）', ok: v.code === 2},
    {desc: '原因含 LOCAL_FILE_MISSING（ledger）', ok: doc.reasons.some((x) => x.code === 'LOCAL_FILE_MISSING' && x.file === 'approval-ledger.jsonl')},
  ], {verifyCode: v.code, reasons: doc.reasons.map((x) => x.code)});
}

// T3 历史回滚：本地 journal 截断为 1 行，manifest 仍记 2 行
{
  const d = caseDir('t3-history-rollback'); const j = join(d, 'journal'); const rdir = join(d, 'replica');
  seedJournal(j, [
    {kind: 'install', changeId: 'P7-T', status: 'pending', id: 'i1'},
    {kind: 'install', changeId: 'P7-T', status: 'completed', id: 'i2', verified: true},
  ]);
  run(['init', '--journal-dir', j, '--replica-dir', rdir]);
  const text = readFileSync(join(j, 'install-2026-12-02.jsonl'), 'utf8').split('\n').filter(Boolean).slice(0, 1).join('\n') + '\n';
  writeFileSync(join(j, 'install-2026-12-02.jsonl'), text, 'utf8');
  const v = run(['verify', '--journal-dir', j, '--replica-dir', rdir, '--json']);
  const doc = JSON.parse(v.out);
  record('T3 历史回滚（本地截断）', [
    {desc: 'verify 退 2（告警）', ok: v.code === 2},
    {desc: '原因含 RECORD_COUNT_MISMATCH', ok: doc.reasons.some((x) => x.code === 'RECORD_COUNT_MISMATCH')},
    {desc: '原因含 FILE_SHA_MISMATCH', ok: doc.reasons.some((x) => x.code === 'FILE_SHA_MISMATCH')},
  ], {verifyCode: v.code, reasons: doc.reasons.map((x) => x.code)});
}

// T4 外部副本目录不可用
{
  const d = caseDir('t4-replica-unavailable'); const j = join(d, 'journal'); const rdir = join(d, 'replica');
  seedJournal(j, [{kind: 'install', changeId: 'P7-T', status: 'pending', id: 'i1'}]);
  run(['init', '--journal-dir', j, '--replica-dir', rdir]);
  renameSync(rdir, rdir + '-offline');
  const v = run(['verify', '--journal-dir', j, '--replica-dir', rdir, '--json']);
  const doc = JSON.parse(v.out);
  record('T4 外部副本不可用', [
    {desc: 'verify 退 70（fail-closed）', ok: v.code === 70},
    {desc: 'failClosed=true', ok: doc.failClosed === true},
    {desc: '原因含 外部副本不可用', ok: /外部副本不可用/.test(doc.reason || '')},
  ], {verifyCode: v.code, reason: doc.reason});
}

// T5 外部副本不可用时 append 必须拒绝本地追加
{
  const d = caseDir('t5-append-failclosed'); const j = join(d, 'journal'); const rdir = join(d, 'replica');
  seedJournal(j, [{kind: 'install', changeId: 'P7-T', status: 'pending', id: 'i1'}]);
  const before = readFileSync(join(j, 'install-2026-12-02.jsonl'), 'utf8');
  run(['init', '--journal-dir', j, '--replica-dir', rdir]);
  renameSync(rdir, rdir + '-offline');
  const a = run(['append', '--journal-dir', j, '--replica-dir', rdir, '--record', JSON.stringify({kind: 'install', changeId: 'P7-T', status: 'completed', id: 'i3', verified: true})]);
  const after = readFileSync(join(j, 'install-2026-12-02.jsonl'), 'utf8');
  record('T5 外部副本不可用时 append 拒绝本地追加', [
    {desc: 'append 退 70（fail-closed）', ok: a.code === 70},
    {desc: '本地 journal 未新增记录', ok: after === before},
  ], {appendCode: a.code});
}

// T6 manifest 锚点被改
{
  const d = caseDir('t6-anchor-tamper'); const j = join(d, 'journal'); const rdir = join(d, 'replica');
  seedJournal(j, [{kind: 'install', changeId: 'P7-T', status: 'pending', id: 'i1'}]);
  run(['init', '--journal-dir', j, '--replica-dir', rdir]);
  const anchor = JSON.parse(readFileSync(join(rdir, 'manifest.anchor.json'), 'utf8'));
  anchor.manifestSha256 = 'deadbeef'.repeat(8);
  writeFileSync(join(rdir, 'manifest.anchor.json'), JSON.stringify(anchor, null, 2), 'utf8');
  const v = run(['verify', '--journal-dir', j, '--replica-dir', rdir, '--json']);
  const doc = JSON.parse(v.out);
  record('T6 manifest 锚点被改', [
    {desc: 'verify 退 2（告警）', ok: v.code === 2},
    {desc: '原因含 MANIFEST_ANCHOR_MISMATCH', ok: doc.reasons.some((x) => x.code === 'MANIFEST_ANCHOR_MISMATCH')},
  ], {verifyCode: v.code, reasons: doc.reasons.map((x) => x.code)});
}

mkdirSync(ROOT, {recursive: true});
const passed = results.filter((r) => r.pass).length;
const report = {generatedAt: new Date().toISOString(), total: results.length, passed, failed: results.length - passed, results};
writeFileSync(join(HERE, 'p7-replica-tests.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
console.log(`\n合计 ${results.length} 组，通过 ${passed}，失败 ${results.length - passed}`);
process.exit(passed === results.length ? 0 : 1);
