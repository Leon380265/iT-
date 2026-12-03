import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const indexPath = path.join(root, 'index.js');
const consolePath = path.join(root, 'console.html');
const sourceIndex = fs.readFileSync(indexPath, 'utf8');
const sourceConsole = fs.readFileSync(consolePath, 'utf8');
const sourceLifeMemory = fs.readFileSync(path.join(root, 'evidence', 'life-memory.js'), 'utf8');
const sourceLifeExecution = fs.readFileSync(path.join(root, 'evidence', 'life-execution.js'), 'utf8');
const { sharedPersonaOutfit, personaStateId, explicitOutfitRequest } = await import(pathToFileURL(path.join(root, 'evidence', 'local-persona-state.js')).href);
const { contextTopicsFor } = await import(pathToFileURL(path.join(root, 'evidence', 'context-demand.js')).href);

const DAY = '2026-12-03';

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
}

function extractFunction(text, name, startAt = 0) {
  const marker = name.startsWith('async ')
    ? `async function ${name.slice(6)}`
    : `function ${name}`;
  const start = text.indexOf(marker, startAt);
  if (start < 0) throw new Error(`missing ${name}`);
  const signature = text.slice(start).match(/\)\s*\{/);
  if (!signature) throw new Error(`missing body ${name}`);
  const braceStart = start + signature.index + signature[0].lastIndexOf('{');
  let depth = 1;
  let quote = '';
  let lineComment = false;
  let blockComment = false;
  for (let i = braceStart + 1; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (lineComment) {
      if (ch === '\n') lineComment = false;
      continue;
    }
    if (blockComment) {
      if (ch === '*' && next === '/') { blockComment = false; i++; }
      continue;
    }
    if (quote) {
      if (ch === '\\') { i++; continue; }
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '/' && next === '/') { lineComment = true; i++; continue; }
    if (ch === '/' && next === '*') { blockComment = true; i++; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth++;
    if (ch === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  throw new Error(`unclosed function ${name}`);
}

function makeWithFunction(scope, source) {
  return new Function('scope', `with(scope){ return (${source}); }`)(scope);
}

const indexFunctionText = extractFunction(sourceIndex, 'localCurrentPersonaState');
const bindStart = sourceConsole.indexOf('function bindSharedMemory()');
if (bindStart < 0) throw new Error('missing bindSharedMemory');
const consoleActText = extractFunction(sourceConsole, 'async act', bindStart);
const consoleLoadText = extractFunction(sourceConsole, 'load');
const consoleMarkupText = extractFunction(sourceConsole, 'sharedMemoryMarkup');
const consoleRequestText = extractFunction(sourceConsole, 'async requestHubSnapshot');
const consoleRetryText = extractFunction(sourceConsole, 'async retrySharedMemory', bindStart);
const consoleHubKeysText = extractFunction(sourceConsole, 'getValidHubKeys');
const results = [];
function record(id, suite, name, kind, pass, detail) {
  results.push({ id, suite, name, kind, pass: !!pass, detail });
}
function pass(id, suite, name, kind, detail) {
  record(id, suite, name, kind, true, detail);
}
function fail(id, suite, name, kind, error) {
  record(id, suite, name, kind, false, error instanceof Error ? error.message : String(error));
}

function basePersona() {
  return { id: 'p1', prompt: '', preset: '' };
}
function baseChat(overrides = {}) {
  return { key: 'private:10001', kind: 'private', isOwner: true, ...overrides };
}

function createIndexHarness({ storedExists = false, stored, scene = {}, agentKey = null, saveOk = true, chat = baseChat() } = {}) {
  const persona = basePersona();
  const id = personaStateId('acct1', persona);
  const stateMap = {};
  if (storedExists) stateMap[id] = stored;
  let saveCalls = 0;
  const logs = [];
  const scope = {
    settings: { activeAccountId: 'acct1' },
    featureState: { localPersonaState: stateMap },
    messages: [],
    activePersona: () => persona,
    personaStateId,
    calendarNow: () => ({ day: DAY }),
    parseAgentKey: () => agentKey,
    lifeMemory: { lifeScene: () => scene },
    calendarRole: () => ({ meta: {} }),
    sharedPersonaOutfit,
    saveFeatures: () => { saveCalls++; return saveOk; },
    log: (message) => logs.push(String(message))
  };
  const fn = makeWithFunction(scope, indexFunctionText);
  return {
    persona, id, scope, chat, logs,
    get stateMap() { return scope.featureState.localPersonaState; },
    get saveCalls() { return saveCalls; },
    call(request, options = {}) {
      return fn(chat, request, { persist: options.persist ?? true });
    }
  };
}

function createConsoleHarness({ snapshotFail = false, featureFail = false, knownChats = ['private:10001'], newHubKey = 'private:10001', hubSelection = newHubKey, hubSnapshotState = 'ready', snapshotHandler = null, writeHandler = null, hubs = {}, featureResponse = undefined } = {}) {
  const oldHub = { available: true, meta: { key: 'private:10001' }, facts: [{ id: 'old', text: '旧事实不可出现' }] };
  const newHub = hubs[newHubKey] || { available: true, meta: { key: newHubKey }, facts: [{ id: 'new', text: '新事实可见' }] };
  let loadCalls = 0;
  let failSnapshot = snapshotFail;
  let failFeatures = featureFail;
  let currentKnownChats = [...knownChats];
  let currentFeatureResponse = featureResponse;
  let lastMarkup = '';
  const renders = [];
  const toasts = [];
  const snapshotCalls = [];
  const scope = {
    data: null, login: null, monitor: null, models: null, presets: [],
    thoughts: null, storage: null, featureData: { memoryHub: oldHub, knownChats: currentKnownChats },
    deviceProfileData: null, hubSelection, hubPreview: oldHub,
    hubSearchResult: '旧搜索结果', lastSnapshotAt: 0,
    hubSnapshotState, hubSnapshotReadyKey: hubSelection, hubSnapshotRequestKey: '', hubSnapshotSeq: 0,
    mobileUiPolicy: () => {}, initNavigation: () => {},
    renderPill: () => {}, renderPane: () => { lastMarkup = scope.sharedMemoryMarkup(); renders.push(lastMarkup); },
    toast: (message) => toasts.push(String(message)),
    $: () => null,
    esc: (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'),
    notesLabel: (key) => String(key),
    api: async (method, endpoint, payload = {}) => {
      if (method === 'GET') {
        if (endpoint === '/im-bridge/settings') return {};
        if (endpoint === '/im-bridge/login') return {};
        if (endpoint === '/im-bridge/messages') return {};
        if (endpoint === '/im-bridge/models') return {};
        if (endpoint === '/im-bridge/presets') return { presets: [] };
        if (endpoint === '/im-bridge/thoughts') return {};
        if (endpoint === '/im-bridge/storage') return {};
        if (endpoint === '/im-bridge/features') {
          if (failFeatures) throw new Error('features unavailable');
          if (currentFeatureResponse !== undefined) return currentFeatureResponse;
          return { memoryHub: oldHub, knownChats: currentKnownChats };
        }
        if (endpoint === '/im-bridge/device-profiles') return {};
        throw new Error('unexpected GET ' + endpoint);
      }
      if (method === 'POST' && endpoint === '/im-bridge/features/memory-hub') {
        if (payload.action === 'search') return { result: { text: '找到' } };
        if (payload.action === 'snapshot') {
          snapshotCalls.push({ ...payload });
          if (snapshotHandler) return snapshotHandler({ ...payload }, snapshotCalls.length);
          if (failSnapshot) throw new Error('snapshot unavailable');
          return { memoryHub: hubs[payload.key] || newHub };
        }
        if (writeHandler) return writeHandler({ ...payload }, snapshotCalls.length);
        return { ok: true, result: { changed: true } };
      }
      throw new Error('unexpected API ' + method + ' ' + endpoint);
    }
  };
  scope.getValidHubKeys = makeWithFunction(scope, consoleHubKeysText);
  scope.sharedMemoryMarkup = makeWithFunction(scope, consoleMarkupText);
  scope.requestHubSnapshot = makeWithFunction(scope, consoleRequestText);
  scope.retrySharedMemory = makeWithFunction(scope, consoleRetryText);
  const actualLoad = makeWithFunction(scope, consoleLoadText);
  scope.load = async () => { loadCalls++; return actualLoad(); };
  const act = makeWithFunction(scope, consoleActText);
  return {
    scope, act, oldHub, newHub, renders, toasts, snapshotCalls,
    get loadCalls() { return loadCalls; },
    get lastMarkup() { return lastMarkup; },
    setSnapshotFail(value) { failSnapshot = !!value; },
    setFeatureFail(value) { failFeatures = !!value; },
    setFeatureResponse(value) { currentFeatureResponse = value; },
    setKnownChats(value) {
      currentKnownChats = [...value];
      if (scope.featureData) scope.featureData.knownChats = currentKnownChats;
    },
    async run(action, extra) {
      try { return { ok: true, value: await act(action, extra) }; }
      catch (e) { toasts.push(String(e.message)); return { ok: false, value: false, error: e.message }; }
    },
    render() { scope.renderPane(); return lastMarkup; },
    retry() { return scope.retrySharedMemory(); },
    request(key) { if (key !== undefined) scope.hubSelection = String(key); return scope.requestHubSnapshot(scope.hubSelection); }
  };
}

async function testR6() {
  try {
    const h = createConsoleHarness();
    const before = h.scope.hubPreview;
    await h.act('search', { query: 'x' });
    assert.equal(h.scope.hubPreview, before);
    assert.equal(h.scope.hubSearchResult, '找到');
    pass('R6-01', 'R6_frontend', 'search 成功：更新搜索结果，不覆盖 snapshot', 'extracted-real-mock', 'hubPreview 保持原对象；hubSearchResult=找到');
  } catch (e) { fail('R6-01', 'R6_frontend', 'search 成功：更新搜索结果，不覆盖 snapshot', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness();
    await h.act('snapshot');
    assert.equal(h.scope.hubPreview, h.newHub);
    pass('R6-02', 'R6_frontend', 'snapshot 成功：更新 hubPreview', 'extracted-real-mock', 'hubPreview 指向新 snapshot');
  } catch (e) { fail('R6-02', 'R6_frontend', 'snapshot 成功：更新 hubPreview', 'extracted-real-mock', e); }

  for (const [id, action, label] of [
    ['R6-03', 'forget', 'forget 成功：触发 load'],
    ['R6-04', 'clear', 'clear 成功：触发 load'],
    ['R6-05', 'consolidate', 'consolidate 成功：触发 load']
  ]) {
    try {
      const h = createConsoleHarness();
      await h.act(action, { id: 'fact-1' });
      assert.equal(h.loadCalls, 1);
      assert.equal(h.scope.hubPreview, h.newHub);
      pass(id, 'R6_frontend', label, 'extracted-real-mock', `load 调用=${h.loadCalls}；hubPreview 更新`);
    } catch (e) { fail(id, 'R6_frontend', label, 'extracted-real-mock', e); }
  }

  try {
    const h = createConsoleHarness();
    await h.act('forget', { id: 'fact-1' });
    assert.equal(h.scope.featureData.memoryHub, h.oldHub);
    assert.equal(h.scope.hubPreview, h.newHub);
    assert.equal(h.scope.hubSearchResult, '');
    pass('R6-06', 'R6_frontend', 'load 后使用最新 snapshot，不继续使用旧 facts', 'extracted-real-mock', 'featureData 旧快照仍在，但渲染用 hubPreview 新快照');
  } catch (e) { fail('R6-06', 'R6_frontend', 'load 后使用最新 snapshot，不继续使用旧 facts', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ snapshotFail: true });
    await assert.rejects(() => h.act('forget', { id: 'fact-1' }), /最新记忆快照读取失败/);
    assert.equal(h.scope.hubSnapshotState, 'error');
    assert.equal(h.scope.hubPreview, null);
    assert.match(h.lastMarkup, /最新记忆快照读取失败，请重试/);
    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
    pass('R6-07', 'R6_frontend', 'snapshot 刷新失败时，不得静默把旧快照当作最新结果', 'extracted-real-mock', '最终渲染为 error；hubPreview=null；旧事实不出现');
  } catch (e) { fail('R6-07', 'R6_frontend', 'snapshot 刷新失败时，不得静默把旧快照当作最新结果', 'extracted-real-mock', e); }
}

async function testR6FinalRender() {
  try {
    const h = createConsoleHarness();
    await h.act('snapshot');
    assert.equal(h.scope.hubSnapshotState, 'ready');
    assert.match(h.lastMarkup, /新事实可见/);
    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
    pass('R6-08', 'R6_frontend', 'snapshot 成功：最终渲染只显示最新 facts', 'extracted-real-mock', 'ready；新事实出现，旧事实不出现');
  } catch (e) { fail('R6-08', 'R6_frontend', 'snapshot 成功：最终渲染只显示最新 facts', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ snapshotFail: true });
    await h.scope.load();
    assert.equal(h.scope.hubSnapshotState, 'error');
    assert.match(h.lastMarkup, /最新记忆快照读取失败，请重试/);
    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
    pass('R6-09', 'R6_frontend', '普通页面加载 snapshot 失败：最终渲染显示明确 error，不显示旧 facts', 'extracted-real-mock', 'load 后 error；旧事实不出现');
  } catch (e) { fail('R6-09', 'R6_frontend', 'snapshot 失败：最终渲染显示明确 error，不显示旧 facts', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ snapshotFail: true });
    await assert.rejects(() => h.act('snapshot'), /最新记忆快照读取失败/);
    h.scope.hubPreview = h.oldHub;
    h.scope.featureData.memoryHub = h.oldHub;
    assert.match(h.lastMarkup, /最新记忆快照读取失败，请重试/);
    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
    pass('R6-10', 'R6_frontend', 'error 状态即使内存仍有旧 preview，也不得回退旧 featureData.memoryHub', 'extracted-real-mock', '旧 preview 与旧 featureData 均存在，但最终渲染仍不显示旧事实');
  } catch (e) { fail('R6-10', 'R6_frontend', 'error 状态即使内存仍有旧 preview，也不得回退旧 featureData.memoryHub', 'extracted-real-mock', e); }

  for (const [id, action, label] of [
    ['R6-11', 'forget', 'forget 失败：最终渲染 error，不显示旧 facts'],
    ['R6-12', 'clear', 'clear 失败：最终渲染 error，不显示旧 facts'],
    ['R6-13', 'consolidate', 'consolidate 失败：最终渲染 error，不显示旧 facts']
  ]) {
    try {
      const h = createConsoleHarness({ snapshotFail: true });
      await assert.rejects(() => h.act(action, { id: 'fact-1' }), /最新记忆快照读取失败/);
      assert.equal(h.scope.hubSnapshotState, 'error');
      assert.match(h.lastMarkup, /最新记忆快照读取失败，请重试/);
      assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
      pass(id, 'R6_frontend', label, 'extracted-real-mock', '最终渲染 error；旧事实不出现');
    } catch (e) { fail(id, 'R6_frontend', label, 'extracted-real-mock', e); }
  }

  try {
    const h = createConsoleHarness({ snapshotFail: true });
    await assert.rejects(() => h.act('snapshot'), /最新记忆快照读取失败/);
    assert.match(h.lastMarkup, /最新记忆快照读取失败，请重试/);
    h.setSnapshotFail(false);
    await h.act('snapshot');
    assert.equal(h.scope.hubSnapshotState, 'ready');
    assert.match(h.lastMarkup, /新事实可见/);
    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
    pass('R6-14', 'R6_frontend', '失败后再次刷新成功：从 error 恢复 ready，并显示新 facts', 'extracted-real-mock', 'error→ready；旧事实不出现');
  } catch (e) { fail('R6-14', 'R6_frontend', '失败后再次刷新成功：从 error 恢复 ready，并显示新 facts', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ knownChats: ['private:10001', 'group:20001'], newHubKey: 'group:20001' });
    h.scope.hubSelection = 'private:10001';
    h.scope.hubPreview = h.oldHub;
    h.scope.hubSnapshotState = 'ready';
    h.scope.hubSelection = 'group:20001';
    await h.act('snapshot');
    assert.equal(h.scope.hubSnapshotState, 'ready');
    assert.match(h.lastMarkup, /新事实可见/);
    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
    pass('R6-15', 'R6_frontend', '切换对话：最终渲染使用新对话 snapshot，不串旧 facts', 'extracted-real-mock', '新事实出现；旧对话事实不出现');
  } catch (e) { fail('R6-15', 'R6_frontend', '切换对话：最终渲染使用新对话 snapshot，不串旧 facts', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ featureFail: true });
    h.scope.data = { status: {} };
    await h.scope.load();
    assert.equal(h.scope.hubSnapshotState, 'error');
    assert.equal(h.scope.hubPreview, null);
    assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
    assert.match(h.lastMarkup, /hubFeaturesRetry/);
    assert.doesNotMatch(h.lastMarkup, /暂无可查看的对话记忆/);
    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
    pass('R6-16', 'R6_frontend', '普通页面 features 接口失败：error + 重试，不显示空列表', 'extracted-real-mock', 'features 失败后 error；重试按钮存在；不回退旧 facts');
  } catch (e) { fail('R6-16', 'R6_frontend', '普通页面 features 接口失败：error + 重试，不显示空列表', 'extracted-real-mock', e); }
}


