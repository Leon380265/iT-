/**
 * 整改：沙盒启动死锁（环境隔离）。
 * 规则：DSH_HOME 必须精确等于 D:\iT\dsh-test-lab；18787/18788 不能被占用；
 *       绝不连接生产 3001/8787。任一不满足 → 立即 fatal exit（不带回退、不警告放行）。
 */
import {execSync} from 'node:child_process';
import {createHash} from 'node:crypto';

export const SANDBOX_ROOT = 'D:/iT/dsh-test-lab';
export const SANDBOX_PORTS = [18787, 18788];
const PROD_PORTS = [3001, 8787];

export function assertSandboxEnvironment({env = process.env, portProbe} = {}) {
  const home = String(env.DSH_HOME || '').replace(/\\/g, '/').toLowerCase().replace(/\/$/, '');
  const expected = SANDBOX_ROOT.toLowerCase().replace(/\/$/, '');
  if (home !== expected) {
    throw Object.assign(Error(`FATAL: DSH_HOME must be ${SANDBOX_ROOT}, got "${env.DSH_HOME || '(unset)'}"`), {code: 'ENV_FATAL'});
  }
  const probe = portProbe || (port => {
    try { return execSync('netstat -ano -p tcp').toString().split('\n').filter(l => l.includes(':' + port + ' ') && /LISTENING/i.test(l)).length > 0; }
    catch { return false; }
  });
  for (const p of SANDBOX_PORTS) if (probe(p)) throw Object.assign(Error(`FATAL: sandbox port ${p} already in use`), {code: 'PORT_FATAL'});
  // 生产端口若在本机监听，记录但不连接；沙盒启动不得依赖它们。
  const prodListening = PROD_PORTS.filter(probe);
  return {ok: true, home: env.DSH_HOME, sandboxPorts: SANDBOX_PORTS, productionPortsObservedNotConnected: prodListening, fingerprint: createHash('sha256').update(JSON.stringify({home, ports: SANDBOX_PORTS})).digest('hex').slice(0, 16)};
}

/** CLI 入口：node sandbox-guard.mjs → 通过打印 JSON；失败 stderr + exit 2。 */
if (process.argv[1] && process.argv[1].endsWith('sandbox-guard.mjs')) {
  try { console.log(JSON.stringify(assertSandboxEnvironment())); }
  catch (e) { console.error(e.message); process.exit(2); }
}
