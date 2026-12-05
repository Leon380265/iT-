import fs from 'node:fs';
import path from 'node:path';
import { isIP } from 'node:net';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const candidatePath = path.join(here, 'PATCHED_INDEX.js');
const source = fs.readFileSync(candidatePath, 'utf8').replace(/\r\n/g, '\n');

function sliceBetween(startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  if (start < 0) throw new Error(`missing start marker: ${startMarker}`);
  const end = source.indexOf(endMarker, start);
  if (end < 0) throw new Error(`missing end marker: ${endMarker}`);
  return source.slice(start, end);
}

const helperSource = sliceBetween(
  '  function normalizedIpAddress(value) {',
  '  function localLoginAccount(required = true) {'
);
const verifierSource = sliceBetween(
  '  function verifyDesktopOneBotListenerProcess(expectedUin, client) {',
  '\n\n  // Kept as an internal compatibility alias; never terminates all NapCat processes.'
);

const factory = new Function(
  'cfg',
  'isDesktop',
  'join',
  'readFileSync',
  'spawnSync',
  'resolve',
  'basename',
  'isIP',
  `${helperSource}\n${verifierSource}\n` +
    'return {normalizedIpAddress,isLoopbackIpAddress,isLocalOneBotUrl,verifyDesktopOneBotListenerProcess};'
);

const RECORD = {
  qq: '123456',
  pid: 4242,
  exe: 'C:\\NapCat\\QQ.exe',
  createdTicks: '638000000000000000'
};

function baseLive() {
  return {
    listenerPid: 4242,
    name: 'QQ.exe',
    exe: 'C:\\NapCat\\QQ.exe',
    createdTicks: '638000000000000000',
    connections: [{
      pid: 4242,
      localAddress: '127.0.0.1',
      localPort: 3001,
      remoteAddress: '127.0.0.1',
      remotePort: 54321,
      state: 'Established'
    }]
  };
}