async function testR6FailClosed() {
  try {
    const h = createConsoleHarness({ knownChats: [], hubSelection: '', hubSnapshotState: 'ready' });
    const markup = h.render();
    assert.equal(h.scope.hubSelection, '');
    assert.equal(h.scope.hubPreview, null);
    assert.match(markup, /暂无可查看的对话记忆/);
    assert.doesNotMatch(markup, /旧事实不可出现|旧搜索结果/);
    pass('R6-17', 'R6_frontend', '初始空 selection 且无有效 key：渲染空状态，不显示旧 facts', 'extracted-real-mock', '空状态；旧 facts 不出现');
  } catch (e) { fail('R6-17', 'R6_frontend', '初始空 selection 且无有效 key：渲染空状态，不显示旧 facts', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ hubSelection: '', hubSnapshotState: 'idle', knownChats: ['private:10001'] });
    const markup = h.render();
    assert.equal(h.scope.hubSelection, 'private:10001');
    assert.equal(h.scope.hubSnapshotState, 'loading');
    assert.match(markup, /正在读取最新记忆快照/);
    assert.doesNotMatch(markup, /旧事实不可出现/);
    const ok = await h.request();
    assert.equal(ok, true);
    assert.equal(h.scope.hubSnapshotState, 'ready');
    assert.match(h.lastMarkup, /新事实可见/);
    pass('R6-18', 'R6_frontend', '初始空 selection 且有有效 key：选首个 key，先 loading，再显式 snapshot', 'extracted-real-mock', 'loading→ready；未继承旧 facts');
  } catch (e) { fail('R6-18', 'R6_frontend', '初始空 selection 且有有效 key：选首个 key，先 loading，再显式 snapshot', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ snapshotFail: true, hubSelection: 'private:10001', hubSnapshotState: 'idle' });
    const ok = await h.request();
    assert.equal(ok, false);
    assert.equal(h.scope.hubSnapshotState, 'error');
    assert.match(h.lastMarkup, /最新记忆快照读取失败，请重试/);
    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
    pass('R6-19', 'R6_frontend', '初始 snapshot 失败：error，且不显示旧 facts', 'extracted-real-mock', 'error；旧 facts 不出现');
  } catch (e) { fail('R6-19', 'R6_frontend', '初始 snapshot 失败：error，且不显示旧 facts', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ hubSelection: 'private:10001', hubSnapshotState: 'ready' });
    h.scope.hubPreview = null;
    h.scope.hubSnapshotReadyKey = '';
    const markup = h.render();
    assert.equal(h.scope.hubSnapshotState, 'loading');
    assert.match(markup, /正在读取最新记忆快照/);
    assert.doesNotMatch(markup, /旧事实不可出现/);
    pass('R6-20', 'R6_frontend', 'featureData.memoryHub 不再作为 facts 显示来源', 'extracted-real-mock', '旧 featureData 存在，但渲染只进入 loading');
  } catch (e) { fail('R6-20', 'R6_frontend', 'featureData.memoryHub 不再作为 facts 显示来源', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ knownChats: ['private:10001', 'group:20001'], hubSelection: 'private:99999', hubSnapshotState: 'error' });
    const markup = h.render();
    assert.equal(h.scope.hubSelection, 'private:10001');
    assert.equal(h.scope.hubSnapshotState, 'loading');
    assert.equal(h.scope.hubPreview, null);
    assert.match(markup, /正在读取最新记忆快照/);
    assert.doesNotMatch(markup, /最新记忆快照读取失败，请重试/);
    const ok = await h.request();
    assert.equal(ok, true);
    assert.match(h.lastMarkup, /新事实可见/);
    pass('R6-21', 'R6_frontend', 'error 下 selection 失效：改选新 key、清 preview、loading、显式 snapshot，不重置 idle', 'extracted-real-mock', 'error→loading→ready；未回 idle');
  } catch (e) { fail('R6-21', 'R6_frontend', 'error 下 selection 失效：改选新 key、清 preview、loading、显式 snapshot，不重置 idle', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ knownChats: [], hubSelection: '', hubSnapshotState: 'idle' });
    h.scope.hubPreview = h.oldHub;
    const markup = h.render();
    assert.match(markup, /暂无可查看的对话记忆/);
    assert.doesNotMatch(markup, /旧事实不可出现/);
    pass('R6-22', 'R6_frontend', 'knownChats 为空：显示空状态，不渲染旧 preview', 'extracted-real-mock', '空状态；旧 preview 不显示');
  } catch (e) { fail('R6-22', 'R6_frontend', 'knownChats 为空：显示空状态，不渲染旧 preview', 'extracted-real-mock', e); }

  try {
    const A = 'private:10001', B = 'group:20001';
    const hubs = {
      [A]: { available: true, meta: { key: A }, facts: [{ id: 'a', text: 'A事实' }] },
      [B]: { available: true, meta: { key: B }, facts: [{ id: 'b', text: 'B事实' }] }
    };
    const h = createConsoleHarness({ knownChats: [A, B], hubs, hubSelection: A, newHubKey: A });
    await h.request(A);
    await h.request(B);
    assert.equal(h.scope.hubSelection, B);
    assert.match(h.lastMarkup, /B事实/);
    assert.doesNotMatch(h.lastMarkup, /A事实|旧事实不可出现/);
    pass('R6-23', 'R6_frontend', 'A→B 切换：最终只渲染 B 的 facts', 'extracted-real-mock', 'B facts 出现；A/旧 facts 不出现');
  } catch (e) { fail('R6-23', 'R6_frontend', 'A→B 切换：最终只渲染 B 的 facts', 'extracted-real-mock', e); }

  try {
    const A = 'private:10001', B = 'group:20001';
    const hubs = {
      [A]: { available: true, meta: { key: A }, facts: [{ id: 'a', text: 'A慢响应事实' }] },
      [B]: { available: true, meta: { key: B }, facts: [{ id: 'b', text: 'B新结果事实' }] }
    };
    let resolveA;
    const slowA = new Promise(resolve => { resolveA = resolve; });
    const h = createConsoleHarness({
      knownChats: [A, B], hubs, hubSelection: A, newHubKey: A,
      snapshotHandler: (payload) => payload.key === A ? slowA : Promise.resolve({ memoryHub: hubs[B] })
    });
    h.scope.hubSelection = A;
    const pendingA = h.request(A);
    h.scope.hubSelection = B;
    await h.request(B);
    resolveA({ memoryHub: hubs[A] });
    await pendingA;
    assert.equal(h.scope.hubSnapshotState, 'ready');
    assert.match(h.lastMarkup, /B新结果事实/);
    assert.doesNotMatch(h.lastMarkup, /A慢响应事实|旧事实不可出现/);
    pass('R6-24', 'R6_frontend', 'A 慢响应晚于 B：旧响应不得覆盖 B 结果', 'extracted-real-mock', '最终仍为 B；A 晚到被序号/key 校验丢弃');
  } catch (e) { fail('R6-24', 'R6_frontend', 'A 慢响应晚于 B：旧响应不得覆盖 B 结果', 'extracted-real-mock', e); }

  try {
    const A = 'private:10001', B = 'group:20001';
    const hubs = {
      [A]: { available: true, meta: { key: A }, facts: [{ id: 'a', text: 'A事实不可串入' }] },
      [B]: { available: true, meta: { key: B }, facts: [{ id: 'b', text: 'B事实' }] }
    };
    const h = createConsoleHarness({
      knownChats: [A, B], hubs, hubSelection: A, newHubKey: A,
      snapshotHandler: (payload) => payload.key === A ? Promise.resolve({ memoryHub: hubs[A] }) : Promise.reject(new Error('B snapshot failed'))
    });
    await h.request(A);
    await h.request(B);
    assert.equal(h.scope.hubSnapshotState, 'error');
    assert.match(h.lastMarkup, /最新记忆快照读取失败，请重试/);
    assert.doesNotMatch(h.lastMarkup, /A事实不可串入|旧事实不可出现/);
    pass('R6-25', 'R6_frontend', 'B 失败：error 且不显示 A 或旧 facts', 'extracted-real-mock', 'error；A/旧 facts 不出现');
  } catch (e) { fail('R6-25', 'R6_frontend', 'B 失败：error 且不显示 A 或旧 facts', 'extracted-real-mock', e); }

  try {
    const B = 'group:20001';
    const hubs = { [B]: { available: true, meta: { key: B }, facts: [{ id: 'b', text: 'B重试成功事实' }] } };
    let fail = true;
    const h = createConsoleHarness({
      knownChats: [B], hubs, hubSelection: B, newHubKey: B,
      snapshotHandler: () => fail ? Promise.reject(new Error('B snapshot failed')) : Promise.resolve({ memoryHub: hubs[B] })
    });
    await h.request(B);
    assert.equal(h.scope.hubSnapshotState, 'error');
    fail = false;
    const ok = await h.request(B);
    assert.equal(ok, true);
    assert.equal(h.scope.hubSnapshotState, 'ready');
    assert.match(h.lastMarkup, /B重试成功事实/);
    pass('R6-26', 'R6_frontend', 'B 失败后重试成功：error→ready，显示新 facts', 'extracted-real-mock', '重试针对当前有效 selection');
  } catch (e) { fail('R6-26', 'R6_frontend', 'B 失败后重试成功：error→ready，显示新 facts', 'extracted-real-mock', e); }

  try {
    for (const action of ['forget', 'clear', 'consolidate']) {
      const h = createConsoleHarness({ snapshotFail: true, hubSelection: 'private:10001' });
      await assert.rejects(() => h.act(action, { id: 'fact-1' }), /最新记忆快照读取失败/);
      assert.equal(h.scope.hubSnapshotState, 'error');
      assert.match(h.lastMarkup, /最新记忆快照读取失败，请重试/);
      assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
    }
    pass('R6-27', 'R6_frontend', 'forget/clear/consolidate 后刷新失败：均 error，不显示旧 facts', 'extracted-real-mock', '三种写操作刷新失败均 fail-closed');
  } catch (e) { fail('R6-27', 'R6_frontend', 'forget/clear/consolidate 后刷新失败：均 error，不显示旧 facts', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ knownChats: [], hubSelection: '', hubSnapshotState: 'error' });
    const markup = h.render();
    assert.match(markup, /暂无可查看的对话记忆/);
    assert.doesNotMatch(markup, /旧事实不可出现|最新记忆快照读取失败/);
    pass('R6-28', 'R6_frontend', '无有效 key：空状态优先于 error，不显示旧 facts', 'extracted-real-mock', '空状态；旧 facts 不出现');
  } catch (e) { fail('R6-28', 'R6_frontend', '无有效 key：空状态优先于 error，不显示旧 facts', 'extracted-real-mock', e); }
}

