import csv, hashlib
from pathlib import Path

root = Path(r'D:\iT\dsh-recall-readonly-round6-patch-20261203')
exclude = {'MANIFEST.csv', 'SHA256SUMS.txt', 'RAW_READBACK.csv'}
files = sorted([p for p in root.rglob('*') if p.is_file() and p.name not in exclude and p.suffix.lower() != '.zip'], key=lambda p: p.as_posix())
with (root / 'MANIFEST.csv').open('w', encoding='utf-8-sig', newline='') as f:
    w = csv.writer(f)
    w.writerow(['path', 'bytes', 'sha256'])
    for p in files:
        w.writerow([p.relative_to(root).as_posix(), p.stat().st_size, hashlib.sha256(p.read_bytes()).hexdigest().upper()])
manifest_hash = hashlib.sha256((root / 'MANIFEST.csv').read_bytes()).hexdigest().upper()
files_for_sums = files + [root / 'MANIFEST.csv']
with (root / 'SHA256SUMS.txt').open('w', encoding='utf-8', newline='\n') as f:
    for p in files_for_sums:
        f.write(hashlib.sha256(p.read_bytes()).hexdigest().upper() + '  ' + p.relative_to(root).as_posix() + '\n')
print({'manifest_files': len(files), 'manifest_hash': manifest_hash, 'sums': len(files_for_sums)})
