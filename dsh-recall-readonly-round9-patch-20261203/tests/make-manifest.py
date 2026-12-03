import csv, hashlib
from pathlib import Path

root = Path(r'D:\iT\dsh-recall-readonly-round9-patch-20261203')
roles = {
    'console.html': 'patched production source',
    'index.js': 'fixed baseline, unchanged',
    'PATCH_DIFF.md': 'full diff round8 -> round9',
    'PATCH_IMPLEMENTATION_REPORT.md': 'implementation report',
    'PATCH_TEST_REPORT.md': 'test report',
    'PRODUCTION_UNCHANGED.txt': 'production no-change proof',
    'R9_FEATURE_SHAPE_REPORT.md': 'R9 feature shape report',
    'R6_WRITE_REFRESH_TEST_MATRIX.csv': 'R6 item matrix',
    'R8_FEATURE_FAIL_CLOSED_TEST_MATRIX.csv': 'R8 retained matrix',
    'R9_FEATURE_SHAPE_TEST_MATRIX.csv': 'R9 item matrix',
    'R7_OWNER_REQUEST_TEST_MATRIX.csv': 'R7 retained matrix',
    'REGRESSION_TEST_MATRIX.csv': 'regression matrix',
    'README.md': 'package index',
    'SECURITY_SCAN.txt': 'sensitive scan',
    'SOURCE_HASHES_BEFORE.csv': 'hashes before',
    'SOURCE_HASHES_AFTER.csv': 'hashes after',
}
files = sorted(p for p in root.rglob('*') if p.is_file() and p.name not in {'MANIFEST.csv', 'SHA256SUMS.txt', 'RAW_READBACK.csv'})
with (root / 'MANIFEST.csv').open('w', encoding='utf-8-sig', newline='') as f:
    w = csv.writer(f); w.writerow(['path', 'bytes', 'sha256', 'role'])
    for p in files:
        rel = p.relative_to(root).as_posix()
        role = roles.get(rel)
        if role is None:
            if rel.startswith('evidence/'): role = 'fixed baseline evidence, unchanged'
            elif rel.startswith('tests/'): role = 'test script or result'
            else: role = 'supporting file'
        w.writerow([rel, p.stat().st_size, hashlib.sha256(p.read_bytes()).hexdigest().upper(), role])

sum_files = sorted(p for p in root.rglob('*') if p.is_file() and p.name not in {'SHA256SUMS.txt', 'RAW_READBACK.csv'})
with (root / 'SHA256SUMS.txt').open('w', encoding='utf-8', newline='') as f:
    for p in sum_files:
        f.write(f"{hashlib.sha256(p.read_bytes()).hexdigest().upper()}  {p.relative_to(root).as_posix()}\n")
print({'manifest_rows': len(files), 'sums_rows': len(sum_files)})
