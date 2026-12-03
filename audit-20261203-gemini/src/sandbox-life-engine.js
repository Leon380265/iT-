/**
 * 连续生活模块 1/3 · 待办计划机（沙盒专用，生产未引用）
 * plans 结构：{version:1, plans:{id:{...}}, reflections:[...]}
 * 任务语义（与 life-memory 的日程槽 plans 不同，这是"想做的事"）：
 *   - pending：当天没做完；
 *   - 次日自动带入，carryOverCount +1；
 *   - carryOverCount > 3（即超过 3 天）→ skipped，并生成一条带证据的"反思"假数据。
 * 纯依赖注入（fs/path/now），默认只写注入的路径，绝不写生产。
 */
const clean = (v, n = 300) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const DAY = 86400000;
const validDay = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
const shiftDay = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

export function createLifeEngine({fs, path, now = () => Date.now(), log = () => {}} = {}) {
  if (!fs || typeof fs.readFileSync !== 'function') throw Error('life engine 需要注入 fs');
  if (!path) throw Error('life engine 需要独立 path');
  function load() {
    try {
      const doc = JSON.parse(fs.readFileSync(path, 'utf8'));
      if (doc?.version !== 1 || !doc.plans || typeof doc.plans !== 'object') throw Error('schema');
      return {version: 1, lastRolledDay: validDay(doc.lastRolledDay) ? doc.lastRolledDay : '', plans: doc.plans, reflections: Array.isArray(doc.reflections) ? doc.reflections.slice(-200) : []};
    } catch { return {version: 1, plans: {}, reflections: []}; }
  }
  function save(doc) {
    const tmp = path + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(doc, null, 2), 'utf8');
    try { fs.renameSync(tmp, path); } catch { fs.writeFileSync(path, JSON.stringify(doc, null, 2), 'utf8'); try { fs.unlinkSync(tmp); } catch {} }
  }
  /** 新增一个待办。evidence 必填（来自哪句假消息），防止凭空冒出计划。 */
  function add({id, text, day, evidence = '', evidenceId = ''} = {}) {
    if (!validDay(day)) throw Error('计划日期无效');
    const body = clean(text, 200);
    if (body.length < 2) throw Error('计划内容为空');
    const doc = load();
    const key = clean(id, 80) || 'plan:' + String(now());
    if (doc.plans[key]) return {id: key, added: false, plan: doc.plans[key]};
    doc.plans[key] = {id: key, text: body, status: 'pending', createdDay: day, carryOverCount: 0,
      evidence: clean(evidence, 200), evidenceId: clean(evidenceId, 80), updatedAt: now()};
    save(doc);
    return {id: key, added: true, plan: doc.plans[key]};
  }
  function done(id) {
    const doc = load(), p = doc.plans[clean(id, 80)];
    if (!p || p.status !== 'pending') return false;
    p.status = 'done'; p.updatedAt = now(); save(doc); return true;
  }
  /**
   * 跨日结转：把 createdDay < today 的 pending 带入今天。
   * 同一天重复调用幂等（用 lastRolledDay 记录），carryOverCount 一天只加一次。
   * 超过 3 天 → skipped + 一条反思（反思只引用计划自身的证据，不编造聊天）。
   */
  function rollDay(today) {
    if (!validDay(today)) throw Error('结转日期无效');
    const doc = load();
    if (doc.lastRolledDay === today) return {rolled: 0, skipped: 0, reflections: 0, idempotent: true};
    let rolled = 0, skipped = 0, reflections = 0;
    for (const p of Object.values(doc.plans)) {
      if (p.status !== 'pending' || p.createdDay >= today) continue;
      p.carryOverCount = Number(p.carryOverCount || 0) + 1;
      p.updatedAt = now();
      if (p.carryOverCount > 3) {
        p.status = 'skipped';
        skipped++;
        const ref = {id: 'reflect:' + p.id, at: now(), day: today, planId: p.id,
          text: '[FAKE] 反思：原计划「' + p.text + '」连续 ' + p.carryOverCount + ' 天没做成，这次不硬扛了，想想是计划太满还是并不真想做。',
          evidence: p.evidence, evidenceId: p.evidenceId, source: 'life-engine'};
        if (!doc.reflections.some(r => r.id === ref.id)) { doc.reflections.push(ref); reflections++; }
        log('plan skipped: ' + p.id + ' carryOver=' + p.carryOverCount);
      } else {
        p.createdDay = today; // 带入新的一天；累计次数保留
        rolled++;
      }
    }
    doc.lastRolledDay = today;
    save(doc);
    return {rolled, skipped, reflections, idempotent: false};
  }
  function snapshot() { const d = load(); return {version: d.version, lastRolledDay: d.lastRolledDay || '', plans: d.plans, reflections: d.reflections}; }
  return {add, done, rollDay, snapshot, path};
}
