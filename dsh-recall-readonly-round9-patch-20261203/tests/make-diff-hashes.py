import difflib, hashlib, csv
from pathlib import Path

r8 = Path(r'D:\iT\dsh-recall-readonly-round8-patch-20261203')
r9 = Path(r'D:\iT\dsh-recall-readonly-round9-patch-20261203')
chunks = ['# 第九轮补丁差异（第八轮固定提交 61476a6 → 第九轮）\n', '\n基线：`61476a6e48226917f5a1b0ddcc8be8cd6fb215b2`；生产代码只改 `console.html`。\n']
for rel in ['console.html', 'tests/run-tests.mjs', 'tests/export-matrices.py']:
    old = (r8 / rel).read_text(encoding='utf-8').splitlines(keepends=True)
    new = (r9 / rel).read_text(encoding='utf-8').splitlines(keepends=True)
    diff = list(difflib.unified_diff(old, new, fromfile='round8/' + rel, tofile='round9/' + rel, n=5))
    chunks.append('\n## `' + rel + '`\n\n```diff\n' + ''.join(diff) + '```\n')
(r9 / 'PATCH_DIFF.md').write_text(''.join(chunks), encoding='utf-8')

before_paths = ['console.html', 'index.js', 'evidence/local-persona-state.js', 'evidence/life-memory.js',
                'evidence/life-execution.js', 'evidence/context-demand.js', 'tests/run-tests.mjs',
                'tests/check-console-script.mjs']
with (r9 / 'SOURCE_HASHES_BEFORE.csv').open('w', encoding='utf-8-sig', newline='') as f:
    w = csv.writer(f); w.writerow(['path', 'bytes', 'sha256', 'source'])
    for rel in before_paths:
        p = r8 / rel
        w.writerow([rel, p.stat().st_size, hashlib.sha256(p.read_bytes()).hexdigest().upper(), '第八轮固定提交 61476a6'])

with (r9 / 'SOURCE_HASHES_AFTER.csv').open('w', encoding='utf-8-sig', newline='') as f:
    w = csv.writer(f); w.writerow(['path', 'bytes', 'sha256', 'change'])
    before_hash = {rel: hashlib.sha256((r8 / rel).read_bytes()).hexdigest().upper() for rel in before_paths}
    for rel in before_paths + ['tests/export-matrices.py']:
        p = r9 / rel
        h = hashlib.sha256(p.read_bytes()).hexdigest().upper()
        change = 'unchanged' if before_hash.get(rel) == h else ('new' if rel not in before_hash else 'modified')
        w.writerow([rel, p.stat().st_size, h, change])
print({'diff': (r9 / 'PATCH_DIFF.md').stat().st_size})
