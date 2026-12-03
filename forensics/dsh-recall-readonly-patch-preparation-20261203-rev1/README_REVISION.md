# DSH recallReadOnly 第三轮准备包：修订包 REV1

本目录是 `D:\iT\dsh-recall-readonly-patch-preparation-20261203` 的独立修订包，用于修正行号和认证接口证据。

基线：

- 准备包固定提交：`2e44d1029f2817e10dddf05f718771e217944d7e`
- 固定桥接源码提交：`3b81457377f9c8e61c0829c21dc3894cc0660b13`
- 行号基准：`evidence/index.js`，978,507 B，SHA256 `FD3059005FC7FDEFDD30240F16B41068E48D4E04E06F63509A347FF55BF000D7`，12,294 行

主要内容：

- `REVISION_REPORT.md`：完整修订审查报告
- `AUTH_INTERFACE_EVIDENCE.md`：`requestRejection` 接口定义、认证顺序、可用性结论
- `LINE_CORRECTIONS.csv`：修正前行号、修正后行号、证据
- `AUTH_COVERAGE_MATRIX.csv`：两个 Web 入口与手机端点的认证覆盖
- `R7_SCENARIO_MATRIX.csv`：各服装读取/写盘场景矩阵
- `SOURCE_HASHES_REV1.csv`：证据源码路径、commit、字节、行数、SHA256
- `evidence/`：关键源码和行摘录
- `SHA256SUMS.txt`：包内校验清单（不含自身与 `RAW_READBACK.csv`）
- `RAW_READBACK.csv`：上传后逐文件 Raw 回读记录

本包未生成补丁，未修改生产代码、设置、真实 memory-hub、旧审查包或原准备包历史提交。
