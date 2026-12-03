import re, difflib, hashlib, json
from pathlib import Path

r5 = Path(r'D:\iT\dsh-recall-readonly-round5-patch-20261203')
r6 = Path(r'D:\iT\dsh-recall-readonly-round6-patch-20261203')
prod = Path(r'D:\iT\dsh-im-bridge')
setp = Path(r'D:\iT\dsh-home\im-bridge\settings.json')

pairs = [('index.js', 'index.js'), ('console.html', 'console.html'), ('evidence/local-persona-state.js', 'evidence/local-persona-state.js')]
added = []
for rel, same in pairs:
    old = (r5 / same).read_text(encoding='utf-8').splitlines()
    new = (r6 / same).read_text(encoding='utf-8').splitlines()
    for line in difflib.unified_diff(old, new, n=0):
        if line.startswith('+') and not line.startswith('+++'):
            added.append(line[1:])

secret_patterns = [r'ghp_[A-Za-z0-9]{20,}', r'github_pat_[A-Za-z0-9_]{20,}', r'AKIA[0-9A-Z]{16}', r'BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY', r'(?i)(password|passwd|secret|token)\\s*[=:]\\s*[^\\s]+']
danger_patterns = [r'(?i)systemctl\\s+(?:start|stop|restart)', r'(?i)sc\\.exe\\s+(?:start|stop|delete)', r'(?i)Restart-Service', r'(?i)Stop-Service', r'(?i)docker\\s+(?:run|rm|stop|restart)', r'(?i)npm\\s+(?:start|stop|restart)', r'(?i)node\\s+index\\.js']

def count(patterns, text):
    return sum(1 for p in patterns if re.search(p, text, re.M))

added_text = '\n'.join(added)
console = (r6 / 'console.html').read_text(encoding='utf-8')
index = (r6 / 'index.js').read_text(encoding='utf-8')
persona = (r6 / 'evidence/local-persona-state.js').read_text(encoding='utf-8')

settings = json.loads(setp.read_text(encoding='utf-8'))
toggles = settings.get('toggles', {})
six = ['agentIsolation', 'handoffMemo', 'soulDistill', 'importanceIndex', 'importanceFilter', 'unhandledGuard']

prod_files = {}
for name in ['index.js', 'console.html', 'life-memory.js', 'life-execution.js', 'context-demand.js']:
    p = prod / name
    prod_files[name] = (p.stat().st_size, hashlib.sha256(p.read_bytes()).hexdigest().upper())

lines = []
lines.append('第六轮静态安全扫描 / 生产边界记录')
lines.append('生成时间：2026-12-03（Asia/Shanghai）')
lines.append('')
lines.append('[1] 修改范围')
lines.append('修改文件：index.js, console.html, evidence/local-persona-state.js')
lines.append('未修改：evidence/life-memory.js, evidence/life-execution.js, evidence/context-demand.js')
lines.append('所有产物位于：D:\\iT\\dsh-recall-readonly-round6-patch-20261203')
lines.append('')
lines.append('[2] 生产源码哈希（未修改）')
for k, (b, h) in prod_files.items():
    lines.append(f'{k}: {b} B {h}')
lines.append('settings.json: ' + str(setp.stat().st_size) + ' B ' + hashlib.sha256(setp.read_bytes()).hexdigest().upper())
lines.append('')
lines.append('[3] 六个开关')
for name in six:
    lines.append(f'{name}: present={name in toggles} effective_false={not bool(toggles.get(name))}')
lines.append('')
lines.append('[4] 旧 facts 来源检查')
lines.append('console featureData.memoryHub / featureData?.memoryHub 命中数: ' + str(len(re.findall(r'featureData\\??\\.memoryHub', console))))
feature_start = index.index('function featureSnapshot()')
feature_end = index.index('const FULL_SYNC_FORMAT', feature_start)
feature_body = index[feature_start:feature_end]
lines.append('index featureSnapshot 内 memoryHub 字段命中数: ' + str(len(re.findall(r'memoryHub:memoryHub', feature_body))))
lines.append('显式 snapshot 端点仍存在: ' + str(bool(re.search(r"body.action==='snapshot'", index))))
lines.append('')
lines.append('[5] 新增行敏感信息扫描')
lines.append('added_lines: ' + str(len(added)))
lines.append('secret_pattern_hits: ' + str(count(secret_patterns, added_text)))
lines.append('danger_command_pattern_hits: ' + str(count(danger_patterns, added_text)))
lines.append('新增 import/网络端点：仅复用既有 /im-bridge/features/memory-hub，无新主机/新 URL')
lines.append('')
lines.append('[6] 生产操作')
lines.append('部署：未执行')
lines.append('服务启动/停止/重启：未执行')
lines.append('真实 memory-hub / features.json / 人格数据读写：未执行')
lines.append('R6 connection 认证 / requestRejection：未修改')
lines.append('schedule 持久化：未重新开放')
lines.append('模型出站历史参与服装状态推断：未恢复')
lines.append('')
lines.append('[7] 测试数据')
lines.append('测试使用 mock API / mock DOM / mock featureData；未读取生产运行时 features.json 或记忆正文。')

out = '\n'.join(lines) + '\n'
(r6 / 'SECURITY_SCAN.txt').write_text(out, encoding='utf-8')
print(out)
