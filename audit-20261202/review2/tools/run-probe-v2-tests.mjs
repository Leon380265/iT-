#!/usr/bin/env node
/**
 * run-probe-v2-tests.mjs —— 探针 v2「合法装配 vs 非法篡改」离线测试
 * 沙箱：D:\iT\audit-archive-20261202\.probe-tests\<case>
 * 不触碰生产，不创建生产 journal。
 */
import {spawnSync} from 'node:child_process';
import {readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, appendFileSync, copyFileSync, readdirSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {createHash, generateKeyPairSync} from 'node:crypto';

const R = 'D:/iT/audit-archive-20261202';
const PROBE = R + '/obs-probe-v2.ps1';
const INST = R + '/tools/install-artifact-v3.mjs';
const ISSUE = R + '/tools/issue-approval.mjs';
const CONFIRM = R + '/tools/confirm-baseline.ps1';
const KEY = R + '/keys/longniang-ed25519.pem';
const TRUST = R + '/keys/trusted-approvers.json';
const ROOT = R + '/.probe-tests';
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const clean = (s) => s.replace(/\uFEFF/g, '');
const results = [];

function ps(script, args) {
  const r = spawnSync('C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, ...args], {encoding: 'utf8', timeout: 30000});
  return {code: r.status, out: r.stdout || '', err: r.stderr || ''};
}
function nodeRun(script, args, env = {}) {
  const r = spawnSync(process.execPath, [script, ...args], {encoding: 'utf8', env: {...process.env, ...env}, timeout: 30000});
  return {code: r.status, out: (r.stdout || '').trim(), err: (r.stderr || '').trim()};
}
function caseDir(n) { const p = join(ROOT, n); rmSync(p, {recursive: true, force: true}); mkdirSync(p, {recursive: true}); return p; }
function seedBase(d, {sameIndex = true, pad = false} = {}) {
  const base = join(d, 'base'); mkdirSync(base, {recursive: true});
  if (pad) {
    const doc = JSON.parse(readFileSync('D:/iT/dsh-home/im-bridge/importance-index.json', 'utf8'));
    doc._probeTestPad = 'x';
    writeFileSync(join(base, 'importance-index.json'), JSON.stringify(doc), 'utf8');
  } else {
    copyFileSync('D:/iT/dsh-home/im-bridge/importance-index.json', join(base, 'importance-index.json'));
  }
  writeFileSync(join(base, 'settings.json'), JSON.stringify({agentIsolation: {enabled: false}, handoffMemo: {enabled: false}, soulDistill: {enabled: false}, memory: {importanceIndex: false, importanceFilter: false}, reliability: {unhandledGuard: false}}), 'utf8');
  return base;
}
function probe(d, {base, journal, obs, baseline}) {
  const r = ps(PROBE, ['-Tag', 't', '-Base', base, '-OutDir', obs, '-JournalDir', journal, '-TrustStore', TRUST, '-BaselineFile', baseline]);
  const f = existsSync(obs) ? readdirSync(obs).filter((x) => x.startsWith('probe-t-') && x.endsWith('.json')).sort().pop() : null;
  const snap = f ? JSON.parse(clean(readFileSync(join(obs, f), 'utf8'))) : {alerts: ['no snapshot'], actions: []};
  return {code: r.code, snap};
}
function record(name, checks, extra = {}) {
  const pass = checks.every((c) => c.ok);
  results.push({case: name, pass, checks, ...extra});
  console.log(`[${pass ? 'PASS' : 'FAIL'}] ${name}`);
  checks.forEach((c) => console.log(`   ${c.ok ? '✓' : '✗'} ${c.desc}`));
}

// P0 未变化：不误报
{
  const d = caseDir('p0-unchanged');
  const base = seedBase(d);
  const r = probe(d, {base, journal: join(d, 'journal'), obs: join(d, 'obs'), baseline: join(d, 'obs', 'baseline-approved.json')});
  record('P0 索引未变化 → 0 告警', [
    {desc: 'alerts 为空', ok: (r.snap.alerts || []).length === 0},
    {desc: 'changed=false', ok: r.snap.importanceIndex.changed === false},
  ], {alerts: r.snap.alerts});
}
// P1 变化但无 journal：非法
{
  const d = caseDir('p1-changed-no-journal');
  const base = seedBase(d, {pad: true});
  const r = probe(d, {base, journal: join(d, 'journal'), obs: join(d, 'obs'), baseline: join(d, 'obs', 'baseline-approved.json')});
  record('P1 索引变化 + 无装配记录 → 非法篡改告警', [
    {desc: '有 1 条 ALERT', ok: (r.snap.alerts || []).some((a) => /无有效签名审批|非法篡改/.test(a))},
    {desc: '不出现 authorized', ok: !(r.snap.importanceIndex.approval && r.snap.importanceIndex.approval.authorized)},
  ], {alerts: r.snap.alerts});
}
// P2 变化 + 合法签名装配：授权，但基线待确认
let p2;
{
  const d = caseDir('p2-authorized');
  const base = seedBase(d);
  const src = join(d, 'index-src.json');
  const doc = JSON.parse(readFileSync(join(base, 'importance-index.json'), 'utf8'));
  doc._probeTestPad = 'pad-for-authorized';
  writeFileSync(src, JSON.stringify(doc), 'utf8');
  const dst = join(base, 'importance-index.json');
  const ap = join(d, 'approval.json');
  const ir = nodeRun(ISSUE, ['--key', KEY, '--key-id', 'longniang-2026-12', '--change-id', 'P2', '--dst', dst, '--src', src, '--reason', '探针测试合法装配', '--approved-by', 'LongNiang', '--out', ap]);
  const inst = nodeRun(INST, ['--src', src, '--dst', dst, '--actor', 'doubao', '--reason', '探针测试合法装配', '--change-id', 'P2', '--approval', ap, '--trust-store', TRUST, '--journal-dir', join(d, 'journal'), '--backup-dir', join(d, 'backup'), '--tag', 'p2', '--apply']);
  const r = probe(d, {base, journal: join(d, 'journal'), obs: join(d, 'obs'), baseline: join(d, 'obs', 'baseline-approved.json')});
  p2 = {d, base, r, inst};
  record('P2 变化 + 合法签名装配 → 授权，基线待确认', [
    {desc: '装配器退出 0', ok: inst.code === 0},
    {desc: '状态 authorized', ok: r.snap.importanceIndex.approval && r.snap.importanceIndex.approval.state === 'authorized'},
    {desc: '无 ALERT', ok: (r.snap.alerts || []).length === 0},
    {desc: '有 ACTION 提示确认基线', ok: (r.snap.actions || []).some((a) => /confirm-baseline/.test(a))},
  ], {alerts: r.snap.alerts, actions: r.snap.actions});
}
// P3 基线确认后：安静
{
  const r0 = p2.r;
  const actual = r0.snap.importanceIndex.sha256;
  const cf = ps(CONFIRM, ['-ExpectedSha', actual, '-ConfirmedBy', 'LongNiang', '-IndexPath', join(p2.base, 'importance-index.json'), '-BaselineFile', join(p2.d, 'obs', 'baseline-approved.json'), '-JournalDir', join(p2.d, 'journal'), '-TrustStore', TRUST]);
  const r = probe(p2.d, {base: p2.base, journal: join(p2.d, 'journal'), obs: join(p2.d, 'obs'), baseline: join(p2.d, 'obs', 'baseline-approved.json')});
  record('P3 人工确认基线后 → 0 告警 + INFO', [
    {desc: 'confirm 退出 0', ok: cf.code === 0},
    {desc: 'baselineConfirmed=true', ok: r.snap.importanceIndex.approval.baselineConfirmed === true},
    {desc: 'alerts 为空', ok: (r.snap.alerts || []).length === 0},
    {desc: '有 INFO 合法装配记录', ok: (r.snap.actions || []).some((a) => /INFO/.test(a))},
  ], {alerts: r.snap.alerts, actions: r.snap.actions, actual, cfCode: cf.code, cfOut: (cf.out || '').slice(0, 300), cfErr: (cf.err || '').slice(0, 300)});
  // 反向：确认脚本对错误 sha 必须拒绝
  const bad = ps(CONFIRM, ['-ExpectedSha', 'deadbeef'.repeat(8), '-ConfirmedBy', 'x', '-IndexPath', join(p2.base, 'importance-index.json'), '-BaselineFile', join(p2.d, 'obs', 'b2.json'), '-JournalDir', join(p2.d, 'journal'), '-TrustStore', TRUST]);
  record('P3b 基线确认 sha 不符 → 拒绝', [{desc: '退出 3', ok: bad.code === 3}], {});
}
// P4 伪造审批记录（签名不匹配）
{
  const d = caseDir('p4-forged');
  const base = seedBase(d, {pad: true});
  const idx = join(base, 'importance-index.json');
  const cur = sha(idx);
  const journal = join(d, 'journal'); mkdirSync(join(journal, 'approvals'), {recursive: true});
  const {privateKey} = generateKeyPairSync('ed25519');
  writeFileSync(join(d, 'rogue.pem'), privateKey.export({type: 'pkcs8', format: 'pem'}));
  const srcTmp = join(d, 'src.json'); writeFileSync(srcTmp, readFileSync(idx));
  const ap = join(d, 'ap.json');
  nodeRun(ISSUE, ['--key', join(d, 'rogue.pem'), '--key-id', 'longniang-2026-12', '--change-id', 'P4', '--dst', idx, '--src', srcTmp, '--reason', '伪造', '--approved-by', 'LongNiang', '--out', ap]);
  copyFileSync(ap, join(journal, 'approvals', JSON.parse(readFileSync(ap, 'utf8')).payload.approvalId + '.json'));
  const apDoc = JSON.parse(readFileSync(ap, 'utf8')).payload;
  appendFileSync(join(journal, 'install-2026-12-02.jsonl'), JSON.stringify({kind: 'install', id: 'x', changeId: 'P4', approvalId: apDoc.approvalId, status: 'completed', verified: true, appliedAt: new Date().toISOString(), target: {dst: idx}, srcSha256: apDoc.srcSha256, reason: '伪造', dstSha256After: cur}) + '\n', 'utf8');
  const r = probe(d, {base, journal, obs: join(d, 'obs'), baseline: join(d, 'obs', 'baseline-approved.json')});
  record('P4 伪造签名 journal → 非法', [
    {desc: '有 ALERT 无有效签名审批', ok: (r.snap.alerts || []).some((a) => /无有效签名审批|非法/.test(a))},
    {desc: 'approval.authorized=false', ok: !(r.snap.importanceIndex.approval && r.snap.importanceIndex.approval.authorized)},
  ], {alerts: r.snap.alerts});
}
// P5 journal 损坏 → fail-closed
{
  const d = caseDir('p5-corrupt');
  const base = seedBase(d, {pad: true});
  const journal = join(d, 'journal'); mkdirSync(journal, {recursive: true});
  appendFileSync(join(journal, 'install-2026-12-02.jsonl'), '{"broken":\n', 'utf8');
  const r = probe(d, {base, journal, obs: join(d, 'obs'), baseline: join(d, 'obs', 'baseline-approved.json')});
  record('P5 journal 损坏 → fail-closed 告警', [
    {desc: '有 ALERT 含 fail-closed', ok: (r.snap.alerts || []).some((a) => /fail-closed/.test(a))},
    {desc: 'state=corrupt', ok: r.snap.importanceIndex.approval && r.snap.importanceIndex.approval.state === 'corrupt'},
  ], {alerts: r.snap.alerts});
}

mkdirSync(R + '/reports', {recursive: true});
const summary = {generatedAt: new Date().toISOString(), total: results.length, passed: results.filter((x) => x.pass).length, failed: results.filter((x) => !x.pass).length, results};
writeFileSync(R + '/reports/probe-v2-tests.json', JSON.stringify(summary, null, 2), 'utf8');
console.log(`\n合计 ${summary.total} 组，通过 ${summary.passed}，失败 ${summary.failed}`);
process.exit(summary.failed === 0 ? 0 : 1);
