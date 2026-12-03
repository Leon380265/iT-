/**
 * 多进程 soul 写入子进程。
 * 参数：DATA START_AT CHILD_ID
 * 行为：先 snapshot 把旧 mtime 装进缓存，等到同一时间点再 tick，制造真实并发。
 */
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createSoulStore} from './src/soul.js';
import {createSoulStorage} from './test-soul-storage.mjs';

const DATA = process.argv[2];
const START_AT = Number(process.argv[3]);
const CHILD_ID = process.argv[4];
const meta = {accountId: 'acct', personaId: 'p1', personaName: 'P1'};
const file = 'soul-' + createHash('sha256').update(JSON.stringify([meta.accountId, meta.personaId])).digest('hex') + '.json';
const eventText = '主人原话：这次只验证并发写入的顺序和完整性，任何子进程都不能覆盖别人的结果。';
const events = [{id: 'evt-1', at: Date.now() - 1000, speaker: 'owner', text: eventText, role: 'owner'}];
const text = `并发写入 ${CHILD_ID}：这次只验证写入顺序，任何子进程都不能覆盖别人的完整结果。`;

function sleepUntil(at) {
  const wait = at - Date.now();
  if (wait > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait);
}

const storage = createSoulStorage(DATA);
const store = createSoulStore({
  storage,
  now: () => Date.now(),
  config: () => ({enabled: true, fullDays: 30, minEvents: 40, maxEvents: 80, maxText: 800, maxAttempts: 3}),
  allowed: () => true,
  personas: () => [meta],
  collectEvents: () => events,
  basePersonaSeed: () => '基础人格',
  ask: async () => JSON.stringify({
    changed: true,
    text,
    evidence: [{quote: eventText, sourceIds: ['evt-1']}],
  }),
  log: () => {},
});

// 先读旧文件，把旧 mtime 装进缓存；所有子进程都看到同一基线。
store.snapshot(meta);
sleepUntil(START_AT);
try {
  const result = await store.tick({force: true});
  const final = JSON.parse(readFileSync(join(DATA, file), 'utf8'));
  console.log(JSON.stringify({child: CHILD_ID, pid: process.pid, ok: true, done: result.done, text: final.text, status: final.status?.state || ''}));
} catch (error) {
  console.log(JSON.stringify({child: CHILD_ID, pid: process.pid, ok: false, code: error?.code || '', message: String(error?.message || error)}));
}
