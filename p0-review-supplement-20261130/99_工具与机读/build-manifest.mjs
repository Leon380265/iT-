import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = 'D:\\iT\\p0-review-supplement-20261130';
const PACK_REPO = 'p0-review-supplement-20261130';

// id, 类别, 名称, 本地绝对路径, 仓库相对路径(可空), 角色说明
const items = [
  // ===== A 基础资料 =====
  { id: 'A-01', cat: 'A 基础资料', name: '《小鱼项目 AI 协作必读与权限管理规范 V1.1》原文', local: ROOT + '\\01_规范与任务书\\小鱼项目AI协作必读与权限管理规范_V1.1_原文.md', repo: PACK_REPO + '/01_规范与任务书/小鱼项目AI协作必读与权限管理规范_V1.1_原文.md', role: '规范原文（文件状态：待老大确认）' },
  { id: 'A-02', cat: 'A 基础资料', name: 'P0 独立复核资料补齐任务书原文', local: ROOT + '\\01_规范与任务书\\P0独立复核资料补齐任务_任务书原文.md', repo: PACK_REPO + '/01_规范与任务书/P0独立复核资料补齐任务_任务书原文.md', role: '本轮任务书' },
  { id: 'A-03', cat: 'A 基础资料', name: '《小鱼项目统一基础要求》最新版', local: null, repo: null, role: '缺失：本机 D:\\iT / D:\\doubao工作区 / C 盘用户四目录检索均无文件；疑仅存在于聊天' },
  { id: 'A-04', cat: 'A 基础资料', name: '《小鱼项目实时进度表》最新版', local: null, repo: null, role: '缺失：同上；本包 02 号文档为代用说明，不是正式进度表' },

  // ===== B R1 第二阶段执行证据 =====
  { id: 'B-01', cat: 'B R1执行证据', name: 'r1-stage2-exec-test-report-20261130.txt（执行报告）', local: 'D:\\iT\\group-msg-r1-stage2-exec-20261130\\r1-stage2-exec-test-report-20261130.txt', repo: 'group-msg-r1-stage2-exec-20261130/r1-stage2-exec-test-report-20261130.txt', role: '报告本体' },
  { id: 'B-02', cat: 'B R1执行证据', name: 'baseline.json（测试前基线快照）', local: 'D:\\iT\\group-msg-r1-stage2-exec-20261130\\baseline.json', repo: 'group-msg-r1-stage2-exec-20261130/baseline.json', role: '基线快照' },
  { id: 'B-03', cat: 'B R1执行证据', name: 'post-test.json（测试后快照）', local: 'D:\\iT\\group-msg-r1-stage2-exec-20261130\\post-test.json', repo: 'group-msg-r1-stage2-exec-20261130/post-test.json', role: '测试后快照' },
  { id: 'B-04', cat: 'B R1执行证据', name: 'evidence/turn-records.json（回合与调用原始记录）', local: 'D:\\iT\\group-msg-r1-stage2-exec-20261130\\evidence\\turn-records.json', repo: 'group-msg-r1-stage2-exec-20261130/evidence/turn-records.json', role: '原始证据' },
  { id: 'B-05', cat: 'B R1执行证据', name: 'evidence/new-log-snippet.txt（基线后日志段）', local: 'D:\\iT\\group-msg-r1-stage2-exec-20261130\\evidence\\new-log-snippet.txt', repo: 'group-msg-r1-stage2-exec-20261130/evidence/new-log-snippet.txt', role: '原始日志段' },
  { id: 'B-06', cat: 'B R1执行证据', name: 'evidence/hp-entry-evidence.json（宿主工具返回原文）', local: 'D:\\iT\\group-msg-r1-stage2-exec-20261130\\evidence\\hp-entry-evidence.json', repo: 'group-msg-r1-stage2-exec-20261130/evidence/hp-entry-evidence.json', role: '原始工具返回' },
  { id: 'B-07', cat: 'B R1执行证据', name: 'evidence/state-diff.json（顶层与 hub 指纹 diff）', local: 'D:\\iT\\group-msg-r1-stage2-exec-20261130\\evidence\\state-diff.json', repo: 'group-msg-r1-stage2-exec-20261130/evidence/state-diff.json', role: '状态 diff' },
  { id: 'B-08', cat: 'B R1执行证据', name: 'verify-upload-readback.json（上传双路回读）', local: 'D:\\iT\\group-msg-r1-stage2-exec-20261130\\verify-upload-readback.json', repo: 'group-msg-r1-stage2-exec-20261130/verify-upload-readback.json', role: '回读记录（自指）' },
  { id: 'B-09', cat: 'B R1执行证据', name: 'self-round2-readback.json（回读记录自身指纹快照）', local: 'D:\\iT\\group-msg-r1-stage2-exec-20261130\\self-round2-readback.json', repo: 'group-msg-r1-stage2-exec-20261130/self-round2-readback.json', role: '自指说明' },
  { id: 'B-10', cat: 'B R1执行证据', name: 'baseline-snapshot.mjs（基线快照方法脚本）', local: 'D:\\iT\\group-msg-r1-stage2-exec-20261130\\baseline-snapshot.mjs', repo: 'group-msg-r1-stage2-exec-20261130/baseline-snapshot.mjs', role: '方法脚本（可选）' },
  { id: 'B-11', cat: 'B R1执行证据', name: 'post-test-audit.mjs / export-evidence.mjs（测试后审计与证据导出脚本）', local: 'D:\\iT\\group-msg-r1-stage2-exec-20261130\\post-test-audit.mjs', repo: 'group-msg-r1-stage2-exec-20261130/post-test-audit.mjs', role: '方法脚本（可选）；export-evidence.mjs 同目录，见 03 号索引' },

  // ===== C R1 原因调查证据 =====
  { id: 'C-01', cat: 'C R1调查证据', name: 'r1-stage2-investigate-report-20261130.txt（原因调查报告）', local: 'D:\\iT\\group-msg-r1-stage2-investigate-20261130\\r1-stage2-investigate-report-20261130.txt', repo: 'group-msg-r1-stage2-investigate-20261130/r1-stage2-investigate-report-20261130.txt', role: '报告本体' },
  { id: 'C-02', cat: 'C R1调查证据', name: 'verify-upload-readback.json', local: 'D:\\iT\\group-msg-r1-stage2-investigate-20261130\\verify-upload-readback.json', repo: 'group-msg-r1-stage2-investigate-20261130/verify-upload-readback.json', role: '回读记录' },
  { id: 'C-03', cat: 'C R1调查证据', name: 'self-round-readback.json', local: 'D:\\iT\\group-msg-r1-stage2-investigate-20261130\\self-round-readback.json', repo: 'group-msg-r1-stage2-investigate-20261130/self-round-readback.json', role: '自指说明' },
  { id: 'C-04', cat: 'C R1调查证据', name: 'evidence/baseline.json', local: 'D:\\iT\\group-msg-r1-stage2-investigate-20261130\\evidence\\baseline.json', repo: 'group-msg-r1-stage2-investigate-20261130/evidence/baseline.json', role: '基线副本' },
  { id: 'C-05', cat: 'C R1调查证据', name: 'evidence/post-test.json', local: 'D:\\iT\\group-msg-r1-stage2-investigate-20261130\\evidence\\post-test.json', repo: 'group-msg-r1-stage2-investigate-20261130/evidence/post-test.json', role: '测试后快照副本' },
  { id: 'C-06', cat: 'C R1调查证据', name: 'evidence/fingerprints.json（源码与 calendar 指纹）', local: 'D:\\iT\\group-msg-r1-stage2-investigate-20261130\\evidence\\fingerprints.json', repo: 'group-msg-r1-stage2-investigate-20261130/evidence/fingerprints.json', role: '指纹证据' },
  { id: 'C-07', cat: 'C R1调查证据', name: 'evidence/timeline.json（回合时间线）', local: 'D:\\iT\\group-msg-r1-stage2-investigate-20261130\\evidence\\timeline.json', repo: 'group-msg-r1-stage2-investigate-20261130/evidence/timeline.json', role: '时间线' },
  { id: 'C-08', cat: 'C R1调查证据', name: 'evidence/turn-records.json', local: 'D:\\iT\\group-msg-r1-stage2-investigate-20261130\\evidence\\turn-records.json', repo: 'group-msg-r1-stage2-investigate-20261130/evidence/turn-records.json', role: '原始调用记录' },
  { id: 'C-09', cat: 'C R1调查证据', name: 'evidence/new-log-snippet.txt', local: 'D:\\iT\\group-msg-r1-stage2-investigate-20261130\\evidence\\new-log-snippet.txt', repo: 'group-msg-r1-stage2-investigate-20261130/evidence/new-log-snippet.txt', role: '原始日志段' },
  { id: 'C-10', cat: 'C R1调查证据', name: 'evidence/hp-entry-evidence.json', local: 'D:\\iT\\group-msg-r1-stage2-investigate-20261130\\evidence\\hp-entry-evidence.json', repo: 'group-msg-r1-stage2-investigate-20261130/evidence/hp-entry-evidence.json', role: '原始工具返回' },
  { id: 'C-11', cat: 'C R1调查证据', name: 'evidence/state-diff.json', local: 'D:\\iT\\group-msg-r1-stage2-investigate-20261130\\evidence\\state-diff.json', repo: 'group-msg-r1-stage2-investigate-20261130/evidence/state-diff.json', role: '状态 diff' },
  { id: 'C-12', cat: 'C R1调查证据', name: 'evidence/source-snippets.txt（关键源码片段带行号）', local: 'D:\\iT\\group-msg-r1-stage2-investigate-20261130\\evidence\\source-snippets.txt', repo: 'group-msg-r1-stage2-investigate-20261130/evidence/source-snippets.txt', role: '源码片段' },
  { id: 'C-13', cat: 'C R1调查证据', name: 'evidence/read-only-scope.txt（只读范围与边界证明）', local: 'D:\\iT\\group-msg-r1-stage2-investigate-20261130\\evidence\\read-only-scope.txt', repo: 'group-msg-r1-stage2-investigate-20261130/evidence/read-only-scope.txt', role: '边界证明' },
  { id: 'C-14', cat: 'C R1调查证据', name: 'evidence/main.js（宿主 app.asar 内 main.js 抽取副本）', local: 'D:\\iT\\group-msg-r1-stage2-investigate-20261130\\evidence\\main.js', repo: null, role: '本地留档，未上传：体积 848505B 且为宿主打包代码，含潜在运行环境信息；需授权单独提供' },
  { id: 'C-15', cat: 'C R1调查证据', name: 'evidence/asar-biz/（asar 业务文件抽取目录）', local: 'D:\\iT\\group-msg-r1-stage2-investigate-20261130\\evidence\\asar-biz', repo: null, role: '本地留档，未上传：含 4.7MB desktop-runtime.json 等，隐私与外泄面未评估前不外发' },

  // ===== D 生产源码 =====
  { id: 'D-01', cat: 'D 生产源码', name: 'dsh-im-bridge/index.js（桥接插件主文件，生产件）', local: 'D:\\iT\\dsh-im-bridge\\index.js', repo: PACK_REPO + '/src/dsh-im-bridge/index.js', role: '生产件（node_modules 为符号链接，realpath 指向此处）' },
  { id: 'D-02', cat: 'D 生产源码', name: 'dsh-im-bridge/agent-capabilities.js（能力注册表，Watchdog Round5 补丁对象）', local: 'D:\\iT\\dsh-im-bridge\\agent-capabilities.js', repo: PACK_REPO + '/src/dsh-im-bridge/agent-capabilities.js', role: '生产件' },
  { id: 'D-03', cat: 'D 生产源码', name: 'dsh-im-bridge/group-conversation.js（R1 正文聚合逻辑）', local: 'D:\\iT\\dsh-im-bridge\\group-conversation.js', repo: PACK_REPO + '/src/dsh-im-bridge/group-conversation.js', role: '生产件（2026-11-30 R1 补丁后版本）' },
  { id: 'D-04', cat: 'D 生产源码', name: 'dsh-im-bridge/context-demand.js（bridge_context schema 与话题规则）', local: 'D:\\iT\\dsh-im-bridge\\context-demand.js', repo: PACK_REPO + '/src/dsh-im-bridge/context-demand.js', role: '生产件' },
  { id: 'D-05', cat: 'D 生产源码', name: 'dsh-im-bridge/execution-runtime.js', local: 'D:\\iT\\dsh-im-bridge\\execution-runtime.js', repo: PACK_REPO + '/src/dsh-im-bridge/execution-runtime.js', role: '生产件' },
  { id: 'D-06', cat: 'D 生产源码', name: 'dsh-im-bridge/memory-hub.js', local: 'D:\\iT\\dsh-im-bridge\\memory-hub.js', repo: PACK_REPO + '/src/dsh-im-bridge/memory-hub.js', role: '生产件' },
  { id: 'D-07', cat: 'D 生产源码', name: 'dsh-im-bridge/life-memory.js', local: 'D:\\iT\\dsh-im-bridge\\life-memory.js', repo: PACK_REPO + '/src/dsh-im-bridge/life-memory.js', role: '生产件' },
  { id: 'D-08', cat: 'D 生产源码', name: 'dsh-im-bridge/calendar-history.js', local: 'D:\\iT\\dsh-im-bridge\\calendar-history.js', repo: PACK_REPO + '/src/dsh-im-bridge/calendar-history.js', role: '生产件' },
  { id: 'D-09', cat: 'D 生产源码', name: 'dsh-im-bridge/native-desktop.js', local: 'D:\\iT\\dsh-im-bridge\\native-desktop.js', repo: PACK_REPO + '/src/dsh-im-bridge/native-desktop.js', role: '生产件（Watchdog 桌面执行链相关）' },
  { id: 'D-10', cat: 'D 生产源码', name: 'dsh-im-bridge/desktop-controller.js', local: 'D:\\iT\\dsh-im-bridge\\desktop-controller.js', repo: PACK_REPO + '/src/dsh-im-bridge/desktop-controller.js', role: '生产件（Watchdog 桌面执行链相关）' },
  { id: 'D-11', cat: 'D 生产源码', name: 'dsh-im-bridge/package.json（名称/版本/依赖）', local: 'D:\\iT\\dsh-im-bridge\\package.json', repo: PACK_REPO + '/src/dsh-im-bridge/package.json', role: '版本信息' },
  { id: 'D-12', cat: 'D 生产源码', name: 'digital-life-core/index.ts（宿主插件源码）', local: 'D:\\iT\\dsh-home\\profiles\\desktop\\node_modules\\digital-life-core\\index.ts', repo: PACK_REPO + '/src/digital-life-core/index.ts', role: '源码副本（与部署副本逐字节一致）' },
  { id: 'D-13', cat: 'D 生产源码', name: 'digital-life-core/lib/index.js（实际加载编译产物）', local: 'D:\\iT\\dsh-home\\profiles\\desktop\\node_modules\\digital-life-core\\lib\\index.js', repo: PACK_REPO + '/src/digital-life-core/lib_index.js', role: '部署副本（实际加载）' },
  { id: 'D-14', cat: 'D 生产源码', name: 'digital-life-core/src/organs/memory-organ.ts（organ 包装与路由）', local: 'D:\\iT\\dsh-home\\profiles\\desktop\\node_modules\\digital-life-core\\src\\organs\\memory-organ.ts', repo: PACK_REPO + '/src/digital-life-core/memory-organ.ts', role: '源码副本' },
  { id: 'D-15', cat: 'D 生产源码', name: 'digital-life-core/web-ui/organs/self-made/memory-v2.ts（organ_memory_v2 工具定义）', local: 'D:\\iT\\dsh-home\\profiles\\desktop\\node_modules\\digital-life-core\\web-ui\\organs\\self-made\\memory-v2.ts', repo: PACK_REPO + '/src/digital-life-core/memory-v2.ts', role: '源码副本' },
  { id: 'D-16', cat: 'D 生产源码', name: 'digital-life-core/src/organ-host.ts（organ 工具注册落地）', local: 'D:\\iT\\dsh-home\\profiles\\desktop\\node_modules\\digital-life-core\\src\\organ-host.ts', repo: PACK_REPO + '/src/digital-life-core/organ-host.ts', role: '源码副本' },
  { id: 'D-17', cat: 'D 生产源码', name: 'digital-life-core/src/organ-loader.ts', local: 'D:\\iT\\dsh-home\\profiles\\desktop\\node_modules\\digital-life-core\\src\\organ-loader.ts', repo: PACK_REPO + '/src/digital-life-core/organ-loader.ts', role: '源码副本（organ 装载）' },
  { id: 'D-18', cat: 'D 生产源码', name: 'digital-life-core/src/life-organ.ts（organToolName 命名空间）', local: 'D:\\iT\\dsh-home\\profiles\\desktop\\node_modules\\digital-life-core\\src\\life-organ.ts', repo: PACK_REPO + '/src/digital-life-core/life-organ.ts', role: '源码副本' },
  { id: 'D-19', cat: 'D 生产源码', name: 'digital-life-core/package.json', local: 'D:\\iT\\dsh-home\\profiles\\desktop\\node_modules\\digital-life-core\\package.json', repo: PACK_REPO + '/src/digital-life-core/package.json', role: '版本信息（1.0.3）' },
  { id: 'D-20', cat: 'D 生产源码', name: 'digital-life-core/config.json', local: 'D:\\iT\\dsh-home\\profiles\\desktop\\node_modules\\digital-life-core\\config.json', repo: PACK_REPO + '/src/digital-life-core/config.json', role: '配置（54B，无敏感字段，见安全扫描）' },
  { id: 'D-21', cat: 'D 生产源码', name: 'digital-life-core/genome.json', local: 'D:\\iT\\dsh-home\\profiles\\desktop\\node_modules\\digital-life-core\\genome.json', repo: PACK_REPO + '/src/digital-life-core/genome.json', role: '配置（基因/器官声明）' },
  { id: 'D-22', cat: 'D 生产源码', name: 'digital-life-core/cordis.patch.yml', local: 'D:\\iT\\dsh-home\\profiles\\desktop\\node_modules\\digital-life-core\\cordis.patch.yml', repo: PACK_REPO + '/src/digital-life-core/cordis.patch.yml', role: '装载补丁条目' },
  { id: 'D-23', cat: 'D 生产源码', name: 'launcher/launcher.ps1（DSH_HOME/DSH_PROFILE/DL_PORT 设定）', local: 'D:\\iT\\launcher\\launcher.ps1', repo: PACK_REPO + '/src/config/launcher.ps1', role: '启动配置（脱敏后上传，见安全扫描）' },
  { id: 'D-24', cat: 'D 生产源码', name: 'profiles/desktop/package.json（bundles 与 link/file 依赖）', local: 'D:\\iT\\dsh-home\\profiles\\desktop\\package.json', repo: PACK_REPO + '/src/config/profile-desktop-package.json', role: '装载关系' },
  { id: 'D-25', cat: 'D 生产源码', name: 'profiles/desktop/cordis.patch.yml', local: 'D:\\iT\\dsh-home\\profiles\\desktop\\cordis.patch.yml', repo: PACK_REPO + '/src/config/profile-desktop-cordis.patch.yml', role: '插件补丁条目' },
  { id: 'D-26', cat: 'D 生产源码', name: 'dsh-home/cordis.patch.yml', local: 'D:\\iT\\dsh-home\\cordis.patch.yml', repo: PACK_REPO + '/src/config/dsh-home-cordis.patch.yml', role: '装载补丁条目' },
  { id: 'D-27', cat: 'D 历史备份/测试副本', name: 'Watchdog Round5 修改前备份 index.js', local: 'D:\\iT\\watchdog-round5-patch-20261130\\backup\\index.js', repo: null, role: '历史备份 951455B，用于对比，不入包（已有 diff）' },
  { id: 'D-28', cat: 'D 历史备份/测试副本', name: 'Watchdog Round5 第一次补丁后 index.js', local: 'D:\\iT\\watchdog-round5-patch-20261130\\backup-correction\\index.js', repo: null, role: '中间态备份 954580B，用于对比' },
  { id: 'D-29', cat: 'D 历史备份/测试副本', name: 'R1 修改前 group-conversation.js 备份', local: 'D:\\iT\\group-msg-fix-r1-20261130\\backup\\group-conversation.before-20261130.js', repo: 'group-msg-fix-r1-20261130/backup/group-conversation.before-20261130.js', role: '历史备份 9162B' },
  { id: 'D-30', cat: 'D 历史备份/测试副本', name: 'watchdog-group-message-probe 目录内 group-conversation.js', local: 'D:\\iT\\watchdog-group-message-probe-20261130\\group-conversation.js', repo: 'watchdog-group-message-probe-20261130/group-conversation.js', role: '测试副本 9162B（修改前版本，勿混用）' },

  // ===== E 交付报告与终审记录 =====
  { id: 'E-01', cat: 'E 交付报告', name: 'R1 精确补丁实施报告（消息正文丢失修复第一轮）', local: 'D:\\iT\\group-msg-fix-r1-20261130\\patch-implementation-report-20261130.txt', repo: 'group-msg-fix-r1-20261130/patch-implementation-report-20261130.txt', role: '交付报告' },
  { id: 'E-02', cat: 'E 交付报告', name: 'R1 unified diff', local: 'D:\\iT\\group-msg-fix-r1-20261130\\group-conversation.patch.diff', repo: 'group-msg-fix-r1-20261130/group-conversation.patch.diff', role: '完整 diff' },
  { id: 'E-03', cat: 'E 交付报告', name: 'R1 离线测试结果', local: 'D:\\iT\\group-msg-fix-r1-20261130\\test-result.txt', repo: 'group-msg-fix-r1-20261130/test-result.txt', role: '离线测试' },
  { id: 'E-04', cat: 'E 交付报告', name: 'R1 上传双路回读记录', local: 'D:\\iT\\group-msg-fix-r1-20261130\\readback-record-20261130.txt', repo: 'group-msg-fix-r1-20261130/readback-record-20261130.txt', role: '回读记录' },
  { id: 'E-05', cat: 'E 交付报告', name: 'R1 上线验证报告', local: 'D:\\iT\\group-msg-r1-verify-20261130\\r1-online-verify-report-20261130.txt', repo: 'group-msg-r1-verify-20261130/r1-online-verify-report-20261130.txt', role: '上线验证' },
  { id: 'E-06', cat: 'E 交付报告', name: 'R1 上线前预检报告', local: 'D:\\iT\\group-msg-r1-verify-20261130\\verify-precheck-report-20261130.txt', repo: 'group-msg-r1-verify-20261130/verify-precheck-report-20261130.txt', role: '预检' },
  { id: 'E-07', cat: 'E 交付报告', name: 'Watchdog Round5 修改实施报告', local: 'D:\\iT\\watchdog-round5-patch-20261130\\修改实施报告_20261130.txt', repo: 'watchdog-round5-patch-implementation-20261130/修改实施报告_20261130.txt', role: '补丁实施' },
  { id: 'E-08', cat: 'E 交付报告', name: 'Watchdog Round5 离线测试报告', local: 'D:\\iT\\watchdog-round5-patch-20261130\\离线测试报告_20261130.txt', repo: 'watchdog-round5-patch-implementation-20261130/离线测试报告_20261130.txt', role: '离线测试' },
  { id: 'E-09', cat: 'E 交付报告', name: 'Watchdog Round5 index.js diff', local: 'D:\\iT\\watchdog-round5-patch-20261130\\diff-index.js.diff', repo: 'watchdog-round5-patch-implementation-20261130/diff-index.js.diff', role: '完整 diff' },
  { id: 'E-10', cat: 'E 交付报告', name: 'Watchdog Round5 agent-capabilities.js diff', local: 'D:\\iT\\watchdog-round5-patch-20261130\\diff-agent-capabilities.js.diff', repo: 'watchdog-round5-patch-implementation-20261130/diff-agent-capabilities.js.diff', role: '完整 diff' },
  { id: 'E-11', cat: 'E 交付报告', name: 'Watchdog Round5 交付索引（第一轮）', local: 'D:\\iT\\watchdog-round5-patch-20261130\\交付索引_20261130.txt', repo: 'watchdog-round5-patch-implementation-20261130/交付索引_20261130.txt', role: '交付索引' },
  { id: 'E-12', cat: 'E 交付报告', name: 'Watchdog 终审修正实施报告', local: 'D:\\iT\\watchdog-round5-patch-correction-20261130\\修正实施报告_20261130.txt', repo: 'watchdog-round5-patch-correction-20261130/修正实施报告_20261130.txt', role: '修正实施' },
  { id: 'E-13', cat: 'E 交付报告', name: 'Watchdog 修正 diff（955193B 版本）', local: 'D:\\iT\\watchdog-round5-patch-20261130\\diff-correction-index.js.diff', repo: null, role: '完整 diff；实际物理位置在 patch 目录，远端 correction 目录未见此文件（见 07 号清单）' },
  { id: 'E-14', cat: 'E 交付报告', name: 'Watchdog 终审修正交付索引（含终审结论摘记）', local: 'D:\\iT\\watchdog-round5-patch-correction-20261130\\交付索引_20261130.txt', repo: 'watchdog-round5-patch-correction-20261130/交付索引_20261130.txt', role: '交付索引；记录"终审仅发现一项缺陷"' },
  { id: 'E-15', cat: 'E 交付报告', name: 'Watchdog 长任务误杀修复独立评审意见（外部模型）', local: 'D:\\iT\\记忆保真调查\\watchdog_独立评审意见_20261130.txt', repo: 'watchdog_独立评审意见_20261130.txt', role: '独立评审；非 DeepSeek 原文，见其 §0 自述' },
  { id: 'E-16', cat: 'E 交付报告', name: 'Watchdog 第一轮修复重启后基础运行验证报告', local: 'D:\\iT\\watchdog-basic-verify-20261130\\基础运行验证报告_20261130.txt', repo: 'watchdog-basic-verify-20261130/基础运行验证报告_20261130.txt', role: '运行验证' },
  { id: 'E-17', cat: 'E 交付报告', name: '消息正文丢失修复前只读取证报告', local: 'D:\\iT\\watchdog-group-message-probe-20261130\\消息正文丢失修复前只读取证报告_20261130.txt', repo: 'watchdog-group-message-probe-20261130/消息正文丢失修复前只读取证报告_20261130.txt', role: '修复前取证' },
  { id: 'E-18', cat: 'E 交付报告', name: '消息正文丢失取证复核增补报告', local: 'D:\\iT\\watchdog-group-message-probe-20261130\\消息正文丢失取证复核增补报告_20261130.txt', repo: 'watchdog-group-message-probe-20261130/消息正文丢失取证复核增补报告_20261130.txt', role: '复核增补' },
  { id: 'E-19', cat: 'E 交付报告', name: 'R1 第二阶段工具清单（工具注册面）', local: 'D:\\iT\\group-msg-r1-stage2-tools-20261130\\r1-stage2-tool-inventory-20261130.txt', repo: 'group-msg-r1-stage2-tools-20261130/r1-stage2-tool-inventory-20261130.txt', role: '工具注册清单' },
  { id: 'E-20', cat: 'E 交付报告', name: 'Watchdog Round5 指纹清单（第一轮）', local: 'D:\\iT\\watchdog-round5-patch-20261130\\指纹清单_20261130.txt', repo: 'watchdog-round5-patch-implementation-20261130/指纹清单_20261130.txt', role: '指纹清单' },
  { id: 'E-21', cat: 'E 交付报告', name: 'Watchdog 修正指纹清单', local: 'D:\\iT\\watchdog-round5-patch-correction-20261130\\指纹清单_20261130.txt', repo: 'watchdog-round5-patch-correction-20261130/指纹清单_20261130.txt', role: '指纹清单' },
  { id: 'E-22', cat: 'E 交付报告', name: 'Watchdog 修正 Raw 回读核验记录', local: 'D:\\iT\\watchdog-round5-patch-correction-20261130\\Raw回读核验记录_20261130.txt', repo: 'watchdog-round5-patch-correction-20261130/Raw回读核验记录_20261130.txt', role: '回读记录' }
];

