/**
 * 整改负向测试 3/4：环境隔离胶布（DSH_HOME / 配置）。
 * - 不带 DSH_HOME 启动沙盒入口 → 秒退、exit 2、绝不监听端口。
 * - DSH_HOME 指向生产 → 秒退 exit 2。
 * - 端口冲突 → fatal。
 * - cordis.patch.yml 用对象化编辑生成，缩进结构完好、dataDir 指向沙盒。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync, existsSync} from 'node:fs';
import {parseYaml} from './yaml-object-editor.mjs';
import {assertSandboxEnvironment} from './sandbox-guard.mjs';

const ROOT = 'D:/iT/dsh-test-lab';
const RUNNER = ROOT + '/sandbox-run.mjs';

test('不带 DSH_HOME 启动 → 秒退 exit 2，不监听任何端口', () => {
  const env = {...process.env}; delete env.DSH_HOME;
  const t = Date.now();
  const r = spawnSync(process.execPath, [RUNNER], {cwd: ROOT, env, encoding: 'utf8', timeout: 6000});
  const elapsed = Date.now() - t;
  assert.equal(r.status, 2, '退出码必须是 2');
  assert.ok(elapsed < 4000, '必须秒退，实际 ' + elapsed + 'ms');
  assert.match(r.stderr || '', /SANDBOX GUARD FATAL.*DSH_HOME/, '必须打印 fatal DSH_HOME');
  assert.doesNotMatch(r.stdout || '', /SANDBOX READY/, '绝不能进入运行态');
});

test('DSH_HOME 指向生产 → 秒退 exit 2', () => {
  const env = {...process.env, DSH_HOME: 'D:/iT/dsh-home'};
  const r = spawnSync(process.execPath, [RUNNER], {cwd: ROOT, env, encoding: 'utf8', timeout: 6000});
  assert.equal(r.status, 2);
  assert.match((r.stderr || '') + (r.stdout || ''), /SANDBOX GUARD FATAL|DSH_HOME/);
  assert.doesNotMatch(r.stdout || '', /SANDBOX READY/);
});

test('启动守门把生产端口标记为"可见但未连接"', () => {
  const r = assertSandboxEnvironment({env: {DSH_HOME: 'D:/iT/dsh-test-lab'}, portProbe: p => p === 3001});
  assert.equal(r.ok, true);
  assert.deepEqual(r.productionPortsObservedNotConnected, [3001]);
  assert.equal(String(r.home), 'D:/iT/dsh-test-lab');
});
test('端口冲突 → fatal', () => {
  assert.throws(() => assertSandboxEnvironment({env: {DSH_HOME: 'D:/iT/dsh-test-lab'}, portProbe: p => p === 18787}), /port 18787/);
});

test('cordis.patch.yml 经对象化编辑：结构完好、dataDir 沙盒、无正则损坏', () => {
  const p = ROOT + '/src/cordis.patch.yml';
  assert.ok(existsSync(p));
  const doc = parseYaml(readFileSync(p, 'utf8'));
  assert.ok(Array.isArray(doc), '顶层必须是列表');
  const item = doc[0]?.insert?.[0];
  assert.ok(item?.config, 'insert[0].config 必须存在');
  assert.equal(item.config.dataDir, 'D:/iT/dsh-test-lab/data');
  assert.equal(item.name, 'dsh-im-bridge', '原有字段必须保留');
  assert.equal(item.config.groupRequireAt, true, '布尔字段不能被字符串化');
  assert.deepEqual(item.config.allowUsers, [], '列表字段不能被损坏');
});

test('sync 脚本不再用正则替换 YAML', () => {
  const src = readFileSync(ROOT + '/sync-to-sandbox.ps1', 'utf8');
  assert.doesNotMatch(src, /\[regex\]::Replace\(\$patchText/);
  assert.match(src, /edit-yaml-cli\.mjs/);
});
