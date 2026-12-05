import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
const source = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
const start = source.indexOf(
  '  function verifyDesktopOneBotListenerProcess(expectedUin, client) {'
);
const end = source.indexOf(
  '\n  // Kept as an internal compatibility alias',
  start
);
assert.ok(start >= 0, 'identity function start marker missing');
assert.ok(end > start, 'identity function end marker missing');
const functionSource = source.slice(start, end);
function normalizedIpAddress(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^::ffff:/, '')
    .replace(/^\[|\]$/g, '');
}
function isLoopbackIpAddress(value) {
  const address = normalizedIpAddress(value);
  return address === '127.0.0.1' || address === '::1';
}
function makeLive(overrides = {}) {
  const dir = resolve('D:\\iT\\NapCat.52230.Shell');
  return {
    listenerPid: 24680,
    name: 'QQ.exe',
    exe: resolve(dir, 'QQ.exe'),
    createdTicks: '639320477040937410',
    napcatPid: 25156,
    napcatName: 'NapCatWinBootMain.exe',
    napcatExe: resolve(dir, 'NapCatWinBootMain.exe'),
    napcatCreatedTicks: '639320477010000000',
    qqRootPid: 2116,
    qqRootName: 'QQ.exe',
    qqRootExe: resolve(dir, 'QQ.exe'),
    qqRootCreatedTicks: '639320477020501880',
    account: '3200319984',
    connections: [{
      pid: 24680,
      localAddress: '127.0.0.1',
      localPort: 3001,
      remoteAddress: '127.0.0.1',
      remotePort: 51000,
      state: 'Established'
    }],
    ...overrides
  };
}
function makeHarness({ live = makeLive(), spawnOverride } = {}) {
  const client = {
    ready: true,
    socket: {
      localAddress: '127.0.0.1',
      localPort: 51000,
      remoteAddress: '127.0.0.1',
      remotePort: 3001,
      destroyed: false,
      connecting: false
    }
  };
  let capturedScript = '';
  const spawnSync = (file, args) => {
    const commandIndex = args.indexOf('-Command');
    capturedScript = commandIndex >= 0 ? args[commandIndex + 1] : '';
    if (spawnOverride) return spawnOverride({ client, live, capturedScript });
    return {
      error: null,
      status: 0,
      stdout: JSON.stringify(live)
    };
  };
  const scope = {
    isDesktop: true,
    cfg: {
      wsUrl: 'ws://127.0.0.1:3001',
      napcat: { dir: resolve('D:\\iT\\NapCat.52230.Shell') }
    },
    URL,
    resolve,
    basename,
    spawnSync,
    isLocalOneBotUrl: () => true,
    normalizedIpAddress,
    isLoopbackIpAddress
  };
  vm.createContext(scope);
  vm.runInContext(
    functionSource + '\nthis.verifyDesktopOneBotListenerProcess = verifyDesktopOneBotListenerProcess;',
    scope
  );
  return {
    client,
    verify: () => scope.verifyDesktopOneBotListenerProcess('3200319984', client),
    get script() {
      return capturedScript;
    }
  };
}
test('accepts one real listener tied to the current NapCat and QQ process ancestry', () => {
  const harness = makeHarness();
  const result = harness.verify();
  assert.equal(result.pid, 24680);
  assert.equal(result.napcatPid, 25156);
  assert.equal(result.qqRootPid, 2116);
  assert.equal(result.account, '3200319984');
  assert.match(harness.script, /Get-NetTCPConnection -State Listen/);
  assert.match(harness.script, /Get-NetTCPConnection -State Established/);
  assert.match(harness.script, /ParentProcessId/);
  assert.match(harness.script, /NapCatWinBootMain\.exe/);
  assert.match(harness.script, /OneBot监听端口没有唯一进程归属/);
  assert.doesNotMatch(harness.script, /desktop-qq-process\.json/);
});
test('rejects a listener that cannot be tied to the current NapCat instance', () => {
  const harness = makeHarness({
    spawnOverride: () => ({
      error: null,
      status: 1,
      stdout: '',
      stderr: 'NapCat ancestry mismatch'
    })
  });
  assert.throws(
    () => harness.verify(),
    /无法确认OneBot监听进程属于当前NapCat实例/
  );
});
test('rejects a different QQ account in the process ancestry result', () => {
  const harness = makeHarness({
    live: makeLive({ account: '99999999' })
  });
  assert.throws(
    () => harness.verify(),
    /OneBot监听进程身份字段无效/
  );
});
test('rejects a TCP four-tuple that does not match the current WebSocket', () => {
  const bad = makeLive({
    connections: [{
      pid: 24680,
      localAddress: '127.0.0.1',
      localPort: 3001,
      remoteAddress: '127.0.0.1',
      remotePort: 51001,
      state: 'Established'
    }]
  });
  const harness = makeHarness({ live: bad });
  assert.throws(
    () => harness.verify(),
    /当前WebSocket连接无法唯一绑定/
  );
});
test('rejects more than one matching server connection', () => {
  const one = makeLive().connections[0];
  const harness = makeHarness({
    live: makeLive({ connections: [one, { ...one }] })
  });
  assert.throws(
    () => harness.verify(),
    /当前WebSocket连接无法唯一绑定/
  );
});
test('rejects a WebSocket object replaced during identity verification', () => {
  const harness = makeHarness({
    spawnOverride: ({ client, live }) => {
      client.socket = {
        localAddress: '127.0.0.1',
        localPort: 51001,
        remoteAddress: '127.0.0.1',
        remotePort: 3001,
        destroyed: false,
        connecting: false
      };
      return {
        error: null,
        status: 0,
        stdout: JSON.stringify(live)
      };
    }
  });
  assert.throws(
    () => harness.verify(),
    /身份核验期间当前WebSocket连接发生变化/
  );
});
