from pathlib import Path
import difflib
root = Path(r"D:\iT\dsh-recall-readonly-round3-patch-20261203")
before = (root / "evidence" / "baseline" / "index.before.js").read_text(encoding="utf-8")
after = (root / "source" / "index.js").read_text(encoding="utf-8")
diff = list(difflib.unified_diff(
    before.splitlines(),
    after.splitlines(),
    fromfile="evidence/baseline/index.before.js",
    tofile="source/index.js",
    n=3,
    lineterm="",
))
body = "\n".join(diff)
out = """# PATCH_DIFF

基线：`index.before.js` 978,507 B / `FD305900...D7`  
修改后：`source/index.js` 981,405 B / `BFD945...16DB`

本 diff 只包含 `index.js` 的文本差异。`local-persona-state.js`、`memory-hub.js` 未修改。

```diff
%s
```

## 未修改文件

- `source/local-persona-state.js`：与基线字节、SHA256 完全一致。
- `source/memory-hub.js`：与基线字节、SHA256 完全一致。
- 生产 `D:\\iT\\dsh-im-bridge\\index.js`：未写入。
- 生产 `D:\\iT\\dsh-home\\im-bridge\\settings.json`：未写入。
- `app.asar`：未写入。
""" % body
(root / "PATCH_DIFF.md").write_text(out, encoding="utf-8")
print("DIFF_LINES", len(diff), "BYTES", len(out.encode("utf-8")))
