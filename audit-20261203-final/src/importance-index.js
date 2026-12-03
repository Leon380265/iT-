// Lv1-Lv4 旁路记忆分级：独立索引 + 纯规则打分。
// 红线：只存 id + 枚举字段，绝不复制原话/说话人/QQ 号；索引坏了当它不存在，不影响原记忆读取。
import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {memoryClaim} from './memory-engine.js';

export const IMPORTANCE_LEVELS = [1, 2, 3, 4];
export const IMPORTANCE_REASONS = new Set([
  'explicit-remember', 'memory-claim', 'verified-activity', 'repeated-reference',
  'user-original', 'assistant-expression', 'archive-transcript',
  'short-filler', 'emoji-only', 'joke-or-hypothetical', 'default-lv3',
]);
const FIELDS = ['id', 'level', 'category', 'reason', 'updatedAt', 'version'];

// 不收"一直"："一直找不到我"只是状态描述，不是记忆指令。
const REMEMBER = /(记住|记住了|记进|别忘了|别忘|记得|以后都|以后|永远|再也不|别再|约定|说好|说好了|约好|答应|保证)/;
// 反例："不记得""还记得吗""你记住没"只是在问记性，不是记忆指令。
const REMEMBER_NEG = /(不记得|记不得|忘了|还记得|记住没|记不记得|记不清|忘了吧)/;
const COMMIT = /(我答应|我保证|说好了|约好了|以后我帮你|以后我都)/;
const FILLER = /^(?:嗯+|哦+|啊+|好+|行+|在吗|在|收到|ok|OK|哈哈+|嘿嘿+|呵+|额+|诶+|…+|。+|[!！?？]+)$/;
const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|\uFE0F|\u200D|\s)+$/u;
// 只取"玩笑/假设"这类硬信号；不收 什么/怎么/为什么，避免把正常问句打成 Lv4。
const JOKE = /(才怪|个鬼|假的|演戏|角色扮演|举个例子|假装|并非|不是真的|开玩笑|逗你玩|逗你|骗你|瞎说|随口说|我在闹)/;
const IDENTITY_SLOTS = new Set(['name', 'birthday', 'age', 'city', 'work', 'study', 'occupation']);

function categoryFor(slot) {
  if (slot === 'preference') return 'preference';
  if (IDENTITY_SLOTS.has(slot)) return 'identity';
  return 'fact';
}

export function evaluateLevel(text, meta = {}) {
  const t = String(text ?? '').trim();
  const role = String(meta.role || ''), origin = String(meta.origin || ''), actual = meta.actual === true;
  // Lv4 先判：纯语气词 / 纯表情 / 玩笑假设。这些即使带"记住"也是噪音。
  if (!t) return {level: 4, category: 'noise', reason: 'short-filler'};
  if (EMOJI_ONLY.test(t)) return {level: 4, category: 'chit-chat', reason: 'emoji-only'};
  if (FILLER.test(t) || (t.length <= 2 && !/[\u4e00-\u9fa5]{2,}/.test(t))) return {level: 4, category: 'chit-chat', reason: 'short-filler'};
  if (JOKE.test(t)) return {level: 4, category: 'noise', reason: 'joke-or-hypothetical'};
  // 复用 memory-engine 的识别器（其内部已含不确定语气过滤）。
  const claim = memoryClaim(t.length <= 200 ? t : t.slice(0, 200));
  // Lv1：显式记忆指令 / 承诺 / 身份硬事实。
  const stripped = t.replace(REMEMBER, '').replace(/[，,。！!？?\s:：]/g, '');
  if (role === 'user' && REMEMBER.test(t) && !REMEMBER_NEG.test(t) && stripped.length >= 12) return {level: 1, category: claim ? categoryFor(claim.slot) : 'fact', reason: 'explicit-remember'};
  if (role === 'user' && claim && claim.kind === 'fact' && IDENTITY_SLOTS.has(claim.slot)) return {level: 1, category: 'identity', reason: 'memory-claim'};
  if (role === 'user' && COMMIT.test(t)) return {level: 1, category: 'commitment', reason: 'explicit-remember'};
  // Lv2：偏好事实 / 有回执的活动 / 被反复引用。
  if (claim) return {level: 2, category: categoryFor(claim.slot), reason: 'memory-claim'};
  if (role === 'activity' && origin === 'execution' && actual) return {level: 2, category: 'activity', reason: 'verified-activity'};
  if (Number(meta.referenceCount) >= 2) return {level: 2, category: 'fact', reason: 'repeated-reference'};
  // Lv3：其余一律按日常处理（含旧数据兜底）。
  if (role === 'activity') return {level: 3, category: 'activity', reason: 'user-original'};
  if (origin === 'archive') return {level: 3, category: 'fact', reason: 'archive-transcript'};
  if (role === 'assistant') return {level: 3, category: 'chit-chat', reason: 'assistant-expression'};
  if (role === 'user') return {level: 3, category: 'fact', reason: 'user-original'};
  return {level: 3, category: 'chit-chat', reason: 'default-lv3'};
}

