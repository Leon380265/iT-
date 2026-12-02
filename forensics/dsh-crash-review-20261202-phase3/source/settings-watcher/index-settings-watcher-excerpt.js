// DSH IM Bridge settings watcher / reload / save / log excerpt
// Source: D:\iT\dsh-im-bridge\index.js
// SHA256 of source file must be recorded in the manifest.
// This file is a read-only excerpt for review; it is NOT production code.
// Line numbers below refer to the original file at the time of extraction.

/* ------------------------------------------------------------------ */
/* 1. settings file path and initial load                              */
/* ------------------------------------------------------------------ */

// L1361
const settingsFile = join(cfg.dataDir, 'settings.json');
// L1362
let videoTasks,videoToolRegistered=false,qzoneRequestController=new AbortController();
// L1363
const settings = loadSettings();

/* ------------------------------------------------------------------ */
/* 2. watcher + reload (full function, L1373-L1404)                    */
/* ------------------------------------------------------------------ */

// L1373
  // ── 热重载：监听 settings.json 变更，安全重读内存配置 ──
// L1374
  (function installSettingsHotReload() {
// L1375
    const dir = settingsFile.replace(/[/\\]settings\.json$/, '');
// L1376
    let timer = null;
// L1377
    const reload = () => {
// L1378
      try {
// L1379
        const fresh = loadSettings();
// L1380
        for (const k of Object.keys(settings)) delete settings[k];
// L1381
        Object.assign(settings, fresh);
// L1382
        log('settings.json hot-reloaded from disk');
// L1383
      } catch (e) {
// L1384
        log('settings reload skipped (file busy or invalid): ' + String((e && e.message) || e));
// L1385
      }
// L1386
    };
// L1387
    let watcher = null;
// L1388
    try {
// L1389
      watcher = watch(dir, (_event, filename) => {
// L1390
        if (filename && filename !== 'settings.json') return;
// L1391
        clearTimeout(timer);
// L1392
        timer = setTimeout(reload, 500);
// L1393
      });
// L1394
    } catch (e) {
// L1395
      log('settings watcher failed to start (non-fatal): ' + String((e && e.message) || e));
// L1396
      return;
// L1397
    }
// L1398
    if (typeof ctx?.effect === 'function') {
// L1399
      ctx.effect(() => () => {
// L1400
        clearTimeout(timer);
// L1401
        try { watcher && watcher.close(); } catch {}
// L1402
      });
// L1403
    }
// L1404
  })();

/* ------------------------------------------------------------------ */
/* 3. loadSettings / readSettings (relevant context)                   */
/* ------------------------------------------------------------------ */

// L1845
  function loadSettings() { return apiOnlySettings(applyNonpaymentPolicy(readSettings(),{mobile:!isDesktop}),!isDesktop); }
// L1846
  function readSettings() {
// L1847
    const base = {
// ...
// L1970
    try {
// L1971
      if (!existsSync(settingsFile)) return base;
// L1972
      const parsed = JSON.parse(readFileSync(settingsFile, 'utf8'));
// L1973
      if (parsed === null || typeof parsed !== 'object') return base;
// ...
// L2154
    } catch (error) {
// L2155
      log(`settings unreadable, using defaults: ${error?.message ?? error}`);
// L2156
      return base;
// L2157
    }
// L2158
  }

/* ------------------------------------------------------------------ */
/* 4. saveSettings (full function, L2160-L2174)                        */
/* ------------------------------------------------------------------ */

// L2160
  function saveSettings() {
// L2161
    Object.assign(settings,apiOnlySettings(applyNonpaymentPolicy(settings,{mobile:!isDesktop}),!isDesktop));
// L2162
    const mode=backendMode();if(savedBackendMode!==mode){savedBackendMode=mode;featureState.generation=(featureState.generation||0)+1;apiModeController.abort();apiModeController=new AbortController();cancelFeatureWork('已切换本地/API模式，旧任务已取消');for(const chat of chats.values()){chat.backendRetired=true;chat.pendingTurns=[];chat.turns?.clear();delete state.chats[chat.key];try{void Promise.resolve(ctx.sessionController.cancel({sessionId:chat.sessionId})).catch(()=>{});}catch{}}saveState();}
// L2163
// L2164
    try {
// L2165
      mkdirSync(dirname(settingsFile), { recursive: true });
// L2166
      const tmp = `${settingsFile}.tmp`;
// L2167
      writeFileSync(tmp, JSON.stringify(settings, null, 2));
// L2168
      renameSync(tmp, settingsFile);
// L2169
      if(!profilesReloading)deviceProfiles?.captureCurrent();
// L2170
      if (monitorReady) pruneMonitor();
// L2171
    } catch (error) {
// L2172
      log(`settings save failed: ${error?.message ?? error}`);
// L2173
    }
// L2174
  }

/* ------------------------------------------------------------------ */
/* 5. existing log write location                                      */
/* ------------------------------------------------------------------ */

// L319 (normalizeConfig)
    logFile: str(config.logFile, join(dataDir, 'bridge.log')),
// L343
function makeLogger(pathOrGetter) {
// L344
  const resolve = typeof pathOrGetter === 'function' ? pathOrGetter : () => pathOrGetter;
// L345
  let bytes = -1;
// L346
  let known = '';
// L347
  return function log(message) {
// L348
    const line = `[${new Date().toISOString()}] ${message}\n`;
// L349
    try {
// L350
      const file = resolve();
// L351
      if (file !== known) {
// L352
        known = file;
// L353
        bytes = -1;
// L354
        mkdirSync(dirname(file), { recursive: true });
// L355
      }
// L356
      if (bytes < 0 || bytes > 2 * 1024 * 1024) {
// L357
        if (bytes > 2 * 1024 * 1024) writeFileSync(file, '');
// L358
        try {
// L359
          bytes = statSync(file).size;
// L360
        } catch {
// L361
          bytes = 0;
// L362
        }
// L363
      }
// L364
      appendFileSync(file, line);
// L365
      bytes += Buffer.byteLength(line);
// L366
    } catch {
// L367
      /* a broken log must never break the bridge */
// L368
    }
// L369
  };
// L370
}

// L889
  let logFile = cfg.logFile;
// L914
  const log = makeLogger(() => logFile);

/* ------------------------------------------------------------------ */
/* 6. directory watcher event filter (L1389-L1392)                     */
/* ------------------------------------------------------------------ */

// L1389
      watcher = watch(dir, (_event, filename) => {
// L1390
        if (filename && filename !== 'settings.json') return;
// L1391
        clearTimeout(timer);
// L1392
        timer = setTimeout(reload, 500);
// L1393
      });

// Review note:
// - `filename === null` (or any falsy value) passes the filter and arms reload.
// - `filename === 'settings.json'` passes and arms reload.
// - `filename` being another file (e.g. `bridge.log`, `settings.json.tmp`) returns.
// - The 500 ms debounce means a single burst of events produces one reload.
