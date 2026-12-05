import test from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { createNapCatLoginClient } from '../napcat-login-client.js';
function makeHarness({ transport }) {
  const dirs = {
    A: resolve('NapCat-A'),
    B: resolve('NapCat-B')
  };
  const configs = new Map([
    [
      join(dirs.A, 'config', 'webui.json'),
      JSON.stringify({ host: '127.0.0.1', port: 6099, token: 'token-A' })
    ],
    [
      join(dirs.B, 'config', 'webui.json'),
      JSON.stringify({ host: '127.0.0.1', port: 6099, token: 'token-B' })
    ]
  ]);
  let current = 'A';
  const reads = [];
  const client = createNapCatLoginClient({
    napcatDir: dirs.A,
    getNapcatDir: () => dirs[current],
    getWorkDir: () => dirs[current],
    readFile: file => {
      const key = resolve(file);
      reads.push(key);
      if (!configs.has(key)) throw new Error('missing test file');
      return configs.get(key);
    },
    exists: () => false,
    transport
  });
  return {
    client,
    dirs,
    reads,
    select(value) {
      current = value;
    }
  };
}
test('login client rereads the active NapCat directory after device switch', async () => {
  const authCalls = [];
  const harness = makeHarness({
    transport: async request => {
      if (request.url.endsWith('/api/auth/login')) {
        authCalls.push(request.body.hash);
        return {
          code: 0,
          data: { Credential: 'credential-' + authCalls.length }
        };
      }
      if (request.url.endsWith('/api/QQLogin/GetQQLoginInfo')) {
        return { code: 0, data: { uin: '12345678', online: true } };
      }
      throw new Error('unexpected route');
    }
  });
  assert.deepEqual(await harness.client.getLoginInfo(), {
    uin: '12345678',
    online: true
  });
  harness.select('B');
  assert.deepEqual(await harness.client.getLoginInfo(), {
    uin: '12345678',
    online: true
  });
  assert.equal(authCalls.length, 2);
  assert.ok(harness.reads.some(file => file.startsWith(harness.dirs.A)));
  assert.ok(harness.reads.some(file => file.startsWith(harness.dirs.B)));
});
test('older pending authentication cannot overwrite the new directory cache', async () => {
  let releaseFirstAuth;
  let announceFirstAuth;
  const firstStarted = new Promise(resolvePromise => {
    announceFirstAuth = resolvePromise;
  });
  const firstAuth = new Promise(resolvePromise => {
    releaseFirstAuth = resolvePromise;
  });
  let authCalls = 0;
  let loginInfoCalls = 0;
  const harness = makeHarness({
    transport: async request => {
      if (request.url.endsWith('/api/auth/login')) {
        authCalls++;
        if (authCalls === 1) {
          announceFirstAuth();
          return firstAuth;
        }
        return {
          code: 0,
          data: { Credential: 'credential-B' }
        };
      }
      if (request.url.endsWith('/api/QQLogin/GetQQLoginInfo')) {
        loginInfoCalls++;
        assert.equal(request.headers.Authorization, 'Bearer credential-B');
        return { code: 0, data: { uin: '12345678', online: true } };
      }
      throw new Error('unexpected route');
    }
  });
  const oldRequest = harness.client.getLoginInfo();
  await firstStarted;
  harness.select('B');
  assert.deepEqual(await harness.client.getLoginInfo(), {
    uin: '12345678',
    online: true
  });
  releaseFirstAuth({
    code: 0,
    data: { Credential: 'credential-A' }
  });
  await assert.rejects(
    oldRequest,
    error => error?.code === 'WEBUI_CONFIG_CHANGED'
  );
  // The stale A result must not replace B's still-valid cache.
  assert.deepEqual(await harness.client.getLoginInfo(), {
    uin: '12345678',
    online: true
  });
  assert.equal(authCalls, 2);
  assert.equal(loginInfoCalls, 2);
});
