# 第四阶段：修改前后版本与可信程度清单

- 审查对象：`D:\iT\dsh-im-bridge` 的五个生产文件
- 审查方式：只读枚举 + SHA256 + mtime 排序；不做内容改写
- 完整机器清单：`evidence\baseline-inventory.csv`（76 行：5 个当前版本、67 个 `.bak*`、4 个 expression 历史副本）

## 1. 直接前基线

| 文件 | 当前字节 | 当前 SHA256 | 直接前基线 | 基线字节 | 基线 SHA256 | 可信度 |
|---|---:|---|---|---:|---|---|
| `importance-index.js` | 8,126 | `1FB9BFCD569EA93BB2963430B182A191A53FB228C505054407C8E2A42F651DBB` | `importance-index.js.bak-before-final-20261202` | 7,797 | `CEDD2D0CA300F72CFB0C04358E2E380CA35DE7F5452BADF2093B18A80CAF0653` | A（直接） |
| `agent-isolation.js` | 8,104 | `FC7C483597529AB46F9122CD3618813D612579268AE9A4E457D6E8E9F802597E` | `agent-isolation.js.bak-before-final-20261202` | 8,094 | `2BFC636B7994598C067D557946902A62F464AFB0D7AA8032B2129C6EB917C46A` | A（直接） |
| `expression-learning.js` | 9,658 | `32C0FE29687C18F1C0C77A5B508A0D61A1404DB99BE648FDDA831DAD5078142C` | **无 12-02 直接前基线** | — | — | D（不可精确 diff） |
| `soul.js` | 9,861 | `C05CAC53B277481832235367256589B3B5BEC21ABEE0071B2901CFC2D35577E1` | `soul.js.bak-before-final-20261202` | 9,529 | `54BFA8B5E99476E686FAF51B1373F5253B6DD2F298EA73C4FBDFE5B2B9EC9553` | A（直接） |
| `index.js` | 978,578 | `865B23D1DD48BF0ACBCEDF9DECBCA242607A113EC569FCD3270E4312D7AB086A` | `index.js.bak-before-final-20261202` | 976,526 | `BACFE988631C9EE74B2B4F71EFE887E20D8800467F267574A1971C850D6BE5E9` | A（直接） |

直接前基线的判定标准：同一目录、同一文件名、mtime 紧邻当前版本之前、文件内容与当前版本存在可解释的单一阶段差异；没有跨目录复制或改名。四个文件满足。

## 2. 其它备份（含同日与更早）

| 文件 | 备份总数 | 代表 | 可信度 | 是否用于本次 diff |
|---|---:|---|---|---|
| `importance-index.js` | 3 | `bak-before-claude-20261202`、`bak-before-final-20261202`、`bak-before-ultimate-20261202` | 三份字节与 SHA256 完全相同（7,797 B / `CEDD2D0C...`），均为 10:22:53.998 | 用 `final`；其余视为同内容副本 |
| `agent-isolation.js` | 4 | 11:07 的 review-handoff、11:25 的 claude/ultimate、13:15 的 final | 只有 13:15 的 final 是当前版本前最后一份；11:25 两份同哈希 | 用 `final`；其余是中间阶段 |
| `expression-learning.js` | 0 | 无 | D（没有同日备份） | 不用；只能做 11-22 历史参照 |
| `soul.js` | 4 | 11:37 epochfix、12:30 ultimate、12:49 claude、13:19 final | 只有 13:19 final 是最后一份 | 用 `final`；其余是中间阶段 |
| `index.js` | 56 | 11-18 至 12-02 13:19 的连续补丁备份 | 只有 13:19 的 final 紧邻当前版本；其余均早于 final | 用 `final`；其余不参与最终 diff |

同日/中间阶段备份可以作为“演化路径”参考，但不能替代直接前基线；原因是它们分别对应不同补丁阶段，无法证明中间没有其它未备份改动。

## 3. expression-learning 历史参照

| 副本 | 字节 | SHA256 | 可信度 | 用途 |
|---|---:|---|---|---|
| `D:\iT\_backup\20261122_link\B_full\expression-learning.js` | 9,617 | `2D91FABA2E2EA1CB898D97D5164B76A8A68F8645019A19F683D9AC9C2BD15C12` | C（历史参照） | 仅用于观察 `readOnly` 包装的演化方向 |
| `D:\iT\backup\DSH更新前备份-20261121\dsh-im-bridge\expression-learning.js` | 9,617 | 同上 | C（历史参照） | 同上 |
| `D:\iT\backup\20261114-233811\desktop-im-bridge\expression-learning.js` | 9,617 | 同上 | C（历史参照） | 同上 |
| `D:\iT\backup\DSH更新前备份-20261121\dsh-im-bridge_desktop-node_modules\expression-learning.js` | 9,617 | 同上 | C（历史参照） | 同上 |

四份历史副本字节完全一致，mtime 均为 2026-11-06 23:46:42，均不是 12-02 直接前版本。它们与当前版本的差异只能说明“`readOnly` 包装是后来加的”，不能证明 12-02 当天还改了什么，也不能把该 diff 当作精确前后 diff。

## 4. 编辑器备份与其它副本

- `D:\iT\dsh-im-bridge` 下没有 `.swp`、`.swo`、`*~`、`.tmp`、`.orig` 形式的编辑器备份。
- `D:\iT` 内存在大量同名 `index.js`（其它项目、node_modules、归档），已按路径排除；它们不是同一生产文件，未用于 diff。
- `evidence\baseline-inventory.csv` 保留全部 67 个 `.bak*` 的路径、字节、mtime、SHA256、Trust、Use 字段，供龙娘逐项复核。

## 5. 结论

- 四个文件有 A 级直接前基线，可做精确 diff。
- `expression-learning.js` 只有 C 级历史参照，**不能做精确前后 diff**；报告已明确标注，不伪造 diff。
- 同日其它备份不参与最终 diff；只用于解释补丁阶段。
- 所有判断仅基于本地文件字节与 mtime，没有启动或修改任何生产进程/文件。

