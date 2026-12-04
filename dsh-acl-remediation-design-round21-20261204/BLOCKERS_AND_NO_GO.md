# 阻塞项与 NO-GO

## 1. 总体判断

**CRITICAL / NO-GO。**

`Authenticated Users` 对 `D:\iT\launcher` 及代码目录具有写/替换能力，而 `启动iT.vbs` 以 `runas` 触发管理员执行 `launcher.ps1`。在入口完整性和 ACL 整改落地前，普通已认证用户可在管理员双击前替换入口脚本或配置，形成管理员代码执行链。因此第二十阶段诊断准备包不能作为生产诊断入口启用。

## 2. 阻塞项

| ID | 等级 | 阻塞项 | 证据 | 影响 | 解除条件 |
|---|---|---|---|---|---|
| BLK-21-01 | CRITICAL | `Authenticated Users:Modify` 覆盖 launcher/代码 | `D:\` 根 ACE + `D:\iT` 8 条继承 ACE；81/81 存在路径带 AU 写/删除类 ACE | 普通用户可替换管理员执行脚本 | 入口/代码 DACL 收紧并通过只读+静态验证 |
| BLK-21-02 | CRITICAL | 入口无签名/哈希校验 | `启动iT.vbs`、`launcher.ps1` 均 `NotSigned`；VBS 直接 `ShellExecute runas` | 即使 ACL 暂时正确，被替换后仍会执行 | 受保护哈希清单/签名校验 + 失败关闭，另行批准 |
| BLK-21-03 | HIGH | DSH 实际运行账户未知 | DSH 进程 0；无 live token | 无法证明 DSH/插件是否继承管理员 | 维护窗口内只读采集 DSH 进程/令牌；本轮禁止启动 |
| BLK-21-04 | HIGH | 没有独立标准账户，无法做运行时写测试 | 当前账户为 `LOCAL_MACHINE\Administrator`；未创建账户 | 方案二不能验证“标准账户能否写/启动” | 未来隔离环境预置测试账户；本轮禁止建号 |
| BLK-21-05 | HIGH | 一键启动依赖管理员 `taskkill`/端口清理/Job Object | `launcher.ps1` 源码 | 方案二直接降权会破坏双击=重启 | 管理员 helper/服务 PoC，或保留管理员编排 |
| BLK-21-06 | HIGH | DSH exe 在 Administrator profile 下，标准账户不可读 | `C:\Users\[LOCAL_USER]\...\DeepSeek Harness.exe`；ACL 无 BUILTIN\Users Read/Execute | 方案二启动 DSH 会失败 | 迁移/授权 + profile ACL 验证 |
| BLK-21-07 | HIGH | panel 与 bridge 双写 `settings.json`，panel 非原子 | `bridge.mjs` `fs.writeFileSync`；`dsh-im-bridge` `.tmp` + `renameSync` | 配置可能损坏/覆盖 | 单写者/锁/队列设计；本轮禁止改代码 |
| BLK-21-08 | HIGH | 记忆/人格唯一所有者未定 | DSH/bridge 都可能写 memory-hub/agent-memory | 方案二可能造成双写或功能缺失 | 明确唯一所有者，且不迁移/删除记忆 |
| BLK-21-09 | HIGH | 8777/ComfyUI/语音父进程和端口归属未知 | 进程 0；8777/8787 未监听 | 无法证明权限分离影响 | 只读进程树/端口采集；不得启动服务 |
| BLK-21-10 | MEDIUM | 未来诊断目录不存在，尚无 ACL | `dsh-diagnostic`、`runs`、`dumps` 不存在 | 无法审计未来输出/StopFile 防伪 | 未来先创建受保护空目录，再启用诊断 |
| BLK-21-11 | MEDIUM | 真实 Ctrl+C 仍为 NOT_VERIFIED | 第二十阶段结论 | 不能作为生产停止保障 | 只用 StopFile + `META_END` 验证；30 秒延迟需说明 |
| BLK-21-12 | MEDIUM | 现有 ACL 证据不能等同运行时利用 | 只读 `Get-Acl`；无 live exploit 测试 | 不能把“可写”写成“已利用” | 保持“风险可写/利用未验证”的分层表述 |
| BLK-21-13 | LOW | 公开证据脱敏边界 | 原始 SDDL/SID/本机名在本地 | 公开上传可能泄露本机信息 | 公开版 SID/机器名脱敏；raw 仅本地 |

## 3. NO-GO 范围

以下动作在阻塞项解除前全部 **NO-GO**：

- 把第二十阶段诊断准备包作为生产诊断入口启用。
- 启动 DSH、8777、8787、NapCat、panel、ComfyUI、模型或语音服务做“补证”。
- 创建生产 `D:\iT\dsh-diagnostic\runs` / `dumps`。
- 创建诊断包装器、第二个 DSH、生产 StopFile 或生产监控器。
- 执行 ACL 修复、账户创建、注册表修改、launcher/VBS/settings/源码修改。
- 执行真实部署或回滚。
- 采用广泛 `Deny Authenticated Users`、递归 `icacls` 清理或 `Set-Acl` 作为“快速修复”。
- 在未验证 DSH 运行账户前宣称“已完成权限分离”。

## 4. 可继续的工作

- 继续做只读证据补强：DSH 未运行时的静态调用链、进程树、端口归属、配置路径。
- 继续完善方案一/方案二的 PoC 设计，不执行。
- 在隔离环境准备标准测试账户和 ACL 测试夹具（需用户另行批准，不在本轮）。
- 审阅 `LEAST_PRIVILEGE_ROLE_MATRIX.csv` 和 `PATH_ROLE_MAP.csv`，确认角色边界。

## 5. 解除 NO-GO 的最低门槛

1. 入口/代码 DACL 已按批准方案落地，并通过逐路径 SDDL 核验。
2. 入口完整性校验已实现并通过替换/篡改负向测试（另行批准）。
3. 一键启动在维护窗口通过：VBS → UAC → launcher → NapCat/panel/DSH，关键服务健康。
4. DSH 运行账户/子进程/插件令牌有 live 证据；不再标 `UNKNOWN`。
5. settings 单写者/锁问题有结论；记忆唯一所有者有结论。
6. 8777/ComfyUI/语音的父进程/端口/写路径有 live 证据。
7. Rollback 演练通过；不依赖 Ctrl+C。
8. 用户/龙娘明确批准进入下一阶段。

**当前状态：以上 1–8 均未满足；NO-GO 保持不变。**