function testR7() {
  const cases = [
    {
      id: 'R7-01', name: '“今天穿什么” + stored=null：不写盘',
      request: '今天穿什么', storedExists: false,
      check: (v, h) => { assert.equal(h.saveCalls, 0); assert.equal(v.source, 'unknown'); }
    },
    {
      id: 'R7-02', name: '“我今天买了红衣服” + stored=null：不写盘',
      request: '我今天买了红衣服', storedExists: false,
      check: (v, h) => { assert.equal(h.saveCalls, 0); }
    },
    {
      id: 'R7-03', name: '普通聊天：不写盘',
      request: '你好，今天过得怎么样', storedExists: false,
      check: (v, h) => { assert.equal(h.saveCalls, 0); }
    },
    {
      id: 'R7-04', name: '模型出站回复中有红色衣服：不得建立持久化状态',
      request: '今天穿什么', storedExists: false,
      messages: [{ chat: 'private:10001', accountId: 'acct1', personaId: 'p1', time: DAY, dir: 'out', delivery: 'sent', text: '我今天穿红色衣服' }],
      check: (v, h) => { assert.equal(h.saveCalls, 0); assert.notEqual(v.source, 'recent-confirmed-reply'); }
    },
    {
      id: 'R7-05', name: '号主明确“换上红色衣服”：允许写盘',
      request: '换上红色衣服', storedExists: false,
      check: (v, h) => { assert.equal(h.saveCalls, 1); assert.equal(v.source, 'owner-request'); assert.equal(h.stateMap[h.id].outfit, '红色衣服'); }
    },
    {
      id: 'R7-06', name: '号主明确“换成蓝色连衣裙”：允许写盘',
      request: '换成蓝色连衣裙', storedExists: false,
      check: (v, h) => { assert.equal(h.saveCalls, 1); assert.equal(v.source, 'owner-request'); assert.equal(h.stateMap[h.id].outfit, '蓝色连衣裙'); }
    },
    {
      id: 'R7-07', name: '可靠 schedule 服装：只读上下文，不写盘',
      request: '今天穿什么', storedExists: false,
      scene: { date: DAY, phase: 'day', start: 9, requestId: 'schedule-1', outfit: '深蓝色衬衫' },
      check: (v, h) => { assert.equal(h.saveCalls, 0); assert.equal(v.source, 'schedule'); assert.equal(Object.prototype.hasOwnProperty.call(h.stateMap, h.id), false); }
    },
    {
      id: 'R7-08', name: '不可靠 schedule 服装：不写盘',
      request: '今天穿什么', storedExists: false,
      scene: { date: DAY, phase: 'day', outfit: '沿用昨天的黑色外套' },
      check: (v, h) => { assert.equal(h.saveCalls, 0); }
    },
    {
      id: 'R7-09', name: 'outfit 为空：不写盘',
      request: '今天穿什么', storedExists: false,
      scene: { date: DAY, phase: 'day' },
      check: (v, h) => { assert.equal(h.saveCalls, 0); assert.equal(v.outfit, ''); }
    },
    {
      id: 'R7-10', name: '子 Agent：不写盘',
      request: '换上红色衣服', storedExists: false, agentKey: 'agent:sub',
      check: (v, h) => { assert.equal(h.saveCalls, 0); }
    },
    {
      id: 'R7-11', name: '群聊：不写盘',
      request: '换上红色衣服', storedExists: false, chat: baseChat({ key: 'group:20001', kind: 'group', isOwner: true }),
      check: (v, h) => { assert.equal(h.saveCalls, 0); }
    },
    {
      id: 'R7-12', name: '非号主私聊：不写盘',
      request: '换上红色衣服', storedExists: false, chat: baseChat({ key: 'private:10002', isOwner: false }),
      check: (v, h) => { assert.equal(h.saveCalls, 0); }
    },
    {
      id: 'R7-13', name: '状态值未变化：不写盘',
      request: '换上红色衣服', storedExists: true,
      stored: { day: DAY, outfit: '红色衣服', source: 'owner-request' },
      check: (v, h) => { assert.equal(h.saveCalls, 0); }
    },
    {
      id: 'R7-14', name: '属性排列顺序不同但语义相同：不写盘',
      request: '换上红色衣服', storedExists: true,
      stored: { source: 'owner-request', outfit: '红色衣服', day: DAY },
      check: (v, h) => { assert.equal(h.saveCalls, 0); }
    },
    {
      id: 'R7-15', name: 'saveFeatures 成功：保留新状态',
      request: '换上红色衣服', storedExists: true,
      stored: { day: DAY, outfit: '蓝色衣服', source: 'owner-request' },
      check: (v, h) => { assert.equal(h.saveCalls, 1); assert.equal(h.stateMap[h.id].outfit, '红色衣服'); }
    },
    {
      id: 'R7-16', name: 'saveFeatures 失败：恢复原状态',
      request: '换上红色衣服', storedExists: true, saveOk: false,
      stored: { day: DAY, outfit: '蓝色衣服', source: 'owner-request' },
      check: (v, h) => { assert.equal(h.saveCalls, 1); assert.deepEqual(h.stateMap[h.id], { day: DAY, outfit: '蓝色衣服', source: 'owner-request' }); assert.match(h.logs.join('\n'), /memory state restored/); }
    },
    {
      id: 'R7-17', name: '原本无记录且保存失败：删除临时新记录',
      request: '换上红色衣服', storedExists: false, saveOk: false,
      check: (v, h) => { assert.equal(h.saveCalls, 1); assert.equal(Object.prototype.hasOwnProperty.call(h.stateMap, h.id), false); }
    }
  ];
  for (const c of cases) {
    try {
      const h = createIndexHarness(c);
      const value = h.call(c.request);
      c.check(value, h);
      pass(c.id, 'R7_outfit', c.name, 'extracted-real-mock', `source=${value?.source ?? ''}, outfit=${value?.outfit ?? ''}, saveCalls=${h.saveCalls}`);
    } catch (e) { fail(c.id, 'R7_outfit', c.name, 'extracted-real-mock', e); }
  }

  try {
    const h = createIndexHarness({ scene: { date: DAY, phase: 'day', start: 9, outfit: '模型计划中的深蓝衬衫', actual: false, planned: true, simulated: true, requestId: 'planned-1' } });
    const v = h.call('今天穿什么');
    assert.equal(h.saveCalls, 0);
    assert.equal(v.source, 'schedule');
    pass('R7-18', 'R7_schedule_provenance', '计划场景 actual:false：即使有 outfit，也不写盘', 'extracted-real-mock', 'source=schedule；saveCalls=0');
  } catch (e) { fail('R7-18', 'R7_schedule_provenance', '计划场景 actual:false：即使有 outfit，也不写盘', 'extracted-real-mock', e); }

  try {
    const h = createIndexHarness({ scene: { date: DAY, phase: 'day', start: 9, outfit: '运行中的活动服装', actual: true, planned: false, simulated: true, state: 'running' } });
    const v = h.call('今天穿什么');
    assert.equal(h.saveCalls, 0);
    assert.equal(v.source, 'schedule');
    pass('R7-19', 'R7_schedule_provenance', 'actual:true 但只是 running 活动：仍不写盘', 'extracted-real-mock', 'actual 仅表示已开始，不是完成证据；saveCalls=0');
  } catch (e) { fail('R7-19', 'R7_schedule_provenance', 'actual:true 但只是 running 活动：仍不写盘', 'extracted-real-mock', e); }

  try {
    assert.match(sourceLifeMemory, /simulated:true,planned:true,actual:false/);
    assert.match(sourceLifeMemory, /return planned;/);
    assert.match(sourceLifeMemory, /没有用户新请求打扰/);
    pass('R7-20', 'R7_schedule_provenance', '源码证据：plannedScene 标记 actual:false，lifeScene 可回退 planned', 'structural', 'plannedScene 返回计划标记；lifeScene 在无运行 activity 时 return planned');
  } catch (e) { fail('R7-20', 'R7_schedule_provenance', '源码证据：plannedScene 标记 actual:false，lifeScene 可回退 planned', 'structural', e); }

  try {
    assert.match(sourceLifeMemory, /依据已有模拟日程补全/);
    assert.match(sourceLifeMemory, /slot\.outfit=outfit/);
    pass('R7-21', 'R7_schedule_provenance', '源码证据：ensurePhotoScene 可由模型补全 slot.outfit，不是实际穿着证据', 'structural', '模型补全 prompt + 写回 slot 证据存在');
  } catch (e) { fail('R7-21', 'R7_schedule_provenance', '源码证据：ensurePhotoScene 可由模型补全 slot.outfit，不是实际穿着证据', 'structural', e); }

  try {
    const history = [{ chat: 'private:10001', accountId: 'acct1', personaId: 'p1', time: 1, dir: 'out', delivery: 'sent', text: '我今天穿红色衣服', request: '今天穿什么衣服' }];
    const withHistory = sharedPersonaOutfit({ stored: null, day: DAY, scene: {}, history, request: '今天穿什么衣服', owner: true, baseline: '' });
    const withoutHistory = sharedPersonaOutfit({ stored: null, day: DAY, scene: {}, history: [], request: '今天穿什么衣服', owner: true, baseline: '' });
    assert.equal(withHistory.source, 'recent-confirmed-reply');
    assert.equal(withoutHistory.source, 'unknown');
    pass('PURE-01', 'R7_outfit', '纯函数：出站回复可被旧 history 读取，空 history 不读取', 'pure-real', `withHistory=${withHistory.source}; withoutHistory=${withoutHistory.source}`);
  } catch (e) { fail('PURE-01', 'R7_outfit', '纯函数：出站回复可被旧 history 读取，空 history 不读取', 'pure-real', e); }

  try {
    const owner = sharedPersonaOutfit({ stored: null, day: DAY, scene: {}, history: [], request: '换上红色衣服', owner: true, baseline: '' });
    const schedule = sharedPersonaOutfit({ stored: null, day: DAY, scene: { date: DAY, phase: 'day', start: 9, requestId: 's1', outfit: '深蓝色衬衫' }, history: [], request: '今天穿什么', owner: true, baseline: '' });
    assert.equal(owner.source, 'owner-request');
    assert.equal(schedule.source, 'schedule');
    pass('PURE-02', 'R7_outfit', '纯函数：owner-request 与 schedule 来源仍可识别', 'pure-real', 'owner=owner-request; schedule=schedule');
  } catch (e) { fail('PURE-02', 'R7_outfit', '纯函数：owner-request 与 schedule 来源仍可识别', 'pure-real', e); }

  try {
    const v = sharedPersonaOutfit({ stored: { day: DAY, outfit: '红色衣服', headwear: '红发夹', source: 'owner-request', sceneKey: 'k1' }, day: DAY, scene: {}, history: [], request: '今天穿什么衣服', owner: false, baseline: '' });
    assert.ok(Object.prototype.hasOwnProperty.call(v, 'day'));
    assert.ok(Object.prototype.hasOwnProperty.call(v, 'outfit'));
    assert.ok(Object.prototype.hasOwnProperty.call(v, 'source'));
    assert.ok(Object.prototype.hasOwnProperty.call(v, 'headwear'));
    assert.ok(Object.prototype.hasOwnProperty.call(v, 'sceneKey'));
    pass('PURE-03', 'R7_outfit', '纯函数：返回状态字段 day/outfit/source/headwear/sceneKey 可序列化', 'pure-real', JSON.stringify(v));
  } catch (e) { fail('PURE-03', 'R7_outfit', '纯函数：返回状态字段 day/outfit/source/headwear/sceneKey 可序列化', 'pure-real', e); }
}

