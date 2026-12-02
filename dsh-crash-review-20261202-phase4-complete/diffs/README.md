# Diff 说明

本目录的 diff 由本包内的 `source/bridge-backups/*` 与 `source/bridge-current/*` 重新生成，命令形态：

```text
git diff --no-index --unified=10 -- <backup> <current>
```

`--unified=10` 是为了保留足够上下文；`git diff --no-index` 在文件有差异时退出码为 1，这是正常现象，不是生成失败。

| 文件 | 前基线 | 当前 | 性质 |
|---|---|---|---|
| `index.js.diff` | `bak-before-final-20261202` 976,526 B | 978,578 B | 12-02 直接前后；8 hunks |
| `agent-isolation.js.diff` | `bak-before-final-20261202` 8,094 B | 8,104 B | 12-02 直接前后；1 hunk |
| `soul.js.diff` | `bak-before-final-20261202` 9,529 B | 9,861 B | 12-02 直接前后；1 hunk |
| `importance-index.js.diff` | `bak-before-final-20261202` 7,797 B | 8,126 B | 12-02 直接前后；1 hunk |
| `expression-learning.js.vs-20261122.diff` | 2026-11-22 历史副本 9,617 B | 9,658 B | **历史参照，不是 12-02 直接前基线** |

## 必须注意

- `expression-learning.js` 没有 12-02 直接前备份。该 diff 只能说明“当前与 11-22 历史副本的差异是 `readOnly` 包装”，不能声称是精确前后 diff。
- diff 文件路径中出现的绝对路径属于本机取证路径，不含密钥/Token/私人聊天。
- 若用 `git apply` 复现，请先把路径映射到本包目录；不要直接对生产目录执行 apply。
- 本包不提供生产补丁，也不授权装配；diff 只用于审查。
