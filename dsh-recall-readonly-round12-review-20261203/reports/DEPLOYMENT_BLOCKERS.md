# DEPLOYMENT_BLOCKERS（第十二阶段阻塞项）

本阶段不授权部署。以下阻塞项按“材料完整性、源码、脚本、ACL、真实宿主”分组；任何一项未关闭，都不能进入部署审批。

| ID | 等级 | 阻塞项 | 证据 | 关闭条件 |
|---|---|---|---|---|
| BLK-12-01 | 高 | 第十一阶段固定 commit 缺少 `SERVICE_STATE.md`、`RAW_READBACK.csv` | `README.md`；`evidence/STAGE11_REQUIRED_FILE_STATUS.csv`；`git ls-tree ac9ef2d` 37 文件 | 在第十一阶段固定入口明确标注缺口，或由龙娘接受“历史包缺两件”；不得伪造为已上传。第十二阶段当前 `SERVICE_STATE.md` 只能作为新阶段材料。 |
| BLK-12-02 | 高 | 部署脚本不是同目录临时文件 + 原子替换 | `DEPLOY.ps1:164,168,172`；`ROLLBACK.ps1:117,120,123`；`evidence/SCRIPT_STATIC_SCAN.txt` | 改为同目录临时文件 + 原子替换（或 `Replace`），并在替换前后校验哈希；重新静态审查与隔离测试。 |
| BLK-12-03 | 高 | 断电/强杀后不能识别部分成功 | `DEPLOY.ps1:181-190` 只有 catch；无 journal/transaction/resume；静态扫描均 NOMATCH | 增加持久化事务日志/部署中标记 + 启动恢复；覆盖“第一份成功、第二/第三失败、进程被杀、断电”四种场景。 |
| BLK-12-04 | 高 | `ROLLBACK.ps1` 不能处理只替换成功一份/两份的部分状态 | `ROLLBACK.ps1:101-114` 只接受完整候选或完整基线；混合状态 throw | 增加逐文件恢复到基线，或明确人工恢复流程并保留备份；不得把“拒绝回滚”当作“已恢复”。 |
| BLK-12-05 | 高 | ACL 现状允许普通已认证本机账户修改三份生产文件 | `ACL_INHERITANCE_AUDIT.md`；`evidence/ACL_RAW.txt`；`D:\` `Authenticated Users` `Modify` 继承 | 按最小权限方案收紧 `D:\iT\dsh-im-bridge` 子树，或龙娘书面接受风险；未实施前不得判 D 为 PASS。 |
| BLK-12-06 | 中 | 脚本无显式 ACL 预检、无 reparse point 检查 | `DEPLOY.ps1:26-31` 仅 `IsReadOnly`；`Get-Acl/icacls/LinkType/ReparsePoint` 均 NOMATCH | 增加 ACL 可写预检、目标/父目录 reparse point 检查、备份/暂存目录 ACL 检查；当前路径无链接，但未来可能被替换。 |
| BLK-12-07 | 高 | 真实宿主 `connection.requestRejection` 未验证 | `CONNECTION_AUTH_AUDIT.md`；候选 9099-9127；宿主 469036-469077；103 项测试无认证覆盖 | 在隔离宿主/单元测试中验证 503/401/403/undefined/异常五种路径；不接触真实记忆；验证前不得判 E 为 YES。 |
| BLK-12-08 | 中 | 认证服务缺失时 features 全量 503 的可用性风险未评估 | 候选 9101-9107；`ctx.connection` 未解析即 503 | 在隔离环境确认插件上下文可解析 `connection`；否则需要显式的可用性降级方案与告警，不能静默 503。 |
| BLK-12-09 | 中 | `settings.json` 不在插件目录 ACL 保护范围 | `settings.json` 位于 `D:\iT\dsh-home\im-bridge`；本阶段只核对哈希 | 单独评估 `settings.json` ACL；不能假设插件目录收紧自动覆盖。 |
| BLK-12-10 | 中 | 第十一阶段候选包根目录没有 `local-persona-state.js` | `BLK01_MODULE_RESOLUTION.txt`：`candidate_root_local_exists=false` | 部署时必须把 `evidence/local-persona-state.js` 放到生产目录；不能只复制 `index.js`/`console.html`，也不能以候选包根为运行时目录。 |

## 阻塞项与 A-E 的关系

- A = FAIL：BLK-12-01。
- B = PASS（静态/离线）：BLK-12-10 是部署装配注意事项，不影响源码接口兼容；但运行时 import 未验证。
- C = FAIL：BLK-12-02、03、04、06。
- D = FAIL：BLK-12-05、09。
- E = NO：以上未关闭 + BLK-12-07、08。

## 明确不做的事

- 不执行 `DEPLOY.ps1` / `ROLLBACK.ps1`。
- 不启动/停止 DSH、launcher、8787。
- 不修改生产文件、候选源码、`settings.json`、ACL。
- 不发送生产请求，不读取真实记忆正文。
- 不为了让结论变好而修改证据或候选。