async function testR6WriteRefresh() {
  const successText = {
    forget: '已停止召回这条记忆',
    clear: '已停止召回本对话的已有记忆',
    consolidate: '整理结束，可查看反思与来源'
  };
  const failCases = [
    ['R6-29', 'forget', 'forget 成功但 snapshot 失败：不得显示成功提示'],
    ['R6-30', 'clear', 'clear 成功但 snapshot 失败：不得显示成功提示'],
    ['R6-31', 'consolidate', 'consolidate 成功但 snapshot 失败：不得显示成功提示']
  ];
  for (const [id, action, name] of failCases) {
    try {
      const h = createConsoleHarness({ snapshotFail: true });
      const r = await h.run(action, { id: 'fact-1' });
      assert.equal(r.ok, false);
      assert.match(r.error, /最新记忆快照读取失败，请重试/);
      assert.equal(h.scope.hubSnapshotState, 'error');
      assert.equal(h.scope.hubPreview, null);
      assert.match(h.lastMarkup, /最新记忆快照读取失败，请重试/);
      assert.match(h.lastMarkup, /hubSnapshotRetry/);
      assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
      assert.ok(!h.toasts.includes(successText[action]), '失败时不应出现成功提示');
      pass(id, 'R6_frontend', name, 'extracted-real-mock', `toast=${h.toasts.join('|') || '(none)'}; markup=error+retry`);
    } catch (e) { fail(id, 'R6_frontend', name, 'extracted-real-mock', e); }
  }

  try {
    for (const action of ['forget', 'clear', 'consolidate']) {
      const h = createConsoleHarness();
      const r = await h.run(action, { id: 'fact-1' });
      assert.equal(r.ok, true);
      assert.equal(h.scope.hubSnapshotState, 'ready');
      assert.equal(h.scope.hubSnapshotReadyKey, h.scope.hubSelection);
      assert.match(h.lastMarkup, /新事实可见/);
      assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
      assert.ok(h.toasts.includes(successText[action]), '成功时应出现对应成功提示');
    }
    pass('R6-32', 'R6_frontend', 'forget/clear/consolidate 刷新成功：均提示成功', 'extracted-real-mock', '三种操作均 ready 且出现对应成功 toast');
  } catch (e) { fail('R6-32', 'R6_frontend', 'forget/clear/consolidate 刷新成功：均提示成功', 'extracted-real-mock', e); }

  try {
    const A = 'private:10001', B = 'group:20001';
    const hubs = {
      [A]: { available: true, meta: { key: A }, facts: [{ id: 'a', text: 'A事实' }] },
      [B]: { available: true, meta: { key: B }, facts: [{ id: 'b', text: 'B事实' }] }
    };
    let resolveWrite;
    const slowWrite = new Promise(resolve => { resolveWrite = resolve; });
    const h = createConsoleHarness({
      knownChats: [A, B], hubs, hubSelection: A, newHubKey: A,
      writeHandler: (payload) => payload.key === A ? slowWrite : Promise.resolve({ ok: true })
    });
    await h.request(A);
    const pendingA = h.act('forget', { id: 'a' });
    await h.request(B);
    resolveWrite({ ok: true });
    const resultA = await pendingA;
    assert.equal(resultA, false);
    assert.equal(h.scope.hubSelection, B);
    assert.equal(h.scope.hubSnapshotState, 'ready');
    assert.equal(h.scope.hubSnapshotReadyKey, B);
    assert.match(h.lastMarkup, /B事实/);
    assert.doesNotMatch(h.lastMarkup, /A事实|旧事实不可出现/);
    assert.ok(!h.toasts.includes(successText.forget), '切换后旧操作不得提示新 key 成功');
    pass('R6-33', 'R6_frontend', '快速切换 key 后旧写操作不影响新 key 状态和提示', 'extracted-real-mock', 'B 保持 ready；无 A 的成功提示');
  } catch (e) { fail('R6-33', 'R6_frontend', '快速切换 key 后旧写操作不影响新 key 状态和提示', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ knownChats: [], hubSelection: '', hubSnapshotState: 'idle' });
    const r = await h.run('consolidate');
    assert.equal(r.ok, false);
    assert.match(r.error, /暂无可查看的对话记忆/);
    assert.equal(h.scope.hubSnapshotState, 'idle');
    assert.match(h.lastMarkup, /暂无可查看的对话记忆/);
    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现|新事实可见/);
    assert.ok(!h.toasts.includes(successText.consolidate), '空 key 不得误报成功');
    pass('R6-34', 'R6_frontend', 'knownChats 为空：空状态且不误报快照成功', 'extracted-real-mock', '空状态；无成功提示');
  } catch (e) { fail('R6-34', 'R6_frontend', 'knownChats 为空：空状态且不误报快照成功', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ snapshotFail: true });
    const first = await h.run('consolidate');
    assert.equal(first.ok, false);
    assert.equal(h.scope.hubSnapshotState, 'error');
    assert.match(h.lastMarkup, /hubSnapshotRetry/);
    h.setSnapshotFail(false);
    const retry = await h.run('snapshot');
    assert.equal(retry.ok, true);
    assert.equal(h.scope.hubSnapshotState, 'ready');
    assert.equal(h.scope.hubSnapshotReadyKey, h.scope.hubSelection);
    assert.match(h.lastMarkup, /新事实可见/);
    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
    pass('R6-35', 'R6_frontend', 'snapshot 失败后点击重试成功：恢复 ready', 'extracted-real-mock', 'error→retry→ready；旧 facts 不出现');
  } catch (e) { fail('R6-35', 'R6_frontend', 'snapshot 失败后点击重试成功：恢复 ready', 'extracted-real-mock', e); }
}

