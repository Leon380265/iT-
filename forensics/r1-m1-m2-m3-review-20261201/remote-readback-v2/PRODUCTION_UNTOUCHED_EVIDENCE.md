# 生产文件未改动证据

生成时间：2026-12-01（用户本地 UTC+9）
范围：R1 M1/M2/M3 审查包整理阶段。

## 1. 本轮写入范围

本轮只写了两个位于 `D:\iT\` 内的目录：

- 既有候选目录：`D:\iT\r1-stage3-candidates-20261201`
- 新 staging/交付目录：`D:\iT\r1-m1-m2-m3-review-20261201`

没有在 `D:\iT\` 之外新建项目工作文件。没有把候选写入生产源码、配置、prompt 或记忆。

## 2. 生产目录与基线

| 路径 | 状态/基线 | 本轮动作 |
|---|---|---|
| `D:\iT\digital-life-core` | Git 仓库，HEAD `ede261e1fb1620175d0fe9ee82611d999762ea55`；工作区在本轮之前已有未提交修改（`M index.ts`、`M package.json`、`M web-ui/...`、`?? config.json`、若干 `.bak` 等） | 未写入 |
| `D:\iT\dsh-im-bridge` | 无 `.git`；目录最后写入 `2026-11-26T18:52:00` | 未写入 |
| `D:\iT\dsh-home` | 无 `.git`；目录最后写入 `2026-12-01T00:20:19` | 未写入 |

`digital-life-core` 的 `git status --porcelain` 显示的是此前就存在的修改/未跟踪文件，不是本轮候选造成；本轮没有执行 `git add/commit/push`，也没有写该仓库的任何文件。

## 3. 关键生产文件哈希（本轮前后未变）

| 文件 | 字节 | 最后写入（本地） | MD5 | SHA256 |
|---|---:|---|---|---|
| `D:\iT\digital-life-core\index.ts` | 359,461 | `2026-11-27T20:38:30` | `39F5A6D826FF00A8B4079106531A2369` | `F81AB6346CBDD54FA2B0CBBC174F26FE94BA9EA564F52EA05D45416E916FC64D` |
| `D:\iT\digital-life-core\web-ui\organs\self-made\memory-v2.ts` | 24,726 | `2026-11-14T20:21:46` | `C6491B78E094634B33A4CFB7DBA2BFAE` | `F387A66A6BF4711D8880C5E99C6F207FFA0ABC1384996C03032CF2CC4345D470` |
| `D:\iT\digital-life-state\organs\kv\memory-v2.json` | 95,135 | `2026-12-01T00:20:31` | `896604E2DC5777D11E9F91C9E41A1FFD` | `6B4DEA6D999A104F14BD9E29879F595CFD777939DFEC6BE174B35DDBCBAEC3E9` |

这些最后写入时间均早于本轮 staging 的 `2026-12-01T18:57:16`（目录时间）；没有本轮写入导致的变化。

## 4. 未执行的动作

- 未启动/重启 DSH 测试 agent。
- 未调用真实 `bridge_context` 或 `organ_memory_v2_*`。
- 未重跑 R1 测试。
- 未修改生产源码、配置、prompt、记忆。
- 未在 `D:\iT\` 之外新建项目文件。
- 未运行 TLS 上传脚本。

## 5. 限制

“未改动”的证据是写入范围、路径时间戳、文件哈希和 Git 状态；不是对全盘所有文件的实时监控。若其他进程在本轮期间修改了生产文件，本证据不覆盖那种外部变化。当前列出的关键文件哈希与时间戳可复核。

## 6. 修订阶段（2026-12-02）

本轮修订仍只写 `D:\iT\r1-m1-m2-m3-review-20261201` 下的 `candidates/`、`history/v1/`、`diff-v2/`、`evidence/v2/`、`tooling/v2/`、`tooling/src/` 与文档；另在 `D:\iT\r1-m1-m2-m3-review-20261201\tooling-restore/` 临时安装 npm 依赖，依赖不进入交付包。`digital-life-core`、`dsh-im-bridge`、`dsh-home` 未写入、未启动/重启 DSH、未执行真实 `bridge_context`/`organ_memory_v2_*`、未重跑 R1。第 3 节的关键生产文件哈希仍为旧版实测值；本轮未重新读取生产文件，因此不把旧哈希当成“本轮前后实时对比”，只作为基线引用。
