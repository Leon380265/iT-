# R1 Redacted Forensic Review — 2026-12-01

This directory contains the redacted, reviewer-facing copies of the R1 tool-routing/authorization forensic material.

## Contents

- `R1_工具路由越权专项只读取证报告_20261201_REDACTED.md`
- `R1_工具路由越权专项只读取证证据_20261201_REDACTED.json`
- `segments/` — 7 report segments covering original lines L0001–L1048, plus 1 JSON segment covering L0001–L0158. These are the exact chunked delivery copies, with each segment headed by its filename and original line range.

## Integrity

| File | Bytes | Lines | SHA256 |
|---|---:|---:|---|
| `R1_工具路由越权专项只读取证报告_20261201_REDACTED.md` | 73,195 | 1,048 | `F330A62F66F664FEA3103E8CC9196BC370CD907CBA9D5627EA6D6FDFA9A792C8` |
| `R1_工具路由越权专项只读取证证据_20261201_REDACTED.json` | 6,092 | 158 | `A0DDAD2D27E97BC8EFF9479BBA45EA38F5D8BD1EA0B4196F0EAF5396B1363619` |

The 7 report segments concatenate to the full report byte-for-byte. The JSON segment is identical to the full JSON.

## Notes

- These are redacted copies. Original local forensic files are not included.
- Private chat identifiers, message/audit/device identifiers, contact identifiers, private user text, private memory bodies, user-home paths, and credential values are replaced with typed placeholders.
- Technical structure, tool names, call counts, code excerpts, evidence references, file hashes, and H1–H4 findings are retained.
- The report and JSON were generated for read-only review; no tests were rerun and no production files were changed.