async function testR8FeatureFailClosed() {
  const success = {
    forget: '已停止召回这条记忆',
    clear: '已停止召回本对话的已有记忆',
    consolidate: '整理结束，可查看反思与来源'
  };

  try {
    const h = createConsoleHarness({ featureFail: true });
    h.scope.data = { status: {} };
    await h.scope.load();
    assert.equal(h.scope.hubSnapshotState, 'error');
    assert.equal(h.scope.hubPreview, null);
    assert.equal(h.scope.hubSnapshotReadyKey, '');
    assert.equal(h.scope.hubSnapshotRequestKey, '');
    assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
    assert.match(h.lastMarkup, /id="hubFeaturesRetry"/);
    assert.doesNotMatch(h.lastMarkup, /暂无可查看的对话记忆/);
    pass('R8-01', 'R8_features_fail_closed', 'features GET 失败：普通页面 error + 重试按钮', 'extracted-real-mock', 'state=error；preview=null；渲染失败文案与重试按钮');
  } catch (e) { fail('R8-01', 'R8_features_fail_closed', 'features GET 失败：普通页面 error + 重试按钮', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ featureFail: true });
    h.scope.data = { status: {} };
    h.scope.hubPreview = h.oldHub;
    await h.scope.load();
    assert.doesNotMatch(h.lastMarkup, /暂无可查看的对话记忆/);
    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
    assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
    pass('R8-02', 'R8_features_fail_closed', 'features GET 失败：不显示空列表', 'extracted-real-mock', '空列表文案不出现；旧 facts 不出现');
  } catch (e) { fail('R8-02', 'R8_features_fail_closed', 'features GET 失败：不显示空列表', 'extracted-real-mock', e); }

  for (const [id, action] of [['R8-03', 'forget'], ['R8-04', 'clear'], ['R8-05', 'consolidate']]) {
    try {
      const h = createConsoleHarness();
      h.setFeatureFail(true);
      const r = await h.run(action, { id: 'fact-1' });
      assert.equal(r.ok, false);
      assert.match(r.error, /最新记忆快照读取失败，请重试/);
      assert.equal(h.scope.hubSnapshotState, 'error');
      assert.equal(h.scope.hubPreview, null);
      assert.equal(h.scope.hubSnapshotReadyKey, '');
      assert.equal(h.scope.hubSnapshotRequestKey, '');
      assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
      assert.match(h.lastMarkup, /hubFeaturesRetry/);
      assert.doesNotMatch(h.lastMarkup, /暂无可查看的对话记忆/);
      assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
      assert.ok(!h.toasts.includes(success[action]), 'features 失败时不得出现成功提示');
      pass(id, 'R8_features_fail_closed', `${action} 成功但 features GET 失败：error 且不提示成功`, 'extracted-real-mock', `error=${r.error}; toast=${h.toasts.join('|') || '(none)'}`);
    } catch (e) { fail(id, 'R8_features_fail_closed', `${action} 成功但 features GET 失败：error 且不提示成功`, 'extracted-real-mock', e); }
  }

  try {
    const h = createConsoleHarness({ featureFail: true });
    await h.scope.load();
    assert.equal(h.scope.hubSnapshotState, 'error');
    h.setFeatureFail(false);
    const r = await h.retry();
    assert.equal(r, true);
    assert.equal(h.loadCalls, 2);
    assert.equal(h.scope.hubSnapshotState, 'ready');
    assert.equal(h.scope.hubSnapshotReadyKey, h.scope.hubSelection);
    assert.ok(h.snapshotCalls.some(x => x.key === 'private:10001' && x.action === 'snapshot'));
    assert.match(h.lastMarkup, /新事实可见/);
    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现|对话记忆列表读取失败/);
    pass('R8-06', 'R8_features_fail_closed', 'features 恢复后重试：重新 load + snapshot，进入 ready', 'extracted-real-mock', `loadCalls=${h.loadCalls}; snapshotCalls=${h.snapshotCalls.length}; state=ready`);
  } catch (e) { fail('R8-06', 'R8_features_fail_closed', 'features 恢复后重试：重新 load + snapshot，进入 ready', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ featureFail: true });
    await h.scope.load();
    h.setFeatureFail(false);
    h.setKnownChats([]);
    const r = await h.retry();
    assert.equal(r, true);
    assert.equal(h.scope.hubSnapshotState, 'idle');
    assert.equal(h.scope.hubSelection, '');
    assert.equal(h.scope.hubPreview, null);
    assert.match(h.lastMarkup, /暂无可查看的对话记忆/);
    assert.doesNotMatch(h.lastMarkup, /对话记忆列表读取失败|最新记忆快照读取失败|旧事实不可出现/);
    assert.ok(!h.toasts.some(t => t.includes('已停止召回') || t.includes('整理结束')));
    pass('R8-07', 'R8_features_fail_closed', 'features 恢复但 knownChats 为空：idle 空状态，不误报成功', 'extracted-real-mock', 'idle；空状态；无成功 toast');
  } catch (e) { fail('R8-07', 'R8_features_fail_closed', 'features 恢复但 knownChats 为空：idle 空状态，不误报成功', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ knownChats: [], hubSelection: '', hubSnapshotState: 'ready' });
    await h.scope.load();
    assert.equal(h.scope.hubSnapshotState, 'idle');
    assert.match(h.lastMarkup, /暂无可查看的对话记忆/);
    assert.doesNotMatch(h.lastMarkup, /对话记忆列表读取失败|hubFeaturesRetry|旧事实不可出现/);
    pass('R8-08', 'R8_features_fail_closed', '真实有效空列表：正常空状态，不显示读取故障', 'extracted-real-mock', 'state=idle；无错误重试入口');
  } catch (e) { fail('R8-08', 'R8_features_fail_closed', '真实有效空列表：正常空状态，不显示读取故障', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ featureFail: true });
    h.scope.hubPreview = h.oldHub;
    h.scope.featureData = { memoryHub: h.oldHub, knownChats: ['private:10001'] };
    await h.scope.load();
    assert.equal(h.scope.featureData, null);
    assert.equal(h.scope.hubPreview, null);
    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
    pass('R8-09', 'R8_features_fail_closed', 'featureData=null：绝不出现旧 facts', 'extracted-real-mock', 'featureData=null；preview=null；旧 facts 不出现');
  } catch (e) { fail('R8-09', 'R8_features_fail_closed', 'featureData=null：绝不出现旧 facts', 'extracted-real-mock', e); }

  try {
    const A = 'private:10001', B = 'group:20001';
    const hubs = {
      [A]: { available: true, meta: { key: A }, facts: [{ id: 'a', text: 'A事实' }] },
      [B]: { available: true, meta: { key: B }, facts: [{ id: 'b', text: 'B事实' }] }
    };
    const h = createConsoleHarness({ knownChats: [A, B], hubs, hubSelection: A, newHubKey: A });
    h.setFeatureFail(true);
    await h.scope.load();
    h.scope.hubSelection = B;
    h.setFeatureFail(false);
    await h.retry();
    assert.equal(h.scope.hubSelection, B);
    assert.equal(h.scope.hubSnapshotState, 'ready');
    assert.equal(h.scope.hubSnapshotReadyKey, B);
    assert.match(h.lastMarkup, /B事实/);
    assert.doesNotMatch(h.lastMarkup, /A事实|旧事实不可出现/);
    pass('R8-10', 'R8_features_fail_closed', '快速切换 key 后重试：按新 key 恢复，不串旧 key', 'extracted-real-mock', 'features 恢复；B ready；A facts 不出现');
  } catch (e) { fail('R8-10', 'R8_features_fail_closed', '快速切换 key 后重试：按新 key 恢复，不串旧 key', 'extracted-real-mock', e); }

  try {
    const A = 'private:10001', B = 'group:20001';
    const hubs = {
      [A]: { available: true, meta: { key: A }, facts: [{ id: 'a', text: 'A事实' }] },
      [B]: { available: true, meta: { key: B }, facts: [{ id: 'b', text: 'B事实' }] }
    };
    let resolveWrite;
    const slowWrite = new Promise(resolve => { resolveWrite = resolve; });
    const h = createConsoleHarness({
      knownChats: [A, B], hubs, hubSelection: A, newHubKey: A,
      writeHandler: (payload) => payload.key === A ? slowWrite : Promise.resolve({ ok: true })
    });
    await h.request(A);
    const pendingA = h.act('forget', { id: 'a' });
    await h.request(B);
    resolveWrite({ ok: true });
    const resultA = await pendingA;
    assert.equal(resultA, false);
    assert.equal(h.scope.hubSelection, B);
    assert.equal(h.scope.hubSnapshotState, 'ready');
    assert.equal(h.scope.hubSnapshotReadyKey, B);
    assert.match(h.lastMarkup, /B事实/);
    assert.doesNotMatch(h.lastMarkup, /A事实|旧事实不可出现/);
    assert.ok(!h.toasts.includes(success.forget), '旧写操作不得提示新 key 成功');
    pass('R8-11', 'R8_features_fail_closed', '快速切换 key 后旧写操作：不覆盖新 key 状态和提示', 'extracted-real-mock', 'B 保持 ready；无 A 成功提示');
  } catch (e) { fail('R8-11', 'R8_features_fail_closed', '快速切换 key 后旧写操作：不覆盖新 key 状态和提示', 'extracted-real-mock', e); }

  try {
    const h = createConsoleHarness({ featureFail: true });
    await h.scope.load();
    assert.equal(h.scope.hubSnapshotState, 'error');
    await assert.rejects(() => h.retry(), /对话记忆列表读取失败/);
    assert.equal(h.scope.hubSnapshotState, 'error');
    assert.equal(h.scope.hubPreview, null);
    assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
    assert.match(h.lastMarkup, /hubFeaturesRetry/);
    assert.doesNotMatch(h.lastMarkup, /暂无可查看的对话记忆/);
    pass('R8-12', 'R8_features_fail_closed', '重试时 features 仍失败：保持 error 和重试按钮', 'extracted-real-mock', 'error 保持；未进入 idle');
  } catch (e) { fail('R8-12', 'R8_features_fail_closed', '重试时 features 仍失败：保持 error 和重试按钮', 'extracted-real-mock', e); }
}

