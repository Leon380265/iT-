# GEMINI AUDIT INDEX — audit-20261203-gemini

Independent adversarial audit package for the 小鱼拟人化 sandbox refactor.  
Prepared for Gemini. Read-only source evidence; no production files were modified.

## 1. Snapshot

| Item | Value |
|---|---|
| Package | `audit-20261203-gemini/` |
| Repository | `https://github.com/Leon380265/iT-` |
| Branch | `main` |
| Sandbox source root | `D:\iT\dsh-test-lab` |
| Production baseline root | `D:\iT\dsh-im-bridge` |
| Package created (local, UTC+8) | 2026-12-03 |
| Root `.js/.mjs/.md` | 15 |
| `src` main modules | 182 |
| `reports` `.md` | 6 |
| Raw/freeze logs | 4 |
| Baselines + notes | 3 |
| Diffs | 2 |
| Integrity/index files | 3 |

## 2. Scope and safety boundary

Included: sandbox-reworked source, tests, reports, raw result/freeze logs, and read-only production baselines needed for comparison.

Explicitly excluded:

- `data/` — including `settings.json`, `messages.json`, `features.json`, and fake seeds.
- `src/vendor/`, `src/node_modules/`.
- `.env`, `keys/`, private keys, credentials, cookies, tokens, real memory payloads.
- Backup files (`*.bak-before-hardening`, `*.bak-before-e2e`, etc.).

Pre-upload checks performed on the staged package:

- 215 staged files; 0 suspicious path names matching `.env` / credential / secret / private / `id_rsa` / `.pem` / `.key` / token / password / vendor / node_modules.
- 0 private-key blocks; 0 matches for `ghp_*`, `github_pat_*`, `sk-*`, `AKIA*`, `xox*`, JWT-shaped strings.
- `data`, `src/vendor`, `src/node_modules`, `keys` directories absent from the package.
- Test identifiers are synthetic (`100000001`); no real account, group, memory, or chat body is included.

> Note: the sandbox source itself contains security *logic* and variable names such as `apiKey`, `token`, `password`, `secret`. These are code paths and parameter names, not live credentials. No live secret value was found by the scan.

## 3. Baseline and diff map

| Comparison | Baseline | Sandbox | Evidence |
|---|---|---|---|
| Main orchestrator | `base/index.js` — 978,578 B, MD5 `A292FFCCFEDE38D7209570341B9797DF`, SHA256 `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` | `src/index.js` — 981,025 B, MD5 `4023B35AB3E22F012BAE16A96C44166A`, SHA256 `CA4D64614E829E73903EE34739DAC3E1C9D8A738EAA8FD9104EE171FEAA08C85` | `diffs/index-vs-base.diff` (99 diff lines, 8,788 B) |
| Permission policy | `base/operation-policy.js` — 11,868 B, MD5 `EB739A29E8742A0679662CF40DF37632` | `src/operation-policy.js` — 12,815 B, MD5 `65A00C8244286959D822112E4D40AD1E86E4EBC5971DB4F8E29249738793FBCA` | `diffs/operation-policy-vs-base.diff` |

`base/README.md` records the exact hashes and provenance. `base/index.js` is an exact copy of the production file whose MD5 is `a292ffcc…`; it is not rewritten or annotated.

## 4. Priority review map

