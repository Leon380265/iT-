import csv
import hashlib
from pathlib import Path

r4 = Path(r"D:\iT\dsh-recall-readonly-round4-patch-20261203")
r5 = Path(r"D:\iT\dsh-recall-readonly-round5-patch-20261203")
prod = Path(r"D:\iT\dsh-im-bridge")

def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest().upper()

before = [
    ("index.js", r4 / "index.js", "第四轮固定提交内容"),
    ("console.html", r4 / "console.html", "第四轮固定提交内容"),
    ("evidence/local-persona-state.js", r4 / "evidence" / "local-persona-state.js", "第四轮固定纯函数"),
    ("production/index.js", prod / "index.js", "生产只读基线"),
    ("production/console.html", prod / "console.html", "生产只读基线"),
    ("production/life-memory.js", prod / "life-memory.js", "生产只读基线"),
    ("production/life-execution.js", prod / "life-execution.js", "生产只读基线"),
]
after = [
    ("index.js", r5 / "index.js", "第五轮修改后"),
    ("console.html", r5 / "console.html", "第五轮修改后"),
    ("evidence/local-persona-state.js", r5 / "evidence" / "local-persona-state.js", "原样复制"),
    ("evidence/life-memory.js", r5 / "evidence" / "life-memory.js", "原样复制，供 R7 取证"),
    ("evidence/life-execution.js", r5 / "evidence" / "life-execution.js", "原样复制，供 R7 取证"),
    ("production/index.js", prod / "index.js", "生产只读基线（应未变）"),
    ("production/console.html", prod / "console.html", "生产只读基线（应未变）"),
    ("production/life-memory.js", prod / "life-memory.js", "生产只读基线（应未变）"),
    ("production/life-execution.js", prod / "life-execution.js", "生产只读基线（应未变）"),
]

def write(name, rows):
    with open(r5 / name, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["role", "path", "bytes", "sha256", "note"])
        for role, path, note in rows:
            w.writerow([role, str(path), path.stat().st_size, sha(path), note])

write("SOURCE_HASHES_BEFORE.csv", before)
write("SOURCE_HASHES_AFTER.csv", after)
print("OK", (r5 / "SOURCE_HASHES_BEFORE.csv").stat().st_size, (r5 / "SOURCE_HASHES_AFTER.csv").stat().st_size)