async function testR9FeatureShape() {
  const invalidResponses = [
    ['R9-01', {}, 'knownChats 缺失'],
    ['R9-02', { knownChats: null }, 'knownChats 为 null'],
    ['R9-03', { knownChats: 'private:10001' }, 'knownChats 为字符串'],
    ['R9-04', [], 'features 顶层返回数组'],
    ['R9-05', { knownChats: ['private:10001', 10002] }, 'knownChats 包含非字符串成员']
  ];
  for (const [id, response, label] of invalidResponses) {
    try {
      const h = createConsoleHarness({ featureResponse: response });
      h.scope.data = { status: {} };
      h.scope.hubPreview = h.oldHub;
      await h.scope.load();
      assert.equal(h.scope.hubSnapshotState, 'error');
      assert.equal(h.scope.hubPreview, null);
      assert.equal(h.scope.hubSnapshotReadyKey, '');
      assert.equal(h.scope.hubSnapshotRequestKey, '');
      assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
      assert.match(h.lastMarkup, /id="hubFeaturesRetry"/);
      assert.doesNotMatch(h.lastMarkup, /暂无可查看的对话记忆/);
      assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
      pass(id, 'R9_feature_schema', label, 'extracted-real-mock',
        '结构无效；state=error；不显示空列表和旧 facts');
    } catch (e) {
      fail(id, 'R9_feature_schema', label, 'extracted-real-mock', e);
    }
  }
  const writeCases = [
    ['R9-06', 'forget', {}, 'knownChats 缺失'],
    ['R9-07', 'clear', { knownChats: null }, 'knownChats 为 null'],
    ['R9-08', 'consolidate', { knownChats: 'private:10001' }, 'knownChats 类型错误']
  ];
  const successText = {
    forget: '已停止召回这条记忆',
    clear: '已停止召回本对话的已有记忆',
    consolidate: '整理结束，可查看反思与来源'
  };
  for (const [id, action, response, label] of writeCases) {
    try {
      const h = createConsoleHarness({ featureResponse: response });
      const result = await h.run(action, { id: 'fact-1' });
      assert.equal(result.ok, false);
      assert.match(result.error, /最新记忆快照读取失败，请重试/);
      assert.equal(h.scope.hubSnapshotState, 'error');
      assert.equal(h.scope.hubPreview, null);
      assert.equal(h.scope.hubSnapshotReadyKey, '');
      assert.equal(h.scope.hubSnapshotRequestKey, '');
      assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
      assert.match(h.lastMarkup, /hubFeaturesRetry/);
      assert.doesNotMatch(h.lastMarkup, /暂无可查看的对话记忆/);
      assert.doesNotMatch(h.lastMarkup, /旧事实不可出现/);
      assert.ok(!h.toasts.includes(successText[action]));
      pass(id, 'R9_feature_schema',
        `${action} 后 features 结构异常：不得提示成功`,
        'extracted-real-mock', label + '；error；无成功 toast');
    } catch (e) {
      fail(id, 'R9_feature_schema',
        `${action} 后 features 结构异常：不得提示成功`,
        'extracted-real-mock', e);
    }
  }
  try {
    const h = createConsoleHarness({
      featureResponse: { knownChats: [] }
    });
    const result = await h.run('consolidate');
    assert.equal(h.scope.hubSnapshotState, 'idle');
    assert.equal(h.scope.hubSelection, '');
    assert.equal(h.scope.hubPreview, null);
    assert.match(h.lastMarkup, /暂无可查看的对话记忆/);
    assert.doesNotMatch(h.lastMarkup, /对话记忆列表读取失败|旧事实不可出现/);
    assert.ok(!h.toasts.includes(successText.consolidate));
    pass('R9-09', 'R9_feature_schema',
      'consolidate 后有效空数组：进入 idle，不提示整理成功',
      'extracted-real-mock', '有效空数组；idle；无成功 toast');
  } catch (e) {
    fail('R9-09', 'R9_feature_schema',
      'consolidate 后有效空数组：进入 idle，不提示整理成功',
      'extracted-real-mock', e);
  }
  try {
    const h = createConsoleHarness({
      featureResponse: { knownChats: [] }
    });
    h.scope.data = { status: {} };
    await h.scope.load();
    assert.equal(h.scope.hubSnapshotState, 'idle');
    assert.equal(h.scope.hubSelection, '');
    assert.equal(h.scope.hubPreview, null);
    assert.match(h.lastMarkup, /暂无可查看的对话记忆/);
    assert.doesNotMatch(h.lastMarkup, /对话记忆列表读取失败|hubFeaturesRetry|旧事实不可出现/);
    pass('R9-10', 'R9_feature_schema',
      'knownChats 有效空数组：正常空状态',
      'extracted-real-mock', '有效数组；idle；没有错误重试入口');
  } catch (e) {
    fail('R9-10', 'R9_feature_schema',
      'knownChats 有效空数组：正常空状态',
      'extracted-real-mock', e);
  }
  try {
    const h = createConsoleHarness({
      featureResponse: {}
    });
    h.scope.data = { status: {} };
    await h.scope.load();
    assert.equal(h.scope.hubSnapshotState, 'error');
    h.setFeatureResponse({
      knownChats: ['private:10001']
    });
    const ok = await h.retry();
    assert.equal(ok, true);
    assert.equal(h.loadCalls, 2);
    assert.equal(h.scope.hubSnapshotState, 'ready');
    assert.equal(h.scope.hubSnapshotReadyKey, 'private:10001');
    assert.equal(h.scope.hubSnapshotReadyKey, h.scope.hubSelection);
    assert.ok(h.snapshotCalls.some(x =>
      x.key === 'private:10001' && x.action === 'snapshot'
    ));
    assert.match(h.lastMarkup, /新事实可见/);
    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现|对话记忆列表读取失败/);
    pass('R9-11', 'R9_feature_schema',
      '结构异常后恢复有效数组：重试重新 load 和 snapshot',
      'extracted-real-mock', 'error→load→snapshot→ready');
  } catch (e) {
    fail('R9-11', 'R9_feature_schema',
      '结构异常后恢复有效数组：重试重新 load 和 snapshot',
      'extracted-real-mock', e);
  }
  try {
    const h = createConsoleHarness({
      featureResponse: { knownChats: null }
    });
    h.scope.data = { status: {} };
    await h.scope.load();
    await assert.rejects(
      () => h.retry(),
      /对话记忆列表读取失败，请重试/
    );
    assert.equal(h.scope.hubSnapshotState, 'error');
    assert.equal(h.scope.hubPreview, null);
    assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
    assert.match(h.lastMarkup, /hubFeaturesRetry/);
    assert.doesNotMatch(h.lastMarkup, /暂无可查看的对话记忆/);
    pass('R9-12', 'R9_feature_schema',
      '重试后仍返回异常结构：继续 error 并保留重试入口',
      'extracted-real-mock', 'error 持续；无空列表误判');
  } catch (e) {
    fail('R9-12', 'R9_feature_schema',
      '重试后仍返回异常结构：继续 error 并保留重试入口',
      'extracted-real-mock', e);
  }
  try {
    let resolveSnapshot;
    const h = createConsoleHarness({
      snapshotHandler: () => new Promise(resolve => {
        resolveSnapshot = resolve;
      })
    });
    const pending = h.request('private:10001');
    assert.equal(typeof resolveSnapshot, 'function');
    // 模拟 snapshot 请求期间，当前 features 被新的无效响应替换。
    // 不直接修改 hubSnapshotState。
    h.scope.featureData = {};
    resolveSnapshot({ memoryHub: h.newHub });
    const ok = await pending;
    assert.equal(ok, false);
    assert.equal(h.scope.hubSnapshotState, 'error');
    assert.equal(h.scope.hubPreview, null);
    assert.equal(h.scope.hubSnapshotReadyKey, '');
    assert.equal(h.scope.hubSnapshotRequestKey, '');
    assert.match(h.lastMarkup, /对话记忆列表读取失败，请重试/);
    assert.doesNotMatch(h.lastMarkup, /旧事实不可出现|新事实可见/);
    pass('R9-13', 'R9_feature_schema',
      '旧 snapshot 晚到但 features 结构已无效：不得进入 ready',
      'extracted-real-mock', '旧响应被拒绝；error 保持');
  } catch (e) {
    fail('R9-13', 'R9_feature_schema',
      '旧 snapshot 晚到但 features 结构已无效：不得进入 ready',
      'extracted-real-mock', e);
  }
}

