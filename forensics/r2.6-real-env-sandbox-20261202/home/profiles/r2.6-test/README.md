# R2.6 测试 profile 骨架（未完成）

本目录不是可用的 DSH profile。

当前状态：**BLOCKED / NOT_A_VALID_DSH_PROFILE**

已做：

- 建立独立的 `home/profiles/r2.6-test/` 目录；
- 与生产 DSH home 分离，未复制生产 profile、凭据、会话或记忆内容；
- 未写入 `cordis.yml`、插件清单或任何可执行 profile 配置。

未做/未验证：

- 没有把 DSH 的 profile 根真正指向本目录；
- 没有生成 DSH 可加载的 `cordis.yml`；
- 没有验证 DSH 能在此 profile 下启动；
- 没有验证该 profile 不继承生产插件、记忆或 IM 桥接。

为什么不做：本任务明确禁止启动 DSH；且当前机器没有可用的独立 VM/Sandbox，直接在本机启动会把“目录隔离”误当成“运行隔离”。在拿到独立测试主机和 DSH 离线 profile 规范前，不把本目录称为独立测试环境。
