// 终审修正离线测试：rawHost 延迟回收（Deferred Promise 模拟，不运行真实 shell）
// 复刻补丁修正后的最小执行模型：登记 Map、__releaseActiveTool 闭包、保护期判定。
import { writeFileSync } from 'node:fs';

const PROTECT_MS = 20 * 60 * 1000;
const NOW = 1_700_000_000_000;
const KEY = 'chat-k1';

function makeActiveTool() {
  const activeToolExecutions = new Map();
  let __activeToolId = null;
  const __releaseActiveTool = () => {
    if (__activeToolId) {
      activeToolExecutions.delete(__activeToolId);
      __activeToolId = null;
    }
  };
  return {
    activeToolExecutions,
    setId: (id) => { __activeToolId = id; },
    release: __releaseActiveTool,
    get id() { return __activeToolId; },
  };
}

function isProtected(map, key, now) {
  for (const [id, item] of map) {
    const startedAt = Number(item?.startedAt);
    if (!item || !Number.isFinite(startedAt) || startedAt <= 0) { map.delete(id); continue; }
    const age = now - startedAt;
    if (age > PROTECT_MS + 60 * 60 * 1000) { map.delete(id); continue; }
    if (String(item.key) === String(key) && age >= 0 && age < PROTECT_MS && item.signal?.aborted !== true) return true;
  }
  return false;
}

function deferred() {
  let resolve, reject;
  const p = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { p, resolve, reject };
}

const results = [];
function check(name, actual, expected) {
  const pass = actual === expected;
  results.push({ name, actual, expected, pass });
  console.log((pass ? 'PASS' : 'FAIL') + ' | ' + name + ' | expected=' + expected + ' actual=' + actual);
}
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

