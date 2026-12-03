from pathlib import Path
import difflib

round4 = Path(r"D:\iT\dsh-recall-readonly-round4-patch-20261203")
round5 = Path(r"D:\iT\dsh-recall-readonly-round5-patch-20261203")

def unified(before, after, label):
    a = before.read_text(encoding="utf-8").splitlines(keepends=True)
    b = after.read_text(encoding="utf-8").splitlines(keepends=True)
    return "".join(difflib.unified_diff(
        a, b,
        fromfile=f"a/{label}",
        tofile=f"b/{label}",
        lineterm="\n",
    ))

parts = [
    "# R6 + R7 第五轮沙盒修订 Diff\n\n",
    "基线：第四轮固定提交 `3a2153baa2dacf125cd8f3d97c91a290fc6138d7`。\n\n",
    "## index.js\n\n",
    "```diff\n",
    unified(round4 / "index.js", round5 / "index.js", "index.js"),
    "```\n\n",
    "## console.html\n\n",
    "```diff\n",
    unified(round4 / "console.html", round5 / "console.html", "console.html"),
    "```\n",
]
(round5 / "PATCH_DIFF.md").write_text("".join(parts), encoding="utf-8")
print((round5 / "PATCH_DIFF.md").stat().st_size)
