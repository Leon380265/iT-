from pathlib import Path
import difflib

round3 = Path(r"D:\iT\dsh-recall-readonly-round3-patch-20261203\github-review-package")
round4 = Path(r"D:\iT\dsh-recall-readonly-round4-patch-20261203")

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
    "# R6 + R7 第四轮沙盒修订 Diff\n\n",
    "基线：第三轮固定提交 `e92e5c5351f0d19eb3094c43806591540a0a8369`。\n\n",
    "## index.js\n\n",
    "```diff\n",
    unified(round3 / "index.js", round4 / "index.js", "index.js"),
    "```\n\n",
    "## console.html\n\n",
    "```diff\n",
    unified(round3 / "frontend" / "console.html", round4 / "console.html", "console.html"),
    "```\n",
]
(round4 / "PATCH_DIFF.md").write_text("".join(parts), encoding="utf-8")
print((round4 / "PATCH_DIFF.md").stat().st_size)
