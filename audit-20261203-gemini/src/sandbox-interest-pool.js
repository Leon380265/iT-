/**
 * 连续生活模块 2/3 · 兴趣池（沙盒专用，生产未引用）
 * 独立文件 interest-pool.json，只存话题与分数，不存聊天原文。
 * 规则（任务书）：
 *   - explore 某话题且对应记忆写入 L2（importance level 2）→ 分数 +1；
 *   - 长时间不看 → 按半衰期衰减（默认 30 天半衰），分数过低归档；
 *   - L4（废话/玩笑）探索一律不加分，防止噪音刷分。
 */
const clean = (v, n = 120) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const DAY = 86400000;

export function createInterestPool({fs, path, now = () => Date.now(), halfLifeDays = 30, minScore = 0.2, log = () => {}} = {}) {
  if (!fs || typeof fs.readFileSync !== 'function') throw Error('interest pool 需要注入 fs');
  if (!path) throw Error('interest pool 需要独立 path');
  const half = Math.max(1, Number(halfLifeDays) || 30) * DAY;
  function load() {
    try {
      const doc = JSON.parse(fs.readFileSync(path, 'utf8'));
      if (doc?.version !== 1 || !doc.topics || typeof doc.topics !== 'object') throw Error('schema');
      return {version: 1, topics: doc.topics};
    } catch { return {version: 1, topics: {}}; }
  }
  function save(doc) {
    const tmp = path + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(doc, null, 2), 'utf8');
    try { fs.renameSync(tmp, path); } catch { fs.writeFileSync(path, JSON.stringify(doc, null, 2), 'utf8'); try { fs.unlinkSync(tmp); } catch {} }
  }
  /**
   * explore 行动入口。level 来自 importance-index 的 Lv1-Lv4；只有 level===2 才加分。
   * evidenceId 必填（可追溯到 L2 记忆条目），不收原文。
   */
  function explore({topic, level, evidenceId = '', at = now()} = {}) {
    const name = clean(topic, 60);
    if (!name) throw Error('话题为空');
    const lv = Number(level);
    if (!Number.isInteger(lv) || lv < 1 || lv > 4) throw Error('兴趣证据等级无效');
    if (lv !== 2) return {topic: name, added: false, reason: lv === 4 ? 'L4 噪音不加分' : '仅 L2 探索加分', level: lv};
    if (!clean(evidenceId, 80)) throw Error('L2 探索必须带 evidenceId');
    const doc = load(), t = Number(at) || now();
    const e = doc.topics[name] || {topic: name, score: 0, lastExploredAt: 0, exploreCount: 0, evidenceIds: []};
    e.score = Math.min(10, Number(e.score || 0) + 1);
    e.lastExploredAt = t;
    e.exploreCount = Number(e.exploreCount || 0) + 1;
    e.evidenceIds = [...new Set([...(Array.isArray(e.evidenceIds) ? e.evidenceIds : []), clean(evidenceId, 80)])].slice(-30);
    doc.topics[name] = e; save(doc);
    log('interest +1: ' + name + ' score=' + e.score);
    return {topic: name, added: true, score: e.score, exploreCount: e.exploreCount, level: lv};
  }
  /** 时间衰减：score * 0.5^((now-lastExploredAt)/半衰期)，低于 minScore 的归档（保留 tombstone 防重复 resurrect）。 */
  function decay(at = now()) {
    const doc = load(); let decayed = 0, archived = 0;
    for (const e of Object.values(doc.topics)) {
      const elapsed = Math.max(0, Number(at) - Number(e.lastExploredAt || at));
      if (elapsed === 0) continue;
      const before = Number(e.score || 0);
      e.score = Math.round(before * Math.pow(0.5, elapsed / half) * 1000) / 1000;
      if (e.score < minScore && before > 0) { e.archivedAt = at; e.archivedFrom = before; archived++; }
      if (e.score !== before) decayed++;
    }
    save(doc);
    return {decayed, archived, halfLifeDays: half / DAY};
  }
  function snapshot() { const d = load(); return {version: d.version, topics: d.topics, halfLifeDays: half / DAY}; }
  return {explore, decay, snapshot, path};
}
