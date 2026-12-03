import csv
import hashlib
from pathlib import Path

root = Path(r"D:\iT\dsh-recall-readonly-round5-patch-20261203")
exclude_manifest = {"MANIFEST.csv", "SHA256SUMS.txt", "RAW_READBACK.csv"}
exclude_sums = {"SHA256SUMS.txt", "RAW_READBACK.csv"}

def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest().upper()

def rel(path):
    return path.relative_to(root).as_posix()

all_files = sorted(p for p in root.rglob("*") if p.is_file() and p.suffix.lower() != ".zip")
manifest_files = [p for p in all_files if p.name not in exclude_manifest]
sum_files = [p for p in all_files if p.name not in exclude_sums]

with open(root / "MANIFEST.csv", "w", encoding="utf-8", newline="") as f:
    w = csv.writer(f, lineterminator="\n")
    w.writerow(["path", "bytes", "sha256"])
    for p in manifest_files:
        w.writerow([rel(p), p.stat().st_size, sha(p)])

with open(root / "SHA256SUMS.txt", "w", encoding="utf-8", newline="\n") as f:
    for p in sum_files:
        f.write(f"{sha(p)}  {rel(p)}\n")

print("MANIFEST", len(manifest_files), (root / "MANIFEST.csv").stat().st_size)
print("SHA", len(sum_files), (root / "SHA256SUMS.txt").stat().st_size)