async function main() {
  // S1 rawHost 在 180 秒内完成：删除活跃登记
  {
    const t = makeActiveTool();
    t.setId('a1');
    t.activeToolExecutions.set('a1', { key: KEY, startedAt: NOW, signal: null });
    const d = deferred();
    d.p.then(t.release, t.release);
    d.resolve('ok');
    await d.p; await flush();
    check('S1 rawHost 内完成删除登记', t.activeToolExecutions.has('a1'), false);
  }

  // S2 rawHost 在 180 秒内失败：删除活跃登记
  {
    const t = makeActiveTool();
    t.setId('a1');
    t.activeToolExecutions.set('a1', { key: KEY, startedAt: NOW, signal: null });
    const d = deferred();
    d.p.then(t.release, t.release);
    d.reject(new Error('boom'));
    await d.p.catch(() => {}); await flush();
    check('S2 rawHost 内失败删除登记', t.activeToolExecutions.has('a1'), false);
  }

  // S3 Promise.race 先发生 180 秒超时，rawHost 仍 pending：保留活跃登记
  {
    const t = makeActiveTool();
    t.setId('a1');
    t.activeToolExecutions.set('a1', { key: KEY, startedAt: NOW, signal: null });
    // 复刻修正后 catch 开头：仅非 TOOL_TIMEOUT 才删登记
    const error = { code: 'TOOL_TIMEOUT' };
    if (error?.code !== 'TOOL_TIMEOUT' && t.id) { t.release(); }
    check('S3 超时先到 rawHost pending 保留登记', t.activeToolExecutions.has('a1'), true);
  }

  // S4 shell 超时后再过 5 分钟，rawHost 仍 pending：仍在 20 分钟保护期限内
  {
    const map = new Map();
    map.set('a1', { key: KEY, startedAt: NOW, signal: null });
    const age = 180_000 + 5 * 60_000; // 180s 超时 + 5min
    check('S4 超时后 5min 仍在保护期', isProtected(map, KEY, NOW + age), true);
  }

  // S5 shell 超时后 rawHost 最终 resolve：删除活跃登记
  {
    const t = makeActiveTool();
    t.setId('a1');
    t.activeToolExecutions.set('a1', { key: KEY, startedAt: NOW, signal: null });
    const d = deferred();
    d.p.then(t.release, t.release);
    // 先模拟 race 超时（catch 不删登记）
    const error = { code: 'TOOL_TIMEOUT' };
    if (error?.code !== 'TOOL_TIMEOUT' && t.id) { t.release(); }
    check('S5a 超时瞬间登记仍在', t.activeToolExecutions.has('a1'), true);
    d.resolve('late-ok');
    await d.p; await flush();
    check('S5b 超时后 resolve 删除登记', t.activeToolExecutions.has('a1'), false);
  }

  // S6 shell 超时后 rawHost 最终 reject：删除活跃登记
  {
    const t = makeActiveTool();
    t.setId('a1');
    t.activeToolExecutions.set('a1', { key: KEY, startedAt: NOW, signal: null });
    const d = deferred();
    d.p.then(t.release, t.release);
    const error = { code: 'TOOL_TIMEOUT' };
    if (error?.code !== 'TOOL_TIMEOUT' && t.id) { t.release(); }
    check('S6a 超时瞬间登记仍在', t.activeToolExecutions.has('a1'), true);
    d.reject(new Error('late-boom'));
    await d.p.catch(() => {}); await flush();
    check('S6b 超时后 reject 删除登记', t.activeToolExecutions.has('a1'), false);
  }

  // S7 rawHost 永远 pending，达到 20 分钟：不再受保护
  {
    const map = new Map();
    map.set('a1', { key: KEY, startedAt: NOW, signal: null });
    check('S7 满 20min 不再保护', isProtected(map, KEY, NOW + PROTECT_MS), false);
  }

  // S8 rawHost 永远 pending，达到 80 分钟以上：孤立登记可回收
  {
    const map = new Map();
    map.set('a1', { key: KEY, startedAt: NOW, signal: null });
    const age = PROTECT_MS + 60 * 60_000 + 1_000; // 保护期 + 1 小时 + 1s
    const protectedNow = isProtected(map, KEY, NOW + age);
    check('S8a 超 80min 不再保护', protectedNow, false);
    check('S8b 孤立记录已被回收', map.has('a1'), false);
  }

  // 附加 1：一个工具回收不会删除另一个工具的 ID
  {
    const t = makeActiveTool();
    t.setId('a1');
    t.activeToolExecutions.set('a1', { key: KEY, startedAt: NOW, signal: null });
    t.activeToolExecutions.set('a2', { key: KEY, startedAt: NOW, signal: null });
    // 模拟 a1 结束回收
    t.release();
    check('X1a 回收 a1 后 a1 已删', t.activeToolExecutions.has('a1'), false);
    check('X1b 回收 a1 不影响 a2', t.activeToolExecutions.has('a2'), true);
  }

  // 附加 2：resolve/reject 回调重复执行不会出错（第二次为空操作）
  {
    const t = makeActiveTool();
    t.setId('a1');
    t.activeToolExecutions.set('a1', { key: KEY, startedAt: NOW, signal: null });
    let threw = false;
    try {
      t.release();
      t.release(); // 重复执行：__activeToolId 已为 null，空操作
    } catch (e) { threw = true; }
    check('X2 重复回收回调不出错', threw, false);
    check('X2b 重复回收后登记已删', t.activeToolExecutions.has('a1'), false);
  }

  // 附加 3：Promise.race 超时后原始 rawHost 不产生未处理 rejection
  {
    let unhandled = false;
    const onUnhandled = () => { unhandled = true; };
    process.once('unhandledRejection', onUnhandled);
    const d = deferred();
    // 复刻源码：rawHost.catch(()=>{}) 兜底 + then 回收
    d.p.catch(() => {});
    d.p.then(() => {}, () => {});
    d.reject(new Error('rawHost-late-reject'));
    await d.p.catch(() => {}); await flush();
    process.removeListener('unhandledRejection', onUnhandled);
    check('X3 无未处理 rejection', unhandled, false);
  }

  const failed = results.filter(r => !r.pass);
  const summary = { total: results.length, passed: results.length - failed.length, failed: failed.length, results };
  writeFileSync('D:\\iT\\watchdog-round5-patch-20261130\\tests\\rawhost-release-results.json', JSON.stringify(summary, null, 2), 'utf8');
  console.log('\nSUMMARY total=' + summary.total + ' passed=' + summary.passed + ' failed=' + summary.failed);
  if (failed.length) process.exit(1);
}

main().catch(e => { console.error(e); process.exit(1); });
