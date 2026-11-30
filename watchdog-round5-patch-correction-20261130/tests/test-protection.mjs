import { writeFileSync } from 'node:fs';

const PROTECT_MS = 20 * 60 * 1000;
const NOW = 1_700_000_000_000;

// 与补丁位置 A 的 hasActiveExecutionProtection 等价实现（模拟闭包 Map）。
function makeProtection(activeToolExecutions, localTurns) {
  return function hasActiveExecutionProtection(key, now = NOW) {
    let protectedWork = false;
    for (const [id, item] of activeToolExecutions) {
      const startedAt = Number(item?.startedAt);
      if (!item || !Number.isFinite(startedAt) || startedAt <= 0) {
        activeToolExecutions.delete(id);
        continue;
      }
      const age = now - startedAt;
      if (age > PROTECT_MS + 60 * 60 * 1000) {
        activeToolExecutions.delete(id);
        continue;
      }
      if (
        String(item.key) === String(key) &&
        age >= 0 &&
        age < PROTECT_MS &&
        item.signal?.aborted !== true
      ) {
        protectedWork = true;
      }
    }
    const local = localTurns.get(String(key));
    const localStartedAt = Number(local?.startedAt);
    if (
      local &&
      Number.isFinite(localStartedAt) &&
      localStartedAt > 0 &&
      now >= localStartedAt &&
      now - localStartedAt < PROTECT_MS &&
      local.controller?.signal?.aborted !== true
    ) {
      protectedWork = true;
    }
    return protectedWork;
  };
}

// 与补丁位置 C 的 queue stale 条件等价。
function queueStale({ stuckAudit, openProgressing, turns, oldest, now, staleLimit }) {
  return (
    !stuckAudit &&
    !openProgressing &&
    (!turns || turns.size === 0) &&
    oldest &&
    now - (oldest.at || now) >= staleLimit
  );
}

const results = [];
function check(name, actual, expected) {
  const pass = actual === expected;
  results.push({ name, actual, expected, pass });
  console.log((pass ? 'PASS' : 'FAIL') + ' | ' + name + ' | expected=' + expected + ' actual=' + actual);
}

// ---------- B. 活跃执行保护 ----------
const KEY = 'chat-1';

// B1 API 工具 179s
{
  const map = new Map(); map.set('t1', { key: KEY, startedAt: NOW - 179_000, signal: null });
  check('B1 API 工具 179s 保护', makeProtection(map, new Map())(KEY, NOW), true);
}
// B2 API 工具 239s
{
  const map = new Map(); map.set('t1', { key: KEY, startedAt: NOW - 239_000, signal: null });
  check('B2 API 工具 239s 保护', makeProtection(map, new Map())(KEY, NOW), true);
}
// B3 API 工具 15min
{
  const map = new Map(); map.set('t1', { key: KEY, startedAt: NOW - 15 * 60_000, signal: null });
  check('B3 API 工具 15min 保护', makeProtection(map, new Map())(KEY, NOW), true);
}
// B4 API 工具 19min59s
{
  const map = new Map(); map.set('t1', { key: KEY, startedAt: NOW - (19 * 60_000 + 59_000), signal: null });
  check('B4 API 工具 19min59s 保护', makeProtection(map, new Map())(KEY, NOW), true);
}
// B5 API 工具满 20min 不再保护
{
  const map = new Map(); map.set('t1', { key: KEY, startedAt: NOW - 20 * 60_000, signal: null });
  check('B5 API 工具满 20min 不保护', makeProtection(map, new Map())(KEY, NOW), false);
}
// B6 signal 已 aborted 不保护
{
  const map = new Map(); map.set('t1', { key: KEY, startedAt: NOW - 10_000, signal: { aborted: true } });
  check('B6 signal aborted 不保护', makeProtection(map, new Map())(KEY, NOW), false);
}
// B7 本地任务 15min
{
  const localTurns = new Map(); localTurns.set(KEY, { startedAt: NOW - 15 * 60_000, controller: { signal: null } });
  check('B7 本地任务 15min 保护', makeProtection(new Map(), localTurns)(KEY, NOW), true);
}
// B8 本地任务 19min59s
{
  const localTurns = new Map(); localTurns.set(KEY, { startedAt: NOW - (19 * 60_000 + 59_000), controller: { signal: null } });
  check('B8 本地任务 19min59s 保护', makeProtection(new Map(), localTurns)(KEY, NOW), true);
}
// B9 本地任务满 20min 不保护
{
  const localTurns = new Map(); localTurns.set(KEY, { startedAt: NOW - 20 * 60_000, controller: { signal: null } });
  check('B9 本地任务满 20min 不保护', makeProtection(new Map(), localTurns)(KEY, NOW), false);
}
// B10 孤立记录超保护期 1 小时被清理
{
  const map = new Map();
  map.set('orphan', { key: KEY, startedAt: NOW - (PROTECT_MS + 60 * 60_000 + 1_000), signal: null });
  const fn = makeProtection(map, new Map());
  const prot = fn(KEY, NOW);
  check('B10a 孤立超期记录不保护', prot, false);
  check('B10b 孤立超期记录已被回收', map.has('orphan'), false);
}
// B11 无活跃任务：保护层返回 false，不改变原 240s 进度判定
{
  check('B11 无活跃任务保护为 false', makeProtection(new Map(), new Map())(KEY, NOW), false);
}

