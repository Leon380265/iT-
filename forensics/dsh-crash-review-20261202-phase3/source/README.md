# Source review package — DSH crash / organ defect / settings watcher

This directory is a read-only snapshot prepared for 龙娘's independent review. It is not a production deployment and does not contain any patch.

## 1. Runtime ABI and organ host

| File | Origin | Why it is here |
|---|---|---|
| `dlc/runtime/life-organ.ts` | `D:\iT\digital-life-core\src\life-organ.ts` | TypeScript definition of `defineOrgan`, `OrganHealth`, and the required `getPromptContext` member. |
| `dlc/runtime/life-organ.js` | `D:\iT\digital-life-core\lib\src\life-organ.js` | Compiled runtime wrapper actually imported by the installed DLC package. |
| `dlc/runtime/life-organ.d.ts` | `D:\iT\digital-life-core\lib\src\life-organ.d.ts` | Public interface seen by organs; lines 576/600 declare `getPromptContext` as required. |
| `dlc/runtime/organ-loader.js` | `D:\iT\digital-life-core\lib\src\organ-loader.js` | Loader, manifest validation, sandbox compile, self-made directory enumeration. |
| `dlc/runtime/organ-loader.d.ts` | `D:\iT\digital-life-core\lib\src\organ-loader.d.ts` | Loader declarations. |
| `dlc/runtime/organ-host.js` | `D:\iT\digital-life-core\lib\src\organ-host.js` | Host runtime status, `promptText()`, `lastError` writes, telemetry. |
| `dlc/runtime/organ-host.d.ts` | `D:\iT\digital-life-core\lib\src\organ-host.d.ts` | `OrganRuntimeStatus` declaration (loaded/degraded/failed/unloaded). |

`life-organ.ts` and `life-organ.js` are both included on purpose: the `.ts` shows the intended contract, the `.js` shows what actually executed. They are not identical representations; the compiled wrapper's `getPromptContext` catch is the code path that swallowed the missing-method `TypeError`.

## 2. Defective organs (full source, not excerpts)

| File | Origin | Finding |
|---|---|---|
| `dlc/web-ui-organs/energy-stipend.ts` | `D:\iT\digital-life-core\web-ui\organs\self-made\energy-stipend.ts` | No `getPromptContext` anywhere in the file. |
| `dlc/web-ui-organs/messenger.ts` | `D:\iT\digital-life-core\web-ui\organs\self-made\messenger.ts` | No `getPromptContext` anywhere in the file. |

Both files are complete. They were copied without formatting, rewriting, or truncation. Their production originals were not modified.

## 3. Normal reference organs (full source)

| File | Origin | Reference value |
|---|---|---|
| `dlc/reference-organs/clock.ts` | source repo `web-ui/organs/self-made` | Normal `getPromptContext` returning a fragment. |
| `dlc/reference-organs/memory-v2.ts` | source repo `web-ui/organs/self-made` | Large organ with a normal implementation and recent 12-02 edit. |
| `dlc/reference-organs/_template.ts` | source repo `web-ui/organs/self-made` | Template showing the expected member; loader excludes `_`-prefixed files. |
| `dlc/reference-organs/bubble-format.ts` | installed DLC tree `...\node_modules\digital-life-core\web-ui\organs\self-made` | Normal organ present only in the installed tree, not in the source repo. |
| `dlc/reference-organs/inner-voice.ts` | installed DLC tree, same path | Normal organ present only in the installed tree. |
| `dlc/reference-organs/work-announce.ts` | installed DLC tree, same path | Normal organ present only in the installed tree. |
| `dlc/reference-organs/README.md` | source repo `web-ui/organs/self-made` | Directory documentation. |
| `dlc/internal-organs/memory-affinity.ts` | source repo `src/organs` | Built-in normal organ example. |
| `dlc/internal-organs/memory-organ.ts` | source repo `src/organs` | Built-in normal organ example. |

### Deployment drift fact

The source repo `D:\iT\digital-life-core\web-ui\organs\self-made` contains only:

```text
_template.ts
clock.ts
energy-stipend.ts
memory-v2.ts
messenger.ts
README.md
```

The installed tree additionally contains:

```text
bubble-format.ts
inner-voice.ts
work-announce.ts
```

Those three normal organs exist only in the installed tree. A rebuild/redeploy from the source repo would drop them. This is recorded as a fact; its cause was not investigated in this phase.

## 4. Loader / compiler / type-check context

| File | Origin | Why it is here |
|---|---|---|
| `context/organ-compiler.js` | `D:\iT\digital-life-core\lib\src\organ-compiler.js` | esbuild single-file `transform`; no type checking. |
| `context/tsconfig.organs.json` | `D:\iT\digital-life-core\tsconfig.organs.json` | Includes only `src/**/*.ts`; does not cover `web-ui/organs`. |
| `context/web-ui-tsconfig.json` | `D:\iT\digital-life-core\web-ui\tsconfig.json` | Includes only `src` and `vite.config.ts`; does not cover `organs`. |
| `context/index-telemetry-excerpt.ts` | excerpt from `D:\iT\digital-life-core\index.ts` lines 4384–4427 | `flushOrganTelemetry()` / `scheduleTelemetryFlush()`; shows `lastError: status.lastError ?? null`. |

`index-telemetry-excerpt.ts` is explicitly an excerpt, not the full 360 KB `index.ts`. The full file was not copied because only the telemetry functions are relevant to the state-file question.

## 5. Settings watcher materials

| File | Origin | Why it is here |
|---|---|---|
| `settings-watcher/index-settings-watcher-excerpt.js` | excerpt from `D:\iT\dsh-im-bridge\index.js` | Complete `installSettingsHotReload`, `loadSettings`, watcher callback, debounce, `saveSettings`, logger, and nearby context. |
| `settings-watcher/README.md` | generated analysis note | Event-filter truth table, observed vs code path, and patch cautions. |

The full `index.js` is 978,578 B and was not copied. The excerpt preserves the complete functions relevant to the watcher/reload/save/log path; it is not a whole-file substitute.

## 6. Integrity and provenance

- All copies were made with byte-for-byte file copies from the production paths listed above.
- No source file was edited, reformatted, renamed, or rebuilt.
- Each file's size and SHA256 are in `../MANIFEST.csv` and `../MANIFEST.json`.
- The review directory is `D:\iT\dsh-crash-review-20261202-phase3`; it is independent of production.
- No DSH process was started, stopped, or restarted. No plugin was disabled or reloaded. No profile/settings/plugin configuration was changed.
