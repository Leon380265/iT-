from pathlib import Path
import re, hashlib

root = Path(r'D:\iT\dsh-recall-readonly-round9-patch-20261203')
patterns = {
    'GitHub token': re.compile(r'\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b'),
    'Generic secret assignment': re.compile(r'(?i)\b(?:password|passwd|secret|api[_-]?key|access[_-]?token)\s*[:=]\s*[\'\"][^\'\"]{8,}'),
    'Bearer token': re.compile(r'(?i)\bBearer\s+[A-Za-z0-9._-]{20,}'),
    'Private key': re.compile(r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----'),
}
skip = {'.git'}
files = []
for p in root.rglob('*'):
    if not p.is_file() or any(part in skip for part in p.parts):
        continue
    if p.suffix.lower() in {'.png', '.jpg', '.jpeg', '.zip'}:
        continue
    if p.name in {'MANIFEST.csv', 'SHA256SUMS.txt', 'RAW_READBACK.csv'}:
        continue
    files.append(p)
hits = []
for p in files:
    try:
        text = p.read_text(encoding='utf-8', errors='ignore')
    except Exception:
        continue
    for name, rx in patterns.items():
        for m in rx.finditer(text):
            line = text.count('\n', 0, m.start()) + 1
            hits.append((str(p.relative_to(root)), line, name))
lines = ['第九轮安全与敏感扫描', '日期：2026-12-03', f'扫描文件数：{len(files)}', '扫描范围：除 MANIFEST.csv / SHA256SUMS.txt / RAW_READBACK.csv', '']
if hits:
    lines.append('结果：发现可疑项')
    for rel, line, name in hits:
        lines.append(f'{rel}:{line} {name}')
else:
    lines.append('结果：未发现 GitHub token、密码/secret 赋值、Bearer token、私钥块。')
lines += [
    '',
    '人工边界核对：',
    '- 未包含 GH_TOKEN；Git 上传使用本机环境变量。',
    '- 未包含真实 memory-hub / features.json / 人格数据。',
    '- 测试中只有合成 key（private:10001 / private:20002）和合成 facts。',
    '- 未包含生产绝对路径以外的敏感配置正文。',
    '- 未部署、未启停服务。',
]
(root / 'SECURITY_SCAN.txt').write_text('\n'.join(lines) + '\n', encoding='utf-8')
print({'files': len(files), 'hits': len(hits)})