function testR7OwnerRequest() {
  const positives = [
    ['R7-25', '换上红色连衣裙', '红色连衣裙'],
    ['R7-26', '换成蓝色衣服', '蓝色衣服'],
    ['R7-27', '请穿上白色衬衫', '白色衬衫']
  ];
  for (const [id, request, expected] of positives) {
    try {
      const h = createIndexHarness();
      const topics = contextTopicsFor(request, { history: [] });
      assert.ok(topics.includes('outfit'), 'contextTopicsFor 应命中 outfit');
      const value = h.call(request);
      assert.equal(h.saveCalls, 1);
      assert.equal(value.source, 'owner-request');
      assert.equal(value.outfit, expected);
      assert.equal(h.stateMap[h.id].outfit, expected);
      pass(id, 'R7_owner_request', `明确换装命令可写盘：${request}`, 'extracted-real-context-path', `topics=${topics.join(',')}; source=${value.source}; saveCalls=1`);
    } catch (e) { fail(id, 'R7_owner_request', `明确换装命令可写盘：${request}`, 'extracted-real-context-path', e); }
  }

  const negatives = [
    ['R7-28', '你穿红色衣服吗？', '疑问句'],
    ['R7-29', '你穿红色衣服好看吗？', '评价疑问'],
    ['R7-30', '红色衣服你觉得怎么样？', '评价'],
    ['R7-31', '我喜欢你穿红色衣服。', '偏好'],
    ['R7-32', '如果你穿红色衣服会怎样？', '假设'],
    ['R7-33', '不要穿红色衣服。', '否定'],
    ['R7-34', '别换成红色衣服。', '否定'],
    ['R7-35', '我想看你穿红色衣服。', '观看请求'],
    ['R7-36', '这套红色衣服适合我吗？', '适合性疑问'],
    ['R7-37', '你穿红色衣服是不是更好看？', '评价疑问'],
    ['R7-38', '假设你换成蓝色衣服呢？', '假设']
  ];
  for (const [id, request, label] of negatives) {
    try {
      const h = createIndexHarness();
      const topics = contextTopicsFor(request, { history: [] });
      assert.ok(topics.includes('outfit'), 'contextTopicsFor 应命中 outfit，走实际读取路径');
      const value = h.call(request);
      assert.equal(h.saveCalls, 0);
      assert.notEqual(value.source, 'owner-request');
      assert.equal(explicitOutfitRequest(request), '');
      pass(id, 'R7_owner_request', `${label}不得写盘：${request}`, 'extracted-real-context-path', `topics=${topics.join(',')}; source=${value.source}; saveCalls=0`);
    } catch (e) { fail(id, 'R7_owner_request', `${label}不得写盘：${request}`, 'extracted-real-context-path', e); }
  }
}