function makeApi(options = {}) {
  const cfg = {
    wsUrl: options.wsUrl ?? 'ws://127.0.0.1:3001',
    dataDir: 'C:\\data'
  };
  const record = { ...RECORD, ...(options.record || {}) };
  const live = options.live ?? baseLive();
  const transport = {
    destroyed: false,
    connecting: false,
    localAddress: '127.0.0.1',
    localPort: 54321,
    remoteAddress: '127.0.0.1',
    remotePort: 3001,
    ...(options.transport || {})
  };
  const client = {
    ready: options.ready ?? true,
    socket: options.clientSocket ?? transport
  };
  let spawnCalls = 0;
  let lastArgs = null;
  const readFileSync = () => {
    if (options.recordMissing) throw new Error('ENOENT');
    return JSON.stringify(record);
  };
  const spawnSync = (_command, args) => {
    spawnCalls += 1;
    lastArgs = args;
    if (options.onSpawn) options.onSpawn({ client, transport, args });
    if (options.spawnResult) return options.spawnResult;
    return { status: 0, stdout: JSON.stringify(live), stderr: '' };
  };
  const api = factory(
    cfg,
    options.isDesktop ?? true,
    path.win32.join,
    readFileSync,
    spawnSync,
    path.win32.resolve,
    path.win32.basename,
    isIP
  );
  return {
    api,
    cfg,
    client,
    transport,
    getSpawnCalls: () => spawnCalls,
    getLastArgs: () => lastArgs
  };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function expectReject(fn, pattern) {
  try {
    fn();
  } catch (error) {
    const message = String(error?.message || error);
    assert(pattern.test(message), `unexpected rejection: ${message}`);
    return message;
  }
  throw new Error('expected rejection, but call succeeded');
}

const results = [];
function run(name, fn) {
  try {
    fn();
    results.push({ name, status: 'PASS', detail: '' });
  } catch (error) {
    results.push({ name, status: 'FAIL', detail: String(error?.message || error) });
  }
}

run('正常 NapCat 监听，当前 WebSocket 服务端连接 PID 一致', () => {
  const { api, client, getSpawnCalls } = makeApi();
  const result = api.verifyDesktopOneBotListenerProcess('123456', client);
  assert(result.pid === 4242, 'pid mismatch');
  assert(result.clientLocalPort === 54321, 'clientLocalPort mismatch');
  assert(result.clientRemotePort === 3001, 'clientRemotePort mismatch');
  assert(getSpawnCalls() === 1, 'expected one mocked PowerShell call');
});

run('假 WS 占用端口', () => {
  const live = baseLive();
  live.listenerPid = 9999;
  const { api, client } = makeApi({ live });
  expectReject(
    () => api.verifyDesktopOneBotListenerProcess('123456', client),
    /OneBot监听进程与NapCat启动记录不一致/
  );
});

run('假 WS 已建立连接，随后 NapCat 接管监听端口', () => {
  const live = baseLive();
  live.connections[0].pid = 9999;
  const { api, client } = makeApi({ live });
  expectReject(
    () => api.verifyDesktopOneBotListenerProcess('123456', client),
    /当前WebSocket连接无法唯一绑定到NapCat服务端进程/
  );
});

run('监听 PID 是 NapCat，但当前 Established 连接 PID 不一致', () => {
  const live = baseLive();
  live.connections[0].pid = 8888;
  const { api, client } = makeApi({ live });
  expectReject(
    () => api.verifyDesktopOneBotListenerProcess('123456', client),
    /当前WebSocket连接无法唯一绑定到NapCat服务端进程/
  );
});

run('Established 连接 remotePort 与当前客户端 localPort 不一致', () => {
  const live = baseLive();
  live.connections[0].remotePort = 54322;
  const { api, client } = makeApi({ live });
  expectReject(
    () => api.verifyDesktopOneBotListenerProcess('123456', client),
    /当前WebSocket连接无法唯一绑定到NapCat服务端进程/
  );
});

run('Established 连接 remoteAddress 与当前客户端 localAddress 不一致', () => {
  const live = baseLive();
  live.connections[0].remoteAddress = '127.0.0.2';
  const { api, client } = makeApi({ live });
  expectReject(
    () => api.verifyDesktopOneBotListenerProcess('123456', client),
    /当前WebSocket连接无法唯一绑定到NapCat服务端进程/
  );
});

run('Established 连接不存在', () => {
  const live = baseLive();
  live.connections = [];
  const { api, client } = makeApi({ live });
  expectReject(
    () => api.verifyDesktopOneBotListenerProcess('123456', client),
    /当前WebSocket连接无法唯一绑定到NapCat服务端进程/
  );
});

run('监听端口存在多个 PID', () => {
  const { api, client, getLastArgs } = makeApi({
    spawnResult: {
      status: 1,
      stdout: '',
      stderr: 'OneBot监听端口没有唯一进程归属'
    }
  });
  expectReject(
    () => api.verifyDesktopOneBotListenerProcess('123456', client),
    /无法读取OneBot监听进程或当前TCP连接归属/
  );
  const args = getLastArgs();
  assert(args && String(args[4] || '').includes('$listeners.Count -ne 1'), 'listener uniqueness guard missing');
});

run('进程路径、PID、创建时间与 NapCat 记录不一致', () => {
  const variants = [
    { ...baseLive(), listenerPid: 7777 },
    { ...baseLive(), exe: 'C:\\Other\\QQ.exe' },
    { ...baseLive(), createdTicks: '1' }
  ];
  for (const live of variants) {
    const { api, client } = makeApi({ live });
    expectReject(
      () => api.verifyDesktopOneBotListenerProcess('123456', client),
      /OneBot监听进程与NapCat启动记录不一致/
    );
  }
});

run('当前 client 在核验期间被替换', () => {
  const ctx = makeApi({
    onSpawn: () => {
      ctx.client.socket = { ...ctx.transport };
    }
  });
  expectReject(
    () => ctx.api.verifyDesktopOneBotListenerProcess('123456', ctx.client),
    /身份核验期间当前WebSocket连接发生变化/
  );
});

run('当前 client 在核验期间关闭', () => {
  const ctx = makeApi({
    onSpawn: () => {
      ctx.transport.destroyed = true;
    }
  });
  expectReject(
    () => ctx.api.verifyDesktopOneBotListenerProcess('123456', ctx.client),
    /身份核验期间当前WebSocket连接发生变化/
  );
});

run('127.0.0.1 识别为本机', () => {
  const { api } = makeApi({ wsUrl: 'ws://127.0.0.1:3001' });
  assert(api.isLoopbackIpAddress('127.0.0.1'), 'isLoopbackIpAddress false');
  assert(api.isLocalOneBotUrl(), 'isLocalOneBotUrl false');
});

run('127.0.0.2 识别为本机', () => {
  const { api } = makeApi({ wsUrl: 'ws://127.0.0.2:3001' });
  assert(api.isLoopbackIpAddress('127.0.0.2'), 'isLoopbackIpAddress false');
  assert(api.isLocalOneBotUrl(), 'isLocalOneBotUrl false');
});

run('127.255.255.254 识别为本机', () => {
  const { api } = makeApi({ wsUrl: 'ws://127.255.255.254:3001' });
  assert(api.isLoopbackIpAddress('127.255.255.254'), 'isLoopbackIpAddress false');
  assert(api.isLocalOneBotUrl(), 'isLocalOneBotUrl false');
});

run('::1 识别为本机', () => {
  const { api } = makeApi({ wsUrl: 'ws://[::1]:3001' });
  assert(api.isLoopbackIpAddress('::1'), 'isLoopbackIpAddress false');
  assert(api.isLocalOneBotUrl(), 'isLocalOneBotUrl false');
});

run('::ffff:127.0.0.1 识别为本机', () => {
  const { api } = makeApi({ wsUrl: 'ws://[::ffff:127.0.0.1]:3001' });
  assert(api.normalizedIpAddress('::ffff:127.0.0.1') === '127.0.0.1', 'normalization failed');
  assert(api.isLoopbackIpAddress('::ffff:127.0.0.1'), 'isLoopbackIpAddress false');
  assert(api.isLocalOneBotUrl(), 'isLocalOneBotUrl false');
});

run('::ffff:7f00:1 识别为本机', () => {
  const { api } = makeApi({ wsUrl: 'ws://[::ffff:7f00:1]:3001' });
  assert(api.normalizedIpAddress('::ffff:7f00:1') === '127.0.0.1', 'normalization failed');
  assert(api.isLoopbackIpAddress('::ffff:7f00:1'), 'isLoopbackIpAddress false');
  assert(api.isLocalOneBotUrl(), 'isLocalOneBotUrl false');
});

run('普通公网 IPv4/IPv6 不识别为本机', () => {
  const ipv4 = makeApi({ wsUrl: 'ws://8.8.8.8:3001' }).api;
  const ipv6 = makeApi({ wsUrl: 'ws://[2001:db8::1]:3001' }).api;
  assert(!ipv4.isLoopbackIpAddress('8.8.8.8'), 'IPv4 incorrectly loopback');
  assert(!ipv4.isLocalOneBotUrl(), 'IPv4 URL incorrectly local');
  assert(!ipv6.isLoopbackIpAddress('2001:db8::1'), 'IPv6 incorrectly loopback');
  assert(!ipv6.isLocalOneBotUrl(), 'IPv6 URL incorrectly local');
});

run('非法 URL 安全拒绝', () => {
  const { api, client } = makeApi({ wsUrl: 'not a url' });
  assert(!api.isLocalOneBotUrl(), 'invalid URL incorrectly local');
  expectReject(
    () => api.verifyDesktopOneBotListenerProcess('123456', client),
    /本机OneBot地址无效/
  );
});

run('服务端 LocalAddress 正确匹配', () => {
  const live = baseLive();
  live.connections[0].localAddress = '127.0.0.1';
  const { api, client } = makeApi({ live });
  const result = api.verifyDesktopOneBotListenerProcess('123456', client);
  assert(result.pid === 4242, 'pid mismatch');
});

run('服务端 LocalAddress 不匹配', () => {
  const live = baseLive();
  live.connections[0].localAddress = '127.0.0.2';
  const { api, client } = makeApi({ live });
  expectReject(
    () => api.verifyDesktopOneBotListenerProcess('123456', client),
    /当前WebSocket连接无法唯一绑定到NapCat服务端进程/
  );
});

run('localhost 末尾点识别为本机', () => {
  const { api } = makeApi({ wsUrl: 'ws://localhost.:3001' });
  assert(api.isLocalOneBotUrl(), 'localhost. incorrectly treated as remote');
});

run('普通域名不误判为本机', () => {
  const { api } = makeApi({ wsUrl: 'ws://example.com:3001' });
  assert(!api.isLocalOneBotUrl(), 'example.com incorrectly treated as local');
});

const failures = results.filter((item) => item.status !== 'PASS');
console.log('| # | 场景 | 结果 | 说明 |');
console.log('|---:|---|---|---|');
results.forEach((item, index) => {
  console.log(`| ${index + 1} | ${item.name} | ${item.status} | ${item.detail || '符合预期'} |`);
});
console.log(`\nTOTAL=${results.length} PASS=${results.length - failures.length} FAIL=${failures.length}`);
if (failures.length) process.exitCode = 1;