export function createImportanceIndex({path, now = () => Date.now(), log = () => {}} = {}) {
  let cache = null;
  function sanitize(entries) {
    const out = {};
    for (const [id, raw] of Object.entries(entries || {})) {
      if (!/^[a-f0-9]{64}$/i.test(id) || !raw || typeof raw !== 'object') continue;
      const level = Number(raw.level);
      if (!IMPORTANCE_LEVELS.includes(level)) continue;
      out[id] = {
        id,
        level,
        category: String(raw.category || 'fact').slice(0, 24),
        // 未知 reason 不丢级别，只降级标记为默认，避免以后扩展枚举时整条失效。
        reason: IMPORTANCE_REASONS.has(String(raw.reason)) ? String(raw.reason) : 'default-lv3',
        updatedAt: Number(raw.updatedAt) || 0,
        version: Number(raw.version) || 1,
      };
    }
    return out;
  }
  function load() {
    if (cache) return cache;
    try {
      const raw = JSON.parse(readFileSync(path, 'utf8'));
      if (raw?.version !== 1 || !raw.entries || typeof raw.entries !== 'object' || Array.isArray(raw.entries)) throw Error('schema');
      cache = {version: 1, updatedAt: Number(raw.updatedAt) || 0, entries: sanitize(raw.entries), degraded: false};
    } catch (error) {
      if (error?.code === 'ENOENT') {
        // 首次运行：索引文件还没生成，这是正常状态，绝不能标成损坏，否则永远建不起来。
        cache = {version: 1, updatedAt: 0, entries: {}, degraded: false};
      } else {
        // 只有真的读不懂（JSON 解析失败 / 结构不符）才算损坏：不删、不覆盖、不重命名；只当分级不存在。
        log('importance index unreadable: ' + String(error?.message || error).slice(0, 120));
        cache = {version: 1, updatedAt: 0, entries: {}, degraded: true};
      }
    }
    return cache;
  }
  function levelOf(id, fallback = 3) {
    if (!path) return fallback;
    const entry = load().entries[String(id)];
    return entry ? entry.level : fallback;
  }
  function set(id, verdict) {
    const key = String(id || '');
    if (!/^[a-f0-9]{64}$/i.test(key) || !IMPORTANCE_LEVELS.includes(Number(verdict?.level))) return false;
    const c = load();
    // 索引损坏时绝不能继续写：那会把空索引覆盖回磁盘，抹掉全部历史打标。
    if (c.degraded) return false;
    c.entries[key] = {
      id: key,
      level: Number(verdict.level),
      category: String(verdict.category || 'fact').slice(0, 24),
      reason: IMPORTANCE_REASONS.has(String(verdict.reason)) ? String(verdict.reason) : 'default-lv3',
      updatedAt: now(),
      version: Number(c.entries[key]?.version || 0) + 1,
    };
    c.degraded = false;
    return true;
  }
  function save() {
    const c = load();
    if (c.degraded) return 0;
    const dir = dirname(path);
    mkdirSync(dir, {recursive: true});
    const tmp = path + '.tmp';
    const doc = {version: 1, updatedAt: now(), entries: c.entries};
    // 写出前再过一次白名单：即使调用方塞了额外字段，也不会落盘。
    doc.entries = sanitize(doc.entries);
    writeFileSync(tmp, JSON.stringify(doc), 'utf8');
    if (existsSync(path)) {
      try { writeFileSync(path + '.bak', readFileSync(path)); } catch {}
    }
    renameSync(tmp, path);
    c.updatedAt = doc.updatedAt;
    c.degraded = false;
    return Object.keys(doc.entries).length;
  }
  function summary() {
    const c = load(), out = {1: 0, 2: 0, 3: 0, 4: 0};
    for (const e of Object.values(c.entries)) out[e.level] = (out[e.level] || 0) + 1;
    return {version: c.version, degraded: c.degraded, updatedAt: c.updatedAt, total: Object.keys(c.entries).length, byLevel: out};
  }
  // 整改：级联清理专用。只删传入的 ID，返回实际删除数；索引坏了拒绝写（不覆盖坏文件）。
  // 人格/习惯（soul、persona-growth）不归本索引管，天然不受影响。
  function remove(ids) {
    const list = (Array.isArray(ids) ? ids : [ids]).map(String);
    if (!list.length) return 0;
    const c = load();
    // Gemini 终审整改：degraded（索引损坏）时不得静默返回 0——必须抛出异常，
    // 让调用方（记忆清理）在删除事实之前就失败，杜绝"事实已删、索引残留"的孤儿索引。
    if (c.degraded) throw Error('importance-index degraded：拒绝级联删除，先修复索引再清理记忆');
    let removed = 0;
    for (const id of list) if (Object.prototype.hasOwnProperty.call(c.entries, id)) { delete c.entries[id]; removed++; }
    if (removed) save();
    return removed;
  }
  return {load, levelOf, set, save, remove, summary, path, FIELDS};
}