function testRegression() {
  try {
    const h = createIndexHarness({ request: '换上红色衣服', storedExists: false, agentKey: 'agent:sub' });
    const v = h.call('换上红色衣服');
    assert.equal(h.saveCalls, 0);
    pass('REG-01', 'regression', '子 Agent 仍无条件只读', 'extracted-real-mock', `source=${v.source}, saveCalls=0`);
  } catch (e) { fail('REG-01', 'regression', '子 Agent 仍无条件只读', 'extracted-real-mock', e); }

  try {
    const h = createIndexHarness({ request: '换上红色衣服', storedExists: false });
    const v = h.call('换上红色衣服');
    assert.equal(h.saveCalls, 1);
    assert.equal(v.source, 'owner-request');
    pass('REG-02', 'regression', '号主明确换装仍可写入', 'extracted-real-mock', `source=${v.source}, saveCalls=1`);
  } catch (e) { fail('REG-02', 'regression', '号主明确换装仍可写入', 'extracted-real-mock', e); }

  try {
    const h = createIndexHarness({ request: '今天穿什么', storedExists: false, scene: { date: DAY, phase: 'day', outfit: '深蓝色衬衫' } });
    const v = h.call('今天穿什么');
    assert.equal(h.saveCalls, 0);
    assert.equal(v.source, 'schedule');
    pass('REG-03', 'regression', '可靠日程服装只作为只读上下文，不再写盘', 'extracted-real-mock', `source=${v.source}, saveCalls=0`);
  } catch (e) { fail('REG-03', 'regression', '可靠日程服装只作为只读上下文，不再写盘', 'extracted-real-mock', e); }

  try {
    execFileSync(process.execPath, ['--check', indexPath], { stdio: 'pipe' });
    execFileSync(process.execPath, ['--check', path.join(root, 'evidence', 'local-persona-state.js')], { stdio: 'pipe' });
    pass('REG-04', 'regression', 'index.js 与纯函数源码 node --check 通过', 'structural', '两个 exit 0');
  } catch (e) { fail('REG-04', 'regression', 'index.js 与纯函数源码 node --check 通过', 'structural', e); }

  try {
    const productionIndex = 'D:/iT/dsh-im-bridge/index.js';
    const productionHash = sha256File(productionIndex);
    assert.equal(productionHash, '865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A');
    pass('REG-05', 'regression', '生产 index.js 未被本轮修改', 'structural', '生产 hash 与第三轮固定记录一致');
  } catch (e) { fail('REG-05', 'regression', '生产 index.js 未被本轮修改', 'structural', e); }
}

await testR6();
await testR6FinalRender();
await testR6FailClosed();
await testR6WriteRefresh();
await testR8FeatureFailClosed();
await testR9FeatureShape();
testR7();
testR7OwnerRequest();
testRegression();

const passed = results.filter(r => r.pass).length;
const failed = results.filter(r => !r.pass).length;
const summary = {
  total: results.length,
  passed,
  failed,
  generatedAt: new Date().toISOString(),
  indexSHA256: sha256File(indexPath),
  consoleSHA256: sha256File(consolePath),
  results
};
fs.writeFileSync(path.join(root, 'tests', 'results.json'), JSON.stringify(summary, null, 2), 'utf8');
const csv = ['id,suite,name,kind,pass,detail', ...results.map(r => [r.id, r.suite, r.name, r.kind, r.pass ? 'PASS' : 'FAIL', r.detail].map(v => '"' + String(v).replaceAll('"', '""') + '"').join(','))].join('\n') + '\n';
fs.writeFileSync(path.join(root, 'tests', 'results.csv'), csv, 'utf8');
console.log(JSON.stringify({ total: summary.total, passed: summary.passed, failed: summary.failed, indexSHA256: summary.indexSHA256, consoleSHA256: summary.consoleSHA256 }, null, 2));
if (failed) process.exitCode = 1;