| Review area | File(s) | Key symbols / anchors | What Gemini should verify |
|---|---|---|---|
| Permission interception | `src/index.js` | `currentOwnerToolDenial` at L1172; guard registration L1204; owner gate L1314; tool execution gate L11172 | Agent key / chat.agentId / meta.agentId are all denied before owner shortcut; no `isMainSession` bypass |
| Permission policy hard stop | `src/operation-policy.js` | `NATIVE_DENY` L98–99; `check()` L100–118; `AGENT_DENIED` L106–108 | Native write tools are denied for sub-agents before any allowlist / owner logic; audit event is emitted |
| Memory clear lifecycle | `src/sandbox-memory-lifecycle.js` | `createMemoryLifecycle` L11; `clearScoped` L21; `importance.remove` L28; persona protection L32–40 | Facts/views and importance IDs are scoped; soul/persona-growth are preserved unless explicitly opted in with `confirmedByOwner` |
| Memory hub behavior | `src/memory-hub.js` | `recall` L128; `submitCandidate` L277; `clear` L303 | Read path does not persist; clear is scoped; candidate submission is deliberately write-capable |
| Environment isolation | `sandbox-guard.mjs` | `assertSandboxEnvironment` L13; exact `DSH_HOME` L14–17; sandbox ports L23; production ports observed only L24–26 | No fallback: wrong `DSH_HOME` or occupied 18787/18788 must fatal; production 3001/8787 must not be connected |
| Object-based YAML editing | `yaml-object-editor.mjs` | `parseYaml` L23; `stringifyYaml` L73; `editYamlObject` L99 | Parse → mutate object → serialize; no regex text replacement of YAML |
| YAML CLI wrapper | `edit-yaml-cli.mjs` | CLI wrapper | Uses object editor; verify no `regex::Replace` path |
| New sandbox modules | `src/sandbox-interest-pool.js`, `src/sandbox-life-engine.js`, `src/sandbox-memory-lifecycle.js`, `src/sandbox-mood-gate.js` | Four `sandbox-*.js` modules | Interest pool stores topics/evidence, not chat text; life engine carries pending plans; mood gate blocks only proactive sends; lifecycle is scoped |
| Test drivers | `test-deep-model-abuse.mjs`, `test-hardening-permissions.mjs`, `test-hardening-lifecycle.mjs`, `test-hardening-env.mjs`, `run-sandbox-test.mjs`, `run-extreme-tests.mjs`, `run-e2e-simulation.mjs`, `run-life-simulation.mjs`, `run-final-integration.mjs` | Root scripts | Assertions use `.every()` rather than `.some()`; negative cases must fail closed |
| Reports | `reports/*.md` | Six reports + four raw/freeze logs | Claims, counts, and hashes must match the code and raw outputs |

### Known baseline items already disclosed in prior review

These are not new failures for this package: `session-013e9ce2` archive pin skipped; `2026-12-02T07:19:19` rename `TypeError`; `event dropped`; `turn/end kind=blocked`. They are background baseline notes, not evidence introduced by the sandbox refactor.

## 5. Test/report mapping

| Claim | Report / raw evidence |
|---|---|
| Permission hardening 10/10 | `reports/沙盒极严整改报告-20261202.md`; `test-hardening-permissions.mjs` |
| Memory lifecycle 4/4 | `reports/沙盒极严整改报告-20261202.md`; `test-hardening-lifecycle.mjs` |
| Environment isolation 6/6 | `reports/沙盒极严整改报告-20261202.md`; `test-hardening-env.mjs` |
| Extreme 8/8 | `reports/沙盒极限测试报告-20261202.md`; `reports/EXTREME-RAW-RESULT-20261202.txt` |
| E2E simulation 6/6 | `reports/沙盒端到端联调报告-20261202.md` |
| Continuous-life 18/18 | `reports/沙盒连续生活模块报告-20261202.md` |
| Model-abuse 7/7 + final integration 11/11 | `reports/沙盒最终验收报告-20261203.md`; `reports/FINAL-RAW-RESULT-20261203.txt` |
| Freeze hashes | `reports/HARDENING-FREEZE-20261202.txt`; `reports/FINAL-FREEZE-20261203.txt` |

## 6. Reproduction / verification

From this directory:

```powershell
# exact main-file comparison
git diff --no-index --text -- base/index.js src/index.js

# permission-policy comparison
git diff --no-index --text -- base/operation-policy.js src/operation-policy.js
```

Integrity:

- `MANIFEST.csv` — relative path, original path, category, bytes, SHA256.
- `SHA256SUMS.txt` — machine-readable hashes for every published payload file.
- Hashes are calculated from the staged bytes; `SHA256SUMS.txt` does not hash itself.

## 7. Complete file manifest

The table below covers every published payload file. The two integrity files and this index are listed immediately after it.

