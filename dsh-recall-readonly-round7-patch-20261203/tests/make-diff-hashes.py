import difflib, hashlib, csv
from pathlib import Path

r6 = Path(r'D:\iT\dsh-recall-readonly-round6-patch-20261203')
r7 = Path(r'D:\iT\dsh-recall-readonly-round7-patch-20261203')
chunks = ['# 第七轮补丁差异（第六轮固定提交 → 第七轮）\n', '\n基线：`e73acd0b424b0c3a9fedf671df5eb43bc7975f10`；生产代码只改 `console.html`。\n']
for rel in ['console.html', 'tests/run-tests.mjs']:
    old = (r6 / rel).read_text(encoding='utf-8').splitlines(keepends=True)
    new = (r7 / rel).read_text(encoding='utf-8').splitlines(keepends=True)
    diff = list(difflib.unified_diff(old, new, fromfile='round6/' + rel, tofile='round7/' + rel, n=5))
    chunks.append('\n## `' + rel + '`\n\n```diff\n' + ''.join(diff) + '```\n')
(r7 / 'PATCH_DIFF.md').write_text(''.join(chunks), encoding='utf-8')

before = [
    ('console.html', 624445, 'E33B59F2EC361D5C5798A84029E18C6E43443DD471E3F87EFE19855CCAE32F4E', '第六轮固定提交 e73acd0 实际回读'),
    ('index.js', 981561, 'AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862', '第六轮固定'),
    ('evidence/local-persona-state.js', 6246, 'D92A76866DAE624AF5585A997A18990935BF0C90F1D8B3976F0E46B35E7BCD43', '第六轮固定'),
    ('evidence/life-memory.js', 55843, '17242E2F5397E49378A9A8947ACAF6CE06CF0F1A035925AFF82679A200FFDFAA', '第六轮固定'),
    ('evidence/life-execution.js', 24124, '7E14075A9DC8A244A07E20F54F470A84B387B8886A9563E09DAC076BBAC03CFB', '第六轮固定'),
    ('evidence/context-demand.js', 6339, '55623D516D76F53FA8A2128711025FE94A4622AB9940E3C41C88596D7BAE3A24', '第六轮固定'),
    ('tests/run-tests.mjs', 43207, '1063DE524FF2D4CED869AA1AC148E68D2C84D39970932B4C8073016CE58211AD', '第六轮固定'),
]
with (r7 / 'SOURCE_HASHES_BEFORE.csv').open('w', encoding='utf-8-sig', newline='') as f:
    w = csv.writer(f); w.writerow(['path', 'bytes', 'sha256', 'source']); w.writerows(before)
after_paths = ['console.html', 'index.js', 'evidence/local-persona-state.js', 'evidence/life-memory.js', 'evidence/life-execution.js', 'evidence/context-demand.js', 'tests/run-tests.mjs']
with (r7 / 'SOURCE_HASHES_AFTER.csv').open('w', encoding='utf-8-sig', newline='') as f:
    w = csv.writer(f); w.writerow(['path', 'bytes', 'sha256', 'change'])
    bm = {p: h for p, _, h, _ in before}
    for rel in after_paths:
        p = r7 / rel
        h = hashlib.sha256(p.read_bytes()).hexdigest().upper()
        change = 'unchanged' if bm.get(rel) == h else ('new' if rel not in bm else 'modified')
        w.writerow([rel, p.stat().st_size, h, change])
print({'diff': (r7 / 'PATCH_DIFF.md').stat().st_size})