function sha256(buf){ return crypto.createHash('sha256').update(buf).digest('hex').toUpperCase(); }
function md5(buf){ return crypto.createHash('md5').update(buf).digest('hex').toUpperCase(); }
function gitBlob(buf){ return crypto.createHash('sha1').update(Buffer.concat([Buffer.from('blob ' + buf.length + '\0'), buf])).digest('hex'); }
function countLines(buf){
  if (buf.length === 0) return 0;
  const s = buf.toString('utf8');
  let n = 0; for (let i = 0; i < s.length; i++) if (s[i] === '\n') n++;
  return n + (s.endsWith('\n') ? 0 : 1);
}
function eol(buf){
  const s = buf.toString('utf8'); const crlf = (s.match(/\r\n/g) || []).length; const lf = (s.match(/\n/g) || []).length;
  if (lf === 0) return 'NO-EOL';
  if (crlf === 0) return 'LF';
  if (crlf === lf) return 'CRLF';
  return 'MIXED(crlf=' + crlf + ',lf=' + lf + ')';
}

const out = [];
for (const it of items) {
  if (!it.local) { out.push({ ...it, exists: false, bytes: null, md5: null, sha256: null, gitBlobSha: null, lines: null, eol: null, mtime: null }); continue; }
  if (!fs.existsSync(it.local)) { out.push({ ...it, exists: false, bytes: null, md5: null, sha256: null, gitBlobSha: null, lines: null, eol: null, mtime: null }); continue; }
  const st = fs.statSync(it.local);
  if (st.isDirectory()) {
    const files = [];
    const walk = (d) => { for (const name of fs.readdirSync(d)) { const p = path.join(d, name); const s = fs.statSync(p); if (s.isDirectory()) walk(p); else files.push({ rel: path.relative(it.local, p).split(path.sep).join('/'), bytes: s.size }); } };
    walk(it.local);
    out.push({ ...it, exists: true, isDir: true, bytes: st.size, dirFiles: files, dirFileCount: files.length, dirBytes: files.reduce((a, b) => a + b.bytes, 0), mtime: st.mtime.toISOString() });
    continue;
  }
  const buf = fs.readFileSync(it.local);
  out.push({ ...it, exists: true, isDir: false, bytes: buf.length, md5: md5(buf), sha256: sha256(buf), gitBlobSha: gitBlob(buf), lines: countLines(buf), eol: eol(buf), mtime: st.mtime.toISOString() });
}

const finalPath = ROOT + '\\99_工具与机读\\文件指纹清单.json';
fs.writeFileSync(finalPath, JSON.stringify({ generatedAt: new Date().toISOString(), root: ROOT, items: out }, null, 2), 'utf8');
console.log('entries=' + out.length + ' written=' + finalPath);
const missing = out.filter(x => !x.exists);
console.log('missing=' + missing.length + (missing.length ? ' -> ' + missing.map(m => m.id).join(',') : ''));