| # | Published path | Category | SHA256 (first 16) |
|---:|---|---|---|
| 1 | 沙盒测试规范.md | root-script-or-policy | D20C376B1E52A4E0 |
| 2 | edit-yaml-cli.mjs | root-script-or-policy | C457080D1179DC1D |
| 3 | extreme-run.mjs | root-script-or-policy | FCC9DEED98409DE6 |
| 4 | run-e2e-simulation.mjs | root-script-or-policy | 111831CC5E9D03FF |
| 5 | run-extreme-tests.mjs | root-script-or-policy | DBA7FA1B643A43AE |
| 6 | run-final-integration.mjs | root-script-or-policy | 57460EA710FF9245 |
| 7 | run-life-simulation.mjs | root-script-or-policy | F01FAA41E1B06E43 |
| 8 | run-sandbox-test.mjs | root-script-or-policy | 6918B7957D1B3ECE |
| 9 | sandbox-guard.mjs | root-script-or-policy | C8F8150AE91A4E9F |
| 10 | sandbox-run.mjs | root-script-or-policy | E06165C477632832 |
| 11 | test-deep-model-abuse.mjs | root-script-or-policy | 4A849F5D9A304519 |
| 12 | test-hardening-env.mjs | root-script-or-policy | D4CD6CF69EA218EB |
| 13 | test-hardening-lifecycle.mjs | root-script-or-policy | FDDC116361E45492 |
| 14 | test-hardening-permissions.mjs | root-script-or-policy | 23273CCCE92D6B3B |
| 15 | yaml-object-editor.mjs | root-script-or-policy | 522AFA6D8BB47B12 |
| 16 | src\agent-capabilities.js | sandbox-source | DE04AC2687E5025E |
| 17 | src\agent-isolation.js | sandbox-source | FC7C483597529AB4 |
| 18 | src\agent-workspace.js | sandbox-source | 18B270D1999B6286 |
| 19 | src\api-initiative.js | sandbox-source | 8FE5C54066769A2F |
| 20 | src\audio-analysis.js | sandbox-source | 6BD539985C613476 |
| 21 | src\bilibili-login.js | sandbox-source | 01F9647E3DBAB296 |
| 22 | src\bilibili-service.js | sandbox-source | 41CC5780BCCDA505 |
| 23 | src\bilibili-tool.js | sandbox-source | A0B5CBBEEE321324 |
| 24 | src\bilibili-video-link.js | sandbox-source | 86F9EDFEAD820D94 |
| 25 | src\bridge-features.js | sandbox-source | 6DAA820BF94513A1 |
| 26 | src\bridge-issues.js | sandbox-source | 84DE365340C9BD70 |
| 27 | src\browser-controller.js | sandbox-source | 7371B8F32F124872 |
| 28 | src\browser-video.js | sandbox-source | 9CA75D8C5133EF37 |
| 29 | src\calendar-history.js | sandbox-source | 27275F0AE44ACEE0 |
| 30 | src\CHANGELOG.md | sandbox-source | 2A1056082F3FA832 |
| 31 | src\chat-bubbles.js | sandbox-source | 23D8396DCA7EEA46 |
| 32 | src\client.js | sandbox-source | 05C13D106B432A28 |
| 33 | src\comfyui-client.js | sandbox-source | 11BE23BAB26F9A48 |
| 34 | src\comfyui-runtime.js | sandbox-source | 62BE87D48CF99767 |
| 35 | src\companion-core.js | sandbox-source | D5E347BB664F995C |
| 36 | src\companion-insight.js | sandbox-source | 71A71A317DD9F0AB |
| 37 | src\companion-mood.js | sandbox-source | 5BC51B7AF0F033C7 |
| 38 | src\contact-policy.js | sandbox-source | E11921BF16554D91 |
| 39 | src\context-demand.js | sandbox-source | 55623D516D76F53F |
| 40 | src\conversation-care.js | sandbox-source | 4408281399E57E54 |
| 41 | src\daily-journal.js | sandbox-source | 9FBBAA0A527E9516 |
| 42 | src\delivery-outbox.js | sandbox-source | 3110376C35162A47 |
| 43 | src\delivery-verification.js | sandbox-source | D2C377452329AD9C |
| 44 | src\desktop-controller.js | sandbox-source | BAB5C6F8090198ED |
| 45 | src\desktop-napcat.js | sandbox-source | 7E21510F3BB9C475 |
| 46 | src\device-platform.js | sandbox-source | C89AB541A8BC6FB1 |
| 47 | src\device-profiles.js | sandbox-source | A171933AD02FDC12 |
| 48 | src\device-sync.js | sandbox-source | 5FAFB294941877F7 |
| 49 | src\dialogue-persona.js | sandbox-source | 3E3010985DF6A97B |
| 50 | src\digital-artifacts.js | sandbox-source | 64F1CD8A6D09C58F |
| 51 | src\digital-life.js | sandbox-source | 460EA89A78D3E3B0 |
| 52 | src\drawing-studio.js | sandbox-source | 85CFDD8DD395CBD6 |
| 53 | src\execution-runtime.js | sandbox-source | A0A59D9F68420E73 |
| 54 | src\expression-learning.js | sandbox-source | 32C0FE29687C18F1 |
| 55 | src\game-session.js | sandbox-source | D6FB15DDE3C9B905 |
| 56 | src\group-conversation.js | sandbox-source | 7322438E75C1CE2C |
| 57 | src\handoff-memo.js | sandbox-source | 354B95016C4FB741 |
| 58 | src\humanism-adapter.js | sandbox-source | E6F492D39CB9C1BB |
| 59 | src\image-model-prompts.js | sandbox-source | B64BF6D1749FD226 |
| 60 | src\image-persona.js | sandbox-source | 46D923AA62E984DD |
| 61 | src\image-studio.js | sandbox-source | 20805CE4637239A7 |
| 62 | src\image-workflows.js | sandbox-source | 0F53225D0C0ABA98 |
| 63 | src\importance-index.js | sandbox-source | C6BFB45A6F608C4F |
| 64 | src\index.js | sandbox-source | CA4D64614E829E73 |
| 65 | src\initiative-state.js | sandbox-source | DBA2CBE6FD97B1E3 |
| 66 | src\invocation-journal.js | sandbox-source | C7C3285C08D0A522 |
| 67 | src\invocation-outputs.js | sandbox-source | 24110B7DFA48976E |
| 68 | src\learning-effects.js | sandbox-source | 0EED6DA6482683FD |
| 69 | src\learning-memory.js | sandbox-source | CDD25492F2DF7E44 |
| 70 | src\learning-research.js | sandbox-source | D580CAB98713137E |
| 71 | src\learning-subjects.js | sandbox-source | 0EE2CF770F92E81E |
| 72 | src\life-execution.js | sandbox-source | 7E14075A9DC8A244 |
| 73 | src\life-memory.js | sandbox-source | 17242E2F5397E493 |
| 74 | src\life-permissions.js | sandbox-source | B8A3755019A49E6D |
| 75 | src\link-sharing.js | sandbox-source | 3764D8CDBF16A365 |
| 76 | src\live2d-gateway.js | sandbox-source | 31348204D1B12BD4 |
| 77 | src\local-agent.js | sandbox-source | BE633EC434398427 |
| 78 | src\local-audio-evidence.js | sandbox-source | 4484806303D6F316 |
| 79 | src\local-capabilities.js | sandbox-source | 2CF32EB22D1C9C65 |
| 80 | src\local-chat-context.js | sandbox-source | 0B2E7CF2DD470DBD |
| 81 | src\local-config.js | sandbox-source | 02562B1704C9966A |
| 82 | src\local-context.js | sandbox-source | B9172BA882783D35 |
| 83 | src\local-fast-chat.js | sandbox-source | 69FA2D5C4B46DA2A |
| 84 | src\local-foreground.js | sandbox-source | D3FED963F6DBB94B |
| 85 | src\local-gpu-policy.js | sandbox-source | F700C98A4EBC9181 |
| 86 | src\local-group-attention.js | sandbox-source | 3582D517C8998C04 |
| 87 | src\local-group-context.js | sandbox-source | A05502EBDA698278 |
| 88 | src\local-group-quality.js | sandbox-source | 357C40C3338422E1 |
| 89 | src\local-group-window.js | sandbox-source | FB8F6DBB65053382 |
| 90 | src\local-image-prompt.js | sandbox-source | A78FEAC9B283649E |
| 91 | src\local-image-response.js | sandbox-source | CE2046190A297E37 |
| 92 | src\local-image-template.js | sandbox-source | 5E5481C89D61A93E |
| 93 | src\local-initiative.js | sandbox-source | 772D22F351110182 |
| 94 | src\local-issue-reply.js | sandbox-source | 59BA83A05B1BD68E |
| 95 | src\local-login.js | sandbox-source | 73AA9953DA4ECC1A |
| 96 | src\local-media-planner.js | sandbox-source | 857FC0A090F7F9AF |
| 97 | src\local-media-task.js | sandbox-source | B393CF38C57960B4 |
| 98 | src\local-onebot.js | sandbox-source | 07443A7FEBE9212B |
| 99 | src\local-openai-stream.js | sandbox-source | 5500B5654DA6F569 |
| 100 | src\local-persona-state.js | sandbox-source | DAE3CCA8AE6BC414 |
| 101 | src\local-portrait-plan.js | sandbox-source | 4CF72DB957A2D11C |
| 102 | src\local-probe-image.js | sandbox-source | 7E742BA558B4549F |
| 103 | src\local-repetition.js | sandbox-source | 8D8734F4730A47B8 |
| 104 | src\local-reply.js | sandbox-source | 42BC286F2BE4113B |
| 105 | src\local-routing.js | sandbox-source | 52DE11990CF70F27 |
| 106 | src\local-run-status.js | sandbox-source | 5F55FB4BEBC50144 |
| 107 | src\local-search-task.js | sandbox-source | A58B7453D311E3E1 |
| 108 | src\local-tool-broker.js | sandbox-source | 53BA56711F417C1F |
| 109 | src\local-transport.js | sandbox-source | 2E7DC4C384706938 |
| 110 | src\local-turn-state.js | sandbox-source | ED93B46A099D991F |
| 111 | src\local-understanding.js | sandbox-source | 7D84EDE285191296 |
| 112 | src\local-voice.js | sandbox-source | 2E3972C5C1A39865 |
| 113 | src\local-wait-notice.js | sandbox-source | 1A2BB6C1AF9A9563 |
| 114 | src\local-workflow-diagnostics.js | sandbox-source | E4D03E39DC416EA3 |
| 115 | src\local-workflow-mode.js | sandbox-source | 2DD3417F501D66E1 |
| 116 | src\login-workflow.js | sandbox-source | 04DECA108CF71319 |
| 117 | src\managed-media.js | sandbox-source | B5DA48B48A9FB8FE |
| 118 | src\media-intent.js | sandbox-source | 84D2C8B86AE3B516 |
| 119 | src\media-module-loader.js | sandbox-source | FE678DB066214EA9 |
| 120 | src\media-sharing.js | sandbox-source | 8C21EC9D96586D5A |
| 121 | src\meme-knowledge.js | sandbox-source | 8C0F52B2081B0520 |
| 122 | src\meme-study.js | sandbox-source | 78E7D4D539651EA7 |
| 123 | src\memory-continuity.js | sandbox-source | B1A70A3DD255A70E |
| 124 | src\memory-engine.js | sandbox-source | AF387D8F9E437D70 |
| 125 | src\memory-hub.js | sandbox-source | F194C5D860870958 |
| 126 | src\mobile-api-policy.js | sandbox-source | 9D656E0CB8E8628C |
| 127 | src\mobile-dialogue.js | sandbox-source | 402A39A6743952D5 |
| 128 | src\mobile-endpoint.js | sandbox-source | 4DA455321548E2BD |
| 129 | src\mobile-napcat.js | sandbox-source | D54525FF4F2A55AB |
| 130 | src\mobile-phone-controller.js | sandbox-source | 00E15FC28B1D16DF |
| 131 | src\mobile-prompt.js | sandbox-source | 66EC6DF78F380FC8 |
| 132 | src\music-input.js | sandbox-source | E753DBFFE03B7E84 |
| 133 | src\napcat-login-client.js | sandbox-source | 19EB9BA9D7E654A0 |
| 134 | src\native-desktop.js | sandbox-source | 198D1998DC36D46F |
| 135 | src\nonpayment-policy.js | sandbox-source | D2F7A7FEB5778AFD |
| 136 | src\operation-context.js | sandbox-source | D4DCDE7F64374142 |
| 137 | src\operation-policy.js | sandbox-source | 65A00C8244286959 |
| 138 | src\PATCH-20261118.md | sandbox-source | 18AAB1946924F15E |
| 139 | src\persona-growth.js | sandbox-source | 8E8623230C1C5A3F |
| 140 | src\phone-controller.js | sandbox-source | EC4E4C822DA9717B |
| 141 | src\phone-learning.js | sandbox-source | C3A2C6203C8A17FB |
| 142 | src\phone-operation.js | sandbox-source | 5C98E7792F1764B0 |
| 143 | src\phone-policy.js | sandbox-source | EF7F76A42E3BB7B9 |
| 144 | src\photo-search.js | sandbox-source | 307C0B5DDC88EBB0 |
| 145 | src\prompt-budget.js | sandbox-source | D21A10EBBB030E16 |
| 146 | src\qq-forward-reader.js | sandbox-source | 878B2D4850A1F1A0 |
| 147 | src\qq-image-input.js | sandbox-source | 76742E71B936B12D |
| 148 | src\qq-native-capabilities.js | sandbox-source | C8A0C16FB775372A |
| 149 | src\qq-poke.js | sandbox-source | B5987982905A9323 |
| 150 | src\qq-reliability.js | sandbox-source | 668CF4CF685076D2 |
| 151 | src\qr-renderer.js | sandbox-source | D98CE1A0860B8FEB |
| 152 | src\qzone-auth.js | sandbox-source | 0EDCAAD96B3DD2E6 |
| 153 | src\qzone-data-literal.js | sandbox-source | D5925DB31875E2AE |
| 154 | src\qzone-feeds.js | sandbox-source | 6B6B5E5349E3F7C0 |
| 155 | src\qzone-policy.js | sandbox-source | 167D5217FC2DE287 |
| 156 | src\qzone-protocol.js | sandbox-source | 1FCA733BCC0F1ECB |
| 157 | src\qzone-service.js | sandbox-source | 7F27DF5484A9E9A0 |
| 158 | src\qzone-session.js | sandbox-source | D8F4FDF038D0EB4E |
| 159 | src\README.md | sandbox-source | 7B925D7A2A4E2B1A |
| 160 | src\recharge-request.js | sandbox-source | BF5301CA40E08F47 |
| 161 | src\sandbox-interest-pool.js | sandbox-source | E8EBF2CD6D75186B |
| 162 | src\sandbox-life-engine.js | sandbox-source | CDFB9737D52E5D34 |
| 163 | src\sandbox-memory-lifecycle.js | sandbox-source | A88BAB815624338E |
| 164 | src\sandbox-mood-gate.js | sandbox-source | F68AC9443463A32F |
| 165 | src\service-adapters.js | sandbox-source | 19F946035356A7A2 |
| 166 | src\service-connections-plugin.js | sandbox-source | 648C7D85CCE61531 |
| 167 | src\service-connections.js | sandbox-source | B65BF31291700FCD |
| 168 | src\service-media-tools.js | sandbox-source | FD49752869274B0A |
| 169 | src\singing-library.js | sandbox-source | F1CFABB7C300992E |
| 170 | src\sleep-wake.js | sandbox-source | 7B15B9C07DEAA07C |
| 171 | src\social-assets.js | sandbox-source | F5AFEE7B4AC14A94 |
| 172 | src\social-expression.js | sandbox-source | B016E8CF10426A04 |
| 173 | src\social-images.js | sandbox-source | 974656EF34731DFD |
| 174 | src\social-pacing.js | sandbox-source | 9EF916123E76ED44 |
| 175 | src\social-voice.js | sandbox-source | 396D48B775F21364 |
| 176 | src\soul.js | sandbox-source | C05CAC53B2774818 |
| 177 | src\sync-union.js | sandbox-source | 0E7AEA62A674C8E4 |
| 178 | src\THIRD_PARTY_NOTICES.md | sandbox-source | 9E43952A4A6C9B39 |
| 179 | src\tone-routing.js | sandbox-source | 38308F7EAC8D48EF |
| 180 | src\video-api.js | sandbox-source | B90D4DB670CAF81D |
| 181 | src\video-playback.js | sandbox-source | 6537EFB79521CB50 |
| 182 | src\video-prompt.js | sandbox-source | 414C5A39A46B75A3 |
| 183 | src\video-reader.js | sandbox-source | 22C7F895BF76B6E7 |
| 184 | src\video-runtime.js | sandbox-source | 48E1A7A3EE2AB230 |
| 185 | src\video-subtitles.js | sandbox-source | 2BB2C73999273B02 |
| 186 | src\video-tasks.js | sandbox-source | A493D84B753B9502 |
| 187 | src\voice-studio.js | sandbox-source | 4A44AF7A7C933540 |
| 188 | src\wallet-awareness.js | sandbox-source | 9B8B36547766F4BA |
| 189 | src\watch-live.js | sandbox-source | 9A99645B0146DB27 |
| 190 | src\website-mcp-discovery.js | sandbox-source | 73333F4285F7ED10 |
| 191 | src\website-mcp-http.js | sandbox-source | 547FB9FCBE3C49F7 |
| 192 | src\website-mcp-plugin.js | sandbox-source | 740F69310FB1E4A9 |
| 193 | src\website-mcp-protocol.js | sandbox-source | 4A2690691ADA57E3 |
| 194 | src\website-mcp.js | sandbox-source | 24A05C5DF4CDF4DD |
| 195 | src\website-reading.js | sandbox-source | 29A1CE545DB12971 |
| 196 | src\workflow-inspector.js | sandbox-source | D88B688CEF35D075 |
| 197 | src\workspace-lease.js | sandbox-source | 935FD9454E5A9A55 |
| 198 | reports\沙盒端到端联调报告-20261202.md | test-report | 3ECFAEB85AE8E055 |
| 199 | reports\沙盒隔离测试报告-20261202.md | test-report | C34CBA3EEBFDCC6B |
| 200 | reports\沙盒极限测试报告-20261202.md | test-report | 0E53B7F99DE6BCB2 |
| 201 | reports\沙盒极严整改报告-20261202.md | test-report | 9D5264B1D0A1FADE |
| 202 | reports\沙盒连续生活模块报告-20261202.md | test-report | 1FAA2D7A8540CA21 |
| 203 | reports\沙盒最终验收报告-20261203.md | test-report | 929DC1E7339E293E |
| 204 | reports\HARDENING-FREEZE-20261202.txt | raw-log-or-freeze | CB5EA06D7DA1F9E9 |
| 205 | reports\EXTREME-RAW-RESULT-20261202.txt | raw-log-or-freeze | BDAAAF521F8C311E |
| 206 | reports\FINAL-FREEZE-20261203.txt | raw-log-or-freeze | BC900F96B3998036 |
| 207 | reports\FINAL-RAW-RESULT-20261203.txt | raw-log-or-freeze | CBD06434ECA2BA0B |
| 208 | base\index.js | production-baseline | 865B23D1DD48BF0A |
| 209 | base\operation-policy.js | production-baseline | EA1D9A0B93C1CA93 |
| 210 | base\README.md | baseline-note | 6D392651392E3FD3 |
| 211 | diffs\index-vs-base.diff | diff | BB466D479D880223 |
| 212 | diffs\operation-policy-vs-base.diff | diff | AD7214190E08BB82 |

| 213 | `MANIFEST.csv` | integrity | see `SHA256SUMS.txt` |
| 214 | `SHA256SUMS.txt` | integrity | self-excluded |
| 215 | `GEMINI-AUDIT-INDEX.md` | index | see `SHA256SUMS.txt` |

End of index.

