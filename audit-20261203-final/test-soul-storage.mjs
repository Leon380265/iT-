/**
 * 沙盒多进程 soul 写测试的 storage 夹具。
 * 与生产 src/index.js 的 writeAtomic/withFileLock 同构：
 * - 唯一临时文件：${file}.tmp.${pid}.${Date.now()}.${uuid}
 * - 同目录 .lock 互斥；超时抛 SOUL_LOCK_TIMEOUT
 * - soul.js 另用 stat(mtimeMs) 做乐观校验
 */
import {closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {dirname, join} from 'node:path';

function sleepSync(ms) { const cell = new Int32Array(new SharedArrayBuffer(4)); Atomics.wait(cell, 0, 0, ms); }

export function withFileLock(file, fn, timeoutMs = 8000) {
  const lock = file + '.lock', started = Date.now();
  mkdirSync(dirname(file), {recursive: true});
  while (true) {
    try {
      const fd = openSync(lock, 'wx');
      try { writeFileSync(fd, String(process.pid)); } finally { closeSync(fd); }
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      try { const st = statSync(lock); if (Date.now() - st.mtimeMs > timeoutMs) { unlinkSync(lock); continue; } } catch {}
      if (Date.now() - started > timeoutMs) { const timeout = Error('SOUL_LOCK_TIMEOUT: 等待 soul 写入锁超时'); timeout.code = 'SOUL_LOCK_TIMEOUT'; throw timeout; }
      sleepSync(20);
    }
  }
  try { return fn(); } finally { try { unlinkSync(lock); } catch {} }
}

export function writeAtomic(file, value) {
  mkdirSync(dirname(file), {recursive: true});
  const temp = `${file}.tmp.${process.pid}.${Date.now()}.${randomUUID()}`;
  try { writeFileSync(temp, JSON.stringify(value, null, 2)); renameSync(temp, file); }
  finally { try { if (existsSync(temp)) unlinkSync(temp); } catch {} }
}

export function createSoulStorage(DATA) {
  const pathOf = f => join(DATA, f);
  return {
    read: f => JSON.parse(readFileSync(pathOf(f), 'utf8')),
    stat: f => statSync(pathOf(f)),
    write: (f, d) => writeAtomic(pathOf(f), d),
    withLock: (f, fn) => withFileLock(pathOf(f), fn),
    list: () => readdirSync(DATA),
  };
}
