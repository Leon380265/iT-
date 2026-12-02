# 第四阶段：三个安装树独有器官的部署漂移核查

- 核查对象：`D:\iT\digital-life-core\web-ui\organs`（源码仓库）与 `D:\iT\dsh-home\profiles\desktop\node_modules\digital-life-core\web-ui\organs`（安装树）
- 核查方式：逐文件大小 + SHA256 对比；源码仓库 `git ls-files` / `git log` 核对；安装树状态文件核对
- 边界：只读；未覆盖、未回写、未重建、未装配

## 0. 结论摘要

| 项目 | 结果 |
|---|---|
| 源码器官文件数 | 15 |
| 安装树器官文件数 | 18 |
| 两边共有文件 | 15 个，大小与 SHA256 **全部一致** |
| 源码独有文件 | 0 |
| 安装树独有文件 | 3 个：`self-made\bubble-format.ts`、`inner-voice.ts`、`work-announce.ts` |
| 三个独有文件的来源 | 均由 `write_new_organ` 生成，manifest `apiVersion:1`、`kind:'custom'`、`capabilities:['prompt']`，有 `getPromptContext` |
| 源码仓库跟踪状态 | 三个文件均未被 `git ls-files` 跟踪，`git log --all` 无历史 |
| 运行状态 | 三个器官状态文件均为 `status=loaded`、`calls=22`、`lastError=null`（12-02 15:47:54 更新） |

**结论：这是“安装树本地新增、未回写源码仓库”的部署漂移，不是源码仓库有而安装树缺失。** 安装树比源码仓库多三个已上线的人格/格式提示词器官；源码仓库没有这三个文件，也没有它们的提交历史。

## 1. 逐文件哈希对比

完整表见 `evidence\organ-hash-compare.csv`。共有 15 个文件全部 `same=True`：

| 相对路径 | 源码字节 | 安装树字节 | SHA256 一致 |
|---|---:|---:|---|
| `attic\diary.ts` | 12,497 | 12,497 | 是 |
| `attic\energy-bonus.ts` | 6,131 | 6,131 | 是 |
| `attic\oxytocin.ts` | 2,626 | 2,626 | 是 |
| `attic\README.md` | 2,676 | 2,676 | 是 |
| `attic\redline-probe-2.ts` | 929 | 929 | 是 |
| `attic\redline-probe-3.ts` | 937 | 937 | 是 |
| `attic\redline-probe.ts` | 956 | 956 | 是 |
| `attic\system-sensor.ts` | 10,143 | 10,143 | 是 |
| `attic\weather.ts` | 8,384 | 8,384 | 是 |
| `self-made\_template.ts` | 3,315 | 3,315 | 是 |
| `self-made\clock.ts` | 4,907 | 4,907 | 是 |
| `self-made\energy-stipend.ts` | 4,623 | 4,623 | 是 |
| `self-made\memory-v2.ts` | 24,777 | 24,777 | 是 |
| `self-made\messenger.ts` | 7,520 | 7,520 | 是 |
| `self-made\README.md` | 5,202 | 5,202 | 是 |

说明：`memory-v2.ts` 两边均 24,777 B、mtime 2026-12-02 10:44:13；但**源码仓库当前有未提交修改**（`git status` 显示 `M web-ui/organs/self-made/memory-v2.ts`），安装树与源码工作区当前字节一致，不等于与源码仓库 HEAD 一致。该未提交修改属于既有工作区状态，本报告不把它算作本次漂移。

## 2. 三个安装树独有器官

| 文件 | 字节 | mtime | SHA256 | manifest |
|---|---:|---|---|---|
| `self-made\bubble-format.ts` | 2,257 | 2026-11-27 08:09:46 | `0D5FD4F539AF1A07C20822FBB406D1D15B142BEF945A9CB438E8FB5EF63F2BE1` | v1.0.0 / apiVersion 1 / custom / `['prompt']` |
| `self-made\inner-voice.ts` | 2,057 | 2026-11-27 07:47:21 | `010B6BFE4C8AAA2CCFE816A1F5DCE107519FE04CD069CB8BF6FA075F0DCAEB8F` | v1.1.0 / apiVersion 1 / custom / `['prompt']` |
| `self-made\work-announce.ts` | 1,817 | 2026-11-25 14:58:03 | `0172B16FB4DF684615952866D91BE5DF8AFD1CBA65F40AE0243514461E5235B8` | v1.0.0 / apiVersion 1 / custom / `['prompt']` |

文件头均标注“由数字生命自己通过 `write_new_organ` 生成”。内容属于人格/输出格式提示词，含用户-specific 的语气与格式规则；**本报告不复制正文，不上传完整 `.ts` 文件**，只保留元数据与哈希。

## 3. 源码仓库跟踪状态