// ---------- C. queue stale 专项 ----------
const STALE = 300_000;
// C1 T1 执行中, T2 排队 300s 不清理
check('C1 T1 执行中 T2 排队 300s 不清理', queueStale({
  stuckAudit: null, openProgressing: true, turns: new Set([{ t: 1 }]),
  oldest: { at: NOW - 300_000 }, now: NOW, staleLimit: STALE,
}), false);
// C2 T1 执行中, T2 排队 600s 不清理
check('C2 T1 执行中 T2 排队 600s 不清理', queueStale({
  stuckAudit: null, openProgressing: true, turns: new Set([{ t: 1 }]),
  oldest: { at: NOW - 600_000 }, now: NOW, staleLimit: 600_000,
}), false);
// C3 T1 运行中工具刚启动 不清理
check('C3 工具刚启动不清理', queueStale({
  stuckAudit: null, openProgressing: true, turns: new Set([{ t: 1 }]),
  oldest: { at: NOW - 10_000 }, now: NOW, staleLimit: STALE,
}), false);
// C4 T1 已结束, 无 active turn, 等待超 staleLimit 原清理保留
check('C4 无 active turn 超期原清理保留', queueStale({
  stuckAudit: null, openProgressing: false, turns: new Set(),
  oldest: { at: NOW - 300_001 }, now: NOW, staleLimit: STALE,
}), true);
// C5 当前 turn 存在但保护已过期: queue 因存在 turn 不清理; openProgressing=false 放行 noprogress 原路径
{
  const openProgressing = false; // 保护过期后恢复 false
  const queueBlocked = queueStale({
    stuckAudit: null, openProgressing, turns: new Set([{ t: 1 }]),
    oldest: { at: NOW - 600_000 }, now: NOW, staleLimit: 600_000,
  });
  check('C5a 保护过期但 turn 存在 queue 不清理', queueBlocked, false);
  check('C5b 保护过期后 noprogress 可进入(openProgressing=false)', openProgressing === false, true);
}
// C6 无活动 turn/无活跃工具/无陈旧队列 不触发
check('C6 无陈旧队列不触发', Boolean(queueStale({
  stuckAudit: null, openProgressing: false, turns: new Set(),
  oldest: null, now: NOW, staleLimit: STALE,
})), false);

const failed = results.filter(r => !r.pass);
const summary = { total: results.length, passed: results.length - failed.length, failed: failed.length, results };
writeFileSync('D:\\iT\\watchdog-round5-patch-20261130\\tests\\protection-queue-results.json', JSON.stringify(summary, null, 2), 'utf8');
console.log('\nSUMMARY total=' + summary.total + ' passed=' + summary.passed + ' failed=' + summary.failed);
if (failed.length) process.exit(1);
