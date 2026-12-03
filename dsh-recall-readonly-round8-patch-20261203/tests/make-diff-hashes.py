import difflib, hashlib, csv
from pathlib import Path

r7 = Path(r'D:\iT\dsh-recall-readonly-round7-patch-20261203')
r8 = Path(r'D:\iT\dsh-recall-readonly-round8-patch-20261203')
chunks = ['# 第八轮补丁差异（第七轮固定提交 90bb764 → 第八轮）\n', '\n基线：`90bb764ff9674a66c846340918371539c8d7ad3b`；生产代码只改 `console.html`。\n']
for rel in ['console.html', 'tests/run-tests.mjs', 'tests/check-console-script.mjs']:
    old = (r7 / rel).read_text(encoding='utf-8').splitlines(keepends=True)
    new = (r8 / rel).read_text(encoding='utf-8').splitlines(keepends=True)
    diff = list(difflib.unified_diff(old, new, fromfile='round7/' + rel, tofile='round8/' + rel, n=5))
    chunks.append('\n## `' + rel + '`\n\n```diff\n' + ''.join(diff) + '```\n')
(r8 / 'PATCH_DIFF.md').write_text(''.join(chunks), encoding='utf-8')

before = [
    ('console.html', 625549, 'FCC0D98EE224EEBF3E9F477A2BC9BC8B06BB8AA020A8E1131BB851DBFD058457', '第七轮固定提交 90bb764 实际回读'),
    ('index.js', 981561, 'AFF1C5E667310243AD1F5335F8C42E55C8D364E305162FC135E27B7DD050C862', '第七轮固定'),
    ('evidence/local-persona-state.js', 6246, 'D92A76866DAE624AF5585A997A18990935BF0C90F1D8B3976F0E46B35E7BCD43', '第七轮固定'),
    ('evidence/life-memory.js', 55843, '17242E2F5397E49378A9A8947ACAF6CE06CF0F1A035925AFF82679A200FFDFAA', '第七轮固定'),
    ('evidence/life-execution.js', 24124, '7E14075A9DC8A244A07E20F54F470A84B387B8886A9563E09DAC076BBAC03CFB', '第七轮固定'),
    ('evidence/context-demand.js', 6339, '55623D516D76F53FA8A2128711025FE94A4622AB9940E3C41C88596D7BAE3A24', '第七轮固定'),
    ('tests/run-tests.mjs', 49210, '50A4BA34A992E3AC4B7FCFE6E3DAEEB204C6C4C8928F2AC2C57B19E38C1782B3', '第七轮固定'),
    ('tests/check-console-script.mjs', 616, 'B1DBE27C56D9F9B2DBDD8A8CF8F6E62E83F15608DBCD2027EB7C19FBA25F13C0', '第七轮固定'),
]
with (r8 / 'SOURCE_HASHES_BEFORE.csv').open('w', encoding='utf-8-sig', newline='') as f:
    w = csv.writer(f); w.writerow(['path', 'bytes', 'sha256', 'source']); w.writerows(before)
after_paths = ['console.html', 'index.js', 'evidence/local-persona-state.js', 'evidence/life-memory.js', 'evidence/life-execution.js', 'evidence/context-demand.js', 'tests/run-tests.mjs', 'tests/check-console-script.mjs']
with (r8 / 'SOURCE_HASHES_AFTER.csv').open('w', encoding='utf-8-sig', newline='') as f:
    w = csv.writer(f); w.writerow(['path', 'bytes', 'sha256', 'change'])
    bm = {p: h for p, _, h, _ in before}
    for rel in after_paths:
        p = r8 / rel
        h = hashlib.sha256(p.read_bytes()).hexdigest().upper()
        change = 'unchanged' if bm.get(rel) == h else ('new' if rel not in bm else 'modified')
        w.writerow([rel, p.stat().st_size, h, change])
print({'diff': (r8 / 'PATCH_DIFF.md').stat().st_size})