在 `D:\iT\digital-life-core` 执行：

- `git ls-files 'web-ui/organs/self-made/*'` 返回：
  - `README.md`
  - `_template.ts`
  - `clock.ts`
  - `energy-stipend.ts`
  - `memory-v2.ts`
  - `messenger.ts`
- 三个独有文件不在返回列表。
- `git log --oneline --all -- <三个文件>` 无任何提交。
- `git status --short` 显示仓库有其它未提交修改（`index.ts`、`package.json`、`memory-v2.ts`、`bridge.mjs`、`App.tsx`、`OrganTree.tsx` 等）；三个独有文件不在 `git status` 的 untracked 列表里，说明它们位于安装树，不在源码工作区。**不要把它们与源码仓库的未提交修改混为一谈。**

## 4. 运行状态与影响

状态目录：`D:\iT\digital-life-state\organs`

| 器官 | status | version | calls | lastError | 状态文件 mtime |
|---|---|---|---:|---|---|
| `bubble-format` | loaded | 1.0.0 | 22 | null | 2026-12-02 15:47:54 |
| `inner-voice` | loaded | 1.1.0 | 22 | null | 2026-12-02 15:47:54 |
| `work-announce` | loaded | 1.0.0 | 22 | null | 2026-12-02 15:47:54 |

含义：

- 三个器官在 12-02 崩溃前仍在参与提示词拼装；`calls=22` 是器官调用计数，不是崩溃次数。
- 它们不是本次崩溃的嫌疑对象；但它们是“安装树实际行为”的一部分。
- 如果从源码仓库重新构建/覆盖安装 DLC，这三个文件会消失，线上人格/格式提示词会少三条规则，属于**行为回退**。
- 如果只备份安装树而不回写源码仓库，下一次源码构建又可能把它们冲掉，属于**部署漂移反复发生**。

## 5. 风险分级

| 风险 | 说明 | 级别 |
|---|---|---|
| 源码构建覆盖安装树 | 三个器官不在源码仓库，重装/覆盖会丢失 | 高（部署一致性） |
| 源码仓库与安装树行为不一致 | 开发环境看不到线上真实人格提示词 | 中 |
| 三个器官无源码历史/无审查记录 | 无法追溯谁在何时改过提示词 | 中 |
| 器官状态 `loaded` 但 host 警告 | `energy-stipend`/`messenger` 的 `getPromptContext` 警告未反映到状态；与三个独有器官不是同一问题 | 中（已另列 organ 报告） |
| 把三个文件直接上传 GitHub | 含用户-specific 人格/格式提示词，属私人内容 | 高（隐私） |

## 6. 建议（供龙娘拍板，本阶段不执行）

1. **先确定权威源**：是以安装树为线上权威，还是以源码仓库为构建权威。两者只能选一个作为“真源”，否则每次重装都会漂移。
2. **若要保留三个器官**：由龙娘审查后，把三个 `.ts` 文件回写源码仓库对应目录，并补提交记录；但**不要上传到公开 GitHub**，除非先做人格文本脱敏/授权。
3. **若决定废弃**：先从安装树备份，再从源码构建重新装配；不要直接删除线上文件，避免不可逆。
4. **装配前备份**：至少备份 `web-ui\organs\self-made` 整个目录与 `digital-life-state\organs` 状态文件；备份只放 `D:\iT\` 审查目录。
5. **构建流程加校验**：在 DLC 打包/安装步骤加“安装树器官清单 vs 源码清单”差异报告；差异非空时阻止静默覆盖，改为人工确认。
6. **不要把 GitHub 源码仓库当作生产重建源**：第三阶段已确认该仓库与安装树存在差异；直接 clone/rebuild 可能覆盖线上自定义器官。

## 7. 证据文件

- `evidence\organ-hash-compare.csv`：15 个共有文件的源码/安装树大小与 SHA256
- `source\organs\install-only-metadata.csv`：三个独有器官的元数据（待生成/打包时附）
- 安装树目录：`D:\iT\dsh-home\profiles\desktop\node_modules\digital-life-core\web-ui\organs`
- 源码目录：`D:\iT\digital-life-core\web-ui\organs`
- 状态目录：`D:\iT\digital-life-state\organs`

## 8. 大白话总结

源码仓库里有 15 个器官，安装树里有 18 个；多出来的 3 个是线上自己用 `write_new_organ` 生成的人格/格式提示词器官，源码仓库根本没跟踪。它们现在都还在正常加载、各被调了 22 次。问题不是“安装树缺文件”，而是“线上多出来的东西没回写源码”。所以下次一重装，这三条人格规则就可能被冲掉；但也不能为了省事直接把这三个文件传到公开 GitHub，因为里面是用户-specific 的私人提示词。先把“谁是真源”定下来，再决定回写还是废弃。
