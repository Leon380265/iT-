import csv, hashlib
from pathlib import Path

root = Path(r'D:\iT\dsh-recall-readonly-round6-patch-20261203')
before = [
    ('index.js', 981629, '4C583ED7388B7E2CF694E9B5CBA9F03E3BB4B15793B650BDDB30C668DB43AF48', '第五轮 GitHub 固定提交 3a1da0b 实际回读'),
    ('console.html', 618140, 'A2EB5463DB44EB8DF9260D74D96B6A399D5190DF6C6DFD29C434E2D06A4CD8E6', '第五轮 GitHub 固定提交 3a1da0b 实际回读'),
    ('evidence/local-persona-state.js', 5223, 'DAE3CCA8AE6BC414D8F60E97728EE5CEF6BAF7CF1A5DCC89C6C6CAC033A1EA67', '第五轮固定 evidence'),
    ('evidence/life-memory.js', 55843, '17242E2F5397E49378A9A8947ACAF6CE06CF0F1A035925AFF82679A200FFDFAA', '第五轮固定 evidence'),
    ('evidence/life-execution.js', 24124, '7E14075A9DC8A244A07E20F54F470A84B387B8886A9563E09DAC076BBAC03CFB', '第五轮固定 evidence'),
    ('evidence/context-demand.js', 6339, '55623D516D76F53FA8A2128711025FE94A4622AB9940E3C41C88596D7BAE3A24', '生产固定 context-demand.js 原样复制'),
]
after_paths = ['index.js', 'console.html', 'evidence/local-persona-state.js', 'evidence/life-memory.js', 'evidence/life-execution.js', 'evidence/context-demand.js', 'tests/run-tests.mjs', 'tests/check-console-script.mjs']

with (root / 'SOURCE_HASHES_BEFORE.csv').open('w', encoding='utf-8-sig', newline='') as f:
    w = csv.writer(f); w.writerow(['path', 'bytes', 'sha256', 'source']); w.writerows(before)

with (root / 'SOURCE_HASHES_AFTER.csv').open('w', encoding='utf-8-sig', newline='') as f:
    w = csv.writer(f); w.writerow(['path', 'bytes', 'sha256', 'change'])
    before_map = {p: h for p, _, h, _ in before}
    for rel in after_paths:
        p = root / rel
        h = hashlib.sha256(p.read_bytes()).hexdigest().upper()
        change = 'unchanged' if before_map.get(rel) == h else ('new' if rel not in before_map else 'modified')
        w.writerow([rel, p.stat().st_size, h, change])
print('hashes written')
