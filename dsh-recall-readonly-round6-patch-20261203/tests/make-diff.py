import difflib
from pathlib import Path

r5 = Path(r'D:\iT\dsh-recall-readonly-round5-patch-20261203')
r6 = Path(r'D:\iT\dsh-recall-readonly-round6-patch-20261203')
pairs = [
    ('index.js', 'index.js', 'index.js'),
    ('console.html', 'console.html', 'console.html'),
    ('evidence/local-persona-state.js', 'evidence/local-persona-state.js', 'evidence/local-persona-state.js'),
]
chunks = ['# 第六轮补丁差异（第五轮固定提交 → 第六轮）\n', '\n基线：`3a1da0b774c570c42ac801e2b7c92ce7464d68f2`；仅列修改文件。\n']
for rel, oldrel, newrel in pairs:
    old = (r5 / oldrel).read_text(encoding='utf-8').splitlines(keepends=True)
    new = (r6 / newrel).read_text(encoding='utf-8').splitlines(keepends=True)
    diff = list(difflib.unified_diff(old, new, fromfile='round5/' + rel, tofile='round6/' + rel, n=3))
    chunks.append('\n## `' + rel + '`\n\n```diff\n' + ''.join(diff) + '```\n')
(r6 / 'PATCH_DIFF.md').write_text(''.join(chunks), encoding='utf-8')
print('diff bytes', (r6 / 'PATCH_DIFF.md').stat().st_size)
