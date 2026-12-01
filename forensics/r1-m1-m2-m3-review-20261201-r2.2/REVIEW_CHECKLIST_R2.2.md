# R2.2 审查清单

生成时间：2026-12-02（UTC+9）
基线：R2.1 `78f93fc775c776f7ab7a4d4cd0160d5f869d459d`

## A. 交付边界

- [x] 只修改 R2.1 独立候选包中的源码、测试、说明、diff、证据。
- [x] 未修改生产源码/配置/prompt/记忆/真实运行环境。
- [x] 未启动/重启 DSH、小鱼或任何测试 agent。
- [x] 未执行真实 `bridge_context`/`organ_memory_v2_*`/其他真实工具。
- [x] 未重跑 R1，未部署，未提交生产变更。
- [x] 未运行 TLS 上传脚本或其他历史上传工具。
- [x] 工作文件在 `D:\iT\` 及其子目录内。
- [x] R2/R2.1 原始 commit 与文件未覆盖；新包为独立目录。

## B. 修改前核对与备份

- [x] `BASELINE_R2.1_FILES.csv` 记录 5 个变更文件的路径、字节、行数、MD5、SHA256。
- [x] `history/v4/` 保存 R2.1 的 5 个原始文件。
- [x] 5 个文件 `backup_match=True`，逐字节 SHA256 与 R2.1 原始文件一致。
- [x] 备份完成后才修改 `candidates/`。

## C. Lifecycle 注册窗口

- [x] 每个 owner 有 `installing`/`installed`/`failed`/`disposed`/`dispose_failed` 状态。
- [x] `registerFor` 只在 owner `installing` 时接受登记。
- [x] 成功组件完整 disposer 校验通过后，同步转交 pending partial 并关闭注册入口。
- [x] 转交与关窗之间无 `await`。
- [x] 成功转交后的旧 register 回调被拒绝（M1、M2 各一例）。
- [x] M1/M2/M3 安装/启动失败后的旧 register 回调被拒绝（各一例）。
- [x] owner disposed 后旧 register 回调被拒绝（M1/M2/M3 各一例）。
- [x] installing 阶段可正常登记多个 partial。
- [x] 成功转交前已登记 partial 在后续 setup 失败时不重复执行（R2.1 用例保留并通过）。
- [x] 多 owner 注册入口隔离；拒绝发生在入队前，不污染其他 owner 队列。
- [x] cleanup id 唯一、执行次数不超过一次（R2.1 用例保留并通过）。

## D. M1 回滚状态

- [x] 资源级状态：`not_attempted`/`installing`/`installed`/`disposing`/`disposed`/`dispose_failed`/`dispose_unknown`。
- [x] 只有 disposer 正常返回才标记 `disposed` 并把 boolean 置 false。
- [x] disposer 抛异常标记 `dispose_failed` + `throw`，boolean 保留 true。
- [x] disposer 返回 `false`/`{ok:false}`/`{success:false}`/`{disposed:false}` 标记 `dispose_failed` + `invalid_return`。
- [x] disposer 缺失或非函数标记 `dispose_unknown`，不伪装解除。
- [x] 回滚顺序 listener → guard → restriction。
- [x] 一个 disposer 失败不跳过其余 cleanup。
- [x] 多个 disposer 同时失败时全部错误进入 `rollbackErrors`/`rollbackErrorDetails`。
- [x] 回滚成功时三个资源才全部 inactive。
- [x] 部分失败时成功解除与失败/未知状态可区分。
- [x] `dispose()` 重复调用不会重复释放。
- [x] `active=false` 与资源 boolean 分离；不把整体失败当作所有资源已解除。

## E. 测试与类型检查

- [x] M1 主测试 24/24，exit 0。
- [x] M1 isSeeded 6/6，exit 0。
- [x] M2 6/6，exit 0。
- [x] M3 18/18，exit 0。
- [x] Lifecycle 24/24，exit 0。
- [x] `tsconfig-m1m2.json` exit 0。
- [x] `tsconfig-m3.json` exit 0。
- [x] `tsconfig-tests.json` exit 0。
- [x] 原始 stdout/stderr 保存在 `evidence/r2.2/`；空 tsc 输出与退出码分开记录。

## F. 交付完整性

- [x] 5 个 unified diff 在 `diff-v5/`。
- [x] `hashes.txt` 覆盖交付文件（不含自身、node_modules、zip、回读 CSV）。
- [ ] 上传 GitHub 独立新目录并生成新 commit；SHA 与 Raw 回读结果由交付回执确认。
- [ ] 上传后逐文件 Raw 回读并核对 SHA256；结果由回执确认。
