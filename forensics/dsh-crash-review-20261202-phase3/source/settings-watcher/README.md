# Settings watcher review notes

Source under review: `D:\iT\dsh-im-bridge\index.js`
Full-file metadata must be recorded in the top-level manifest; this directory contains only an excerpt.

## Functions provided

`index-settings-watcher-excerpt.js` contains:

1. `settingsFile` / initial `loadSettings()` context (L1361-L1363).
2. `installSettingsHotReload()` in full (L1373-L1404), including:
   - `reload()` closure (L1377-L1386)
   - `watch(dir, (_event, filename) => ...)` (L1389-L1393)
   - 500 ms debounce (L1391-L1392)
   - watcher cleanup via `ctx.effect` (L1398-L1402)
3. `loadSettings()` / `readSettings()` relevant context (L1845-L1973, L2154-L2157).
4. `saveSettings()` in full (L2160-L2174).
5. `makeLogger()` full function and log path selection (L319, L343-L370, L889, L914).

## Event-filter logic

```js
watcher = watch(dir, (_event, filename) => {
  if (filename && filename !== 'settings.json') return;
  clearTimeout(timer);
  timer = setTimeout(reload, 500);
});
```

Truth table:

| `filename` value | Result |
| --- | --- |
| `'settings.json'` | passes filter, arms reload |
| `'bridge.log'` | returns, no reload |
| `'settings.json.tmp'` | returns, no reload |
| `''` / `null` / `undefined` | passes filter, arms reload |

The guard is written as "reject only when a truthy filename is present and it is not settings.json". It does not reject falsy filenames. That is the review target.

## Why a real save can produce multiple events

`saveSettings()` does:
```js
const tmp = `${settingsFile}.tmp`;
writeFileSync(tmp, JSON.stringify(settings, null, 2));
renameSync(tmp, settingsFile);
```

A save therefore touches `settings.json.tmp` (create/write) and `settings.json` (rename). The watcher filters `settings.json.tmp` by name, but the rename may produce an event whose `filename` is `settings.json` or may produce a directory-level event with `filename=null` on Windows. The 500 ms debounce collapses the burst into one reload.

## Observed behavior vs code path

Observed:
- Six reloads total.
- Only the 2026-11-27 19:47:41.267 reload matches a real settings write (mtime 19:47:40.760, delta 0.507 s).
- Five reloads have no settings mtime change, including 2026-12-02 15:47:46.376.
- The 12-02 reload is 485 ms after a bridge `tools/result` line and 0.633 s after the System "virtual memory insufficient" popup.

Code path that can explain it:
- Any `fs.watch` callback with a falsy `filename` passes the guard and arms `reload()`.
- `reload()` calls `loadSettings()`, which re-reads the unchanged file, replaces the in-memory `settings` object, and logs `settings.json hot-reloaded from disk`.
- There is no content-hash or mtime check before logging, so an unchanged file still produces the "hot-reloaded" line.

Not established:
- Which exact `fs.watch` event had `filename=null` on each of the five empty reloads. No watcher event log exists.
- Whether the 12-02 event was caused by `bridge.log` append, by the preceding tool result, by the System popup, or by an unrelated directory event.
- Whether the empty reload contributed to the host crash. It is a low-cost in-memory replacement; no evidence yet links it to memory pressure.

## Safety notes for a future patch (for 龙娘, not applied here)

- Do not change production files in this phase.
- A minimal fix would make the filter fail-closed: `if (filename !== 'settings.json') return;` or explicitly allow `'settings.json'` plus a deliberate rename case.
- Before changing behavior, consider whether `filename=null` is legitimately needed for atomic rename detection on Windows. A content hash / mtime check inside `reload()` is an alternative that prevents the misleading log without changing event admission.
- Any patch should preserve the 500 ms debounce and the `ctx.effect` cleanup.
